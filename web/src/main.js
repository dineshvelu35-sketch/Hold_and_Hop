// Hold & Hop - screens and app flow.
import { hashSeed, dayKey, nextCourseAt, CFG } from '../../shared/sim.js';
import { Game, LOOKS, DEMO_SEED } from './game.js';
import { Sound } from './audio.js';
import { Api, Store } from './api.js';
import { Ads } from './ads.js';
import { makeCard, shareText } from './share.js';

const $ = (id) => document.getElementById(id);
const LAUNCH_DAY = '2026-12-24';

const st = {
  settings: Object.assign({ sound: true, vib: true, steady: false, big: false, remind: false, look: 'colour' }, Store.get('settings', {})),
  day: dayKey(Date.now()),
  seed: 0,
  online: false,
  groups: Store.get('groups', []),
  group: Store.get('group', null),
  mode: 'idle',
  scope: 'group',
  hinted: Store.get('hinted', false),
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
  $('app').dataset.look = s.look;
  if (game.lookName !== s.look) game.setLook(s.look);
}

// ---------- today's numbers ----------
function daily() {
  let d = Store.get('daily', null);
  if (!d || d.day !== st.day) d = { day: st.day, best: 0, tries: 0, perfects: 0 };
  return d;
}
function courseNo(day) { return Math.max(1, Math.round((Date.parse(day) - Date.parse(LAUNCH_DAY)) / 86400e3) + 1); }
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
function prevDay(day) { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); }
function streak() {
  const s = Store.get('streak', null);
  if (!s) return { n: 0, today: false };
  if (s.last === st.day) return { n: s.n, today: true };
  if (s.last === prevDay(st.day)) return { n: s.n, today: false };
  return { n: 0, today: false };
}
function bumpStreak() {
  const s = Store.get('streak', null);
  if (s && s.last === st.day) return;
  Store.set('streak', { last: st.day, n: s && s.last === prevDay(st.day) ? s.n + 1 : 1 });
}

// ---------- screens ----------
function show(id) {
  for (const s of ['home', 'over', 'board', 'settings']) $(s).hidden = s !== id;
  const playing = id === null;
  $('hud').hidden = !playing;
  $('btnQuit').hidden = !playing;
  if (!playing) $('hint').hidden = true;
  game.keysOn = playing;
  game.paused = id === 'board' || id === 'settings';
}

function renderHome() {
  const hrs = Math.max(1, Math.round((nextCourseAt(Date.now()) - Date.now()) / 3600e3));
  $('courseLine').textContent = `Course No. ${courseNo(st.day)} closes in ${plural(hrs, 'hour', 'hours')}.`;
  const d = daily();
  $('bestLine').textContent = d.tries
    ? `Your best today is ${d.best}, after ${plural(d.tries, 'try', 'tries')}.`
    : "You haven't played it yet.";
  const s = streak(), sl = $('streakLine');
  sl.hidden = s.n < 2;
  sl.textContent = s.today ? `${s.n} days in a row. See you tomorrow at 7pm.` : `${s.n} days in a row so far. Play today to keep it going.`;
  $('offlineNote').hidden = navigator.onLine !== false;
  layoutHome();
  renderGroupLine();
}

