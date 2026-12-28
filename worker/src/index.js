// Hold & Hop - Cloudflare Worker API.
// Serves the game files (Workers static assets) and the /api routes.
import { replay, dayKey, nextCourseAt, SIM_VERSION } from '../../shared/sim.js';
import { sendPush } from './fcm.js';
import { cacheGet, cachePut } from './cache.js';
import { invitePage } from './invite.js';

const LAUNCH_DAY = '2026-12-24';
const MAX_EVENTS = 6000;
const MAX_RUNS_PER_DAY = 300;
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// ---------- helpers ----------
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
  'access-control-max-age': '86400',
};
function json(data, status = 200, extra) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS, ...(extra || {}) } });
}
const err = (status, error) => json({ error }, status);

function hex(buf) { return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
async function sha256(s) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }
function randomHex(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return hex(a); }
function randomCode(n) {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  return [...a].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

function cleanName(s, max) {
  if (typeof s !== 'string') return '';
  return s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max || 20);
}

// The seed for a day is an HMAC of the day with a secret, so nobody can
// work out tomorrow's course in advance.
async function seedFor(env, day) {
  const secret = env.SEED_SECRET || 'change-me';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('hold-and-hop:' + day)));
  return ((sig[0] << 24) | (sig[1] << 16) | (sig[2] << 8) | sig[3]) >>> 0;
}

// the visitor's country, from Cloudflare (two letters, like IN or SG), or '' when unknown
function countryOf(req) {
  const c = req && req.cf && req.cf.country;
  return typeof c === 'string' && /^[A-Z]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : '';
}

function courseNo(day) { return Math.max(1, Math.round((Date.parse(day) - Date.parse(LAUNCH_DAY)) / 86400e3) + 1); }
function courseOpenedAt(day) { return Date.parse(day + 'T13:30:00Z'); } // 7pm IST

async function auth(req, env) {
  const h = req.headers.get('authorization') || '';
  const m = h.match(/^Bearer ([a-f0-9]{32})\.([a-f0-9]{64})$/);
  if (!m) return null;
  const row = await env.DB.prepare('SELECT id, name, token_hash, country FROM players WHERE id = ?').bind(m[1]).first();
  if (!row || row.token_hash !== await sha256(m[2])) return null;
  return row;
}

async function body(req) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > 256 * 1024) throw Object.assign(new Error('too big'), { status: 413 });
  const text = await req.text();
  if (text.length > 256 * 1024) throw Object.assign(new Error('too big'), { status: 413 });
  try { return JSON.parse(text || '{}'); } catch (e) { throw Object.assign(new Error('bad json'), { status: 400 }); }
}

// ---------- routes ----------
async function today(req, env) {
  const now = Date.now();
  const day = dayKey(now);
  return json({ day, seed: await seedFor(env, day), course: courseNo(day), nextAt: nextCourseAt(now), sim: SIM_VERSION, country: countryOf(req) });
}

async function createPlayer(req, env) {
  const b = await body(req);
  const name = cleanName(b.name);
  if (!name) return err(400, 'name needed');
  const id = randomHex(16), token = randomHex(32);
  await env.DB.prepare('INSERT INTO players (id, name, token_hash, created_at, country) VALUES (?, ?, ?, ?, ?)')
    .bind(id, name, await sha256(token), Date.now(), countryOf(req) || null).run();
  return json({ id, token, name }, 201);
}

async function renamePlayer(req, env, me) {
  const name = cleanName((await body(req)).name);
  if (!name) return err(400, 'name needed');
  await env.DB.prepare('UPDATE players SET name = ? WHERE id = ?').bind(name, me.id).run();
  return json({ ok: true, name });
}

async function setPush(req, env, me) {
  const t = (await body(req)).token;
  if (typeof t !== 'string' || t.length > 4096) return err(400, 'bad token');
  await env.DB.prepare('UPDATE players SET push_token = ? WHERE id = ?').bind(t || null, me.id).run();
  return json({ ok: true });
}

