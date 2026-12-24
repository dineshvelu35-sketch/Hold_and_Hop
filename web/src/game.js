// Hold & Hop - game loop and drawing (canvas 2D, isometric).
//
// How it stays smooth on slow phones:
//  - the floor (colour, tiles, light) is plain CSS behind a see-through canvas,
//    so the canvas never repaints the whole screen
//  - every object, the doll, each rangoli and each bit of floating text is drawn
//    ONCE into a small picture (a sprite) and then just stamped each frame
//  - if frames still come slowly, the drawing resolution steps down by itself
import { newRun, jump, continueRun, claimBonus, CFG, onBlock, LESSON, makeLesson, holdToDistance } from '../../shared/sim.js';
import { Sound } from './audio.js';
import { DOLLS, FACES, paintBody, paintHead, paintArms, paintHeadLive } from './doll.js';

const C = 0.8660254;
const TAU = Math.PI * 2;

// how tall each object looks (visual only, the rules ignore height)
const HEIGHT = { tile: 0.2, matchbox: 0.34, carrom: 0.18, trunk: 0.5, tiffin: 0.62, enamel: 0.62, urli: 0.36, tabla: 0.58, radio: 0.58, thali: 0.14 };

// Three looks. Same objects, different world around them.
export const LOOKS = {
  colour: {
    label: 'Colour',
    floors: ['#74cbbd', '#f6a590', '#8ec6ef', '#f39bb8', '#a8d78c', '#bdabf1'],
    tile: { check: 'rgba(255,255,255,0.08)', joint: 'rgba(255,255,255,0.24)', stud: 'rgba(40,20,70,0.11)' },
    kolam: '#ffffff', ink: '#1f1b2d',
    shadow: 'rgba(38,22,58,0.30)', soft: true, smooth: true, outline: null,
    font: '"Baloo 2"', weight: 800,
  },
  clean: {
    label: 'Clean',
    floors: ['#ebe9e4'],
    tile: { check: 'rgba(255,255,255,0.4)', joint: 'rgba(60,50,40,0.07)', stud: 'rgba(60,50,40,0.08)' },
    kolam: '#e2483a', ink: '#1f1b2d',
    shadow: 'rgba(52,44,38,0.24)', soft: true, smooth: true, outline: null,
    font: '"Baloo 2"', weight: 800,
  },
  print: {
    label: 'Print',
    floors: ['#f4c22b', '#f0603f', '#2aa9a0', '#f191b2'],
    tile: { check: 'rgba(255,255,255,0.12)', joint: 'rgba(27,23,20,0.16)', stud: 'rgba(27,23,20,0.2)' },
    kolam: '#fffdf4', ink: '#1b1714',
    shadow: 'rgba(27,23,20,0.5)', soft: false, smooth: false, outline: '#1b1714',
    font: '"Rozha One"', weight: 400,
  },
};

