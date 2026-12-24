// Hold & Hop - screens and app flow.
import { hashSeed, dayKey, nextCourseAt, CFG } from '../../shared/sim.js';
import { Game } from './game.js';
import { Sound } from './audio.js';
import { Api, Store } from './api.js';
import { Ads } from './ads.js';
import { shareRun, makeCard } from './share.js';

const $ = (id) => document.getElementById(id);
const LAUNCH_DAY = '2026-12-24';

const st = {
  settings: Object.assign({ sound: true, vib: true, steady: false, big: false, remind: false }, Store.get('settings', {})),
  day: dayKey(Date.now()),
  seed: 0,
  online: false,
  groups: Store.get('groups', []),
  group: Store.get('group', null),
  mode: 'idle',
  scope: 'group',
  hintShown: false,
};

function inFrame() { try { return window.self !== window.top; } catch (e) { return true; } }
function shareBase() {
  if (window.HH_SHARE_BASE) return window.HH_SHARE_BASE;
  if (location.protocol.startsWith('http') && !inFrame()) return location.origin;
  return 'https://holdnhop.app';
}

function toast(msg, ms) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('on'), ms || 2600);
}

function saveSettings() { Store.set('settings', st.settings); }
function applySettings() {
  document.documentElement.classList.toggle('big', !!st.settings.big);
  Sound.on = !!st.settings.sound;
  game.vibrate = !!st.settings.vib;
}

function daily() {
  let d = Store.get('daily', null);
  if (!d || d.day !== st.day) d = { day: st.day, best: 0, tries: 0, perfects: 0 };
  return d;
}

