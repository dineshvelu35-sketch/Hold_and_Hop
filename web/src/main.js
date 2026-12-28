// Hold & Hop - screens and app flow.
import { hashSeed, dayKey, nextCourseAt, CFG } from '../../shared/sim.js';
import { Game, LOOKS, DEMO_SEED } from './game.js';
import { DOLLS, DOLL_IDS, paintDoll, dollBox } from './doll.js';
import { Sound } from './audio.js';
import { Api, Store } from './api.js';
import { Ads } from './ads.js';
import { makeCard, shareText } from './share.js';

const $ = (id) => document.getElementById(id);
const LAUNCH_DAY = '2026-12-24';

const st = {
  settings: Object.assign({ sound: true, vib: true, steady: false, big: false, remind: false, look: 'colour', doll: 'bommi' }, Store.get('settings', {})),
  day: dayKey(Date.now()),
  seed: 0,
  online: false,
  groups: Store.get('groups', []),
  group: Store.get('group', null),
  mode: 'idle',
  scope: 'group',
  period: 'day',   // leaderboard: 'day' for today's course, 'all' for best ever
  country: Store.get('country', '') || guessCountry(),   // two letters; the server says for sure once online
  calMonth: '', calPick: '',
  hinted: Store.get('hinted', false),
  tut: Store.get('tut', false),   // has this person been through the tutorial?
  target: 0,
  share: null,
};

// the Android (or iPhone) app around the game, when there is one
const NATIVE = window.HHNative || null;

function inFrame() { try { return window.self !== window.top; } catch (e) { return true; } }
// where a group invite link points. Empty until the game has a real web address.
function shareBase() {
  if (window.HH_SHARE_BASE) return String(window.HH_SHARE_BASE).replace(/\/$/, '');
  if (location.protocol.startsWith('http') && !inFrame()) return location.origin;
  return '';
}
// the link at the end of a shared score: the group link, else the app's download link, else nothing
function scoreLink() {
  const base = shareBase();
  if (base) return base + (st.group ? `/?g=${st.group.code}` : '/');
  return NATIVE && NATIVE.shareLink ? NATIVE.shareLink() : '';
}

// room for the phone's status bar and gesture bar, sent by the app
function setInsets(top, bottom) {
  const r = document.documentElement.style;
  r.setProperty('--sat', top + 'px'); r.setProperty('--sab', bottom + 'px');
}
if (NATIVE && NATIVE.insetTop) setInsets(NATIVE.insetTop(), NATIVE.insetBottom());
window.__hhInsets = (top, bottom) => { setInsets(top, bottom); try { layoutHome(); } catch (e) {} };
// people who set a large font on their phone get the bigger text from the start
if (NATIVE && NATIVE.fontScale && Store.get('settings', null) === null && NATIVE.fontScale() >= 1.15) st.settings.big = true;
// the phone knows best whether the reminder is really on
if (NATIVE && NATIVE.reminderOn) st.settings.remind = !!NATIVE.reminderOn();
const waLink = (text) => 'https://wa.me/?text=' + encodeURIComponent(text);

function toast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('on'), ms || 2800);
}

function saveSettings() { Store.set('settings', st.settings); }
function applySettings() {
  const s = st.settings;
  if (!LOOKS[s.look]) s.look = 'colour';
  document.documentElement.classList.toggle('big', !!s.big);
  Sound.on = !!s.sound;
  game.vibrate = !!s.vib;
  if (!DOLLS[s.doll]) s.doll = 'bommi';
  $('app').dataset.look = s.look;
  const fresh = game.lookName !== s.look || game.dollName !== s.doll;
  if (game.lookName !== s.look) game.setLook(s.look);
  if (game.dollName !== s.doll) game.setDoll(s.doll);
  if (fresh) pageDolls();
}

