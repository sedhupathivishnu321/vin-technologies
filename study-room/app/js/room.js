// Room engine: encrypted signaling over public MQTT, full-mesh WebRTC (audio, camera, screen,
// data channels), roles and moderation, chat, polls, whiteboard sync, P2P file transfer,
// recording consent and attendance. Moderation is enforced by every honest participant:
// a kicked/banned user is disconnected by all other clients, a hard-muted user's audio is
// silenced on every receiver, so a modified client cannot get around it.
import { MultiBus } from './mqtt.js';
import { BROKERS, ICE_SERVERS, HARD_MAX_PARTICIPANTS } from './config.js';
import * as C from './crypto.js';
import * as store from './store.js';
import { T } from './net.js';

const CHUNK = 16 * 1024;
const SLOT_AUDIO = 0, SLOT_CAM = 1, SLOT_SCREEN = 2;

export const DEFAULT_ROOM_STATE = {
  name: 'Study room', subject: '', desc: '', visibility: 'public', inviteOnly: false, cap: 8,
  hostUid: '', mods: [], bans: [], kicked: {}, invited: [], locked: false,
  chatEnabled: true, slowMode: 0, screenShare: 'all', whiteboard: 'hosts', polls: 'all', presenter: '',
  session: 'idle', sessionStart: 0, pausedAt: 0, hardMuted: {}, videoOff: {}, recording: null,
  large: false, speakers: [], spotlight: '',
};
const HOST_ONLY = ['hostUid', 'mods', 'name', 'subject', 'desc', 'visibility', 'inviteOnly', 'cap', 'large'];

