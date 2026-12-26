// Super admin console. Unlocked with the admin key file; publishes a signed policy that every
// client verifies against ADMIN_SIGN_PUB, reads encrypted abuse reports and session statistics.
import * as store from './store.js';
import * as C from './crypto.js';
import { ADMIN_SIGN_PUB, DEFAULT_POLICY, HARD_MAX_PARTICIPANTS } from './config.js';
import { T } from './net.js';
import { app } from './main.js';
import { $, $$, esc, ic, avatar, ago, dur, toast, modal, confirmBox, promptBox, downloadText } from './util.js';

let adminKey = null;
const reports = new Map();
const stats = new Map();
let subscribed = false;

function keyFromSession() {
  if (adminKey) return adminKey;
  try { adminKey = JSON.parse(sessionStorage.getItem('vsr:adminkey') || 'null'); } catch (e) {}
  return adminKey;
}
function registry() { return store.get('admin:registry', {}); }
function saveRegistry(r) { store.set('admin:registry', r); }

function subscribe() {
  if (subscribed) return;
  subscribed = true;
  const net = app.net;
  net.addEventListener('raw', async (e) => {
    const { topic, m } = e.detail;
    if (topic.startsWith('reports/')) {
      const id = topic.slice(8);
      if (!m) { reports.delete(id); return; }
      if (!m.box || !adminKey) return;
      const env = await C.openSealed(adminKey.ecdhPriv, m.box);
      const ok = env && (await C.open(env));
      if (ok) reports.set(id, { id, ...ok.body, reporter: ok.from.uid });
      window.dispatchEvent(new Event('vsr-admin'));
    } else if (topic.startsWith('stats/')) {
      if (!m) return;
      const env = await C.open(m);
      if (env && env.body.type === 'stats') stats.set(topic, { ...env.body, by: env.from.uid, topic });
      window.dispatchEvent(new Event('vsr-admin'));
    }
  });
  net.bus.subscribe(T('reports/+'));
  net.bus.subscribe(T('stats/+'));
  // keep a registry of every student seen while the admin console is open
  const track = () => {
    const reg = registry();
    for (const u of net.users.values()) {
      const r = reg[u.uid] || { first: Date.now() };
      reg[u.uid] = { ...r, uid: u.uid, name: u.name, course: u.course, photo: u.photo, last: Math.max(r.last || 0, u.ts || 0) };
    }
    saveRegistry(reg);
  };
  net.addEventListener('users', track); track();
  setInterval(() => {
    const h = store.get('admin:series', []);
    h.push({ t: Date.now(), online: net.onlineUsers().length, rooms: net.publicRooms().filter((r) => r.count).length });
    store.set('admin:series', h.slice(-500));
  }, 60000);
}

async function publishPolicy(p) {
  const policy = { ...p, version: Date.now() };
  const sig = await C.sign(adminKey, policy);
  const signed = { policy, sig };
  if (!(await app.net.applyPolicy(signed))) { toast('Signing failed: this key does not match ADMIN_SIGN_PUB in config.js.', 'bad'); return null; }
  app.net.bus.publish(T('admin/policy'), { mid: C.randId(), ...signed }, { retain: true });
  return signed;
}

export const hasAdminKey = () => !!keyFromSession();
async function readKey(file) {
  let k; try { k = JSON.parse(await file.text()); } catch (e) { k = {}; }
  if (k.kind !== 'vin-study-room-admin' || !k.signPriv) throw new Error('That is not a Study Room admin key file. Its name is study-room-admin-key.json.');
  if (k.signPub !== ADMIN_SIGN_PUB) throw new Error('This key does not match the admin key configured for this site.');
  return k;
}
// Switches YouTube sign-in on for everyone (used by the setup assistant). Other settings stay as they are.
export async function publishYtClient(id, file) {
  if (file) { adminKey = await readKey(file); sessionStorage.setItem('vsr:adminkey', JSON.stringify(adminKey)); }
  if (!keyFromSession()) throw new Error('Choose the admin key file first.');
  if (!app.net.bus.online()) throw new Error('You are offline. Check your internet connection and try again.');
  if (!(await publishPolicy({ ...DEFAULT_POLICY, ...app.net.policy, ytClientId: id }))) throw new Error('Signing failed.');
}