async function submitRun(req, env, me, ctx) {
  const b = await body(req);
  const now = Date.now();
  const cur = dayKey(now);
  const prev = dayKey(now - 15 * 60e3); // 15 minute grace when a run crosses 7pm
  if (b.day !== cur && b.day !== prev) return err(400, 'that course has closed');
  if (!Array.isArray(b.events) || b.events.length === 0 || b.events.length > MAX_EVENTS) return err(400, 'bad run');

  const r = replay(await seedFor(env, b.day), !!b.steady, b.events, { maxEvents: MAX_EVENTS });
  if (!r.ok) return err(422, 'run did not check out: ' + r.reason);

  // a run can't take longer than the time since the course opened
  let spent = 0;
  for (const e of b.events) if (Array.isArray(e)) spent += e[0] + e[1];
  if (spent > now - courseOpenedAt(b.day) + 120e3) return err(422, 'run is longer than the course has been open');

  const old = await env.DB.prepare('SELECT best, runs FROM daily_scores WHERE day = ? AND player_id = ?').bind(b.day, me.id).first();
  if (old && old.runs >= MAX_RUNS_PER_DAY) return err(429, 'that is a lot of runs for one day, take a break');

  const oldBest = old ? old.best : -1;
  const newBest = Math.max(oldBest, r.score);
  await env.DB.prepare(
    `INSERT INTO daily_scores (day, player_id, best, perfects, runs, steady, updated_at) VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6)
     ON CONFLICT (day, player_id) DO UPDATE SET
       runs = runs + 1,
       perfects = CASE WHEN ?3 > best THEN ?4 ELSE perfects END,
       steady = CASE WHEN ?3 > best THEN ?5 ELSE steady END,
       updated_at = CASE WHEN ?3 > best THEN ?6 ELSE updated_at END,
       best = MAX(best, ?3)`
  ).bind(b.day, me.id, r.score, r.perfects, b.steady ? 1 : 0, now).run();

  // the all-time best: kept in its own small table so the All time board stays quick
  const oldAll = await env.DB.prepare('SELECT best FROM best_scores WHERE player_id = ?').bind(me.id).first('best');
  await env.DB.prepare(
    `INSERT INTO best_scores (player_id, best, day, updated_at) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (player_id) DO UPDATE SET
       day = CASE WHEN ?2 > best THEN ?3 ELSE day END,
       updated_at = CASE WHEN ?2 > best THEN ?4 ELSE updated_at END,
       best = MAX(best, ?2)`
  ).bind(me.id, r.score, b.day, now).run();
  const allBest = Math.max(oldAll == null ? -1 : oldAll, r.score);

  const rank = await env.DB.prepare('SELECT COUNT(*) + 1 AS r FROM daily_scores WHERE day = ? AND best > ?').bind(b.day, newBest).first('r');
  // the country board goes by where they play from now (someone visiting Singapore counts there for the trip)
  const country = countryOf(req) || me.country || '';
  if (country && country !== me.country) await env.DB.prepare('UPDATE players SET country = ? WHERE id = ?').bind(country, me.id).run();
  const countryRank = country ? await env.DB.prepare(
    'SELECT COUNT(*) + 1 AS r FROM daily_scores s JOIN players p ON p.id = s.player_id WHERE s.day = ? AND s.best > ? AND p.country = ?'
  ).bind(b.day, newBest, country).first('r') : null;

  // where you stand in each of your groups
  const groups = (await env.DB.prepare(
    `SELECT g.code, g.name,
       (SELECT COUNT(*) FROM group_members m JOIN daily_scores s ON s.player_id = m.player_id AND s.day = ?1
         WHERE m.code = g.code AND s.best > ?2) + 1 AS rank,
       (SELECT COUNT(*) FROM group_members m JOIN daily_scores s ON s.player_id = m.player_id AND s.day = ?1
         WHERE m.code = g.code) AS ofn
     FROM groups g JOIN group_members gm ON gm.code = g.code AND gm.player_id = ?3
     ORDER BY gm.joined_at DESC LIMIT 5`
  ).bind(b.day, newBest, me.id).all()).results.map((g) => ({ code: g.code, name: g.name, rank: g.rank, of: g.ofn }));

  if (r.score > oldBest) ctx.waitUntil(notifyBeaten(env, me, b.day, Math.max(oldBest, 0), r.score).catch(() => {}));

  return json({ score: r.score, best: newBest, newBest: r.score > oldBest, allBest, newAllBest: oldAll != null && r.score > oldAll, rank, country, countryRank, groups });
}