export class Room extends EventTarget {
  constructor({ net, identity, info, settings, media }) {
    super();
    this.net = net; this.idn = identity; this.me = identity.uid;
    this.info = info; this.s = settings; this.media = media;
    this.id = info.id;
    this.members = new Map();
    this.peers = new Map();
    this.state = { ...DEFAULT_ROOM_STATE };
    this.chat = []; this.polls = new Map(); this.wb = []; this.files = new Map();
    this.wbPages = [{ id: 'p1', name: 'Page 1' }]; this.wbPagesTs = 0;
    this.wbShow = { on: false, pg: '' }; this.wbHeld = []; // what the presenter is showing; drawings that arrived before the news of a new presenter
    this.att = []; this.knocks = new Map(); this.pendingOffers = new Map(); this.iceStash = {};
    this.phase = 'init'; this.joinedAt = 0;
    this.lastChat = new Map(); this.transfers = new Map(); this.tx = 1;
    this.levels = new Map();
    this.onMedia = () => this.mediaChanged();
    media.addEventListener('change', this.onMedia);
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  prof() { const p = this.net.profile; return { name: p.name, photo: p.photo || '', course: p.course || '' }; }

  // ------------------------------------------------------------------ roles
  role(uid) {
    if (uid === this.state.hostUid) return 'host';
    if (this.state.mods.includes(uid) || this.net.policy.globalMods.includes(uid)) return 'mod';
    return 'student';
  }
  present() { return [...this.members.keys()].filter((u) => u === this.me || this.peerUp(u)); }
  peerUp(uid) { const p = this.peers.get(uid); return p && p.ctl && p.ctl.readyState === 'open'; }
  actingHost() {
    const pres = [...this.members.keys()];
    if (pres.includes(this.state.hostUid)) return this.state.hostUid;
    const mods = pres.filter((u) => this.role(u) === 'mod').sort();
    if (mods.length) return mods[0];
    return pres.sort((a, b) => (this.members.get(a).joinedAt - this.members.get(b).joinedAt) || (a < b ? -1 : 1))[0];
  }
  // The whiteboard: everybody sees it, only the presenter changes it. Until a host picks someone,
  // and whenever that person is away, the (acting) host is the presenter.
  presenterUid() { return this.state.presenter && this.members.has(this.state.presenter) ? this.state.presenter : this.actingHost(); }
  setPresenter(uid) { if (this.canModerate() && this.members.has(uid)) this.patch({ presenter: uid }); }
  canModerate(uid = this.me) { return this.role(uid) !== 'student' || this.actingHost() === uid; }
  // The host, or whoever is acting host while the host is away.
  isHost(uid = this.me) { return uid === this.state.hostUid || (!this.members.has(this.state.hostUid) && this.actingHost() === uid); }

  // ------------------------------------------------------------------ join
  async join() {
    const k = await C.roomKey(this.id, this.info.password || '');
    if (this.info.verifier && this.info.verifier !== k.verifier) throw new Error('bad-password');
    if (this.phase === 'left') throw new Error('cancelled');
    this.key = k.key; this.topic = k.topicId; this.verifier = k.verifier;
    const saved = store.u.get('room:' + this.id);
    this.state = { ...DEFAULT_ROOM_STATE, ...pick(this.info, ['name', 'subject', 'desc', 'visibility', 'inviteOnly', 'cap', 'hostUid', 'large']), ...(saved && saved.state) };
    if (!this.state.hostUid) this.state.hostUid = this.info.hostUid || '';
    if (this.info.forceLarge) { this.state.large = true; this.state.cap = this.capLimit(); } // official halls
    this.state.cap = Math.min(this.state.cap || 8, this.capLimit());
    this.bus = new MultiBus(BROKERS, {
      will: { topic: T('rooms/' + this.id + '/' + this.me), payload: '', retain: true },
      onMessage: (t, m) => { if (m) this._sig(m).catch((e) => console.warn('sig', e)); },
      onStatus: (s) => this.emit('bus', s),
    });
    this.bus.subscribe(T('r/' + this.topic + '/a'));
    this.bus.subscribe(T('r/' + this.topic + '/u/' + this.me));
    await waitFor(() => this.phase === 'left' || this.bus.online(), 10000);
    if (this.phase === 'left') throw new Error('cancelled');
    if (!this.bus.online()) throw new Error('offline');
    this.joinedAt = Date.now();
    this.phase = 'knocking'; this.emit('phase', this.phase);
    this.knockTimer = setInterval(() => this.knock(), 2500);
    this.knock();
    this.founderTimer = setTimeout(() => this.maybeFound(), 6500);
    this.beatTimer = setInterval(() => this.beat(), this.beatMs || 12000);
    this.statsTimer = setInterval(() => { this.pollStats(); this.checkTransfers(); }, 3000);
    this.levelTimer = setInterval(() => this.measureLevels(), 220);
  }
  capLimit() {
    const pol = this.net.policy;
    return this.state.large ? Math.min(pol.maxLargeCapacity || 200, 200) : Math.min(pol.maxCapacity, HARD_MAX_PARTICIPANTS);
  }
  founderAllowed() {
    const st = this.state;
    if (this.me === st.hostUid) return true;
    if (st.inviteOnly && !st.invited.includes(this.me)) return false;
    return true;
  }
  knock() {
    if (this.phase !== 'knocking' && this.phase !== 'waiting') return;
    this.send({ t: 'knock', prof: this.prof(), joinedAt: this.joinedAt });
  }
  maybeFound() {
    if (this.phase !== 'knocking') return;
    if (!this.founderAllowed()) { this.phase = 'waiting'; this.emit('phase', 'waiting-host'); return; }
    this.found();
  }
  found() {
    clearInterval(this.knockTimer); clearTimeout(this.founderTimer);
    this.phase = 'in';
    if (!this.state.hostUid) this.state.hostUid = this.me;
    this.addMember(this.me, this.prof(), this.joinedAt);
    this.emit('phase', 'in');
    this.afterIn();
  }
  afterIn() {
    this.net.setRoom(this.state.visibility === 'public' ? { id: this.id, name: this.state.name } : { id: '', name: 'Private room' });
    this.publishListing();
    clearInterval(this.listingTimer);
    this.listingTimer = setInterval(() => this.publishListing(), 30000);
    this.sendMe();
    this.askConsent(); // a recording or broadcast may already be running
    this.emit('update');
  }
  addMember(uid, prof, joinedAt) {
    const isNew = !this.members.has(uid);
    const m = this.members.get(uid) || { uid, mic: false, cam: false, screen: false, hand: false, consent: null };
    Object.assign(m, { prof: prof || m.prof || { name: 'Student' }, joinedAt: joinedAt || m.joinedAt || Date.now() });
    this.members.set(uid, m);
    if (isNew) {
      this.att.push({ uid, name: m.prof.name, join: Date.now(), leave: 0 });
      if (uid !== this.me && this.phase === 'in') this.emit('joined', m);
    }
    return m;
  }
  removeMember(uid, why) {
    const m = this.members.get(uid);
    this.closePeer(uid);
    if (!m) return;
    this.members.delete(uid);
    const a = [...this.att].reverse().find((x) => x.uid === uid && !x.leave);
    if (a) a.leave = Date.now();
    if (this.state.recording && this.state.recording.by === uid) this.state.recording = null;
    this.emit('left', { m, why });
    this.emit('update');
    this.publishListing();
  }

  // ------------------------------------------------------------------ signaling
  async send(body, to) {
    if (!this.bus) return;
    const env = await C.seal(this.idn, { ...body, room: this.id, ts: Date.now(), to });
    const box = await C.encrypt(this.key, env);
    this.bus.publish(T('r/' + this.topic + (to ? '/u/' + to : '/a')), { mid: C.randId(), box });
  }
  async _sig(m) {
    if (!m.box) return;
    const env = await C.open(await C.decrypt(this.key, m.box));
    if (!env) return;
    const b = env.body, from = env.from.uid;
    if (from === this.me || b.room !== this.id || Math.abs(Date.now() - b.ts) > 90000) return;
    if (b.to && b.to !== this.me) return;
    if (this.net.isBanned(from) && b.t !== 'deny') return;
    switch (b.t) {
      case 'knock': return this.onKnock(from, b);
      case 'deny': if (this.phase === 'knocking' || this.phase === 'waiting') this.denied(b.reason); return;
      case 'wait': if (this.phase === 'knocking') { this.phase = 'waiting'; clearTimeout(this.founderTimer); this.emit('phase', 'waiting'); } return;
      case 'admit': return this.onAdmit(from, b);
      case 'admitted': return this.onAdmitted(from, b);
      case 'knock-done': this.knocks.delete(b.uid); this.emit('knocks'); return;
      case 'offer': return this.onOffer(from, b);
      case 'answer': return this.onAnswer(from, b);
      case 'ice': return this.onIce(from, b);
      case 'beat': return this.onBeat(from, b);
      case 'kick': return this.onKick(from, b);
      case 'bye': if (this.members.has(from)) this.removeMember(from, 'left'); return;
      default: return this.onSig(from, b);
      case 'end':
        if (this.phase === 'in' && this.members.has(from) && this.canModerate(from)) {
          this.emit('ended', this.members.get(from).prof.name); this.leave(false, 'ended');
        }
        return;
    }
  }
  onKnock(from, b) {
    if (this.phase === 'knocking') {
      // Two people opening an empty room at once: the smaller uid founds it.
      if (this.me < from && this.founderAllowed()) this.found(); else return;
    }
    if (this.phase !== 'in') return;
    if (this.members.has(from) && (this.peerUp(from) || Date.now() - (this.members.get(from).admittedAt || 0) < 8000)) return;
    const st = this.state;
    const gate = this.actingHost() === this.me;
    const deny = (reason) => gate && this.send({ t: 'deny', reason }, from);
    if (st.bans.includes(from) || this.net.isBanned(from)) return deny('banned');
    if ((st.kicked[from] || 0) > Date.now()) return deny('removed');
    if (this.members.size >= st.cap && from !== st.hostUid) return deny('full');
    if (st.locked && from !== st.hostUid && !this.canModerate(from)) return deny('locked');
    const preApproved = from === st.hostUid || st.invited.includes(from) || this.net.policy.globalMods.includes(from) || st.mods.includes(from);
    if (st.inviteOnly && !preApproved) {
      if (!this.knocks.has(from)) {
        this.knocks.set(from, { uid: from, prof: b.prof, joinedAt: b.joinedAt, at: Date.now() });
        this.emit('knocks');
        if (this.canModerate()) this.emit('knock', this.knocks.get(from));
      }
      if (gate) this.send({ t: 'wait' }, from);
      return;
    }
    if (gate) this.admit(from, b.prof, b.joinedAt);
  }
  admit(uid, prof, joinedAt) {
    if (!this.canModerate()) return;
    const k = this.knocks.get(uid);
    prof = prof || (k && k.prof); joinedAt = joinedAt || (k && k.joinedAt) || Date.now();
    this.knocks.delete(uid); this.emit('knocks');
    this.addMember(uid, prof, joinedAt);
    this.send({ t: 'admitted', uid, prof, joinedAt });
    this.members.get(uid).admittedAt = Date.now();
    const members = [...this.members.values()].map((m) => this.memberSummary(m));
    this.send({ t: 'admit', members, state: this.publicState() }, uid);
    this.send({ t: 'knock-done', uid });
    if (this.me < uid) this.connect(uid);
    this.flushPendingOffer(uid);
    this.emit('update'); this.publishListing();
  }
  flushPendingOffer(uid) {
    const q = this.pendingOffers.get(uid);
    if (q) { this.pendingOffers.delete(uid); this.onOffer(uid, q).catch((e) => console.warn('offer', e)); }
  }
  reject(uid) {
    this.knocks.delete(uid); this.emit('knocks');
    this.send({ t: 'deny', reason: 'rejected' }, uid);
    this.send({ t: 'knock-done', uid });
  }
  onAdmit(from, b) {
    if (this.phase !== 'knocking' && this.phase !== 'waiting') return;
    if (this.leftGroup && this.leftGroup.until > Date.now() && this.leftGroup.who.includes(from)) return;
    clearInterval(this.knockTimer); clearTimeout(this.founderTimer);
    this.phase = 'in';
    Object.assign(this.state, b.state || {});
    for (const m of b.members) this.addMember(m.uid, m.prof, m.joinedAt);
    this.addMember(this.me, this.prof(), this.joinedAt);
    this.emit('phase', 'in');
    for (const m of b.members) if (m.uid !== this.me && this.me < m.uid) this.connect(m.uid);
    for (const m of b.members) this.flushPendingOffer(m.uid);
    this.afterIn();
    // Ask for history if the acting host's data channel doesn't deliver it soon.
    setTimeout(() => { if (!this.synced) { const p = [...this.peers.values()].find((x) => x.ctl.readyState === 'open'); if (p) this.ctl(p.uid, { t: 'sync-req' }); } }, 6000);
  }
  onAdmitted(from, b) {
    if (this.phase !== 'in' || !this.members.has(from) || !this.canModerate(from)) return;
    this.knocks.delete(b.uid); this.emit('knocks');
    this.addMember(b.uid, b.prof, b.joinedAt);
    if (this.me < b.uid) this.connect(b.uid);
    this.flushPendingOffer(b.uid);
    this.emit('update');
  }
  denied(reason) {
    this.phase = 'denied';
    this.emit('phase', 'denied:' + reason);
    this.leave(true);
  }
  beat() {
    if (this.phase !== 'in') return;
    this.send({ t: 'beat', n: this.members.size, acting: this.actingHost(), prof: this.prof(), joinedAt: this.joinedAt, ...this.beatExtra() });
    // Drop members whose connection never came up / died and who stopped beating.
    const now = Date.now();
    for (const [uid, m] of this.members) {
      if (uid === this.me) continue;
      const p = this.peers.get(uid);
      const seen = Math.max(m.lastBeat || 0, m.joinedAt || 0, (p && p.lastUp) || 0);
      if (!this.peerUp(uid) && now - seen > (this.ghostMs || 40000)) this.removeMember(uid, 'lost');
    }
  }
  beatExtra() { return {}; }
  memberSummary(m) { return { uid: m.uid, prof: m.prof, joinedAt: m.joinedAt }; }
  onSig() {}
  onBeat(from, b) {
    if (this.phase !== 'in') return;
    const m = this.members.get(from);
    if (m) {
      m.lastBeat = Date.now();
      if (!this.peers.has(from) && this.me < from) this.connect(from);
      return;
    }
    // Split brain (two groups formed for the same room): the smaller group re-joins the bigger.
    const mine = this.members.size, mineActing = this.actingHost();
    // (b.acting unknown to me = really another group, not just a newcomer I have not heard of yet)
    const other = mine === 1 || (typeof b.acting === 'string' && !!b.acting && !this.members.has(b.acting));
    if (other && (b.n > mine || (b.n === mine && b.acting < mineActing))) {
      this.leftGroup = { who: [...this.members.keys()], until: Date.now() + 25000 }; // do not let them pull me back in
      for (const u of [...this.members.keys()]) if (u !== this.me) this.removeMember(u, 'lost');
      this.members.clear(); this.att = []; this.synced = false;
      this.phase = 'knocking'; this.emit('phase', 'knocking');
      clearInterval(this.knockTimer); clearTimeout(this.founderTimer);
      this.knockTimer = setInterval(() => this.knock(), 2500); this.knock();
      this.founderTimer = setTimeout(() => this.maybeFound(), 9000); // the other group may be gone by now
    }
  }

  // ------------------------------------------------------------------ WebRTC mesh
  iceServers() { return ICE_SERVERS.concat((this.s.turn || []).filter((t) => t && t.urls)); }
  newPeer(uid, pcid, initiator) {
    this.closePeer(uid);
    const pc = new RTCPeerConnection({ iceServers: this.iceServers() });
    const p = { uid, pc, pcid, initiator, pendingIce: this.iceStash[uid + ':' + pcid] || [], q: [], streams: {}, net: { q: 'connecting' }, sendVideo: true, lastUp: Date.now() };
    p.ctl = pc.createDataChannel('ctl', { negotiated: true, id: 0 });
    p.file = pc.createDataChannel('file', { negotiated: true, id: 1 });
    p.file.binaryType = 'arraybuffer';
    p.file.bufferedAmountLowThreshold = 1 << 18;
    p.ctl.onopen = () => this.ctlOpen(p);
    p.ctl.onmessage = (e) => { try { this.onCtl(uid, JSON.parse(e.data)); } catch (err) { console.warn(err); } };
    p.file.onmessage = (e) => this.onFileData(uid, e.data);
    pc.onicecandidate = (e) => { if (e.candidate) this.send({ t: 'ice', cand: e.candidate.toJSON(), pc: pcid }, uid); };
    pc.ontrack = (e) => {
      const slot = pc.getTransceivers().indexOf(e.transceiver);
      const key = slot === SLOT_AUDIO ? 'audio' : slot === SLOT_CAM ? 'cam' : 'screen';
      p.streams[key] = new MediaStream([e.track]);
      if (key === 'audio') this.attachAudio(p);
      this.emit('media', uid);
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      p.net.state = st;
      if (st === 'connected') { p.lastUp = Date.now(); clearTimeout(p.restartT); this.applyBitrate(); }
      if ((st === 'disconnected' || st === 'failed') && p.initiator) {
        clearTimeout(p.restartT);
        p.restartT = setTimeout(() => this.iceRestart(p), st === 'failed' ? 500 : 4000);
      }
      this.emit('peer', uid);
    };
    this.peers.set(uid, p);
    return p;
  }
  localTrack(slot, p) {
    if (slot === SLOT_AUDIO) return this.media.audio;
    if (slot === SLOT_CAM) return this.media.camOn && p.sendVideo && !this.state.videoOff[this.me] ? this.media.cam : null;
    return this.canShare(this.me) ? this.media.screen : null;
  }
  connect(uid) { return this._connect(uid).catch((e) => { if (this.phase === 'in') console.warn('connect', e); }); }
  async _connect(uid) {
    if (this.peerUp(uid)) return;
    const p = this.newPeer(uid, C.randId(6), true);
    for (const slot of [SLOT_AUDIO, SLOT_CAM, SLOT_SCREEN]) {
      const tr = p.pc.addTransceiver(slot === SLOT_AUDIO ? 'audio' : 'video', { direction: 'sendrecv' });
      await syncSender(tr.sender, () => this.localTrack(slot, p));
    }
    const offer = await p.pc.createOffer();
    await p.pc.setLocalDescription(offer);
    if (this.peers.get(uid) !== p) return;
    this.send({ t: 'offer', sdp: p.pc.localDescription.sdp, pc: p.pcid }, uid);
    // If the other side never answers (e.g. stale member), retry once.
    p.answerT = setTimeout(() => { if (this.peers.get(uid) === p && !p.pc.remoteDescription && this.members.has(uid)) this.connect(uid); }, 12000);
  }
  async iceRestart(p) {
    if (this.peers.get(p.uid) !== p || !this.members.has(p.uid)) return;
    if (p.pc.connectionState === 'connected') return;
    try {
      const offer = await p.pc.createOffer({ iceRestart: true });
      await p.pc.setLocalDescription(offer);
      this.send({ t: 'offer', sdp: p.pc.localDescription.sdp, pc: p.pcid }, p.uid);
      this.emit('peer', p.uid);
      p.restartT = setTimeout(() => { if (p.pc.connectionState !== 'connected') this.connect(p.uid); }, 15000);
    } catch (e) { this.connect(p.uid); }
  }
  async onOffer(from, b) {
    if (this.phase !== 'in' || !this.members.has(from)) {
      if (this.phase === 'left' || this.phase === 'denied') return;
      this.pendingOffers.set(from, b);
      setTimeout(() => { if (this.pendingOffers.get(from) === b) this.pendingOffers.delete(from); }, 20000);
      return;
    }
    let p = this.peers.get(from);
    const fresh = !p || p.pcid !== b.pc;
    if (fresh) p = this.newPeer(from, b.pc, false);
    await p.pc.setRemoteDescription({ type: 'offer', sdp: b.sdp });
    if (fresh) {
      const trs = p.pc.getTransceivers();
      for (let i = 0; i < trs.length && i < 3; i++) {
        trs[i].direction = 'sendrecv';
        await syncSender(trs[i].sender, () => this.localTrack(i, p));
      }
    }
    const ans = await p.pc.createAnswer();
    await p.pc.setLocalDescription(ans);
    this.send({ t: 'answer', sdp: p.pc.localDescription.sdp, pc: p.pcid }, from);
    for (const c of p.pendingIce.splice(0)) p.pc.addIceCandidate(c).catch(() => {});
  }
  async onAnswer(from, b) {
    const p = this.peers.get(from);
    if (!p || p.pcid !== b.pc || p.pc.signalingState !== 'have-local-offer') return;
    clearTimeout(p.answerT);
    await p.pc.setRemoteDescription({ type: 'answer', sdp: b.sdp });
    for (const c of p.pendingIce.splice(0)) p.pc.addIceCandidate(c).catch(() => {});
  }
  onIce(from, b) {
    const p = this.peers.get(from);
    if (!p || p.pcid !== b.pc) {
      const k = from + ':' + b.pc;
      (this.iceStash[k] = this.iceStash[k] || []).push(b.cand);
      setTimeout(() => delete this.iceStash[k], 30000);
      return;
    }
    if (p.pc.remoteDescription) p.pc.addIceCandidate(b.cand).catch(() => {});
    else p.pendingIce.push(b.cand);
  }
  closePeer(uid) {
    const p = this.peers.get(uid);
    if (!p) return;
    clearTimeout(p.restartT); clearTimeout(p.answerT);
    try { p.pc.close(); } catch (e) {}
    if (p.audioEl) { p.audioEl.srcObject = null; p.audioEl.remove(); }
    this.peers.delete(uid);
    this.emit('media', uid);
  }
  attachAudio(p) {
    if (!p.audioEl) {
      p.audioEl = document.createElement('audio');
      p.audioEl.autoplay = true; p.audioEl.style.display = 'none';
      document.body.appendChild(p.audioEl);
    }
    p.audioEl.srcObject = p.streams.audio;
    if (this.s.speaker && p.audioEl.setSinkId) p.audioEl.setSinkId(this.s.speaker).catch(() => {});
    p.audioEl.play().catch(() => this.emit('autoplay-blocked'));
    this.applyAudioRules();
  }
  setSpeaker(id) {
    this.s.speaker = id;
    for (const p of this.peers.values()) if (p.audioEl && p.audioEl.setSinkId) p.audioEl.setSinkId(id).catch(() => {});
  }
  // Receiver-side enforcement of mutes, pause and personal blocks.
  applyAudioRules() {
    const blocked = store.u.get('blocked', []);
    const paused = this.state.session === 'paused';
    for (const p of this.peers.values()) {
      if (!p.audioEl) continue;
      const hm = this.state.hardMuted[p.uid];
      const muted = (hm && (hm < 0 || hm > Date.now())) || blocked.includes(p.uid) || (paused && !this.canModerate(p.uid)) || p.localMute;
      p.audioEl.muted = !!muted;
    }
  }
  async mediaChanged() {
    // hard-mute: the host has muted me, so refuse to transmit audio
    const hm = this.state.hardMuted[this.me];
    if (this.media.micOn && hm && (hm < 0 || hm > Date.now())) { this.media.forceMicOff(); this.emit('toast', 'You are muted by the host.'); }
    this.sendMe(); // others hide the picture at once instead of showing a frozen frame
    this.emit('update');
    await this.updateSenders();
  }
  async updateSenders() {
    for (const p of this.peers.values()) {
      const trs = p.pc.getTransceivers();
      for (let i = 0; i < trs.length && i < 3; i++) {
        await syncSender(trs[i].sender, () => this.localTrack(i, p));
      }
    }
    this.applyBitrate();
  }
  applyBitrate() {
    const n = Math.max(1, this.peers.size);
    const low = this.s.lowBandwidth;
    const cam = low ? 120000 : Math.max(150000, Math.min(900000, Math.round(1500000 / n)));
    const scr = low ? 300000 : Math.max(400000, Math.min(2000000, Math.round(3000000 / n)));
    const aud = this.media.screenAudio ? 128000 : 40000;
    for (const p of this.peers.values()) {
      const trs = p.pc.getTransceivers();
      [[SLOT_AUDIO, aud], [SLOT_CAM, cam], [SLOT_SCREEN, scr]].forEach(([slot, br]) => {
        const s = trs[slot] && trs[slot].sender;
        if (!s || !s.track) return;
        const prm = s.getParameters();
        if (!prm.encodings || !prm.encodings.length) return;
        prm.encodings[0].maxBitrate = br;
        if (slot === SLOT_CAM) prm.encodings[0].scaleResolutionDownBy = low ? 2 : (n > 5 ? 1.5 : 1);
        s.setParameters(prm).catch(() => {});
      });
    }
  }
  async pollStats() {
    let worst = 'good';
    for (const p of this.peers.values()) {
      if (p.pc.connectionState !== 'connected') { if (p.pc.connectionState !== 'new') worst = 'poor'; p.net.q = p.pc.connectionState; continue; }
      try {
        const st = await p.pc.getStats();
        let rtt = 0, lost = 0, recv = 0, relay = false;
        st.forEach((r) => {
          if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') {
            rtt = (r.currentRoundTripTime || 0) * 1000;
            const lc = st.get(r.localCandidateId); if (lc && lc.candidateType === 'relay') relay = true;
          }
          if (r.type === 'inbound-rtp') { lost += r.packetsLost || 0; recv += r.packetsReceived || 0; }
        });
        const dLost = lost - (p.prevLost || 0), dRecv = recv - (p.prevRecv || 0);
        p.prevLost = lost; p.prevRecv = recv;
        const loss = dRecv + dLost > 0 ? dLost / (dRecv + dLost) : 0;
        const q = rtt > 400 || loss > 0.08 ? 'poor' : rtt > 200 || loss > 0.03 ? 'fair' : 'good';
        p.net = { ...p.net, q, rtt: Math.round(rtt), loss: Math.round(loss * 1000) / 10, relay };
        if (q === 'poor' || (q === 'fair' && worst === 'good')) worst = q;
      } catch (e) {}
    }
    this.quality = this.bus && !this.bus.online() && !this.peers.size ? 'offline' : worst;
    this.emit('stats', this.quality);
  }
  measureLevels() {
    if (!this.ac) { try { this.ac = new AudioContext(); } catch (e) { return; } }
    if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    const sources = this.levelSources();
    const speaking = [];
    for (const [uid, track] of sources) {
      let a = this.levels.get(uid);
      if (!track) { if (a) a.level = 0; continue; }
      if (!a || a.track !== track) {
        try {
          const src = this.ac.createMediaStreamSource(new MediaStream([track]));
          const an = this.ac.createAnalyser(); an.fftSize = 512; src.connect(an);
          a = { track, an, buf: new Uint8Array(512), level: 0 };
          this.levels.set(uid, a);
        } catch (e) { continue; }
      }
      a.an.getByteTimeDomainData(a.buf);
      let sum = 0; for (const v of a.buf) { const x = (v - 128) / 128; sum += x * x; }
      a.level = Math.sqrt(sum / a.buf.length);
      if (a.level > 0.04) speaking.push(uid);
    }
    const key = speaking.sort().join();
    if (key !== this.speakingKey) { this.speakingKey = key; this.speaking = new Set(speaking); this.emit('speaking', this.speaking); }
  }