export function adminPage(v) {
  const configured = !/^B[\w-]{80,}$/.test(ADMIN_SIGN_PUB) ? false : true;
  if (!keyFromSession()) return lockScreen(v, configured);
  subscribe();
  let tab = 'overview';
  const draft = () => ({ ...DEFAULT_POLICY, ...app.net.policy });
  let pol = draft();
  const draw = () => {
    const net = app.net;
    const reg = registry();
    const online = net.onlineUsers();
    const rooms = net.publicRooms();
    const st = [...stats.values()].sort((a, b) => b.start - a.start);
    v.innerHTML = `<div class="page"><div class="hello"><div><h1>${ic('shield')} Super admin</h1><p class="muted">Policy version ${app.net.policy.version ? new Date(app.net.policy.version).toLocaleString() : 'default (never published)'}</p></div>
      <div class="row"><button class="btn primary" id="pub">${ic('send')} Sign and publish policy</button><button class="btn" id="dlp">${ic('download')} policy.json</button><button class="btn ghost" id="lock">${ic('lock')} Lock</button></div></div>
      <div class="tabs big" role="tablist">${[['overview', 'Overview'], ['students', 'Students'], ['rooms', 'Rooms & groups'], ['reports', 'Reports (' + reports.size + ')'], ['settings', 'Security & limits']].map(([k, l]) => `<button role="tab" class="${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
      <div id="atab"></div></div>`;
    const el = $('#atab', v);
    if (tab === 'overview') {
      const totalMin = st.reduce((a, s) => a + (s.end - s.start) / 60000, 0);
      const series = store.get('admin:series', []).slice(-120);
      const max = Math.max(1, ...series.map((x) => x.online));
      el.innerHTML = `<div class="stats4"><div><b>${online.length}</b><small>students online</small></div><div><b>${rooms.filter((r) => r.count).length}</b><small>live public rooms</small></div><div><b>${Object.keys(reg).length}</b><small>students seen</small></div><div><b>${reports.size}</b><small>open reports</small></div></div>
        <section class="card"><h2>Online students over time <span class="muted">(sampled every minute while this console is open)</span></h2>
          ${series.length > 1 ? `<svg class="spark" viewBox="0 0 ${series.length * 6} 60" preserveAspectRatio="none" role="img" aria-label="Online students"><polyline fill="none" stroke="currentColor" stroke-width="2" points="${series.map((x, i) => i * 6 + ',' + (58 - (x.online / max) * 54).toFixed(1)).join(' ')}"/></svg><p class="fine">Peak ${max} · latest ${series[series.length - 1].online}</p>` : '<p class="muted">Keep this page open to collect a time series.</p>'}</section>
        <section class="card"><h2>Ended sessions <span class="muted">${st.length} · ${Math.round(totalMin)} min total</span></h2>
          ${st.length ? `<table class="tbl"><tr><th>Room</th><th>Started</th><th>Duration</th><th>Peak</th><th>Attendees</th><th>Type</th></tr>${st.slice(0, 50).map((s) => `<tr><td>${esc(s.name)}</td><td>${new Date(s.start).toLocaleString()}</td><td>${dur(s.end - s.start)}</td><td>${s.peak}</td><td>${s.attendees}</td><td>${esc(s.visibility)}</td></tr>`).join('')}</table>
          <div class="row"><button class="btn sm" id="stcsv">${ic('download')} Export CSV</button><button class="btn sm ghost" id="stclr">Clear collected stats</button></div>` : '<p class="muted">Hosts publish a summary when a session ends.</p>'}</section>`;
      const sc = $('#stcsv', el); if (sc) sc.onclick = () => downloadText('study-room-sessions.csv', ['Room,Start,End,Minutes,Peak,Attendees,Visibility'].concat(st.map((s) => [JSON.stringify(s.name), new Date(s.start).toISOString(), new Date(s.end).toISOString(), ((s.end - s.start) / 60000).toFixed(1), s.peak, s.attendees, s.visibility].join(','))).join('\r\n'), 'text/csv');
      const cl = $('#stclr', el); if (cl) cl.onclick = () => { for (const s of stats.values()) app.net.bus.clear(T(s.topic.replace(/^/, ''))); stats.clear(); draw(); };
    } else if (tab === 'students') {
      const list = Object.values(reg).sort((a, b) => (b.last || 0) - (a.last || 0));
      el.innerHTML = `<section class="card"><div class="row"><input type="search" id="sq" placeholder="Search name, course or ID" aria-label="Search students"><button class="btn sm" id="addid">Add by student ID</button></div>
        <table class="tbl" id="stbl"><tr><th>Student</th><th>ID</th><th>Last seen</th><th>Status</th><th>Roles</th><th></th></tr>
        ${list.map((u) => {
          const banned = pol.banned.includes(u.uid), sus = pol.suspended[u.uid] && pol.suspended[u.uid] > Date.now();
          return `<tr data-row="${esc((u.name + ' ' + (u.course || '') + ' ' + u.uid).toLowerCase())}"><td class="row">${avatar(u, 28)}<span><b>${esc(u.name)}</b><br><small class="muted">${esc(u.course || '')}</small></span></td><td><code>${esc(u.uid.slice(0, 10))}</code></td>
          <td>${app.net.isOnline(app.net.users.get(u.uid)) ? '<span class="tag ok">online</span>' : ago(u.last)}</td>
          <td>${banned ? '<span class="tag bad">banned</span>' : sus ? `<span class="tag warn">suspended to ${new Date(pol.suspended[u.uid]).toLocaleDateString()}</span>` : 'active'}</td>
          <td>${pol.globalMods.includes(u.uid) ? '<span class="tag">global mod</span> ' : ''}${pol.verifiedHosts.includes(u.uid) ? '<span class="tag gold">verified host</span>' : ''}</td>
          <td class="nowrap"><button class="btn sm ghost" data-um="${esc(u.uid)}">${ic('more')}</button></td></tr>`;
        }).join('')}</table>${list.length ? '' : '<p class="muted">Students appear here when they are seen online.</p>'}</section>`;
      $('#sq', el).oninput = (e) => { const q = e.target.value.toLowerCase(); $$('#stbl tr[data-row]', el).forEach((r) => { r.hidden = !r.dataset.row.includes(q); }); };
      $('#addid', el).onclick = async () => { const id = (await promptBox('Add student', 'Student ID (from their profile page)')) || ''; if (/^[a-z2-9]{16}$/.test(id.trim())) { const r = registry(); r[id.trim()] = r[id.trim()] || { uid: id.trim(), name: 'Unknown student', first: Date.now(), last: 0 }; saveRegistry(r); draw(); } else if (id) toast('A student ID has 16 characters.', 'warn'); };
    } else if (tab === 'rooms') {
      el.innerHTML = `<section class="card"><h2>Live public rooms</h2>${rooms.filter((r) => !r.official || r.count).length ? `<table class="tbl"><tr><th>Room</th><th>Host</th><th>People</th><th>Flags</th><th></th></tr>${rooms.filter((r) => !r.official || r.count).map((r) => `<tr><td><b>${esc(r.name)}</b><br><small class="muted">${esc(r.subject || '')}</small></td><td>${esc(r.hostName || '')}</td><td>${r.count}/${r.cap}${r.people ? '<br><small class="muted">' + esc(r.people.join(', ')) + '</small>' : ''}</td><td>${r.pw ? 'password ' : ''}${r.locked ? 'locked ' : ''}${r.inviteOnly ? 'waiting room' : ''}</td>
          <td><button class="btn sm danger ghost" data-close-room="${esc(r.id)}">Shut down</button></td></tr>`).join('')}</table>` : '<p class="muted">No public rooms are live.</p>'}
          ${pol.closedRooms.length ? `<h3 class="sub">Shut-down rooms</h3>${pol.closedRooms.map((id) => `<span class="tag">${esc(id)} <button class="link" data-reopen="${esc(id)}">reopen</button></span>`).join(' ')}` : ''}
          <p class="fine">Private rooms are end-to-end encrypted and cannot be seen by the administrator.</p></section>
        <section class="card"><h2>Official public groups</h2><p class="muted">Always listed in Explore. Anyone can open them; global moderators have moderator rights inside.</p>
          ${pol.officialGroups.map((g, i) => `<div class="myroom"><span><b>${esc(g.name)}</b><small>${esc(g.subject || '')} · ${esc(g.desc || '')} · id ${esc(g.id)}</small></span><span class="row"><button class="btn sm" data-gedit="${i}">Edit</button><button class="btn sm ghost danger" data-gdel="${i}">Remove</button></span></div>`).join('') || '<p class="muted">None yet.</p>'}
          <button class="btn sm primary" id="gadd">${ic('plus')} Add official group</button></section>`;
    } else if (tab === 'reports') {
      const list = [...reports.values()].sort((a, b) => b.ts - a.ts);
      el.innerHTML = `<section class="card">${list.length ? list.map((r) => `<div class="report big"><div class="row"><b>${esc(r.name || 'Unknown')}</b> <code>${esc((r.uid || '').slice(0, 10))}</code><span class="grow"></span><small class="muted">${new Date(r.ts).toLocaleString()}</small></div>
          <p><b>Reason:</b> ${esc(r.reason)}</p>${r.evidence ? `<blockquote>${esc(r.evidence)}</blockquote>` : ''}<p class="fine">Reported by ${esc(r.reporterName || '')} <code>${esc(r.reporter.slice(0, 10))}</code>${r.roomName ? ' in room “' + esc(r.roomName) + '”' : ''}</p>
          <div class="row wrap"><button class="btn sm" data-sus="${esc(r.uid)}">Suspend 7 days</button><button class="btn sm danger" data-ban="${esc(r.uid)}">Ban</button><button class="btn sm ghost" data-resolve="${esc(r.id)}">${ic('check')} Resolve</button></div></div>`).join('') : `<div class="empty">${ic('flag')}<p>No open reports. Reports are kept by the brokers while unresolved; public brokers may drop them after a restart, so check regularly.</p></div>`}</section>`;
    } else if (tab === 'settings') {
      el.innerHTML = `<section class="card form"><h2>Limits</h2>
        <label class="fld"><span>Maximum room capacity (mesh hard limit ${HARD_MAX_PARTICIPANTS})</span><input type="number" min="2" max="${HARD_MAX_PARTICIPANTS}" data-p="maxCapacity" value="${pol.maxCapacity}"></label>
        <label class="fld"><span>Maximum large-meeting size (relay trees, up to 200)</span><input type="number" min="12" max="200" data-p="maxLargeCapacity" value="${pol.maxLargeCapacity || 200}"></label>
        <label class="fld"><span>Maximum file size (MB)</span><input type="number" min="1" max="500" data-p="maxFileMB" value="${pol.maxFileMB}"></label></section>
        <section class="card form"><h2>Permissions</h2>
        ${[['allowPublicRooms', 'Students may create public rooms'], ['allowLargeRooms', 'Large meetings (up to 200 people)'], ['verifiedHostsOnly', 'Only verified hosts may create public rooms'], ['allowFileSharing', 'File sharing in rooms'], ['allowScreenShare', 'Screen sharing'], ['allowRecording', 'Session recording']].map(([k, l]) => `<label class="sw"><input type="checkbox" data-p="${k}" ${pol[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</section>
        <section class="card form"><h2>Content</h2>
        <label class="fld"><span>Blocked words (comma separated, masked with *** in chat)</span><textarea data-p="wordFilter" rows="2">${esc(pol.wordFilter.join(', '))}</textarea></label>
        <label class="fld"><span>Announcement banner shown to every student (empty for none)</span><input data-p="announcement" maxlength="200" value="${esc(pol.announcement)}"></label></section>
        <section class="card"><h2>YouTube channel sign-in</h2><p class="muted">${pol.ytClientId ? 'Switched on for everyone.' : 'Lets hosts go live by signing in with their channel instead of a stream key.'}</p><a class="btn" href="#/youtube-setup">${pol.ytClientId ? 'Change it' : 'Start the guided setup'}</a></section>
        <section class="card"><h2>Storage and recordings</h2><p class="muted">Study Room has no server storage. Files move directly between participants and recordings are saved on the recording host's computer, so there is nothing to clean up centrally. Use the switches above to turn file sharing or recording off for everyone, and the size limit to cap transfers.</p></section>
        <p class="fine">Changes apply after <b>Sign and publish policy</b>. For durability also download <b>policy.json</b> and commit it to <code>study-room/app/policy.json</code> on the website.</p>`;
      el.addEventListener('change', (e) => {
        const x = e.target.closest('[data-p]'); if (!x) return;
        const k = x.dataset.p;
        if (x.type === 'checkbox') pol[k] = x.checked;
        else if (x.type === 'number') pol[k] = Math.max(+x.min || 0, Math.min(+x.max || 1e9, +x.value || 0));
        else if (k === 'wordFilter') pol[k] = x.value.split(',').map((w) => w.trim()).filter(Boolean).slice(0, 200);
        else pol[k] = x.value.trim();
        toast('Changed. Publish the policy to apply it.', '', 2500);
      });
    }
    $$('[data-tab]', v).forEach((b) => b.onclick = () => { tab = b.dataset.tab; draw(); });
    $('#lock', v).onclick = () => { sessionStorage.removeItem('vsr:adminkey'); adminKey = null; location.reload(); };
    $('#pub', v).onclick = async () => { const s = await publishPolicy(pol); if (s) { pol = draft(); toast('Policy signed and published to every connected student.', 'ok'); draw(); } };
    $('#dlp', v).onclick = async () => {
      const signed = store.get('policySigned');
      if (!signed) { toast('Publish a policy first.', 'warn'); return; }
      downloadText('policy.json', JSON.stringify(signed, null, 1), 'application/json');
    };
  };
  const studentMenu = (uid) => {
    const u = registry()[uid] || { uid, name: uid };
    const banned = pol.banned.includes(uid);
    modal(`<div class="mm-head">${avatar(u, 48)}<div><h2>${esc(u.name)}</h2><small class="muted"><code>${esc(uid)}</code></small></div></div><div class="menu-list">
      <button data-a="sus">Suspend…</button>${pol.suspended[uid] ? '<button data-a="unsus">Lift suspension</button>' : ''}
      <button data-a="${banned ? 'unban' : 'ban'}" class="${banned ? '' : 'danger'}">${banned ? 'Unban' : 'Ban account'}</button>
      <button data-a="del" class="danger">Delete account (ban + remove presence)</button><hr>
      <button data-a="gmod">${pol.globalMods.includes(uid) ? 'Revoke global moderator' : 'Make global moderator'}</button>
      <button data-a="vh">${pol.verifiedHosts.includes(uid) ? 'Revoke verified host' : 'Make verified host'}</button>
      <a href="#/user/${esc(uid)}" data-close>View profile</a></div><p class="fine">Remember to publish the policy after changes.</p>`, {
      onMount: (el, close) => el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-a]'); if (!b) return; close();
        const a = b.dataset.a;
        const toggle = (k) => { pol[k] = pol[k].includes(uid) ? pol[k].filter((x) => x !== uid) : [...pol[k], uid]; };
        if (a === 'sus') { const d = await promptBox('Suspend ' + u.name, 'Number of days', { value: '7', type: 'number' }); if (d) pol.suspended = { ...pol.suspended, [uid]: Date.now() + Math.max(1, +d) * 864e5 }; }
        if (a === 'unsus') { const s = { ...pol.suspended }; delete s[uid]; pol.suspended = s; }
        if (a === 'ban' || a === 'unban') toggle('banned');
        if (a === 'del') { if (await confirmBox('Delete ' + u.name + '?', 'The account is banned and its presence removed from the network. Their local data stays on their own device.', 'Delete', true)) { if (!pol.banned.includes(uid)) pol.banned = [...pol.banned, uid]; app.net.bus.clear(T('pres/' + uid)); const r = registry(); delete r[uid]; saveRegistry(r); } }
        if (a === 'gmod') toggle('globalMods');
        if (a === 'vh') toggle('verifiedHosts');
        draw();
        toast('Changed. Publish the policy to apply it.', '', 3000);
      }),
    });
  };
  const groupDialog = (i) => {
    const g = i != null ? pol.officialGroups[i] : { id: 'og-' + C.randId(6), name: '', subject: '', desc: '' };
    modal(`<h2>${i != null ? 'Edit' : 'Add'} official group</h2><label class="fld"><span>Name</span><input id="gn" value="${esc(g.name)}" maxlength="60"></label><label class="fld"><span>Subject</span><input id="gs" value="${esc(g.subject)}" maxlength="40"></label><label class="fld"><span>Description</span><input id="gd" value="${esc(g.desc)}" maxlength="200"></label><label class="chk"><input type="checkbox" id="gl" ${g.large === false ? '' : 'checked'}> Large meeting (up to 200; presenter first, picked cameras, speakers only)</label>
      <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn primary" id="gok">Save</button></div>`, {
      onMount: (el, close) => $('#gok', el).onclick = () => {
        const ng = { id: g.id, name: $('#gn', el).value.trim(), subject: $('#gs', el).value.trim(), desc: $('#gd', el).value.trim(), large: $('#gl', el).checked };
        if (!ng.name) return;
        pol.officialGroups = i != null ? pol.officialGroups.map((x, j) => (j === i ? ng : x)) : [...pol.officialGroups, ng];
        close(); draw(); toast('Saved. Publish the policy to apply it.', '', 3000);
      },
    });
  };
  const onClick = async (e) => {
    const t = (s) => e.target.closest(s); let b;
    if ((b = t('[data-um]'))) studentMenu(b.dataset.um);
    else if ((b = t('[data-close-room]'))) { pol.closedRooms = [...new Set([...pol.closedRooms, b.dataset.closeRoom])]; await publishPolicy(pol); pol = draft(); toast('Room shut down.', 'ok'); draw(); }
    else if ((b = t('[data-reopen]'))) { pol.closedRooms = pol.closedRooms.filter((x) => x !== b.dataset.reopen); draw(); }
    else if (t('#gadd')) groupDialog(null);
    else if ((b = t('[data-gedit]'))) groupDialog(+b.dataset.gedit);
    else if ((b = t('[data-gdel]'))) { pol.officialGroups = pol.officialGroups.filter((_, j) => j !== +b.dataset.gdel); draw(); }
    else if ((b = t('[data-sus]'))) { pol.suspended = { ...pol.suspended, [b.dataset.sus]: Date.now() + 7 * 864e5 }; await publishPolicy(pol); pol = draft(); toast('Suspended for 7 days.', 'ok'); draw(); }
    else if ((b = t('[data-ban]'))) { pol.banned = [...new Set([...pol.banned, b.dataset.ban])]; await publishPolicy(pol); pol = draft(); toast('Banned.', 'ok'); draw(); }
    else if ((b = t('[data-resolve]'))) { app.net.bus.clear(T('reports/' + b.dataset.resolve)); reports.delete(b.dataset.resolve); draw(); }
  };
  v.addEventListener('click', onClick);
  draw();
  const onUpd = () => { if (!v.querySelector('input:focus, textarea:focus')) draw(); };
  window.addEventListener('vsr-admin', onUpd);
  const iv = setInterval(onUpd, 20000);
  return () => { v.removeEventListener('click', onClick); window.removeEventListener('vsr-admin', onUpd); clearInterval(iv); };
}

