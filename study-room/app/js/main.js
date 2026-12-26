import * as store from './store.js';
import * as C from './crypto.js';
import { Net } from './net.js';
import { APP_VERSION, UPDATE_URL } from './config.js';
import { $, $$, esc, ic, avatar, toast, modal, notify, beep, shrinkImage, downloadText, confirmBox } from './util.js';
import * as views from './views.js';
import * as roomview from './roomview.js';
import * as admin from './admin.js';
import { ytSetup } from './ytsetup.js';

export const app = { id: null, profile: null, net: null, room: null, media: null, cleanup: null, version: APP_VERSION };
window.__vsr = app; // handy for debugging / e2e tests

// ------------------------------------------------------------------ theme
export function applyTheme() {
  const t = store.settings().theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// ------------------------------------------------------------------ accounts (on this device)
function accounts() { return store.get('accounts', []); }
function saveSession(identity, remember) {
  const s = JSON.stringify(identity);
  if (remember) localStorage.setItem('vsr:session', s); else sessionStorage.setItem('vsr:session', s);
}
function loadSession() {
  try { return JSON.parse(sessionStorage.getItem('vsr:session') || localStorage.getItem('vsr:session') || 'null'); } catch (e) { return null; }
}
async function createAccount({ name, password, course, photo, remember }) {
  const identity = await C.newIdentity();
  const box = await C.lockWithPassword(identity, password);
  const acc = accounts().filter((a) => a.uid !== identity.uid);
  acc.push({ uid: identity.uid, name, photo: photo || '', box, created: Date.now() });
  store.set('accounts', acc);
  store.setUser(identity.uid);
  store.u.set('profile', { name, course: course || '', bio: '', photo: photo || '', status: 'online', created: Date.now() });
  saveSession(identity, remember);
  return identity;
}
export function updateAccountCard(uid, name, photo) {
  const acc = accounts(); const a = acc.find((x) => x.uid === uid);
  if (a) { a.name = name; a.photo = photo; store.set('accounts', acc); }
}
export async function exportAccount() {
  const a = accounts().find((x) => x.uid === app.id.uid);
  if (!a) return;
  const profile = store.u.get('profile', {});
  downloadText('study-room-account-' + (profile.name || 'me').replace(/\W+/g, '_') + '.vinid',
    JSON.stringify({ kind: 'vin-study-room-account', v: 1, uid: a.uid, name: a.name, photo: a.photo, box: a.box, profile: { ...profile } }, null, 1), 'application/json');
}

function authScreen(mode = accounts().length ? 'login' : 'signup', pick) {
  const acc = accounts();
  const el = $('#app');
  el.className = 'auth';
  el.innerHTML = `
  <div class="auth-card">
    <a class="brand" href="../" title="Back to Study Room home"><img src="/assets/vin-mark.png" alt="" width="40" height="40"><span><b>VIN Study Room</b><small>Group study, calls and whiteboard</small></span></a>
    <div class="tabs" role="tablist">
      <button role="tab" class="${mode === 'login' ? 'on' : ''}" data-mode="login">Log in</button>
      <button role="tab" class="${mode === 'signup' ? 'on' : ''}" data-mode="signup">Sign up</button>
    </div>
    ${mode === 'signup' ? `
    <form id="f-signup" autocomplete="off">
      <div class="photo-pick"><label class="av-pick" title="Add a profile photo"><input type="file" accept="image/*" hidden id="ph"><span id="ph-prev">${avatar({ name: '+' }, 64)}</span></label><small>Profile photo (optional)</small></div>
      <label class="fld"><span>Your name</span><input name="name" required maxlength="40" placeholder="e.g. Priya S" autofocus></label>
      <label class="fld"><span>Course / college (optional)</span><input name="course" maxlength="60" placeholder="e.g. B.E. ECE, 3rd year"></label>
      <label class="fld"><span>Password</span><input name="pw" type="password" required minlength="6" autocomplete="new-password"></label>
      <label class="fld"><span>Confirm password</span><input name="pw2" type="password" required minlength="6" autocomplete="new-password"></label>
      <label class="chk"><input type="checkbox" name="remember" checked> Keep me signed in on this device</label>
      <button class="btn primary block" type="submit">Create account</button>
      <p class="fine">There is no server: your account is a key pair kept on this device and protected by your password. If you forget the password it cannot be reset, so after signing up, use <b>Profile → Export account</b> to keep a backup or move to another device.</p>
    </form>` : `
    <form id="f-login" autocomplete="off">
      ${acc.length ? `<div class="acc-list">${acc.map((a) => `<label class="acc"><input type="radio" name="uid" value="${esc(a.uid)}" ${(pick ? pick === a.uid : acc.length === 1) ? 'checked' : ''}>${avatar(a, 36)}<span><b>${esc(a.name)}</b><small>ID ${esc(a.uid.slice(0, 8))}</small></span></label>`).join('')}</div>`
        : '<p class="muted">No account on this device yet. Sign up, or import an account file.</p>'}
      ${acc.length ? `<label class="fld"><span>Password</span><input name="pw" type="password" required autocomplete="current-password" autofocus></label>
      <label class="chk"><input type="checkbox" name="remember" checked> Keep me signed in</label>
      <button class="btn primary block" type="submit">Log in</button>` : ''}
      <div class="row center"><label class="btn ghost sm">${ic('download')} Import account file<input type="file" accept=".vinid,application/json" hidden id="imp"></label></div>
      <p class="err" id="err" role="alert"></p>
    </form>`}
  </div>`;
  $$('.tabs button', el).forEach((b) => b.onclick = () => authScreen(b.dataset.mode));
  if (mode === 'signup') {
    let photo = '';
    $('#ph').onchange = async (e) => { const f = e.target.files[0]; if (f) { photo = await shrinkImage(f); $('#ph-prev').innerHTML = avatar({ photo }, 64); } };
    $('#f-signup').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      if (f.get('pw') !== f.get('pw2')) { toast('Passwords do not match', 'bad'); return; }
      const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Creating keys…';
      const identity = await createAccount({ name: String(f.get('name')).trim(), course: String(f.get('course')).trim(), password: f.get('pw'), photo, remember: !!f.get('remember') });
      start(identity, true);
    };
  } else {
    const form = $('#f-login');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const a = accounts().find((x) => x.uid === f.get('uid'));
      if (!a) { $('#err').textContent = 'Choose an account.'; return; }
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Unlocking…';
      const identity = await C.unlockWithPassword(a.box, f.get('pw'));
      if (!identity || identity.uid !== a.uid) { $('#err').textContent = 'Wrong password.'; btn.disabled = false; btn.textContent = 'Log in'; return; }
      saveSession(identity, !!f.get('remember'));
      start(identity);
    };
    $('#imp').onchange = async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const j = JSON.parse(await file.text());
        if (j.kind !== 'vin-study-room-account' || !j.box || !j.uid) throw new Error('not an account file');
        const acc = accounts().filter((x) => x.uid !== j.uid);
        acc.push({ uid: j.uid, name: j.name, photo: j.photo || '', box: j.box, created: Date.now() });
        store.set('accounts', acc);
        if (j.profile) { store.setUser(j.uid); if (!store.u.get('profile')) store.u.set('profile', j.profile); }
        toast('Account imported. Enter its password to log in.', 'ok');
        authScreen('login', j.uid);
      } catch (err) { $('#err').textContent = 'That file is not a Study Room account file.'; }
    };
  }
}

