// Hold & Hop - game loop and drawing (canvas 2D, isometric).
import { newRun, jump, continueRun, claimBonus, CFG, onBlock } from '../../shared/sim.js';
import { Sound } from './audio.js';

const C = 0.8660254;

// how tall each block looks (visual only, the sim ignores height)
const HEIGHT = { kolam: 0.24, manai: 0.42, matchbox: 0.36, ammi: 0.4, tiffin: 0.6, enamel: 0.6, urli: 0.3, radio: 0.56, lamp: 0.26 };

// colours sampled from real objects: red oxide floors, steel tiffins,
// Kashmiri enamel tiffins, brass urli, Sivakasi matchbox labels
const COL = {
  floor: '#e3c09f', floorLine: 'rgba(122,58,28,0.09)', shadow: 'rgba(96,40,18,0.17)',
  rice: '#fbf6ea',
  oxide: ['#a3452f', '#3f6b52', '#2f2b2a'], oxideL: ['#8a3a27', '#335a45', '#262322'], oxideR: ['#73301f', '#2a4b3a', '#1d1b1a'],
  wood: '#a06737', woodL: '#86532b', woodR: '#6f4423', grain: 'rgba(70,36,14,0.35)',
  label: ['#e2a72e', '#2f7d7a', '#d46a7e', '#5c8a3a'], matchSide: '#7a5534', matchSideR: '#5b3d24',
  stone: '#8f8b84', stoneL: '#7a766f', stoneR: '#66625c',
  steel: '#bfc4c8', steelHi: '#e6e9eb', steelLo: '#8f959a', steelTop: '#d3d7da',
  enamel: ['#2e5a87', '#3e7a5a', '#b5523a', '#e9dcc0'],
  brass: '#c4912c', brassHi: '#e8c264', brassLo: '#946616', brassTop: '#d9a943',
  radio: '#7b2d26', radioR: '#5f211c', radioTop: '#efe2c6',
  kumkum: '#b23a2c', turmeric: '#e0a52e', veshti: '#f5eee1', hair: '#33241c', skin: '#a8714c',
  ink: '#2a1f1a',
};

function ease(t) { return 1 - Math.pow(1 - t, 3); }
function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }

export class Game {
  constructor(canvas, hooks) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks || {};
    this.steady = false;
    this.vibrate = true;
    this.phase = 'idle';
    this.decals = [];
    this.parts = [];
    this.floats = [];
    this.notes = [];
    this.appear = {};
    this.lit = {};
    this.cam = { x: 0, z: 0 };
    this.press = 0;
    this.cy = 0.42;
    this.last = performance.now();
    this.grain = this._makeGrain();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this._bindInput();
    this.setup(12345, { mode: 'idle' });
    const loop = (t) => { this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // ---------- setup ----------
  setup(seed, opts) {
    this.mode = opts.mode || 'practice';
    this.steadyRun = !!opts.steady;
    this.run = newRun(seed, this.steadyRun);
    this.events = [];
    this.decals = []; this.parts = []; this.floats = []; this.notes = []; this.lit = {};
    this.appear = { 0: -1e9, 1: -1e9 };
    this.shown = 1;
    const b = this.run.course.get(0);
    this.pl = { x: b.x, z: b.z, y: this.top(b), rot: 0, tip: 0, tipDir: 0, sq: 0 };
    this.anim = null;
    this.press = 0;
    this.landedAt = performance.now();
    this.phase = this.mode === 'idle' ? 'idle' : 'ready';
    const n = this.run.course.get(1);
    this.cam.x = (b.x + n.x) / 2; this.cam.z = (b.z + n.z) / 2;
  }

  start(seed, opts) { this.setup(seed, opts); }

  continueAfterAd() {
    if (!continueRun(this.run)) return false;
    this.events.push('c');
    const b = this.run.course.get(this.run.idx);
    this.pl = { x: b.x, z: b.z, y: this.top(b) + 1.2, rot: 0, tip: 0, tipDir: 0, sq: 0 };
    this.anim = { kind: 'drop', t0: performance.now(), dur: 380, y0: this.pl.y, y1: this.top(b) };
    this.phase = 'jumping';
    return true;
  }

  top(b) { return HEIGHT[b.kind] || 0.3; }

  // ---------- canvas ----------
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.cv.clientWidth || window.innerWidth, h = this.cv.clientHeight || window.innerHeight;
    this.dpr = dpr; this.W = w; this.H = h;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.S = Math.min(w, h * 0.62) / 6.6;
  }

