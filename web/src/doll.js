// The hoppers.
//
// Every doll is built from parts (body, arms, head) so the head can nod on the
// body, the way a real Thanjavur thalaiyatti bommai does when you tap it.
// The game draws the body and each face once into small pictures and then only
// stamps them, so a richer doll costs nothing while playing.
//
// All paint functions work in "doll units": the caller scales the context so
// that 1 unit is the doll's size in pixels. Feet are at (0, 0), up is minus y.
// A head is painted around its own centre.

const TURN = Math.PI * 2;
const GOLD = '#f7c331', GOLD_D = '#cf8d12', RUBY = '#d62f3a', INK = '#241a2b', CREAM = '#fff8e6';
const GREEN = '#0f9f7a', PINK = '#e5397b', CRIMSON = '#d9363e', PURPLE = '#6a3fb8';
const SKIN = '#f3bb8d', SKIN_R = '#e5a676', HAIR = '#261b2e';
const ELE = '#6878bd', ELE_L = '#7a8acb', ELE_D = '#47579b';

export const FACES = ['idle', 'blink', 'joy', 'push', 'oops'];

function kit(g, L, u) {
  const T = {
    L, u,
    circ(x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TURN); return T; },
    ell(x, y, rx, ry, rot) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, TURN); return T; },
    path(fn) { g.beginPath(); fn(g); return T; },
    fill(c) { g.fillStyle = c; g.fill(); return T; },
    line(c, w) { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); return T; },
    ink() { if (L.outline) T.line(L.outline, 2 / u); return T; },
    // the side away from the light: inside `shape` but outside an ellipse pushed towards the light
    shade(shape, cx, cy, rx, ry, c) {
      if (!L.smooth) return T;
      g.save(); g.beginPath(); shape(g); g.clip();
      g.beginPath(); g.rect(-3, -3, 6, 6); g.ellipse(cx, cy, rx, ry, 0, 0, TURN);
      g.fillStyle = c; g.fill('evenodd'); g.restore();
      return T;
    },
    gloss(x, y, rx, ry, rot, a) { if (L.smooth) T.ell(x, y, rx, ry, rot).fill('rgba(255,255,255,' + (a || 0.36) + ')'); return T; },
  };
  return T;
}

// ----- shared face parts -----

// s: which side (-1 left, 1 right). k: size. The dark of an open eye is drawn live, so it can look around.
function eye(g, T, face, cx, cy, s, k, wing) {
  if (face === 'idle' || face === 'oops') {
    const b = face === 'oops' ? 1.16 : 1, rx = 0.046 * k * b, ry = 0.052 * k * b;
    T.ell(cx, cy, rx, ry).fill('#ffffff');
    if (face === 'oops') T.circ(cx, cy, 0.017 * k).fill(INK);
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, Math.PI * 1.02, Math.PI * 1.98);
    T.line(INK, 0.017 * k);
    if (wing) T.path((g) => { g.moveTo(cx + s * rx * 0.94, cy - ry * 0.2); g.lineTo(cx + s * (rx + 0.026 * k), cy - ry * 0.6); }).line(INK, 0.015 * k);
  } else if (face === 'blink') {
    T.path((g) => { g.moveTo(cx - 0.046 * k, cy + 0.004); g.quadraticCurveTo(cx, cy + 0.044 * k, cx + 0.046 * k, cy + 0.004); }).line(INK, 0.017 * k);
    if (wing) T.path((g) => { g.moveTo(cx + s * 0.04 * k, cy + 0.014 * k); g.lineTo(cx + s * 0.064 * k, cy + 0.03 * k); }).line(INK, 0.013 * k);
  } else if (face === 'joy') {
    T.path((g) => { g.moveTo(cx - 0.046 * k, cy + 0.024 * k); g.quadraticCurveTo(cx, cy - 0.05 * k, cx + 0.046 * k, cy + 0.024 * k); }).line(INK, 0.02 * k);
  } else { // push: squeezed shut with effort
    T.path((g) => { g.moveTo(cx + s * 0.038 * k, cy - 0.03 * k); g.lineTo(cx - s * 0.03 * k, cy + 0.004); g.lineTo(cx + s * 0.038 * k, cy + 0.038 * k); }).line(INK, 0.018 * k);
  }
}

