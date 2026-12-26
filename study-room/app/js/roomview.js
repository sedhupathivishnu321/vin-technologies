import * as store from './store.js';
import { Media } from './media.js';
import { HybridRoom } from './large.js';
import { Whiteboard } from './whiteboard.js';
import { Recorder } from './recorder.js';
import { liveDialog } from './live.js';
import { app, refreshChrome, route, joinLink } from './main.js';
import { msgBubble, inviteToRoom, inviteUrl, reportDialog, shortcutsHelp } from './views.js';
import { $, $$, setHtml, isPhone, esc, ic, avatar, ago, clock, dur, bytes, toast, modal, notify, beep, confirmBox, promptBox, downloadText, richText } from './util.js';

const EMOJI = ['👍', '👏', '😂', '❤️', '🎉', '😮', '🤔', '🙏', '💯', '✅'];
const ui = { panel: 'chat', stage: 'grid', pin: null, unread: 0, to: '' };

// ================================================================ pre-join
export async function prejoin(v, r) {
  const id = r.parts[1];
  if (!id || !/^[\w-]{4,60}$/.test(id)) { v.innerHTML = '<div class="page"><div class="empty"><p>Invalid room link.</p></div></div>'; return; }
  if (app.room && app.room.id === id && app.room.phase !== 'left') { location.hash = '#/room/' + id; return; }
  const q = r.q;
  const saved = store.u.get('room:' + id);
  const listing = app.net.listings.get(id);
  const official = (app.net.policy.officialGroups || []).find((g) => g.id === id);
  const name = (saved && saved.state.name) || (listing && listing.name) || (official && official.name) || q.get('n') || 'Study room';
  const needPw = listing && listing.pw && !q.get('k') && !(saved && saved.password);
  const auto = q.get('auto') === '1';
  const s = store.settings();
  let micOn = !s.joinMuted, camOn = !s.joinCamOff && !s.audioOnly && q.get('audio') !== '1';
  let gone = false, joining = null;

  if (app.room && app.room.phase !== 'left') {
    if (!(await confirmBox('Switch rooms?', 'You will leave “' + app.room.state.name + '”.', 'Leave and switch'))) { if (location.hash.includes(id)) history.back(); return; }
    if (app.room) await app.room.leave();
  } else if (app.room) await app.room.leave(); // still closing: wait for it
  if (route().parts[1] !== id) return; // went elsewhere meanwhile
  // The preview uses the same Media object as the call, so there is only ever one camera to switch off.
  if (!app.media) app.media = new Media(s);
  const media = app.media; media.s = s; media.stopAll(); media.facing = 'user';
  let stopPreview = () => {};
  const doJoin = async (pw) => {
    if (joining) return;
    joining = true; stopPreview();
    v.innerHTML = `<div class="page narrow"><div class="card connecting"><div class="spinner"></div><h2 id="cj-t">Connecting to “${esc(name)}”…</h2><p class="muted" id="cj-s">Finding the people in this room</p><button class="btn" id="cj-x">Cancel</button></div></div>`;
    let cancelled = false;
    $('#cj-x', v).onclick = () => { cancelled = true; location.hash = '#/'; };
    await Promise.all([media.setMic(micOn), media.setCam(camOn)]);
    if (cancelled || gone) { media.stopAll(); return; }
    const info = {
      id, name, password: pw || '', verifier: listing ? listing.pw : '',
      hostUid: (saved && saved.state.hostUid) || q.get('h') || (listing && listing.hostUid) || '',
      visibility: saved ? saved.state.visibility : (listing || official ? 'public' : 'private'),
      subject: (listing && listing.subject) || (official && official.subject) || '', desc: (official && official.desc) || '',
      cap: (listing && listing.cap) || (official && official.large !== false ? 200 : undefined) || undefined, inviteOnly: listing ? listing.inviteOnly : undefined,
      forceLarge: !!(official && official.large !== false && app.net.policy.allowLargeRooms !== false),
      large: !!((saved && saved.state.large) || (listing && listing.large) || q.get('L') === '1' ||
        (official && official.large !== false && app.net.policy.allowLargeRooms !== false && !(saved && saved.state.large === false))),
    };
    const room = new HybridRoom({ net: app.net, identity: app.id, info, settings: s, media });
    app.room = room; joining = room;
    wireRoomGlobal(room, q.get('calling'));
    room.addEventListener('phase', (e) => {
      const ph = e.detail;
      if (ph === 'in') { location.hash = '#/room/' + id; return; }
      const t = $('#cj-t', v), sub = $('#cj-s', v);
      if (!t) return;
      if (ph === 'waiting') { t.textContent = 'Waiting for the host to let you in…'; sub.textContent = 'The host has a waiting room switched on. Stay on this page.'; }
      if (ph === 'waiting-host') { t.textContent = 'Waiting for the host to start this room…'; sub.textContent = 'This room only admits invited people. You will join automatically once the host or someone who can admit you is inside.'; }
    });
    try { await room.join(); }
    catch (err) {
      joining = null;
      await room.leave(true, 'aborted');
      if (gone || err.message === 'cancelled') return;
      if (err.message === 'bad-password') { toast('Wrong room password.', 'bad'); prejoinForm(true); }
      else { v.innerHTML = `<div class="page narrow"><div class="card connecting"><h2>Could not connect</h2><p class="muted">The rendezvous network is unreachable. Check your internet connection and try again.</p><button class="btn primary" onclick="location.reload()">Retry</button></div></div>`; }
    }
  };
  const prejoinForm = (askPw) => {
    v.innerHTML = `<div class="page prejoin">
      <div class="pj-media card"><div class="pj-video">${avatar({ uid: app.id.uid, ...app.profile }, 96)}<video id="pjv" autoplay muted playsinline ></video></div>
        <div class="row center"><button class="ctl ${micOn ? '' : 'off'}" id="pj-mic" aria-pressed="${micOn}">${ic(micOn ? 'mic' : 'micoff')}</button><button class="ctl ${camOn ? '' : 'off'}" id="pj-cam" aria-pressed="${camOn}" aria-label="Camera">${ic(camOn ? 'cam' : 'camoff')}</button><button class="ctl" id="pj-flip" hidden aria-label="Switch front or back camera">${ic('flip')}</button></div>
        <div class="meter"><i id="pjl"></i></div><p class="fine center" id="pj-err"></p></div>
      <div class="pj-info"><span class="subj">${esc((listing && listing.subject) || (official && official.subject) || (saved && saved.state.subject) || 'Study room')}</span><h1>${esc(name)}</h1>
        <p class="muted">${listing ? `${listing.count}/${listing.cap} inside${listing.people && listing.people.length ? ': ' + esc(listing.people.join(', ')) : ''}` : saved ? 'Your room. It opens when you join.' : 'Private room'}</p>
        ${askPw || needPw ? `<label class="fld"><span>Room password</span><input id="pj-pw" type="password" autofocus></label>` : ''}
        <p class="fine">Joining as <b>${esc(app.profile.name)}</b>. Video and audio go directly between participants (encrypted), not through any server.</p>
        <div class="row"><button class="btn primary big" id="pj-go">Join now</button><a class="btn" href="#/">Cancel</a></div></div></div>`;
    const $p = (q) => $(q, v);
    const draw = () => {
      if (gone || joining || !$p('#pjv')) return;
      micOn = media.micWant; camOn = media.camWant;
      const btn = (el, on, a, b2) => { el.classList.toggle('off', !on); el.setAttribute('aria-pressed', on); setHtml(el, ic(on ? a : b2)); };
      btn($p('#pj-mic'), micOn, 'mic', 'micoff'); btn($p('#pj-cam'), camOn, 'cam', 'camoff');
      $p('#pj-flip').hidden = !(camOn && media.canFlip());
      const pv = $p('#pjv'), has = media.camOn && media.cam;
      const cur = pv.srcObject && pv.srcObject.getVideoTracks()[0];
      if (has ? cur !== media.cam : pv.srcObject) pv.srcObject = has ? new MediaStream([media.cam]) : null;
      pv.style.opacity = has ? 1 : 0;
      pv.classList.toggle('mirror', !!s.mirror && media.mirrored);
      $p('#pj-err').textContent = media.error ? media.error + '. You can still join and chat.' : '';
      meter(media.micOn ? media.mic : null);
    };
    let raf, ac, metered = null;
    const meter = (track) => {
      if (track === metered) return;
      metered = track; cancelAnimationFrame(raf);
      const bar = $p('#pjl'); if (bar) bar.style.width = '0';
      if (!track) return;
      try {
        ac = ac || new AudioContext(); const an = ac.createAnalyser(); ac.createMediaStreamSource(new MediaStream([track])).connect(an);
        const b = new Uint8Array(an.fftSize);
        const tick = () => { an.getByteTimeDomainData(b); let m = 0; for (const x of b) m = Math.max(m, Math.abs(x - 128)); if (!bar.isConnected) return; bar.style.width = Math.min(100, m * 1.6) + '%'; raf = requestAnimationFrame(tick); };
        tick();
      } catch (e) {}
    };
    media.addEventListener('change', draw);
    stopPreview = () => { media.removeEventListener('change', draw); cancelAnimationFrame(raf); if (ac) { ac.close().catch(() => {}); ac = null; } stopPreview = () => {}; };
    $p('#pj-mic').onclick = () => { media.error = ''; media.setMic(!media.micWant); };
    $p('#pj-cam').onclick = () => { media.error = ''; media.setCam(!media.camWant); };
    $p('#pj-flip').onclick = () => media.flipCamera();
    if (micOn || camOn) {
      media.micWant = micOn;
      (async () => { if (camOn) media.setCam(true); if (micOn) await media.setMic(true); })();
    }
    draw();
    $p('#pj-go').onclick = () => { const pwEl = $p('#pj-pw'); doJoin(pwEl ? pwEl.value : (q.get('k') || (saved && saved.password) || '')); };
    const pwEl = $p('#pj-pw'); if (pwEl) pwEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') $p('#pj-go').click(); });
  };
  if (auto && !needPw) doJoin(q.get('k') || (saved && saved.password) || '');
  else prejoinForm(false);
  return () => {
    gone = true; stopPreview();
    // Leaving this page before being let in cancels the join; once inside, the call keeps running.
    if (joining && joining.phase === 'in') return;
    if (joining && joining.leave) joining.leave(true, 'aborted'); else media.stopAll();
  };
}