// tell group mates who just got overtaken (once a day each)
async function notifyBeaten(env, me, day, oldBest, newBest) {
  if (!env.FCM_SERVICE_ACCOUNT) return;
  const rows = (await env.DB.prepare(
    `SELECT DISTINCT p.id, p.push_token, s.best FROM group_members mine
       JOIN group_members m ON m.code = mine.code AND m.player_id != mine.player_id
       JOIN players p ON p.id = m.player_id AND p.push_token IS NOT NULL
       JOIN daily_scores s ON s.player_id = p.id AND s.day = ?1
     WHERE mine.player_id = ?2 AND s.best >= ?3 AND s.best < ?4 LIMIT 50`
  ).bind(day, me.id, oldBest, newBest).all()).results;
  for (const p of rows) {
    const ins = await env.DB.prepare('INSERT OR IGNORE INTO notify_log (player_id, day, kind) VALUES (?, ?, ?)').bind(p.id, day, 'beaten').run();
    if (!ins.meta || ins.meta.changes === 0) continue;
    await sendPush(env, { token: p.push_token }, `${me.name} just beat you`, `${me.name} scored ${newBest} today. Your best is ${p.best}. One more try?`, { kind: 'beaten', day });
  }
}

// scope=group: one family group. scope=country: one country (country=SG, else the visitor's own).
// scope=global: everyone. period=day (default): one course. period=all: everyone's best daily course score ever.
async function leaderboard(url, env, me, req) {
  const want = url.searchParams.get('scope');
  const scope = want === 'group' || want === 'country' ? want : 'global';
  const period = url.searchParams.get('period') === 'all' ? 'all' : 'day';
  const day = url.searchParams.get('day') || dayKey(Date.now());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return err(400, 'bad day');
  let country = '';
  if (scope === 'country') {
    country = (url.searchParams.get('country') || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) country = countryOf(req) || (me && me.country) || '';
    if (!country) return json({ day, scope, period, country, rows: [], me: null });
  }
  // where the scores come from: one course's rows, or the all-time table; plus the country filter
  const where = [], args = [];
  if (period === 'day') { where.push('s.day = ?'); args.push(day); }
  if (country) { where.push('p.country = ?'); args.push(country); }
  const table = period === 'all' ? 'best_scores' : 'daily_scores';
  const cond = where.length ? where.join(' AND ') : '1 = 1';
  let rows;
  if (scope === 'group') {
    const code = (url.searchParams.get('code') || '').toUpperCase();
    if (!me) return err(401, 'sign in first');
    const member = await env.DB.prepare('SELECT 1 FROM group_members WHERE code = ? AND player_id = ?').bind(code, me.id).first();
    if (!member) return err(403, 'not in this group');
    rows = (await env.DB.prepare(
      `SELECT p.id, p.name, s.best AS score, s.day AS on_day FROM group_members m
         JOIN ${table} s ON s.player_id = m.player_id
         JOIN players p ON p.id = m.player_id
       WHERE m.code = ? AND ${cond} ORDER BY s.best DESC, s.updated_at ASC LIMIT 100`
    ).bind(code, ...args).all()).results;
  } else {
    const key = ['top', period === 'all' ? 'all' : day, country || 'world'].join(':');
    const cached = await cacheGet(key);
    if (cached) rows = cached;
    else {
      rows = (await env.DB.prepare(
        `SELECT p.id, p.name, s.best AS score, s.day AS on_day FROM ${table} s JOIN players p ON p.id = s.player_id
         WHERE ${cond} ORDER BY s.best DESC, s.updated_at ASC LIMIT 100`
      ).bind(...args).all()).results;
      await cachePut(key, rows, period === 'all' ? 300 : 60);
    }
  }
  rows = rows.map((r, i) => ({ rank: i + 1, id: r.id, name: r.name, score: r.score, day: r.on_day }));
  let mine = null;
  if (me && scope !== 'group' && !rows.find((r) => r.id === me.id)) {
    const s = await env.DB.prepare(`SELECT s.best, s.day FROM ${table} s JOIN players p ON p.id = s.player_id WHERE ${cond} AND s.player_id = ?`).bind(...args, me.id).first();
    if (s) {
      const rank = await env.DB.prepare(`SELECT COUNT(*) + 1 AS r FROM ${table} s JOIN players p ON p.id = s.player_id WHERE ${cond} AND s.best > ?`).bind(...args, s.best).first('r');
      mine = { rank, id: me.id, name: me.name, score: s.best, day: s.day };
    }
  }
  return json({ day, scope, period, country, rows, me: mine });
}