  medianRtt() {
    const v = [...this.peers.values()].map((p) => p.net && p.net.rtt).filter((x) => x > 0).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : 0;
  }
  levelSources() {
    const sources = [[this.me, this.media.micOn && this.media.mic ? this.media.mic : null]];
    for (const p of this.peers.values()) sources.push([p.uid, p.streams.audio && p.streams.audio.getAudioTracks()[0]]);
    return sources;
  }
  resumeAudio() { for (const p of this.peers.values()) if (p.audioEl) p.audioEl.play().catch(() => {}); if (this.ac) this.ac.resume().catch(() => {}); }
  // Remote stream of a participant: kind 'cam' | 'screen' | 'audio'.
  streamOf(uid, kind) { const p = this.peers.get(uid); return p ? p.streams[kind] || null : null; }

  // ------------------------------------------------------------------ data channel
  ctl(uid, obj) {
    const p = this.peers.get(uid);
    if (!p) return;
    const s = JSON.stringify(obj);
    if (p.ctl.readyState === 'open') { try { p.ctl.send(s); } catch (e) {} } else p.q.push(s);
  }
  bcast(obj) { for (const uid of this.peers.keys()) this.ctl(uid, obj); }
  ctlOpen(p) {
    p.lastUp = Date.now();
    for (const s of p.q.splice(0)) p.ctl.send(s);
    this.ctl(p.uid, this.meMsg());
    const m = this.members.get(p.uid);
    if (m && m.joinedAt > this.joinedAt && this.actingHost() === this.me) this.ctl(p.uid, this.syncMsg());
    if (this.s.audioOnly) this.ctl(p.uid, { t: 'prefs', noVideo: true });
    this.emit('update');
  }
  meMsg() {
    const m = this.members.get(this.me) || {};
    return {
      t: 'me', prof: this.prof(), joinedAt: this.joinedAt, mic: this.media.micOn, cam: this.media.camOn && !this.state.videoOff[this.me],
      screen: !!this.media.screen && this.canShare(this.me), sa: !!this.media.screenAudio && this.canShare(this.me), hand: !!m.hand, handAt: m.handAt || 0, consent: m.consent ?? null, cid: m.cid || '',
    };
  }
  sendMe() {
    const m = this.members.get(this.me);
    if (m) { const mm = this.meMsg(); Object.assign(m, { mic: mm.mic, cam: mm.cam, screen: mm.screen, sa: mm.sa }); }
    this.bcast(this.meMsg());
  }
  publicState() { const s = { ...this.state }; return s; }
  syncMsg() {
    return {
      t: 'sync', state: this.publicState(), chat: this.chat.filter((c) => !c.to).slice(-200),
      polls: [...this.polls.values()], wb: this.wb.slice(-4000), wbPages: this.wbPages, wbPagesTs: this.wbPagesTs, wbShow: this.wbShow,
      files: [...this.files.values()].map(fileMeta), att: this.att,
    };
  }
  onCtl(uid, b) {
    const m = this.members.get(uid);
    if (!m) return;
    if (this.state.bans.includes(uid)) { this.closePeer(uid); return; }
    const priv = this.canModerate(uid);
    if (typeof b.t === 'string' && b.t.startsWith('wb') && !this.canDraw(uid)) {
      const now = Date.now(); this.wbHeld = this.wbHeld.filter((x) => now - x.at < 6000).slice(-200); this.wbHeld.push({ uid, b, at: now });
      return;
    }
    switch (b.t) {
      case 'me': {
        const wasHand = m.hand;
        Object.assign(m, { prof: b.prof || m.prof, mic: !!b.mic, cam: !!b.cam, screen: !!b.screen, sa: !!b.sa, hand: !!b.hand, handAt: b.handAt || 0, consent: b.consent ?? null, cid: String(b.cid || '').slice(0, 40) });
        if (b.joinedAt && !m.joinedAt) m.joinedAt = b.joinedAt;
        if (b.hand && !wasHand) this.emit('hand', m);
        this.emit('update'); this.emit('media', uid);
        break;
      }
      case 'sync':
        if (!priv && this.synced) break;
        this.synced = true;
        if (b.state) { this.state = { ...this.state, ...b.state }; this.persistIfHost(); }
        mergeById(this.chat, b.chat || []);
        for (const pl of b.polls || []) this.polls.set(pl.id, pl);
        if (b.wb && b.wb.length) { const ids = new Set(this.wb.map((s) => s.id)); for (const s of b.wb) if (!ids.has(s.id) && okStroke(s)) this.wb.push(s); }
        if (Array.isArray(b.wbPages) && b.wbPages.length && (b.wbPagesTs || 0) >= this.wbPagesTs) { this.wbPages = cleanPages(b.wbPages); this.wbPagesTs = b.wbPagesTs || 0; this.emit('wb-pages'); }
        for (const f of b.files || []) if (!this.files.has(f.id)) this.files.set(f.id, { ...f, holders: f.holders || [f.from] });
        if (b.wbShow && typeof b.wbShow === 'object') { this.wbShow = { on: !!b.wbShow.on, pg: String(b.wbShow.pg || '') }; if (this.wbShow.on) this.emit('wb-open', true); if (this.wbShow.pg) this.emit('wb-goto', this.wbShow.pg); }
        if (b.att && priv) mergeAtt(this.att, b.att);
        this.applyAudioRules(); this.updateSenders(); this.askConsent();
        this.emit('chat'); this.emit('polls'); this.emit('wb-full'); this.emit('files'); this.emit('update');
        break;
      case 'sync-req': this.ctl(uid, this.syncMsg()); break;
      case 'state': this.applyPatch(uid, b.patch); break;
      case 'chat': this.onChat(uid, b.msg); break;
      case 'chat-del': {
        const c = this.chat.find((x) => x.id === b.id);
        if (c && (priv || c.from === uid)) { c.deleted = true; c.text = ''; c.file = null; this.saveHist(); this.emit('chat'); }
        break;
      }
      case 'react': this.emit('react', { uid, emoji: String(b.emoji).slice(0, 8) }); break;
      case 'lower': if (priv && b.uid === this.me) this.setHand(false); break;
      case 'kick': this.onKick(uid, b); break;
      case 'warn': if (priv && b.uid === this.me) this.emit('warn', { by: m.prof.name, text: String(b.text || '').slice(0, 300) }); break;
      case 'ask-unmute': if (priv && b.uid === this.me) this.emit('ask-unmute', { by: m.prof.name }); break;
      case 'report': if (this.canModerate()) { this.reports = this.reports || []; this.reports.push({ ...b.r, by: uid, byName: m.prof.name, at: Date.now() }); this.emit('reports'); this.emit('toast', 'New report from ' + m.prof.name); } break;
      case 'prefs': { const p = this.peers.get(uid); if (p) { p.sendVideo = !b.noVideo; this.updateSenders(); } break; }
      case 'poll': if (this.state.polls === 'all' || priv) { this.polls.set(b.poll.id, { ...b.poll, by: uid, votes: {} }); this.emit('polls'); this.emit('poll-new', b.poll); } break;
      case 'vote': { const pl = this.polls.get(b.id); if (pl && !pl.closed) { pl.votes[uid] = (b.choice || []).slice(0, 20); this.emit('polls'); } break; }
      case 'poll-close': { const pl = this.polls.get(b.id); if (pl && (pl.by === uid || priv)) { pl.closed = true; this.emit('polls'); } break; }
      case 'poll-del': { const pl = this.polls.get(b.id); if (pl && (pl.by === uid || priv)) { this.polls.delete(b.id); this.emit('polls'); } break; }
      case 'wb': if (okStroke(b.s)) { const i = this.wb.findIndex((s) => s.id === b.s.id); b.s.by = uid; if (i >= 0) this.wb[i] = b.s; else this.wb.push(b.s); this.emit('wb', b.s); } break;
      case 'wb-move': { const s = this.wb.find((x) => x.id === b.id); if (s && Array.isArray(b.pts) && b.pts.length === 4) { s.pts = b.pts.map(Number); this.emit('wb', s); } } break;
      case 'wb-pages': if (Array.isArray(b.pages) && b.pages.length && (b.ts || 0) > this.wbPagesTs) { this.wbPages = cleanPages(b.pages); this.wbPagesTs = b.ts; this.emit('wb-pages'); } break;
      case 'wb-page-del': this.applyPageDel(b.id); break;
      case 'wb-goto': this.wbShow.pg = String(b.pg || ''); this.emit('wb-goto', this.wbShow.pg); break;
      case 'wb-undo': { const i = this.wb.findIndex((s) => s.id === b.id); if (i >= 0) { this.wb.splice(i, 1); this.emit('wb-full'); } break; }
      case 'wb-clear': { this.wb = b.pg ? this.wb.filter((s) => (s.pg || 'p1') !== b.pg) : []; this.emit('wb-full'); } break;
      case 'wb-open': this.wbShow.on = !!b.open; this.emit('wb-open', !!b.open); break;
      case 'file': if (this.net.policy.allowFileSharing) { this.files.set(b.f.id, { ...b.f, from: uid, holders: [uid] }); this.emit('files'); } break;
      case 'file-have': { const f = this.files.get(b.id); if (f && !f.holders.includes(uid)) f.holders.push(uid); break; }
      case 'file-req': this.serveFile(uid, b.id); break;
      case 'file-del': { const f = this.files.get(b.id); if (f && (f.from === uid || priv)) { this.files.delete(b.id); this.emit('files'); } break; }
      case 'rec': if (priv) { this.state.recording = b.on ? { by: uid, at: Date.now(), kind: b.kind === 'live' ? 'live' : 'rec', id: String(b.id || '').slice(0, 40) } : null; if (!b.on) this.emit('rec-off'); this.askConsent(); this.emit('update'); } break;
      case 'end': if (priv) { this.emit('ended', m.prof.name); this.leave(false, 'ended'); } break;
      case 'typing': this.emit('typing', uid); break;
    }
  }

