// Hold & Hop - shared game simulation.
// The app and the Cloudflare Worker both run this exact file, so the server
// can replay a run from its hold times and work out the real score.
// Keep it deterministic: only + - * / and Math.sqrt / Math.round / Math.min / Math.max.

export const SIM_VERSION = 2;

export const CFG = {
  speed: 0.0030,        // world units per ms of hold (normal)
  maxHold: 1600,        // ms, longer holds are clamped
  steadySpeed: 0.0021,  // Steady Mode charges slower, easier to judge
  steadyMaxHold: 2300,
  perfectRadius: 0.2,   // landing this close to the centre = perfect
  bonusWait: 2000,      // ms to wait on a special block to earn its bonus
  maxContinues: 1,
  maxPerfectPoints: 32, // perfect streak gives 2, 4, 6 ... up to 32 per jump
};

// Small fast seeded random generator (mulberry32).
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// String -> 32 bit seed (FNV-1a). Used for offline/practice seeds.
export function hashSeed(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// A new daily course opens at 7pm IST. The course that opened at 7pm on
// 24 Dec is called "2026-12-24" and runs until 7pm on 25 Dec.
export function dayKey(nowMs) {
  const shifted = nowMs + 5.5 * 3600e3 - 19 * 3600e3;
  return new Date(shifted).toISOString().slice(0, 10);
}

export function nextCourseAt(nowMs) {
  const key = dayKey(nowMs);
  // 7pm IST on the day after `key` = 13:30 UTC that day
  const d = new Date(key + 'T13:30:00Z');
  return d.getTime() + 24 * 3600e3;
}

const SQUARE_KINDS = ['tile', 'matchbox', 'carrom', 'trunk'];
const ROUND_KINDS = ['tiffin', 'enamel', 'urli', 'tabla'];
export const SPECIALS = {
  radio: { shape: 'sq', bonus: 15 },
  thali: { shape: 'rd', bonus: 10 },
};

function lerp(a, b, t) { return a + (b - a) * t; }

// The course is an endless list of blocks. Block i depends only on the seed
// and i, never on how the player is doing, so every player gets the same layout.
export function makeCourse(seed) {
  const r = rng(seed);
  const blocks = [{ i: 0, x: 0, z: 0, half: 0.8, shape: 'sq', kind: 'tile', bonus: 0, dir: 0, gap: 0.8, v: 0 }];
  function ensure(n) {
    while (blocks.length <= n) {
      const prev = blocks[blocks.length - 1];
      const i = blocks.length;
      const t = Math.min(1, i / 120); // how far into the course we are, 0 to 1
      // Size: anything from a small plate to a big one, from the very first hop.
      const sMin = lerp(0.5, 0.4, t), sMax = lerp(0.86, 0.66, t);
      let half = sMin + (sMax - sMin) * r();
      // Distance: sometimes right next door, sometimes far away. Never two alike in a row.
      const gMin = 0.14, gMax = lerp(1.5, 2.0, t);
      let gap = gMin + (gMax - gMin) * r();
      const again = gMin + (gMax - gMin) * r();
      if (Math.abs(gap - prev.gap) < 0.4) gap = again;
      const dir = r() < 0.5 ? 0 : 1; // 0 = +x (up-right), 1 = +z (up-left)
      let kind, shape, bonus = 0;
      const roll = r();
      if (i > 4 && roll < 0.085) {
        kind = r() < 0.5 ? 'radio' : 'thali';
        shape = SPECIALS[kind].shape;
        bonus = SPECIALS[kind].bonus;
        half = Math.max(half, 0.55);
      } else if (r() < 0.5) {
        kind = SQUARE_KINDS[Math.floor(r() * SQUARE_KINDS.length)];
        shape = 'sq';
      } else {
        kind = ROUND_KINDS[Math.floor(r() * ROUND_KINDS.length)];
        shape = 'rd';
      }
      const dist = prev.half + half + gap;
      const b = {
        i,
        x: prev.x + (dir === 0 ? dist : 0),
        z: prev.z + (dir === 1 ? dist : 0),
        half, shape, kind, bonus, dir, gap,
        v: Math.floor(r() * 4), // visual variant, no effect on play
      };
      blocks.push(b);
    }
    return blocks[n];
  }
  ensure(2);
  return { seed: seed >>> 0, blocks, get: ensure };
}

// The tutorial course: one hop of every distance, on plates of one size, so the only
// thing that changes from hop to hop is how long you hold. It is never sent to the server.
export const LESSON = [
  { gap: 0.55, kind: 'tile', shape: 'sq' },   // close
  { gap: 1.0, kind: 'tabla', shape: 'rd' },   // a bit farther
  { gap: 1.5, kind: 'carrom', shape: 'sq' },  // far
  { gap: 0.14, kind: 'urli', shape: 'rd' },   // right next door
  { gap: 2.0, kind: 'tiffin', shape: 'rd' },  // the farthest there is
];
export function makeLesson() {
  const half = 0.66;
  const blocks = [{ i: 0, x: 0, z: 0, half, shape: 'sq', kind: 'tile', bonus: 0, dir: 0, gap: 0.8, v: 0 }];
  const steps = LESSON.concat([{ gap: 0.8, kind: 'matchbox', shape: 'sq' }, { gap: 0.8, kind: 'enamel', shape: 'rd' }]); // two more, so there is always something ahead
  for (let k = 0; k < steps.length; k++) {
    const prev = blocks[k], st = steps[k], dir = k % 2, dist = prev.half + half + st.gap;
    blocks.push({ i: k + 1, x: prev.x + (dir === 0 ? dist : 0), z: prev.z + (dir === 1 ? dist : 0), half, shape: st.shape, kind: st.kind, bonus: 0, dir, gap: st.gap, v: (k + 1) % 4 });
  }
  return { seed: 0, blocks, lesson: true, get: (n) => blocks[Math.min(n, blocks.length - 1)] };
}

export function onBlock(b, x, z) {
  const dx = x - b.x, dz = z - b.z;
  if (b.shape === 'rd') return dx * dx + dz * dz <= b.half * b.half;
  return Math.abs(dx) <= b.half && Math.abs(dz) <= b.half;
}

export function newRun(seed, steady, course) {
  return {
    course: course || makeCourse(seed),
    steady: !!steady,
    idx: 0,          // block we are standing on
    x: 0, z: 0,
    score: 0,
    streak: 0,       // perfect landings in a row
    perfects: 0,
    jumps: 0,
    alive: true,
    continues: 0,
    bonusTaken: {},  // block index -> true
  };
}

export function holdToDistance(holdMs, steady) {
  const h = Math.max(0, Math.min(Math.round(holdMs), steady ? CFG.steadyMaxHold : CFG.maxHold));
  return h * (steady ? CFG.steadySpeed : CFG.speed);
}

// Bonus for waiting on a special block. Safe to call more than once.
export function claimBonus(run, waitMs) {
  const b = run.course.get(run.idx);
  if (b.bonus && !run.bonusTaken[b.i] && waitMs >= CFG.bonusWait) {
    run.bonusTaken[b.i] = true;
    run.score += b.bonus;
    return b.bonus;
  }
  return 0;
}

// One jump. Returns what happened so the app can animate it.
export function jump(run, holdMs, waitMs) {
  if (!run.alive) throw new Error('run is over');
  const bonus = claimBonus(run, waitMs || 0);
  const from = run.course.get(run.idx);
  const target = run.course.get(run.idx + 1);
  run.course.get(run.idx + 2); // keep one block of look-ahead ready
  let dx = target.x - run.x, dz = target.z - run.z;
  const len = Math.sqrt(dx * dx + dz * dz) || 1;
  dx /= len; dz /= len;
  const d = holdToDistance(holdMs, run.steady);
  const nx = run.x + dx * d, nz = run.z + dz * d;
  const res = { fromX: run.x, fromZ: run.z, x: nx, z: nz, from, target, bonus, gained: 0, perfect: false, outcome: 'fall' };
  run.jumps++;
  if (onBlock(target, nx, nz)) {
    const ex = nx - target.x, ez = nz - target.z;
    const perfect = ex * ex + ez * ez <= CFG.perfectRadius * CFG.perfectRadius;
    if (perfect) { run.streak++; run.perfects++; res.gained = Math.min(2 * run.streak, CFG.maxPerfectPoints); }
    else { run.streak = 0; res.gained = 1; }
    run.score += res.gained;
    run.idx++;
    run.x = nx; run.z = nz;
    res.perfect = perfect;
    res.streak = run.streak;
    res.outcome = 'land';
  } else if (onBlock(from, nx, nz)) {
    // a tiny hop that stays on the same block, no points
    run.x = nx; run.z = nz;
    res.outcome = 'stay';
  } else {
    run.alive = false;
    run.streak = 0;
    res.outcome = 'fall';
  }
  return res;
}

// Continue after a fall (rewarded ad). Puts the player back on the block centre.
export function continueRun(run) {
  if (run.alive || run.continues >= CFG.maxContinues) return false;
  const b = run.course.get(run.idx);
  run.alive = true;
  run.continues++;
  run.x = b.x; run.z = b.z;
  return true;
}

// Server-side check. events: [holdMs, waitMs] per jump, or 'c' for a continue.
export function replay(seed, steady, events, limits) {
  const maxEvents = (limits && limits.maxEvents) || 20000;
  if (!Array.isArray(events) || events.length > maxEvents) return { ok: false, reason: 'bad events' };
  const run = newRun(seed, steady);
  for (let k = 0; k < events.length; k++) {
    const e = events[k];
    if (e === 'c') {
      if (!continueRun(run)) return { ok: false, reason: 'bad continue at ' + k };
      continue;
    }
    if (!Array.isArray(e) || e.length !== 2) return { ok: false, reason: 'bad event at ' + k };
    const hold = e[0], wait = e[1];
    if (!Number.isFinite(hold) || !Number.isFinite(wait) || hold < 0 || wait < 0 || hold > 60000 || wait > 3600e3) {
      return { ok: false, reason: 'bad numbers at ' + k };
    }
    if (!run.alive) return { ok: false, reason: 'jump after fall at ' + k };
    jump(run, hold, wait);
  }
  return { ok: true, score: run.score, perfects: run.perfects, jumps: run.jumps, alive: run.alive, continues: run.continues };
}
