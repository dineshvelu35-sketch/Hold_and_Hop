// Hold & Hop - sounds, all made with WebAudio (no audio files to download).

export const Sound = {
  ctx: null,
  on: true,
  chargeNode: null,

  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    } catch (e) { this.ctx = null; }
  },

  resume() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  _env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  },

  _tone(freq, type, peak, attack, decay, when) {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime + (when || 0);
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    this._env(g, t, peak, attack, decay);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + attack + decay + 0.05);
    return o;
  },

  // rising hum while the player holds
  chargeStart(maxMs) {
    const c = this.ctx; if (!c || !this.on) return;
    this.chargeStop();
    const t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = 'triangle';
    o.frequency.setValueAtTime(180, t);
    o.frequency.linearRampToValueAtTime(560, t + maxMs / 1000);
    f.type = 'lowpass'; f.frequency.value = 1400;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.08);
    o.connect(f).connect(g).connect(c.destination);
    o.start(t);
    this.chargeNode = { o, g };
  },

  chargeStop() {
    const n = this.chargeNode; if (!n || !this.ctx) return;
    const t = this.ctx.currentTime;
    n.g.gain.cancelScheduledValues(t);
    n.g.gain.setValueAtTime(Math.max(n.g.gain.value, 0.0001), t);
    n.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    n.o.stop(t + 0.08);
    this.chargeNode = null;
  },

  // the "thok" of landing on wood / steel
  land(kind) {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime;
    const len = 0.08, buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'lowpass';
    if (kind === 'tabla') { this.drum(); return; }
    const metal = kind === 'tiffin' || kind === 'enamel' || kind === 'urli' || kind === 'thali';
    f.frequency.value = metal ? 2400 : 700;
    const g = c.createGain(); g.gain.value = 0.35;
    src.connect(f).connect(g).connect(c.destination);
    src.start(t);
    this._tone(metal ? 520 : 150, 'sine', 0.18, 0.004, metal ? 0.35 : 0.12);
    if (metal) this._tone(1310, 'sine', 0.05, 0.004, 0.5);
  },

  // a small bell, pitch climbs with the perfect streak
  perfect(streak) {
    const base = 660 * Math.pow(1.0595, Math.min(streak, 12) * 2);
    this._tone(base, 'sine', 0.12, 0.005, 0.7, 0.03);
    this._tone(base * 2.01, 'sine', 0.04, 0.005, 0.5, 0.03);
  },

  fall() {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(420, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.45);
    this._env(g, t, 0.12, 0.01, 0.5);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + 0.6);
  },

  // temple bell: inharmonic partials, long tail
  bell() {
    [[1, 0.12], [2.76, 0.05], [5.4, 0.025], [8.9, 0.01]].forEach(([m, p]) => this._tone(420 * m, 'sine', p, 0.004, 1.8));
  },

  // little radio tune on a pentatonic scale
  radio() {
    const notes = [523, 587, 659, 784, 880, 784, 659];
    notes.forEach((n, i) => this._tone(n, 'square', 0.025, 0.01, 0.16, i * 0.14));
  },

  // tabla hit: a pitched thump that drops quickly
  drum() {
    const c = this.ctx; if (!c || !this.on) return;
    const t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(260, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.18);
    this._env(g, t, 0.4, 0.004, 0.32);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + 0.4);
    this._tone(520, 'triangle', 0.08, 0.003, 0.12);
  },

  // short rising phrase for a new best score
  best() {
    [523, 659, 784, 1047].forEach((n, i) => this._tone(n, 'triangle', 0.11, 0.008, 0.32, 0.1 + i * 0.11));
  },

  tap() { this._tone(900, 'sine', 0.04, 0.002, 0.05); },
};