function brows(g, T, face, c, w) {
  const lift = face === 'oops' ? -0.022 : face === 'joy' ? -0.008 : 0;
  for (const s of [-1, 1]) {
    if (face === 'push') T.path((g) => { g.moveTo(s * 0.04, -0.044); g.lineTo(s * 0.128, -0.074); }).line(c, w);
    else T.path((g) => { g.moveTo(s * 0.042, -0.058 + lift); g.quadraticCurveTo(s * 0.09, -0.09 + lift, s * 0.138, -0.056 + lift); }).line(c, w);
  }
}

function mouth(g, T, face, y) {
  const LIP = '#c62f3b';
  if (face === 'joy') {
    const open = (g) => { g.moveTo(-0.054, y - 0.012); g.quadraticCurveTo(0, y + 0.004, 0.054, y - 0.012); g.bezierCurveTo(0.052, y + 0.07, -0.052, y + 0.07, -0.054, y - 0.012); g.closePath(); };
    T.path(open).fill('#7a1626');
    g.save(); g.beginPath(); open(g); g.clip();
    T.ell(0, y + 0.05, 0.03, 0.018).fill('#f4838d');
    g.restore();
    T.path(open).line(LIP, 0.011);
  } else if (face === 'oops') {
    T.ell(0, y + 0.016, 0.021, 0.027).fill('#7a1626');
  } else if (face === 'push') {
    T.path((g) => { g.moveTo(-0.03, y + 0.012); g.quadraticCurveTo(-0.015, y - 0.006, 0, y + 0.012); g.quadraticCurveTo(0.015, y + 0.03, 0.03, y + 0.012); }).line(LIP, 0.015);
  } else {
    T.path((g) => { g.moveTo(-0.043, y); g.quadraticCurveTo(0, y + 0.044, 0.043, y); }).line(LIP, 0.018);
  }
}

const cheeks = (T, x, y, c) => { for (const s of [-1, 1]) T.ell(s * x, y, 0.036, 0.022).fill(c || 'rgba(236,86,96,0.42)'); };
const nose = (T) => T.path((g) => { g.moveTo(-0.012, 0.056); g.quadraticCurveTo(0, 0.07, 0.012, 0.056); }).line('rgba(140,70,40,0.55)', 0.01);

const faceShape = (g) => g.ellipse(0, 0.004, 0.2, 0.192, 0, 0, TURN);

// a jhumka: stud, little bell, bead. Hangs from (0, 0).
function jhumka(g, T) {
  T.circ(0, 0, 0.015).fill(GOLD).ink();
  T.path((g) => { g.moveTo(-0.03, 0.064); g.quadraticCurveTo(-0.03, 0.018, 0, 0.018); g.quadraticCurveTo(0.03, 0.018, 0.03, 0.064); g.closePath(); }).fill(GOLD).ink();
  T.circ(0, 0.074, 0.012).fill(RUBY);
}

// ----- the three dolls -----

