import * as store from './store.js';
import * as C from './crypto.js';
import { Media } from './media.js';
import { HARD_MAX_PARTICIPANTS } from './config.js';
import { app, refreshChrome, statusLabel, exportAccount, updateAccountCard, logout, applyTheme, joinLink } from './main.js';
import { $, $$, esc, ic, avatar, ago, clock, toast, modal, richText, shrinkImage, confirmBox, promptBox, bytes, notify, initials } from './util.js';

const SUBJECTS = ['General study', 'GATE ECE', 'UGC NET', 'Mathematics', 'Physics', 'Electronics', 'Programming', 'Communication', 'Signals & Systems', 'Networks', 'Exam revision', 'Project discussion'];

function on(target, type, fn) { target.addEventListener(type, fn); return () => target.removeEventListener(type, fn); }
function cleanupAll(fns) { return () => fns.forEach((f) => f && f()); }

// ---------------------------------------------------------------- shared bits
export function roomCard(l, { mine, priv } = {}) {
  const full = l.count >= l.cap;
  const people = (l.people || []).slice(0, 3);
  const status = priv
    ? `<span class="tag priv">${ic('lock')} Private${l.inviteOnly ? ' · Invite only' : ''}</span>`
    : l.count ? `<span class="tag live">Live${l.session === 'live' ? ' · session' : ''} · ${l.count} in</span>`
      : `<span class="tag">${l.official ? 'Open hall' : 'Waiting for people'}</span>`;
  const flags = `${l.official ? '<span class="tag gold">Official</span>' : ''}${l.large ? '<span class="tag">Large · up to ' + (l.cap || 200) + '</span>' : ''}${l.pw ? `<span class="tag" title="Password protected">${ic('lock')}</span>` : ''}${l.inviteOnly && !priv ? '<span class="tag">Waiting room</span>' : ''}${l.locked ? '<span class="tag bad">Locked</span>' : ''}`;
  return `<article class="rcard${l.official ? ' official' : ''}">
    <div class="rc-top">${status}<span class="rc-flags">${flags}</span></div>
    <div><span class="subj">${esc(l.subject || 'Study room')}</span><h3>${esc(l.name)}</h3>
    <p class="rc-host">${priv ? 'Hosted by you' + (l.pw ? ' · Password protected' : '') : l.hostName ? 'Hosted by ' + esc(l.hostName) + ' · Public' : 'Public'}</p></div>
    ${l.desc ? `<p class="rc-desc">${esc(l.desc)}</p>` : ''}
    <footer class="rc-foot">${priv ? `<span class="code">${esc(String(l.id).slice(0, 8).toUpperCase())}</span>`
      : `<span class="row">${people.length ? `<span class="avstack">${people.map((n) => avatar({ uid: n, name: n }, 24)).join('')}</span>` : ''}<span class="cnt ${full ? 'bad-t' : ''}">${l.count || 0} in call · max ${l.cap || '?'}</span></span>`}
      ${mine ? mine : `<a class="btn primary sm" href="${esc(joinLink({ roomId: l.id, name: l.name, large: l.large }))}" ${full || l.locked ? 'aria-disabled="true"' : ''}>${full ? 'Full' : 'Join Room'}</a>`}</footer>
  </article>`;
}
function userRow(u, { actions = true } = {}) {
  const online = app.net.isOnline(u);
  return `<div class="urow" data-uid="${esc(u.uid)}">
    <a href="#/user/${esc(u.uid)}" class="urow-main">${avatar(u, 38, online ? 'on' : '')}<span><b>${esc(u.name)}</b><small>${online ? esc(u.room && u.room.name ? 'In ' + u.room.name : statusLabel(u.status)) : 'Offline · ' + ago(u.seen || u.ts)}</small></span></a>
    ${actions && u.uid !== app.id.uid ? `<span class="urow-act"><a class="icon-btn sm" href="#/messages/${esc(u.uid)}" aria-label="Message ${esc(u.name)}">${ic('chat')}</a>
      <button class="icon-btn sm" data-call="${esc(u.uid)}" aria-label="Call ${esc(u.name)}">${ic('phone')}</button>
      ${app.room && app.room.phase === 'in' ? `<button class="icon-btn sm" data-invite="${esc(u.uid)}" aria-label="Invite to my room">${ic('plus')}</button>` : ''}</span>` : ''}
  </div>`;
}
function bindUserActions(root) {
  return on(root, 'click', (e) => {
    const c = e.target.closest('[data-call]'); if (c) { startCall(c.dataset.call, true); return; }
    const i = e.target.closest('[data-invite]'); if (i) { inviteToRoom(i.dataset.invite); }
  });
}
export async function inviteToRoom(uid) {
  const r = app.room; if (!r) return;
  r.invite(uid);
  await app.net.sendTo(uid, { type: 'invite', roomId: r.id, name: r.state.name, pw: r.info.password || '', host: r.state.hostUid, fromName: app.profile.name });
  toast('Invitation sent.', 'ok');
}
export async function startCall(uid, video) {
  const c = app.net.contact(uid);
  if (!c || !app.net.isOnline(app.net.users.get(uid))) { toast((c ? c.name : 'They') + ' is offline. Send a message instead.', 'warn'); return; }
  if (app.room) { inviteToRoom(uid); return; }
  const id = 'c' + C.randId(12);
  const name = 'Call: ' + app.profile.name + ' & ' + c.name;
  store.u.set('room:' + id, { id, state: { name, visibility: 'private', hostUid: app.id.uid, invited: [uid], cap: 8 }, password: '', t: Date.now(), call: true });
  await app.net.sendTo(uid, { type: 'call', id: C.randId(), roomId: id, name, host: app.id.uid, video, fromName: app.profile.name });
  location.hash = '#/join/' + id + '?n=' + encodeURIComponent(name) + '&auto=1' + (video ? '' : '&audio=1') + '&calling=' + uid;
}
function myRooms() {
  return store.u.keys('room:').map((k) => store.u.get(k)).filter((r) => r && r.state && r.state.hostUid === app.id.uid && !r.call).sort((a, b) => (b.t || 0) - (a.t || 0));
}
export function inviteUrl(id, name, pw, large) {
  // the desktop app runs from an internal address that nobody else can open
  const base = window.vinDesktop ? 'https://vintechnologies.co.in/study-room/app/' : location.href.split('#')[0];
  return base + joinLink({ roomId: id, name, pw, large });
}