// ---------- colour helpers ----------
function rgbOf(c) {
  if (c[0] === '#') { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const m = c.match(/\d+/g); return [+m[0], +m[1], +m[2]];
}
function mix(a, b, t) {
  const p = rgbOf(a), q = rgbOf(b);
  return `rgb(${Math.round(p[0] + (q[0] - p[0]) * t)},${Math.round(p[1] + (q[1] - p[1]) * t)},${Math.round(p[2] + (q[2] - p[2]) * t)})`;
}
const shades = new Map();
function lite(c, t) { const k = c + '+' + t; let v = shades.get(k); if (!v) { v = mix(c, '#ffffff', t); shades.set(k, v); } return v; }
function dark(c, t) { const k = c + '-' + t; let v = shades.get(k); if (!v) { v = mix(c, '#000000', t); shades.set(k, v); } return v; }

// ---------- materials, sampled from the real things ----------
const STEEL = [[0, '#8d97a2'], [0.1, '#dfe5ea'], [0.26, '#ffffff'], [0.42, '#c2cad1'], [0.7, '#8a949f'], [0.9, '#aeb7c0'], [1, '#98a2ac']];
const BRASS = [[0, '#a8730f'], [0.1, '#eec65a'], [0.26, '#ffeaa6'], [0.44, '#dca733'], [0.72, '#a56f10'], [0.9, '#c89426'], [1, '#b17d17']];
const WOOD = [[0, '#5a2c16'], [0.14, '#a0603a'], [0.3, '#b87648'], [0.55, '#8a4d2c'], [1, '#55290f']];
// Athangudi tile colourways: red, mustard, blue, emerald on cream
const TILE = [
  { base: '#fbf0d9', a: '#e2483a', b: '#1f8a64', c: '#f2b632' },
  { base: '#f2b632', a: '#fbf0d9', b: '#2e63c5', c: '#e2483a' },
  { base: '#2e63c5', a: '#fbf0d9', b: '#f2b632', c: '#e2483a' },
  { base: '#1f8a64', a: '#fbf0d9', b: '#e2483a', c: '#f2b632' },
];
const LABEL = ['#f6c531', '#ef5a3c', '#22a39a', '#f28fb1'];
const TRUNK = ['#19a08f', '#3f7fd6', '#e25595', '#f0a12b'];
const ENAMEL = ['#2f6fd0', '#19a08f', '#ef4b3b', '#fbf3e2'];
const BLOOM = ['#f7941d', '#f27aa5', '#ffd23f', '#ffffff', '#f7941d', '#e2483a'];
const RANGOLI = ['#e8457e', '#f7b52e', '#2fa66a', '#3f7fd6'];
const PETAL = ['#f7941d', '#ffc93c', '#f0603f', '#ffffff', '#f7941d'];
const COINS = [
  [[0, 0, 'q'], [0.13, 0.05, 'w'], [-0.1, 0.09, 'b'], [0.02, -0.14, 'w']],
  [[0, 0, 'q'], [-0.3, 0.36, 'b'], [0.42, -0.2, 'w']],
  [[0.05, 0.02, 'q'], [0.36, 0.4, 'w'], [-0.42, -0.1, 'b'], [-0.1, 0.46, 'w']],
  [[0, 0, 'q'], [0.14, -0.02, 'b'], [-0.06, 0.13, 'w'], [-0.08, -0.12, 'b'], [0.5, 0.3, 'w']],
];
const FLOAT = [[-0.3, -0.22, 0.2, 0], [0.26, -0.3, 0.17, 1], [0.32, 0.2, 0.2, 2], [-0.14, 0.36, 0.16, 3], [0.02, 0.02, 0.15, 5], [-0.5, 0.14, 0.13, 1]];

// the home screen always plays this one course, so it never gives away today's
export const DEMO_SEED = 131;

function ease(t) { return 1 - Math.pow(1 - t, 3); }
function clamp01(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
function newCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }

export class Game {
  constructor(canvas, hooks, layers) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks || {};
    this.floorEl = (layers && layers.floor) || null;
    this.lookName = 'colour';
    this.look = LOOKS.colour;
    this.dollName = 'bommi';
    this.who = DOLLS.bommi;
    this.vibrate = true;
    this.paused = false;
    this.keysOn = false;
    this.cam = { x: 0, z: 0 };
    this.cy = 0.44;
    this.idleCy = 0.44; // where the home screen scene sits, set by the layout
    this.quality = 2;   // most device pixels drawn per CSS pixel; steps down by itself on slow phones
    this.lite = false;
    this.ft = 16; this.slowMs = 0;
    this.blkCache = new Map();
    this.shCache = new Map();
    this.petals = [];
    this.last = performance.now();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this._bindInput();
    this.setup(DEMO_SEED, { mode: 'idle' });
    const loop = (t) => { if (!this.paused) this.frame(t); else this.last = t; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // ---------- setup ----------
  setLook(name) {
    if (!LOOKS[name]) name = 'colour';
    this.lookName = name;
    this.look = LOOKS[name];
    this.flush();
    this._floorLayer();
    const f = this.look.floors;
    this.floorTo = f[(this.stage || 0) % f.length];
    this._emitFloor();
  }

  setDoll(name) {
    if (!DOLLS[name]) name = 'bommi';
    this.dollName = name;
    this.who = DOLLS[name];
    this.plSprite = null; this.plShadow = null;
  }

  // the hopper: where it is, how it leans, and the spring its head sits on
  _newPl(b, y) {
    return { x: b.x, z: b.z, y, rot: 0, tip: 0, alpha: 1, wob0: -1e9, wobDir: 1, hb: 0, hv: 0, hy: 0, hyv: 0, joy0: -1e9, blink: Math.random() * 3000 };
  }

  setup(seed, opts) {
    this.mode = opts.mode || 'practice';
    this.auto = this.mode === 'idle'; // home screen: the doll plays by itself
    this.steadyRun = !!opts.steady && !this.auto;
    // the tutorial: a fixed course with one hop of every distance. The landing dot shows for the
    // first hops, then goes away, and comes back for one try after a miss.
    this.lesson = this.mode === 'lesson' ? { step: 0, total: LESSON.length, dotSteps: 3, help: false, aim: 0, done: false } : null;
    this.run = newRun(seed, this.steadyRun, this.lesson ? makeLesson() : null);
    this.events = [];
    this.decals = []; this.parts = []; this.floats = []; this.notes = []; this.petals = []; this.ripples = []; this.trail = []; this.lit = {};
    this.appear = { 0: -1e9, 1: -1e9 };
    this.shown = 1;
    this.blkCache.clear(); this.shCache.clear();
    const b = this.run.course.get(0);
    this.pl = this._newPl(b, this.top(b));
    this.anim = null;
    this.press = 0;
    this.pressRelease = null;
    this.landDip = null;
    this.landedAt = performance.now();
    this.phase = 'ready';
    const n = this.run.course.get(1);
    this.cam.x = (b.x + n.x) / 2; this.cam.z = (b.z + n.z) / 2;
    this.stage = 0;
    this.floorTo = this.look.floors[0];
    this._emitFloor();
    this._prepare(0); this._prepare(1); this._prepare(2);
  }

  start(seed, opts) { this.setup(seed, opts); }

  continueAfterAd() {
    if (!continueRun(this.run)) return false;
    this.events.push('c');
    const b = this.run.course.get(this.run.idx);
    this.pl = this._newPl(b, this.top(b) + 1.4);
    this.anim = { kind: 'drop', t0: performance.now(), dur: 420, y0: this.pl.y, y1: this.top(b) };
    this.phase = 'jumping';
    return true;
  }

  top(b) { return HEIGHT[b.kind] || 0.3; }
  _emitFloor() { if (this.hooks.onFloor) this.hooks.onFloor(this.floorTo); }
  _snd(name, a) { if (!this.auto) Sound[name](a); }

  // throw away every cached picture (after a resize, a look change, or once the fonts have loaded)
  flush() {
    this.blkCache.clear(); this.shCache.clear();
    this.plSprite = null; this.plShadow = null; this.dots = null;
    for (const d of this.decals || []) d.sp = null;
    for (const f of this.floats || []) f.sp = null;
  }

  // ---------- canvas and floor ----------
  resize() {
    const dpr = Math.min(this.quality, window.devicePixelRatio || 1);
    const w = this.cv.clientWidth || window.innerWidth, h = this.cv.clientHeight || window.innerHeight;
    this.dpr = dpr; this.W = w; this.H = h;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.S = Math.min(w, h * 0.6, 560) / 5.7;
    this.flush();
    this._floorLayer();
  }

  // One floor tile pattern: big mosaic tiles, every other one a shade lighter,
  // with a small dark stud where four meet. It repeats, so it only needs drawing once.
  _floorTile(S, d) {
    const T = 2.4, L = this.look.tile;
    const pw = Math.round(2 * T * C * S), ph = Math.round(T * S);
    const cv = newCanvas(pw * d, ph * d), g = cv.getContext('2d');
    g.scale(cv.width / pw, cv.height / ph);
    g.fillStyle = L.check;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(pw, 0); g.lineTo(pw / 2, ph / 2); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(0, ph); g.lineTo(pw, ph); g.lineTo(pw / 2, ph / 2); g.closePath(); g.fill();
    g.strokeStyle = L.joint; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(pw, ph); g.moveTo(pw, 0); g.lineTo(0, ph); g.stroke();
    g.fillStyle = L.stud;
    const sx = pw * 0.07, sy = ph * 0.07;
    for (const [x, y] of [[0, 0], [pw, 0], [0, ph], [pw, ph], [pw / 2, ph / 2]]) {
      g.beginPath(); g.moveTo(x, y - sy); g.lineTo(x + sx, y); g.lineTo(x, y + sy); g.lineTo(x - sx, y); g.closePath(); g.fill();
    }
    return { cv, pw, ph, T };
  }

  // The floor is a CSS layer behind the canvas. The phone's compositor slides it, which costs almost nothing.
  _floorLayer() {
    const el = this.floorEl;
    if (!el) return;
    const t = this.tile = this._floorTile(this.S, Math.min(2, this.dpr));
    el.style.backgroundImage = `url(${t.cv.toDataURL('image/png')})`;
    el.style.backgroundSize = `${t.pw}px ${t.ph}px`;
    el.style.left = -t.pw + 'px'; el.style.top = -t.ph + 'px';
    el.style.width = `calc(100% + ${t.pw * 2}px)`; el.style.height = `calc(100% + ${t.ph * 2}px)`;
    this.floorPos = '';
  }

  _moveFloor() {
    const el = this.floorEl, t = this.tile;
    if (!el || !t) return;
    const kx = t.pw / (2 * t.T), ky = t.ph / (2 * t.T);
    let x = (this.W / 2 - (this.cam.x - this.cam.z) * kx) % t.pw, y = (this.H * this.cy + (this.cam.x + this.cam.z) * ky) % t.ph;
    if (x < 0) x += t.pw;
    if (y < 0) y += t.ph;
    const key = x.toFixed(1) + 'px,' + y.toFixed(1) + 'px';
    if (key !== this.floorPos) { this.floorPos = key; el.style.transform = `translate3d(${key},0)`; }
  }

  P(x, z, y) {
    const dx = x - this.cam.x, dz = z - this.cam.z;
    return [this.W / 2 + (dx - dz) * C * this.S, this.H * this.cy - (dx + dz) * 0.5 * this.S - y * this.S];
  }

  // ---------- input ----------
  _bindInput() {
    this.cv.addEventListener('pointerdown', (e) => { e.preventDefault(); this.pressStart(); });
    const up = () => this.pressEnd();
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', up);
    window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat && this.keysOn) { e.preventDefault(); this.pressStart(); } });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space' && this.keysOn) this.pressEnd(); });
    this.cv.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  pressStart() {
    if (this.auto || this.phase !== 'ready') return;
    Sound.resume();
    this.phase = 'charging';
    this.chargeT0 = performance.now();
    this.waitMs = this.chargeT0 - this.landedAt;
    Sound.chargeStart(this.steadyRun ? CFG.steadyMaxHold : CFG.maxHold);
    if (this.hooks.onPress) this.hooks.onPress();
  }

  pressEnd() {
    if (this.auto || this.phase !== 'charging') return;
    Sound.chargeStop();
    this.doJump(Math.round(performance.now() - this.chargeT0), Math.round(this.waitMs));
  }

  // home screen demo: hold exactly long enough for a perfect landing
  _autoplay(now) {
    const r = this.run;
    if (this.phase === 'ready' && r.idx > 140) {
      this.setup(r.course.seed, { mode: 'idle' });
    } else if (this.phase === 'ready' && now - this.landedAt > 720) {
      const t = r.course.get(r.idx + 1);
      this.autoHold = Math.sqrt((t.x - r.x) ** 2 + (t.z - r.z) ** 2) / CFG.speed;
      this.phase = 'charging'; this.chargeT0 = now; this.waitMs = 0;
    } else if (this.phase === 'charging' && now - this.chargeT0 >= this.autoHold) {
      this.doJump(this.autoHold, 0);
    }
  }

  doJump(hold, wait) {
    const run = this.run;
    const from = run.course.get(run.idx);
    const y0 = this.top(from);
    const res = jump(run, hold, wait);
    if (!this.auto) this.events.push([hold, wait]);
    if (res.bonus) this._bonusFx(from, res.bonus);
    let y1 = 0;
    if (res.outcome === 'land') y1 = this.top(res.target);
    else if (res.outcome === 'stay') y1 = this.top(from);
    const dist = Math.sqrt((res.x - res.fromX) ** 2 + (res.z - res.fromZ) ** 2);
    this.anim = {
      kind: 'jump', t0: performance.now(), dur: 300 + dist * 55,
      x0: res.fromX, z0: res.fromZ, y0, x1: res.x, z1: res.z, y1,
      peak: 0.75 + dist * 0.22, res,
      flip: res.target.dir === 0 ? 1 : -1,
    };
    this.pl.hv -= this.anim.flip * 0.0035; this.pl.hyv += 0.0009; // the head is a beat late leaving
    this.pressRelease = { t0: performance.now(), amount: this.press, idx: from.i };
    this.press = 0;
    this.trail = [];
    this.phase = 'jumping';
  }

  _bonusFx(b, amount) {
    if (b.kind === 'radio') { this._snd('radio'); this.notesUntil = performance.now() + 1600; this.notesFrom = b; }
    if (b.kind === 'thali') { this._snd('bell'); this.lit[b.i] = true; }
    this._float(b.x, b.z, this.top(b) + this._tall() + 0.26, '+' + amount + ' bonus', true);
    if (!this.auto && this.hooks.onScore) this.hooks.onScore(this.run.score, { bonus: amount });
  }

  _float(x, z, y, text, big) {
    if (this.auto) return;
    this.floats.push({ x, z, y, text, big, t0: performance.now(), sp: null });
  }

  _buzz(p) { if (!this.auto && this.vibrate && navigator.vibrate) try { navigator.vibrate(p); } catch (e) {} }

  _landed(a) {
    const res = a.res, now = performance.now();
    const pl = this.pl, run = this.run;
    pl.x = a.x1; pl.z = a.z1; pl.y = a.y1; pl.rot = 0;
    if (res.outcome === 'fall') {
      this._snd('fall');
      this._buzz(60);
      const went = Math.sqrt((res.x - res.fromX) ** 2 + (res.z - res.fromZ) ** 2), need = Math.sqrt((res.target.x - res.fromX) ** 2 + (res.target.z - res.fromZ) ** 2);
      this.anim = { kind: 'tip', t0: now, dur: 420, dir: a.flip, short: went < need };
      this.phase = 'falling';
      return;
    }
    const b = res.outcome === 'land' ? res.target : res.from;
    this._snd('land', b.kind);
    this.landDip = { idx: b.i, t0: now }; // the object gives a little under the doll
    pl.wob0 = now; pl.wobDir = a.flip;    // the doll wobbles like a roly-poly
    pl.hv += a.flip * 0.0078; pl.hyv += 0.0012; // and its head nods on, the way a thalaiyatti bommai's does
    if (res.outcome === 'land' && res.perfect) pl.joy0 = now;
    if (res.outcome === 'land') {
      if (res.perfect) {
        this._snd('perfect', res.streak);
        this._buzz([0, 25, 40, 25]);
        // signature: a rangoli blooms on the floor around the object
        const reach = (b.shape === 'sq' ? b.half * 1.42 : b.half) + 0.4;
        this.decals.push({ x: b.x, z: b.z, r0: b.half * 0.7, r1: reach, t0: now, streak: res.streak, rot: (b.i * 0.7) % 0.39, sp: null });
        if (this.decals.length > (this.lite ? 6 : 10)) this.decals.shift();
        this.ripples.push({ x: b.x, z: b.z, r: reach, t0: now });
        this._burst(a.x1, a.z1, a.y1);
        this._float(a.x1, a.z1, a.y1 + this._tall() + 0.2, res.streak > 1 ? `Perfect x${res.streak}  +${res.gained}` : `Perfect  +${res.gained}`, true);
      } else {
        this._buzz(12);
        this._dust(a.x1, a.z1, a.y1, 6);
        this._float(a.x1, a.z1, a.y1 + this._tall() + 0.16, '+1', false);
      }
      this.shown = run.idx + 1;
      run.course.get(this.shown);
      this.appear[this.shown] = now + 40;
      // draw the one after that now, while little is moving, so the next landing has nothing to wait for
      const ahead = run.idx + 2;
      setTimeout(() => { if (this.run === run) this._prepare(ahead); }, 380);
      for (const k of this.blkCache.keys()) if (parseInt(k, 10) < run.idx - 8) this.blkCache.delete(k);
      for (const k of this.shCache.keys()) if (k < run.idx - 8) this.shCache.delete(k);
      const f = this.look.floors, st = Math.floor(run.idx / 10);
      if (st !== this.stage) { this.stage = st; this.floorTo = f[st % f.length]; this._emitFloor(); }
      if (!this.auto && !this.lesson && this.hooks.onScore) this.hooks.onScore(run.score, res);
      if (!this.auto && !this.lesson && this.hooks.onSpecial) this.hooks.onSpecial(!!b.bonus);
    }
    this.landedAt = now;
    this.anim = null;
    this.phase = 'ready';
    if (this.lesson) this._lessonLanded(res);
  }

  // ---------- the tutorial ----------
  _tell(info) { if (this.hooks.onLesson) this.hooks.onLesson(Object.assign({ step: this.lesson.step, total: this.lesson.total }, info)); }

  _lessonLanded(res) {
    const L = this.lesson;
    if (res.outcome === 'stay') { L.help = true; this._tell({ kind: 'stay' }); return; }
    L.step = this.run.idx; L.help = false; L.aim = 0;
    if (L.step >= L.total) {
      L.done = true;
      this.phase = 'done'; // nothing more to hop to: wait for the player to start the real game
      this.celebrate();
      this._tell({ kind: 'done' });
    } else this._tell({ kind: 'step', dot: L.step < L.dotSteps });
  }

  // nobody loses in the tutorial: after a miss the doll drops back on the same plate
  _lessonRetry(short) {
    const run = this.run, b = run.course.get(run.idx), L = this.lesson;
    run.alive = true; run.x = b.x; run.z = b.z; run.streak = 0;
    L.help = true; L.aim = 0;
    this.pl = this._newPl(b, this.top(b) + 1.4);
    this.anim = { kind: 'drop', t0: performance.now(), dur: 420, y0: this.pl.y, y1: this.top(b) };
    this.phase = 'jumping';
    this._tell({ kind: 'miss', short });
  }

  // the landing dot: slides out along the jump as you hold, green when it is on the next plate
  _guide(now) {
    const L = this.lesson;
    if (!L || L.done) return;
    if (this.phase !== 'charging' || !(L.step < L.dotSteps || L.help)) {
      if (L.aim) { L.aim = 0; this._tell({ kind: 'aim', state: 0 }); }
      return;
    }
    const run = this.run, from = run.course.get(run.idx), t = run.course.get(run.idx + 1);
    const d = holdToDistance(now - this.chargeT0, run.steady);
    let dx = t.x - run.x, dz = t.z - run.z;
    const len = Math.sqrt(dx * dx + dz * dz) || 1;
    dx /= len; dz /= len;
    const y0 = this.top(from), y1 = this.top(t);
    const high = (q) => y0 + (y1 - y0) * Math.min(1, q / len) + 0.02;
    const x = run.x + dx * d, z = run.z + dz * d;
    const state = onBlock(t, x, z) ? 1 : d > len ? 2 : 0; // not there yet, on the plate, gone past
    if (state !== L.aim) { L.aim = state; this._tell({ kind: 'aim', state }); }
    const g = this.ctx, S = this.S, ink = this.look.ink;
    // small dots from the doll out to the mark
    g.fillStyle = '#ffffff'; g.strokeStyle = ink; g.lineWidth = 1;
    for (let q = 0.34; q < d - 0.2; q += 0.24) {
      const [sx, sy] = this.P(run.x + dx * q, run.z + dz * q, high(q));
      g.beginPath(); g.arc(sx, sy, S * 0.032, 0, TAU); g.fill(); g.stroke();
    }
    // a ring round the plate when it is time to let go
    if (state === 1) {
      this._plane(t.x, t.z, 0);
      g.strokeStyle = '#17a558'; g.lineWidth = 0.09;
      g.globalAlpha = 0.65 + 0.35 * Math.sin(now / 90);
      g.beginPath(); g.arc(0, 0, (t.shape === 'sq' ? t.half * 1.42 : t.half) + 0.22, 0, TAU); g.stroke();
      g.globalAlpha = 1;
    }
    // the mark itself, lying flat
    this._plane(x, z, high(d));
    g.fillStyle = state === 1 ? '#17a558' : state === 2 ? '#e2483a' : '#ffffff';
    g.strokeStyle = ink; g.lineWidth = 0.05;
    g.beginPath(); g.arc(0, 0, state === 1 ? 0.2 + 0.03 * Math.sin(now / 70) : 0.18, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = state ? '#ffffff' : ink;
    g.beginPath(); g.arc(0, 0, 0.055, 0, TAU); g.fill();
    this._reset();
  }

  _prepare(i) {
    const b = this.run.course.get(i);
    this._blockSprite(b);
    this._shadowSprite(b);
  }

  _dust(x, z, y, n) {
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TAU + Math.random() * 0.4;
      this.parts.push({ x, z, y, vx: Math.cos(ang), vz: Math.sin(ang), t0: performance.now(), life: 360 + Math.random() * 220, r: 0.045 + Math.random() * 0.04 });
    }
  }

  // a puff of marigold petals for a perfect landing
  _burst(x, z, y) {
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * TAU + Math.random() * 0.5, sp = 1.5 + Math.random() * 1.1;
      this.parts.push({ x, z, y, vx: Math.cos(ang) * sp, vz: Math.sin(ang) * sp, t0: performance.now(), life: 520 + Math.random() * 260, r: 0.07 + Math.random() * 0.04, c: PETAL[i % PETAL.length], rot: Math.random() * TAU, up: 0.5 + Math.random() * 0.5 });
    }
  }

  // marigold petals from the sky for a new best
  celebrate() {
    const now = performance.now();
    for (let i = 0; i < 54; i++) {
      this.petals.push({
        x: Math.random() * this.W, y: this.H * (0.12 - Math.random() * 0.45),
        vy: 150 + Math.random() * 150, sway: 12 + Math.random() * 26, ph: Math.random() * TAU,
        rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 6, c: PETAL[i % PETAL.length],
        s: 5 + Math.random() * 5, t0: now,
      });
    }
  }

  // ---------- per frame ----------
  frame(now) {
    const raw = now - this.last;
    const dt = Math.min(50, raw); this.last = now;
    const run = this.run;

    // Watch the frame times. If they stay slow, draw fewer pixels (most people never notice the difference).
    if (raw < 250) {
      this.ft += (raw - this.ft) * 0.08;
      this.slowMs = this.ft > 25 ? this.slowMs + raw : Math.max(0, this.slowMs - raw * 2);
      if (this.slowMs > 2500) this._easeOff();
    }

    if (this.auto) this._autoplay(now);

    if (this.phase === 'charging') {
      const max = this.steadyRun ? CFG.steadyMaxHold : CFG.maxHold;
      this.press = clamp01((now - this.chargeT0) / max);
    }
    if (this.phase === 'ready' && run.alive && !this.auto) {
      const b = run.course.get(run.idx);
      if (b.bonus && !run.bonusTaken[b.i] && now - this.landedAt >= CFG.bonusWait) {
        const got = claimBonus(run, now - this.landedAt);
        if (got) { this._bonusFx(b, got); if (this.hooks.onSpecial) this.hooks.onSpecial(false); }
      }
    }

    const a = this.anim, pl = this.pl;
    if (a) {
      const t = clamp01((now - a.t0) / a.dur);
      if (a.kind === 'jump') {
        pl.x = a.x0 + (a.x1 - a.x0) * t;
        pl.z = a.z0 + (a.z1 - a.z0) * t;
        pl.y = a.y0 + (a.y1 - a.y0) * t + 4 * a.peak * t * (1 - t);
        pl.rot = TAU * ease(t) * a.flip;
        this.trail.push({ x: pl.x, z: pl.z, y: pl.y + 0.55, t: now });
        if (this.trail.length > 14) this.trail.shift();
        if (t >= 1) this._landed(a);
      } else if (a.kind === 'tip') {
        pl.tip = ease(t) * 1.45 * a.dir;
        pl.alpha = 1 - clamp01((t - 0.55) / 0.45) * 0.55;
        if (t >= 1) {
          this.anim = null;
          if (this.lesson) this._lessonRetry(a.short);
          else {
            this.phase = 'dead';
            setTimeout(() => { if (this.hooks.onGameOver) this.hooks.onGameOver(this.result()); }, 380);
          }
        }
      } else if (a.kind === 'drop') {
        pl.y = a.y0 + (a.y1 - a.y0) * t * t;
        if (t >= 1) { this.anim = null; this.phase = 'ready'; this.landedAt = now; pl.wob0 = now; pl.hv += 0.006; pl.hyv += 0.0012; this._snd('land', 'tile'); }
      }
    }

    // the head's spring: a nod from side to side, and a little bounce up and down
    for (let left = Math.min(dt, 50); left > 0; left -= 17) {
      const h = Math.min(17, left);
      pl.hv += (-0.00046 * pl.hb - 0.0042 * pl.hv) * h; pl.hb += pl.hv * h;
      pl.hyv += (-0.0007 * pl.hy - 0.007 * pl.hyv) * h; pl.hy += pl.hyv * h;
    }

    // camera follows the midpoint of the current and next object
    const cur = run.course.get(run.idx), nxt = run.course.get(run.idx + 1);
    const k = 1 - Math.exp(-dt / 220);
    this.cam.x += ((cur.x + nxt.x) / 2 - this.cam.x) * k;
    this.cam.z += ((cur.z + nxt.z) / 2 - this.cam.z) * k;
    this.cy += ((this.auto ? this.idleCy : this.phase === 'dead' ? 0.3 : 0.58) - this.cy) * k;

    this._moveFloor();
    this.draw(now);
  }

  _easeOff() {
    this.slowMs = 0; this.ft = 16;
    if (this.dpr > 1) { this.quality = Math.max(1, this.dpr - 0.5); this.resize(); }
    else if (!this.lite) this.lite = true;
    else return;
    if (this.hooks.onQuality) this.hooks.onQuality(this.quality, this.lite);
  }

  result() {
    const r = this.run;
    return { score: r.score, perfects: r.perfects, jumps: r.jumps, continues: r.continues, steady: this.steadyRun, events: this.events.slice(), mode: this.mode, seed: r.course.seed };
  }

  // how squashed an object is right now: 1 = normal height
  _squash(i, now) {
    let s = 0;
    if (i === this.run.idx && this.phase === 'charging') s = this.press;
    const pr = this.pressRelease;
    if (pr && pr.idx === i && this.phase !== 'charging') {
      const t = (now - pr.t0) / 300;
      if (t >= 1) this.pressRelease = null; else s += pr.amount * Math.cos(t * Math.PI * 2.5) * (1 - t);
    }
    const dip = this.landDip;
    if (dip && dip.idx === i) {
      const t = (now - dip.t0) / 240;
      if (t >= 1) this.landDip = null; else s += 0.42 * Math.sin(Math.PI * t) * (1 - t * 0.5);
    }
    return 1 - 0.2 * s;
  }

  // ---------- drawing ----------
  draw(now) {
    const g = this.ctx, d = this.dpr;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    this._decals(now);
    this._ripples(now);

    const run = this.run;
    const lo = Math.max(0, run.idx - 7), hi = this.shown;
    const list = [];
    for (let i = lo; i <= hi; i++) {
      const b = run.course.get(i);
      const at = this.appear[i] === undefined ? -1e9 : this.appear[i];
      if (now < at) continue;
      const tA = clamp01((now - at) / 260);
      list.push({ b, drop: (1 - ease(tA)) * 1.5, key: b.x + b.z, f: this._squash(i, now) });
    }
    const curB = run.course.get(run.idx);
    if (curB.bonus && !run.bonusTaken[curB.i] && this.phase === 'ready' && !this.auto) {
      this._waitRing(curB, clamp01((now - this.landedAt) / CFG.bonusWait));
    }
    for (const it of list) this._shadow(it.b, it.drop);

    const pl = this.pl;
    let pKey = pl.x + pl.z, under = null;
    for (const it of list) {
      if (onBlock(it.b, pl.x, pl.z) && pl.y >= this.top(it.b) - 0.35) { under = it; pKey = Math.min(pKey, it.key - 1e-4); }
    }
    list.sort((p, q) => q.key - p.key);
    let drawnP = false;
    const drawP = () => {
      drawnP = true;
      const surf = under ? this.top(under.b) * under.f : 0;
      const grounded = this.phase === 'charging' || this.phase === 'ready' || this.phase === 'done';
      if (pl.alpha > 0.5) this._playerShadow(pl, surf);
      if (this.phase === 'charging') this._chargeRing(pl, surf);
      const wt = now - pl.wob0;
      const wob = wt < 1100 ? 0.15 * Math.exp(-wt / 260) * Math.sin(wt / 52) * pl.wobDir : 0;
      this._player(pl.x, pl.z, grounded ? surf : pl.y, this.phase === 'charging' ? this.press : 0, pl.rot, pl.tip + wob, pl.alpha, now);
    };
    for (const it of list) {
      if (!drawnP && it.key < pKey) drawP();
      if (it.f > 0.9995) {
        const [px, py] = this.P(it.b.x, it.b.z, it.drop);
        this._blit(this._blockSprite(it.b), px, py);
      } else {
        this._block(it.b, this.top(it.b) * it.f, it.drop, 0); // only the one being squashed is drawn the long way
      }
    }
    if (!drawnP) drawP();

    this._guide(now);
    this._trail(now);
    this._particles(now);
    this._notes(now);
    this._floats(now);
    this._petals(now);
  }

  // ----- sprites: draw once, stamp many times -----
  // w, h in CSS pixels; (ax, ay) is where world point (wx, wz, 0) sits inside the picture
  _sprite(w, h, ax, ay, wx, wz, paint) {
    const d = this.dpr, cv = newCanvas(w * d, h * d);
    const keep = { ctx: this.ctx, W: this.W, H: this.H, cam: this.cam, cy: this.cy };
    this.ctx = cv.getContext('2d'); this.W = ax * 2; this.H = h; this.cy = ay / h; this.cam = { x: wx, z: wz };
    this._reset();
    try { paint(); } finally { Object.assign(this, keep); }
    return { cv, ax, ay };
  }

  // stamp a sprite with its anchor at (px, py), snapped to whole device pixels so it stays sharp
  _blit(sp, px, py) {
    const d = this.dpr;
    this.ctx.drawImage(sp.cv, Math.round((px - sp.ax) * d) / d, Math.round((py - sp.ay) * d) / d, sp.cv.width / d, sp.cv.height / d);
  }

  _blockSprite(b) {
    const key = b.i + (this.lit[b.i] ? 'L' : '');
    let s = this.blkCache.get(key);
    if (s) return s;
    const S = this.S, a = b.half, h = this.top(b);
    const extra = b.kind === 'radio' ? 0.8 : b.kind === 'thali' ? 0.44 : 0.03; // antenna, flame
    const hw = Math.ceil(1.74 * a * S) + 4, up = Math.ceil((a + h + extra) * S) + 4, down = Math.ceil(a * S) + 5;
    s = this._sprite(hw * 2, up + down, hw, up, b.x, b.z, () => this._block(b, h, 0, 0));
    this.blkCache.set(key, s);
    return s;
  }

  _decalSprite(dc) {
    const S = this.S, R = dc.r1 + 0.28;
    const hw = Math.ceil(1.2247 * R * S) + 3, hh = Math.ceil(0.7071 * R * S) + 3;
    return this._sprite(hw * 2, hh * 2, hw, hh, dc.x, dc.z, () => { this._plane(dc.x, dc.z, 0); this._rangoli(dc); this._reset(); });
  }

  _floatSprite(f) {
    const L = this.look, d = this.dpr, size = f.big ? 27 : 22;
    const font = `${L.weight} ${size}px ${L.font}, system-ui, sans-serif`;
    const m = this.ctx;
    m.save(); m.font = font; const tw = Math.ceil(m.measureText(f.text).width); m.restore();
    const w = tw + 14, h = size + 16;
    const cv = newCanvas(w * d, h * d), g = cv.getContext('2d');
    g.setTransform(d, 0, 0, d, 0, 0);
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (f.big) { g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.92)'; g.strokeText(f.text, w / 2, h / 2); }
    g.fillStyle = L.ink;
    g.fillText(f.text, w / 2, h / 2);
    return { cv, w, h };
  }

  // draw flat on a horizontal surface, in world units (u = +x, v = -z)
  _plane(x, z, y) {
    const [ox, oy] = this.P(x, z, y), d = this.dpr, S = this.S;
    this.ctx.setTransform(d * C * S, -d * 0.5 * S, d * C * S, d * 0.5 * S, d * ox, d * oy);
  }
  _faceR(b, h) { // the face on the bottom right of the screen (shade side)
    const [ox, oy] = this.P(b.x, b.z - b.half, h), d = this.dpr, S = this.S;
    this.ctx.setTransform(d * C * S, -d * 0.5 * S, 0, d * S, d * ox, d * oy);
  }
  _faceL(b, h) { // the face on the bottom left of the screen (lit side)
    const [ox, oy] = this.P(b.x - b.half, b.z, h), d = this.dpr, S = this.S;
    this.ctx.setTransform(d * C * S, d * 0.5 * S, 0, d * S, d * ox, d * oy);
  }
  _reset() { const d = this.dpr; this.ctx.setTransform(d, 0, 0, d, 0, 0); }

  // ----- rangoli: grows richer as the perfect streak grows -----
  _rangoli(dc) {
    const g = this.ctx, L = this.look;
    const r0 = dc.r0, r1 = dc.r1, rm = (r0 + r1) / 2, wd = rm * 0.6;
    const tier = dc.streak >= 6 ? 3 : dc.streak >= 3 ? 2 : 1;
    g.save();
    g.rotate(dc.rot);
    g.lineWidth = 0.05; g.lineJoin = 'round'; g.strokeStyle = L.kolam;
    for (let i = 0; i < 8; i++) {
      g.save();
      g.rotate(i * TAU / 8);
      g.beginPath();
      g.moveTo(r0, 0);
      g.quadraticCurveTo(rm, wd, r1, 0);
      g.quadraticCurveTo(rm, -wd, r0, 0);
      if (tier >= 2) { g.fillStyle = RANGOLI[i % 2]; g.fill(); }
      g.stroke();
      g.fillStyle = L.kolam;
      g.beginPath(); g.arc(r1 + 0.13, 0, 0.05, 0, TAU); g.fill();
      g.rotate(TAU / 16);
      if (tier >= 3) {
        g.fillStyle = RANGOLI[2 + (i % 2)];
        g.beginPath(); g.arc(r1 * 0.98, 0, 0.1, 0, TAU); g.fill(); g.stroke();
      } else {
        g.beginPath(); g.arc(r1 * 0.9, 0, 0.04, 0, TAU); g.fill();
      }
      g.restore();
    }
    g.restore();
  }

  _decals(now) {
    const g = this.ctx, d = this.dpr;
    for (const dc of this.decals) {
      if (!dc.sp) dc.sp = this._decalSprite(dc);
      const p = clamp01((now - dc.t0) / 480), k = 0.55 + 0.45 * ease(p);
      const age = clamp01((now - dc.t0 - 700) / 1500);
      const [px, py] = this.P(dc.x, dc.z, 0), sp = dc.sp;
      g.globalAlpha = Math.min(1, p * 2.4) * (1 - 0.22 * age);
      if (p >= 1) this._blit(sp, px, py);
      else g.drawImage(sp.cv, px - sp.ax * k, py - sp.ay * k, sp.cv.width / d * k, sp.cv.height / d * k);
    }
    g.globalAlpha = 1;
  }

  // a ring racing outward on the floor after a perfect landing
  _ripples(now) {
    if (!this.ripples.length) return;
    const g = this.ctx;
    this.ripples = this.ripples.filter((r) => now - r.t0 < 520);
    for (const r of this.ripples) {
      const t = (now - r.t0) / 520;
      this._plane(r.x, r.z, 0);
      g.globalAlpha = (1 - t) * 0.8;
      g.strokeStyle = this.look.kolam; g.lineWidth = 0.09 * (1 - t) + 0.02;
      g.beginPath(); g.arc(0, 0, r.r * (0.7 + 0.9 * ease(t)), 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;
    this._reset();
  }

  // ----- shadows -----
  _hull(g, b, lu, lv) {
    const a = b.half;
    g.beginPath();
    if (b.shape === 'rd') {
      const len = Math.hypot(lu, lv) || 1, nx = -lv / len * a, ny = lu / len * a;
      g.arc(0, 0, a, 0, TAU);
      g.moveTo(lu + a, lv); g.arc(lu, lv, a, 0, TAU);
      g.moveTo(nx, ny); g.lineTo(lu + nx, lv + ny); g.lineTo(lu - nx, lv - ny); g.lineTo(-nx, -ny); g.closePath();
    } else {
      g.moveTo(-a, -a); g.lineTo(a, -a); g.lineTo(a + lu, -a + lv); g.lineTo(a + lu, a + lv); g.lineTo(-a + lu, a + lv); g.lineTo(-a, a); g.closePath();
    }
  }

  _dots() {
    if (this.dots) return this.dots;
    const d = this.dpr, c = newCanvas(Math.round(7 * d), Math.round(7 * d)), g = c.getContext('2d');
    g.fillStyle = this.look.shadow;
    g.beginPath(); g.arc(c.width / 2, c.height / 2, 2.1 * d, 0, TAU); g.fill();
    return (this.dots = c);
  }

  // Soft shadows are drawn at a third of the size and stretched back up:
  // the stretch does the blurring for free, and the picture is nine times smaller.
  _shadowSprite(b) {
    let s = this.shCache.get(b.i);
    if (s) return s;
    const L = this.look, S = this.S, d = this.dpr, h = this.top(b);
    const len = 0.2 + h * 0.95, lu = 0.12 * len, lv = 0.99 * len;
    const half = Math.ceil((b.half * 1.45 + len) * 1.25 * S + (L.soft ? 0.36 * S : 0) + 4);
    const k = L.soft ? Math.min(1, d * 0.34) : d; // sprite pixels per CSS pixel
    const cv = newCanvas(half * 2 * k, half * 2 * k), g = cv.getContext('2d');
    const off = L.soft ? cv.width * 2 : 0;
    g.setTransform(k * C * S, -k * 0.5 * S, k * C * S, k * 0.5 * S, cv.width / 2 - off, cv.height / 2);
    this._hull(g, b, lu, lv);
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (L.soft) { g.shadowColor = L.shadow; g.shadowBlur = 0.085 * S * k; g.shadowOffsetX = off; g.fillStyle = '#000'; }
    else g.fillStyle = g.createPattern(this._dots(), 'repeat');
    g.fill();
    s = { cv, half };
    this.shCache.set(b.i, s);
    return s;
  }

  _shadow(b, drop) {
    const g = this.ctx, s = this._shadowSprite(b);
    const [px, py] = this.P(b.x, b.z, 0);
    if (drop > 0.01) g.globalAlpha = Math.max(0, 1 - drop / 1.4);
    g.drawImage(s.cv, px - s.half, py - s.half, s.half * 2, s.half * 2);
    g.globalAlpha = 1;
  }

  _playerShadow(pl, surf) {
    const g = this.ctx, S = this.S, d = this.dpr;
    if (!this.plShadow) {
      const half = Math.ceil(0.68 * S), k = this.look.soft ? Math.min(1, d * 0.5) : d;
      const cv = newCanvas(half * 2 * k, half * 2 * k), c = cv.getContext('2d'), off = cv.width * 2;
      c.setTransform(k * C * S, -k * 0.5 * S, k * C * S, k * 0.5 * S, cv.width / 2 - off, cv.height / 2);
      c.beginPath(); c.arc(0.03, 0.09, this.who.base * this.who.size * 0.92, 0, TAU);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.shadowColor = this.look.soft ? 'rgba(30,14,50,0.42)' : 'rgba(27,23,20,0.55)';
      c.shadowBlur = (this.look.soft ? 0.07 : 0.004) * S * k; c.shadowOffsetX = off;
      c.fill();
      this.plShadow = { cv, half };
    }
    const above = Math.max(0, pl.y - surf), s = this.plShadow;
    const [px, py] = this.P(pl.x, pl.z, surf);
    const k = 1 / (1 + above * 0.35);
    g.globalAlpha = 1 / (1 + above * 0.9);
    g.drawImage(s.cv, px - s.half * k, py - s.half * k, s.half * 2 * k, s.half * 2 * k);
    g.globalAlpha = 1;
  }

  // ----- basic solids -----
  _poly(pts, fill) {
    const g = this.ctx, o = this.look.outline;
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath(); g.fillStyle = fill; g.fill();
    g.lineJoin = 'round';
    if (o) { g.strokeStyle = o; g.lineWidth = 2; } else { g.strokeStyle = fill; g.lineWidth = 0.8; }
    g.stroke();
  }

  _box(b, h, y0, top, left, right) {
    const g = this.ctx, a = b.half, x = b.x, z = b.z;
    const P = (px, pz, py) => this.P(px, pz, py + y0);
    const A = P(x - a, z + a, h), B = P(x - a, z - a, h), Cc = P(x + a, z - a, h), D = P(x + a, z + a, h);
    const A0 = P(x - a, z + a, 0), B0 = P(x - a, z - a, 0), C0 = P(x + a, z - a, 0);
    this._poly([A, B, B0, A0], left);
    this._poly([B, Cc, C0, B0], right);
    this._poly([A, B, Cc, D], top);
    if (!this.look.outline) { // catch-light on the two front top edges
      g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(Cc[0], Cc[1]);
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.4; g.stroke();
    }
  }

  _cyl(b, h, y0, mat, top) {
    const g = this.ctx, S = this.S, L = this.look;
    const [cx, cyT] = this.P(b.x, b.z, h + y0), cyB = cyT + h * S;
    const rx = 1.2247 * b.half * S, ry = 0.7071 * b.half * S;
    const side = () => {
      g.beginPath();
      g.moveTo(cx - rx, cyT); g.lineTo(cx - rx, cyB);
      g.ellipse(cx, cyB, rx, ry, 0, Math.PI, 0, true);
      g.lineTo(cx + rx, cyT); g.closePath();
    };
    const isStops = Array.isArray(mat);
    const stops = isStops ? mat : [[0, dark(mat, 0.2)], [0.13, lite(mat, 0.26)], [0.3, lite(mat, 0.1)], [0.6, mat], [1, dark(mat, 0.36)]];
    side();
    if (L.smooth) {
      const gr = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
      for (const [p, c] of stops) gr.addColorStop(p, c);
      g.fillStyle = gr; g.fill();
    } else {
      const base = isStops ? mat[3][1] : mat;
      g.fillStyle = base; g.fill();
      g.save(); g.clip();
      g.fillStyle = isStops ? mat[2][1] : lite(base, 0.3); g.fillRect(cx - rx * 0.72, cyT - ry, rx * 0.3, h * S + ry * 2.2);
      g.fillStyle = isStops ? mat[4][1] : dark(base, 0.28); g.fillRect(cx + rx * 0.42, cyT - ry, rx * 0.6, h * S + ry * 2.2);
      g.restore();
    }
    if (L.outline) { side(); g.strokeStyle = L.outline; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(); }
    g.beginPath(); g.ellipse(cx, cyT, rx, ry, 0, 0, TAU); g.fillStyle = top; g.fill();
    if (L.outline) g.stroke();
    else { g.beginPath(); g.ellipse(cx, cyT, rx, ry, 0, 0.12 * Math.PI, 0.88 * Math.PI); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.3; g.stroke(); }
    return { cx, cyT, cyB, rx, ry, hS: h * S };
  }

  // a ring running round the visible side of a cylinder
  _band(c, f, color, w) {
    const g = this.ctx;
    g.beginPath(); g.ellipse(c.cx, c.cyT + c.hS * f, c.rx, c.ry, 0, 0, Math.PI);
    g.strokeStyle = color; g.lineWidth = w; g.stroke();
  }

  _bloom(x, y, r, color, n) {
    const g = this.ctx;
    g.fillStyle = color;
    for (let k = 0; k < (n || 6); k++) {
      const t = k * TAU / (n || 6);
      g.beginPath(); g.arc(x + Math.cos(t) * r * 0.55, y + Math.sin(t) * r * 0.55, r * 0.48, 0, TAU); g.fill();
    }
    g.fillStyle = color === '#ffd23f' || color === '#f7941d' ? '#c2410c' : '#f7b52e';
    g.beginPath(); g.arc(x, y, r * 0.36, 0, TAU); g.fill();
  }

  // ----- the objects -----
  _block(b, h, drop, now) {
    const g = this.ctx, a = b.half, v = b.v, S = this.S;
    switch (b.kind) {
      case 'tile': { // Athangudi floor tile
        const T = TILE[b.i === 0 ? 0 : v], e = a * 0.86;
        this._box(b, h, drop, T.base, '#e3dbcd', '#c4baaa');
        this._plane(b.x, b.z, h + drop);
        g.fillStyle = T.b;
        for (const [sx, sy, a0] of [[-1, -1, 0], [1, -1, Math.PI / 2], [1, 1, Math.PI], [-1, 1, -Math.PI / 2]]) {
          g.beginPath(); g.moveTo(sx * e, sy * e); g.arc(sx * e, sy * e, a * 0.46, a0, a0 + Math.PI / 2); g.closePath(); g.fill();
        }
        g.fillStyle = T.a;
        for (let k = 0; k < 8; k++) {
          const t = k * Math.PI / 4;
          g.beginPath(); g.ellipse(Math.cos(t) * a * 0.3, Math.sin(t) * a * 0.3, a * 0.24, a * 0.1, t, 0, TAU); g.fill();
        }
        g.fillStyle = T.c; g.beginPath(); g.arc(0, 0, a * 0.14, 0, TAU); g.fill();
        g.strokeStyle = T.a; g.lineWidth = a * 0.05; g.strokeRect(-e, -e, e * 2, e * 2);
        break;
      }
      case 'matchbox': { // Sivakasi matchbox, label up
        const col = LABEL[v], mark = v === 1 ? '#f6c531' : '#e2402e';
        this._box(b, h, drop, col, '#e9d9b6', '#4a2a1f');
        this._faceL(b, h + drop);
        g.fillStyle = dark(col, 0.2); g.fillRect(-a, 0, a * 2, h);
        g.fillStyle = '#f3e6c8'; g.fillRect(-a * 0.86, h * 0.17, a * 1.72, h * 0.66);
        g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(-a * 0.86, h * 0.17, a * 1.72, h * 0.12);
        this._faceR(b, h + drop);
        g.fillStyle = 'rgba(255,255,255,0.16)';
        for (let i = 0; i < 34; i++) g.fillRect(-a * 0.92 + ((i * 37) % 100) / 100 * a * 1.84, h * (0.14 + ((i * 53) % 70) / 100), 0.016, 0.016);
        this._plane(b.x, b.z, h + drop);
        g.strokeStyle = '#1b1714'; g.lineWidth = a * 0.045; g.strokeRect(-a * 0.84, -a * 0.84, a * 1.68, a * 1.68);
        g.lineWidth = a * 0.018; g.strokeRect(-a * 0.75, -a * 0.75, a * 1.5, a * 1.5);
        g.strokeStyle = mark; g.lineWidth = a * 0.05; g.lineCap = 'butt';
        for (let k = 0; k < 12; k++) {
          const t = k * TAU / 12;
          g.beginPath(); g.moveTo(Math.cos(t) * a * 0.3, -a * 0.1 + Math.sin(t) * a * 0.3); g.lineTo(Math.cos(t) * a * 0.42, -a * 0.1 + Math.sin(t) * a * 0.42); g.stroke();
        }
        g.fillStyle = mark; g.beginPath(); g.arc(0, -a * 0.1, a * 0.23, 0, TAU); g.fill();
        g.fillStyle = '#1b1714';
        g.scale(0.01, 0.01); // text is set at 100x and scaled down, tiny font sizes render badly
        g.font = `${Math.round(a * 24)}px "Rozha One", Georgia, serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('HOP BRAND', 0, a * 56);
        break;
      }
      case 'carrom': {
        const e = a * 0.82, q = e * 0.66;
        this._box(b, h, drop, '#3d2b21', '#6d4a35', '#523726');
        this._plane(b.x, b.z, h + drop);
        g.fillStyle = '#f2d8a2'; g.fillRect(-e, -e, e * 2, e * 2);
        g.fillStyle = '#2a1d16';
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.arc(sx * e * 0.85, sy * e * 0.85, a * 0.1, 0, TAU); g.fill(); }
        g.strokeStyle = '#3d2b21'; g.lineWidth = a * 0.022; g.strokeRect(-q, -q, q * 2, q * 2);
        g.beginPath(); g.arc(0, 0, a * 0.25, 0, TAU); g.stroke();
        g.fillStyle = '#e2483a';
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.arc(sx * q, sy * q, a * 0.055, 0, TAU); g.fill(); }
        for (const [cu, cv2, kind] of COINS[v]) {
          g.fillStyle = kind === 'q' ? '#e2483a' : kind === 'w' ? '#fbf3e0' : '#2b2422';
          g.beginPath(); g.arc(cu * a, cv2 * a, a * 0.078, 0, TAU); g.fill();
          g.strokeStyle = kind === 'b' ? '#5a4d48' : 'rgba(60,40,30,0.55)'; g.lineWidth = a * 0.018;
          g.beginPath(); g.arc(cu * a, cv2 * a, a * 0.05, 0, TAU); g.stroke();
        }
        break;
      }
      case 'trunk': { // painted steel trunk
        const col = TRUNK[v];
        this._box(b, h, drop, col, dark(col, 0.14), dark(col, 0.32));
        this._faceR(b, h + drop);
        g.fillStyle = dark(col, 0.46); g.fillRect(-a, h * 0.14, a * 2, h * 0.06);
        g.fillStyle = '#d6dce2'; g.fillRect(-a * 0.1, h * 0.07, a * 0.2, h * 0.27);
        g.fillStyle = '#7f8994'; g.fillRect(-a * 0.045, h * 0.2, a * 0.09, h * 0.08);
        this._faceL(b, h + drop);
        g.fillStyle = dark(col, 0.32); g.fillRect(-a, h * 0.14, a * 2, h * 0.06);
        g.strokeStyle = '#e3e8ed'; g.lineWidth = h * 0.06; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-a * 0.22, h * 0.44); g.quadraticCurveTo(0, h * 0.8, a * 0.22, h * 0.44); g.stroke();
        this._plane(b.x, b.z, h + drop);
        g.fillStyle = dark(col, 0.16);
        g.fillRect(-a, -a * 0.64, a * 2, a * 0.1); g.fillRect(-a, a * 0.54, a * 2, a * 0.1);
        g.fillStyle = '#e3e8ed';
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          g.beginPath(); g.moveTo(sx * a, sy * a); g.lineTo(sx * a * 0.72, sy * a); g.lineTo(sx * a, sy * a * 0.72); g.closePath(); g.fill();
        }
        g.strokeStyle = '#fff6e0'; g.lineWidth = a * 0.035;
        g.beginPath(); g.arc(0, 0, a * 0.34, 0, TAU); g.stroke();
        g.fillStyle = '#fff6e0';
        for (let k = 0; k < 6; k++) {
          const t = k * TAU / 6;
          g.beginPath(); g.ellipse(Math.cos(t) * a * 0.15, Math.sin(t) * a * 0.15, a * 0.12, a * 0.06, t, 0, TAU); g.fill();
        }
        g.fillStyle = '#f7c331'; g.beginPath(); g.arc(0, 0, a * 0.07, 0, TAU); g.fill();
        break;
      }
      case 'tiffin': { // steel tiffin carrier
        const c = this._cyl(b, h, drop, STEEL, '#eef1f4');
        for (const f of [0.34, 0.67]) { this._band(c, f, 'rgba(58,68,80,0.6)', 1.5); this._band(c, f + 0.03, 'rgba(255,255,255,0.55)', 1); }
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.78, c.ry * 0.78, 0, 0, TAU);
        g.strokeStyle = 'rgba(110,122,134,0.6)'; g.lineWidth = 1.3; g.stroke();
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.22, c.ry * 0.22, 0, 0, TAU);
        g.fillStyle = '#cfd6dc'; g.fill(); g.stroke();
        g.beginPath(); g.ellipse(c.cx - c.rx * 0.34, c.cyT - c.ry * 0.22, c.rx * 0.26, c.ry * 0.14, -0.2, 0, TAU);
        g.fillStyle = 'rgba(255,255,255,0.8)'; g.fill();
        break;
      }
      case 'enamel': { // hand-painted tiffin
        const base = ENAMEL[v], pale = v === 3;
        const c = this._cyl(b, h, drop, base, '#e6eaee');
        const by = c.cyT + c.hS * 0.52, pr = S * 0.04;
        this._band(c, 0.2, pale ? 'rgba(46,99,197,0.7)' : 'rgba(255,255,255,0.6)', 1.6);
        this._band(c, 0.84, pale ? 'rgba(46,99,197,0.7)' : 'rgba(255,255,255,0.6)', 1.6);
        for (let i = 0; i < 7; i++) {
          const th = 0.2 + (i / 6) * (Math.PI - 0.4), sq = Math.max(0.4, Math.sin(th));
          const fx = c.cx + Math.cos(th) * c.rx * 0.97, fy = by + Math.sin(th) * c.ry;
          g.fillStyle = pale ? '#e2483a' : '#fff6e0';
          for (let p = 0; p < 5; p++) {
            const pa = p * TAU / 5 - 0.3;
            g.beginPath(); g.ellipse(fx + Math.cos(pa) * pr * 0.9 * sq, fy + Math.sin(pa) * pr * 0.9, pr * 0.62 * sq, pr * 0.62, 0, 0, TAU); g.fill();
          }
          g.fillStyle = '#f7b52e';
          g.beginPath(); g.ellipse(fx, fy, pr * 0.45 * sq, pr * 0.45, 0, 0, TAU); g.fill();
        }
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.84, c.ry * 0.84, 0, 0, TAU);
        g.fillStyle = lite(base, 0.12); g.fill();
        this._plane(b.x, b.z, h + drop);
        this._bloom(0, 0, a * 0.3, pale ? '#e2483a' : '#fff6e0', 6);
        break;
      }
      case 'urli': { // brass urli with floating flowers
        const c = this._cyl(b, h, drop, BRASS, '#f8dc80');
        this._band(c, 0.24, 'rgba(120,76,8,0.55)', 1.4);
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.8, c.ry * 0.8, 0, 0, TAU);
        g.fillStyle = '#12636d'; g.fill();
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.8, c.ry * 0.8, 0, Math.PI * 1.05, Math.PI * 1.95);
        g.strokeStyle = 'rgba(0,30,40,0.45)'; g.lineWidth = 2.2; g.stroke();
        this._plane(b.x, b.z, h + drop);
        const fl = v % 2 ? -1 : 1, bob = Math.sin(now / 900 + b.i) * 0.012;
        for (const [fu, fv, fr, ci] of FLOAT) this._bloom(fu * a * fl, fv * a * (v > 1 ? -1 : 1) + bob, fr * a, BLOOM[(ci + v) % BLOOM.length], 7);
        break;
      }
      case 'tabla': {
        const c = this._cyl(b, h, drop, WOOD, '#f6ecd9');
        g.strokeStyle = 'rgba(255,236,205,0.6)'; g.lineWidth = 1.5; g.lineJoin = 'round';
        g.beginPath();
        for (let k = 0; k <= 8; k++) {
          const t1 = Math.PI * k / 8, t2 = Math.PI * (k + 0.5) / 8;
          const x1 = c.cx + Math.cos(t1) * c.rx, y1 = c.cyT + Math.sin(t1) * c.ry;
          if (k === 0) g.moveTo(x1, y1); else g.lineTo(x1, y1);
          if (k < 8) g.lineTo(c.cx + Math.cos(t2) * c.rx, c.cyB + Math.sin(t2) * c.ry);
        }
        g.stroke();
        this._band(c, 0.06, 'rgba(60,30,14,0.55)', 2);
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.86, c.ry * 0.86, 0, 0, TAU);
        g.strokeStyle = '#d2bf9d'; g.lineWidth = 2.4; g.stroke();
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.46, c.ry * 0.46, 0, 0, TAU);
        g.fillStyle = '#231f1e'; g.fill();
        g.beginPath(); g.ellipse(c.cx - c.rx * 0.1, c.cyT - c.ry * 0.1, c.rx * 0.2, c.ry * 0.16, 0, 0, TAU);
        g.fillStyle = 'rgba(255,255,255,0.1)'; g.fill();
        break;
      }
      case 'radio': { // bonus: stand on it and it plays a tune
        const body = '#ef4b3b';
        this._box(b, h, drop, lite(body, 0.14), body, dark(body, 0.26));
        this._faceL(b, h + drop);
        g.fillStyle = '#fbf0d9'; g.fillRect(-a * 0.84, h * 0.14, a * 1.68, h * 0.72);
        const sr = Math.min(h * 0.28, a * 0.36);
        g.fillStyle = '#33283a'; g.beginPath(); g.arc(-a * 0.4, h * 0.5, sr, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = sr * 0.12;
        for (const k of [0.72, 0.44]) { g.beginPath(); g.arc(-a * 0.4, h * 0.5, sr * k, 0, TAU); g.stroke(); }
        g.fillStyle = '#33283a'; g.fillRect(a * 0.08, h * 0.25, a * 0.66, h * 0.2);
        g.fillStyle = '#f7c331'; g.fillRect(a * 0.4 + Math.sin(now / 700) * a * 0.24, h * 0.25, a * 0.04, h * 0.2);
        g.fillStyle = '#e2483a';
        for (const ku of [0.24, 0.58]) { g.beginPath(); g.arc(a * ku, h * 0.67, h * 0.085, 0, TAU); g.fill(); }
        this._faceR(b, h + drop);
        g.fillStyle = 'rgba(0,0,0,0.2)';
        for (let i = 0; i < 4; i++) g.fillRect(-a * 0.5, h * (0.3 + i * 0.12), a, h * 0.05);
        this._plane(b.x, b.z, h + drop);
        g.strokeStyle = '#33283a'; g.lineWidth = a * 0.08; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-a * 0.5, 0); g.lineTo(a * 0.5, 0); g.stroke();
        this._reset();
        const [ax, ay] = this.P(b.x + a * 0.7, b.z + a * 0.7, h + drop);
        g.strokeStyle = '#c9d0d6'; g.lineWidth = 2; g.lineCap = 'round';
        g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + S * 0.22, ay - S * 0.7); g.stroke();
        g.fillStyle = '#33283a'; g.beginPath(); g.arc(ax + S * 0.22, ay - S * 0.7, S * 0.035, 0, TAU); g.fill();
        break;
      }
      case 'thali': { // bonus: puja plate, the lamp lights when you wait
        const c = this._cyl(b, h, drop, BRASS, '#f8dc80');
        g.beginPath(); g.ellipse(c.cx, c.cyT, c.rx * 0.85, c.ry * 0.85, 0, 0, TAU);
        g.fillStyle = '#eec457'; g.fill();
        g.strokeStyle = 'rgba(150,100,10,0.45)'; g.lineWidth = 1.2; g.stroke();
        this._plane(b.x, b.z, h + drop);
        const lu = -a * 0.5, lv = -a * 0.26; // the lamp sits on the left, clear of the landing spot
        g.fillStyle = '#d62f3a'; g.beginPath(); g.arc(a * 0.5, -a * 0.2, a * 0.14, 0, TAU); g.fill();
        g.fillStyle = '#f5b21a'; g.beginPath(); g.arc(a * 0.36, a * 0.42, a * 0.14, 0, TAU); g.fill();
        this._bloom(a * 0.08, -a * 0.58, a * 0.12, '#ffffff', 5);
        this._bloom(-a * 0.2, a * 0.56, a * 0.13, '#f27aa5', 6);
        g.fillStyle = '#b9562f'; g.beginPath(); g.arc(lu, lv, a * 0.2, 0, TAU); g.fill();
        g.fillStyle = '#f0c24d'; g.beginPath(); g.arc(lu, lv, a * 0.125, 0, TAU); g.fill();
        this._reset();
        const [fx, fy] = this.P(b.x + lu + a * 0.08, b.z - lv + a * 0.08, h + drop);
        if (this.lit[b.i]) {
          const fl = 1 + Math.sin(now / 90) * 0.07, fh = S * 0.34 * fl;
          g.fillStyle = '#ff9d1f';
          g.beginPath(); g.moveTo(fx, fy - fh);
          g.quadraticCurveTo(fx + S * 0.1, fy - fh * 0.35, fx, fy); g.quadraticCurveTo(fx - S * 0.1, fy - fh * 0.35, fx, fy - fh); g.fill();
          g.fillStyle = '#fff3c4';
          g.beginPath(); g.moveTo(fx, fy - fh * 0.62);
          g.quadraticCurveTo(fx + S * 0.045, fy - fh * 0.2, fx, fy - 1); g.quadraticCurveTo(fx - S * 0.045, fy - fh * 0.2, fx, fy - fh * 0.62); g.fill();
        } else {
          g.fillStyle = '#3a2a22'; g.fillRect(fx - 1, fy - S * 0.05, 2, S * 0.05);
        }
        break;
      }
    }
    this._reset();
  }

  // a ring on the floor that fills while you wait on a bonus object
  _waitRing(b, p) {
    const g = this.ctx, r = (b.shape === 'sq' ? b.half * 1.42 : b.half) + 0.2;
    this._plane(b.x, b.z, 0);
    g.lineCap = 'round'; g.lineWidth = 0.08;
    g.strokeStyle = this.look.outline ? this.look.ink : '#ffffff';
    g.beginPath(); g.arc(0, 0, r, Math.PI * 0.1, Math.PI * 0.1 + TAU * p); g.stroke();
    this._reset();
  }

  // a ring that swells under the doll while you hold: bigger ring, longer jump
  _chargeRing(pl, surf) {
    const g = this.ctx, p = this.press;
    this._plane(pl.x, pl.z, surf);
    g.globalAlpha = 0.9 - p * 0.35;
    g.strokeStyle = this.look.outline ? this.look.ink : '#ffffff';
    g.lineWidth = 0.05;
    g.beginPath(); g.arc(0, 0, 0.26 + p * 0.5, 0, TAU); g.stroke();
    g.globalAlpha = 1;
    this._reset();
  }

  // dots hanging in the air behind a jump
  _trail(now) {
    if (!this.trail.length) return;
    const g = this.ctx, S = this.S;
    this.trail = this.trail.filter((p) => now - p.t < 260);
    g.fillStyle = this.look.outline ? this.look.ink : '#ffffff';
    for (const p of this.trail) {
      const t = (now - p.t) / 260;
      const [sx, sy] = this.P(p.x, p.z, p.y);
      g.globalAlpha = (1 - t) * 0.55;
      g.beginPath(); g.arc(sx, sy, S * 0.06 * (1 - t * 0.6), 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }

  // ----- the hopper -----
  // The body and each face are drawn once (see doll.js) and stamped. Arms, the dark of the eyes and
  // the earrings are a few strokes, so they are drawn fresh and can move.
  _part(box, unit, paint) {
    const d = this.dpr, pad = 3, l = box[0], t = box[1];
    const cv = newCanvas((Math.ceil((box[2] - l) * unit) + pad * 2) * d, (Math.ceil((box[3] - t) * unit) + pad * 2) * d), g = cv.getContext('2d');
    g.setTransform(d * unit, 0, 0, d * unit, d * (pad - l * unit), d * (pad - t * unit));
    paint(g);
    return { cv, ax: pad - l * unit, ay: pad - t * unit, w: cv.width / d, h: cv.height / d };
  }

  _playerSprite() {
    if (this.plSprite) return this.plSprite;
    const who = this.who, L = this.look, u = this.S * who.size, uh = u * who.hs, heads = {};
    for (const f of FACES) heads[f] = this._part(who.headBox, uh, (g) => paintHead(g, who, L, uh, f));
    return (this.plSprite = { body: this._part(who.bodyBox, u, (g) => paintBody(g, who, L, u)), heads });
  }

  // how tall the doll stands, in floor units
  _tall() { const w = this.who; return (-w.neck + (w.headUp - w.headBox[1]) * w.hs) * w.size; }

  // which face the doll is making
  _face(now) {
    const ph = this.phase, pl = this.pl, a = this.anim;
    if (ph === 'card' || ph === 'done') return 'joy';
    if (ph === 'falling' || ph === 'dead') return 'oops';
    if (ph === 'jumping') return a && a.kind === 'jump' && a.res.outcome === 'fall' && now - a.t0 > a.dur * 0.6 ? 'oops' : 'joy';
    if (now - pl.joy0 < 950) return 'joy';
    if (ph === 'charging' && this.press > 0.2) return 'push';
    const t = (now + pl.blink) % 3700;
    return t < 130 ? 'blink' : 'idle';
  }

  // arms: 0 on the hips, 1 thrown up, below 0 pushed down
  _arms(now) {
    const ph = this.phase, pl = this.pl, a = this.anim;
    if (ph === 'card' || ph === 'falling' || ph === 'dead') return 1;
    if (ph === 'done') return 0.75 + 0.25 * Math.sin(now / 160); // a little cheer
    if (ph === 'jumping' && a) {
      const t = clamp01((now - a.t0) / a.dur);
      return a.kind === 'jump' ? Math.min(1, t / 0.16, (1 - t) / 0.14) : 1;
    }
    const j = now - pl.joy0;
    if (j < 950) return Math.min(1, j / 110, (950 - j) / 260);
    if (ph === 'charging') return -Math.min(1, this.press * 2.6);
    return 0;
  }

  _player(x, z, y, press, rot, tilt, alpha, now) {
    const who = this.who, L = this.look, u = this.S * who.size, uh = u * who.hs, d = this.dpr, sp = this._playerSprite(), pl = this.pl;
    const still = this.phase === 'card';
    const [px, py] = this.P(x, z, y);
    const face = this._face(now), arms = this._arms(now);
    const breathe = this.phase === 'ready' ? Math.sin(now / 420) * 0.012 : 0;
    const sx = 1 + 0.14 * press, sy = 1 - 0.26 * press + breathe;
    const nod = still ? 0.1 : pl.hb + (press ? Math.sin(now / 23) * 0.05 * press : 0);
    const bounce = still ? 0 : pl.hy;
    // eyes: on the next thing to land on, with a glance at you now and then
    let lx = 0, ly = 0.25;
    if (!still && this.run && (now + pl.blink) % 6400 < 5500) {
      const n = this.run.course.get(this.run.idx + 1);
      lx = (n.x - pl.x) > (n.z - pl.z) ? 1 : -1; ly = -0.5;
    }
    const paint = (g) => {
      if (tilt) g.rotate(tilt);
      if (rot) { g.translate(0, -0.5 * u); g.rotate(rot); g.translate(0, 0.5 * u); }
      g.save();
      g.scale(sx, sy);
      g.drawImage(sp.body.cv, -sp.body.ax, -sp.body.ay, sp.body.w, sp.body.h);
      if (who.arms) { g.scale(u, u); paintArms(g, who, L, u, arms); }
      g.restore();
      const h = sp.heads[face];
      g.translate(0, (who.neck * sy + bounce) * u);
      g.rotate(nod);
      g.translate(0, -who.headUp * uh);
      g.drawImage(h.cv, -h.ax, -h.ay, h.w, h.h);
      g.scale(uh, uh);
      paintHeadLive(g, who, L, uh, face, lx, ly, Math.max(-0.9, Math.min(0.9, -(nod + tilt) * 1.3 - pl.hv * 70)));
    };
    const g = this.ctx;
    if (alpha >= 1) {
      g.save(); g.translate(px, py); paint(g); g.restore();
      return;
    }
    // a fading doll is put together off screen first, so its parts don't show through each other
    const half = Math.ceil(u * 1.5);
    if (!this.scratch || this.scratch.width !== Math.ceil(half * 2 * d)) this.scratch = newCanvas(half * 2 * d, half * 2 * d);
    const c = this.scratch.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.scratch.width, this.scratch.height);
    c.setTransform(d, 0, 0, d, half * d, half * d);
    paint(c);
    g.globalAlpha = alpha;
    g.drawImage(this.scratch, px - half, py - half, half * 2, half * 2);
    g.globalAlpha = 1;
  }

  _particles(now) {
    if (!this.parts.length) return;
    const g = this.ctx, S = this.S;
    this.parts = this.parts.filter((p) => now - p.t0 < p.life);
    for (const p of this.parts) {
      const t = (now - p.t0) / p.life, e = ease(t);
      if (p.c) { // marigold petal: flies out, lifts, settles
        const [sx, sy] = this.P(p.x + p.vx * e * 0.55, p.z + p.vz * e * 0.55, p.y + Math.sin(Math.PI * t) * p.up);
        g.save();
        g.translate(sx, sy); g.rotate(p.rot + t * 5);
        g.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3;
        g.fillStyle = p.c;
        g.beginPath(); g.ellipse(0, 0, p.r * S, p.r * S * 0.55, 0, 0, TAU); g.fill();
        g.restore();
      } else {
        const [sx, sy] = this.P(p.x + p.vx * e * 0.5, p.z + p.vz * e * 0.5, p.y + t * 0.16);
        g.fillStyle = 'rgba(255,255,255,' + (0.9 * (1 - t)).toFixed(3) + ')';
        g.beginPath(); g.arc(sx, sy, p.r * S * (1 + t), 0, TAU); g.fill();
      }
    }
  }

  _notes(now) {
    const g = this.ctx, S = this.S;
    if (this.notesUntil && now < this.notesUntil && (!this._lastNote || now - this._lastNote > 260)) {
      this._lastNote = now;
      const b = this.notesFrom;
      this.notes.push({ x: b.x + (Math.random() - 0.5) * 0.4, z: b.z, y: this.top(b) + 0.5, t0: now, dx: (Math.random() - 0.5) * 34 });
    }
    if (!this.notes.length) return;
    this.notes = this.notes.filter((n) => now - n.t0 < 1400);
    for (const n of this.notes) {
      const t = (now - n.t0) / 1400;
      const [sx, sy] = this.P(n.x, n.z, n.y + t * 1.5);
      g.globalAlpha = 1 - t;
      g.fillStyle = this.look.ink;
      const x = sx + n.dx * t, r = S * 0.055;
      g.beginPath(); g.ellipse(x, sy, r * 1.2, r * 0.85, -0.4, 0, TAU); g.fill();
      g.fillRect(x + r * 0.95, sy - S * 0.24, S * 0.02, S * 0.24);
      g.fillRect(x + r * 0.95, sy - S * 0.24, S * 0.1, S * 0.035);
      g.globalAlpha = 1;
    }
  }

  _floats(now) {
    if (!this.floats.length) return;
    const g = this.ctx, d = this.dpr;
    this.floats = this.floats.filter((f) => now - f.t0 < 1150);
    for (const f of this.floats) {
      if (!f.sp) f.sp = this._floatSprite(f);
      const t = (now - f.t0) / 1150, sp = f.sp;
      const [sx, sy] = this.P(f.x, f.z, f.y + ease(t) * 0.45);
      const pop = t < 0.12 ? 0.7 + 0.3 * (t / 0.12) : 1;
      const x = Math.max(sp.w / 2 + 6, Math.min(this.W - sp.w / 2 - 6, sx));
      g.globalAlpha = t < 0.72 ? 1 : 1 - (t - 0.72) / 0.28;
      if (pop === 1) g.drawImage(sp.cv, Math.round((x - sp.w / 2) * d) / d, Math.round((sy - sp.h / 2) * d) / d, sp.cv.width / d, sp.cv.height / d);
      else g.drawImage(sp.cv, x - sp.w / 2 * pop, sy - sp.h / 2 * pop, sp.cv.width / d * pop, sp.cv.height / d * pop);
    }
    g.globalAlpha = 1;
  }

  _petals(now) {
    if (!this.petals.length) return;
    const g = this.ctx;
    this.petals = this.petals.filter((p) => now - p.t0 < 5200);
    for (const p of this.petals) {
      const t = (now - p.t0) / 1000;
      const x = p.x + Math.sin(t * 2 + p.ph) * p.sway, y = p.y + p.vy * t;
      if (y > this.H + 20) continue;
      g.save();
      g.translate(x, y); g.rotate(p.rot + p.vr * t);
      g.fillStyle = p.c;
      g.beginPath(); g.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, TAU); g.fill();
      g.restore();
    }
  }

  // a still of the last landing, for the share card
  drawCardScene(ctx, w, h) {
    const keep = { ctx: this.ctx, W: this.W, H: this.H, S: this.S, dpr: this.dpr, cam: this.cam, phase: this.phase, cy: this.cy, shCache: this.shCache, plShadow: this.plShadow, plSprite: this.plSprite, dots: this.dots };
    Object.assign(this, { ctx, W: w, H: h, dpr: 1, S: w / 5.2, phase: 'card', cy: 0.6, shCache: new Map(), plShadow: null, plSprite: null, dots: null });
    try {
      const course = this.run.course, i1 = Math.max(1, this.run.idx);
      const prev = course.get(i1 - 1), b = course.get(i1), next = course.get(i1 + 1);
      this.cam = { x: b.x * 0.6 + next.x * 0.2 + prev.x * 0.2, z: b.z * 0.6 + next.z * 0.2 + prev.z * 0.2 };
      ctx.save();
      ctx.fillStyle = this.floorTo; ctx.fillRect(0, 0, w, h);
      // the same tiled floor as in the game
      const t = this._floorTile(this.S, 1), kx = t.pw / (2 * t.T), ky = t.ph / (2 * t.T);
      let ox = (w / 2 - (this.cam.x - this.cam.z) * kx) % t.pw, oy = (h * this.cy + (this.cam.x + this.cam.z) * ky) % t.ph;
      if (ox < 0) ox += t.pw;
      if (oy < 0) oy += t.ph;
      ctx.translate(ox - t.pw, oy - t.ph);
      ctx.fillStyle = ctx.createPattern(t.cv, 'repeat');
      ctx.fillRect(0, 0, w + t.pw * 2, h + t.ph * 2);
      ctx.restore();
      const reach = (b.shape === 'sq' ? b.half * 1.42 : b.half) + 0.4;
      this._plane(b.x, b.z, 0);
      this._rangoli({ r0: b.half * 0.7, r1: reach, streak: 4, rot: 0.2 });
      this._reset();
      const list = [prev, b, next].sort((p, q) => (q.x + q.z) - (p.x + p.z));
      for (const k of list) this._shadow(k, 0);
      for (const k of list) {
        this._block(k, this.top(k), 0, 0);
        if (k === b) { this._playerShadow({ x: b.x, z: b.z, y: this.top(b) }, this.top(b)); this._player(b.x, b.z, this.top(b), 0, 0, 0, 1, 0); }
      }
    } finally {
      Object.assign(this, keep);
    }
    return this.floorTo;
  }
}