// ---------- country and local time ----------
// Until the server says where the phone is, a rough guess from its time zone. Only used for the label.
function guessCountry() {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  const map = { 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Dubai': 'AE', 'Asia/Colombo': 'LK', 'Europe/London': 'GB', 'Asia/Qatar': 'QA', 'Asia/Riyadh': 'SA', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'America/Toronto': 'CA' };
  return map[tz] || (tz.indexOf('America/') === 0 ? 'US' : 'IN');
}
function countryName(code) {
  if (!code) return 'your country';
  try { const n = new Intl.DisplayNames(['en'], { type: 'region' }).of(code); if (n && n !== code) return n; } catch (e) {}
  return { IN: 'India', SG: 'Singapore', MY: 'Malaysia', AE: 'UAE', LK: 'Sri Lanka', US: 'USA', GB: 'UK' }[code] || code;
}
// the country tab: "All India", "All Singapore", or just the name when it's long
function countryTab(code) {
  const short = { AE: 'UAE', GB: 'UK', US: 'USA' }[code];
  const n = short || countryName(code);
  return n.length <= 6 ? 'All ' + n : n;
}
// The new course opens at 7pm India time everywhere. This says when that is on this phone: "7pm", "9:30pm".
function courseTime() {
  const d = new Date(nextCourseAt(Date.now())), h = d.getHours(), m = d.getMinutes();
  return (h % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? 'am' : 'pm');
}
function showCourseTime() { for (const el of document.querySelectorAll('.ctime')) el.textContent = courseTime(); }

// ---------- today's numbers ----------
function daily() {
  let d = Store.get('daily', null);
  if (!d || d.day !== st.day) d = { day: st.day, best: 0, tries: 0, perfects: 0 };
  return d;
}
function courseNo(day) { return Math.max(1, Math.round((Date.parse(day) - Date.parse(LAUNCH_DAY)) / 86400e3) + 1); }
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

// The days you played, by your own calendar. They feed the week strip and the streak.
function localDay(back) {
  const d = new Date(); d.setDate(d.getDate() - (back || 0));
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function playedDays() { return Store.get('days', []); }
function markPlayed() {
  const today = localDay(), days = playedDays();
  if (!days.includes(today)) { days.push(today); Store.set('days', days.slice(-40)); }
}
function streak() {
  const days = new Set(playedDays()), today = days.has(localDay());
  let n = 0, k = today ? 0 : 1;
  while (days.has(localDay(k))) { n++; k++; }
  return { n, today };
}

// Your high score for each day, by your own calendar, for the week strip and the calendar.
// b = best of any game, c = best on the daily course, p = best in practice, t = games, f = perfect landings in the best one.
function hist() { return Store.get('hist', {}); }
function recordDay(info) {
  const h = hist(), k = localDay(), e = h[k] || { b: 0, c: 0, p: 0, t: 0, f: 0 };
  e.t++;
  if (info.mode === 'daily') { e.c = Math.max(e.c, info.score); e.dc = (e.dc || 0) + 1; } else { e.p = Math.max(e.p, info.score); e.pc = (e.pc || 0) + 1; }
  if (info.score > e.b || e.t === 1) { e.b = info.score; e.f = info.perfects; }
  h[k] = e;
  const keys = Object.keys(h).sort(); // keep a bit over a year
  for (const old of keys.slice(0, Math.max(0, keys.length - 400))) delete h[old];
  Store.set('hist', h);
}
// best ever on the daily course, the same thing the All time board ranks
function allBest() {
  const a = Store.get('allBest', null) || { score: 0, day: '' }, d = daily();
  if (d.best > a.score) { a.score = d.best; a.day = localDay(); Store.set('allBest', a); }
  return a;
}
function parseDay(k) { const p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
function niceDay(k, long) {
  return parseDay(k).toLocaleDateString('en-IN', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short' });
}

// Medals, named after the metals in an Indian kitchen.
const MEDALS = [
  { at: 25, name: 'Iron', a: '#8d929b', b: '#565b64' },
  { at: 75, name: 'Copper', a: '#eba476', b: '#b0602f' },
  { at: 150, name: 'Brass', a: '#f4d46f', b: '#b98a1a' },
  { at: 300, name: 'Silver', a: '#f3f6f9', b: '#a7b1bb' },
  { at: 500, name: 'Gold', a: '#ffd84d', b: '#e0980f' },
];
function medalFor(score) { let m = null; for (const x of MEDALS) if (score >= x.at) m = x; return m; }
function coin(m, size) {
  const a = m ? m.a : '#efedea', b = m ? m.b : '#d3cfc8';
  let petals = '';
  for (let k = 0; k < 8; k++) petals += `<ellipse cx="24" cy="14.500" rx="3.200" ry="6.200" transform="rotate(${k * 45} 24 24)"/>`;
  return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="${b}"/><circle cx="24" cy="24" r="19" fill="${a}"/><g fill="${b}" opacity=".75">${petals}</g><circle cx="24" cy="24" r="4.500" fill="${a}"/></svg>`;
}
function showMedal(score) {
  const m = medalFor(score), next = MEDALS[m ? MEDALS.indexOf(m) + 1 : 0];
  $('medalCoin').innerHTML = coin(m, 40);
  $('medalName').textContent = m ? m.name + ' medal' : 'No medal yet';
  $('medalNext').textContent = next ? `${next.at - score} more for ${next.name}` : 'Top of the shelf';
  const from = m ? m.at : 0, bar = $('medalBar');
  bar.style.transition = 'none'; bar.style.width = '0%';
  void bar.offsetWidth;
  bar.style.transition = '';
  bar.style.width = (next ? Math.max(3, Math.round((score - from) / (next.at - from) * 100)) : 100) + '%';
}

// small pictures used in the screens
const RANGOLI_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="#e8457e"><ellipse cx="12" cy="5.500" rx="2.600" ry="4.500"/><ellipse cx="12" cy="18.500" rx="2.600" ry="4.500"/><ellipse cx="5.500" cy="12" rx="4.500" ry="2.600"/><ellipse cx="18.500" cy="12" rx="4.500" ry="2.600"/></g><g fill="#f7b52e" transform="rotate(45 12 12)"><ellipse cx="12" cy="5.500" rx="2.600" ry="4.500"/><ellipse cx="12" cy="18.500" rx="2.600" ry="4.500"/><ellipse cx="5.500" cy="12" rx="4.500" ry="2.600"/><ellipse cx="18.500" cy="12" rx="4.500" ry="2.600"/></g><circle cx="12" cy="12" r="3" fill="#fff"/></svg>';
// a still picture of a doll, painted by the same code the game uses
function dollPic(id, h) {
  const who = DOLLS[id], L = LOOKS[st.settings.look] || LOOKS.colour, box = dollBox(who);
  const d = Math.min(3, window.devicePixelRatio || 1), u = h / (box[3] - box[1]), w = (box[2] - box[0]) * u;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * d); cv.height = Math.ceil(h * d);
  cv.style.width = w.toFixed(1) + 'px'; cv.style.height = h + 'px';
  const g = cv.getContext('2d');
  g.setTransform(d, 0, 0, d, -box[0] * u * d, -box[1] * u * d);
  paintDoll(g, who, L, u);
  return cv;
}
function pageDolls() {
  document.querySelectorAll('.page-doll').forEach((el) => { el.textContent = ''; el.appendChild(dollPic(st.settings.doll, 66)); });
}
const AVATAR = ['#f04a3a', '#19a08f', '#3f7fd6', '#f0a12b', '#e25595', '#7a5cd6'];
function avatar(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return `<span class="av" style="background:${AVATAR[h % AVATAR.length]}">${escapeHtml((name.trim()[0] || '?').toUpperCase())}</span>`;
}

// ---------- screens ----------
function show(id) {
  for (const s of ['home', 'over', 'board', 'settings', 'cal']) $(s).hidden = s !== id;
  const playing = id === null;
  $('hud').hidden = !playing;
  $('btnQuit').hidden = !playing;
  if (!playing) $('hint').hidden = true;
  if (!playing || st.mode !== 'lesson') { $('coach').hidden = true; $('coachDone').hidden = true; $('app').classList.remove('lesson'); }
  game.keysOn = playing;
  game.paused = id === 'board' || id === 'settings' || id === 'cal';
}

function renderHome() {
  const hrs = Math.max(1, Math.round((nextCourseAt(Date.now()) - Date.now()) / 3600e3));
  $('courseLine').textContent = `Course No. ${courseNo(st.day)}, closes in ${plural(hrs, 'hour', 'hours')}`;
  // the last seven days: the ones you played filled in, each with that day's high score under it
  const days = new Set(playedDays()), h = hist(), letters = 'SMTWTFS';
  let dots = '';
  for (let k = 6; k >= 0; k--) {
    const dt = new Date(); dt.setDate(dt.getDate() - k);
    const key = localDay(k), e = h[key], on = days.has(key) || !!e;
    const say = niceDay(key, true) + (e ? `, high score ${e.b}` : on ? ', played' : ', not played');
    dots += `<button class="dy" data-day="${key}" aria-label="${say}"><span class="${on ? 'on' : ''}${k === 0 ? ' today' : ''}">${letters[dt.getDay()]}</span>`
      + `<small class="${e ? '' : 'none'}">${e ? e.b : ''}</small></button>`;
  }
  const s = streak();
  const left = s.n >= 2 ? `${s.n} days in a row` : s.n === 1 && s.today ? 'Day 1 done. See you tomorrow' : 'Play every day to build a streak';
  const cal = `<button class="wk-cal" id="btnCal">${CAL_ICON}Calendar</button>`;
  $('week').innerHTML = `<div class="days" aria-label="This week's high scores">${dots}</div><p class="wk-text"><b>${left}</b>${cal}</p>`;
  for (const btn of $('week').querySelectorAll('.dy')) btn.onclick = () => { Sound.tap(); openCal(btn.dataset.day); };
  $('btnCal').onclick = () => { Sound.tap(); openCal(localDay()); };
  $('offlineNote').hidden = navigator.onLine !== false;
  layoutHome();
  renderGroupLine();
}

// keep the live scene in the free space between the title and the buttons
function layoutHome() {
  if ($('home').hidden) return;
  const top = document.querySelector('.home-head').getBoundingClientRect().bottom;
  const bottom = document.querySelector('.home-bottom').getBoundingClientRect().top;
  const h = window.innerHeight || 1;
  if (bottom > top) game.idleCy = Math.min(0.56, Math.max(0.36, ((top + bottom) / 2 + h * 0.03) / h));
}

async function renderGroupLine() {
  const el = $('groupLine');
  if (!st.online || !st.group) { el.hidden = true; return; }
  try {
    const b = await Api.board('group', st.group.code, st.day);
    const me = Store.get('me', {});
    const mine = b.rows.find((r) => r.id === me.id);
    el.textContent = mine
      ? `${st.group.name}: you're ${ordinal(mine.rank)} of ${b.rows.length} today`
      : `${st.group.name}: ${b.rows.length ? b.rows[0].name + ' leads with ' + b.rows[0].score : 'nobody has played yet'}`;
    el.hidden = false;
  } catch (e) { el.hidden = true; }
}

function cut() { const c = $('stage'); c.classList.remove('cut'); void c.offsetWidth; c.classList.add('cut'); }

function goHome() {
  st.mode = 'idle';
  game.start(DEMO_SEED, { mode: 'idle' });
  cut();
  show('home');
  renderHome();
}

function startRun(mode) {
  Sound.resume();
  st.mode = mode;
  const seed = mode === 'daily' ? st.seed : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  game.start(seed, { mode, steady: st.settings.steady });
  cut();
  if (mode === 'daily') {
    const d = daily();
    st.target = d.best;
    d.tries++; Store.set('daily', d);
    $('hudSub').textContent = d.best ? `Best today ${d.best}` : `Course No. ${courseNo(st.day)}`;
  } else {
    st.target = Store.get('practiceBest', 0);
    $('hudSub').textContent = st.target ? `Practice best ${st.target}` : 'Practice';
  }
  $('score').textContent = '0';
  $('hudSub').classList.remove('best');
  $('hudChip').hidden = true;
  show(null);
  if (!st.hinted) {
    const keys = window.matchMedia && matchMedia('(pointer: fine)').matches;
    hint(keys ? 'Press and hold anywhere, or hold the space bar. Let go to hop.' : 'Press and hold anywhere. Let go to hop.');
  }
}

// ---------- the tutorial ----------
// Five hops, one of every distance. Nobody loses here, a miss just puts the doll back.
const LESSON_TEXT = [
  "Press and hold anywhere. A dot shows where you'll land. Let go when it sits on the next plate.",
  'This one is a bit farther. Hold a little longer.',
  'Far away now. Keep holding till the dot gets there.',
  'No dot this time. This plate is right next door, so a short hold will do.',
  "Last one, and it's the farthest you'll ever meet. Hold longer than all the others.",
];
function startLesson(then) {
  Sound.resume();
  st.mode = 'lesson';
  st.after = then || 'daily';
  game.start(1, { mode: 'lesson', steady: st.settings.steady });
  cut();
  $('hudSub').textContent = 'How to play';
  $('hudSub').classList.remove('best');
  $('app').classList.add('lesson');
  show(null);
  $('coach').hidden = false;
  $('btnSkip').hidden = false;
  coach({ kind: 'step', step: 0, total: LESSON_TEXT.length });
}
function coachSay(text, cls) { const t = $('coachText'); t.textContent = text; t.className = cls || ''; }
function coach(info) {
  if (st.mode !== 'lesson') return;
  if (info.kind === 'aim') { // the dot is short of the plate, on it, or past it
    if (info.state === 1) coachSay('Let go now!', 'go');
    else if (info.state === 2) coachSay('Too far!', 'far');
    else coachSay(st.coachText);
    return;
  }
  const n = info.total, step = Math.min(info.step, n);
  $('coachDots').innerHTML = Array.from({ length: n }, (_, i) => `<span class="${i < step ? 'on' : i === step ? 'now' : ''}"></span>`).join('');
  $('coachCount').textContent = step < n ? `Hop ${step + 1} of ${n}` : 'All done';
  if (info.kind === 'done') {
    st.tut = true; Store.set('tut', true);
    st.hinted = true; Store.set('hinted', true);
    st.coachText = "That was every distance, from next door to the farthest. You're ready.";
    $('btnSkip').hidden = true;
    $('btnReady').textContent = st.after === 'practice' ? 'Start practice' : "Play today's course";
    $('coachDone').hidden = false;
    Sound.best();
  } else if (info.kind === 'miss') {
    st.coachText = (info.short ? 'That fell short. Hold a little longer this time.' : 'That went too far. Let go a little sooner.') + (step >= 3 ? ' The dot is back to help.' : '');
  } else if (info.kind === 'stay') {
    st.coachText = 'That was too short to leave the plate. Hold longer.';
  } else {
    st.coachText = LESSON_TEXT[step];
    if (step === 0 && window.matchMedia && matchMedia('(pointer: fine)').matches) st.coachText = st.coachText.replace('anywhere.', 'anywhere, or hold the space bar.');
  }
  coachSay(st.coachText);
}
// leave the tutorial for the real game
async function afterLesson() {
  st.tut = true; Store.set('tut', true);
  st.hinted = true; Store.set('hinted', true);
  const mode = st.after === 'practice' ? 'practice' : 'daily';
  if (mode === 'daily' && st.online && !Store.get('me', null)) await ensureName();
  startRun(mode);
}

function hint(text) { const h = $('hint'); h.textContent = text || ''; h.hidden = !text; }

// ---------- game hooks ----------
const game = new Game($('stage'), {
  onFloor(c) {
    document.documentElement.style.setProperty('--floor', c);
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = c;
  },
  onPress() {
    hint('');
    if (!st.hinted) { st.hinted = true; Store.set('hinted', true); }
  },
  onScore(score, res) {
    const el = $('score');
    el.textContent = score;
    el.classList.add('pop');
    setTimeout(() => el.classList.remove('pop'), 130);
    if (st.target && score > st.target) { $('hudSub').textContent = 'New best!'; $('hudSub').classList.add('best'); st.target = 0; }
    // the streak chip: shows while you keep landing in the middle
    const chip = $('hudChip');
    if (res && res.streak >= 2) {
      chip.innerHTML = RANGOLI_ICON + `<span>Perfect x${res.streak}</span>`;
      chip.hidden = false;
      chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop');
    } else if (res && res.perfect === false) chip.hidden = true;
  },
  onQuality(q, lite) { $('app').classList.toggle('lite', !!lite); },
  onSpecial(on) { hint(on ? 'Stay here 2 seconds for a bonus' : ''); },
  onLesson(info) { coach(info); },
  onGameOver(info) { gameOver(info); },
}, { floor: $('floor') });

function countUp(el, to) {
  const t0 = performance.now(), dur = Math.min(900, 250 + to * 6);
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let lastInfo = null;
async function gameOver(info) {
  lastInfo = info;
  markPlayed();
  if (info.mode === 'daily' || info.mode === 'practice') recordDay(info);
  Ads.gameOver();
  $('overRank').textContent = '';
  $('btnContinue').hidden = info.continues >= CFG.maxContinues || info.score < 5 || !Ads.canContinue();
  offerReminder(info);
  let label = 'You fell at', improved = false;
  if (info.mode === 'daily') {
    const d = daily();
    if (info.score > d.best) {
      improved = d.best > 0;
      label = improved ? 'New best today' : 'Your first score today';
      d.best = info.score; d.perfects = info.perfects;
    }
    const a = allBest();
    if (info.score > a.score) {
      if (a.score > 0) { label = 'Your best ever'; improved = true; }
      Store.set('allBest', { score: info.score, day: localDay() });
    }
    Store.set('daily', d);
    $('overMeta').textContent = `${plural(info.perfects, 'perfect landing', 'perfect landings')}. Best today ${d.best}.`;
  } else {
    const pb = Store.get('practiceBest', 0);
    if (info.score > pb) { Store.set('practiceBest', info.score); improved = pb > 0; if (improved) label = 'New practice best'; }
    $('overMeta').textContent = `${plural(info.perfects, 'perfect landing', 'perfect landings')}. Practice best ${Math.max(pb, info.score)}.`;
  }
  if (info.score === 0) $('overMeta').textContent = "Didn't reach the next one. Try holding a little longer, or a little shorter.";
  const lab = $('overLabel');
  lab.textContent = label;
  lab.classList.toggle('best', improved);
  show('over');
  countUp($('overScore'), info.score);
  showMedal(info.score);
  if (improved) { game.celebrate(); Sound.best(); }
  prepareShare(info);

  if (info.mode === 'daily' && st.online && Store.get('me', null)) {
    try {
      const r = await Api.submit(st.day, info.steady, info.events);
      const g = r.groups && r.groups[0];
      if (g) $('overRank').textContent = `You're ${ordinal(g.rank)} of ${g.of} in ${g.name} today.`;
      else if (r.countryRank && r.country) $('overRank').textContent = `You're ${ordinal(r.countryRank)} in ${countryName(r.country)} today.`;
      else if (r.rank) $('overRank').textContent = `You're ${ordinal(r.rank)} of everyone today.`;
    } catch (e) {
      $('overRank').textContent = "Couldn't send the score right now. It's saved on this phone.";
    }
  }
}

// In the app, offer the 7pm reminder on the first couple of game overs. One tap, no nagging.
function offerReminder(info) {
  const shown = Store.get('remindOffers', 0);
  const offer = !!(NATIVE && NATIVE.setDailyReminder) && info.mode === 'daily' && !st.settings.remind && shown < 3;
  $('btnRemind').hidden = !offer;
  if (offer) Store.set('remindOffers', shown + 1);
}

// ---------- sharing ----------
async function prepareShare(info) {
  const text = shareText({ ...info, day: st.day }, scoreLink());
  st.share = { text, file: null };
  $('btnShare').href = waLink(text);
  const thumb = $('cardThumb');
  thumb.hidden = true;
  try {
    const canvas = await makeCard(game, { ...info, course: courseNo(st.day) });
    const url = canvas.toDataURL('image/jpeg', 0.86);
    thumb.src = url; thumb.hidden = false;
    $('cardBig').src = url;
    canvas.toBlob((blob) => {
      if (blob && st.share && st.share.text === text) st.share.file = new File([blob], `hold-and-hop-${info.score}.png`, { type: 'image/png' });
    }, 'image/png');
  } catch (e) {}
}

// With a real share sheet (phones, the app) the picture goes along.
// Everywhere else the link simply opens WhatsApp with the message.
function onShareClick(e) {
  const s = st.share, n = window.HHNative;
  if (!s) return;
  if (n && n.share) { e.preventDefault(); n.share(s.text, $('cardThumb').hidden ? '' : $('cardBig').src); return; }
  if (s.file && !inFrame() && navigator.canShare && navigator.canShare({ files: [s.file] })) {
    e.preventDefault();
    navigator.share({ files: [s.file], text: s.text }).catch(() => {});
  }
}

// ---------- name / groups ----------
function ask(title, text, value) {
  return new Promise((resolve) => {
    $('askTitle').textContent = title;
    $('askText').textContent = text;
    $('askInput').value = value || '';
    $('ask').hidden = false;
    setTimeout(() => $('askInput').focus(), 50);
    const done = (v) => { $('askInput').blur(); $('ask').hidden = true; $('askForm').onsubmit = null; $('askCancel').onclick = null; resolve(v); };
    $('askForm').onsubmit = (e) => { e.preventDefault(); const v = $('askInput').value.trim(); if (v) done(v); };
    $('askCancel').onclick = () => done(null);
  });
}

async function ensureName() {
  const me = Store.get('me', null);
  if (me && me.name) return me;
  const name = Store.get('name', '') || await ask('What should we call you?', 'Your family will see this name on the leaderboard.', '');
  if (!name) return null;
  Store.set('name', name);
  if (!st.online) return { name };
  try { return await Api.ensurePlayer(name); } catch (e) { return { name }; }
}

function setGroup(g) {
  st.group = g; Store.set('group', g);
  if (g && !st.groups.find((x) => x.code === g.code)) { st.groups.push(g); Store.set('groups', st.groups); }
}

// A group code comes from the web address (?g=CODE) or from the app, when an invite link opened it.
let pendingJoin = '', booted = false;
window.__hhJoin = (code) => { pendingJoin = String(code || ''); if (booted) joinFromLink(); };
async function joinFromLink() {
  const code = pendingJoin || new URLSearchParams(location.search).get('g');
  pendingJoin = '';
  if (!code) return;
  if (!st.online) { toast("Couldn't reach the game's server to join the group. Check the internet and open the link again.", 4200); return; }
  const me = await ensureName();
  if (!me || !me.id) return;
  try {
    const g = await Api.joinGroup(code);
    setGroup({ code: g.code, name: g.name });
    toast(`You're in ${g.name}. Play today's course to get on the board.`, 3600);
    history.replaceState(null, '', location.pathname);
    renderHome();
  } catch (e) { toast("That group link didn't work. Ask them to send it again."); }
}

async function newGroup() {
  if (!st.online) { toast('Groups need the server, and it is not live yet. Everything else works.', 3600); return; }
  const me = await ensureName();
  if (!me || !me.id) return;
  const name = await ask('Name your group', 'Something like "Velu family" or "Office lunch gang".', (me.name.split(' ')[0] || 'Our') + ' family');
  if (!name) return;
  try {
    const g = await Api.createGroup(name);
    setGroup({ code: g.code, name: g.name });
    openBoard('group');
    toast('Group made. Now tap Invite to send the link.');
  } catch (e) { toast("Couldn't make the group. Try again in a bit."); }
}

// ---------- calendar of your own scores ----------
const CAL_ICON = '<svg class="i" viewBox="0 0 24 24"><rect x="3.500" y="5" width="17" height="15.500" rx="3"/><path d="M3.500 10h17M8 3v4M16 3v4"/></svg>';
function monthKey(dt) { return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0'); }
function openCal(day) {
  st.calPick = day;
  st.calMonth = day.slice(0, 7);
  show('cal');
  renderCal();
}
function shiftMonth(by) {
  const p = st.calMonth.split('-');
  st.calMonth = monthKey(new Date(+p[0], +p[1] - 1 + by, 1));
  renderCal();
}
function renderCal() {
  const p = st.calMonth.split('-'), y = +p[0], m = +p[1];
  const first = new Date(y, m - 1, 1), len = new Date(y, m, 0).getDate();
  const today = localDay(), h = hist(), played = new Set(playedDays());
  const monthName = first.toLocaleDateString('en-IN', { month: 'long' });
  $('calMonth').textContent = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  // can't go past this month, or back before the first day you played
  const known = Object.keys(h).concat(playedDays(), [today]).sort();
  $('calNext').disabled = st.calMonth >= today.slice(0, 7);
  $('calPrev').disabled = st.calMonth <= known[0].slice(0, 7);

  let cells = '', count = 0, top = null;
  for (let i = 0; i < first.getDay(); i++) cells += '<span class="c blank"></span>';
  for (let d = 1; d <= len; d++) {
    const key = st.calMonth + '-' + String(d).padStart(2, '0'), e = h[key];
    if (key > today) { cells += `<span class="c later"><span class="n">${d}</span></span>`; continue; }
    const was = !!e || played.has(key);
    if (was) count++;
    if (e && (!top || e.b > top.b)) top = { b: e.b, key };
    const cls = 'c' + (e ? ' on' : was ? ' on played' : '') + (key === today ? ' today' : '') + (key === st.calPick ? ' pick' : '');
    const say = niceDay(key, true) + (e ? `, high score ${e.b}` : was ? ', played' : '');
    cells += `<button class="${cls}" data-day="${key}" aria-label="${say}" aria-pressed="${key === st.calPick}"><span class="n">${d}</span><span class="s">${e ? e.b : was ? 'played' : ''}</span></button>`;
  }
  $('calGrid').innerHTML = cells;
  for (const btn of $('calGrid').querySelectorAll('button')) btn.onclick = () => { Sound.tap(); st.calPick = btn.dataset.day; renderCal(); };
  $('calSum').textContent = count
    ? `You played on ${plural(count, 'day', 'days')} in ${monthName}.` + (top ? ` Your best was ${top.b} on ${niceDay(top.key)}.` : '')
    : `No games in ${monthName}.`;

  // the picked day, in a bit more detail
  const k = st.calPick, e = h[k], el = $('calDay');
  const title = `<h4>${niceDay(k, true)}${k === today ? ', today' : ''}</h4>`;
  if (e) {
    const md = medalFor(e.b);
    const line = (label, v) => `<li><span>${label}</span><b>${v}</b></li>`;
    el.innerHTML = title
      + `<div class="big">${coin(md, 44)}<b>${e.b}</b><span>High score<small>${md ? md.name + ' medal' : 'No medal'}</small></span></div>`
      + '<ul>'
      + line('Daily course', e.dc ? e.c : 'not played')
      + line('Practice', e.pc ? e.p : 'not played')
      + line('Games played', e.t)
      + line('Perfect landings in the best game', e.f)
      + '</ul>';
  } else if (played.has(k)) {
    el.innerHTML = title + "<p>You played this day, but scores for each day are only kept from this update on.</p>";
  } else {
    el.innerHTML = title + `<p>${k === today ? "No games yet today. Today's course is waiting for you." : "You didn't play this day."}</p>`;
  }
}

// ---------- leaderboard ----------
const SAMPLE_GROUP = [['Amma', 212], ['Karthik', 187], ['Priya', 96], ['Appa', 54]];
const SAMPLE_ALL = [['Meena', 1240], ['Rafiq', 1198], ['Joseph', 1105], ['Sunita', 980], ['Balu', 962], ['Harpreet', 915], ['Lakshmi', 870]];
// for All time, each sample name also gets the day of the best score (days ago)
// Everyone: family abroad shows up here too
const SAMPLE_WORLD = [['Meena', 1240], ['Wei Ling', 1215], ['Rafiq', 1198], ['Joseph', 1105], ['Arjun (Dubai)', 1010], ['Sunita', 980], ['Harpreet', 915]];
const SAMPLE_WORLD_ALL = [['Rafiq', 2310], ['Wei Ling', 2240], ['Meena', 2196], ['Joseph', 1870], ['Harpreet', 1655], ['Arjun (Dubai)', 1580], ['Sunita', 1502]].map((r, i) => [r[0], r[1], [9, 3, 4, 12, 2, 6, 7][i]]);
const SAMPLE_GROUP_ALL = [['Amma', 486, 3], ['Karthik', 351, 1], ['Priya', 240, 6], ['Appa', 118, 2]];
const SAMPLE_ALL_ALL = [['Rafiq', 2310, 9], ['Meena', 2196, 4], ['Joseph', 1870, 12], ['Harpreet', 1655, 2], ['Sunita', 1502, 7], ['Balu', 1390, 15], ['Lakshmi', 1288, 5]];

function openBoard(scope) {
  st.scope = scope || st.scope;
  show('board');
  for (const b of document.querySelectorAll('.seg button')) { b.classList.toggle('on', b.dataset.scope === st.scope); b.setAttribute('aria-selected', b.dataset.scope === st.scope); }
  for (const b of document.querySelectorAll('.tabs button')) { b.classList.toggle('on', b.dataset.period === st.period); b.setAttribute('aria-selected', b.dataset.period === st.period); }
  $('segCountry').textContent = countryTab(st.country);
  loadBoard();
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function row(r, me) {
  const when = st.period === 'all' && r.day ? `<small>Best on ${niceDay(r.day)}</small>` : '';
  return `<li class="${me ? 'me ' : ''}${r.rank <= 3 ? 'r' + r.rank : ''}"><span class="rk">${r.rank}</span>${avatar(r.name)}<span class="nm">${escapeHtml(r.name)}${me && r.name !== 'You' ? ' (you)' : ''}${when}</span><span class="pt">${r.score}</span></li>`;
}

async function loadBoard() {
  const list = $('boardList'), note = $('boardNote'), pick = $('groupPick'), inv = $('btnInvite');
  list.innerHTML = ''; note.textContent = ''; $('sampleNote').hidden = true;
  const isGroup = st.scope === 'group', allTime = st.period === 'all';
  $('groupActions').hidden = !isGroup;
  pick.hidden = !(isGroup && st.groups.length > 1);
  if (!pick.hidden) {
    pick.innerHTML = st.groups.map((g) => `<option value="${escapeHtml(g.code)}">${escapeHtml(g.name)}</option>`).join('');
    pick.value = st.group ? st.group.code : st.groups[0].code;
  }
  inv.textContent = st.group ? `Invite to ${st.group.name}` : 'Make a group and invite family';
  if (st.group) inv.href = waLink(`Join our "${st.group.name}" group on Hold & Hop. Same course for everyone every day, let's see who's best.\n${shareBase()}/?g=${st.group.code}`);
  $('btnNewGroup').hidden = !st.group;

  if (!st.online) {
    const d = daily(), a = allBest(), name = Store.get('name', '') || 'You';
    let rows = allTime ? (a.score ? [[name, a.score, true, a.day]] : []) : (d.tries ? [[name, d.best, true]] : []);
    if (inFrame()) { // preview only: show what a full board looks like
      const sample = isGroup ? (allTime ? SAMPLE_GROUP_ALL : SAMPLE_GROUP) : st.scope === 'global' ? (allTime ? SAMPLE_WORLD_ALL : SAMPLE_WORLD) : (allTime ? SAMPLE_ALL_ALL : SAMPLE_ALL);
      rows = rows.concat(sample.map((r) => [r[0], r[1], false, r[2] != null ? localDay(r[2]) : '']));
      $('sampleNote').hidden = false;
    } else {
      const own = allTime ? 'Only your own best ever shows for now.' : 'Only your own score shows for now.';
      note.textContent = navigator.onLine === false
        ? 'The leaderboard needs the internet. ' + own
        : "The family leaderboard isn't switched on yet. " + own;
    }
    rows.sort((p, q) => q[1] - p[1]);
    list.innerHTML = rows.map((r, i) => row({ rank: i + 1, name: r[0], score: r[1], day: r[3] }, r[2])).join('');
    return;
  }
  if (isGroup && !st.group) {
    note.textContent = 'No group yet. Make one, send the link on WhatsApp, and everyone who joins shows up here.';
    return;
  }
  note.textContent = 'Loading...';
  try {
    const want = st.period + st.scope;
    const b = await Api.board(st.scope, isGroup ? st.group.code : '', st.day, st.period, st.scope === 'country' ? st.country : '');
    if (want !== st.period + st.scope) return; // they switched tabs while this was loading
    const me = Store.get('me', {});
    list.innerHTML = b.rows.map((r) => row(r, r.id === me.id)).join('');
    if (b.me && !b.rows.find((r) => r.id === me.id)) list.innerHTML += row(b.me, true);
    if (allTime) note.textContent = b.rows.length ? "Each person's best score ever on the daily course. Practice games don't count." : 'No scores yet. Play the daily course to get on the board.';
    else note.textContent = b.rows.length ? `Course No. ${courseNo(st.day)}. Scores start fresh when the next course opens at ${courseTime()}.` : 'Nobody has played today yet. Be the first!';
  } catch (e) { note.textContent = "Couldn't load the leaderboard. Try again in a bit."; }
}

// ---------- settings ----------
function lookSwatch(name) {
  const L = LOOKS[name], o = L.outline ? ` stroke="${L.outline}" stroke-width="2" stroke-linejoin="round"` : '';
  const sh = L.soft ? '<ellipse cx="50" cy="35" rx="20" ry="7" fill="rgba(30,15,50,.22)"/>' : '<path d="M40 40 62 28 74 34 52 46z" fill="rgba(27,23,20,.4)"/>';
  return `<svg viewBox="0 0 80 52" aria-hidden="true"><rect width="80" height="52" fill="${L.floors[0]}"/>${sh}`
    + `<path d="M40 14 58 23 40 32 22 23z" fill="#fbf0d9"${o}/><path d="M22 23 40 32v9L22 32z" fill="#e3dbcd"${o}/><path d="M58 23 40 32v9l18-9z" fill="#c4baaa"${o}/>`
    + `<circle cx="40" cy="23" r="4" fill="#e2483a"/><ellipse cx="40" cy="11" rx="5" ry="6" fill="#f04a3a"${o}/></svg>`;
}

function renderLooks() {
  $('looks').innerHTML = Object.keys(LOOKS).map((k) =>
    `<button type="button" data-look="${k}" class="${st.settings.look === k ? 'on' : ''}" aria-pressed="${st.settings.look === k}">${lookSwatch(k)}${LOOKS[k].label}</button>`).join('');
  for (const b of $('looks').children) b.onclick = () => { st.settings.look = b.dataset.look; saveSettings(); applySettings(); renderLooks(); renderDolls(); };
}

function renderDolls() {
  const box = $('dolls');
  box.textContent = '';
  for (const id of DOLL_IDS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = st.settings.doll === id ? 'on' : '';
    b.setAttribute('aria-pressed', String(st.settings.doll === id));
    const pic = document.createElement('span');
    pic.className = 'pic';
    pic.appendChild(dollPic(id, 78));
    b.appendChild(pic);
    b.appendChild(document.createTextNode(DOLLS[id].label));
    b.onclick = () => { st.settings.doll = id; saveSettings(); applySettings(); renderDolls(); };
    box.appendChild(b);
  }
}

function openSettings() {
  show('settings');
  const s = st.settings;
  $('setSteady').checked = s.steady; $('setBig').checked = s.big; $('setSound').checked = s.sound;
  $('setVib').checked = s.vib; $('setRemind').checked = s.remind;
  const me = Store.get('me', null);
  $('nameShow').textContent = (me && me.name) || Store.get('name', '') || 'Not set yet';
  renderDolls();
  renderLooks();
  if (NATIVE && NATIVE.appVersion) $('foot').textContent = 'Hold & Hop, version ' + NATIVE.appVersion();
}

async function setRemind(on) {
  st.settings.remind = on; saveSettings();
  const n = window.HHNative;
  if (n && n.setDailyReminder) {
    try {
      await n.setDailyReminder(on);
      if (on && n.getPushToken && st.online) { const t = await n.getPushToken(); if (t) await Api.setPush(t); }
    } catch (e) {}
    return;
  }
  if (on) toast(`Reminders work in the Android and iPhone app. Here in the browser, just come back at ${courseTime()}.`, 3800);
}
// the app calls this once the reminder is really set (after the phone's permission question, if any)
window.__hhRemindSet = (on) => { if (on) toast(`Done. You'll get one message at ${courseTime()}, nothing more.`, 3200); };
// the app calls this when the player says no to the phone's notification question
window.__hhRemindDenied = () => {
  st.settings.remind = false; saveSettings();
  $('setRemind').checked = false;
  toast('Notifications are off for Hold & Hop. Turn them on in your phone settings first.', 4200);
};

// The phone's back button. Answers true when the game used it, false to let the app close.
let backAt = 0;
window.__hhBack = () => {
  if (!$('cardView').hidden) { $('cardView').hidden = true; return true; }
  if (!$('ad').hidden) return true;
  if (!$('ask').hidden) { $('askCancel').click(); return true; }
  if (!$('home').hidden) return false;
  if (!$('hud').hidden && Date.now() - backAt > 2500) { // mid-run: ask twice, a stray swipe shouldn't end it
    backAt = Date.now();
    toast('Press back again to leave this run');
    return true;
  }
  goHome();
  return true;
};

// The game's frame must never scroll. The floor behind it is bigger than the screen, so when
// the keyboard opened, the phone used to scroll the frame to show the text box and leave every
// screen pushed up after it closed. CSS clip stops that on newer phones; this puts it back on older ones.
function pinFrame() {
  for (const el of [document.documentElement, document.body, $('app')]) {
    el.addEventListener('scroll', () => { if (el.scrollTop || el.scrollLeft) { el.scrollTop = 0; el.scrollLeft = 0; } });
  }
  window.addEventListener('scroll', () => { if (window.scrollY || window.scrollX) window.scrollTo(0, 0); });
}

// ---------- wiring ----------
function bind() {
  // the first time, the tutorial comes before the real thing
  $('btnDaily').onclick = async () => {
    Sound.tap();
    if (!st.tut) return startLesson('daily');
    if (st.online && !Store.get('me', null)) await ensureName();
    startRun('daily');
  };
  $('btnPractice').onclick = () => { Sound.tap(); if (!st.tut) return startLesson('practice'); startRun('practice'); };
  $('btnSkip').onclick = () => { Sound.tap(); afterLesson(); };
  $('btnReady').onclick = () => { Sound.tap(); afterLesson(); };
  $('btnTutorial').onclick = () => { Sound.tap(); startLesson('daily'); };
  $('btnBoard').onclick = () => { Sound.tap(); openBoard(st.group || !st.online ? 'group' : 'country'); };
  $('btnSettings').onclick = () => { Sound.tap(); openSettings(); };
  $('btnQuit').onclick = () => goHome();
  for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => goHome();
  for (const b of document.querySelectorAll('.seg button')) b.onclick = () => openBoard(b.dataset.scope);
  for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => { st.period = b.dataset.period; openBoard(); };
  $('calPrev').onclick = () => shiftMonth(-1);
  $('calNext').onclick = () => shiftMonth(1);
  $('groupPick').onchange = (e) => { const g = st.groups.find((x) => x.code === e.target.value); if (g) { setGroup(g); loadBoard(); } };
  $('btnInvite').onclick = (e) => { if (!st.group) { e.preventDefault(); newGroup(); } };
  $('btnNewGroup').onclick = () => newGroup();

  $('btnContinue').onclick = async () => {
    const ok = await Ads.rewarded();
    if (ok && game.continueAfterAd()) show(null);
  };
  $('btnShare').onclick = onShareClick;
  $('cardThumb').onclick = () => { $('cardView').hidden = false; };
  $('cardView').onclick = () => { $('cardView').hidden = true; };
  $('btnAgain').onclick = async () => { await Ads.maybeInterstitial(); startRun(st.mode === 'daily' ? 'daily' : 'practice'); };
  $('btnHome').onclick = async () => { await Ads.maybeInterstitial(); goHome(); };
  $('btnRemind').onclick = async () => {
    $('btnRemind').hidden = true;
    Store.set('remindOffers', 9);
    await setRemind(true);
  };

  $('btnRename').onclick = async () => {
    const cur = (Store.get('me', null) || {}).name || Store.get('name', '');
    const name = await ask('Change your name', 'This is what your family sees.', cur);
    if (!name) return;
    Store.set('name', name);
    if (st.online) { try { await Api.ensurePlayer(name); } catch (e) { toast("Couldn't save the name online."); } }
    $('nameShow').textContent = name;
  };
  $('setSteady').onchange = (e) => { st.settings.steady = e.target.checked; saveSettings(); };
  $('setBig').onchange = (e) => { st.settings.big = e.target.checked; saveSettings(); applySettings(); };
  $('setSound').onchange = (e) => { st.settings.sound = e.target.checked; saveSettings(); applySettings(); };
  $('setVib').onchange = (e) => { st.settings.vib = e.target.checked; saveSettings(); applySettings(); };
  $('setRemind').onchange = (e) => setRemind(e.target.checked);
  window.addEventListener('resize', layoutHome);
  window.addEventListener('online', renderHome);
  window.addEventListener('offline', renderHome);
}

// a little paper grain over everything, as one small repeating picture
function makeGrain() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), img = g.createImageData(128, 128), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.random() < 0.5 ? 0 : 255;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = Math.random() * 18;
  }
  g.putImageData(img, 0, 0);
  $('grain').style.backgroundImage = `url(${c.toDataURL('image/png')})`;
}

async function boot() {
  applySettings();
  pinFrame();
  showCourseTime();
  bind();
  st.seed = hashSeed('hold-and-hop:' + st.day);
  goHome();
  pageDolls();
  makeGrain();
  // pictures drawn before the fonts arrive would carry the wrong lettering, so redraw them once
  try {
    Promise.all([document.fonts.load('800 20px "Baloo 2"'), document.fonts.load('20px "Rozha One"')]).then(() => game.flush(), () => {});
  } catch (e) {}
  // inside a preview frame there is no server to ask, so don't try
  const t = (inFrame() || location.protocol === 'file:') && !Api.base ? null : await Api.today();
  if (t) {
    st.online = true;
    if (t.country) { st.country = t.country; Store.set('country', t.country); }
    st.day = t.day;
    st.seed = t.seed >>> 0;
    renderHome();
  }
  booted = true;
  joinFromLink();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !inFrame()) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

window.__hh = { game, st, makeCard };
boot();