// ---------------------------------------------------------------- dashboard
export function dashboard(v) {
  const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
  const draw = () => {
    const net = app.net;
    const rooms = net.publicRooms();
    const live = rooms.filter((r) => r.count);
    const show = [...live, ...rooms.filter((r) => !r.count)].slice(0, 5);
    const mine = myRooms().slice(0, 3);
    const recent = recentChats().slice(0, 5);
    const files = recentFiles().slice(0, 5);
    v.innerHTML = `
    <div class="page">
      <section class="hello"><div><h1>${greet()}, ${esc(app.profile.name.split(' ')[0])}</h1>
        <p class="muted">${live.length ? live.length + ' active study room' + (live.length === 1 ? '' : 's') + ' right now' : 'No public rooms are live right now. Start one!'} · ${net.onlineUsers().filter((u) => u.uid !== app.id.uid).length} classmates online</p></div>
        <form class="join-inline" id="jcode"><input id="jcode-in" placeholder="Invite link or room code" aria-label="Invite link or room code"><button class="btn">Join by Code</button></form></section>
      ${app.room && app.room.phase === 'in' ? `<div class="card live-card">${ic('rec', 'red')}<div><b>You are in “${esc(app.room.state.name)}”</b><small>${app.room.members.size} inside</small></div><a class="btn primary sm" href="#/room/${esc(app.room.id)}">Return to room</a></div>` : ''}
      <section><div class="sec-h"><h2>Active Study Rooms</h2><a href="#/explore">Browse all public rooms</a></div>
        <div class="rgrid">${show.map((l) => roomCard(l)).join('')}
        ${mine.map((r) => roomCard({ ...r.state, id: r.id, pw: r.password, count: 0 }, { priv: r.state.visibility !== 'public', mine: `<a class="btn sm" href="${esc(joinLink({ roomId: r.id, name: r.state.name, pw: r.password, large: r.state.large }))}">Start Call</a><button class="btn sm ghost" data-copy="${esc(inviteUrl(r.id, r.state.name, r.password, r.state.large))}" aria-label="Copy invite link">${ic('link')}</button>` })).join('')}
        ${!show.length && !mine.length ? `<div class="empty span-all">${ic('compass')}<p>No rooms yet.</p><a class="btn primary sm" href="#/create">Create a study room</a></div>` : ''}</div></section>
      <section class="dash-2">
        <div class="card"><div class="sec-h"><h2>Recent Chats</h2><a href="#/messages">Open Messages</a></div>
          ${recent.length ? `<ul class="rlist">${recent.map((r) => `<li><a href="${esc(r.link)}">${r.av}<span class="t"><b>${esc(r.title)}</b><small>${esc(r.preview)}</small></span><time>${ago(r.ts)}</time>${r.unread ? `<span class="badge">${r.unread}</span>` : ''}</a></li>`).join('')}</ul>` : '<p class="muted">Your direct messages and room chats will show up here.</p>'}</div>
        <div class="card"><div class="sec-h"><h2>Recent Study Files</h2>${app.room && app.room.phase === 'in' ? `<a href="#/room/${esc(app.room.id)}">Upload Note</a>` : ''}</div>
          ${files.length ? `<ul class="flist">${files.map((f) => `<li><a href="${esc(f.link)}">${fileIcon(f)}<span class="t"><b>${esc(f.name)}</b><small>${esc(f.where)} · ${bytes(f.size)}</small></span>${ic('download')}</a></li>`).join('')}</ul>` : '<p class="muted">Notes, PDFs and images shared in your rooms appear here.</p>'}</div>
      </section>
    </div>`;
    $('#jcode', v).onsubmit = (e) => {
      e.preventDefault();
      const s2 = $('#jcode-in', v).value.trim(); if (!s2) return;
      const m = s2.match(/#\/join\/[^\s]+/);
      if (m) location.hash = m[0].slice(1);
      else if (/^[\w-]{6,40}$/.test(s2)) location.hash = '#/join/' + s2;
      else toast('That does not look like a Study Room link or code.', 'warn');
    };
  };
  draw();
  const t = setInterval(() => { if (!v.contains(document.activeElement) || document.activeElement === v) draw(); }, 15000);
  let pend = 0;
  const soon = () => { if (!pend) pend = setTimeout(() => { pend = 0; if (!v.contains(document.activeElement) || document.activeElement === v) draw(); }, 600); };
  return cleanupAll([() => { clearInterval(t); clearTimeout(pend); pend = -1; }, on(app.net, 'users', soon), on(app.net, 'rooms', soon), bindUserActions(v), bindCopy(v)]);
}
function fileIcon(f) {
  const n = (f.name || '').toLowerCase(), t = f.type || '';
  const [kind, icon] = n.endsWith('.pdf') ? ['pdf', 'picture_as_pdf'] : t.startsWith('image/') ? ['img', 'image'] : ['doc', 'description'];
  return `<span class="ic ficon ${kind} material-symbols-outlined" aria-hidden="true">${icon}</span>`;
}
function recentFiles() {
  const out = [], seen = new Set();
  if (app.room) for (const f of app.room.files.values()) { seen.add(f.id); out.push({ ...f, where: app.room.state.name, link: '#/room/' + app.room.id }); }
  for (const k of store.u.keys('hist:')) {
    const id = k.slice(5); const h = store.u.get(k); if (!h) continue;
    for (const m of h.msgs || []) if (m.file && !seen.has(m.file.id)) { seen.add(m.file.id); out.push({ ...m.file, ts: m.ts, where: h.name, link: app.room && app.room.id === id ? '#/room/' + id : '#/messages/room/' + id }); }
  }
  return out.sort((a, b) => (b.ts || 0) - (a.ts || 0));
}
function bindCopy(root) {
  return on(root, 'click', (e) => {
    const b = e.target.closest('[data-copy]'); if (!b) return;
    navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Invite link copied.', 'ok'), () => promptBox('Copy this link', 'Invite link', { value: b.dataset.copy }));
  });
}
function recentChats() {
  const out = [];
  const un = store.u.get('unread', {});
  for (const k of store.u.keys('dm:')) {
    const uid = k.slice(3); const list = store.u.get(k, []); const last = list[list.length - 1];
    if (!last) continue;
    const c = app.net.contact(uid) || { uid, name: 'Student' };
    out.push({ link: '#/messages/' + uid, title: c.name, preview: (last.from === app.id.uid ? 'You: ' : '') + (last.text || 'Attachment'), ts: last.ts, av: avatar(c, 36), unread: un[uid] || 0 });
  }
  for (const k of store.u.keys('hist:')) {
    const id = k.slice(5); const h = store.u.get(k); if (!h || !h.msgs || !h.msgs.length) continue;
    const last = h.msgs[h.msgs.length - 1];
    out.push({ link: '#/messages/room/' + id, title: '# ' + h.name, preview: (last.name || '') + ': ' + (last.deleted ? 'message deleted' : last.text || (last.file ? last.file.name : '')), ts: last.ts, av: `<span class="av room-av" style="width:36px;height:36px;font-size:12px">${esc(initials(h.name))}</span>` });
  }
  return out.sort((a, b) => b.ts - a.ts);
}

// ---------------------------------------------------------------- explore
export function explore(v, r) {
  let q = r.q.get('q') || '', subj = '';
  v.innerHTML = `<div class="page">
    <div class="hello"><div><h1>Explore public rooms</h1><p class="muted">Rooms appear here while someone is inside. Official groups are always listed.</p></div><a class="btn primary" href="#/create">${ic('plus')} Create room</a></div>
    <div class="card join-code"><form id="jc" class="row"><input id="jc-in" placeholder="Paste an invite link or room code" aria-label="Invite link or room code"><button class="btn primary">Join</button></form></div>
    <div class="filters"><input id="fq" type="search" placeholder="Filter by name, subject or host" value="${esc(q)}" aria-label="Filter rooms">
      <div class="chips" id="chips"><button class="chip on" data-s="">All</button>${SUBJECTS.map((s) => `<button class="chip" data-s="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>
    <div id="rlist" class="rgrid wide"></div></div>`;
  const draw = () => {
    const rooms = app.net.publicRooms().filter((l) => (!subj || l.subject === subj) &&
      (!q || [l.name, l.subject, l.desc, l.hostName].join(' ').toLowerCase().includes(q.toLowerCase())));
    $('#rlist', v).innerHTML = rooms.length ? rooms.map((l) => roomCard(l)).join('') : `<div class="empty span-all">${ic('compass')}<p>No rooms match. Create one and others will see it here.</p></div>`;
  };
  $('#fq', v).oninput = (e) => { q = e.target.value; draw(); };
  $('#chips', v).onclick = (e) => { const b = e.target.closest('.chip'); if (!b) return; subj = b.dataset.s; $$('.chip', v).forEach((x) => x.classList.toggle('on', x === b)); draw(); };
  $('#jc', v).onsubmit = (e) => {
    e.preventDefault();
    const s = $('#jc-in', v).value.trim(); if (!s) return;
    const m = s.match(/#\/join\/[^\s]+/);
    if (m) location.hash = m[0].slice(1);
    else if (/^[\w-]{6,40}$/.test(s)) location.hash = '#/join/' + s;
    else toast('That does not look like a Study Room link or code.', 'warn');
  };
  draw();
  const t = setInterval(draw, 10000);
  return cleanupAll([() => clearInterval(t), on(app.net, 'rooms', draw)]);
}

// ---------------------------------------------------------------- create / edit room
export function create(v, r) {
  const pol = app.net.policy;
  const editId = r.q.get('edit');
  const ex = editId ? store.u.get('room:' + editId) : null;
  const st = ex ? ex.state : {};
  const maxSmall = Math.min(pol.maxCapacity, HARD_MAX_PARTICIPANTS);
  const maxLarge = Math.min(pol.maxLargeCapacity || 200, 200);
  const liveNow = !!(ex && app.room && app.room.id === ex.id && app.room.phase === 'in');
  const canPublic = pol.allowPublicRooms && (!pol.verifiedHostsOnly || pol.verifiedHosts.includes(app.id.uid));
  const canLarge = pol.allowLargeRooms !== false;
  const isLarge = !!st.large;
  const vis0 = st.visibility || (canPublic ? 'public' : 'private');
  const cap0 = Math.min(st.cap || (isLarge ? Math.min(100, maxLarge) : Math.min(6, maxSmall)), isLarge ? maxLarge : maxSmall);
  const opt = (name, value, cur, icon, title, text, disabled) => `<label class="opt"><input type="radio" name="${name}" value="${value}" ${cur === value ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
    <span class="opt-b"><span class="opt-ic">${ic(icon)}</span><span class="opt-t"><b>${title}</b><small>${text}</small></span><span class="opt-chk">${ic('check')}</span></span></label>`;
  const segc = (name, cur, items) => `<span class="segc" role="radiogroup">${items.map(([val, label]) => `<label><input type="radio" name="${name}" value="${val}" ${String(cur) === String(val) ? 'checked' : ''}><span>${label}</span></label>`).join('')}</span>`;
  const sw = (name, on, title, text) => `<label class="swrow"><span class="swt"><b>${title}</b><small>${text}</small></span><input type="checkbox" class="switch" name="${name}" ${on ? 'checked' : ''}></label>`;
  v.innerHTML = `<div class="page create-page">
    <div class="hello"><div><h1>${ex ? 'Edit room' : 'Create a study room'}</h1><p class="muted">${ex ? 'Changes apply right away if the room is open.' : 'Takes a few seconds. You can change most of this later from the Host tab.'}</p></div></div>
    <form id="cf" class="cr-layout" novalidate>
      <div class="cr-main">
        <section class="card cr-sec"><header class="cr-h"><span class="cr-num">1</span><div><h2>Basics</h2><p>What will people see in Explore and invitations?</p></div></header>
          <label class="fld"><span>Room name</span><input name="name" required maxlength="60" value="${esc(st.name || '')}" placeholder="e.g. Network Theory – doubt clearing" autocomplete="off" autofocus></label>
          <div class="fld"><span>Subject</span>
            <div class="chips" id="subj-chips">${SUBJECTS.map((s) => `<button type="button" class="chip ${st.subject === s ? 'on' : ''}" data-subj="${esc(s)}">${esc(s)}</button>`).join('')}</div>
            <input name="subject" maxlength="40" value="${esc(st.subject || '')}" placeholder="Or type your own subject" autocomplete="off"></div>
          <label class="fld"><span>Description <em class="opt-l">optional · <b id="desc-n">${(st.desc || '').length}</b>/300</em></span><textarea name="desc" maxlength="300" rows="2" placeholder="Topics, exam, time plan…">${esc(st.desc || '')}</textarea></label>
        </section>

        <section class="card cr-sec"><header class="cr-h"><span class="cr-num">2</span><div><h2>Meeting size</h2><p>${liveNow ? 'Size cannot change while the room is open.' : 'Pick how the call works.'}</p></div></header>
          <div class="opts">
            ${opt('size', 'small', isLarge ? 'large' : 'small', 'people', 'Small group', `Up to ${maxSmall}. Everyone sees and hears everyone.`, liveNow)}
            ${opt('size', 'large', isLarge ? 'large' : 'small', 'groups', 'Large meeting', `Up to ${maxLarge}. Presenter first, each person picks 4–8 cameras, only allowed speakers talk.`, liveNow || !canLarge)}
          </div>
          <div class="fld cap-f"><span>Max participants</span>
            <div class="cap-row"><input type="range" id="cap-r" min="2" max="${isLarge ? maxLarge : maxSmall}" value="${cap0}" aria-label="Max participants"><input name="cap" type="number" min="2" max="${isLarge ? maxLarge : maxSmall}" value="${cap0}" aria-label="Max participants number"><span class="cap-lim" id="cap-l">of ${isLarge ? maxLarge : maxSmall}</span></div></div>
        </section>

        <section class="card cr-sec"><header class="cr-h"><span class="cr-num">3</span><div><h2>Who can join</h2><p>Private rooms are end-to-end encrypted; the invite link is the key.</p></div></header>
          <div class="opts">
            ${opt('vis', 'public', vis0, 'globe', 'Public', canPublic ? 'Listed in Explore for every student.' : 'Only verified hosts may create public rooms.', !canPublic)}
            ${opt('vis', 'private', vis0, 'lock', 'Private', 'Hidden. Only people with your invite link.', false)}
          </div>
          <label class="fld"><span>Room password <em class="opt-l">optional${ex ? ' · cannot change after creation' : ''}</em></span><input name="pw" type="text" maxlength="64" value="${esc(ex ? ex.password || '' : '')}" placeholder="Leave empty for no password" autocomplete="off" ${ex ? 'disabled' : ''}></label>
          ${sw('inviteOnly', st.inviteOnly, 'Waiting room', 'You admit each person. People you invite skip it.')}
        </section>

        <section class="card cr-sec"><header class="cr-h"><span class="cr-num">4</span><div><h2>Room rules</h2><p>Defaults work for most study groups.</p></div></header>
          ${sw('chatEnabled', st.chatEnabled !== false, 'Chat', 'Students can send messages in the room.')}
          <div class="rule"><span class="swt"><b>Slow mode</b><small>Limit how often each student can post.</small></span>${segc('slowMode', st.slowMode || 0, [[0, 'Off'], [5, '5s'], [10, '10s'], [30, '30s'], [60, '60s']])}</div>
          <div class="rule"><span class="swt"><b>Screen sharing</b><small>Who can present their screen.</small></span>${segc('screenShare', st.screenShare || (isLarge ? 'hosts' : 'all'), [['all', 'Everyone'], ['hosts', 'Hosts']])}</div>
          <div class="rule"><span class="swt"><b>Polls</b><small>Who can create polls and quizzes.</small></span>${segc('polls', st.polls || 'all', [['all', 'Everyone'], ['hosts', 'Hosts']])}</div>
        </section>
      </div>

      <aside class="cr-side">
        <div class="cr-sticky">
          <p class="cr-pl">Preview</p>
          <div id="cr-prev"></div>
          <ul class="cr-sum" id="cr-sum"></ul>
          <p class="err" id="cr-err" role="alert"></p>
          <div class="cr-act">
            <button class="btn primary big block" type="submit">${ic(ex ? 'check' : 'videocall')} ${ex ? 'Save changes' : 'Create and open'}</button>
            <a class="btn block" href="${ex ? '#/host' : '#/'}">Cancel</a>
            ${ex ? `<button type="button" class="btn ghost danger block" id="del">${ic('trash')} Delete room</button>` : ''}
          </div>
        </div>
      </aside>
    </form></div>`;
  const form = $('#cf', v);
  const val = (n) => { const el = form.querySelector(`[name="${n}"]:checked`) || form.querySelector(`[name="${n}"]`); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; };
  const capN = form.querySelector('input[name=cap]'), capR = $('#cap-r', v);
  const preview = () => {
    const large = val('size') === 'large', vis = val('vis');
    const l = { id: ex ? ex.id : 'NEWROOM1', name: val('name').trim() || 'Your room name', subject: val('subject').trim(), desc: val('desc').trim(),
      hostName: app.profile.name, count: 0, cap: +capN.value || 2, large, inviteOnly: val('inviteOnly'), pw: !!val('pw') };
    $('#cr-prev', v).innerHTML = roomCard(l, { priv: vis !== 'public', mine: `<span class="btn primary sm" aria-hidden="true">${vis === 'public' ? 'Join Room' : 'Start Call'}</span>` });
    const rules = [];
    if (!val('chatEnabled')) rules.push('chat off'); else if (+val('slowMode')) rules.push('slow mode ' + val('slowMode') + ' s');
    if (val('screenShare') === 'hosts') rules.push('hosts share screen');
    if (val('polls') === 'hosts') rules.push('hosts run polls');
    $('#cr-sum', v).innerHTML = [
      [large ? 'groups' : 'people', (large ? 'Large meeting' : 'Small group') + ' · up to ' + capN.value],
      [vis === 'public' ? 'globe' : 'lock', vis === 'public' ? 'Listed in Explore' : 'Invite link only'],
      ['lock', val('pw') ? 'Password protected' : 'No password'],
      ['shield', val('inviteOnly') ? 'Waiting room on' : 'People join directly'],
      ['gear', rules.length ? rules.join(', ') : 'Default rules'],
    ].map(([i, t]) => `<li>${ic(i)}<span>${esc(t)}</span></li>`).join('');
  };
  const setLimit = (large) => {
    const lim = large ? maxLarge : maxSmall;
    capN.max = capR.max = lim;
    const cur = +capN.value;
    capN.value = capR.value = large ? (cur > maxSmall ? Math.min(cur, lim) : Math.min(100, lim)) : Math.min(cur, lim, 6) || Math.min(6, lim);
    $('#cap-l', v).textContent = 'of ' + lim;
    if (large) { const h = form.querySelector('input[name=screenShare][value=hosts]'); if (h) h.checked = true; }
  };
  form.querySelectorAll('input[name=size]').forEach((x) => x.addEventListener('change', () => { setLimit(x.value === 'large'); preview(); }));
  capR.addEventListener('input', () => { capN.value = capR.value; preview(); });
  capN.addEventListener('input', () => { capR.value = capN.value; preview(); });
  form.querySelector('textarea[name=desc]').addEventListener('input', (e) => { $('#desc-n', v).textContent = e.target.value.length; });
  $('#subj-chips', v).addEventListener('click', (e) => {
    const b = e.target.closest('[data-subj]'); if (!b) return;
    const inp = form.querySelector('input[name=subject]');
    const on = !b.classList.contains('on');
    $$('#subj-chips .chip', v).forEach((c) => c.classList.toggle('on', on && c === b));
    inp.value = on ? b.dataset.subj : '';
    preview();
  });
  form.querySelector('input[name=subject]').addEventListener('input', (e) => { $$('#subj-chips .chip', v).forEach((c) => c.classList.toggle('on', c.dataset.subj === e.target.value)); });
  form.addEventListener('input', preview); form.addEventListener('change', preview);
  preview();
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = val('name').trim();
    if (!name) { $('#cr-err', v).textContent = 'Give the room a name.'; form.querySelector('input[name=name]').focus(); return; }
    const large = liveNow ? isLarge : val('size') === 'large';
    const lim = large ? maxLarge : maxSmall;
    const id = ex ? ex.id : C.randId(10);
    // only the edited fields go to a live room: saved copies of the rest would stop the session
    const edited = {
      name, subject: val('subject').trim(), desc: val('desc').trim(),
      visibility: val('vis') || 'private', cap: Math.max(2, Math.min(lim, +capN.value || 6)), large,
      inviteOnly: !!val('inviteOnly'), chatEnabled: !!val('chatEnabled'), slowMode: +val('slowMode') || 0,
      screenShare: val('screenShare'), whiteboard: 'hosts', polls: val('polls'),
    };
    const state = { ...(ex ? ex.state : {}), ...edited, hostUid: app.id.uid };
    const password = ex ? ex.password || '' : String(val('pw') || '');
    store.u.set('room:' + id, { ...(ex || {}), id, state, password, t: Date.now(), created: ex ? ex.created : Date.now() });
    if (app.room && app.room.id === id) { app.room.patch(edited); toast('Room updated.', 'ok'); location.hash = '#/room/' + id; return; }
    location.hash = joinLink({ roomId: id, name: state.name, pw: password, large: state.large });
  };
  if (ex) $('#del', v).onclick = async () => {
    if (!(await confirmBox('Delete this room?', 'It is removed from your list. If people are inside, it closes for everyone.', 'Delete', true))) return;
    if (app.room && app.room.id === ex.id) app.room.endForAll();
    store.u.del('room:' + ex.id);
    location.hash = '#/host';
  };
}

// ---------------------------------------------------------------- messages
export function messages(v, r) {
  const sel = r.parts[1];
  const roomHist = sel === 'room' ? r.parts[2] : null;
  const convs = () => {
    const un = store.u.get('unread', {});
    const set = new Map();
    for (const k of store.u.keys('dm:')) { const uid = k.slice(3); const l = store.u.get(k, []); const last = l[l.length - 1]; set.set(uid, last ? last.ts : 0); }
    for (const u of app.net.onlineUsers()) if (u.uid !== app.id.uid && !set.has(u.uid)) set.set(u.uid, 0);
    return [...set.entries()].map(([uid, ts]) => ({ uid, ts, c: app.net.contact(uid) || { uid, name: 'Student' }, un: un[uid] || 0 }))
      .sort((a, b) => b.ts - a.ts || (app.net.isOnline(app.net.users.get(b.uid)) ? 1 : 0) - (app.net.isOnline(app.net.users.get(a.uid)) ? 1 : 0));
  };
  v.innerHTML = `<div class="msgs ${sel ? 'has-sel' : ''}">
    <aside class="conv-list"><header><h2>Messages</h2></header><input id="cf" type="search" placeholder="Search people" aria-label="Search conversations"><div id="cl"></div>
      <h3 class="sub">Room chats</h3><div id="rl"></div></aside>
    <section class="conv" id="conv"></section></div>`;
  let filter = '';
  const drawList = () => {
    $('#cl', v).innerHTML = convs().filter((x) => !filter || x.c.name.toLowerCase().includes(filter)).map((x) => `<a class="conv-item ${x.uid === sel ? 'on' : ''}" href="#/messages/${esc(x.uid)}">${avatar(x.c, 36, app.net.isOnline(app.net.users.get(x.uid)) ? 'on' : '')}<span><b>${esc(x.c.name)}</b><small>${x.ts ? ago(x.ts) : 'Online now'}</small></span>${x.un ? `<em class="badge">${x.un}</em>` : ''}</a>`).join('') || '<p class="muted pad">No conversations yet.</p>';
    const rooms = store.u.keys('hist:').map((k) => ({ id: k.slice(5), h: store.u.get(k) })).filter((x) => x.h && x.h.msgs && x.h.msgs.length).sort((a, b) => b.h.t - a.h.t);
    $('#rl', v).innerHTML = rooms.map((x) => `<a class="conv-item ${x.id === roomHist ? 'on' : ''}" href="#/messages/room/${esc(x.id)}"><span class="av room-av">${ic('people')}</span><span><b># ${esc(x.h.name)}</b><small>${ago(x.h.t)}</small></span></a>`).join('') || '<p class="muted pad">Room chat history appears here after you join rooms.</p>';
  };
  $('#cf', v).oninput = (e) => { filter = e.target.value.toLowerCase(); drawList(); };
  drawList();
  const conv = $('#conv', v);
  const offs = [on(app.net, 'users', drawList)];
  if (roomHist) {
    const h = store.u.get('hist:' + roomHist) || { msgs: [], name: 'Room' };
    conv.innerHTML = `<header class="conv-h"><a class="icon-btn only-m" href="#/messages">${ic('back')}</a><span class="av room-av">${ic('people')}</span><div><b># ${esc(h.name)}</b><small>Saved on this device · ${h.msgs.length} messages</small></div>
      <span class="grow"></span>${app.room && app.room.id === roomHist ? `<a class="btn sm primary" href="#/room/${esc(roomHist)}">Open room</a>` : `<button class="btn sm ghost" id="clr">${ic('trash')} Clear history</button>`}</header>
      <div class="msg-scroll">${h.msgs.map((m) => msgBubble(m, m.from === app.id.uid)).join('')}</div>`;
    const clr = $('#clr', conv); if (clr) clr.onclick = async () => { if (await confirmBox('Clear this room chat history?', 'Only removes it from this device.', 'Clear', true)) { store.u.del('hist:' + roomHist); location.hash = '#/messages'; } };
    const sc = $('.msg-scroll', conv); sc.scrollTop = sc.scrollHeight;
  } else if (sel) {
    const uid = sel;
    const c = () => app.net.contact(uid) || { uid, name: 'Student' };
    app.net.markUnread(uid, 0);
    conv.innerHTML = `<header class="conv-h"><a class="icon-btn only-m" href="#/messages">${ic('back')}</a><a href="#/user/${esc(uid)}" class="row">${avatar(c(), 38)}<div><b>${esc(c().name)}</b><small id="cst"></small></div></a><span class="grow"></span>
      <button class="icon-btn" data-call-a aria-label="Voice call">${ic('phone')}</button><button class="icon-btn" data-call-v aria-label="Video call">${ic('cam')}</button></header>
      <div class="msg-scroll" id="ms" aria-live="polite"></div>
      <div class="typing" id="typ"></div>
      <form class="composer" id="cmp"><label class="icon-btn" title="Attach image (max 200 KB)">${ic('attach')}<input type="file" accept="image/*" hidden id="att"></label>
        <textarea id="mi" rows="1" placeholder="Message ${esc(c().name)}" maxlength="2000" aria-label="Message"></textarea><button class="icon-btn primary" aria-label="Send">${ic('send')}</button></form>`;
    const ms = $('#ms', conv);
    const drawMsgs = () => {
      const list = store.u.get('dm:' + uid, []);
      ms.innerHTML = list.length ? list.map((m) => msgBubble({ ...m, name: m.from === app.id.uid ? 'You' : c().name }, m.from === app.id.uid)).join('') : `<div class="empty">${avatar(c(), 64)}<p>Say hi to ${esc(c().name)}. Messages are end-to-end encrypted and delivered when both of you are online.</p></div>`;
      ms.scrollTop = ms.scrollHeight;
      const u = app.net.users.get(uid);
      $('#cst', conv).textContent = app.net.isOnline(u) ? (u.room && u.room.name ? 'Online · in ' + u.room.name : 'Online') : 'Offline · messages wait until they are online';
    };
    drawMsgs();
    const mi = $('#mi', conv);
    const send = async () => {
      const t = mi.value.trim(); if (!t) return;
      mi.value = ''; mi.style.height = '';
      await app.net.sendDM(uid, t); drawMsgs();
    };
    $('#cmp', conv).onsubmit = (e) => { e.preventDefault(); send(); };
    mi.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    let lastT = 0;
    mi.addEventListener('input', () => {
      mi.style.height = 'auto'; mi.style.height = Math.min(140, mi.scrollHeight) + 'px';
      if (Date.now() - lastT > 3000) { lastT = Date.now(); app.net.sendTo(uid, { type: 'typing' }); }
    });
    $('#att', conv).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const data = await shrinkImage(f, 640).catch(() => null);
      if (!data || data.length > 280000) { toast('Image too large for a direct message. Share files inside a room instead.', 'warn'); return; }
      await app.net.sendDM(uid, '', { kind: 'image', name: f.name, data }); drawMsgs();
    };
    conv.querySelector('[data-call-a]').onclick = () => startCall(uid, false);
    conv.querySelector('[data-call-v]').onclick = () => startCall(uid, true);
    let tt;
    offs.push(on(app.net, 'dm', (e) => { if (e.detail.from === uid) { app.net.markUnread(uid, 0); drawMsgs(); } drawList(); }));
    offs.push(on(app.net, 'dm-ack', (e) => { if (e.detail.uid === uid) drawMsgs(); }));
    offs.push(on(app.net, 'typing', (e) => { if (e.detail.from !== uid) return; $('#typ', conv).textContent = c().name + ' is typing…'; clearTimeout(tt); tt = setTimeout(() => { const el = $('#typ', conv); if (el) el.textContent = ''; }, 3500); }));
    offs.push(on(app.net, 'users', drawMsgs));
    setTimeout(() => mi.focus(), 50);
  } else {
    conv.innerHTML = `<div class="empty tall">${ic('chat')}<p>Choose a conversation, or message an online student.</p></div>`;
  }
  return cleanupAll([...offs, bindUserActions(v)]);
}
export function msgBubble(m, mine, { actions = '' } = {}) {
  if (m.deleted) return `<div class="msg ${mine ? 'mine' : ''} del"><div class="bubble"><i>Message deleted</i></div></div>`;
  const filter = (app.net && app.net.policy.wordFilter) || [];
  let att = '';
  if (m.att && m.att.kind === 'image' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.att.data)) att = `<img class="att-img" src="${m.att.data}" alt="${esc(m.att.name)}">`;
  if (m.file) att = `<button class="file-chip" data-file="${esc(m.file.id)}">${ic('file')}<span><b>${esc(m.file.name)}</b><small>${bytes(m.file.size)} · click to download</small></span></button>`;
  return `<div class="msg ${mine ? 'mine' : ''}${m.to ? ' private' : ''}" data-mid="${esc(m.id)}">
    ${mine ? '' : `<span class="who">${esc(m.name || '')}${m.to ? ' <em>(private to you)</em>' : ''}</span>`}
    ${mine && m.to ? `<span class="who"><em>Private message</em></span>` : ''}
    <div class="bubble">${m.text ? richText(m.text, filter) : ''}${att}</div>
    <span class="meta">${clock(m.ts)}${m.pending ? ' · waiting for delivery' : ''}${actions}</span></div>`;
}