// Handlers that must live as long as the room (independent of which page is visible).
function wireRoomGlobal(room, calling) {
  ui.panel = 'chat'; ui.stage = 'grid'; ui.pin = null; ui.unread = 0; ui.to = '';
  const name = (uid) => { const m = room.members.get(uid); return m ? m.prof.name : 'Someone'; };
  const onRoomPage = () => route().parts[0] === 'room';
  room.addEventListener('toast', (e) => toast(e.detail));
  room.addEventListener('joined', (e) => { beep('join'); if (!onRoomPage()) toast(e.detail.prof.name + ' joined ' + room.state.name); callbar(); });
  room.addEventListener('left', (e) => { if (e.detail.why === 'left' || e.detail.why === 'lost') beep('leave'); callbar(); });
  room.addEventListener('knock', (e) => {
    const k = e.detail; beep('alert');
    notify(k.prof.name + ' is waiting to join', room.state.name, { kind: 'room', link: '#/room/' + room.id, sound: false });
    toast(k.prof.name + ' wants to join', '', 20000, { label: 'Admit', run: () => room.admit(k.uid) });
  });
  room.addEventListener('hand', (e) => { if (room.canModerate()) { beep('hand'); toast(e.detail.prof.name + ' raised a hand ✋'); } });
  room.addEventListener('chat', (e) => {
    const m = e.detail;
    if (!m || m.from === room.me) return;
    if (store.u.get('blocked', []).includes(m.from)) return;
    if (!onRoomPage() || ui.panel !== 'chat' || document.hidden) {
      ui.unread++;
      notify((m.to ? 'Private: ' : '') + m.name + ' in ' + room.state.name, m.text ? m.text.slice(0, 100) : (m.file ? 'Shared ' + m.file.name : ''), { kind: 'room', link: '#/room/' + room.id, save: !!m.to, desktop: true });
      refreshChrome();
    }
  });
  room.addEventListener('poll-new', (e) => { if (ui.panel !== 'polls') toast('New poll: ' + e.detail.q, '', 8000, { label: 'Vote', run: () => { location.hash = '#/room/' + room.id; setPanel('polls'); } }); });
  room.addEventListener('rec-request', (e) => consentDialog(room, e.detail));
  room.addEventListener('rec-notice', (e) => toast(e.detail.by + ' is recording this session. Your video, voice and name are included.', 'warn', 12000));
  room.addEventListener('presenter', (e) => {
    const { uid, was } = e.detail, m = room.members.get(uid);
    if (uid === room.me) toast('You are the whiteboard presenter now. Open Board to draw; everyone sees it.', 'ok', 8000);
    else if (was === room.me || room.wbShow.on) toast((m ? m.prof.name : 'Someone else') + ' is the whiteboard presenter now.', '');
  });
  let myRole = null; room.addEventListener('phase', () => { if (room.phase !== 'in') myRole = null; });
  room.addEventListener('update', () => {
    if (room.phase !== 'in') { myRole = null; return; }
    const r = room.role(room.me); if (r === myRole) return;
    if (myRole === null) { myRole = r; return; }
    const up = r === 'host' || (r === 'mod' && myRole === 'student'); myRole = r;
    toast(r === 'host' ? 'You are the host now.' : r === 'mod' ? (up ? 'You are a co-host now.' : 'You are a co-host now. ' + (room.members.get(room.state.hostUid)?.prof.name || 'Someone else') + ' is the host.') : 'You are a regular participant now.', 'ok', 7000);
  });
  room.addEventListener('leaving', () => { if (app.live && app.live.room === room) app.live.stop(); if (app.recorder) { app.recorder.stop(); app.recorder = null; } });
  room.addEventListener('warn', (e) => {
    beep('alert');
    modal(`<h2>${ic('flag')} Warning from ${esc(e.detail.by)}</h2><p>${esc(e.detail.text || 'Please follow the room rules.')}</p><div class="row end"><button class="btn primary" data-close>OK</button></div>`);
  });
  room.addEventListener('ask-unmute', (e) => toast(e.detail.by + ' is asking you to unmute.', '', 15000, { label: 'Unmute', run: () => app.media.setMic(true) }));
  room.addEventListener('kicked', (e) => {
    modal(`<h2>You were ${e.detail.ban ? 'banned from' : 'removed from'} the room</h2><p>${esc(e.detail.reason || 'A host removed you.')}</p><div class="row end"><button class="btn primary" data-close>OK</button></div>`);
  });
  room.addEventListener('ended', (e) => toast(e.detail + ' ended the room for everyone.', 'warn', 6000));
  room.addEventListener('session', (e) => {
    const s = e.detail;
    toast(s === 'paused' ? 'The host paused the session. Audio is muted for everyone except hosts.' : s === 'live' ? 'Session is live.' : 'Session ' + s, s === 'paused' ? 'warn' : 'ok');
  });
  room.addEventListener('autoplay-blocked', () => toast('Click anywhere to enable call audio.', 'warn', 8000, { label: 'Enable audio', run: () => room.resumeAudio() }));
  room.addEventListener('file-ready', (e) => {
    const f = e.detail;
    if (f.wanted) saveBlob(f);
  });
  room.addEventListener('closed', (e) => {
    if (app.room === room) app.room = null;
    const why = e.detail;
    if (why === 'aborted') { callbar(); refreshChrome(); return; }
    const msgs = { denied: '', banned: 'You are banned from this room.', removed: 'You were removed from the room.', ended: 'The room has ended.' };
    if (msgs[why]) toast(msgs[why], 'warn', 6000);
    callbar();
    const rt = route();
    if ((rt.parts[0] === 'room' || rt.parts[0] === 'join') && rt.parts[1] === room.id) location.hash = '#/';
    refreshChrome();
  });
  room.addEventListener('phase', (e) => {
    if (String(e.detail).startsWith('denied:')) {
      const why = e.detail.split(':')[1];
      toast({ banned: 'You are banned from this room.', removed: 'You were removed recently and cannot rejoin yet.', full: 'This room is full.', locked: 'The host has locked this room.', rejected: 'The host did not admit you.' }[why] || 'Could not join.', 'bad', 7000);
    }
  });
  room.addEventListener('stats', () => refreshChrome());
  if (calling) {
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (!app.room || app.room !== room) { clearInterval(iv); return; }
      if (room.members.has(calling)) { clearInterval(iv); return; }
      if (Date.now() - t0 > 40000) {
        clearInterval(iv);
        app.net.sendTo(calling, { type: 'call-cancel', id: '' });
        toast('No answer. You can stay in the room or leave.', 'warn', 8000);
      }
    }, 2000);
  }
}
function saveBlob(f) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f.blob); a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function consentDialog(room, { by, kind }) {
  beep('alert');
  const live = kind === 'live';
  modal(`<h2>${ic(live ? 'live' : 'rec', 'red')} ${live ? 'YouTube live request' : 'Recording request'}</h2><p><b>${esc(by)}</b> ${live ? 'wants to broadcast this session live on YouTube. People outside this room may watch it, and YouTube keeps a copy.' : 'wants to include you.'}</p>
    <p class="muted">If you decline, you stay in the room but your video and voice are left out${live ? ' of the broadcast' : ' of the recording'}.</p>
    <div class="row end"><button class="btn" id="cn-no">${live ? 'Leave me out' : "Don't record me"}</button><button class="btn primary" id="cn-ok">I agree</button></div>`, {
    dismiss: false,
    onMount: (el, close) => {
      const over = () => { off(); close(); };
      const evs = ['rec-off', 'rec-request', 'closed'];
      const off = () => evs.forEach((n) => room.removeEventListener(n, over));
      evs.forEach((n) => room.addEventListener(n, over)); // stopped, replaced or left: nothing to answer any more
      $('#cn-ok', el).onclick = () => { over(); room.setConsent(true); };
      $('#cn-no', el).onclick = () => { over(); room.setConsent(false); };
    },
  });
}

// ================================================================ call bar (when browsing other pages)
export function callbar() {
  const el = $('#callbar'); if (!el) return;
  const room = app.room;
  if (!room || room.phase !== 'in' || route().parts[0] === 'room') { el.innerHTML = ''; return; }
  if (!setHtml(el, `<div class="callbar"><span class="live-dot"></span><b>${esc(room.state.name)}</b><span class="muted">${room.members.size} inside${ui.unread ? ' · ' + ui.unread + ' new messages' : ''}</span><span class="grow"></span>
    <button class="ctl sm ${app.media.micOn ? '' : 'off'}" id="cb-mic" aria-label="Toggle microphone">${ic(app.media.micOn ? 'mic' : 'micoff')}</button>
    <button class="ctl sm ${app.media.camWant ? '' : 'off'}" id="cb-cam" aria-label="Toggle camera">${ic(app.media.camWant ? 'cam' : 'camoff')}</button>
    <a class="btn sm primary" href="#/room/${esc(room.id)}">Return to room</a><button class="btn sm danger" id="cb-leave">Leave</button></div>`)) return;
  $('#cb-mic', el).onclick = () => { app.media.setMic(!app.media.micOn).then(callbar); };
  $('#cb-cam', el).onclick = () => { toggleCam(room).then(callbar); };
  $('#cb-leave', el).onclick = () => room.leave();
}

// One place that decides about the camera button (room page, call bar, keyboard).
async function toggleCam(room) {
  const md = app.media;
  if (md.camWant) return md.setCam(false); // off is always allowed, also while the camera is still starting
  if (room.state.videoOff[room.me]) { toast('A host has turned off your camera.', 'warn'); return false; }
  if (room.s.audioOnly) { toast('Audio-only mode is on (Settings).', 'warn'); return false; }
  const ok = await md.setCam(true);
  if (!ok) toast(md.error || 'Camera unavailable.', 'bad');
  return ok;
}