export const DOLLS = {
  // The dancing doll: silk skirt with a pleated fan, jasmine round her bun, jhumkas that swing.
  bommi: {
    label: 'Bommi', size: 1.28, base: 0.27, neck: -0.59, headUp: 0.17, hs: 1.1,
    bodyBox: [-0.3, -0.64, 0.3, 0.03], headBox: [-0.27, -0.35, 0.27, 0.215],
    eyes: { x: 0.086, y: 0.012, r: 0.031 }, dangles: [0.214, 0.05],
    arms: {
      sh: [0.134, -0.545], w: 0.058, upper: GREEN, fore: SKIN, hand: SKIN, cuff: GOLD,
      rest: { el: [0.25, -0.46], ha: [0.16, -0.385] },
      up: { el: [0.262, -0.625], ha: [0.33, -0.79] },
      down: { el: [0.268, -0.43], ha: [0.226, -0.33] },
    },
    body(g, T) {
      const skirt = (g) => { g.moveTo(-0.255, -0.1); g.bezierCurveTo(-0.255, 0.035, 0.255, 0.035, 0.255, -0.1); g.bezierCurveTo(0.255, -0.26, 0.17, -0.37, 0.125, -0.42); g.lineTo(-0.125, -0.42); g.bezierCurveTo(-0.17, -0.37, -0.255, -0.26, -0.255, -0.1); g.closePath(); };
      const top = (g) => { g.moveTo(-0.127, -0.415); g.lineTo(0.127, -0.415); g.bezierCurveTo(0.152, -0.47, 0.158, -0.535, 0.13, -0.575); g.bezierCurveTo(0.09, -0.61, -0.09, -0.61, -0.13, -0.575); g.bezierCurveTo(-0.158, -0.535, -0.152, -0.47, -0.127, -0.415); g.closePath(); };
      // blouse, neck and necklace
      T.path(top).fill(GREEN).ink();
      T.shade(top, -0.03, -0.5, 0.14, 0.2, 'rgba(0,50,50,0.25)');
      T.path((g) => { g.moveTo(-0.06, -0.61); g.lineTo(0.06, -0.61); g.lineTo(0, -0.51); g.closePath(); }).fill(SKIN);
      T.path((g) => { g.moveTo(-0.082, -0.58); g.quadraticCurveTo(0, -0.42, 0.082, -0.58); }).line(GOLD, 0.017);
      T.circ(0, -0.497, 0.019).fill(RUBY);
      // silk skirt
      T.path(skirt).fill(PINK).ink();
      g.save(); g.beginPath(); skirt(g); g.clip();
      // the pleated fan in front
      T.path((g) => { g.moveTo(-0.042, -0.42); g.lineTo(0.042, -0.42); g.lineTo(0.128, -0.118); g.quadraticCurveTo(0, -0.088, -0.128, -0.118); g.closePath(); }).fill(GREEN);
      for (let i = -3; i <= 3; i++) T.path((g) => { g.moveTo(i * 0.012, -0.41); g.lineTo(i * 0.04, -0.105); }).line(i === -3 || i === 3 ? GOLD : 'rgba(247,195,49,0.6)', i === -3 || i === 3 ? 0.012 : 0.007);
      // zari border round the hem
      T.path((g) => { g.moveTo(-0.3, -0.145); g.quadraticCurveTo(0, -0.075, 0.3, -0.145); g.lineTo(0.3, -0.072); g.quadraticCurveTo(0, -0.002, -0.3, -0.072); g.closePath(); }).fill(GOLD);
      T.path((g) => { g.moveTo(-0.3, -0.162); g.quadraticCurveTo(0, -0.092, 0.3, -0.162); }).line(CREAM, 0.012);
      for (let i = -3; i <= 3; i++) { const x = i * 0.072; T.circ(x, -0.074 - 0.035 * (x / 0.3) * (x / 0.3), 0.0145).fill(RUBY); }
      // small gold butta on the silk
      for (const s of [-1, 1]) for (const [x, y] of [[0.168, -0.2], [0.128, -0.29], [0.205, -0.262]]) T.circ(s * x, y, 0.0095).fill(GOLD);
      T.shade((g) => g.rect(-1, -1, 2, 2), -0.06, -0.2, 0.25, 0.44, 'rgba(110,0,70,0.24)');
      T.gloss(-0.165, -0.255, 0.02, 0.066, 0.34);
      g.restore();
      // waist belt
      T.path((g) => { g.moveTo(-0.128, -0.45); g.lineTo(0.128, -0.45); g.quadraticCurveTo(0.145, -0.425, 0.134, -0.4); g.lineTo(-0.134, -0.4); g.quadraticCurveTo(-0.145, -0.425, -0.128, -0.45); g.closePath(); }).fill(GOLD).ink();
      T.circ(0, -0.425, 0.018).fill(RUBY);
      for (const s of [-1, 1]) T.circ(s * 0.07, -0.425, 0.009).fill(GOLD_D);
    },
    head(g, T, face) {
      // hair at the back and the bun
      T.circ(0, -0.012, 0.212).fill(HAIR).ink();
      T.circ(0, -0.238, 0.088).fill(HAIR).ink();
      T.gloss(-0.03, -0.275, 0.03, 0.014, -0.3, 0.16);
      for (const s of [-1, 1]) T.circ(s * 0.197, 0.03, 0.034).fill(SKIN_R).ink();
      T.path(faceShape).fill(SKIN).ink();
      T.shade(faceShape, -0.045, -0.02, 0.205, 0.2, 'rgba(170,74,40,0.2)');
      // hair in front, parted in the middle
      T.path((g) => { g.moveTo(-0.204, 0.0); g.bezierCurveTo(-0.218, -0.13, -0.12, -0.214, 0, -0.214); g.bezierCurveTo(0.12, -0.214, 0.218, -0.13, 0.204, 0.0); g.quadraticCurveTo(0.166, -0.116, 0, -0.142); g.quadraticCurveTo(-0.166, -0.116, -0.204, 0.0); g.closePath(); }).fill(HAIR).ink();
      if (T.L.smooth) T.path((g) => { g.moveTo(-0.15, -0.13); g.quadraticCurveTo(-0.09, -0.185, -0.03, -0.19); }).line('rgba(255,255,255,0.16)', 0.014);
      // jasmine round the foot of the bun, with two kanakambaram
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (0.05 + i * 0.15);
        T.circ(Math.cos(a) * 0.104, -0.236 + Math.sin(a) * 0.05, 0.025).fill(i === 1 || i === 5 ? '#ff8a3c' : '#fffaf0').ink();
      }
      // gold along the hairline and the parting, a pendant on the forehead, sun and moon on the hair
      T.path((g) => { g.moveTo(0.192, -0.042); g.quadraticCurveTo(0.16, -0.118, 0, -0.142); g.quadraticCurveTo(-0.16, -0.118, -0.192, -0.042); }).line(GOLD, 0.014);
      T.path((g) => { g.moveTo(0, -0.17); g.lineTo(0, -0.13); }).line(GOLD, 0.014);
      for (const s of [-1, 1]) T.circ(s * 0.082, -0.172, 0.017).fill(GOLD);
      T.circ(0, -0.122, 0.025).fill(GOLD).ink(); T.circ(0, -0.122, 0.011).fill(RUBY);
      T.circ(0, -0.07, 0.0125).fill(RUBY); // bindi
      cheeks(T, 0.128, 0.078);
      brows(g, T, face, INK, 0.013);
      for (const s of [-1, 1]) eye(g, T, face, s * 0.086, 0.012, s, 1, true);
      nose(T);
      mouth(g, T, face, 0.098);
    },
  },

  // The king from the old roly-poly pair: crown, pearls, a sash, and a moustache he is proud of.
  raja: {
    label: 'Raja', size: 1.22, base: 0.285, neck: -0.59, headUp: 0.17, hs: 1.06,
    bodyBox: [-0.31, -0.64, 0.31, 0.03], headBox: [-0.27, -0.49, 0.27, 0.215],
    eyes: { x: 0.086, y: 0.012, r: 0.03 },
    arms: {
      sh: [0.15, -0.535], w: 0.062, upper: CRIMSON, fore: CRIMSON, hand: SKIN_R,
      rest: { el: [0.292, -0.445], ha: [0.226, -0.36] },
      up: { el: [0.288, -0.615], ha: [0.348, -0.785] },
      down: { el: [0.302, -0.42], ha: [0.268, -0.32] },
    },
    body(g, T) {
      const dome = (g) => { g.moveTo(-0.27, -0.11); g.bezierCurveTo(-0.27, 0.04, 0.27, 0.04, 0.27, -0.11); g.bezierCurveTo(0.27, -0.33, 0.2, -0.5, 0.14, -0.57); g.bezierCurveTo(0.09, -0.605, -0.09, -0.605, -0.14, -0.57); g.bezierCurveTo(-0.2, -0.5, -0.27, -0.33, -0.27, -0.11); g.closePath(); };
      T.path(dome).fill(CRIMSON);
      g.save(); g.beginPath(); dome(g); g.clip();
      // silk dhoti under the coat
      T.path((g) => { g.moveTo(-0.3, -0.2); g.quadraticCurveTo(0, -0.12, 0.3, -0.2); g.lineTo(0.3, 0.1); g.lineTo(-0.3, 0.1); g.closePath(); }).fill('#fff1cf');
      for (let i = -3; i <= 3; i++) if (i) T.path((g) => { g.moveTo(i * 0.03, -0.14); g.lineTo(i * 0.068, 0.02); }).line('rgba(206,140,30,0.5)', 0.008);
      T.path((g) => { g.moveTo(-0.3, -0.082); g.quadraticCurveTo(0, -0.012, 0.3, -0.082); }).line(GREEN, 0.024);
      // gold front, then the hem of the coat
      g.fillStyle = GOLD; g.fillRect(-0.034, -0.62, 0.068, 0.46);
      for (const y of [-0.49, -0.4, -0.31, -0.225]) T.circ(0, y, 0.0145).fill(RUBY);
      // green sash from one shoulder
      T.path((g) => { g.moveTo(0.07, -0.61); g.lineTo(0.17, -0.57); g.lineTo(-0.24, -0.185); g.lineTo(-0.3, -0.265); g.closePath(); }).fill(GREEN);
      T.path((g) => { g.moveTo(0.07, -0.61); g.lineTo(-0.3, -0.265); g.moveTo(0.17, -0.57); g.lineTo(-0.24, -0.185); }).line(GOLD, 0.011);
      T.path((g) => { g.moveTo(-0.3, -0.2); g.quadraticCurveTo(0, -0.12, 0.3, -0.2); }).line(GOLD, 0.036);
      for (let i = -3; i <= 3; i++) { const x = i * 0.075; T.circ(x, -0.16 - 0.04 * (x / 0.3) * (x / 0.3), 0.01).fill(RUBY); }
      // pearls
      for (let i = 0; i <= 8; i++) { const a = Math.PI * (0.14 + i * 0.09); T.circ(Math.cos(a) * 0.128, -0.59 + Math.sin(a) * 0.128, 0.0145).fill('#fffaf0'); }
      T.circ(0, -0.446, 0.022).fill(GOLD); T.circ(0, -0.446, 0.012).fill(GREEN);
      T.shade((g) => g.rect(-1, -1, 2, 2), -0.065, -0.24, 0.265, 0.46, 'rgba(90,0,40,0.24)');
      T.gloss(-0.185, -0.33, 0.02, 0.07, 0.3);
      g.restore();
      T.path(dome).ink();
    },
    head(g, T, face) {
      for (const s of [-1, 1]) { T.circ(s * 0.2, 0.03, 0.036).fill(SKIN_R).ink(); T.circ(s * 0.208, 0.068, 0.015).fill(GOLD); }
      T.path(faceShape).fill(SKIN_R).ink();
      T.shade(faceShape, -0.045, -0.02, 0.205, 0.2, 'rgba(150,60,30,0.2)');
      for (const s of [-1, 1]) T.ell(s * 0.186, -0.03, 0.02, 0.05).fill(HAIR);
      // crown
      const crown = (g) => { g.moveTo(-0.16, -0.15); g.lineTo(-0.122, -0.33); g.quadraticCurveTo(-0.11, -0.405, 0, -0.425); g.quadraticCurveTo(0.11, -0.405, 0.122, -0.33); g.lineTo(0.16, -0.15); g.closePath(); };
      T.path(crown).fill(GOLD).ink();
      T.shade(crown, -0.05, -0.28, 0.14, 0.3, 'rgba(160,90,0,0.3)');
      T.path((g) => { g.moveTo(-0.13, -0.302); g.quadraticCurveTo(0, -0.272, 0.13, -0.302); }).line(GOLD_D, 0.011);
      T.circ(0, -0.348, 0.022).fill(RUBY);
      for (const s of [-1, 1]) T.circ(s * 0.074, -0.262, 0.015).fill(GREEN);
      T.gloss(-0.085, -0.3, 0.012, 0.06, 0.2, 0.45);
      T.circ(0, -0.442, 0.03).fill(RUBY).ink();
      T.gloss(-0.01, -0.452, 0.009, 0.007, 0, 0.6);
      // turban roll under the crown, with a brooch
      T.path((g) => { g.moveTo(-0.216, -0.02); g.bezierCurveTo(-0.242, -0.15, -0.13, -0.226, 0, -0.226); g.bezierCurveTo(0.13, -0.226, 0.242, -0.15, 0.216, -0.02); g.quadraticCurveTo(0, -0.21, -0.216, -0.02); g.closePath(); }).fill(PURPLE).ink();
      for (const s of [-1, 1]) for (const x of [0.07, 0.135]) T.path((g) => { g.moveTo(s * x, -0.212 + x * 0.3); g.lineTo(s * (x + 0.03), -0.125 + x * 0.42); }).line('rgba(255,255,255,0.22)', 0.012);
      T.path((g) => { g.moveTo(0.2, -0.045); g.quadraticCurveTo(0, -0.196, -0.2, -0.045); }).line(GOLD, 0.013);
      T.circ(0, -0.168, 0.036).fill(GOLD).ink(); T.circ(0, -0.168, 0.018).fill(GREEN);
      T.ell(0, -0.08, 0.008, 0.019).fill(RUBY); // tilak
      cheeks(T, 0.132, 0.07, 'rgba(226,80,80,0.34)');
      brows(g, T, face, INK, 0.019);
      for (const s of [-1, 1]) eye(g, T, face, s * 0.086, 0.012, s, 0.96, false);
      nose(T);
      mouth(g, T, face, 0.118);
      // the moustache, curled up at the ends
      for (const s of [-1, 1]) T.path((g) => { g.moveTo(0, 0.066); g.bezierCurveTo(s * 0.05, 0.05, s * 0.1, 0.078, s * 0.13, 0.05); g.bezierCurveTo(s * 0.142, 0.038, s * 0.152, 0.02, s * 0.143, 0.006); g.bezierCurveTo(s * 0.172, 0.04, s * 0.152, 0.088, s * 0.115, 0.098); g.bezierCurveTo(s * 0.08, 0.108, s * 0.035, 0.106, 0, 0.09); g.closePath(); }).fill(INK);
    },
  },

  // A temple elephant calf, dressed for the festival. Trunk up when things go well.
  appu: {
    label: 'Appu', size: 1.28, base: 0.3, neck: -0.56, headUp: 0.15, hs: 1.08,
    bodyBox: [-0.31, -0.63, 0.31, 0.03], headBox: [-0.43, -0.28, 0.43, 0.39],
    eyes: { x: 0.118, y: 0.012, r: 0.0225 },
    arms: null,
    body(g, T) {
      const dome = (g) => { g.moveTo(-0.285, -0.11); g.bezierCurveTo(-0.285, 0.04, 0.285, 0.04, 0.285, -0.11); g.bezierCurveTo(0.285, -0.36, 0.22, -0.52, 0.15, -0.57); g.bezierCurveTo(0.09, -0.6, -0.09, -0.6, -0.15, -0.57); g.bezierCurveTo(-0.22, -0.52, -0.285, -0.36, -0.285, -0.11); g.closePath(); };
      T.path(dome).fill(ELE);
      g.save(); g.beginPath(); dome(g); g.clip();
      // the festival cloth over the back shows on both sides
      for (const s of [-1, 1]) {
        T.path((g) => { g.moveTo(s * 0.34, -0.62); g.lineTo(s * 0.2, -0.62); g.quadraticCurveTo(s * 0.185, -0.36, s * 0.215, -0.17); g.lineTo(s * 0.34, -0.17); g.closePath(); }).fill(CRIMSON);
        T.path((g) => { g.moveTo(s * 0.2, -0.62); g.quadraticCurveTo(s * 0.185, -0.36, s * 0.215, -0.17); g.lineTo(s * 0.34, -0.17); }).line(GOLD, 0.02);
        for (const [x, y] of [[0.238, -0.34], [0.243, -0.25], [0.228, -0.43]]) T.circ(s * x, y, 0.01).fill(GOLD);
        for (let i = 0; i < 2; i++) T.circ(s * (0.228 + i * 0.034), -0.14, 0.011).fill(GOLD);
      }
      // front legs, toenails, and the dark between the legs
      T.path((g) => { g.moveTo(-0.03, -0.3); g.lineTo(0.03, -0.3); g.lineTo(0.03, 0.06); g.lineTo(-0.03, 0.06); g.closePath(); }).fill('rgba(26,30,100,0.3)');
      for (const s of [-1, 1]) {
        const x0 = s * 0.028, x1 = s * 0.198;
        T.path((g) => { g.moveTo(x0, -0.27); g.quadraticCurveTo(x0, -0.35, (x0 + x1) / 2, -0.35); g.quadraticCurveTo(x1, -0.35, x1, -0.27); g.lineTo(x1, 0.06); g.lineTo(x0, 0.06); g.closePath(); }).fill(ELE_L);
        for (const dx of [-0.052, 0, 0.052]) T.ell(s * 0.113 + dx, -0.028 + (dx * s > 0 ? 0 : 0.008), 0.019, 0.022).fill('#fff3dc');
      }
      T.shade((g) => g.rect(-1, -1, 2, 2), -0.07, -0.24, 0.275, 0.47, 'rgba(22,24,96,0.26)');
      T.gloss(-0.14, -0.2, 0.014, 0.05, 0.1, 0.22);
      g.restore();
      T.path(dome).ink();
      // marigold garland round the neck
      for (let i = 0; i <= 10; i++) { const a = Math.PI * (0.06 + i * 0.088); T.circ(Math.cos(a) * 0.2, -0.575 + Math.sin(a) * 0.2, 0.027).fill(i % 2 ? '#ffd23f' : '#ff9a2e').ink(); }
    },
    head(g, T, face) {
      const L = T.L, skull = (g) => g.ellipse(0, 0, 0.205, 0.19, 0, 0, TURN);
      for (const s of [-1, 1]) {
        T.ell(s * 0.262, -0.012, 0.135, 0.165, s * 0.14).fill(ELE).ink();
        T.ell(s * 0.274, -0.004, 0.086, 0.116, s * 0.14).fill('#f5a6bb');
      }
      for (const dx of [-0.034, 0, 0.034]) T.path((g) => { g.moveTo(dx * 0.4, -0.18); g.lineTo(dx, -0.243); }).line(ELE_D, 0.013);
      T.path(skull).fill(ELE).ink();
      T.shade(skull, -0.04, -0.03, 0.2, 0.19, 'rgba(30,30,110,0.2)');
      // trunk: hangs with a curl, lifts when happy, curls tight with effort, goes limp on a slip
      const trunk = (g) => {
        g.moveTo(0, 0.04);
        if (face === 'joy') { g.bezierCurveTo(0, 0.21, 0.15, 0.25, 0.196, 0.13); g.bezierCurveTo(0.22, 0.07, 0.2, 0.0, 0.238, -0.055); }
        else if (face === 'push') { g.bezierCurveTo(0, 0.16, 0, 0.2, 0.022, 0.232); g.bezierCurveTo(0.062, 0.272, 0.104, 0.222, 0.07, 0.19); }
        else if (face === 'oops') g.bezierCurveTo(0, 0.15, 0.004, 0.25, -0.012, 0.335);
        else { g.bezierCurveTo(0, 0.17, -0.006, 0.25, 0.04, 0.3); g.bezierCurveTo(0.072, 0.332, 0.118, 0.31, 0.11, 0.264); }
      };
      T.path(trunk).line(L.outline || 'rgba(30,36,110,0.42)', L.outline ? 0.094 + 4 / T.u : 0.11);
      T.path(trunk).line(ELE_L, 0.094);
      if (face === 'idle' || face === 'blink') for (const y of [0.15, 0.2, 0.248]) T.path((g) => { g.moveTo(-0.034, y); g.quadraticCurveTo(0, y + 0.014, 0.034, y); }).line(ELE_D, 0.008);
      for (const s of [-1, 1]) T.ell(s * 0.07, 0.116, 0.0135, 0.03, -s * 0.35).fill('#fff8e8').ink();
      // nettipattam: the gold forehead piece
      T.path((g) => { g.moveTo(-0.092, -0.165); g.quadraticCurveTo(0, -0.202, 0.092, -0.165); g.bezierCurveTo(0.086, -0.06, 0.04, 0.04, 0, 0.088); g.bezierCurveTo(-0.04, 0.04, -0.086, -0.06, -0.092, -0.165); g.closePath(); }).fill(GOLD).ink();
      T.path((g) => { g.moveTo(-0.062, -0.146); g.quadraticCurveTo(0, -0.172, 0.062, -0.146); g.bezierCurveTo(0.058, -0.07, 0.03, 0.0, 0, 0.044); g.bezierCurveTo(-0.03, 0.0, -0.058, -0.07, -0.062, -0.146); }).line(GOLD_D, 0.009);
      for (const [y, r] of [[-0.118, 0.021], [-0.066, 0.016], [-0.023, 0.012]]) T.circ(0, y, r).fill(RUBY);
      T.gloss(-0.05, -0.12, 0.009, 0.035, 0.2, 0.5);
      cheeks(T, 0.152, 0.086, 'rgba(246,110,146,0.5)');
      for (const s of [-1, 1]) eye(g, T, face, s * 0.118, 0.012, s, 0.72, true);
      if (face === 'oops') T.path((g) => { g.moveTo(0.2, -0.12); g.quadraticCurveTo(0.228, -0.085, 0.2, -0.07); g.quadraticCurveTo(0.172, -0.085, 0.2, -0.12); }).fill('#dff3ff'); // a drop of sweat
    },
  },
};