// ---------------------------------------------------------------- notifications
export function notifications(v) {
  const draw = () => {
    const list = store.u.get('notifs', []).slice().reverse();
    v.innerHTML = `<div class="page narrow"><div class="hello"><h1>Notifications</h1><div class="row"><button class="btn sm" id="ra">Mark all read</button><button class="btn sm ghost" id="ca">Clear</button>
      ${'Notification' in window && Notification.permission !== 'granted' ? '<button class="btn sm primary" id="perm">Enable desktop alerts</button>' : ''}</div></div>
      <div class="card nlist">${list.length ? list.map((n) => `<a class="nitem ${n.read ? '' : 'unread'}" href="${esc(n.link || '#/notifications')}" data-id="${esc(n.id)}"><span class="nic k-${esc(n.kind)}">${ic({ dm: 'chat', invite: 'plus', call: 'phone', warn: 'flag', room: 'people' }[n.kind] || 'bell')}</span><span><b>${esc(n.title)}</b><small>${esc(n.body || '')}</small></span><time>${ago(n.ts)}</time></a>`).join('') : `<div class="empty">${ic('bell')}<p>No notifications yet.</p></div>`}</div></div>`;
    $('#ra', v).onclick = () => { store.u.set('notifs', store.u.get('notifs', []).map((n) => ({ ...n, read: true }))); draw(); refreshChrome(); };
    $('#ca', v).onclick = () => { store.u.set('notifs', []); draw(); refreshChrome(); };
    const p = $('#perm', v); if (p) p.onclick = () => Notification.requestPermission().then(draw);
    $$('.nitem', v).forEach((a) => a.addEventListener('click', () => { const l = store.u.get('notifs', []); const n = l.find((x) => x.id === a.dataset.id); if (n) { n.read = true; store.u.set('notifs', l); } }));
  };
  draw();
  return on(window, 'vsr-notifs', draw);
}