export async function logout() {
  if (app.room && !(await confirmBox('Leave the room and log out?', 'You are in a live room.', 'Log out', true))) return;
  if (app.live) await app.live.stop();
  if (app.room) await app.room.leave();
  if (app.media) app.media.stopAll();
  if (app.net) await app.net.logout();
  sessionStorage.removeItem('vsr:session'); localStorage.removeItem('vsr:session');
  location.hash = '#/';
  location.reload();
}

// ------------------------------------------------------------------ shell + router
const NAV = [
  ['#/', 'home', 'Dashboard'], ['#/explore', 'compass', 'Explore rooms'], ['#/create', 'plus', 'Create room'],
  ['#/messages', 'chat', 'Messages', 'dm'], ['#/notifications', 'bell', 'Notifications', 'nt'],
  ['#/host', 'crown', 'Host dashboard'], ['#/mod', 'shield', 'Moderator'], ['#/profile', 'user', 'Profile'], ['#/settings', 'gear', 'Settings'],
];
function shell() {
  const el = $('#app');
  el.className = 'shell';
  el.innerHTML = `
  <aside class="side" id="side">
    <a class="brand" href="#/"><img src="/assets/vin-mark.png" alt="" width="34" height="34"><span><b>Study Room</b><small>VIN Technologies</small></span></a>
    <nav aria-label="App">${NAV.map(([h, i, l, b]) => `<a href="${h}" data-nav="${h}">${ic(i)}<span>${l}</span>${b ? `<em class="badge" data-badge="${b}" hidden></em>` : ''}</a>`).join('')}
    </nav>
    <div class="rail-online" id="rail-online" aria-label="Online classmates"></div>
    <nav aria-label="Admin" class="nav-admin"><a href="#/admin" data-nav="#/admin" class="admin-link">${ic('shield')}<span>Super admin</span></a></nav>
    <div class="side-foot">
      <button class="me-card" data-go="#/profile" id="me-card"></button>
      <div class="row"><a href="../" class="mini-link">About Study Room</a><span class="ver">v${APP_VERSION}</span></div>
    </div>
  </aside>
  <div class="main">
    <header class="top">
      <button class="icon-btn only-m" id="menu-btn" aria-label="Menu">${ic('menu')}</button>
      <form class="search" id="gsearch" role="search"><span>${ic('search')}</span><input id="q" placeholder="Search messages, classmates, rooms, or files…" aria-label="Search"><kbd>Ctrl K</kbd></form>
      <span class="netpill" id="netdot" title="Network">${ic('wifi')}<b>Connecting…</b></span>
      <button class="icon-btn" data-go="#/notifications" aria-label="Notifications">${ic('bell')}<span class="notif-dot" data-dot="nt" hidden></span></button>
      <button class="icon-btn" id="theme-btn" aria-label="Toggle dark mode">${ic('moon')}</button>
      <a class="btn primary only-d" href="#/create">${ic('cam')} Create Study Room</a>
    </header>
    <div id="banner"></div>
    <div id="callbar"></div>
    <main id="view" tabindex="-1"></main>
  </div>`;
  $('#menu-btn').onclick = (e) => { e.stopPropagation(); $('#side').classList.toggle('open'); };
  // phones: tapping outside the open menu closes it
  el.querySelector('.main').addEventListener('click', () => $('#side').classList.remove('open'));
  $('#theme-btn').onclick = () => {
    const s = store.settings();
    s.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    store.saveSettings(s); applyTheme();
  };
  $('#gsearch').onsubmit = (e) => { e.preventDefault(); location.hash = '#/search/' + encodeURIComponent($('#q').value.trim()); };
  refreshChrome();
}
export function refreshChrome() {
  const p = app.profile || {};
  const mc = $('#me-card');
  if (mc) mc.innerHTML = `${avatar({ uid: app.id.uid, name: p.name, photo: p.photo }, 34)}<span><b>${esc(p.name)}</b><small>${esc(statusLabel(p.status))}</small></span>`;
  const un = Object.values(store.u.get('unread', {})).reduce((a, b) => a + b, 0);
  const nt = store.u.get('notifs', []).filter((n) => !n.read).length;
  $$('[data-badge="dm"]').forEach((b) => { b.hidden = !un; b.textContent = un > 99 ? '99+' : un; });
  $$('[data-badge="nt"]').forEach((b) => { b.hidden = !nt; b.textContent = nt > 99 ? '99+' : nt; });
  $$('[data-dot="nt"]').forEach((b) => { b.hidden = !nt; });
  railOnline();
  const r = route();
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === '#/' + r.parts[0] || (a.dataset.nav === '#/' && !r.parts[0])));
  const nd = $('#netdot');
  if (nd && app.net) {
    const st = app.net.status;
    const q = app.room && app.room.quality;
    nd.className = 'netpill ' + (st !== 'online' ? 'bad' : q === 'poor' ? 'bad' : q === 'fair' ? 'warn' : 'ok');
    nd.title = st !== 'online' ? 'Reconnecting to the network…' : q ? 'Call quality: ' + q : 'Connected to the Study Room network';
    const rtt = app.room && app.room.medianRtt ? app.room.medianRtt() : 0;
    nd.querySelector('b').textContent = st !== 'online' ? 'Offline' : app.room && app.room.phase === 'in'
      ? ({ good: 'HD', fair: 'SD', poor: 'Weak' }[q] || 'HD') + (rtt ? ' · ' + rtt + 'ms' : '') : 'Online';
  }
  const tb = $('#theme-btn'); if (tb) tb.innerHTML = ic(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
  const pol = app.net && app.net.policy;
  const bn = $('#banner');
  if (bn) bn.innerHTML = pol && pol.announcement ? `<div class="announce">${ic('bell')}<span>${esc(pol.announcement)}</span></div>` : '';
  roomview.callbar();
}
function railOnline() {
  const el = $('#rail-online'); if (!el || !app.net) return;
  const list = app.net.onlineUsers().filter((u) => u.uid !== app.id.uid && u.status !== 'invisible');
  const key = list.map((u) => u.uid + (u.room ? u.room.name : '') + u.status).join();
  if (el.dataset.k === key) return;
  el.dataset.k = key;
  el.innerHTML = `<div class="rh"><span>Online classmates</span><span>${list.length}</span></div>` +
    (list.length ? list.slice(0, 7).map((u) => `<a href="#/user/${esc(u.uid)}">${avatar(u, 28, 'on')}<span style="min-width:0"><b>${esc(u.name)}</b><small>${esc(u.room && u.room.name ? 'In ' + u.room.name : statusLabel(u.status))}</small></span></a>`).join('')
      : '<p class="empty-r">Nobody else online right now.</p>');
}
export function statusLabel(s) { return { online: 'Online', away: 'Away', busy: 'Busy, studying', invisible: 'Invisible' }[s] || 'Online'; }