// keep the live scene in the free space between the title and the buttons
function layoutHome() {
  if ($('home').hidden) return;
  const top = document.querySelector('.home-top').getBoundingClientRect().bottom;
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
  show(null);
  if (!st.hinted) {
    const keys = window.matchMedia && matchMedia('(pointer: fine)').matches;
    hint(keys ? 'Press and hold anywhere, or hold the space bar. Let go to hop.' : 'Press and hold anywhere. Let go to hop.');
  }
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
  onScore(score) {
    const el = $('score');
    el.textContent = score;
    el.classList.add('pop');
    setTimeout(() => el.classList.remove('pop'), 130);
    if (st.target && score > st.target) { $('hudSub').textContent = 'New best!'; st.target = 0; }
  },
  onSpecial(on) { hint(on ? 'Stay here 2 seconds for a bonus' : ''); },
  onGameOver(info) { gameOver(info); },
});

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
    Store.set('daily', d);
    bumpStreak();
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
  if (improved) { game.celebrate(); Sound.best(); }
  prepareShare(info);

  if (info.mode === 'daily' && st.online && Store.get('me', null)) {
    try {
      const r = await Api.submit(st.day, info.steady, info.events);
      const g = r.groups && r.groups[0];
      if (g) $('overRank').textContent = `You're ${ordinal(g.rank)} of ${g.of} in ${g.name} today.`;
      else if (r.rank) $('overRank').textContent = `You're ${ordinal(r.rank)} in India today.`;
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
    const done = (v) => { $('ask').hidden = true; $('askForm').onsubmit = null; $('askCancel').onclick = null; resolve(v); };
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

async function joinFromLink() {
  const code = new URLSearchParams(location.search).get('g');
  if (!code || !st.online) return;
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

// ---------- leaderboard ----------
const SAMPLE_GROUP = [['Amma', 212], ['Karthik', 187], ['Priya', 96], ['Appa', 54]];
const SAMPLE_ALL = [['Meena', 1240], ['Rafiq', 1198], ['Joseph', 1105], ['Sunita', 980], ['Balu', 962], ['Harpreet', 915], ['Lakshmi', 870]];

function openBoard(scope) {
  st.scope = scope || st.scope;
  show('board');
  for (const b of document.querySelectorAll('.seg button')) b.classList.toggle('on', b.dataset.scope === st.scope);
  loadBoard();
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function row(r, me) {
  return `<li class="${me ? 'me ' : ''}${r.rank <= 3 ? 'r' + r.rank : ''}"><span class="rk">${r.rank}</span><span class="nm">${escapeHtml(r.name)}${me && r.name !== 'You' ? ' (you)' : ''}</span><span class="pt">${r.score}</span></li>`;
}

async function loadBoard() {
  const list = $('boardList'), note = $('boardNote'), pick = $('groupPick'), inv = $('btnInvite');
  list.innerHTML = ''; note.textContent = ''; $('sampleNote').hidden = true;
  const isGroup = st.scope === 'group';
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
    const d = daily(), name = Store.get('name', '') || 'You';
    let rows = d.tries ? [[name, d.best, true]] : [];
    if (inFrame()) { // preview only: show what a full board looks like
      rows = rows.concat((isGroup ? SAMPLE_GROUP : SAMPLE_ALL).map((r) => [r[0], r[1], false]));
      $('sampleNote').hidden = false;
    } else {
      note.textContent = navigator.onLine === false
        ? 'The leaderboard needs the internet. Only your own score shows for now.'
        : "The family leaderboard isn't switched on yet. Only your own score shows for now.";
    }
    rows.sort((p, q) => q[1] - p[1]);
    list.innerHTML = rows.map((r, i) => row({ rank: i + 1, name: r[0], score: r[1] }, r[2])).join('');
    return;
  }
  if (isGroup && !st.group) {
    note.textContent = 'No group yet. Make one, send the link on WhatsApp, and everyone who joins shows up here.';
    return;
  }
  note.textContent = 'Loading...';
  try {
    const b = await Api.board(st.scope, isGroup ? st.group.code : '', st.day);
    const me = Store.get('me', {});
    list.innerHTML = b.rows.map((r) => row(r, r.id === me.id)).join('');
    if (b.me && !b.rows.find((r) => r.id === me.id)) list.innerHTML += row(b.me, true);
    note.textContent = b.rows.length ? `Course No. ${courseNo(st.day)}. Scores start fresh when the next course opens at 7pm.` : 'Nobody has played today yet. Be the first!';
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
  for (const b of $('looks').children) b.onclick = () => { st.settings.look = b.dataset.look; saveSettings(); applySettings(); renderLooks(); };
}

function openSettings() {
  show('settings');
  const s = st.settings;
  $('setSteady').checked = s.steady; $('setBig').checked = s.big; $('setSound').checked = s.sound;
  $('setVib').checked = s.vib; $('setRemind').checked = s.remind;
  const me = Store.get('me', null);
  $('nameShow').textContent = (me && me.name) || Store.get('name', '') || 'Not set yet';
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
  if (on) toast('Reminders work in the Android and iPhone app. Here in the browser, just come back at 7pm.', 3800);
}
// the app calls this once the reminder is really set (after the phone's permission question, if any)
window.__hhRemindSet = (on) => { if (on) toast("Done. You'll get one message at 7pm, nothing more.", 3200); };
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

// ---------- wiring ----------
function bind() {
  $('btnDaily').onclick = async () => {
    Sound.tap();
    if (st.online && !Store.get('me', null)) await ensureName();
    startRun('daily');
  };
  $('btnPractice').onclick = () => { Sound.tap(); startRun('practice'); };
  $('btnBoard').onclick = () => { Sound.tap(); openBoard(st.group || !st.online ? 'group' : 'global'); };
  $('btnSettings').onclick = () => { Sound.tap(); openSettings(); };
  $('btnQuit').onclick = () => goHome();
  for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => goHome();
  for (const b of document.querySelectorAll('.seg button')) b.onclick = () => openBoard(b.dataset.scope);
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

async function boot() {
  applySettings();
  bind();
  st.seed = hashSeed('hold-and-hop:' + st.day);
  goHome();
  try { document.fonts.load('800 20px "Baloo 2"'); document.fonts.load('20px "Rozha One"'); } catch (e) {}
  // inside a preview frame there is no server to ask, so don't try
  const t = (inFrame() || location.protocol === 'file:') && !Api.base ? null : await Api.today();
  if (t) {
    st.online = true;
    st.day = t.day;
    st.seed = t.seed >>> 0;
    renderHome();
  }
  joinFromLink();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !inFrame()) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

window.__hh = { game, st, makeCard };
boot();