  // ------------------------------------------------------------------ host / moderator actions
  patch(patch) {
    if (!this.canModerate()) return false;
    const ok = {};
    for (const k of Object.keys(patch)) if (!HOST_ONLY.includes(k) || this.isHost()) ok[k] = patch[k];
    this.applyPatch(this.me, ok);
    this.bcast({ t: 'state', patch: ok });
    return true;
  }
  applyPatch(uid, patch) {
    if (!patch || !this.canModerate(uid)) return;
    const hostOk = uid === this.state.hostUid || this.isHost(uid);
    const before = { ...this.state }, oldPresenter = this.presenterUid();
    for (const k of Object.keys(patch)) {
      if (!(k in DEFAULT_ROOM_STATE)) continue;
      if (HOST_ONLY.includes(k) && !hostOk) continue;
      this.state[k] = patch[k];
    }
    if (patch.hardMuted && this.state.hardMuted[this.me] && !before.hardMuted[this.me]) {
      this.media.setMic(false); this.emit('toast', 'A host muted your microphone.');
    }
    if (patch.videoOff && this.state.videoOff[this.me] && !before.videoOff[this.me]) {
      this.media.setCam(false); this.emit('toast', 'A host turned off your camera.');
    }
    if (patch.screenShare && !this.canShare(this.me) && this.media.screen) this.media.stopScreen();
    const pres = this.presenterUid();
    if (pres !== oldPresenter) this.emit('presenter', { uid: pres, was: oldPresenter });
    if (this.wbHeld.length) { const h = this.wbHeld.filter((x) => this.canDraw(x.uid) && Date.now() - x.at < 6000); this.wbHeld = this.wbHeld.filter((x) => !h.includes(x)); for (const x of h) this.onCtl(x.uid, x.b); }
    if (patch.session && patch.session !== before.session) this.emit('session', patch.session);
    this.persistIfHost();
    this.applyAudioRules(); this.updateSenders(); this.sendMe();
    this.publishListing();
    this.emit('update');
  }
  persistIfHost() {
    if (this.me !== this.state.hostUid) return;
    const s = { ...this.state, recording: null, session: 'idle', kicked: {} };
    store.u.set('room:' + this.id, { ...(store.u.get('room:' + this.id) || {}), id: this.id, state: s, password: this.info.password || '', t: Date.now() });
  }
  canShare(uid) { return this.net.policy.allowScreenShare && (this.state.screenShare === 'all' || this.canModerate(uid) || (this.state.large && this.state.speakers.includes(uid))); }
  mute(uid, minutes) {
    const hm = { ...this.state.hardMuted, [uid]: minutes ? Date.now() + minutes * 60000 : -1 };
    this.patch({ hardMuted: hm });
    if (minutes) setTimeout(() => this.unmuteAllow(uid, true), minutes * 60000);
  }
  unmuteAllow(uid, silent) {
    const hm = { ...this.state.hardMuted }; delete hm[uid];
    this.patch({ hardMuted: hm });
    if (!silent) this.ctl(uid, { t: 'ask-unmute', uid });
  }
  muteAll() {
    const hm = { ...this.state.hardMuted };
    for (const uid of this.members.keys()) if (!this.canModerate(uid)) hm[uid] = -1;
    this.patch({ hardMuted: hm });
  }
  unmuteAll() { this.patch({ hardMuted: {} }); }
  setVideoOff(uid, off) {
    const v = { ...this.state.videoOff };
    if (off) v[uid] = true; else delete v[uid];
    this.patch({ videoOff: v });
  }
  setMod(uid, on) {
    if (!this.isHost()) return;
    const mods = this.state.mods.filter((x) => x !== uid);
    if (on) mods.push(uid);
    this.patch({ mods });
  }
  transferHost(uid) { if (this.isHost()) this.patch({ hostUid: uid, mods: [...new Set([...this.state.mods, this.me])].filter((x) => x !== uid) }); } // the old host stays on as co-host
  kick(uid, { ban = false, reason = '' } = {}) {
    if (!this.canModerate() || uid === this.state.hostUid) return;
    if (this.role(uid) === 'mod' && !this.isHost()) return;
    const b = { t: 'kick', uid, ban, reason };
    this.bcast(b);
    this.send(b);
    this.onKick(this.me, b);
  }
  onKick(from, b) {
    if (!this.canModerate(from)) return;
    if (b.uid === this.me) { if (this.phase === 'left') return; this.emit('kicked', { ban: b.ban, reason: b.reason }); this.leave(false, b.ban ? 'banned' : 'removed'); return; }
    if (b.ban && !this.state.bans.includes(b.uid)) this.state.bans = [...this.state.bans, b.uid];
    this.state.kicked = { ...this.state.kicked, [b.uid]: Date.now() + 10 * 60000 };
    this.persistIfHost();
    this.removeMember(b.uid, b.ban ? 'banned' : 'removed');
  }
  unban(uid) { this.patch({ bans: this.state.bans.filter((x) => x !== uid) }); }
  warn(uid, text) { this.ctl(uid, { t: 'warn', uid, text }); }
  lowerHand(uid) { if (uid === this.me) this.setHand(false); else this.ctl(uid, { t: 'lower', uid }); }
  invite(uid) {
    if (!this.state.invited.includes(uid)) {
      if (this.canModerate()) this.patch({ invited: [...this.state.invited, uid] });
      else this.state.invited.push(uid);
    }
  }
  setSession(s) {
    const p = { session: s };
    if (s === 'live' && !this.state.sessionStart) p.sessionStart = Date.now();
    if (s === 'paused') p.pausedAt = Date.now();
    this.patch(p);
  }
  endForAll() {
    if (!this.canModerate()) return;
    this.bcast({ t: 'end' });
    // also via signaling (repeated: broker delivery is best-effort), for peers without an open channel
    this.send({ t: 'end' });
    setTimeout(() => this.send({ t: 'end' }), 450);
    setTimeout(() => this.send({ t: 'end' }), 950);
    this.publishStats();
    setTimeout(() => this.leave(false, 'ended'), 1300);
  }
  // kind: 'rec' = saved on this computer, 'live' = broadcast on YouTube.
  setRecording(on, kind = 'rec') {
    if (!this.canModerate()) return;
    const id = on ? C.randId() : '';
    this.state.recording = on ? { by: this.me, at: Date.now(), kind, id } : null;
    this.bcast({ t: 'rec', on, kind, id });
    const m = this.members.get(this.me); if (m) { m.consent = on ? true : null; m.cid = id; }
    this.sendMe();
    this.emit('update');
  }
  // Once per recording / broadcast (also when I join while it is already running): a recording is
  // announced to everyone; a public YouTube broadcast asks each person first.
  askConsent() {
    const r = this.state.recording, m = this.members.get(this.me);
    if (!r || !m || r.by === this.me || this.askedFor === (r.id || r.at)) return;
    this.askedFor = r.id || r.at;
    m.consent = null; m.cid = '';
    const by = this.members.get(r.by);
    this.emit(r.kind === 'live' ? 'rec-request' : 'rec-notice', { by: by ? by.prof.name : 'The host', kind: r.kind || 'rec' });
  }
  setConsent(ok) {
    const m = this.members.get(this.me), r = this.state.recording;
    if (m) { m.consent = ok; m.cid = (r && r.id) || ''; }
    this.sendMe();
    this.emit('update');
  }
  // May this person's picture and voice be captured now? Local recordings include everyone (they are
  // told). A YouTube broadcast needs a "yes" given for exactly this broadcast.
  consented(uid) {
    if (uid === this.me) return true;
    const m = this.members.get(uid), r = this.state.recording;
    if (!m || !r) return false;
    // 1.x apps still ask their user; a "no" given there is respected
    if (r.kind !== 'live') return !(m.consent === false && !m.cid);
    return m.consent === true && m.cid === r.id;
  }
  reportUser(uid, reason, msgId, toAdmin) {
    const target = this.members.get(uid);
    const r = { uid, name: target ? target.prof.name : '', reason, msgId, room: this.id, roomName: this.state.name };
    this.bcast({ t: 'report', r });
    if (toAdmin) {
      const c = msgId && this.chat.find((x) => x.id === msgId);
      this.net.report({ ...r, evidence: c ? c.text : '' });
    }
  }

