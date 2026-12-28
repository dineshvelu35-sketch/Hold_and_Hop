// node --no-warnings test/worker.test.mjs
// Runs the Worker against SQLite (standing in for D1) and a Map (for KV).
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../worker/src/index.js';
import { newRun, jump, CFG } from '../shared/sim.js';

const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../worker/schema.sql', import.meta.url), 'utf8'));
function stmt(sql, args = []) {
  return {
    bind: (...a) => stmt(sql, a),
    async first(col) { const r = db.prepare(sql).get(...args); return r == null ? null : col ? r[col] : r; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
  };
}
const env = {
  SEED_SECRET: 'test-secret',
  APP_LINK: 'https://example.test/app.apk',
  DB: { prepare: (sql) => stmt(sql), async batch(list) { for (const s of list) await s.run(); } },
};
const ctx = { waitUntil() {} };
// `from` is the country Cloudflare would see the request coming from (req.cf.country)
async function call(method, path, body, who, from) {
  const headers = { 'content-type': 'application/json' };
  if (who) headers.authorization = `Bearer ${who.id}.${who.token}`;
  const req = new Request('https://x.test' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (from) Object.defineProperty(req, 'cf', { value: { country: from } });
  const res = await worker.fetch(req, env, ctx);
  const type = res.headers.get('content-type') || '';
  return { status: res.status, data: type.includes('json') ? await res.json() : await res.text() };
}

const today = (await call('GET', '/api/today', null, null, 'SG')).data;
assert.equal(today.country, 'SG');
assert.ok(today.day && Number.isInteger(today.seed));

const amma = (await call('POST', '/api/players', { name: '  Amma <b> ' }, null, 'IN')).data;
const velu = (await call('POST', '/api/players', { name: 'Velu' })).data;
assert.equal(amma.name, 'Amma b');

assert.equal((await call('POST', '/api/runs', { day: today.day, events: [[500, 0]] })).status, 401);
const g = (await call('POST', '/api/groups', { name: 'Velu family' }, velu)).data;
assert.equal(g.code.length, 6);
assert.equal((await call('POST', `/api/groups/${g.code.toLowerCase()}/join`, {}, amma)).status, 200);

function botRun(seed, jumps, holdFactor = 1) {
  const run = newRun(seed, false), events = [];
  for (let k = 0; k < jumps && run.alive; k++) {
    const t = run.course.get(run.idx + 1);
    const hold = Math.round(Math.sqrt((t.x - run.x) ** 2 + (t.z - run.z) ** 2) / CFG.speed * holdFactor);
    events.push([hold, 600]); jump(run, hold, 600);
  }
  events.push([1600, 500]); jump(run, 1600, 500); // fall
  return { events, score: run.score };
}

const r1 = botRun(today.seed, 20);
const s1 = await call('POST', '/api/runs', { day: today.day, steady: false, events: r1.events }, velu, 'SG');
assert.equal(s1.status, 200, JSON.stringify(s1.data));
assert.equal(s1.data.score, r1.score);
assert.deepEqual(s1.data.groups[0], { code: g.code, name: 'Velu family', rank: 1, of: 1 });

const r2 = botRun(today.seed, 30);
const s2 = await call('POST', '/api/runs', { day: today.day, steady: false, events: r2.events }, amma, 'IN');
assert.equal(s2.data.groups[0].rank, 1);
assert.equal(s2.data.groups[0].of, 2);

// a worse run keeps the best
const s3 = await call('POST', '/api/runs', { day: today.day, steady: false, events: botRun(today.seed, 3).events }, velu);
assert.equal(s3.data.best, r1.score);

// group board
const board = (await call('GET', `/api/leaderboard?scope=group&code=${g.code}&day=${today.day}`, null, velu)).data;
assert.deepEqual(board.rows.map((r) => [r.name, r.score]), [['Amma b', r2.score], ['Velu', r1.score]]);
// someone outside the group can't read it
const stranger = (await call('POST', '/api/players', { name: 'Stranger' })).data;
assert.equal((await call('GET', `/api/leaderboard?scope=group&code=${g.code}&day=${today.day}`, null, stranger)).status, 403);

// cheating: a run made for a different seed doesn't give the claimed score
const fake = botRun(12345, 40);
const s4 = await call('POST', '/api/runs', { day: today.day, steady: false, events: fake.events }, stranger);
assert.ok(s4.status !== 200 || s4.data.score !== fake.score, 'wrong-seed run should not keep its score');
// cheating: jumping after falling, two continues, junk
assert.equal((await call('POST', '/api/runs', { day: today.day, events: [[1600, 0], [500, 0]] }, stranger)).status, 422);
assert.equal((await call('POST', '/api/runs', { day: today.day, events: [[1600, 0], 'c', [1600, 0], 'c'] }, stranger)).status, 422);
assert.equal((await call('POST', '/api/runs', { day: '2020-01-01', events: [[500, 0]] }, stranger)).status, 400);
// a run longer than the course has been open
assert.equal((await call('POST', '/api/runs', { day: today.day, events: [[500, 9e7]] }, stranger)).status, 422);
// bad token
assert.equal((await call('POST', '/api/groups', { name: 'x' }, { id: velu.id, token: 'a'.repeat(64) })).status, 401);

const global = (await call('GET', `/api/leaderboard?scope=global&day=${today.day}`, null, velu)).data;
assert.equal(global.rows[0].name, 'Amma b');
// all time: each player's best ever, with the day it was made
const allG = (await call('GET', `/api/leaderboard?scope=group&period=all&code=${g.code}&day=${today.day}`, null, velu)).data;
assert.deepEqual(allG.rows.map((r) => [r.name, r.score, r.day]), [['Amma b', r2.score, today.day], ['Velu', r1.score, today.day]]);
const allI = (await call('GET', `/api/leaderboard?scope=global&period=all&day=${today.day}`, null, stranger)).data;
assert.equal(allI.period, 'all');
assert.equal(allI.rows[0].name, 'Amma b');
// a worse run later doesn't lower the all-time best, a better one raises it
assert.equal(s3.data.allBest, r1.score);
const r5 = botRun(today.seed, 40);
const s5 = await call('POST', '/api/runs', { day: today.day, steady: false, events: r5.events }, velu);
assert.equal(s5.data.allBest, r5.score);
assert.equal(s5.data.newAllBest, true);
const allI2 = (await call('GET', `/api/leaderboard?scope=global&period=all&day=${today.day}`, null, velu)).data;
assert.equal(allI2.rows.find((r) => r.name === 'Velu').score, r5.score);
const mine = (await call('GET', '/api/groups', null, amma)).data;
assert.equal(mine.groups[0].name, 'Velu family');

// country boards: Velu plays from Singapore, Amma from India; Everyone has both
assert.equal(s1.data.country, 'SG'); assert.equal(s1.data.countryRank, 1);
assert.equal(s2.data.countryRank, 1);
const sg = (await call('GET', `/api/leaderboard?scope=country&day=${today.day}`, null, velu, 'SG')).data;
assert.deepEqual([sg.country, sg.rows.map((r) => r.name)], ['SG', ['Velu']]);
const inAll = (await call('GET', `/api/leaderboard?scope=country&country=IN&period=all&day=${today.day}`, null, velu, 'SG')).data;
assert.deepEqual(inAll.rows.map((r) => r.name), ['Amma b']);
const world = (await call('GET', `/api/leaderboard?scope=global&day=${today.day}`)).data;
assert.deepEqual(world.rows.map((r) => r.name).sort(), ['Amma b', 'Velu']);
const nowhere = (await call('GET', `/api/leaderboard?scope=country&day=${today.day}`)).data;
assert.equal(nowhere.rows.length, 0);

// the invite page a WhatsApp link opens
const inv = await call('GET', `/?g=${g.code.toLowerCase()}`);
assert.equal(inv.status, 200);
assert.ok(inv.data.includes("You're invited to Velu family") && inv.data.includes(`intent://join?g=${g.code}#Intent;scheme=holdnhop;S.browser_fallback_url=`), 'invite page');
const bad = await call('GET', '/?g=NOPE99');
assert.ok(bad.data.includes("didn't work"));
assert.equal((await call('GET', '/something')).status, 302);
console.log(`worker tests passed (Velu ${r1.score}, Amma ${r2.score}, fake run status ${s4.status} ${s4.data.score ?? s4.data.error})`);