export function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  return { parts: path.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch (e) { return x; } }), q: new URLSearchParams(qs || '') };
}
let renderSeq = 0;
async function render() {
  if (!app.id) return;
  const seq = ++renderSeq;
  if (app.cleanup) { try { app.cleanup(); } catch (e) {} app.cleanup = null; }
  const r = route();
  const v = $('#view');
  $('#side').classList.remove('open');
  document.body.classList.toggle('in-room', r.parts[0] === 'room');
  const map = {
    '': views.dashboard, explore: views.explore, create: views.create, messages: views.messages, notifications: views.notifications,
    profile: views.profile, user: views.userProfile, settings: views.settings, search: views.search,
    join: roomview.prejoin, room: roomview.roomPage, host: roomview.hostDashboard, mod: roomview.modDashboard, admin: admin.adminPage, 'youtube-setup': ytSetup,
  };
  const fn = map[r.parts[0] || ''] || views.dashboard;
  v.innerHTML = '';
  let done = null;
  try { done = (await fn(v, r, app)) || null; }
  catch (e) {
    console.error(e);
    if (seq === renderSeq) v.innerHTML = '<div class="page narrow"><div class="empty"><p>This page could not be shown.</p><button class="btn primary" onclick="location.reload()">Reload</button></div></div>';
  }
  // another page was opened while this one was still loading
  if (seq !== renderSeq) { if (done) done(); return; }
  app.cleanup = done;
  refreshChrome();
  if (r.parts[0] !== 'room') v.focus({ preventScroll: true });
}