  // ------------------------------------------------------------------ student actions
  setHand(on) {
    const m = this.members.get(this.me);
    if (!m) return;
    m.hand = on; m.handAt = on ? Date.now() : 0;
    this.sendMe(); this.emit('update');
  }
  react(emoji) { this.bcast({ t: 'react', emoji }); this.emit('react', { uid: this.me, emoji }); }
  typing() {
    const now = Date.now();
    if (now - (this.lastTyping || 0) < 2500) return;
    this.lastTyping = now; this.bcast({ t: 'typing' });
  }
  chatBlocked() {
    if (this.canModerate()) return '';
    if (!this.state.chatEnabled) return 'Chat is turned off by the host.';
    const last = this.lastChat.get(this.me) || 0;
    if (this.state.slowMode && Date.now() - last < this.state.slowMode * 1000) {
      return 'Slow mode: wait ' + Math.ceil((this.state.slowMode * 1000 - (Date.now() - last)) / 1000) + ' s.';
    }
    return '';
  }
  sendChat(text, to, file) {
    const why = this.chatBlocked();
    if (why) return why;
    text = String(text || '').slice(0, 2000);
    if (!text.trim() && !file) return 'empty';
    const msg = { id: C.randId(), ts: Date.now(), from: this.me, name: this.prof().name, text, to: to || undefined, file: file || undefined };
    this.lastChat.set(this.me, msg.ts);
    if (to) this.ctl(to, { t: 'chat', msg }); else this.bcast({ t: 'chat', msg });
    this.chat.push(msg); this.saveHist(); this.emit('chat', msg);
    return '';
  }
  onChat(uid, msg) {
    if (!msg || typeof msg.text !== 'string') return;
    const priv = this.canModerate(uid);
    if (!priv && !this.state.chatEnabled) return;
    const last = this.lastChat.get(uid) || 0;
    if (!priv && this.state.slowMode && msg.ts - last < this.state.slowMode * 1000 - 1500) return;
    this.lastChat.set(uid, msg.ts);
    if (msg.to && msg.to !== this.me) return;
    const m = { ...msg, from: uid, name: this.members.get(uid).prof.name, text: msg.text.slice(0, 2000), ts: Math.min(msg.ts || Date.now(), Date.now()) };
    if (this.chat.find((x) => x.id === m.id)) return;
    this.chat.push(m); this.saveHist();
    this.emit('chat', m);
  }
  deleteMessage(id) {
    const c = this.chat.find((x) => x.id === id);
    if (!c || !(this.canModerate() || c.from === this.me)) return;
    c.deleted = true; c.text = ''; c.file = null;
    this.bcast({ t: 'chat-del', id }); this.saveHist(); this.emit('chat');
  }
  saveHist() {
    clearTimeout(this.histT);
    this.histT = setTimeout(() => {
      store.u.set('hist:' + this.id, { t: Date.now(), name: this.state.name, visibility: this.state.visibility, msgs: this.chat.slice(-300) });
    }, 500);
  }
  // polls
  createPoll({ q, options, multi, quiz, correct, anon }) {
    if (this.state.polls !== 'all' && !this.canModerate()) return false;
    const poll = { id: C.randId(), q: String(q).slice(0, 300), options: options.map((o) => String(o).slice(0, 120)).slice(0, 10), multi: !!multi, quiz: !!quiz, correct: correct || [], anon: !!anon, ts: Date.now() };
    this.polls.set(poll.id, { ...poll, by: this.me, votes: {} });
    this.bcast({ t: 'poll', poll });
    this.emit('polls');
    return true;
  }
  vote(id, choice) {
    const pl = this.polls.get(id); if (!pl || pl.closed) return;
    pl.votes[this.me] = choice;
    this.bcast({ t: 'vote', id, choice }); this.emit('polls');
  }
  closePoll(id) { const pl = this.polls.get(id); if (!pl) return; pl.closed = true; this.bcast({ t: 'poll-close', id }); this.emit('polls'); }
  deletePoll(id) { this.polls.delete(id); this.bcast({ t: 'poll-del', id }); this.emit('polls'); }
  // whiteboard
  canDraw(uid = this.me) { return uid === this.presenterUid(); }
  wbStroke(s) {
    if (!this.canDraw()) return;
    s.by = this.me;
    const i = this.wb.findIndex((x) => x.id === s.id);
    if (i >= 0) this.wb[i] = s; else this.wb.push(s);
    this.bcast({ t: 'wb', s });
  }
  wbUndo(pg) {
    for (let i = this.wb.length - 1; i >= 0; i--) {
      if (this.wb[i].by === this.me && (!pg || (this.wb[i].pg || 'p1') === pg)) { const id = this.wb[i].id; this.wb.splice(i, 1); this.bcast({ t: 'wb-undo', id }); this.emit('wb-full'); return; }
    }
  }
  wbClear(pg) {
    if (!this.canDraw()) return;
    this.wb = pg ? this.wb.filter((s) => (s.pg || 'p1') !== pg) : [];
    this.bcast({ t: 'wb-clear', pg }); this.emit('wb-full');
  }
  wbMove(id, pts) {
    if (!this.canDraw()) return;
    const s = this.wb.find((x) => x.id === id); if (!s) return;
    s.pts = pts; this.bcast({ t: 'wb-move', id, pts }); this.emit('wb', s);
  }
  wbAddPage() {
    if (!this.canDraw()) return null;
    if (this.wbPages.length >= 30) return null;
    const n = this.wbPages.length + 1;
    const pg = { id: 'p' + C.randId(5), name: 'Page ' + n };
    this.wbPages = [...this.wbPages, pg]; this.wbPagesTs = Date.now();
    this.bcast({ t: 'wb-pages', pages: this.wbPages, ts: this.wbPagesTs }); this.emit('wb-pages');
    return pg.id;
  }
  wbDeletePage(id) {
    if (!this.canDraw() || this.wbPages.length <= 1) return false;
    this.applyPageDel(id); this.bcast({ t: 'wb-page-del', id });
    return true;
  }
  applyPageDel(id) {
    if (this.wbPages.length <= 1 || !this.wbPages.find((p) => p.id === id)) return;
    this.wbPages = this.wbPages.filter((p) => p.id !== id); this.wbPagesTs = Date.now();
    this.wb = this.wb.filter((s) => (s.pg || 'p1') !== id);
    this.emit('wb-pages'); this.emit('wb-full');
  }
  wbGotoAll(pg) { if (!this.canDraw() || this.wbShow.pg === pg) return; this.wbShow.pg = pg; this.bcast({ t: 'wb-goto', pg }); }
  wbOpenAll(open) { if (!this.canDraw()) return; this.wbShow.on = !!open; this.bcast({ t: 'wb-open', open }); }