async function createGroup(req, env, me) {
  const name = cleanName((await body(req)).name, 30);
  if (!name) return err(400, 'name needed');
  const owned = await env.DB.prepare('SELECT COUNT(*) AS n FROM groups WHERE owner_id = ?').bind(me.id).first('n');
  if (owned >= 20) return err(429, 'you already have 20 groups');
  let code;
  for (let i = 0; i < 5; i++) {
    code = randomCode(6);
    const taken = await env.DB.prepare('SELECT 1 FROM groups WHERE code = ?').bind(code).first();
    if (!taken) break;
  }
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO groups (code, name, owner_id, created_at) VALUES (?, ?, ?, ?)').bind(code, name, me.id, now),
    env.DB.prepare('INSERT INTO group_members (code, player_id, joined_at) VALUES (?, ?, ?)').bind(code, me.id, now),
  ]);
  return json({ code, name }, 201);
}

async function joinGroup(code, env, me) {
  code = String(code || '').toUpperCase();
  const g = await env.DB.prepare('SELECT code, name FROM groups WHERE code = ?').bind(code).first();
  if (!g) return err(404, 'no such group');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM group_members WHERE code = ?').bind(code).first('n');
  if (n >= 200) return err(409, 'this group is full');
  await env.DB.prepare('INSERT OR IGNORE INTO group_members (code, player_id, joined_at) VALUES (?, ?, ?)').bind(code, me.id, Date.now()).run();
  return json({ code: g.code, name: g.name });
}

async function myGroups(env, me) {
  const rows = (await env.DB.prepare(
    'SELECT g.code, g.name FROM groups g JOIN group_members m ON m.code = g.code WHERE m.player_id = ? ORDER BY m.joined_at DESC'
  ).bind(me.id).all()).results;
  return json({ groups: rows });
}

async function api(req, env, ctx, url) {
  const path = url.pathname, method = req.method;
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (path === '/api/today' && method === 'GET') return today(req, env);
  if (path === '/api/players' && method === 'POST') return createPlayer(req, env);
  if (path === '/api/leaderboard' && method === 'GET') return leaderboard(url, env, await auth(req, env), req);

  const me = await auth(req, env);
  if (!me) return err(401, 'sign in first');
  if (path === '/api/players/me' && method === 'PATCH') return renamePlayer(req, env, me);
  if (path === '/api/players/me/push' && method === 'PUT') return setPush(req, env, me);
  if (path === '/api/runs' && method === 'POST') return submitRun(req, env, me, ctx);
  if (path === '/api/groups' && method === 'POST') return createGroup(req, env, me);
  if (path === '/api/groups' && method === 'GET') return myGroups(env, me);
  const m = path.match(/^\/api\/groups\/([A-Za-z0-9]{4,10})\/join$/);
  if (m && method === 'POST') return joinGroup(m[1], env, me);
  return err(404, 'not found');
}

const DAILY_LINES = [
  'Same course for the whole family tonight. Who goes first?',
  'Fresh tiffins, fresh kolams. Your new course is ready.',
  "Yesterday's scores are gone. Today's top spot is still open.",
  'Five minutes, one finger. Tonight\'s course is waiting.',
];

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(req, env, ctx, url); }
      catch (e) { return err(e.status || 500, e.status ? e.message : 'something went wrong'); }
    }
    // the game files, when they are deployed with the Worker; otherwise the page an invite link opens
    if (env.ASSETS) return env.ASSETS.fetch(req);
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Not found', { status: 404 });
    if (url.pathname !== '/' && url.pathname !== '/join') return Response.redirect(url.origin + '/', 302);
    const code = (url.searchParams.get('g') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    let group = null;
    if (code) { try { group = await env.DB.prepare('SELECT code, name FROM groups WHERE code = ?').bind(code).first(); } catch (e) {} }
    return new Response(invitePage(group, env.APP_LINK || '', code), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  },

  // runs at 7pm IST (13:30 UTC): one push to everyone subscribed to "daily"
  async scheduled(event, env, ctx) {
    const day = dayKey(Date.now() + 60e3);
    const line = DAILY_LINES[courseNo(day) % DAILY_LINES.length];
    ctx.waitUntil(sendPush(env, { topic: 'daily' }, `Course No. ${courseNo(day)} is open`, line, { kind: 'daily', day }).catch(() => {}));
  },
};