export const DOLL_IDS = Object.keys(DOLLS);

// ----- painters the game calls -----

export function paintBody(g, who, L, u) {
  const T = kit(g, L, u);
  who.body(g, T);
  if (L.smooth) T.ell(0, who.neck + 0.04, 0.115, 0.04).fill('rgba(30,10,50,0.2)'); // the head's shadow on the shoulders
}

export function paintHead(g, who, L, u, face) { who.head(g, kit(g, L, u), face); }

// arms: a = 0 hands on hips, 1 thrown up, -1 pushed down while charging
export function paintArms(g, who, L, u, a) {
  const A = who.arms;
  if (!A) return;
  const T = kit(g, L, u), to = a >= 0 ? A.up : A.down, k = Math.min(1, Math.abs(a));
  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const el = mix(A.rest.el, to.el, k), ha = mix(A.rest.ha, to.ha, k);
  const seg = (p, q, c, w, cap) => { g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.strokeStyle = c; g.lineWidth = w; g.lineCap = cap || 'round'; g.lineJoin = 'round'; g.stroke(); };
  for (const s of [-1, 1]) {
    const S0 = [A.sh[0] * s, A.sh[1]], E = [el[0] * s, el[1]], H = [ha[0] * s, ha[1]];
    if (L.outline) {
      g.beginPath(); g.moveTo(S0[0], S0[1]); g.lineTo(E[0], E[1]); g.lineTo(H[0], H[1]);
      g.strokeStyle = L.outline; g.lineWidth = A.w + 4 / u; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
      T.circ(H[0], H[1], A.w * 0.56 + 2 / u).fill(L.outline);
    }
    seg(E, H, A.fore, A.w * 0.92);
    seg(mix(E, H, 0.5), mix(E, H, 0.8), GOLD, A.w * 0.98, 'butt'); // bangles, or the gold cuff
    T.circ(H[0], H[1], A.w * 0.56).fill(A.hand);
    seg(S0, E, A.upper, A.w);
    if (A.cuff) seg(mix(S0, E, 0.62), mix(S0, E, 0.84), A.cuff, A.w * 1.02, 'butt');
  }
}