  // ------------------------------------------------------------------ files (P2P, chunked)
  shareFile(file) {
    const pol = this.net.policy;
    if (!pol.allowFileSharing) return 'File sharing is disabled by the administrator.';
    if (file.size > pol.maxFileMB * 1048576) return 'Files up to ' + pol.maxFileMB + ' MB only.';
    const f = { id: C.randId(), name: file.name.slice(0, 200), size: file.size, type: file.type || 'application/octet-stream', from: this.me, fromName: this.prof().name, ts: Date.now(), holders: [this.me], blob: file };
    this.files.set(f.id, f);
    this.bcast({ t: 'file', f: fileMeta(f) });
    this.sendChat('', null, fileMeta(f));
    this.emit('files');
    return '';
  }
  requestFile(id) {
    const f = this.files.get(id);
    if (!f || f.blob || f.progress != null) return;
    const src = f.holders.find((u) => u !== this.me && this.peerUp(u));
    if (!src) { this.emit('toast', 'Nobody who has this file is in the room right now.'); return; }
    f.progress = 0; f.parts = []; f.got = 0; f.last = Date.now();
    this.ctl(src, { t: 'file-req', id });
    this.emit('files');
  }
  async serveFile(uid, id) {
    const p = this.peers.get(uid);
    if (p && p.file.readyState === 'open') return this.serveFileOn({ file: p.file }, id);
  }
  async serveFileOn(p, id) {
    const f = this.files.get(id);
    if (!f || !f.blob || p.file.readyState !== 'open') return;
    const n = this.tx++;
    p.file.send(JSON.stringify({ t: 'start', id, n, size: f.size }));
    const buf = new Uint8Array(await f.blob.arrayBuffer());
    for (let off = 0; off < buf.length; off += CHUNK) {
      if (p.file.readyState !== 'open') return;
      if (p.file.bufferedAmount > (1 << 20)) await new Promise((r) => { const go = () => { p.file.removeEventListener('bufferedamountlow', go); p.file.removeEventListener('close', go); r(); }; p.file.addEventListener('bufferedamountlow', go); p.file.addEventListener('close', go); });
      const part = buf.subarray(off, off + CHUNK);
      const pk = new Uint8Array(4 + part.length);
      new DataView(pk.buffer).setUint32(0, n);
      pk.set(part, 4);
      p.file.send(pk);
    }
    if (p.file.readyState !== 'open') return;
    p.file.send(JSON.stringify({ t: 'end', id, n }));
  }
  onFileData(uid, data) {
    if (typeof data === 'string') {
      const h = JSON.parse(data);
      if (h.t === 'start') { this.transfers.set(uid + ':' + h.n, h.id); }
      else if (h.t === 'end') {
        const id = this.transfers.get(uid + ':' + h.n); this.transfers.delete(uid + ':' + h.n);
        const f = this.files.get(id); if (!f || !f.parts) return;
        if (f.got !== f.size) { this.fileFailed(f); return; }
        f.blob = new Blob(f.parts, { type: f.type }); f.parts = null; f.progress = null;
        if (!f.holders.includes(this.me)) f.holders.push(this.me);
        this.bcast({ t: 'file-have', id });
        this.emit('files'); this.emit('file-ready', f);
      }
      return;
    }
    const n = new DataView(data).getUint32(0);
    const id = this.transfers.get(uid + ':' + n);
    const f = this.files.get(id); if (!f || !f.parts) return;
    f.parts.push(data.slice(4)); f.got += data.byteLength - 4; f.last = Date.now();
    const pr = Math.floor((f.got / f.size) * 100);
    if (pr !== f.progress) { f.progress = pr; this.emit('file-progress', f); }
  }
  fileFailed(f) {
    f.progress = null; f.parts = null; f.got = 0;
    this.emit('files'); this.emit('toast', 'Download of ' + f.name + ' was interrupted. Press Download to try again.');
  }
  // A sender who left mid-transfer must not leave the file stuck at "37%".
  checkTransfers() { for (const f of this.files.values()) if (f.progress != null && Date.now() - (f.last || 0) > 20000) this.fileFailed(f); }
  deleteFile(id) {
    const f = this.files.get(id);
    if (!f || !(f.from === this.me || this.canModerate())) return;
    this.files.delete(id); this.bcast({ t: 'file-del', id }); this.emit('files');
  }