// ---------------------------------------------------------------- profile
export function profile(v) {
  const p = app.profile;
  v.innerHTML = `<div class="page narrow"><h1>Your profile</h1>
    <form id="pf" class="card form">
      <div class="photo-pick big"><label class="av-pick" title="Change photo"><input type="file" accept="image/*" hidden id="ph"><span id="ph-prev">${avatar({ uid: app.id.uid, ...p }, 96)}</span></label>
        <div><button type="button" class="btn sm ghost" id="rmph">Remove photo</button><p class="fine">Your student ID: <code>${esc(app.id.uid)}</code></p></div></div>
      <label class="fld"><span>Name</span><input name="name" required maxlength="40" value="${esc(p.name)}"></label>
      <label class="fld"><span>Course / college</span><input name="course" maxlength="60" value="${esc(p.course || '')}"></label>
      <label class="fld"><span>About you</span><textarea name="bio" maxlength="200" rows="3" placeholder="Subjects you like, exam you are preparing for…">${esc(p.bio || '')}</textarea></label>
      <label class="fld"><span>Status</span><select name="status">${['online', 'busy', 'away', 'invisible'].map((s) => `<option value="${s}" ${p.status === s ? 'selected' : ''}>${statusLabel(s)}</option>`).join('')}</select></label>
      <div class="row end"><button class="btn primary">Save profile</button></div>
    </form>
    <section class="card"><h2>Account</h2>
      <p class="muted">Your account lives on this device, protected by your password. Export it to keep a backup or to log in on another computer or phone.</p>
      <div class="row wrap"><button class="btn" id="exp">${ic('download')} Export account</button><button class="btn" id="cpw">${ic('lock')} Change password</button><button class="btn" id="lo">${ic('logout')} Log out</button><button class="btn danger ghost" id="rm">${ic('trash')} Remove account from this device</button></div>
    </section></div>`;
  let photo = p.photo || '';
  $('#ph', v).onchange = async (e) => { const f = e.target.files[0]; if (f) { photo = await shrinkImage(f); $('#ph-prev', v).innerHTML = avatar({ photo }, 96); } };
  $('#rmph', v).onclick = () => { photo = ''; $('#ph-prev', v).innerHTML = avatar({ uid: app.id.uid, name: p.name }, 96); };
  $('#pf', v).onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    Object.assign(app.profile, { name: String(f.get('name')).trim(), course: String(f.get('course')).trim(), bio: String(f.get('bio')).trim(), status: f.get('status'), photo });
    store.u.set('profile', app.profile);
    updateAccountCard(app.id.uid, app.profile.name, photo);
    app.net.setProfile(app.profile);
    if (app.room) app.room.sendMe();
    refreshChrome(); toast('Profile saved.', 'ok');
  };
  $('#exp', v).onclick = exportAccount;
  $('#lo', v).onclick = logout;
  $('#cpw', v).onclick = async () => {
    const pw = await promptBox('Change password', 'New password (min 6 characters)', { type: 'password' });
    if (!pw) return; if (pw.length < 6) { toast('Too short.', 'bad'); return; }
    const box = await C.lockWithPassword(app.id, pw);
    const acc = store.get('accounts', []); const a = acc.find((x) => x.uid === app.id.uid); a.box = box; store.set('accounts', acc);
    toast('Password changed. Export your account again so the backup uses it.', 'ok', 6000);
  };
  $('#rm', v).onclick = async () => {
    if (!(await confirmBox('Remove this account from this device?', 'Your chats and rooms saved on this device are deleted. Without an exported account file you cannot get this account back.', 'Remove', true))) return;
    store.set('accounts', store.get('accounts', []).filter((x) => x.uid !== app.id.uid));
    Object.keys(localStorage).filter((k) => k.startsWith('vsr:' + app.id.uid + ':')).forEach((k) => localStorage.removeItem(k));
    logout();
  };
}
export function userProfile(v, r) {
  const uid = r.parts[1];
  const draw = () => {
    const u = app.net.contact(uid);
    if (!u) { v.innerHTML = `<div class="page narrow"><div class="empty">${ic('user')}<p>This student is not online and has not been seen on this device.</p></div></div>`; return; }
    const online = app.net.isOnline(app.net.users.get(uid));
    const blocked = store.u.get('blocked', []).includes(uid);
    v.innerHTML = `<div class="page narrow"><div class="card profile-view">${avatar(u, 96, online ? 'on' : '')}
      <h1>${esc(u.name)}</h1><p class="muted">${esc(u.course || '')}</p>
      <p>${online ? (u.room && u.room.name ? `Online · in <b>${esc(u.room.name)}</b>` : esc(statusLabel(u.status))) : 'Offline · last seen ' + ago(u.seen || u.ts)}</p>
      ${u.bio ? `<p class="bio">${esc(u.bio)}</p>` : ''}
      <p class="fine">Student ID <code>${esc(uid)}</code></p>
      ${uid !== app.id.uid ? `<div class="row center wrap"><a class="btn primary" href="#/messages/${esc(uid)}">${ic('chat')} Message</a><button class="btn" data-call="${esc(uid)}">${ic('phone')} Call</button>
      ${app.room ? `<button class="btn" data-invite="${esc(uid)}">${ic('plus')} Invite to room</button>` : ''}
      <button class="btn ghost" id="blk">${blocked ? 'Unblock' : 'Block'}</button><button class="btn ghost danger" id="rep">${ic('flag')} Report</button></div>` : '<a class="btn" href="#/profile">Edit profile</a>'}
    </div></div>`;
    const blk = $('#blk', v);
    if (blk) blk.onclick = () => {
      const l = store.u.get('blocked', []);
      store.u.set('blocked', blocked ? l.filter((x) => x !== uid) : [...l, uid]);
      if (app.room) app.room.applyAudioRules();
      toast(blocked ? 'Unblocked.' : 'Blocked. You will not see their messages or hear them.', 'ok'); draw();
    };
    const rep = $('#rep', v);
    if (rep) rep.onclick = () => reportDialog(uid, u.name);
  };
  draw();
  return cleanupAll([on(app.net, 'users', draw), bindUserActions(v)]);
}
export async function reportDialog(uid, name, msgId) {
  modal(`<h2>Report ${esc(name)}</h2><p class="muted">Reports go to the room's host and moderators, and are sent encrypted to the Study Room administrator.</p>
    <label class="fld"><span>Reason</span><select id="rr"><option>Abusive or harassing language</option><option>Spam or advertising</option><option>Inappropriate video or screen share</option><option>Cheating / sharing exam answers</option><option>Impersonation</option><option>Other</option></select></label>
    <label class="fld"><span>Details (optional)</span><textarea id="rd" rows="3" maxlength="500"></textarea></label>
    <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn danger" id="rs">Send report</button></div>`, {
    onMount: (el, close) => {
      $('#rs', el).onclick = async () => {
        const reason = $('#rr', el).value + ($('#rd', el).value ? ': ' + $('#rd', el).value : '');
        if (app.room && app.room.members.has(uid)) app.room.reportUser(uid, reason, msgId, true);
        else await app.net.report({ uid, name, reason });
        close(); toast('Report sent. Thank you.', 'ok');
      };
    },
  });
}