// the moving bits on the head: where the eyes look, and anything that dangles
export function paintHeadLive(g, who, L, u, face, lx, ly, swing) {
  const T = kit(g, L, u), E = who.eyes;
  if (face === 'idle') for (const s of [-1, 1]) {
    const x = s * E.x + lx * E.r * 0.36, y = E.y + ly * E.r * 0.36;
    T.circ(x, y, E.r).fill(INK);
    T.circ(x - E.r * 0.34, y - E.r * 0.4, E.r * 0.36).fill('#ffffff');
    T.circ(x + E.r * 0.4, y + E.r * 0.38, E.r * 0.15).fill('#ffffff');
  }
  if (who.dangles) for (const s of [-1, 1]) {
    g.save(); g.translate(s * who.dangles[0], who.dangles[1]); g.rotate(swing || 0);
    jhumka(g, T);
    g.restore();
  }
}

// the whole doll standing still, for buttons and page headers
export function paintDoll(g, who, L, u, face) {
  g.save();
  g.scale(u, u);
  paintBody(g, who, L, u);
  paintArms(g, who, L, u, 0);
  g.translate(0, who.neck); g.scale(who.hs, who.hs); g.translate(0, -who.headUp);
  paintHead(g, who, L, u, face || 'idle');
  paintHeadLive(g, who, L, u, face || 'idle', 0, 0, 0);
  g.restore();
}

// how far a doll reaches from its feet, in doll units: [left, top, right, bottom]
export function dollBox(who) {
  const k = who.hs, h = who.headBox, b = who.bodyBox, up = who.neck - who.headUp * k;
  return [Math.min(b[0], h[0] * k), Math.min(b[1], up + h[1] * k), Math.max(b[2], h[2] * k), Math.max(b[3], up + h[3] * k)];
}