  // ------------------------------------------------------------------ directory + analytics
  async publishListing() {
    if (this.phase !== 'in' || !this.bus) return;
    const acting = this.actingHost() === this.me;
    const topic = T('rooms/' + this.id + '/' + this.me);
    if (!acting || this.state.visibility !== 'public' || this.net.policy.closedRooms.includes(this.id)) {
      if (this.listed) { this.bus.clear(topic); this.listed = false; }
      return;
    }
    const host = this.members.get(this.state.hostUid);
    const body = {
      type: 'listing', id: this.id, name: this.state.name, subject: this.state.subject, desc: this.state.desc,
      hostName: host ? host.prof.name : this.prof().name, hostUid: this.state.hostUid,
      count: this.members.size, cap: this.state.cap, large: !!this.state.large, locked: this.state.locked, inviteOnly: this.state.inviteOnly,
      pw: this.info.password ? this.verifier : '', session: this.state.session,
      people: [...this.members.values()].slice(0, 6).map((m) => m.prof.name), ts: Date.now(),
    };
    this.bus.publish(topic, { mid: C.randId(), ...(await C.seal(this.idn, body)) }, { retain: true });
    this.listed = true;
  }
  analytics() {
    const now = Date.now();
    const per = new Map();
    for (const a of this.att) {
      const e = per.get(a.uid) || { uid: a.uid, name: a.name, first: a.join, last: 0, ms: 0, visits: 0 };
      e.visits++; e.first = Math.min(e.first, a.join);
      e.ms += (a.leave || now) - a.join; e.last = a.leave || 0;
      e.present = this.members.has(a.uid);
      per.set(a.uid, e);
    }
    let peak = 0; const ev = [];
    for (const a of this.att) { ev.push([a.join, 1]); if (a.leave) ev.push([a.leave, -1]); }
    ev.sort((x, y) => x[0] - y[0]); let cur = 0; for (const [, d] of ev) { cur += d; peak = Math.max(peak, cur); }
    const start = this.state.sessionStart || (this.att[0] && this.att[0].join) || now;
    return { rows: [...per.values()].sort((a, b) => b.ms - a.ms), peak, count: this.members.size, duration: now - start, start };
  }
  publishStats() {
    const a = this.analytics();
    this.net.publishStats({ room: this.id, name: this.state.name, start: a.start, end: Date.now(), peak: a.peak, attendees: a.rows.length, visibility: this.state.visibility });
    if (this.me === this.state.hostUid) store.push('att:' + this.id, { start: a.start, end: Date.now(), peak: a.peak, rows: a.rows }, 50);
  }