// ---------------------------------------------------------------- settings
export function settings(v) {
  const s = store.settings();
  const desk = window.vinDesktop;
  v.innerHTML = `<div class="page narrow"><h1>Settings</h1>
    <section class="card form"><h2>Audio and video</h2>
      <div class="dev-test"><video id="pv" autoplay muted playsinline></video><div class="meter"><i id="lvl"></i></div></div>
      <label class="fld"><span>Microphone</span><select id="s-mic"></select></label>
      <label class="fld"><span>Camera</span><select id="s-cam"></select></label>
      <label class="fld"><span>Speaker / headphones</span><select id="s-spk"></select></label>
      <div class="row"><button class="btn sm" id="test">Test camera and mic</button><button class="btn sm ghost" id="tspk">Play test sound</button></div>
      <label class="chk"><input type="checkbox" id="s-ns" ${s.noiseSuppression ? 'checked' : ''}> Noise suppression</label>
      <label class="chk"><input type="checkbox" id="s-mirror" ${s.mirror ? 'checked' : ''}> Mirror my own video</label>
      <label class="chk"><input type="checkbox" id="s-jm" ${s.joinMuted ? 'checked' : ''}> Join rooms with microphone off</label>
      <label class="chk"><input type="checkbox" id="s-jc" ${s.joinCamOff ? 'checked' : ''}> Join rooms with camera off</label>
    </section>
    <section class="card form"><h2>Bandwidth</h2>
      <label class="chk"><input type="checkbox" id="s-low" ${s.lowBandwidth ? 'checked' : ''}> Low-bandwidth mode (smaller, slower video; good for mobile data)</label>
      <label class="chk"><input type="checkbox" id="s-ao" ${s.audioOnly ? 'checked' : ''}> Audio only (do not send or receive video)</label>
    </section>
    <section class="card form"><h2>Appearance and alerts</h2>
      <label class="fld"><span>Theme</span><select id="s-theme"><option value="auto">Follow system</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Light</option><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Dark</option></select></label>
      <label class="chk"><input type="checkbox" id="s-nd" ${s.notifyDesktop ? 'checked' : ''}> Desktop notifications when the app is in the background</label>
      <label class="chk"><input type="checkbox" id="s-snd" ${s.sounds ? 'checked' : ''}> Sounds (messages, joins, calls)</label>
      <label class="chk"><input type="checkbox" id="s-sc" ${s.shortcuts ? 'checked' : ''}> Keyboard shortcuts <button type="button" class="link" id="sch">(list)</button></label>
      ${desk ? `<label class="chk"><input type="checkbox" id="s-auto"> Start Study Room when I log in to Windows</label>
      <label class="chk"><input type="checkbox" id="s-tray"> Closing the window keeps Study Room running in the system tray</label>` : ''}
    </section>
    <section class="card form"><h2>Network (advanced)</h2>
      <p class="muted">Calls connect directly between devices. On strict college or mobile networks a TURN relay may be needed. Add one here if you have one (for example from a free TURN provider).</p>
      <label class="fld"><span>TURN URL</span><input id="t-url" placeholder="turn:turn.example.com:3478" value="${esc((s.turn[0] && s.turn[0].urls) || '')}"></label>
      <div class="two"><label class="fld"><span>Username</span><input id="t-user" value="${esc((s.turn[0] && s.turn[0].username) || '')}"></label><label class="fld"><span>Password</span><input id="t-cred" type="password" value="${esc((s.turn[0] && s.turn[0].credential) || '')}"></label></div>
    </section>
    <div class="row end"><button class="btn danger ghost" id="wipe">Clear all local data</button><button class="btn primary" id="save">Save settings</button></div></div>`;
  let stream, gone = false;
  const fill = async () => {
    const d = await Media.devices();
    if (gone) return;
    const opt = (list, cur, def) => `<option value="">${def}</option>` + list.map((x, i) => `<option value="${esc(x.deviceId)}" ${x.deviceId === cur ? 'selected' : ''}>${esc(x.label || def + ' ' + (i + 1))}</option>`).join('');
    $('#s-mic', v).innerHTML = opt(d.mic, s.mic, 'Default microphone');
    $('#s-cam', v).innerHTML = opt(d.cam, s.cam, 'Default camera');
    $('#s-spk', v).innerHTML = opt(d.speaker, s.speaker, 'Default speaker');
    if (!d.speaker.length) $('#s-spk', v).disabled = true;
  };
  fill();
  let raf, actx;
  const testBtn = $('#test', v);
  testBtn.onclick = async () => {
    try {
      stream && stream.getTracks().forEach((t) => t.stop());
      stream = null;
      if (testBtn.dataset.on) { testBtn.dataset.on = ''; testBtn.textContent = 'Test camera and mic'; $('#pv', v).srcObject = null; return; }
      testBtn.disabled = true;
      const got = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: $('#s-mic', v).value || undefined }, video: { deviceId: $('#s-cam', v).value || undefined } });
      if (gone) { got.getTracks().forEach((t) => t.stop()); return; } // left Settings meanwhile
      stream = got; testBtn.dataset.on = '1'; testBtn.textContent = 'Stop test';
      $('#pv', v).srcObject = stream; fill();
      actx = actx || new AudioContext();
      const an = actx.createAnalyser(); actx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const tick = () => { an.getByteTimeDomainData(buf); let m = 0; for (const b of buf) m = Math.max(m, Math.abs(b - 128)); const el = $('#lvl', v); if (!el) return; el.style.width = Math.min(100, m * 1.6) + '%'; raf = requestAnimationFrame(tick); };
      tick();
    } catch (e) { toast('Could not open camera/mic: ' + (e.name || e), 'bad'); }
    finally { testBtn.disabled = false; }
  };
  $('#tspk', v).onclick = async () => {
    const a = new Audio('data:audio/wav;base64,' + testTone());
    if ($('#s-spk', v).value && a.setSinkId) await a.setSinkId($('#s-spk', v).value).catch(() => {});
    a.play();
  };
  $('#sch', v).onclick = shortcutsHelp;
  if (desk) {
    desk.getSettings().then((d) => { $('#s-auto', v).checked = !!d.autoStart; $('#s-tray', v).checked = d.closeToTray !== false; });
  }
  $('#save', v).onclick = () => {
    const n = {
      ...s, mic: $('#s-mic', v).value, cam: $('#s-cam', v).value, speaker: $('#s-spk', v).value,
      noiseSuppression: $('#s-ns', v).checked, mirror: $('#s-mirror', v).checked, joinMuted: $('#s-jm', v).checked, joinCamOff: $('#s-jc', v).checked,
      lowBandwidth: $('#s-low', v).checked, audioOnly: $('#s-ao', v).checked, theme: $('#s-theme', v).value,
      notifyDesktop: $('#s-nd', v).checked, sounds: $('#s-snd', v).checked, shortcuts: $('#s-sc', v).checked,
      turn: $('#t-url', v).value.trim() ? [{ urls: $('#t-url', v).value.trim(), username: $('#t-user', v).value.trim(), credential: $('#t-cred', v).value }] : [],
    };
    store.saveSettings(n); applyTheme();
    if (n.notifyDesktop && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    if (desk) desk.setSettings({ autoStart: $('#s-auto', v).checked, closeToTray: $('#s-tray', v).checked });
    if (app.media) { Object.assign(app.media.s, n); app.media.applyProfile(); }
    if (app.media && n.audioOnly) app.media.setCam(false);
    if (app.room) { if (!!app.room.s.audioOnly !== n.audioOnly) app.room.bcast({ t: 'prefs', noVideo: n.audioOnly }); Object.assign(app.room.s, n); app.room.setSpeaker(n.speaker); app.room.applyBitrate(); }
    toast('Settings saved.', 'ok');
  };
  $('#wipe', v).onclick = async () => {
    if (!(await confirmBox('Clear all Study Room data on this device?', 'Every account, chat and room saved in this browser is deleted. Export your account first if you want to keep it.', 'Delete everything', true))) return;
    Object.keys(localStorage).filter((k) => k.startsWith('vsr:')).forEach((k) => localStorage.removeItem(k));
    sessionStorage.clear(); location.reload();
  };
  return () => { gone = true; cancelAnimationFrame(raf); stream && stream.getTracks().forEach((t) => t.stop()); actx && actx.close(); };
}
function testTone() {
  const sr = 8000, n = sr * 0.6, buf = new DataView(new ArrayBuffer(44 + n));
  const w = (o, s) => { for (let i = 0; i < s.length; i++) buf.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); buf.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
  buf.setUint32(24, sr, true); buf.setUint32(28, sr, true); buf.setUint16(32, 1, true); buf.setUint16(34, 8, true); w(36, 'data'); buf.setUint32(40, n, true);
  for (let i = 0; i < n; i++) buf.setUint8(44 + i, 128 + Math.round(60 * Math.sin((2 * Math.PI * 660 * i) / sr) * Math.min(1, (n - i) / 800)));
  let s = ''; const b = new Uint8Array(buf.buffer); for (const x of b) s += String.fromCharCode(x); return btoa(s);
}
export function shortcutsHelp() {
  modal(`<h2>Keyboard shortcuts</h2><table class="kbd-t">
    ${[['Ctrl + K', 'Search'], ['M', 'Mute / unmute microphone (in a room)'], ['V', 'Camera on / off'], ['S', 'Share screen / stop sharing'], ['H', 'Raise / lower hand'],
      ['C', 'Open chat panel'], ['P', 'Participants panel'], ['W', 'Whiteboard'], ['F', 'Full screen'], ['Ctrl + Shift + M', 'Mute from anywhere (desktop app)'], ['?', 'This help']]
      .map(([k, d]) => `<tr><td><kbd>${k}</kbd></td><td>${d}</td></tr>`).join('')}</table><div class="row end"><button class="btn primary" data-close>Close</button></div>`);
}