function courseNo(day) {
  return Math.max(1, Math.round((Date.parse(day) - Date.parse(LAUNCH_DAY)) / 86400e3) + 1);
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// ---------- screens ----------
function show(id) {
  for (const s of ['home', 'over', 'board', 'settings']) $(s).hidden = s !== id;
  const playing = id === null;
  $('hud').hidden = !playing;
  $('btnQuit').hidden = !playing;
  game.keysOn = playing;
}

function renderHome() {
  const now = new Date();
  $('dateline').textContent = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
  const hrs = Math.max(1, Math.round((nextCourseAt(Date.now()) - Date.now()) / 3600e3));
  $('courseLine').textContent = `Course No. ${courseNo(st.day)}. A new one opens in ${hrs} ${hrs === 1 ? 'hour' : 'hours'}.`;
  const d = daily();
  $('bestLine').textContent = d.tries
    ? `Your best today is ${d.best}, after ${d.tries} ${d.tries === 1 ? 'try' : 'tries'}.`
    : "You haven't played today's course yet.";
  $('offlineNote').hidden = st.online;
  renderGroupLine();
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

function goHome() {
  st.mode = 'idle';
  game.start(st.seed, { mode: 'idle' });
  show('home');
  renderHome();
}

function startRun(mode) {
  Sound.resume();
  st.mode = mode;
  const seed = mode === 'daily' ? st.seed : (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  game.start(seed, { mode, steady: st.settings.steady });
  if (mode === 'daily') {
    const d = daily(); d.tries++; Store.set('daily', d);
  }
  $('score').textContent = '0';
  $('hudSub').textContent = mode === 'daily' ? `Course No. ${courseNo(st.day)}` : 'Practice';
  show(null);
  if (!st.hintShown) { $('hint').hidden = false; }
}

// ---------- game hooks ----------
const game = new Game($('stage'), {
  onFirstPress() {
    if (!$('hint').hidden) { $('hint').hidden = true; st.hintShown = true; }
  },
  onScore(score) {
    const el = $('score');
    el.textContent = score;
    el.classList.add('pop');
    setTimeout(() => el.classList.remove('pop'), 130);
  },
  onGameOver(info) { gameOver(info); },
});

let lastInfo = null;
async function gameOver(info) {
  lastInfo = info;
  Ads.gameOver();
  $('btnQuit').hidden = true;
  $('overScore').textContent = info.score;
  $('overRank').textContent = '';
  $('btnContinue').hidden = info.continues >= CFG.maxContinues || info.score < 5;
  let label = 'You fell at';
  if (info.mode === 'daily') {
    const d = daily();
    if (info.score > d.best) { d.best = info.score; d.perfects = info.perfects; label = d.tries > 1 ? 'New best today' : 'Your first try'; }
    Store.set('daily', d);
    $('overMeta').textContent = `${info.perfects} perfect ${info.perfects === 1 ? 'landing' : 'landings'}. Best today ${d.best}.`;
  } else {
    const pb = Store.get('practiceBest', 0);
    if (info.score > pb) { Store.set('practiceBest', info.score); label = 'Practice best'; }
    $('overMeta').textContent = `${info.perfects} perfect ${info.perfects === 1 ? 'landing' : 'landings'}. Practice best ${Math.max(pb, info.score)}.`;
  }
  $('overLabel').textContent = label;
  show('over');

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
  const local = Store.get('name', '');
  const name = local || await ask('What should we call you?', 'Your family will see this name on the leaderboard.', '');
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
    toast(`You're in ${g.name}. Play today's course to get on the board.`, 3500);
    history.replaceState(null, '', location.pathname);
    renderHome();
  } catch (e) { toast("That group link didn't work. Ask them to send it again."); }
}

async function newGroup() {
  if (!st.online) { toast('Groups need the internet. Try again when you are online.'); return; }
  const me = await ensureName();
  if (!me || !me.id) return;
  const def = (me.name.split(' ')[0] || 'Our') + ' family';
  const name = await ask('Name your group', 'Something like "Velu family" or "Office lunch gang".', def);
  if (!name) return;
  try {
    const g = await Api.createGroup(name);
    setGroup({ code: g.code, name: g.name });
    openBoard('group');
    invite();
  } catch (e) { toast("Couldn't make the group. Try again in a bit."); }
}

function invite() {
  if (!st.group) { newGroup(); return; }
  const link = `${shareBase()}/?g=${st.group.code}`;
  const text = `Join our "${st.group.name}" group on Hold & Hop. Same course for everyone every day, let's see who's best.\n${link}`;
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
}

// ---------- leaderboard ----------
function openBoard(scope) {
  st.scope = scope || st.scope;
  show('board');
  for (const b of document.querySelectorAll('.tabs button')) b.classList.toggle('on', b.dataset.scope === st.scope);
  loadBoard();
}

async function loadBoard() {
  const list = $('boardList'), note = $('boardNote'), pick = $('groupPick');
  list.innerHTML = '';
  note.textContent = '';
  const isGroup = st.scope === 'group';
  $('groupActions').hidden = !isGroup;
  pick.hidden = !(isGroup && st.groups.length > 1);
  if (!pick.hidden) {
    pick.innerHTML = st.groups.map((g) => `<option value="${g.code}">${escapeHtml(g.name)}</option>`).join('');
    pick.value = st.group ? st.group.code : st.groups[0].code;
  }
  $('btnInvite').textContent = st.group ? `Invite to ${st.group.name}` : 'Make a group and invite family';
  $('btnNewGroup').hidden = !st.group;

  if (!st.online) {
    const d = daily();
    const name = Store.get('name', 'You');
    if (d.tries) list.innerHTML = row({ rank: 1, name, score: d.best }, true);
    note.textContent = "You're offline, so only your own score shows. The leaderboard comes back when you're online.";
    return;
  }
  if (isGroup && !st.group) {
    note.textContent = "No group yet. Make one, send the link on WhatsApp, and everyone who joins shows up here.";
    return;
  }
  note.textContent = 'Loading...';
  try {
    const b = await Api.board(st.scope, isGroup ? st.group.code : '', st.day);
    const me = Store.get('me', {});
    list.innerHTML = b.rows.map((r) => row(r, r.id === me.id)).join('');
    if (b.me && !b.rows.find((r) => r.id === me.id)) list.innerHTML += row(b.me, true);
    note.textContent = b.rows.length ? `Course No. ${courseNo(st.day)}. Scores reset when the next course opens at 7pm.` : 'Nobody has played today yet. Be the first!';
  } catch (e) { note.textContent = "Couldn't load the leaderboard. Pull down later and try again."; }
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function row(r, me) {
  return `<li class="${me ? 'me' : ''} ${r.rank <= 3 ? 'top' : ''}"><span class="rk">${r.rank}</span><span class="nm">${escapeHtml(r.name)}${me && r.name !== 'You' ? ' (you)' : ''}</span><span class="pt">${r.score}</span></li>`;
}

// ---------- settings ----------
function openSettings() {
  show('settings');
  const s = st.settings;
  $('setSteady').checked = s.steady; $('setBig').checked = s.big; $('setSound').checked = s.sound;
  $('setVib').checked = s.vib; $('setRemind').checked = s.remind;
  const me = Store.get('me', null);
  $('nameShow').textContent = (me && me.name) || Store.get('name', '') || 'Not set yet';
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
  if (on) toast('Reminders work in the Android and iPhone app. Here in the browser, just come back at 7pm.', 3600);
}

// ---------- wiring ----------
function bind() {
  $('btnDaily').onclick = async () => {
    Sound.tap();
    if (st.online && !Store.get('me', null)) await ensureName();
    startRun('daily');
  };
  $('btnPractice').onclick = () => { Sound.tap(); startRun('practice'); };
  $('btnBoard').onclick = () => { Sound.tap(); openBoard(st.group ? 'group' : 'global'); };
  $('btnGroups').onclick = () => { Sound.tap(); openBoard('group'); };
  $('btnSettings').onclick = () => { Sound.tap(); openSettings(); };
  $('btnQuit').onclick = () => goHome();
  for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => goHome();
  for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => { st.scope = b.dataset.scope; openBoard(); };
  $('groupPick').onchange = (e) => { const g = st.groups.find((x) => x.code === e.target.value); if (g) { setGroup(g); loadBoard(); } };
  $('btnInvite').onclick = () => invite();
  $('btnNewGroup').onclick = () => newGroup();

  $('btnContinue').onclick = async () => {
    const ok = await Ads.rewarded();
    if (ok && game.continueAfterAd()) { show(null); }
  };
  $('btnShare').onclick = async () => {
    if (!lastInfo) return;
    const link = shareBase() + (st.group ? `/?g=${st.group.code}` : '/');
    await shareRun(game, { ...lastInfo, day: st.day }, link);
  };
  $('btnAgain').onclick = async () => { await Ads.maybeInterstitial(); startRun(st.mode === 'daily' ? 'daily' : 'practice'); };
  $('btnHome').onclick = async () => { await Ads.maybeInterstitial(); goHome(); };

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

  // Android back button inside the wrapper
  window.addEventListener('popstate', () => { if (!$('home').hidden) return; goHome(); });
}

async function boot() {
  applySettings();
  bind();
  st.seed = hashSeed('hold-and-hop:' + st.day);
  goHome();
  const t = await Api.today();
  if (t) {
    st.online = true;
    st.day = t.day;
    st.seed = t.seed >>> 0;
    if (st.mode === 'idle') game.start(st.seed, { mode: 'idle' });
  }
  renderHome();
  joinFromLink();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !inFrame()) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
window.__hh = { game, st, makeCard };