  // ------------------------------------------------------------------ leave
  leave(quiet, reason) { return this.leaving || (this.leaving = this._leave(quiet, reason)); }
  async _leave(quiet, reason) {
    const wasIn = this.phase === 'in';
    this.phase = 'left';
    this.emit('leaving');
    [this.knockTimer, this.beatTimer, this.statsTimer, this.levelTimer, this.listingTimer].forEach(clearInterval);
    clearTimeout(this.founderTimer);
    this.media.removeEventListener('change', this.onMedia);
    this.media.stopAll(); // camera, microphone and screen are released before anything else
    if (wasIn) {
      if (this.me === this.state.hostUid && this.members.size <= 1) this.publishStats();
      else if (this.me === this.state.hostUid) store.push('att:' + this.id, { start: this.analytics().start, end: Date.now(), peak: this.analytics().peak, rows: this.analytics().rows }, 50);
      this.bcast({ t: 'bye' });
      try { await this.send({ t: 'bye' }); } catch (e) {}
      this.saveHist();
    }
    if (this.bus) {
      if (this.listed) this.bus.clear(T('rooms/' + this.id + '/' + this.me));
      if (wasIn) await new Promise((r) => setTimeout(r, 250));
      this.bus.end();
    }
    for (const uid of [...this.peers.keys()]) this.closePeer(uid);
    if (this.ac) this.ac.close().catch(() => {});
    this.net.setRoom(null);
    this.emit('closed', reason || (quiet ? 'denied' : 'left'));
  }
}

// Puts the wanted track on a sender. If the wish changes while a swap is running, it is applied
// right after it, so a camera that was switched off can never be put back by an older swap.
export async function syncSender(sender, want) {
  if (sender._busy) { sender._again = true; return; }
  sender._busy = true;
  try {
    do { sender._again = false; const t = want() || null; if (sender.track !== t) await sender.replaceTrack(t); } while (sender._again);
  } catch (e) { /* connection closed */ } finally { sender._busy = false; }
}

// Whiteboard input checks (strokes come from other people's devices).
function okStroke(s) {
  if (!s || typeof s.id !== 'string' || !Array.isArray(s.pts) || s.pts.length > 20000) return false;
  if (s.tool === 'img') return typeof s.src === 'string' && s.src.length < 450000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.src) && s.pts.length === 4;
  return true;
}
function cleanPages(pages) { return pages.slice(0, 30).map((p, i) => ({ id: String(p.id).slice(0, 20), name: String(p.name || 'Page ' + (i + 1)).slice(0, 40) })); }
function pick(o, keys) { const r = {}; for (const k of keys) if (o[k] !== undefined && o[k] !== '') r[k] = o[k]; return r; }
function fileMeta(f) { return { id: f.id, name: f.name, size: f.size, type: f.type, from: f.from, fromName: f.fromName, ts: f.ts, holders: f.holders }; }
function mergeById(arr, add) { const ids = new Set(arr.map((x) => x.id)); for (const x of add) if (!ids.has(x.id)) arr.push(x); arr.sort((a, b) => a.ts - b.ts); }
function mergeAtt(arr, add) { const key = (a) => a.uid + ':' + a.join; const ids = new Set(arr.map(key)); for (const a of add) if (!ids.has(key(a))) arr.push(a); arr.sort((a, b) => a.join - b.join); }
function waitFor(fn, ms) {
  return new Promise((res) => {
    const t0 = Date.now();
    const iv = setInterval(() => { if (fn() || Date.now() - t0 > ms) { clearInterval(iv); res(); } }, 100);
  });
}