// ---------------------------------------------------------------- search
export function search(v, r) {
  const q = (r.parts[1] || '').trim();
  const ql = q.toLowerCase();
  const qi = $('#q'); if (qi) qi.value = q;
  if (!q) { v.innerHTML = `<div class="page"><div class="empty">${ic('search')}<p>Type in the search box to find rooms, students, messages and files.</p></div></div>`; return; }
  const has = (s) => String(s || '').toLowerCase().includes(ql);
  const rooms = app.net.publicRooms().filter((l) => has(l.name) || has(l.subject) || has(l.desc) || has(l.hostName));
  const mine = myRooms().filter((x) => has(x.state.name) || has(x.state.subject));
  const people = new Map();
  for (const u of app.net.onlineUsers()) if (has(u.name) || has(u.course) || u.uid.startsWith(ql)) people.set(u.uid, u);
  for (const u of Object.values(store.u.get('contacts', {}))) if (!people.has(u.uid) && (has(u.name) || has(u.course))) people.set(u.uid, u);
  people.delete(app.id.uid);
  const msgs = [], files = [];
  for (const k of store.u.keys('dm:')) {
    const uid = k.slice(3); const c = app.net.contact(uid) || { name: 'Student' };
    for (const m of store.u.get(k, [])) if (has(m.text)) msgs.push({ ...m, where: c.name, link: '#/messages/' + uid, name: m.from === app.id.uid ? 'You' : c.name });
  }
  for (const k of store.u.keys('hist:')) {
    const id = k.slice(5); const h = store.u.get(k); if (!h) continue;
    for (const m of h.msgs || []) {
      if (has(m.text)) msgs.push({ ...m, where: '# ' + h.name, link: '#/messages/room/' + id });
      if (m.file && has(m.file.name)) files.push({ ...m.file, where: h.name, link: app.room && app.room.id === id ? '#/room/' + id : '#/messages/room/' + id });
    }
  }
  if (app.room) for (const f of app.room.files.values()) if (has(f.name) && !files.find((x) => x.id === f.id)) files.push({ ...f, where: app.room.state.name, link: '#/room/' + app.room.id });
  msgs.sort((a, b) => b.ts - a.ts);
  const hl = (s) => esc(s).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`);
  v.innerHTML = `<div class="page"><h1>Results for “${esc(q)}”</h1>
    <section class="card"><h2>Rooms <span class="muted">${rooms.length + mine.length}</span></h2>${rooms.length || mine.length ? `<div class="rgrid">${rooms.map((l) => roomCard(l)).join('')}${mine.map((x) => roomCard({ ...x.state, id: x.id, count: 0 }, { mine: `<a class="btn sm primary" href="${esc(joinLink({ roomId: x.id, name: x.state.name, pw: x.password }))}">Open</a>` })).join('')}</div>` : '<p class="muted">No rooms.</p>'}</section>
    <section class="card"><h2>Students <span class="muted">${people.size}</span></h2>${people.size ? `<div class="ulist cols">${[...people.values()].map((u) => userRow(u)).join('')}</div>` : '<p class="muted">No students.</p>'}</section>
    <section class="card"><h2>Messages <span class="muted">${msgs.length}</span></h2>${msgs.length ? msgs.slice(0, 50).map((m) => `<a class="srch-msg" href="${esc(m.link)}"><b>${esc(m.name || '')}</b> <span class="muted">in ${esc(m.where)} · ${ago(m.ts)}</span><p>${hl(m.text.slice(0, 200))}</p></a>`).join('') : '<p class="muted">No messages (only chats saved on this device are searched).</p>'}</section>
    <section class="card"><h2>Files <span class="muted">${files.length}</span></h2>${files.length ? files.map((f) => `<a class="srch-msg" href="${esc(f.link)}">${ic('file')} <b>${hl(f.name)}</b> <span class="muted">${bytes(f.size)} · ${esc(f.where)}</span></a>`).join('') : '<p class="muted">No files.</p>'}</section></div>`;
  return bindUserActions(v);
}