// ------------------------------------------------------------------ start
async function start(identity, fresh) {
  app.id = identity;
  store.setUser(identity.uid);
  app.profile = { name: 'Student', status: 'online', ...store.u.get('profile', {}) };
  app.net = new Net(identity, app.profile);
  shell();
  wireNet();
  window.addEventListener('hashchange', render);
  window.addEventListener('vsr-notifs', refreshChrome);
  setInterval(refreshChrome, 5000);
  await render();
  if (fresh) {
    toast('Welcome, ' + app.profile.name + '! Tip: export a backup of your account from Profile.', 'ok', 7000);
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  }
  checkUpdate();
}
function wireNet() {
  const net = app.net;
  net.addEventListener('status', refreshChrome);
  net.addEventListener('policy', () => { checkBan(); refreshChrome(); });
  net.addEventListener('unread', refreshChrome);
  net.addEventListener('dm', (e) => {
    const { from, msg } = e.detail;
    const r = route();
    if (r.parts[0] === 'messages' && r.parts[1] === from && !document.hidden) { net.markUnread(from, 0); return; }
    const c = net.contact(from);
    notify('Message from ' + (c ? c.name : 'a student'), msg.text ? msg.text.slice(0, 120) : 'Sent an attachment', { kind: 'dm', link: '#/messages/' + from });
    refreshChrome();
  });
  net.addEventListener('invite', (e) => {
    const d = e.detail; const c = net.contact(d.from);
    const name = c ? c.name : 'A student';
    notify(name + ' invited you to “' + d.name + '”', 'Tap to join the room', { kind: 'invite', link: joinLink(d), sound: 'alert' });
    toast(name + ' invited you to ' + d.name, '', 12000, { label: 'Join', run: () => { location.hash = joinLink(d); } });
  });
  net.addEventListener('call', (e) => incomingCall(e.detail));
  net.addEventListener('call-cancel', (e) => { if (app.ringing && app.ringing.id === e.detail.id) app.ringing.close(); });
  net.addEventListener('call-decline', (e) => {
    const c = net.contact(e.detail.from);
    toast((c ? c.name : 'They') + ' declined the call.', 'warn');
  });
  checkBan();
}
export function joinLink(d) {
  const q = new URLSearchParams();
  if (d.name) q.set('n', d.name);
  if (d.pw) q.set('k', d.pw);
  if (d.host) q.set('h', d.host);
  if (d.large) q.set('L', '1');
  return '#/join/' + encodeURIComponent(d.roomId || d.id) + '?' + q.toString();
}
function incomingCall(d) {
  const c = app.net.contact(d.from);
  const name = c ? c.name : 'A student';
  notify('Incoming ' + (d.video ? 'video' : 'voice') + ' call', name + ' is calling you', { kind: 'call', link: joinLink(d), sound: false });
  let n = 0;
  const ring = setInterval(() => { beep('ring'); if (++n > 12) close(); }, 2200); beep('ring');
  const close = modal(`<div class="call-in">${avatar(c || { name }, 84, 'pulse')}<h2>${esc(name)}</h2><p>is ${d.video ? 'video' : 'voice'} calling you…</p>
    <div class="row center"><button class="btn danger" data-dec>${ic('x')} Decline</button><button class="btn ok" data-acc>${ic('phone')} Accept</button></div></div>`, {
    dismiss: false,
    onMount: (el, cl) => {
      el.querySelector('[data-dec]').onclick = () => { app.net.sendTo(d.from, { type: 'call-decline', id: d.id }); fin(); };
      el.querySelector('[data-acc]').onclick = () => { fin(); location.hash = joinLink(d) + '&auto=1' + (d.video ? '' : '&audio=1'); };
      function fin() { clearInterval(ring); cl(); app.ringing = null; }
      app.ringing = { id: d.id, close: () => { clearInterval(ring); cl(); app.ringing = null; toast('Missed call from ' + name, 'warn'); } };
    },
  });
}
function checkBan() {
  if (!app.net || !app.net.isBanned(app.id.uid)) return;
  const until = app.net.policy.suspended[app.id.uid];
  if (app.room) app.room.leave(false, 'banned');
  $('#app').className = 'auth';
  $('#app').innerHTML = `<div class="auth-card"><h1>Account ${until ? 'suspended' : 'blocked'}</h1><p>${until ? 'This account is suspended until ' + new Date(until).toLocaleString() + '.' : 'This account has been blocked by the Study Room administrator.'}</p><p class="fine">If you think this is a mistake, contact VIN Technologies through the contact page.</p><div class="row center"><a class="btn" href="/contact/">Contact</a><button class="btn" id="lo">Log out</button></div></div>`;
  $('#lo').onclick = () => { sessionStorage.removeItem('vsr:session'); localStorage.removeItem('vsr:session'); location.reload(); };
}
async function checkUpdate() {
  if (!window.vinDesktop) return;
  try {
    const r = await fetch(UPDATE_URL, { cache: 'no-cache' });
    const j = await r.json();
    const cur = await window.vinDesktop.version();
    if (j.version && cmpVer(j.version, cur) > 0) {
      toast('A new desktop version (' + j.version + ') is available.', '', 15000, { label: 'Download', run: () => window.vinDesktop.openExternal(j.url) });
    }
  } catch (e) {}
}
function cmpVer(a, b) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; }

// ------------------------------------------------------------------ keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (!app.id || !store.settings().shortcuts) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); const q = $('#q'); if (q) q.focus(); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '?') { views.shortcutsHelp(); return; }
  if (app.room && route().parts[0] === 'room') roomview.shortcut(e);
});
window.addEventListener('vsr-toggle-mute', () => { if (app.room) roomview.shortcut({ key: 'm', preventDefault() {} }); });

// ------------------------------------------------------------------ boot
applyTheme();
const sess = loadSession();
if (sess && sess.uid && sess.signPriv) start(sess);
else authScreen();