// ================================================================ room page
export function roomPage(v, r) {
  const room = app.room;
  const id = r.parts[1];
  if (!room || room.id !== id || room.phase === 'left') {
    v.innerHTML = `<div class="page narrow"><div class="empty">${ic('people')}<p>You are not in this room right now.</p><a class="btn primary" href="#/join/${esc(id || '')}">Join</a></div></div>`;
    return;
  }
  if (room.phase !== 'in') { location.hash = '#/join/' + id; return; }
  ui.unread = 0;
  v.innerHTML = `<div class="room" id="room">
    <header class="rm-top" id="rm-top"></header>
    <div class="rm-body">
      <section class="stage" id="stage"><div class="gmain" id="gmain" hidden></div><div class="grid" id="grid"></div><div class="wb-wrap" id="wbw" hidden></div><div class="react-layer" id="rl" aria-hidden="true"></div></section>
      <aside class="panel" id="panel">
        <div class="ptabs" role="tablist">
          ${[['chat', 'chat', 'Chat'], ['people', 'people', 'People'], ['files', 'file', 'Files'], ['polls', 'poll', 'Polls'], ['host', 'crown', 'Host']].map(([k, i, l]) => `<button role="tab" data-panel="${k}" class="${k === 'host' ? 'mod-only' : ''}" aria-label="${l}">${ic(i)}<span>${l}</span><em class="badge" hidden></em></button>`).join('')}
          <button class="icon-btn sm only-m" id="pclose" aria-label="Close panel">${ic('x')}</button>
        </div>
        <div class="pbody" id="pbody"></div>
      </aside>
    </div>
    <footer class="controls" id="controls"></footer>
    <div class="fs-scrim" id="fscrim" hidden></div>
    <div class="fsheet" id="fsheet" role="dialog" aria-label="Features" aria-hidden="true">
      <button class="fs-handle" id="fshandle" aria-label="Close features"></button>
      <div class="fs-emo" id="fsemo">${EMOJI.slice(0, 8).map((e) => `<button data-emoji="${e}" aria-label="React ${e}">${e}</button>`).join('')}</div>
      <div class="fs-grid" id="fsgrid"></div>
    </div>
  </div>`;
  const tiles = new Map();
  let wb = null;

  // ---------------------------------------------------------- header
  let gone = false; // set when this page is closed; late events must not touch it
  const drawTop = () => {
    if (gone) return;
    const st = room.state;
    const live = st.session === 'live' || st.session === 'paused';
    if (!setHtml($('#rm-top', v), `<a class="icon-btn only-m" href="#/" aria-label="Back to dashboard (call keeps running)">${ic('back')}</a><div class="rt-l"><h1>${esc(st.name)}</h1><span class="muted">${esc(st.subject || '')}</span></div>
      <div class="rt-badges">
        ${st.visibility === 'public' ? `<span class="tag">${ic('globe')} Public</span>` : `<span class="tag">${ic('lock')} Private</span>`}
        ${st.large ? '<span class="tag">Large meeting</span>' : ''}${st.locked ? '<span class="tag bad">Locked</span>' : ''}${st.inviteOnly ? '<span class="tag">Waiting room</span>' : ''}
        ${live ? `<span class="tag live" id="timer"></span>` : ''}
        ${st.recording ? `<span class="tag rec">● ${st.recording.kind === 'live' ? 'LIVE ON YOUTUBE' : 'REC'}</span>` : ''}
        <span class="tag">${ic('people')} ${room.members.size}/${st.cap}</span>
        <span class="q q-${room.quality || 'good'}" title="Connection quality">${ic('wifi')} ${esc(room.quality && room.quality !== 'good' ? room.quality : '')}</span>
      </div>
      <div class="rt-r"><button class="btn sm" id="inv" aria-label="Invite">${ic('invite')}<span class="lbl">Invite</span></button><span class="role-chip">${esc({ host: 'Host', mod: 'Co-host', student: room.canModerate() ? 'Acting host' : 'Student' }[room.role(room.me)])}</span></div>`)) return;
    tickTimer();
    $('#inv', v).onclick = () => inviteDialog(room);
  };
  const tickTimer = () => {
    const t = $('#timer', v); if (!t) return;
    const st = room.state, paused = st.session === 'paused';
    t.textContent = (paused ? 'Paused ' : 'Session ') + dur((paused && st.pausedAt ? st.pausedAt : Date.now()) - st.sessionStart);
  };
  const timerIv = setInterval(tickTimer, 1000);

  // ---------------------------------------------------------- video tiles
  const tileFor = (uid) => {
    let t = tiles.get(uid);
    if (t) return t;
    const el = document.createElement('div');
    el.className = 'tile'; el.dataset.uid = uid; el.tabIndex = 0;
    el.innerHTML = `<div class="tile-av"></div><video autoplay playsinline muted disablepictureinpicture></video><div class="tile-bar"><span class="tn"></span><span class="ti"></span></div><span class="tq"></span><span class="thand" hidden>✋</span><button class="tpin" aria-label="Pin as main video">${ic('pin')}</button>`;
    // Double-tap (touch) or double-click (mouse) pins this video as the main one; works on phones,
    // where browsers would otherwise zoom, because tiles use touch-action: manipulation.
    let lastTap = 0, lastX = 0, lastY = 0;
    el.addEventListener('pointerup', (e) => {
      if (e.target.closest('.tpin')) return;
      const now = Date.now();
      if (now - lastTap < 350 && Math.abs(e.clientX - lastX) < 40 && Math.abs(e.clientY - lastY) < 40) { lastTap = 0; togglePin(room, uid); }
      else { lastTap = now; lastX = e.clientX; lastY = e.clientY; }
    });
    el.querySelector('.tpin').addEventListener('click', (e) => { e.stopPropagation(); togglePin(room, uid); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') togglePin(room, uid); });
    t = { el, video: el.querySelector('video'), av: el.querySelector('.tile-av'), name: el.querySelector('.tn'), icons: el.querySelector('.ti'), q: el.querySelector('.tq'), hand: el.querySelector('.thand') };
    tiles.set(uid, t);
    return t;
  };
  const setVideo = (video, stream) => { if (video.srcObject !== stream) { video.srcObject = stream || null; if (stream) video.play().catch(() => {}); } };
  const syncTiles = () => {
    const grid = $('#grid', v); if (gone || !grid) return;
    const s = room.s;
    const order = [...room.members.values()].sort((a, b) => (a.uid === room.me ? -1 : b.uid === room.me ? 1 : a.joinedAt - b.joinedAt));
    const items = [];
    // screen shares become their own tiles (the presenter is shown first, big)
    for (const m of order) {
      const me = m.uid === room.me;
      const scr = me ? null : room.streamOf(m.uid, 'screen');
      if (me ? app.media.screen && room.canShare(room.me) : m.screen && room.canShare(m.uid) && (scr || room.large)) {
        items.push({ key: 'scr:' + m.uid, m, screen: true, stream: scr });
      }
    }
    if (room.large) {
      // large meeting: spotlight, then the cameras this viewer picked (auto-filled), then me
      const spot = room.state.spotlight;
      if (spot && room.members.has(spot) && spot !== room.me) items.push({ key: spot, m: room.members.get(spot), spot: true });
      const pin = ui.pin && !ui.pin.startsWith('scr:') && ui.pin !== spot && ui.pin !== room.me && room.members.get(ui.pin);
      if (pin) items.push({ key: pin.uid, m: pin, pinned: true });
      for (const u of room.tileUids()) items.push({ key: u, m: room.members.get(u) });
      items.push({ key: room.me, m: room.members.get(room.me) });
    } else for (const m of order) items.push({ key: m.uid, m });
    const keys = new Set(items.map((i) => i.key));
    for (const [k, t] of tiles) if (!keys.has(k)) { setVideo(t.video, null); t.el.remove(); tiles.delete(k); }
    if (ui.pin && !keys.has(ui.pin)) ui.pin = null; // pinned person left
    const focus = ui.pin && keys.has(ui.pin) ? ui.pin : (items.find((i) => i.screen) || items.find((i) => i.spot))?.key;
    const gmain = $('#gmain', v);
    const useMain = !!focus && ui.stage !== 'wb' && items.length > 1;
    gmain.hidden = !useMain;
    grid.className = 'grid' + (useMain || ui.stage === 'wb' ? ' strip' : '');
    const n = useMain || ui.stage === 'wb' ? 1 : items.length;
    let cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
    if (isPhone(640)) cols = Math.min(cols, n === 2 ? 1 : 2);
    grid.style.setProperty('--cols', cols);
    for (const it of items) {
      const t = tileFor(it.key);
      const m = it.m, me = m.uid === room.me, p = room.peers.get(m.uid);
      const camS = me ? null : room.streamOf(m.uid, 'cam');
      t.el.classList.toggle('big', useMain && it.key === focus);
      t.el.classList.toggle('pinned', it.key === ui.pin);
      t.el.querySelector('.tpin').setAttribute('aria-label', it.key === ui.pin ? 'Unpin' : 'Pin as main video');
      t.el.classList.toggle('screen', !!it.screen);
      t.el.classList.toggle('me', me);
      let stream = null;
      if (it.screen) {
        if (me) { t._ms = t._ms && t._ms.getVideoTracks()[0] === app.media.screen ? t._ms : new MediaStream([app.media.screen]); stream = t._ms; }
        else stream = it.stream;
      } else if (me) {
        if (app.media.camOn && app.media.cam && !room.state.videoOff[me ? room.me : m.uid]) { t._ms = t._ms && t._ms.getVideoTracks()[0] === app.media.cam ? t._ms : new MediaStream([app.media.cam]); stream = t._ms; }
      } else if (m.cam && !room.state.videoOff[m.uid] && camS && !s.audioOnly && !store.u.get('blocked', []).includes(m.uid)) stream = camS;
      t.el.classList.toggle('pending', room.large && !me && !stream && (it.screen || m.cam));
      setVideo(t.video, stream);
      t.video.classList.toggle('mirror', me && !it.screen && s.mirror && app.media.mirrored);
      t.video.hidden = !stream;
      const photo = m.prof.photo || (app.net.users.get(m.uid) || {}).photo || '';
      if (t.avKey !== photo + m.prof.name) { t.av.innerHTML = avatar({ uid: m.uid, ...m.prof, photo }, 72); t.avKey = photo + m.prof.name; }
      const role = room.role(m.uid);
      t.name.innerHTML = (it.screen ? ic('screen') + ' ' + ((me ? app.media.screenAudio : m.sa) ? '🔊 ' : '') : '') + '<b class="nm">' + esc(me ? (it.screen ? 'Your screen' : 'You') : m.prof.name + (it.screen ? "'s screen" : '')) + '</b>' + (role !== 'student' && !it.screen ? ` <em class="rb ${role}">${role === 'host' ? 'Host' : 'Co-host'}</em>` : '');
      const hm = room.state.hardMuted[m.uid];
      const micOn = me ? app.media.micOn : m.mic;
      t.icons.innerHTML = it.screen ? '' : (micOn && !hm ? '' : `<span class="mi-off" title="${hm ? 'Muted by host' : 'Muted'}">${ic('micoff')}</span>`) + (room.state.recording && room.state.recording.kind === 'live' && m.consent === false ? '<span title="Not recorded" class="nr">NR</span>' : '');
      t.hand.hidden = !m.hand || it.screen;
      let pq = p && p.net ? p.net.q : '', title = p && p.net && p.net.rtt != null ? `RTT ${p.net.rtt} ms · loss ${p.net.loss}%${p.net.relay ? ' · via relay' : ''}` : pq;
      if (room.large && !me) {
        const inc = room.incoming.get(m.uid + (it.screen ? ':s' : ':h')) || room.incoming.get(m.uid + (it.screen ? ':s' : ':v'));
        pq = inc ? inc.edge.q || 'connecting' : (it.screen || m.cam ? 'connecting' : '');
        title = inc ? `Relayed via ${room.members.get(inc.edge.peer)?.prof.name || 'peer'}${inc.edge.rtt != null ? ' · RTT ' + inc.edge.rtt + ' ms' : ''}` : 'Connecting through the relay tree…';
      }
      t.q.className = 'tq ' + (me ? '' : 'q-' + pq);
      t.q.title = title;
      const box = useMain && it.key === focus ? gmain : grid;
      if (t.el.parentNode !== box) box.appendChild(t.el);
    }
    // keep DOM order in the strip / grid
    const rest = items.filter((it) => !(useMain && it.key === focus));
    rest.forEach((it, i) => { const el = tiles.get(it.key).el; if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null); });
  };
  const onResize = () => syncTiles();
  window.addEventListener('resize', onResize);
  const onSpeaking = (e) => { for (const [k, t] of tiles) t.el.classList.toggle('speaking', e.detail.has(k)); };

  // ---------------------------------------------------------- controls
  const drawControls = () => {
    if (gone) return;
    const m = room.members.get(room.me) || {};
    const st = room.state;
    const priv = room.canModerate();
    const canShare = room.canShare(room.me);
    const reactOpen = $('#emo', v) && !$('#emo', v).hidden;
    const fresh = setHtml($('#controls', v), `
      <div class="c-l"><span class="clock" id="clk"></span></div>
      <div class="c-m">
        ${room.large && !room.isSpeaker(room.me) ? `<button class="ctl off" data-c="ask" title="Only speakers can talk in a large meeting">${ic('micoff')}<span>Ask to speak</span></button>` : `<button class="ctl ${app.media.micOn ? '' : 'off'}" data-c="mic" title="Microphone (M)" aria-pressed="${app.media.micOn}">${ic(app.media.micOn ? 'mic' : 'micoff')}<span>${app.media.micOn ? 'Mute' : 'Unmute'}</span></button>`}
        <button class="ctl ${app.media.camWant ? '' : 'off'}" data-c="cam" title="${app.media.camWant ? 'Turn camera off (V)' : 'Turn camera on (V)'}" aria-pressed="${app.media.camWant}">${ic(app.media.camWant ? 'cam' : 'camoff')}<span>${app.media.camWant ? 'Stop video' : 'Start video'}</span></button>
        ${app.media.camOn && app.media.canFlip() ? `<button class="ctl" data-c="flip" title="Switch front / back camera" aria-label="Switch front or back camera">${ic('flip')}<span>Flip</span></button>` : ''}
        <button class="ctl m-extra ${app.media.screen ? 'act' : ''}" data-c="screen" title="${canShare ? 'Share screen (S)' : 'The host has limited screen sharing'}" ${canShare ? '' : 'disabled'}>${ic('screen')}<span>${app.media.screen ? 'Stop share' : 'Share'}</span></button>
        <button class="ctl m-extra ${m.hand ? 'act' : ''}" data-c="hand" title="Raise hand (H)">${ic('hand')}<span>${m.hand ? 'Lower' : 'Hand'}</span></button>
        <div class="pop-wrap m-extra"><button class="ctl" data-c="react" title="Reactions">${ic('smile')}<span>React</span></button><div class="pop" id="emo" hidden>${EMOJI.map((e) => `<button data-emoji="${e}">${e}</button>`).join('')}<button data-emoji="👏" class="wide">Applause 👏👏</button></div></div>
        <button class="ctl m-extra ${ui.stage === 'wb' ? 'act' : ''}" data-c="wb" title="Whiteboard (W)">${ic('board')}<span>Board</span></button>
        ${priv && app.net.policy.allowRecording ? `<button class="ctl m-extra ${app.recorder ? 'rec' : ''}" data-c="rec" title="Record this session to your computer">${ic(app.recorder ? 'stop' : 'rec')}<span>${app.recorder ? 'Stop rec' : 'Record'}</span></button>
        <button class="ctl m-extra ${app.live ? 'rec' : ''}" data-c="live" title="Broadcast this room on YouTube">${ic('live')}<span>${app.live ? 'On air' : 'YouTube'}</span></button>` : ''}
        <button class="ctl m-extra" data-c="more" title="More">${ic('more')}<span>More</span></button>
        <button class="ctl m-only" data-c="features" aria-label="Features" aria-expanded="${sheetOpen()}">${ic('apps')}<span>Features</span>${ui.unread ? `<em class="badge">${ui.unread}</em>` : ''}</button>
        <button class="ctl leave" data-c="leave" title="Leave">${ic('leave')}<span>Leave</span></button>
      </div>
      <div class="c-r m-extra">${['chat', 'people'].map((k) => `<button class="icon-btn ${ui.panel === k && !$('#panel', v).classList.contains('hide') ? 'on' : ''}" data-panel="${k}" aria-label="${k}">${ic(k === 'chat' ? 'chat' : 'people')}</button>`).join('')}</div>`);
    if (fresh) { $('#clk', v).textContent = clock(Date.now()); if (reactOpen) $('#emo', v).hidden = false; }
    if (sheetOpen()) drawSheet();
  };
  // ---------------------------------------------------------- phones: slide-up features sheet
  const sheet = () => $('#fsheet', v);
  const sheetOpen = () => !!(sheet() && sheet().classList.contains('open'));
  const drawSheet = () => {
    const g = $('#fsgrid', v); if (!g) return;
    const m = room.members.get(room.me) || {}, priv = room.canModerate(), canShare = room.canShare(room.me);
    const it = (attr, key, icon, label, on, extra = '') => `<button class="fs-it ${on ? 'on' : ''}" ${attr}="${key}" ${extra}>${ic(icon)}<span>${label}</span></button>`;
    g.innerHTML = [
      it('data-fp', 'chat', 'chat', 'Chat' + (ui.unread ? ` (${ui.unread})` : ''), false),
      it('data-fp', 'people', 'people', 'People', false),
      it('data-fp', 'files', 'file', 'Files', false),
      it('data-fp', 'polls', 'poll', 'Polls', false),
      priv ? it('data-fp', 'host', 'crown', 'Host', false) : '',
      it('data-fc', 'screen', 'screen', app.media.screen ? 'Stop share' : 'Share screen', !!app.media.screen, canShare ? '' : 'disabled'),
      it('data-fc', 'hand', 'hand', m.hand ? 'Lower hand' : 'Raise hand', !!m.hand),
      it('data-fc', 'wb', 'board', 'Whiteboard', ui.stage === 'wb'),
      priv && app.net.policy.allowRecording ? it('data-fc', 'rec', app.recorder ? 'stop' : 'rec', app.recorder ? 'Stop rec' : 'Record', !!app.recorder) + it('data-fc', 'live', 'live', app.live ? 'On air' : 'YouTube live', !!app.live) : '',
      it('data-fc', 'invite', 'invite', 'Invite', false),
      it('data-fc', 'more', 'gear', 'Settings', false),
    ].join('');
  };
  const openSheet = () => { drawSheet(); sheet().classList.add('open'); sheet().setAttribute('aria-hidden', 'false'); $('#fscrim', v).hidden = false; const b = $('#controls [data-c="features"]', v); if (b) b.setAttribute('aria-expanded', 'true'); };
  const closeSheet = () => { if (!sheet()) return; sheet().classList.remove('open'); sheet().style.transform = ''; sheet().setAttribute('aria-hidden', 'true'); $('#fscrim', v).hidden = true; const b = $('#controls [data-c="features"]', v); if (b) b.setAttribute('aria-expanded', 'false'); };
  $('#fscrim', v).addEventListener('click', closeSheet);
  $('#fshandle', v).addEventListener('click', closeSheet);
  sheet().addEventListener('click', async (e) => {
    const fp = e.target.closest('[data-fp]'), fc = e.target.closest('[data-fc]'), em = e.target.closest('[data-emoji]');
    if (em) { room.react(em.dataset.emoji); closeSheet(); return; }
    if (fp) { closeSheet(); setPanel(fp.dataset.fp); return; }
    if (fc) {
      closeSheet();
      if (fc.dataset.fc === 'invite') { inviteDialog(room); return; }
      const hidden = $(`#controls [data-c="${fc.dataset.fc}"]`, v);
      if (hidden) hidden.click();
    }
  });
  // swipe up on the call bar opens the sheet; swipe the sheet down to close it
  let y0 = null;
  $('#controls', v).addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  $('#controls', v).addEventListener('touchend', (e) => { if (y0 != null && y0 - e.changedTouches[0].clientY > 40 && isPhone()) openSheet(); y0 = null; });
  let sy = null;
  sheet().addEventListener('touchstart', (e) => { sy = e.touches[0].clientY; }, { passive: true });
  sheet().addEventListener('touchmove', (e) => { if (sy == null) return; const dy = Math.max(0, e.touches[0].clientY - sy); sheet().style.transform = dy ? `translateY(${dy}px)` : ''; }, { passive: true });
  sheet().addEventListener('touchend', (e) => { if (sy == null) return; const dy = e.changedTouches[0].clientY - sy; sy = null; sheet().style.transform = ''; if (dy > 60) closeSheet(); });
  const clkIv = setInterval(() => { const c = $('#clk', v); if (c) c.textContent = clock(Date.now()); }, 10000);
  $('#controls', v).addEventListener('click', async (e) => {
    const pb = e.target.closest('[data-panel]');
    if (pb) { setPanel(pb.dataset.panel); return; }
    const b = e.target.closest('[data-c]');
    const em = e.target.closest('[data-emoji]');
    if (em) { if (em.classList.contains('wide')) { room.react('👏'); setTimeout(() => room.react('👏'), 250); setTimeout(() => room.react('👏'), 500); } else room.react(em.dataset.emoji); $('#emo', v).hidden = true; return; }
    if (!b) return;
    const c = b.dataset.c;
    if (c === 'mic') {
      const hm = room.state.hardMuted[room.me];
      if (!app.media.micOn && hm && (hm < 0 || hm > Date.now())) { toast('A host has muted you. Raise your hand to ask to speak.', 'warn'); return; }
      if (!app.media.micOn && room.state.session === 'paused' && !room.canModerate()) toast('Session is paused: others will not hear you until the host resumes.', 'warn');
      await app.media.setMic(!app.media.micOn);
      if (app.media.error && !app.media.audio) toast(app.media.error, 'bad');
    }
    if (c === 'cam') {
      await toggleCam(room);
    }
    if (c === 'flip') {
      b.disabled = true;
      const ok = await app.media.flipCamera();
      b.disabled = false; // the button may still be the same element
      toast(ok ? (app.media.facing === 'environment' ? 'Back camera on.' : 'Front camera on.') : 'Could not switch camera on this device.', ok ? '' : 'warn', 2000);
    }
    if (c === 'screen') {
      if (app.media.screen) app.media.stopScreen();
      else {
        const r = await app.media.startScreen();
        if (!r.ok && r.cancelled) return;
        if (!r.ok) toast('Screen sharing was cancelled or is not supported here.', 'warn');
        else if (r.audio) toast('Sharing your screen with sound. Others hear the video and your microphone.', 'ok', 6000);
        else toast(window.vinDesktop ? 'Sharing without sound. To share a video\'s sound, stop and share again: choose "Entire screen" and switch on "Also share system audio".' : 'Sharing without sound. To share a video\'s sound, stop and share again: choose a Chrome/Edge tab and tick "Share tab audio" (or "Share system audio" for the entire screen).', 'warn', 9000);
      }
    }
    if (c === 'hand') room.setHand(!(room.members.get(room.me) || {}).hand);
    if (c === 'features') { if (sheetOpen()) closeSheet(); else openSheet(); return; }
    if (c === 'ask') { room.setHand(true); toast('Hand raised. The host can allow you to speak.', 'ok'); }
    if (c === 'react') { const p = $('#emo', v); p.hidden = !p.hidden; return; }
    if (c === 'wb') { const on = ui.stage !== 'wb'; setStage(on ? 'wb' : 'grid'); room.wbOpenAll(on); } // the presenter opens / closes it for everyone
    if (c === 'rec') await toggleRecording(room);
    if (c === 'live') { if (app.recorder) toast('Stop the recording first. YouTube keeps its own copy of a broadcast.', 'warn'); else liveDialog(app, room); }
    if (c === 'more') moreMenu(room);
    if (c === 'leave') leaveDialog(room);
    drawControls();
  });

  // ---------------------------------------------------------- stage
  const setStage = (s) => {
    ui.stage = s;
    const w = $('#wbw', v);
    w.hidden = s !== 'wb';
    if (s === 'wb' && !wb) wb = new Whiteboard(w, room, { esc });
    syncTiles(); drawControls();
  };
  // ---------------------------------------------------------- panel
  const setPanel = (k) => {
    if (k === 'host' && !room.canModerate()) k = 'chat';
    const panel = $('#panel', v);
    if (ui.panel === k && !panel.classList.contains('hide') && isPhone()) panel.classList.add('hide');
    else panel.classList.remove('hide');
    ui.panel = k;
    if (k === 'chat') ui.unread = 0;
    $$('.ptabs [data-panel]', v).forEach((b) => b.classList.toggle('on', b.dataset.panel === k));
    drawPanel(); drawControls();
  };
  setPanel.ext = true;
  roomPage.setPanel = setPanel;
  const drawPanel = () => {
    if (gone) return;
    const pb = $('#pbody', v); if (!pb) return;
    $$('.mod-only', v).forEach((x) => { x.hidden = !room.canModerate(); });
    const bd = $('.ptabs [data-panel="chat"] .badge', v); if (bd) { bd.hidden = !ui.unread || ui.panel === 'chat'; bd.textContent = ui.unread; }
    const pp = $('.ptabs [data-panel="people"] .badge', v); if (pp) { const n = room.knocks.size + [...room.members.values()].filter((m) => m.hand).length; pp.hidden = !n || !room.canModerate(); pp.textContent = n; }
    if (ui.panel === 'chat') return drawChat(pb);
    if (ui.panel === 'people') return drawPeople(pb);
    if (ui.panel === 'files') return drawFiles(pb);
    if (ui.panel === 'polls') { // keep an answer that is picked but not sent yet when others vote
      const picked = $$('.poll input:checked', pb).map((x) => x.name + '=' + x.value);
      drawPolls(pb);
      const names = new Set(picked.map((x) => x.split('=')[0]));
      for (const x of $$('.poll input:not(:disabled)', pb)) if (names.has(x.name)) x.checked = picked.includes(x.name + '=' + x.value);
      return;
    }
    if (ui.panel === 'host') return drawHost(pb);
  };
  // chat
  let chatFilter = '';
  const drawChat = (pb) => {
    const why = room.chatBlocked();
    const others = [...room.members.values()].filter((m) => m.uid !== room.me);
    const first = !pb.querySelector('.chat');
    if (!pb.querySelector('.chat')) {
      pb._html = null;
      pb.innerHTML = `<div class="chat"><div class="chat-tools"><input id="csearch" type="search" placeholder="Search chat" aria-label="Search chat"></div><div class="msg-scroll" id="cmsgs" aria-live="polite"></div><div class="typing" id="ctyp"></div>
        <div class="chat-note" id="cnote"></div>
        <form class="composer" id="ccmp"><select id="cto" aria-label="Send to"></select><label class="icon-btn" title="Share a file">${ic('attach')}<input type="file" hidden id="cfile"></label>
        <textarea id="cin" rows="1" maxlength="2000" placeholder="Message everyone" aria-label="Chat message"></textarea><button class="icon-btn primary" aria-label="Send">${ic('send')}</button></form></div>`;
      const cin = $('#cin', pb);
      const send = () => {
        const t = cin.value; if (!t.trim()) return;
        const err = room.sendChat(t, ui.to || null);
        if (err && err !== 'empty') { toast(err, 'warn'); return; }
        cin.value = ''; cin.style.height = '';
      };
      $('#ccmp', pb).onsubmit = (e) => { e.preventDefault(); send(); };
      cin.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
      cin.addEventListener('input', () => { cin.style.height = 'auto'; cin.style.height = Math.min(120, cin.scrollHeight) + 'px'; room.typing(); });
      $('#cto', pb).onchange = (e) => { ui.to = e.target.value; cin.placeholder = ui.to ? 'Private message to ' + (room.members.get(ui.to)?.prof.name || '') : 'Message everyone'; };
      $('#cfile', pb).onchange = (e) => { const f = e.target.files[0]; if (!f) return; const err = room.shareFile(f); if (err) toast(err, 'warn'); e.target.value = ''; };
      $('#csearch', pb).oninput = (e) => { chatFilter = e.target.value.toLowerCase(); drawChat(pb); };
      $('#cmsgs', pb).addEventListener('click', onMsgAction);
    }
    const sel = $('#cto', pb);
    if (ui.to && !room.members.has(ui.to)) ui.to = '';
    setHtml(sel, `<option value="">Everyone</option>` + others.map((m) => `<option value="${esc(m.uid)}" ${ui.to === m.uid ? 'selected' : ''}>${esc(m.prof.name)} (private)</option>`).join(''));
    sel.value = ui.to;
    const blocked = store.u.get('blocked', []);
    const list = room.chat.filter((m) => !blocked.includes(m.from) && (!chatFilter || (m.text || '').toLowerCase().includes(chatFilter) || (m.name || '').toLowerCase().includes(chatFilter) || (m.file && m.file.name.toLowerCase().includes(chatFilter))));
    const box = $('#cmsgs', pb);
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const priv = room.canModerate();
    const newMsgs = setHtml(box, list.length ? list.map((m) => {
      const mine = m.from === room.me;
      const acts = m.deleted ? '' : `<span class="macts">${mine || priv ? `<button data-del="${esc(m.id)}" title="Delete">${ic('trash')}</button>` : ''}${!mine ? `<button data-pm="${esc(m.from)}" title="Reply privately">${ic('chat')}</button><button data-rep="${esc(m.from)}" data-mid2="${esc(m.id)}" title="Report">${ic('flag')}</button>` : ''}</span>`;
      return msgBubble(m, mine, { actions: acts });
    }).join('') : `<div class="empty">${ic('chat')}<p>${chatFilter ? 'No matching messages.' : 'No messages yet. Say hello!'}</p></div>`);
    if (newMsgs && (atBottom || first)) box.scrollTop = box.scrollHeight;
    $('#cnote', pb).textContent = why && why !== 'empty' ? why : room.state.slowMode ? 'Slow mode: one message every ' + room.state.slowMode + ' s' : '';
    $('#cin', pb).disabled = !room.state.chatEnabled && !room.canModerate();
  };
  const onMsgAction = (e) => {
    const d = e.target.closest('[data-del]'); if (d) { room.deleteMessage(d.dataset.del); return; }
    const pm = e.target.closest('[data-pm]'); if (pm) { ui.to = pm.dataset.pm; drawChat($('#pbody', v)); $('#cto', v).value = ui.to; $('#cto', v).dispatchEvent(new Event('change')); $('#cin', v).focus(); return; }
    const rp = e.target.closest('[data-rep]'); if (rp) { const m = room.members.get(rp.dataset.rep); reportDialog(rp.dataset.rep, m ? m.prof.name : 'Student', rp.dataset.mid2); return; }
    const f = e.target.closest('[data-file]'); if (f) downloadFile(room, f.dataset.file);
  };
  let typT;
  const onTyping = (e) => { const el = $('#ctyp', v); if (!el) return; const m = room.members.get(e.detail); el.textContent = (m ? m.prof.name : 'Someone') + ' is typing…'; clearTimeout(typT); typT = setTimeout(() => { if ($('#ctyp', v)) $('#ctyp', v).textContent = ''; }, 3000); };

  // people
  let peopleQ = '';
  const drawPeople = (pb) => {
    const priv = room.canModerate();
    const L = room.large;
    const all = [...room.members.values()];
    const members = L && peopleQ ? all.filter((m) => m.prof.name.toLowerCase().includes(peopleQ)) : all;
    const hands = members.filter((m) => m.hand).sort((a, b) => a.handAt - b.handAt);
    const roleOrder = { host: 0, mod: 1, student: 2 };
    members.sort((a, b) => roleOrder[room.role(a.uid)] - roleOrder[room.role(b.uid)] || a.prof.name.localeCompare(b.prof.name));
    setHtml(pb, `<div class="people">
      ${priv && room.knocks.size ? `<section><h3>Waiting to join (${room.knocks.size})</h3>${[...room.knocks.values()].map((k) => `<div class="prow">${avatar({ uid: k.uid, ...k.prof }, 32)}<b>${esc(k.prof.name)}</b><span class="grow"></span><button class="btn sm primary" data-admit="${esc(k.uid)}">Admit</button><button class="btn sm" data-reject="${esc(k.uid)}">Reject</button></div>`).join('')}
        ${room.knocks.size > 1 ? `<button class="btn sm block" data-admit-all>Admit all</button>` : ''}</section>` : ''}
      ${hands.length ? `<section><h3>Raised hands</h3>${hands.map((m, i) => `<div class="prow"><span class="num">${i + 1}</span>${avatar({ uid: m.uid, ...m.prof }, 28)}<b>${esc(m.prof.name)}</b><span class="grow"></span>${L && priv && !room.isSpeaker(m.uid) ? `<button class="btn sm primary" data-speak="${esc(m.uid)}">Allow to speak</button>` : ''}${priv || m.uid === room.me ? `<button class="btn sm" data-lower="${esc(m.uid)}">Lower</button>` : ''}</div>`).join('')}</section>` : ''}
      ${L ? `<section class="large-info"><p class="fine">Large meeting: you watch up to <b>${room.maxTiles()}</b> cameras (${room.watch.size} picked). Tap <b>Watch</b> on anyone with a camera on. Speakers: ${[...room.members.keys()].filter((u) => room.isSpeaker(u)).length}.</p>
        <input type="search" id="pq" placeholder="Search ${all.length} people" value="${esc(peopleQ)}" aria-label="Search people"></section>` : ''}
      <section><h3>In the room (${all.length}/${room.state.cap})</h3>
        ${members.slice(0, L ? 150 : 999).map((m) => {
          const role = room.role(m.uid), me = m.uid === room.me, p = room.peers.get(m.uid);
          const hm = room.state.hardMuted[m.uid];
          const st = me ? 'you' : L ? (room.isSpeaker(m.uid) ? 'speaker' : 'listener') : p ? (p.pc.connectionState === 'connected' ? (p.net.q || 'good') : p.pc.connectionState) : 'connecting';
          const watching = room.watch && room.watch.has(m.uid);
          return `<div class="prow" data-uid="${esc(m.uid)}">${avatar({ uid: m.uid, ...m.prof }, 32, me || (p && p.pc.connectionState === 'connected') ? 'on' : '')}
            <span class="pn"><b>${esc(m.prof.name)}${me ? ' (you)' : ''}</b><small>${role !== 'student' ? `<em class="rb ${role}">${role === 'host' ? 'Host' : 'Co-host'}</em> ` : ''}${m.uid === room.presenterUid() && room.wbShow.on ? 'presenting board · ' : ''}${esc(st)}${hm ? ' · muted by host' : ''}${room.state.recording && room.state.recording.kind === 'live' ? (m.consent === true ? ' · in the broadcast' : m.consent === false ? ' · not in the broadcast' : ' · consent pending') : ''}</small></span>
            <span class="pi">${(me ? app.media.micOn : m.mic) && !hm ? ic('mic') : ic('micoff', 'dim')}${(me ? app.media.camOn : m.cam) ? ic('cam') : ic('camoff', 'dim')}${m.hand ? '✋' : ''}</span>
            ${L && !me && m.cam ? `<button class="btn sm ${watching ? 'primary' : 'ghost'}" data-watch="${esc(m.uid)}" aria-pressed="${watching}">${watching ? 'Watching' : 'Watch'}</button>` : ''}
            ${me ? '' : `<button class="icon-btn sm" data-pmenu="${esc(m.uid)}" aria-label="Actions for ${esc(m.prof.name)}">${ic('more')}</button>`}</div>`;
        }).join('')}
        ${L && members.length > 150 ? `<p class="fine">Showing 150 of ${members.length}. Search to find someone.</p>` : ''}
      </section>
      <div class="row wrap"><button class="btn sm" data-inv>${ic('plus')} Invite students</button><button class="btn sm ghost" data-copy-link>${ic('link')} Copy invite link</button></div>
      ${priv ? `<div class="row wrap"><button class="btn sm" data-muteall>${ic('micoff')} Mute all</button><button class="btn sm ghost" data-unmuteall>Allow everyone to unmute</button></div>` : ''}
    </div>`);
  };
  // files
  const drawFiles = (pb) => {
    const files = [...room.files.values()].sort((a, b) => b.ts - a.ts);
    setHtml(pb, `<div class="files"><label class="btn primary block">${ic('attach')} Share notes, PDF, image…<input type="file" hidden id="ffile" multiple></label>
      <p class="fine">Files go directly to each person who downloads them (up to ${app.net.policy.maxFileMB} MB). They are available while someone who has the file is in the room.</p>
      <input id="fsearch" type="search" placeholder="Search files" aria-label="Search files">
      <div id="flist">${files.length ? files.map((f) => `<div class="frow" data-f="${esc(f.id)}">${ic('file')}<span class="fn"><b>${esc(f.name)}</b><small>${bytes(f.size)} · ${esc(f.fromName || room.members.get(f.from)?.prof.name || '')} · ${ago(f.ts)}${f.progress != null ? ` · <b>${f.progress}%</b>` : f.blob ? ' · ready' : ''}</small>${f.progress != null ? `<progress max="100" value="${f.progress}"></progress>` : ''}</span>
        <button class="icon-btn sm" data-dl="${esc(f.id)}" aria-label="Download">${ic('download')}</button>${f.from === room.me || room.canModerate() ? `<button class="icon-btn sm" data-fdel="${esc(f.id)}" aria-label="Remove">${ic('trash')}</button>` : ''}</div>`).join('') : `<div class="empty">${ic('file')}<p>No files shared yet.</p></div>`}</div></div>`);
    $('#ffile', pb).onchange = (e) => { for (const f of e.target.files) { const err = room.shareFile(f); if (err) { toast(err, 'warn'); break; } } };
    $('#fsearch', pb).oninput = (e) => { const q = e.target.value.toLowerCase(); $$('.frow', pb).forEach((r) => { r.hidden = !r.querySelector('b').textContent.toLowerCase().includes(q); }); };
  };
  // polls
  const drawPolls = (pb) => {
    const polls = [...room.polls.values()].sort((a, b) => b.ts - a.ts);
    const canCreate = room.state.polls === 'all' || room.canModerate();
    setHtml(pb, `<div class="polls">${canCreate ? `<button class="btn primary block" data-newpoll>${ic('poll')} New poll or quiz</button>` : '<p class="fine">Only the host and co-hosts can create polls in this room.</p>'}
      ${polls.length ? polls.map((pl) => {
        const votes = Object.entries(pl.votes); const total = votes.length;
        const counts = pl.options.map((_, i) => votes.filter(([, c]) => c.includes(i)).length);
        const mine = pl.votes[room.me] || [];
        const showRes = mine.length || pl.closed || pl.by === room.me;
        const canAdmin = pl.by === room.me || room.canModerate();
        return `<article class="poll" data-poll="${esc(pl.id)}"><header><b>${esc(pl.q)}</b><small>${pl.quiz ? 'Quiz · ' : ''}${pl.multi ? 'Choose any · ' : ''}${total} vote${total === 1 ? '' : 's'}${pl.closed ? ' · closed' : ''} · by ${esc(room.members.get(pl.by)?.prof.name || 'someone')}</small></header>
          ${pl.options.map((o, i) => {
            const pct = total ? Math.round((counts[i] / total) * 100) : 0;
            const right = pl.quiz && pl.closed && pl.correct.includes(i);
            return `<label class="popt ${showRes ? 'res' : ''} ${right ? 'right' : ''} ${mine.includes(i) ? 'mine' : ''}"><input type="${pl.multi ? 'checkbox' : 'radio'}" name="p-${esc(pl.id)}" value="${i}" ${mine.includes(i) ? 'checked' : ''} ${pl.closed ? 'disabled' : ''}><span class="ptxt">${esc(o)}${right ? ' ✓' : ''}</span>${showRes ? `<span class="pbar" style="width:${pct}%"></span><span class="ppct">${pct}% (${counts[i]})</span>` : ''}</label>`;
          }).join('')}
          ${showRes && !pl.anon && canAdmin ? `<details><summary>Who voted</summary>${votes.map(([u, c]) => `<div class="fine">${esc(room.members.get(u)?.prof.name || u.slice(0, 6))}: ${c.map((i) => esc(pl.options[i])).join(', ')}</div>`).join('')}</details>` : ''}
          <div class="row">${pl.closed ? '' : `<button class="btn sm primary" data-vote="${esc(pl.id)}">${mine.length ? 'Change vote' : 'Vote'}</button>`}${canAdmin && !pl.closed ? `<button class="btn sm" data-pclose="${esc(pl.id)}">${pl.quiz ? 'Close and reveal answer' : 'Close poll'}</button>` : ''}${canAdmin ? `<button class="btn sm ghost" data-pdel="${esc(pl.id)}">Delete</button>` : ''}</div></article>`;
      }).join('') : `<div class="empty">${ic('poll')}<p>No polls yet.</p></div>`}</div>`);
  };
  // host tab
  const drawHost = (pb) => {
    if (!room.canModerate()) { pb._html = null; pb.innerHTML = '<p class="pad muted">Host tools are for the host and co-hosts.</p>'; return; }
    const st = room.state, isHost = room.isHost();
    const a = room.analytics();
    setHtml(pb, `<div class="hostp">
      <section><h3>Session</h3><div class="row wrap">
        ${st.session !== 'live' ? `<button class="btn sm primary" data-sess="live">${ic('play')} ${st.session === 'paused' ? 'Resume' : 'Start session'}</button>` : `<button class="btn sm" data-sess="paused">${ic('pause')} Pause</button>`}
        <button class="btn sm danger" data-endall>${ic('stop')} End for everyone</button></div>
        <p class="fine">${st.session === 'idle' ? 'Starting a session begins the attendance timer.' : st.session === 'paused' ? 'Paused: only the host and co-hosts can be heard.' : 'Live for ' + dur(Date.now() - st.sessionStart)}</p></section>
      <section><h3>Access</h3>
        <label class="sw"><input type="checkbox" data-st="locked" ${st.locked ? 'checked' : ''}><span>Lock room (no one new can join)</span></label>
        <label class="sw"><input type="checkbox" data-st="inviteOnly" ${st.inviteOnly ? 'checked' : ''} ${isHost ? '' : 'disabled'}><span>Waiting room: admit people one by one</span></label>
        ${isHost ? `<a class="btn sm ghost" href="#/create?edit=${esc(room.id)}">Edit name, subject, capacity…</a>` : ''}</section>
      ${st.large ? `<section><h3>Speakers (large meeting)</h3>
        <p class="fine">Only the host, co-hosts and these people can talk or present. Others raise a hand.</p>
        ${st.speakers.length ? st.speakers.map((u) => `<div class="prow"><b>${esc(room.members.get(u)?.prof.name || u.slice(0, 8))}</b><span class="grow"></span><button class="btn sm" data-unspeak="${esc(u)}">Remove</button></div>`).join('') : '<p class="fine">No extra speakers yet.</p>'}
        ${st.spotlight ? `<div class="prow">${ic('star')}<b>Spotlight: ${esc(room.members.get(st.spotlight)?.prof.name || '')}</b><span class="grow"></span><button class="btn sm" data-unspot>Clear</button></div>` : '<p class="fine">Spotlight someone from People → ⋯ to show their camera big for everyone.</p>'}</section>` : ''}
      <section><h3>Chat</h3>
        <label class="sw"><input type="checkbox" data-st="chatEnabled" ${st.chatEnabled ? 'checked' : ''}><span>Students can chat</span></label>
        <label class="fld inline"><span>Slow mode</span><select data-st="slowMode">${[0, 5, 10, 30, 60].map((s) => `<option value="${s}" ${st.slowMode === s ? 'selected' : ''}>${s ? s + ' s' : 'Off'}</option>`).join('')}</select></label></section>
      ${isHost ? `<section><h3>Host and co-hosts</h3>
        ${[...room.members.values()].filter((m) => room.role(m.uid) === 'mod').map((m) => `<div class="prow"><b>${esc(m.prof.name)}${m.uid === room.me ? ' (you)' : ''}</b><em class="rb mod">Co-host</em><span class="grow"></span>${st.mods.includes(m.uid) && m.uid !== room.me ? `<button class="btn sm" data-unmod="${esc(m.uid)}">Remove</button>` : ''}</div>`).join('')}
        ${people(room, (m) => m.uid !== room.me && m.uid !== st.hostUid).length ? `<label class="fld"><span>Choose a person</span><select data-pick="role">${people(room, (m) => m.uid !== room.me && m.uid !== st.hostUid).map((m) => `<option value="${esc(m.uid)}" ${ui.rolePick === m.uid ? 'selected' : ''}>${esc(m.prof.name)}</option>`).join('')}</select></label>
        <div class="row wrap"><button class="btn sm primary" data-mkmod>${ic('shield')} Make co-host</button><button class="btn sm" data-mkhost>${ic('crown')} Make host</button></div>
        <p class="fine">Co-hosts can admit, mute, remove and record. Only the host can choose co-hosts or a new host.</p>` : '<p class="fine">When others join, you can make them co-host or host here.</p>'}</section>` : ''}
      <section><h3>Whiteboard</h3><label class="fld"><span>Presenter</span><select data-pick="presenter">${people(room).map((m) => `<option value="${esc(m.uid)}" ${m.uid === room.presenterUid() ? 'selected' : ''}>${esc(m.prof.name)}${m.uid === room.me ? ' (you)' : ''}</option>`).join('')}</select></label>
        <p class="fine">Everyone sees the board. Only the presenter can draw on it.</p></section>
      <section><h3>Permissions</h3>
        ${[['screenShare', 'Screen sharing'], ['polls', 'Creating polls']].map(([k, l]) => `<label class="fld inline"><span>${l}</span><select data-st="${k}"><option value="all" ${st[k] === 'all' ? 'selected' : ''}>Everyone</option><option value="hosts" ${st[k] === 'hosts' ? 'selected' : ''}>Host &amp; co-hosts</option></select></label>`).join('')}
        <div class="row wrap"><button class="btn sm" data-muteall>${ic('micoff')} Mute all</button><button class="btn sm ghost" data-unmuteall>Allow unmute</button></div></section>
      <section><h3>Analytics</h3><div class="stats3"><div><b>${a.count}</b><small>now</small></div><div><b>${a.peak}</b><small>peak</small></div><div><b>${dur(a.duration)}</b><small>duration</small></div></div>
        <a class="btn sm ghost" href="#/host">Open host dashboard (attendance, CSV)</a></section>
      ${st.bans.length ? `<section><h3>Banned (${st.bans.length})</h3>${st.bans.map((u) => `<div class="prow"><code>${esc(u.slice(0, 10))}</code><span class="grow"></span><button class="btn sm" data-unban="${esc(u)}">Unban</button></div>`).join('')}</section>` : ''}
      ${room.reports && room.reports.length ? `<section><h3>Reports (${room.reports.length})</h3>${room.reports.slice().reverse().map((r) => `<div class="report"><b>${esc(r.name || r.uid)}</b> reported by ${esc(r.byName)}<p>${esc(r.reason)}</p><small>${ago(r.at)}</small>${room.members.has(r.uid) ? `<div class="row"><button class="btn sm" data-pmenu="${esc(r.uid)}">Take action</button></div>` : ''}</div>`).join('')}</section>` : ''}
    </div>`);
  };
  $('#panel', v).addEventListener('change', (e) => {
    const k = e.target.dataset && e.target.dataset.pick;
    if (k === 'role') ui.rolePick = e.target.value;
    if (k === 'presenter') { room.setPresenter(e.target.value); toast((e.target.value === room.me ? 'You' : room.members.get(e.target.value)?.prof.name || '') + ' can draw on the whiteboard now.', 'ok'); }
  });
  // panel actions (delegated)
  $('#panel', v).addEventListener('click', async (e) => {
    const t = (s) => e.target.closest(s);
    let b;
    if ((b = t('[data-panel]'))) { setPanel(b.dataset.panel); return; }
    if (t('#pclose')) { $('#panel', v).classList.add('hide'); drawControls(); return; }
    if ((b = t('[data-admit]'))) room.admit(b.dataset.admit);
    else if (t('[data-admit-all]')) [...room.knocks.keys()].forEach((u) => room.admit(u));
    else if ((b = t('[data-reject]'))) room.reject(b.dataset.reject);
    else if ((b = t('[data-lower]'))) room.lowerHand(b.dataset.lower);
    else if ((b = t('[data-watch]'))) { const err = room.setWatch(b.dataset.watch, !room.watch.has(b.dataset.watch)); if (err) toast(err, 'warn'); }
    else if ((b = t('[data-speak]'))) { const err = room.setSpeakerRole(b.dataset.speak, true); if (err) toast(err, 'warn'); else room.lowerHand(b.dataset.speak); }
    else if ((b = t('[data-unspeak]'))) room.setSpeakerRole(b.dataset.unspeak, false);
    else if (t('[data-unspot]')) room.setSpotlight('');
    else if ((b = t('[data-pmenu]'))) memberMenu(room, b.dataset.pmenu, b);
    else if (t('[data-inv]')) inviteDialog(room);
    else if (t('[data-copy-link]')) copyInvite(room);
    else if (t('[data-muteall]')) { room.muteAll(); toast('Everyone except hosts is muted.', 'ok'); }
    else if (t('[data-unmuteall]')) { room.unmuteAll(); toast('Everyone may unmute now.', 'ok'); }
    else if ((b = t('[data-unmod]'))) room.setMod(b.dataset.unmod, false);
    else if (t('[data-mkmod]')) { const u = $('[data-pick=role]', v).value; if (room.role(u) === 'mod') toast('Already a co-host.', ''); else { room.setMod(u, true); toast((room.members.get(u)?.prof.name || '') + ' is a co-host now.', 'ok'); } }
    else if (t('[data-mkhost]')) makeHost(room, $('[data-pick=role]', v).value);
    else if ((b = t('[data-dl]'))) downloadFile(room, b.dataset.dl);
    else if ((b = t('[data-fdel]'))) room.deleteFile(b.dataset.fdel);
    else if (t('[data-newpoll]')) pollDialog(room);
    else if ((b = t('[data-vote]'))) {
      const id = b.dataset.vote;
      const ch = $$(`input[name="p-${CSS.escape(id)}"]:checked`, v).map((x) => +x.value);
      if (!ch.length) { toast('Pick an option first.', 'warn'); return; }
      room.vote(id, ch);
    }
    else if ((b = t('[data-pclose]'))) room.closePoll(b.dataset.pclose);
    else if ((b = t('[data-pdel]'))) room.deletePoll(b.dataset.pdel);
    else if ((b = t('[data-sess]'))) room.setSession(b.dataset.sess);
    else if (t('[data-endall]')) { if (await confirmBox('End the room for everyone?', 'All participants are disconnected.', 'End room', true)) room.endForAll(); }
    else if ((b = t('[data-unban]'))) room.unban(b.dataset.unban);
    else return;
    drawPanel();
  });
  $('#panel', v).addEventListener('input', (e) => {
    if (e.target.id !== 'pq') return;
    peopleQ = e.target.value.toLowerCase();
    const pos = e.target.selectionStart;
    drawPeople($('#pbody', v));
    const q = $('#pq', v); if (q) { q.focus(); q.setSelectionRange(pos, pos); }
  });
  $('#panel', v).addEventListener('change', (e) => {
    const el = e.target.closest('[data-st]'); if (!el) return;
    const k = el.dataset.st;
    const val = el.type === 'checkbox' ? el.checked : (k === 'slowMode' ? +el.value : el.value);
    room.patch({ [k]: val });
  });

  // ---------------------------------------------------------- reactions
  const onReact = (e) => {
    const layer = $('#rl', v); if (!layer) return;
    const m = room.members.get(e.detail.uid);
    const el = document.createElement('div');
    el.className = 'float-react';
    el.style.left = (10 + Math.random() * 70) + '%';
    el.innerHTML = `<span>${esc(e.detail.emoji)}</span><small>${esc(m ? (m.uid === room.me ? 'You' : m.prof.name) : '')}</small>`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  };

  // ---------------------------------------------------------- wire
  const offs = [];
  const L = (type, fn) => { room.addEventListener(type, fn); offs.push(() => room.removeEventListener(type, fn)); };
  const ML = (fn) => { app.media.addEventListener('change', fn); offs.push(() => app.media.removeEventListener('change', fn)); };
  let pend = 0;
  const refresh = () => { if (pend || gone) return; pend = requestAnimationFrame(() => { pend = 0; if (gone) return; drawTop(); syncTiles(); drawControls(); $$('.mod-only', v).forEach((x) => { x.hidden = !room.canModerate(); }); if (ui.panel !== 'chat') drawPanel(); else { const pb = $('#pbody', v); if (pb) drawChat(pb); } }); };
  L('update', refresh); L('media', () => syncTiles()); L('peer', () => { syncTiles(); if (ui.panel === 'people') drawPanel(); });
  L('stats', () => { drawTop(); syncTiles(); }); L('speaking', onSpeaking); L('react', onReact); L('typing', onTyping);
  L('chat', () => { if (ui.panel === 'chat' && !document.hidden) ui.unread = 0; drawPanel(); });
  L('knocks', () => { if (ui.panel === 'people' || ui.panel === 'host') drawPanel(); else drawPanel(); });
  L('polls', () => { if (ui.panel === 'polls') drawPanel(); });
  L('files', () => { if (ui.panel === 'files') drawPanel(); }); L('file-progress', () => { if (ui.panel === 'files') drawPanel(); });
  L('reports', () => { if (ui.panel === 'host') drawPanel(); });
  L('wb-open', (e) => setStage(e.detail ? 'wb' : 'grid'));
  L('joined', refresh); L('left', refresh);
  ML(() => { syncTiles(); drawControls(); });
  const onLive = () => drawControls(); window.addEventListener('vsr-live', onLive); offs.push(() => window.removeEventListener('vsr-live', onLive));
  drawTop(); syncTiles(); drawControls(); setPanel(ui.panel);
  // phones: start with the videos visible (panel closed) and teach double-tap once
  if (isPhone()) { $('#panel', v).classList.add('hide'); drawControls(); }
  if (matchMedia('(hover: none)').matches && !store.get('tipPin')) { store.set('tipPin', 1); setTimeout(() => toast('Tip: double-tap any video to pin it as your main video.', '', 5000), 1500); }
  if (ui.stage === 'wb' || room.wbShow.on) setStage('wb');
  return () => {
    gone = true; cancelAnimationFrame(pend);
    offs.forEach((f) => f()); clearInterval(timerIv); clearInterval(clkIv); window.removeEventListener('resize', onResize);
    if (wb) wb.destroy();
    for (const t of tiles.values()) t.video.srcObject = null;
    roomPage.setPanel = null;
    callbar();
  };
}
// Pin a video (camera uid or 'scr:uid') as my main video; only affects my own screen.
function togglePin(room, key) {
  ui.pin = ui.pin === key ? null : key;
  if (room.setLocalPin) room.setLocalPin(ui.pin && !ui.pin.startsWith('scr:') && ui.pin !== room.me ? ui.pin : null);
  const uid = String(key).replace(/^scr:/, ''), m = room.members.get(uid);
  const who = uid === room.me ? 'your video' : (m ? m.prof.name : 'this video') + (String(key).startsWith('scr:') ? "'s screen" : '');
  toast(ui.pin ? 'Pinned ' + who + ' as your main video. Double-tap again to unpin.' : 'Unpinned.', '', 2500);
  room.emit('media', uid);
}
function setPanel(k) { if (roomPage.setPanel) roomPage.setPanel(k); else ui.panel = k; }

// ---------------------------------------------------------------- room dialogs
function downloadFile(room, id) {
  const f = room.files.get(id); if (!f) { toast('That file is no longer available.', 'warn'); return; }
  if (f.blob) { saveBlob(f); return; }
  f.wanted = true;
  room.requestFile(id);
}
async function toggleRecording(room) {
  if (app.live) { toast('Stop the YouTube broadcast first. YouTube keeps its own copy.', 'warn'); return; }
  if (app.recorder) {
    const res = await app.recorder.stop();
    app.recorder = null; room.setRecording(false);
    toast('Recording saved to your Downloads' + (res ? ' (' + bytes(res.size) + ', ' + dur(res.ms) + ')' : '') + '.', 'ok', 7000);
    return;
  }
  if (!(await confirmBox('Record this session?', 'Recording starts at once and includes everyone. They see a notice and a REC sign. The video is saved to your computer only.', 'Start recording'))) return;
  room.setRecording(true);
  app.recorder = new Recorder(room);
  try { app.recorder.start(); toast('Recording started. Everyone has been told.', 'ok'); }
  catch (e) { app.recorder = null; room.setRecording(false); toast('Recording is not supported in this browser.', 'bad'); }
}
function leaveDialog(room) {
  const priv = room.canModerate();
  if (!priv) { room.leave(); return; }
  modal(`<h2>Leave “${esc(room.state.name)}”?</h2><p class="muted">${room.isHost() && room.members.size > 1 ? 'You can leave and let the room continue, hand over as host, or end it for everyone.' : 'The room stays open for others until the last person leaves.'}</p>
    <div class="col">${room.isHost() && room.members.size > 1 ? `<label class="fld"><span>Hand over host to</span><select id="lv-to"><option value="">Keep me as host (a co-host or the earliest member acts as host)</option>${[...room.members.values()].filter((m) => m.uid !== room.me).map((m) => `<option value="${esc(m.uid)}">${esc(m.prof.name)}</option>`).join('')}</select></label>` : ''}
    <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn danger ghost" id="lv-end">End for everyone</button><button class="btn primary" id="lv-go">Leave</button></div></div>`, {
    onMount: (el, close) => {
      $('#lv-go', el).onclick = () => { const to = $('#lv-to', el); if (to && to.value) room.transferHost(to.value); close(); setTimeout(() => room.leave(), to && to.value ? 300 : 0); };
      $('#lv-end', el).onclick = () => { close(); room.endForAll(); };
    },
  });
}
function moreMenu(room) {
  const s = store.settings();
  modal(`<h2>More</h2><div class="col">
    <label class="fld"><span>Microphone</span><select id="mm-mic"></select></label>
    <label class="fld"><span>Camera</span><select id="mm-cam"></select></label>
    <label class="fld"><span>Speaker</span><select id="mm-spk"></select></label>
    <label class="chk"><input type="checkbox" id="mm-low" ${s.lowBandwidth ? 'checked' : ''}> Low-bandwidth mode</label>
    <label class="chk"><input type="checkbox" id="mm-ao" ${s.audioOnly ? 'checked' : ''}> Audio only (stop receiving video)</label>
    ${room.large ? `<div class="two"><label class="fld"><span>Cameras to watch</span><select id="mm-tiles">${[4, 5, 6, 7, 8].map((n) => `<option ${room.maxTiles() === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="fld"><span>Help relay video to others</span><select id="mm-relay"><option value="">Automatic</option><option value="leaf" ${s.relay === 'leaf' ? 'selected' : ''}>Don't relay (weak network / phone)</option><option value="normal" ${s.relay === 'normal' ? 'selected' : ''}>Normal (~2 Mbps upload)</option><option value="high" ${s.relay === 'high' ? 'selected' : ''}>High (~4 Mbps upload)</option></select></label></div>` : ''}
    ${app.media.screenAudio ? `<label class="fld"><span>Volume of the sound you are sharing (your mic is not affected)</span><input type="range" id="mm-sv" min="0" max="1.5" step="0.05" value="${s.screenAudioGain ?? 0.9}"></label>` : ''}
    <div class="row wrap"><button class="btn sm" id="mm-fs">Full screen (F)</button><button class="btn sm" id="mm-net">Connection details</button><button class="btn sm" id="mm-keys">Shortcuts</button>${room.canModerate() ? '<a class="btn sm" href="#/mod">Moderation dashboard</a>' : ''}</div>
    <div class="row end"><button class="btn primary" data-close>Done</button></div></div>`, {
    onMount: async (el) => {
      const d = await Media.devices();
      const opt = (list, cur, def) => `<option value="">${def}</option>` + list.map((x, i) => `<option value="${esc(x.deviceId)}" ${x.deviceId === cur ? 'selected' : ''}>${esc(x.label || def + ' ' + (i + 1))}</option>`).join('');
      $('#mm-mic', el).innerHTML = opt(d.mic, s.mic, 'Default microphone');
      $('#mm-cam', el).innerHTML = opt(d.cam, s.cam, 'Default camera');
      $('#mm-spk', el).innerHTML = opt(d.speaker, s.speaker, 'Default speaker');
      const save = (k, val) => { const n = store.settings(); n[k] = val; store.saveSettings(n); Object.assign(room.s, n); Object.assign(app.media.s, n); };
      $('#mm-mic', el).onchange = (e) => { save('mic', e.target.value); app.media.switchDevice('mic', e.target.value); };
      $('#mm-cam', el).onchange = (e) => { save('cam', e.target.value); app.media.switchDevice('cam', e.target.value); };
      $('#mm-spk', el).onchange = (e) => { save('speaker', e.target.value); room.setSpeaker(e.target.value); };
      $('#mm-low', el).onchange = (e) => { save('lowBandwidth', e.target.checked); app.media.applyProfile(); room.applyBitrate(); };
      $('#mm-ao', el).onchange = (e) => {
        save('audioOnly', e.target.checked);
        room.bcast({ t: 'prefs', noVideo: e.target.checked });
        if (e.target.checked) app.media.setCam(false);
        room.emit('update');
      };
      if (room.large) {
        $('#mm-tiles', el).onchange = (e) => { save('maxTiles', +e.target.value); room.reconcile(); room.emit('update'); };
        $('#mm-relay', el).onchange = (e) => { save('relay', e.target.value); room.emit('update'); };
      }
      const sv = $('#mm-sv', el); if (sv) sv.oninput = (e) => { app.media.setScreenAudioVolume(+e.target.value); save('screenAudioGain', +e.target.value); };
      $('#mm-fs', el).onclick = () => toggleFullscreen();
      $('#mm-keys', el).onclick = shortcutsHelp;
      $('#mm-net', el).onclick = () => {
        if (room.large) {
          const ti = room.treeInfo();
          const nm = (u) => esc(room.members.get(u)?.prof.name || u.slice(0, 6));
          const label = (t) => { const [u, k] = t.split(':'); return nm(u) + ' · ' + ({ v: 'camera', h: 'spotlight', s: 'screen', a: 'voice' }[k] || k); };
          modal(`<h2>Connection details</h2><p class="muted">Rendezvous: ${Object.entries(room.bus.status || {}).map(([k, s2]) => esc(k) + ' ' + esc(s2)).join(', ')} · relay load ${ti.usage}/${ti.cap} units</p>
            <h3>Receiving</h3><table class="tbl"><tr><th>Stream</th><th>From (relay)</th><th>Quality</th><th>RTT</th><th>Forwarding to</th></tr>${ti.rows.map((r) => `<tr><td>${label(r.tree)}</td><td>${nm(r.from)}</td><td>${esc(r.q || '–')}</td><td>${r.rtt ?? '–'} ms</td><td>${r.kids}</td></tr>`).join('') || '<tr><td colspan=5>Nothing yet</td></tr>'}</table>
            ${ti.sourcing.length ? `<h3>Your streams</h3><table class="tbl"><tr><th>Stream</th><th>Viewers</th><th>Max hops</th><th>Avg hops</th></tr>${ti.sourcing.map((x) => `<tr><td>${label(x.tree)}</td><td>${x.placed}</td><td>${x.maxDepth}</td><td>${x.avgDepth.toFixed(1)}</td></tr>`).join('')}</table>` : ''}
            <div class="row end"><button class="btn primary" data-close>Close</button></div>`, { wide: true });
          return;
        }
        const rows = [...room.peers.values()].map((p) => `<tr><td>${esc(room.members.get(p.uid)?.prof.name || p.uid)}</td><td>${esc(p.pc.connectionState)}</td><td>${p.net.rtt ?? '–'} ms</td><td>${p.net.loss ?? '–'}%</td><td>${p.net.relay ? 'relay' : 'direct'}</td></tr>`).join('');
        modal(`<h2>Connection details</h2><p class="muted">Rendezvous: ${Object.entries(room.bus.status || {}).map(([k, s2]) => esc(k) + ' ' + esc(s2)).join(', ')}</p><table class="tbl"><tr><th>Peer</th><th>State</th><th>RTT</th><th>Loss</th><th>Path</th></tr>${rows || '<tr><td colspan=5>No peers yet</td></tr>'}</table><div class="row end"><button class="btn primary" data-close>Close</button></div>`, { wide: true });
      };
    },
  });
}
function toggleFullscreen() { const el = $('#room'); if (!el) return; if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen().catch(() => {}); }
const people = (room, ok = () => true) => [...room.members.values()].filter(ok).sort((a, b) => a.prof.name.localeCompare(b.prof.name));
async function makeHost(room, uid) {
  const m = room.members.get(uid); if (!m) return;
  if (await confirmBox('Make ' + m.prof.name + ' the host?', 'You become a co-host. Only the new host can give the host role back.', 'Make host')) room.transferHost(uid);
}
function memberMenu(room, uid, anchor) {
  const m = room.members.get(uid); if (!m) return;
  const priv = room.canModerate(), isHost = room.isHost();
  const role = room.role(uid);
  const hm = room.state.hardMuted[uid];
  const targetIsHost = role === 'host';
  const canAct = priv && !targetIsHost && (role !== 'mod' || isHost);
  const p = room.peers.get(uid);
  const blocked = store.u.get('blocked', []).includes(uid);
  const lmuted = room.large ? room.localMuted.has(uid) : !!(p && p.localMute);
  modal(`<div class="mm-head">${avatar({ uid, ...m.prof }, 48)}<div><h2>${esc(m.prof.name)}</h2><small class="muted">${m.prof.course ? esc(m.prof.course) + ' · ' : ''}${{ host: 'Host', mod: 'Co-host', student: 'Participant' }[role]}</small></div></div>
    <div class="menu-list">
      <button data-a="pm">${ic('chat')} Private message in room</button>
      <a href="#/user/${esc(uid)}" data-close>${ic('user')} View profile</a>
      <button data-a="pin">${ic('pin')} ${ui.pin === uid ? 'Unpin main video' : 'Pin as my main video'}</button>
      <button data-a="lmute">${ic(lmuted ? 'mic' : 'micoff')} ${lmuted ? 'Unmute for me' : 'Mute for me only'}</button>
      ${room.large && m.cam ? `<button data-a="watch">${ic('cam')} ${room.watch.has(uid) ? 'Stop watching' : 'Watch camera'}</button>` : ''}
      ${room.large && priv ? `<button data-a="speak">${ic('mic')} ${room.isSpeaker(uid) ? (room.state.speakers.includes(uid) ? 'Stop as speaker' : 'Is a speaker (host or co-host)') : 'Allow to speak'}</button>
      <button data-a="spot">${ic('star')} ${room.state.spotlight === uid ? 'Remove spotlight' : 'Spotlight for everyone'}</button>` : ''}
      ${priv && uid !== room.presenterUid() ? `<button data-a="present">${ic('board')} Make whiteboard presenter</button>` : ''}
      ${priv && uid === room.presenterUid() ? `<button data-a="unpresent">${ic('board')} Take the whiteboard back</button>` : ''}
      ${canAct ? `<hr>
      ${hm ? `<button data-a="unmute">${ic('mic')} Allow to unmute / ask to unmute</button>` : `<button data-a="mute">${ic('micoff')} Mute</button><button data-a="tmute">${ic('micoff')} Mute for 5 minutes</button>`}
      <button data-a="vid">${ic(room.state.videoOff[uid] ? 'cam' : 'camoff')} ${room.state.videoOff[uid] ? 'Allow camera' : 'Turn off camera'}</button>
      ${m.hand ? `<button data-a="lower">${ic('hand')} Lower hand</button>` : ''}
      <button data-a="warn">${ic('flag')} Send a warning</button>
      ${isHost ? (role === 'mod' ? `<button data-a="unmod">${ic('shield')} Remove as co-host</button>` : `<button data-a="mod">${ic('shield')} Make co-host</button>`) : ''}
      ${isHost ? `<button data-a="host">${ic('crown')} Make host</button>` : ''}
      <button data-a="kick" class="danger">${ic('leave')} Remove from room</button>
      <button data-a="ban" class="danger">${ic('x')} Ban from room</button>` : ''}
      <hr><button data-a="block">${ic('x')} ${blocked ? 'Unblock' : 'Block (hide their chat, video and voice for me)'}</button>
      <button data-a="report" class="danger">${ic('flag')} Report</button>
    </div>`, {
    onMount: (el, close) => {
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-a]'); if (!b) return;
        const a = b.dataset.a; close();
        if (a === 'pin') togglePin(room, uid);
        if (a === 'pm') { ui.to = uid; setPanel('chat'); setTimeout(() => { const s = $('#cto'); if (s) { s.value = uid; s.dispatchEvent(new Event('change')); $('#cin').focus(); } }, 50); }
        if (a === 'lmute') { if (room.large) { if (room.localMuted.has(uid)) room.localMuted.delete(uid); else room.localMuted.add(uid); } else if (p) p.localMute = !p.localMute; room.applyAudioRules(); }
        if (a === 'watch') { const err = room.setWatch(uid, !room.watch.has(uid)); if (err) toast(err, 'warn'); }
        if (a === 'speak' && room.role(uid) === 'student') { const err = room.setSpeakerRole(uid, !room.state.speakers.includes(uid)); if (err) toast(err, 'warn'); }
        if (a === 'spot') room.setSpotlight(room.state.spotlight === uid ? '' : uid);
        if (a === 'mute') room.mute(uid);
        if (a === 'tmute') { room.mute(uid, 5); toast(m.prof.name + ' is muted for 5 minutes.', 'ok'); }
        if (a === 'unmute') room.unmuteAllow(uid);
        if (a === 'vid') room.setVideoOff(uid, !room.state.videoOff[uid]);
        if (a === 'lower') room.lowerHand(uid);
        if (a === 'warn') { const t = await promptBox('Warn ' + m.prof.name, 'Message', { value: 'Please follow the room rules.' }); if (t) { room.warn(uid, t); toast('Warning sent.', 'ok'); } }
        if (a === 'mod') room.setMod(uid, true);
        if (a === 'unmod') room.setMod(uid, false);
        if (a === 'present') { room.setPresenter(uid); toast(m.prof.name + ' can draw on the whiteboard now.', 'ok'); }
        if (a === 'unpresent') room.setPresenter(room.me);
        if (a === 'host') makeHost(room, uid);
        if (a === 'kick') { const r = await promptBox('Remove ' + m.prof.name + '?', 'Reason (shown to them)', { value: '', okLabel: 'Remove' }); if (r !== null) room.kick(uid, { reason: r }); }
        if (a === 'ban') { const r = await promptBox('Ban ' + m.prof.name + '?', 'Reason (shown to them). They cannot rejoin this room.', { okLabel: 'Ban' }); if (r !== null) room.kick(uid, { ban: true, reason: r }); }
        if (a === 'block') { const l = store.u.get('blocked', []); store.u.set('blocked', blocked ? l.filter((x) => x !== uid) : [...l, uid]); room.applyAudioRules(); room.emit('update'); }
        if (a === 'report') reportDialog(uid, m.prof.name);
        room.emit('update');
      });
    },
  });
}
function copyInvite(room) {
  const url = inviteUrl(room.id, room.state.name, room.info.password, room.state.large);
  navigator.clipboard.writeText(url).then(() => toast('Invite link copied' + (room.info.password ? ' (includes the password)' : '') + '.', 'ok'), () => promptBox('Invite link', 'Copy this link', { value: url }));
}
function inviteDialog(room) {
  const online = app.net.onlineUsers().filter((u) => u.uid !== app.id.uid && !room.members.has(u.uid));
  const url = inviteUrl(room.id, room.state.name, room.info.password, room.state.large);
  modal(`<h2>Invite to “${esc(room.state.name)}”</h2>
    <label class="fld"><span>Invite link${room.info.password ? ' (contains the room password)' : ''}</span><div class="row"><input readonly value="${esc(url)}" id="iv-url"><button class="btn" id="iv-copy">${ic('copy')} Copy</button></div></label>
    <div class="qr-note fine">Room code: <code>${esc(room.id)}</code>${room.info.password ? ' · password required' : ''}</div>
    <h3>Online students</h3><input type="search" id="iv-q" placeholder="Search" aria-label="Search students">
    <div class="ulist" id="iv-list">${online.length ? online.map((u) => `<div class="urow">${avatar(u, 32, 'on')}<span class="grow"><b>${esc(u.name)}</b><small class="muted">${esc(u.course || '')}</small></span><button class="btn sm" data-iv="${esc(u.uid)}">Invite</button></div>`).join('') : '<p class="muted">No other students online right now. Share the link instead.</p>'}</div>
    <div class="row end"><button class="btn primary" data-close>Done</button></div>`, {
    onMount: (el) => {
      $('#iv-copy', el).onclick = () => { navigator.clipboard.writeText(url).then(() => toast('Copied.', 'ok')); };
      $('#iv-q', el).oninput = (e) => { const q = e.target.value.toLowerCase(); $$('#iv-list .urow', el).forEach((r) => { r.hidden = !r.textContent.toLowerCase().includes(q); }); };
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-iv]'); if (!b) return; inviteToRoom(b.dataset.iv); b.disabled = true; b.textContent = 'Invited'; });
    },
  });
}
function pollDialog(room) {
  modal(`<h2>New poll or quiz</h2>
    <label class="fld"><span>Question</span><input id="pq" maxlength="300" autofocus placeholder="e.g. Which topic should we revise next?"></label>
    <div id="popts">${[1, 2, 3].map((i) => `<div class="row popt-in"><input class="po" maxlength="120" placeholder="Option ${i}"><label class="chk sm" title="Correct answer (quiz)"><input type="checkbox" class="pc"> correct</label></div>`).join('')}</div>
    <button class="btn sm ghost" id="padd">${ic('plus')} Add option</button>
    <div class="row wrap"><label class="chk"><input type="checkbox" id="pm"> Allow several answers</label><label class="chk"><input type="checkbox" id="pz"> Quiz (mark correct answers; revealed when closed)</label><label class="chk"><input type="checkbox" id="pa"> Anonymous</label></div>
    <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn primary" id="pgo">Post poll</button></div>`, {
    onMount: (el, close) => {
      $('#padd', el).onclick = () => { const n = $$('.po', el).length; if (n >= 10) return; $('#popts', el).insertAdjacentHTML('beforeend', `<div class="row popt-in"><input class="po" maxlength="120" placeholder="Option ${n + 1}"><label class="chk sm"><input type="checkbox" class="pc"> correct</label></div>`); };
      $('#pgo', el).onclick = () => {
        const q = $('#pq', el).value.trim();
        const rows = $$('.popt-in', el).map((r) => ({ t: r.querySelector('.po').value.trim(), c: r.querySelector('.pc').checked })).filter((x) => x.t);
        if (!q || rows.length < 2) { toast('Write a question and at least two options.', 'warn'); return; }
        const quiz = $('#pz', el).checked;
        if (quiz && !rows.some((r) => r.c)) { toast('Mark at least one correct answer for a quiz.', 'warn'); return; }
        room.createPoll({ q, options: rows.map((r) => r.t), multi: $('#pm', el).checked, quiz, correct: quiz ? rows.map((r, i) => (r.c ? i : -1)).filter((i) => i >= 0) : [], anon: $('#pa', el).checked });
        close(); setPanel('polls');
      };
    },
  });
}

// ---------------------------------------------------------------- shortcuts inside a room
export function shortcut(e) {
  const room = app.room; if (!room || room.phase !== 'in') return;
  const k = e.key.toLowerCase();
  const click = (c) => { const b = document.querySelector(`#controls [data-c="${c}"]`); if (b && !b.disabled) b.click(); };
  if (k === 'm') { if (document.querySelector('#controls')) click('mic'); else { app.media.setMic(!app.media.micOn).then(callbar); } }
  else if (k === 'v') click('cam');
  else if (k === 's') click('screen');
  else if (k === 'h') click('hand');
  else if (k === 'w') click('wb');
  else if (k === 'c') setPanel('chat');
  else if (k === 'p') setPanel('people');
  else if (k === 'f') toggleFullscreen();
  else return;
  e.preventDefault();
}

// ================================================================ host dashboard
export function hostDashboard(v) {
  const room = app.room;
  const draw = () => {
    const rooms = store.u.keys('room:').map((k) => store.u.get(k)).filter((r) => r && r.state && r.state.hostUid === app.id.uid && !r.call).sort((a, b) => (b.t || 0) - (a.t || 0));
    const live = room && room.phase === 'in' && room.canModerate();
    const a = live ? room.analytics() : null;
    v.innerHTML = `<div class="page"><div class="hello"><div><h1>Host dashboard</h1><p class="muted">Manage your rooms, see attendance and export it.</p></div><a class="btn primary" href="#/create">${ic('plus')} New room</a></div>
      ${live ? `<section class="card"><header><h2>${ic('rec', 'red')} Live: ${esc(room.state.name)}</h2><a class="btn sm primary" href="#/room/${esc(room.id)}">Open room</a></header>
        <div class="stats4"><div><b>${a.count}</b><small>in the room</small></div><div><b>${a.peak}</b><small>peak</small></div><div><b>${a.rows.length}</b><small>attended</small></div><div><b>${dur(a.duration)}</b><small>${room.state.session === 'idle' ? 'since open' : 'session time'}</small></div></div>
        <h3 class="sub">Attendance</h3>
        <table class="tbl"><tr><th>Student</th><th>First joined</th><th>Time in room</th><th>Visits</th><th>Status</th><th></th></tr>
        ${a.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${clock(r.first)}</td><td>${dur(r.ms)}</td><td>${r.visits}</td><td>${r.present ? '<span class="tag ok">present</span>' : 'left ' + (r.last ? clock(r.last) : '')}</td><td>${r.present && r.uid !== app.id.uid ? `<button class="btn sm ghost" data-hm="${esc(r.uid)}">${ic('more')}</button>` : ''}</td></tr>`).join('')}</table>
        <div class="row"><button class="btn sm" id="csv-live">${ic('download')} Export attendance CSV</button></div></section>` : ''}
      <section class="card"><header><h2>Your rooms</h2><span class="muted">${rooms.length}</span></header>
        ${rooms.length ? `<table class="tbl"><tr><th>Room</th><th>Access</th><th>Rules</th><th>Sessions</th><th></th></tr>${rooms.map((r) => {
          const sess = store.u.get('att:' + r.id, []);
          return `<tr><td><b>${esc(r.state.name)}</b><br><small class="muted">${esc(r.state.subject || '')}</small></td>
          <td>${r.state.visibility === 'public' ? 'Public' : 'Private'}${r.password ? ' · password' : ''}${r.state.inviteOnly ? ' · waiting room' : ''}<br><small class="muted">max ${r.state.cap}</small></td>
          <td><small>${r.state.chatEnabled === false ? 'chat off' : 'chat on'}${r.state.slowMode ? ' · slow ' + r.state.slowMode + 's' : ''} · share: ${r.state.screenShare || 'all'}${(r.state.mods || []).length ? ' · ' + r.state.mods.length + ' mods' : ''}${(r.state.bans || []).length ? ' · ' + r.state.bans.length + ' banned' : ''}</small></td>
          <td>${sess.length ? `<button class="btn sm ghost" data-sess="${esc(r.id)}">${sess.length} session${sess.length === 1 ? '' : 's'}</button>` : '<span class="muted">none yet</span>'}</td>
          <td class="nowrap"><a class="btn sm primary" href="${esc(joinLink({ roomId: r.id, name: r.state.name, pw: r.password, large: r.state.large }))}">Open</a> <a class="btn sm" href="#/create?edit=${esc(r.id)}">Edit</a> <button class="btn sm ghost" data-link="${esc(inviteUrl(r.id, r.state.name, r.password, r.state.large))}">${ic('link')}</button> <button class="btn sm ghost danger" data-delr="${esc(r.id)}">${ic('trash')}</button></td></tr>`;
        }).join('')}</table>` : `<div class="empty">${ic('crown')}<p>You haven't created any rooms yet.</p><a class="btn primary sm" href="#/create">Create a room</a></div>`}
      </section></div>`;
    const cl = $('#csv-live', v); if (cl) cl.onclick = () => exportCsv(room.state.name, room.analytics().rows);
  };
  draw();
  const onClick = async (e) => {
    const t = (s) => e.target.closest(s); let b;
    if ((b = t('[data-link]'))) navigator.clipboard.writeText(b.dataset.link).then(() => toast('Invite link copied.', 'ok'));
    if ((b = t('[data-delr]'))) { if (await confirmBox('Delete this room?', 'It is removed from your list on this device.', 'Delete', true)) { if (app.room && app.room.id === b.dataset.delr) app.room.endForAll(); store.u.del('room:' + b.dataset.delr); store.u.del('att:' + b.dataset.delr); draw(); } }
    if ((b = t('[data-sess]'))) {
      const r = store.u.get('room:' + b.dataset.sess); const sess = store.u.get('att:' + b.dataset.sess, []);
      modal(`<h2>Sessions: ${esc(r.state.name)}</h2><table class="tbl"><tr><th>Date</th><th>Duration</th><th>Peak</th><th>Attendees</th><th></th></tr>${sess.slice().reverse().map((s, i) => `<tr><td>${new Date(s.start).toLocaleString()}</td><td>${dur(s.end - s.start)}</td><td>${s.peak}</td><td>${s.rows.length}</td><td><button class="btn sm" data-csv="${sess.length - 1 - i}">CSV</button></td></tr>`).join('')}</table><div class="row end"><button class="btn primary" data-close>Close</button></div>`, {
        wide: true, onMount: (el) => el.addEventListener('click', (ev) => { const c = ev.target.closest('[data-csv]'); if (c) { const s = sess[+c.dataset.csv]; exportCsv(r.state.name + '-' + new Date(s.start).toISOString().slice(0, 10), s.rows); } }),
      });
    }
    if ((b = t('[data-hm]')) && app.room) memberMenu(app.room, b.dataset.hm, b);
  };
  v.addEventListener('click', onClick);
  const iv = setInterval(() => { if (room && room.phase === 'in') draw(); }, 5000);
  return () => { clearInterval(iv); v.removeEventListener('click', onClick); };
}
function exportCsv(name, rows) {
  const lines = [['Student', 'Student ID', 'First joined', 'Last left', 'Minutes in room', 'Visits']].concat(rows.map((r) => [r.name, r.uid, new Date(r.first).toLocaleString(), r.last ? new Date(r.last).toLocaleString() : (r.present ? 'present' : ''), (r.ms / 60000).toFixed(1), r.visits]));
  downloadText('attendance-' + name.replace(/[^\w-]+/g, '_') + '.csv', lines.map((l) => l.map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\r\n'), 'text/csv');
}

// ================================================================ moderator dashboard
export function modDashboard(v) {
  const room = app.room;
  if (!room || room.phase !== 'in' || !room.canModerate()) {
    v.innerHTML = `<div class="page narrow"><h1>Moderation dashboard</h1><div class="card"><p>This dashboard works while you are the <b>host or a co-host</b> inside a live room.</p>
      <ul class="list"><li>Monitor the room chat and remove inappropriate messages</li><li>Warn participants and mute them temporarily</li><li>Remove disruptive users and handle reports</li><li>Admit people from the waiting room</li></ul>
      <p class="muted">The host chooses co-hosts in the Host panel, or in People → ⋯ → Make co-host.</p><a class="btn primary" href="#/explore">Find a room</a></div></div>`;
    return;
  }
  const draw = () => {
    const recent = room.chat.slice(-60).reverse();
    const reports = (room.reports || []).slice().reverse();
    v.innerHTML = `<div class="page"><div class="hello"><div><h1>Moderating “${esc(room.state.name)}”</h1><p class="muted">You are ${room.role(room.me) === 'student' ? 'acting host' : room.role(room.me)} · ${room.members.size} participants</p></div><a class="btn primary" href="#/room/${esc(room.id)}">Back to room</a></div>
      <div class="grid-3">
        <section class="card span-2"><header><h2>Live chat monitor</h2><span class="muted">${room.chat.length} messages</span></header>
          <div class="modchat">${recent.length ? recent.map((m) => `<div class="mc-row ${m.deleted ? 'del' : ''}"><b>${esc(m.name)}</b><span class="muted"> ${clock(m.ts)}${m.to ? ' · private' : ''}</span><p>${m.deleted ? '<i>deleted</i>' : richText(m.text || (m.file ? '📎 ' + m.file.name : ''))}</p>
            ${m.deleted ? '' : `<span class="row">${m.to ? '' : `<button class="btn sm ghost" data-del="${esc(m.id)}">${ic('trash')} Remove</button>`}${m.from !== room.me && room.members.has(m.from) ? `<button class="btn sm ghost" data-warn="${esc(m.from)}">Warn</button><button class="btn sm ghost" data-tm="${esc(m.from)}">Mute 5 min</button><button class="btn sm ghost danger" data-kick="${esc(m.from)}">Remove user</button>` : ''}</span>`}</div>`).join('') : '<p class="muted">No messages yet.</p>'}</div></section>
        <section class="card"><header><h2>Reports</h2><span class="muted">${reports.length}</span></header>
          ${reports.length ? reports.map((r) => `<div class="report"><b>${esc(r.name || r.uid)}</b> · reported by ${esc(r.byName)}<p>${esc(r.reason)}</p><small>${ago(r.at)}</small>
            <div class="row wrap">${room.members.has(r.uid) ? `<button class="btn sm" data-warn="${esc(r.uid)}">Warn</button><button class="btn sm" data-tm="${esc(r.uid)}">Mute 5 min</button><button class="btn sm danger" data-kick="${esc(r.uid)}">Remove</button>` : '<span class="muted">not in room</span>'}<button class="btn sm ghost" data-dismiss="${esc(r.at)}">Dismiss</button></div></div>`).join('') : '<p class="muted">No reports. Students can report a user or message from the chat or People panel.</p>'}
          <h3 class="sub">Waiting room</h3>${room.knocks.size ? [...room.knocks.values()].map((k) => `<div class="prow">${avatar({ uid: k.uid, ...k.prof }, 28)}<b>${esc(k.prof.name)}</b><span class="grow"></span><button class="btn sm primary" data-admit="${esc(k.uid)}">Admit</button><button class="btn sm" data-reject="${esc(k.uid)}">Reject</button></div>`).join('') : '<p class="muted">Nobody waiting.</p>'}
        </section>
        <section class="card span-3"><header><h2>Participants</h2></header><div class="ulist cols">${[...room.members.values()].map((m) => `<div class="urow">${avatar({ uid: m.uid, ...m.prof }, 32)}<span class="grow"><b>${esc(m.prof.name)}</b><small class="muted">${room.role(m.uid)}${room.state.hardMuted[m.uid] ? ' · muted' : ''}${m.hand ? ' · ✋' : ''}</small></span>${m.uid !== room.me ? `<button class="btn sm ghost" data-hm="${esc(m.uid)}">${ic('more')}</button>` : ''}</div>`).join('')}</div></section>
      </div></div>`;
  };
  draw();
  const onClick = async (e) => {
    const t = (s) => e.target.closest(s); let b;
    if ((b = t('[data-del]'))) room.deleteMessage(b.dataset.del);
    else if ((b = t('[data-warn]'))) { const x = await promptBox('Send a warning', 'Message', { value: 'Please follow the room rules.' }); if (x) { room.warn(b.dataset.warn, x); toast('Warning sent.', 'ok'); } }
    else if ((b = t('[data-tm]'))) { room.mute(b.dataset.tm, 5); toast('Muted for 5 minutes.', 'ok'); }
    else if ((b = t('[data-kick]'))) { if (await confirmBox('Remove this user?', 'They are disconnected and cannot rejoin for 10 minutes.', 'Remove', true)) room.kick(b.dataset.kick, { reason: 'Removed by a host' }); }
    else if ((b = t('[data-dismiss]'))) room.reports = (room.reports || []).filter((r) => String(r.at) !== b.dataset.dismiss);
    else if ((b = t('[data-admit]'))) room.admit(b.dataset.admit);
    else if ((b = t('[data-reject]'))) room.reject(b.dataset.reject);
    else if ((b = t('[data-hm]'))) { memberMenu(room, b.dataset.hm, b); return; }
    else return;
    draw();
  };
  v.addEventListener('click', onClick);
  const evs = ['chat', 'reports', 'knocks', 'update'];
  let pend = 0; const soon = () => { if (!pend) pend = setTimeout(() => { pend = 0; draw(); }, 300); };
  evs.forEach((t) => room.addEventListener(t, soon));
  return () => { clearTimeout(pend); pend = -1; v.removeEventListener('click', onClick); evs.forEach((t) => room.removeEventListener(t, soon)); };
}
