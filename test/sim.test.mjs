// node test/sim.test.mjs
import assert from 'node:assert/strict';
import { newRun, jump, replay, CFG, makeCourse, continueRun, dayKey, nextCourseAt } from '../shared/sim.js';

function perfectHold(run) {
  const t = run.course.get(run.idx + 1);
  const d = Math.sqrt((t.x - run.x) ** 2 + (t.z - run.z) ** 2);
  return d / (run.steady ? CFG.steadySpeed : CFG.speed);
}

// 1. Same seed, same course
const a = makeCourse(42), b = makeCourse(42);
for (let i = 0; i < 500; i++) assert.deepEqual(a.get(i), b.get(i));

// 2. Every block is reachable within the max hold
for (const seed of [1, 2, 3, 99, 123456789]) {
  const c = makeCourse(seed);
  for (let i = 1; i < 3000; i++) {
    const p = c.get(i - 1), q = c.get(i);
    const d = Math.sqrt((q.x - p.x) ** 2 + (q.z - p.z) ** 2);
    assert.ok(d < CFG.maxHold * CFG.speed - 0.3, `block ${i} too far (${d})`);
    assert.ok(d < CFG.steadyMaxHold * CFG.steadySpeed - 0.3, `block ${i} too far for steady`);
  }
}

// 3. A bot run replays to the same score, including a continue and a bonus wait
for (const steady of [false, true]) {
  const seed = 20261224;
  const run = newRun(seed, steady);
  const events = [];
  for (let k = 0; k < 400; k++) {
    let hold = perfectHold(run);
    if (k % 7 === 3) hold *= 0.93; // not perfect, still lands
    const wait = k % 5 === 0 ? 2100 : 300;
    if (k === 200) hold = 1; // short hop, stays on block or falls
    events.push([Math.round(hold), wait]);
    jump(run, hold, wait);
    if (!run.alive) {
      if (continueRun(run)) events.push('c');
      else break;
    }
  }
  const r = replay(seed, steady, events);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.score, run.score);
  console.log(`bot ${steady ? 'steady' : 'normal'}: score ${run.score}, jumps ${run.jumps}, perfects ${run.perfects}`);
}

// 4. Cheating attempts fail
assert.equal(replay(1, false, [[500, 0], 'c', 'c']).ok, false);
assert.equal(replay(1, false, [[-5, 0]]).ok, false);
assert.equal(replay(1, false, [[NaN, 0]]).ok, false);
assert.equal(replay(1, false, 'nope').ok, false);

// 5. Day boundary at 7pm IST
assert.equal(dayKey(Date.parse('2026-12-24T13:29:00Z')), '2026-12-23'); // 6:59pm IST
assert.equal(dayKey(Date.parse('2026-12-24T13:30:00Z')), '2026-12-24'); // 7:00pm IST
assert.equal(new Date(nextCourseAt(Date.parse('2026-12-24T14:00:00Z'))).toISOString(), '2026-12-25T13:30:00.000Z');

console.log('sim tests passed');