  _makeGrain() {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const g = c.getContext('2d'), img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.random() * 26;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  P(x, z, y) {
    const dx = x - this.cam.x, dz = z - this.cam.z;
    return [this.W / 2 + (dx - dz) * C * this.S, this.H * this.cy - (dx + dz) * 0.5 * this.S - y * this.S];
  }

  // ---------- input ----------
  _bindInput() {
    const down = (e) => {
      if (e.target !== this.cv) return;
      e.preventDefault();
      this.pressStart();
    };
    const up = () => this.pressEnd();
    this.cv.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && this.keysOn) { e.preventDefault(); this.pressStart(); } });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space' && this.keysOn) this.pressEnd(); });
    this.cv.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  pressStart() {
    if (this.phase !== 'ready') return;
    Sound.resume();
    this.phase = 'charging';
    this.chargeT0 = performance.now();
    this.waitMs = this.chargeT0 - this.landedAt;
    Sound.chargeStart(this.steadyRun ? CFG.steadyMaxHold : CFG.maxHold);
    if (this.hooks.onFirstPress) this.hooks.onFirstPress();
  }

  pressEnd() {
    if (this.phase !== 'charging') return;
    Sound.chargeStop();
    const hold = Math.round(performance.now() - this.chargeT0);
    const wait = Math.round(this.waitMs);
    this.doJump(hold, wait);
  }

  doJump(hold, wait) {
    const run = this.run;
    const from = run.course.get(run.idx);
    const y0 = this.pl.y;
    const res = jump(run, hold, wait);
    this.events.push([hold, wait]);
    if (res.bonus) this._bonusFx(from, res.bonus);
    let y1;
    if (res.outcome === 'land') y1 = this.top(res.target);
    else if (res.outcome === 'stay') y1 = this.top(from);
    else y1 = 0;
    const dist = Math.sqrt((res.x - res.fromX) ** 2 + (res.z - res.fromZ) ** 2);
    this.anim = {
      kind: 'jump', t0: performance.now(), dur: 300 + dist * 55,
      x0: res.fromX, z0: res.fromZ, y0, x1: res.x, z1: res.z, y1,
      peak: 0.7 + dist * 0.22, res,
      flip: res.target.dir === 0 ? 1 : -1,
      fromIdx: from.i,
    };
    this.pressRelease = { t0: performance.now(), amount: this.press };
    this.press = 0;
    this.phase = 'jumping';
  }

  _bonusFx(b, amount) {
    if (b.kind === 'radio') { Sound.radio(); this.notesUntil = performance.now() + 1600; this.notesFrom = b; }
    if (b.kind === 'lamp') { Sound.bell(); this.lit[b.i] = true; }
    this._float(b.x, b.z, this.top(b) + 1.2, '+' + amount, COL.turmeric);
    if (this.hooks.onScore) this.hooks.onScore(this.run.score, { bonus: amount, kind: b.kind });
  }

  _float(x, z, y, text, color, small) {
    this.floats.push({ x, z, y, text, color, t0: performance.now(), small });
  }

  _buzz(p) { if (this.vibrate && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} }

  _landed(a) {
    const res = a.res, now = performance.now();
    this.pl.x = a.x1; this.pl.z = a.z1; this.pl.y = a.y1; this.pl.rot = 0;
    if (res.outcome === 'fall') {
      Sound.fall();
      this._buzz(60);
      // tip over in the direction of travel
      this.anim = { kind: 'tip', t0: now, dur: 340, dir: a.flip };
      this.phase = 'falling';
      return;
    }
    const b = res.outcome === 'land' ? res.target : res.from;
    Sound.land(b.kind);
    this._dust(a.x1, a.z1, a.y1, res.perfect ? 10 : 6);
    if (res.outcome === 'land') {
      if (res.perfect) {
        Sound.perfect(res.streak);
        this._buzz([0, 25, 40, 25]);
        // signature: a rice-flour kolam appears on the floor around the block
        this.decals.push({ x: b.x, z: b.z, s: b.half + 0.35, t0: now, streak: res.streak });
        if (this.decals.length > 40) this.decals.shift();
        this._float(a.x1, a.z1, a.y1 + 1.15, res.streak > 1 ? 'Perfect x' + res.streak + '  +' + res.gained : 'Perfect  +' + res.gained, COL.kumkum);
      } else {
        this._buzz(12);
        this._float(a.x1, a.z1, a.y1 + 1.15, '+1', COL.ink, true);
      }
      this.shown = this.run.idx + 1;
      this.run.course.get(this.shown);
      this.appear[this.shown] = now + 120;
      if (this.hooks.onScore) this.hooks.onScore(this.run.score, res);
    }
    this.landedAt = now;
    this.anim = null;
    this.phase = 'ready';
  }

  _dust(x, z, y, n) {
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      this.parts.push({ x, z, y, vx: Math.cos(ang) * 0.9, vz: Math.sin(ang) * 0.9, t0: performance.now(), life: 380 + Math.random() * 200, r: 0.05 + Math.random() * 0.04 });
    }
  }

  // ---------- per frame ----------
  frame(now) {
    const dt = Math.min(50, now - this.last); this.last = now;
    const run = this.run;

    if (this.phase === 'charging') {
      const max = this.steadyRun ? CFG.steadyMaxHold : CFG.maxHold;
      this.press = clamp01((now - this.chargeT0) / max);
    }
    if (this.phase === 'ready' && run.alive) {
      const b = run.course.get(run.idx);
      if (b.bonus && !run.bonusTaken[b.i] && now - this.landedAt >= CFG.bonusWait) {
        const got = claimBonus(run, now - this.landedAt);
        if (got) this._bonusFx(b, got);
      }
    }

    const a = this.anim;
    if (a) {
      const t = clamp01((now - a.t0) / a.dur);
      if (a.kind === 'jump') {
        this.pl.x = a.x0 + (a.x1 - a.x0) * t;
        this.pl.z = a.z0 + (a.z1 - a.z0) * t;
        this.pl.y = a.y0 + (a.y1 - a.y0) * t + 4 * a.peak * t * (1 - t);
        this.pl.rot = Math.PI * 2 * ease(t) * a.flip;
        if (t >= 1) this._landed(a);
      } else if (a.kind === 'tip') {
        this.pl.tip = ease(t) * 1.35 * a.dir;
        if (t >= 1) {
          this.anim = null;
          this.phase = 'dead';
          setTimeout(() => { if (this.hooks.onGameOver) this.hooks.onGameOver(this.result()); }, 450);
        }
      } else if (a.kind === 'drop') {
        this.pl.y = a.y0 + (a.y1 - a.y0) * ease(t);
        if (t >= 1) { this.anim = null; this.phase = 'ready'; this.landedAt = now; Sound.land('kolam'); }
      }
    }

    // camera follows the midpoint of current and next block
    const cur = run.course.get(run.idx), nxt = run.course.get(run.idx + 1);
    const tx = (cur.x + nxt.x) / 2, tz = (cur.z + nxt.z) / 2;
    const k = 1 - Math.exp(-dt / 220);
    this.cy += ((this.mode === 'idle' ? 0.42 : 0.6) - this.cy) * k;
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.z += (tz - this.cam.z) * k;

    this.draw(now);
  }

  result() {
    const r = this.run;
    return { score: r.score, perfects: r.perfects, jumps: r.jumps, continues: r.continues, steady: this.steadyRun, events: this.events.slice(), mode: this.mode, seed: r.course.seed };
  }

  // ---------- drawing ----------
  draw(now) {
    const g = this.ctx, d = this.dpr, S = this.S;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = COL.floor;
    g.fillRect(0, 0, this.W, this.H);
    this._floorLines();
    this._decals(now);

    const run = this.run;
    const lo = Math.max(0, run.idx - 7), hi = this.shown;
    const list = [];
    for (let i = lo; i <= hi; i++) {
      const b = run.course.get(i);
      const at = this.appear[i] ?? -1e9;
      if (now < at) continue;
      const tA = clamp01((now - at) / 320);
      list.push({ b, drop: (1 - ease(tA)) * 1.6, key: b.x + b.z });
    }
    // block under the player gets squashed while charging (and springs back)
    let squashIdx = run.idx, squash = this.press;
    if (this.pressRelease) {
      const t = clamp01((now - this.pressRelease.t0) / 260);
      squash = this.phase === 'charging' ? this.press : this.pressRelease.amount * Math.cos(t * Math.PI * 2.5) * (1 - t);
      squashIdx = this.anim && this.anim.kind === 'jump' ? this.anim.fromIdx : run.idx;
      if (t >= 1 && this.phase !== 'charging') this.pressRelease = null;
    }

    for (const it of list) this._shadow(it.b, it.drop);

    // player sorting key: draw after any block it stands on
    const pl = this.pl;
    let pKey = pl.x + pl.z, under = null;
    for (const it of list) {
      if (onBlock(it.b, pl.x, pl.z) && pl.y >= this.top(it.b) - 0.35) { under = it; pKey = Math.min(pKey, it.key - 1e-4); }
    }
    list.sort((p, q) => q.key - p.key);
    let drawnP = false;
    const drawP = () => {
      const surf = under ? this.top(under.b) * (under.b.i === squashIdx ? 1 - 0.22 * squash : 1) : 0;
      this._playerShadow(pl, surf);
      const yAdj = this.phase === 'charging' ? surf : pl.y;
      this._player(pl.x, pl.z, yAdj, this.phase === 'charging' ? this.press : 0, pl.rot, pl.tip, now);
      drawnP = true;
    };
    for (const it of list) {
      if (!drawnP && it.key < pKey) drawP();
      const sq = it.b.i === squashIdx ? 1 - 0.22 * squash : 1;
      this._block(it.b, this.top(it.b) * sq, it.drop, now);
    }
    if (!drawnP) drawP();

    this._particles(now);
    this._notes(now);
    this._floats(now);

    // paper grain over everything, moves with the floor
    g.save();
    g.globalAlpha = 0.9;
    const pat = g.createPattern(this.grain, 'repeat');
    const [ox, oy] = this.P(0, 0, 0);
    g.translate(ox % 160, oy % 160);
    g.fillStyle = pat;
    g.fillRect(-160, -160, this.W + 320, this.H + 320);
    g.restore();
  }

  _floorLines() {
    const g = this.ctx;
    g.strokeStyle = COL.floorLine; g.lineWidth = 1;
    const step = 2.4, R = 14;
    const cx = Math.round(this.cam.x / step) * step, cz = Math.round(this.cam.z / step) * step;
    g.beginPath();
    for (let i = -R; i <= R; i += step) {
      let [x1, y1] = this.P(cx + i, cz - R, 0), [x2, y2] = this.P(cx + i, cz + R, 0);
      g.moveTo(x1, y1); g.lineTo(x2, y2);
      [x1, y1] = this.P(cx - R, cz + i, 0); [x2, y2] = this.P(cx + R, cz + i, 0);
      g.moveTo(x1, y1); g.lineTo(x2, y2);
    }
    g.stroke();
  }

  // transform so we can draw flat on a horizontal surface in world units
  _plane(x, z, y) {
    const [ox, oy] = this.P(x, z, y), d = this.dpr, S = this.S;
    this.ctx.setTransform(d * C * S, -d * 0.5 * S, d * C * S, d * 0.5 * S, d * ox, d * oy);
  }
  _faceR(b, h) { // the -z face (bottom right on screen)
    const [ox, oy] = this.P(b.x, b.z - b.half, h), d = this.dpr, S = this.S;
    this.ctx.setTransform(d * C * S, -d * 0.5 * S, 0, d * S, d * ox, d * oy);
  }
  _faceL(b, h) { // the -x face (bottom left on screen)
    const [ox, oy] = this.P(b.x - b.half, b.z, h), d = this.dpr, S = this.S;
    this.ctx.setTransform(d * C * S, d * 0.5 * S, 0, d * S, d * ox, d * oy);
  }
  _reset() { const d = this.dpr; this.ctx.setTransform(d, 0, 0, d, 0, 0); }

  _kolam(s, color, alpha, p, lw) {
    const g = this.ctx;
    const k = ease(p);
    g.save();
    g.globalAlpha = alpha;
    g.scale(k, k);
    g.fillStyle = color; g.strokeStyle = color; g.lineWidth = lw || s * 0.09; g.lineCap = 'round';
    const q = s / 1.6;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      g.beginPath(); g.arc(i * q, j * q, s * 0.05, 0, Math.PI * 2); g.fill();
    }
    // loops around the corner dots and a woven ring through the middle
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      g.beginPath(); g.arc(i * q, j * q, q * 0.48, 0, Math.PI * 2); g.stroke();
    }
    g.beginPath();
    g.moveTo(0, -q * 1.55);
    g.quadraticCurveTo(q * 0.55, -q * 0.55, q * 1.55, 0);
    g.quadraticCurveTo(q * 0.55, q * 0.55, 0, q * 1.55);
    g.quadraticCurveTo(-q * 0.55, q * 0.55, -q * 1.55, 0);
    g.quadraticCurveTo(-q * 0.55, -q * 0.55, 0, -q * 1.55);
    g.stroke();
    g.beginPath(); g.arc(0, 0, q * 0.42, 0, Math.PI * 2); g.stroke();
    g.restore();
  }

  _decals(now) {
    for (const dc of this.decals) {
      const t = clamp01((now - dc.t0) / 520);
      this._plane(dc.x, dc.z, 0);
      const fresh = 1 - clamp01((now - dc.t0 - 600) / 1400);
      this._kolam(dc.s, COL.rice, 0.5 + 0.45 * fresh, t, 0.045);
    }
    this._reset();
  }

  _shadow(b, drop) {
    const g = this.ctx, h = this.top(b);
    const off = 0.18 + h * 0.55;
    this._plane(b.x, b.z - off * 0.9, 0);
    g.fillStyle = COL.shadow;
    g.globalAlpha = 1 - drop / 1.8;
    g.beginPath();
    if (b.shape === 'rd') g.arc(0, 0, b.half * 1.02, 0, Math.PI * 2);
    else g.rect(-b.half, -b.half, b.half * 2, b.half * 2);
    g.fill();
    g.globalAlpha = 1;
    this._reset();
  }

  _poly(pts, fill) {
    const g = this.ctx;
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath(); g.fillStyle = fill; g.fill();
  }

  _box(b, h, y0, top, left, right) {
    const a = b.half, x = b.x, z = b.z, P = (x, z, y) => this.P(x, z, y + y0);
    this._poly([P(x - a, z + a, h), P(x - a, z - a, h), P(x - a, z - a, 0), P(x - a, z + a, 0)], left);
    this._poly([P(x - a, z - a, h), P(x + a, z - a, h), P(x + a, z - a, 0), P(x - a, z - a, 0)], right);
    this._poly([P(x - a, z - a, h), P(x + a, z - a, h), P(x + a, z + a, h), P(x - a, z + a, h)], top);
  }

  _cyl(b, h, y0, body, hi, lo, top) {
    const g = this.ctx, S = this.S;
    const [cx, cyT] = this.P(b.x, b.z, h + y0), cyB = cyT + h * S;
    const rx = 1.2247 * b.half * S, ry = 0.7071 * b.half * S;
    g.beginPath();
    g.moveTo(cx - rx, cyT); g.lineTo(cx - rx, cyB);
    g.ellipse(cx, cyB, rx, ry, 0, Math.PI, 0, true);
    g.lineTo(cx + rx, cyT); g.closePath();
    g.fillStyle = body; g.fill();
    g.save(); g.clip();
    g.fillStyle = hi; g.fillRect(cx - rx * 0.62, cyT - ry, rx * 0.28, h * S + ry * 2.2);
    g.fillStyle = lo; g.fillRect(cx + rx * 0.45, cyT - ry, rx * 0.6, h * S + ry * 2.2);
    g.restore();
    g.beginPath(); g.ellipse(cx, cyT, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = top; g.fill();
    return { cx, cyT, cyB, rx, ry };
  }

  _groove(cx, cy, rx, ry, color, w) {
    const g = this.ctx;
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI);
    g.strokeStyle = color; g.lineWidth = w; g.stroke();
  }

  _block(b, h, drop, now) {
    const g = this.ctx, v = b.v;
    switch (b.kind) {
      case 'kolam': {
        const o = b.i === 0 ? 0 : v % 3;
        this._box(b, h, drop, COL.oxide[o], COL.oxideL[o], COL.oxideR[o]);
        this._plane(b.x, b.z, h + drop);
        this._kolam(b.half * 0.78, COL.rice, 0.92, 1, b.half * 0.06);
        break;
      }
      case 'manai': {
        this._box(b, h, drop, COL.wood, COL.woodL, COL.woodR);
        this._plane(b.x, b.z, h + drop);
        g.strokeStyle = COL.grain; g.lineWidth = 0.02;
        for (let i = -3; i <= 3; i++) {
          g.beginPath();
          const y = i * b.half * 0.27;
          g.moveTo(-b.half * 0.95, y);
          g.bezierCurveTo(-b.half * 0.3, y + 0.06 * ((i + v) % 2 ? 1 : -1), b.half * 0.3, y - 0.05, b.half * 0.95, y + 0.02);
          g.stroke();
        }
        // carved notches along both visible sides
        for (const face of ['L', 'R']) {
          face === 'L' ? this._faceL(b, h + drop) : this._faceR(b, h + drop);
          g.fillStyle = 'rgba(255,225,180,0.22)';
          const n = 6, w = (b.half * 2) / n;
          for (let i = 0; i < n; i++) {
            g.beginPath();
            const x0 = (face === 'L' ? -b.half : -b.half) + i * w;
            g.moveTo(x0 + w * 0.15, h * 0.2); g.lineTo(x0 + w * 0.5, h * 0.55); g.lineTo(x0 + w * 0.85, h * 0.2); g.closePath(); g.fill();
          }
        }
        break;
      }
      case 'matchbox': {
        this._box(b, h, drop, COL.label[v], COL.matchSide, COL.matchSideR);
        // strike strip on the right side
        this._faceR(b, h + drop);
        g.fillStyle = '#3b2a1f'; g.fillRect(-b.half * 0.95, h * 0.25, b.half * 1.9, h * 0.5);
        g.fillStyle = 'rgba(255,255,255,0.12)';
        for (let i = 0; i < 26; i++) g.fillRect(-b.half * 0.9 + ((i * 37) % 100) / 100 * b.half * 1.8, h * (0.3 + ((i * 53) % 40) / 100), 0.015, 0.015);
        this._plane(b.x, b.z, h + drop);
        g.strokeStyle = COL.kumkum; g.lineWidth = 0.05;
        g.strokeRect(-b.half * 0.82, -b.half * 0.82, b.half * 1.64, b.half * 1.64);
        g.lineWidth = 0.015; g.strokeRect(-b.half * 0.72, -b.half * 0.72, b.half * 1.44, b.half * 1.44);
        g.fillStyle = COL.kumkum;
        g.beginPath(); g.arc(0, -b.half * 0.12, b.half * 0.26, 0, Math.PI * 2); g.fill();
        g.fillStyle = COL.label[v];
        g.beginPath(); g.arc(0, -b.half * 0.12, b.half * 0.13, 0, Math.PI * 2); g.fill();
        g.fillStyle = COL.ink;
        g.font = `700 ${(b.half * 0.24).toFixed(3)}px "Rozha One", Georgia, serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('HOP BRAND', 0, b.half * 0.42);
        break;
      }
      case 'ammi': {
        this._box(b, h, drop, COL.stone, COL.stoneL, COL.stoneR);
        this._plane(b.x, b.z, h + drop);
        g.fillStyle = 'rgba(40,36,32,0.35)';
        for (let i = 0; i < 40; i++) {
          const px = (((i * 73 + v * 11) % 97) / 97 - 0.5) * b.half * 1.8, py = (((i * 41 + v * 29) % 89) / 89 - 0.5) * b.half * 1.8;
          g.fillRect(px, py, 0.03, 0.012);
        }
        g.fillStyle = 'rgba(255,255,255,0.18)';
        for (let i = 0; i < 18; i++) {
          const px = (((i * 59 + v * 7) % 83) / 83 - 0.5) * b.half * 1.7, py = (((i * 31 + v * 17) % 71) / 71 - 0.5) * b.half * 1.7;
          g.fillRect(px, py, 0.02, 0.02);
        }
        break;
      }
      case 'tiffin': {
        const c = this._cyl(b, h, drop, COL.steel, COL.steelHi, COL.steelLo, COL.steelTop);
        this._groove(c.cx, c.cyT + h * this.S * 0.36, c.rx, c.ry, 'rgba(70,76,82,0.5)', 1.4);
        this._groove(c.cx, c.cyT + h * this.S * 0.7, c.rx, c.ry, 'rgba(70,76,82,0.5)', 1.4);
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.72, c.ry * 0.72, 0, 0, Math.PI * 2);
        g.strokeStyle = 'rgba(120,126,132,0.6)'; g.lineWidth = 1.2; g.stroke();
        g.beginPath(); g.ellipse(c.cx - c.rx * 0.25, c.cyT - c.ry * 0.2, c.rx * 0.3, c.ry * 0.16, 0, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,0.45)'; g.fill();
        break;
      }
      case 'enamel': {
        const base = COL.enamel[v];
        const c = this._cyl(b, h, drop, base, 'rgba(255,255,255,0.18)', 'rgba(0,0,0,0.16)', COL.steelTop);
        // painted flower band on the front
        const by = c.cyT + h * this.S * 0.5;
        for (let i = 0; i < 9; i++) {
          const th = 0.15 + (i / 8) * (Math.PI - 0.3);
          const fx = c.cx + Math.cos(th) * c.rx * 0.98, fy = by + Math.sin(th) * c.ry;
          g.fillStyle = v === 3 ? COL.kumkum : '#f6ecd8';
          for (let p = 0; p < 5; p++) {
            const pa = p * 1.2566;
            g.beginPath(); g.arc(fx + Math.cos(pa) * 3, fy + Math.sin(pa) * 2.2, 2, 0, Math.PI * 2); g.fill();
          }
          g.fillStyle = v === 3 ? '#2e5a87' : COL.turmeric;
          g.beginPath(); g.arc(fx, fy, 1.6, 0, Math.PI * 2); g.fill();
        }
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.8, c.ry * 0.8, 0, 0, Math.PI * 2);
        g.fillStyle = base; g.fill();
        break;
      }
      case 'urli': {
        const c = this._cyl(b, h, drop, COL.brass, COL.brassHi, COL.brassLo, COL.brassTop);
        g.strokeStyle = 'rgba(120,80,20,0.55)'; g.lineWidth = 1;
        for (const k of [0.82, 0.6, 0.38]) { g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * k, c.ry * k, 0, 0, Math.PI * 2); g.stroke(); }
        this._groove(c.cx, c.cyT + h * this.S * 0.25, c.rx, c.ry, 'rgba(110,70,10,0.5)', 1.2);
        break;
      }
      case 'radio': {
        this._box(b, h, drop, COL.radioTop, COL.radio, COL.radioR);
        this._faceR(b, h + drop);
        g.fillStyle = 'rgba(0,0,0,0.35)';
        for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
          g.beginPath(); g.arc(-b.half * 0.7 + i * b.half * 0.28, h * 0.3 + j * h * 0.2, 0.028, 0, Math.PI * 2); g.fill();
        }
        this._faceL(b, h + drop);
        g.fillStyle = '#e9d9b0'; g.fillRect(-b.half * 0.7, h * 0.28, b.half * 1.4, h * 0.22);
        g.fillStyle = COL.kumkum; g.fillRect(-b.half * 0.1 + Math.sin(now / 700) * b.half * 0.4, h * 0.28, 0.02, h * 0.22);
        this._plane(b.x, b.z, h + drop);
        g.fillStyle = '#3b2a1f';
        g.beginPath(); g.arc(b.half * 0.55, -b.half * 0.55, b.half * 0.16, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(b.half * 0.15, -b.half * 0.62, b.half * 0.11, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(60,40,30,0.35)'; g.lineWidth = 0.02;
        g.strokeRect(-b.half * 0.8, -b.half * 0.8, b.half * 1.6, b.half * 1.6);
        break;
      }
      case 'lamp': {
        this._box(b, h, drop, '#403a35', '#34302c', '#282522');
        this._plane(b.x, b.z, h + drop);
        this._kolam(b.half * 0.55, COL.rice, 0.7, 1, b.half * 0.05);
        this._reset();
        // small brass kuthu vilakku at the back corner
        const [lx, ly] = this.P(b.x + b.half * 0.62, b.z + b.half * 0.62, h + drop);
        const S = this.S;
        g.fillStyle = COL.brassLo;
        g.beginPath(); g.ellipse(lx, ly, S * 0.13, S * 0.06, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = COL.brass; g.fillRect(lx - S * 0.025, ly - S * 0.42, S * 0.05, S * 0.42);
        g.beginPath(); g.ellipse(lx, ly - S * 0.42, S * 0.12, S * 0.045, 0, 0, Math.PI * 2); g.fillStyle = COL.brassHi; g.fill();
        if (this.lit[b.i]) {
          const fl = 1 + Math.sin(now / 90) * 0.08;
          g.fillStyle = '#f2b33a';
          g.beginPath();
          g.moveTo(lx + S * 0.07, ly - S * 0.46);
          g.quadraticCurveTo(lx + S * 0.1, ly - S * 0.55 * fl, lx + S * 0.08, ly - S * 0.66 * fl);
          g.quadraticCurveTo(lx + S * 0.03, ly - S * 0.53, lx + S * 0.07, ly - S * 0.46);
          g.fill();
        }
        break;
      }
    }
    this._reset();
  }

  _playerShadow(pl, surf) {
    const g = this.ctx;
    const above = Math.max(0, pl.y - surf);
    this._plane(pl.x, pl.z, surf);
    g.fillStyle = 'rgba(70,30,12,' + (0.22 / (1 + above)).toFixed(3) + ')';
    const r = 0.2 / (1 + above * 0.4);
    g.beginPath(); g.arc(0.02, -0.05, r, 0, Math.PI * 2); g.fill();
    this._reset();
  }

  // the hopper: a small figure in a white veshti with a gold border,
  // a kumkum-red shirt and a turmeric towel over the shoulder
  _player(x, z, y, press, rot, tip, now) {
    const g = this.ctx, S = this.S;
    const [px, py] = this.P(x, z, y);
    const breathe = this.phase === 'idle' || this.phase === 'ready' ? Math.sin(now / 420) * 0.012 : 0;
    const sy = 1 - 0.32 * press + breathe, sx = 1 + 0.12 * press;
    g.save();
    g.translate(px, py);
    if (tip) g.rotate(tip);
    if (rot) { g.translate(0, -0.45 * S); g.rotate(rot); g.translate(0, 0.45 * S); }
    g.scale(sx, sy);
    const u = S;
    // veshti
    g.fillStyle = COL.veshti;
    g.beginPath();
    g.moveTo(-0.17 * u, 0); g.lineTo(0.17 * u, 0); g.lineTo(0.14 * u, -0.38 * u); g.lineTo(-0.14 * u, -0.38 * u); g.closePath(); g.fill();
    g.fillStyle = '#d4a23a'; g.fillRect(-0.17 * u, -0.045 * u, 0.34 * u, 0.035 * u);
    g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0.02 * u, -0.38 * u, 0.13 * u, 0.38 * u);
    // shirt
    g.fillStyle = COL.kumkum;
    g.beginPath();
    g.moveTo(-0.15 * u, -0.36 * u); g.lineTo(0.15 * u, -0.36 * u); g.lineTo(0.16 * u, -0.62 * u);
    g.quadraticCurveTo(0.16 * u, -0.7 * u, 0.07 * u, -0.71 * u); g.lineTo(-0.07 * u, -0.71 * u);
    g.quadraticCurveTo(-0.16 * u, -0.7 * u, -0.16 * u, -0.62 * u); g.closePath(); g.fill();
    // towel over the shoulder
    g.fillStyle = COL.turmeric;
    g.beginPath();
    g.moveTo(-0.13 * u, -0.7 * u); g.lineTo(-0.03 * u, -0.71 * u); g.lineTo(0.16 * u, -0.44 * u); g.lineTo(0.15 * u, -0.37 * u); g.closePath(); g.fill();
    // head
    g.fillStyle = COL.skin;
    g.beginPath(); g.arc(0.01 * u, -0.86 * u, 0.15 * u, 0, Math.PI * 2); g.fill();
    g.fillStyle = COL.hair;
    g.beginPath(); g.arc(-0.01 * u, -0.9 * u, 0.15 * u, Math.PI * 0.92, Math.PI * 2.08); g.fill();
    g.fillStyle = COL.kumkum;
    g.beginPath(); g.arc(0.06 * u, -0.86 * u, 0.018 * u, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  _particles(now) {
    const g = this.ctx;
    this.parts = this.parts.filter((p) => now - p.t0 < p.life);
    for (const p of this.parts) {
      const t = (now - p.t0) / p.life;
      const [sx, sy] = this.P(p.x + p.vx * ease(t) * 0.5, p.z + p.vz * ease(t) * 0.5, p.y + t * 0.15);
      g.fillStyle = 'rgba(251,246,234,' + (0.85 * (1 - t)).toFixed(3) + ')';
      g.beginPath(); g.arc(sx, sy, p.r * this.S * (1 + t), 0, Math.PI * 2); g.fill();
    }
  }

  _notes(now) {
    const g = this.ctx, S = this.S;
    if (this.notesUntil && now < this.notesUntil && (!this._lastNote || now - this._lastNote > 260)) {
      this._lastNote = now;
      const b = this.notesFrom;
      this.notes.push({ x: b.x + (Math.random() - 0.5) * 0.4, z: b.z, y: this.top(b) + 0.4, t0: now, dx: (Math.random() - 0.5) * 30 });
    }
    this.notes = this.notes.filter((n) => now - n.t0 < 1400);
    for (const n of this.notes) {
      const t = (now - n.t0) / 1400;
      const [sx, sy] = this.P(n.x, n.z, n.y + t * 1.4);
      g.globalAlpha = 1 - t;
      g.fillStyle = COL.ink;
      const x = sx + n.dx * t, r = S * 0.05;
      g.beginPath(); g.ellipse(x, sy, r * 1.2, r * 0.85, -0.4, 0, Math.PI * 2); g.fill();
      g.fillRect(x + r * 0.95, sy - S * 0.22, S * 0.018, S * 0.22);
      g.fillRect(x + r * 0.95, sy - S * 0.22, S * 0.09, S * 0.03);
      g.globalAlpha = 1;
    }
  }

  _floats(now) {
    const g = this.ctx;
    this.floats = this.floats.filter((f) => now - f.t0 < 1100);
    for (const f of this.floats) {
      const t = (now - f.t0) / 1100;
      const [sx, sy] = this.P(f.x, f.z, f.y + ease(t) * 0.5);
      g.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      g.fillStyle = f.color;
      g.font = `${f.small ? 22 : 26}px "Rozha One", Georgia, serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(f.text, sx, sy);
      g.globalAlpha = 1;
    }
  }

  // draws a small still scene for the share card
  drawCardScene(ctx, w, h, score) {
    const save = { ctx: this.ctx, W: this.W, H: this.H, S: this.S, dpr: this.dpr, cam: { ...this.cam }, phase: this.phase, cy: this.cy };
    this.ctx = ctx; this.W = w; this.H = h; this.dpr = 1; this.S = w / 7.6; this.phase = 'card'; this.cy = 0.56;
    const course = this.run.course;
    const i0 = Math.max(0, this.run.idx - 1);
    const a = course.get(i0), b = course.get(i0 + 1), c = course.get(i0 + 2);
    this.cam = { x: (a.x + c.x) / 2, z: (a.z + c.z) / 2 };
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    ctx.fillStyle = COL.floor; ctx.fillRect(0, 0, w, h);
    this._floorLines();
    this._plane(b.x, b.z, 0); this._kolam(b.half + 0.35, COL.rice, 0.9, 1, 0.045); this._reset();
    for (const k of [c, b, a]) this._shadow(k, 0);
    this._block(c, this.top(c), 0, 0);
    this._block(b, this.top(b), 0, 0);
    this._player(b.x, b.z, this.top(b), 0, 0, 0, 0);
    this._block(a, this.top(a), 0, 0);
    ctx.restore();
    Object.assign(this, save);
  }
}