function lockScreen(v, configured) {
  v.innerHTML = `<div class="page narrow"><h1>${ic('shield')} Super admin</h1>
    <section class="card"><h2>Unlock with the admin key</h2><p class="muted">Choose the admin key file (<code>study-room-admin-key.json</code>). It never leaves this device; it is kept only for this browser tab.</p>
      <label class="btn primary">${ic('lock')} Choose admin key file<input type="file" accept=".json,application/json" hidden id="ak"></label><p class="err" id="ake"></p></section>
    <section class="card"><h2>First-time setup</h2><p class="muted">${configured ? 'An admin key is already configured for this site. Generate a new one only to replace it (you must then update config.js).' : 'No admin key is configured yet.'}</p>
      <button class="btn" id="gen">Generate a new admin key</button><div id="genout"></div></section></div>`;
  $('#ak', v).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const k = await readKey(f);
      sessionStorage.setItem('vsr:adminkey', JSON.stringify(k)); adminKey = k;
      location.reload();
    } catch (err) { $('#ake', v).textContent = err.message; }
  };
  $('#gen', v).onclick = async () => {
    const k = await C.newAdminKeys();
    downloadText('study-room-admin-key.json', JSON.stringify(k, null, 1), 'application/json');
    $('#genout', v).innerHTML = `<p>Key downloaded. Keep it private. Put these two lines in <code>study-room/app/js/config.js</code> and publish the site:</p><pre class="code">export const ADMIN_SIGN_PUB = '${esc(k.signPub)}';\nexport const ADMIN_ECDH_PUB = '${esc(k.ecdhPub)}';</pre>`;
  };
}
