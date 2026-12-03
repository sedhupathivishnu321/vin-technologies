// Global network: presence, public room directory, encrypted inbox (DMs / invitations),
// signed super-admin policy and sealed abuse reports. Runs over public MQTT brokers; every
// message is signed by its sender and private messages are end-to-end encrypted.
import { MultiBus } from './mqtt.js';
import { BROKERS, NS, DEFAULT_POLICY, ADMIN_SIGN_PUB, ADMIN_ECDH_PUB } from './config.js';
import * as C from './crypto.js';
import * as store from './store.js';

export const T = (s) => NS + '/' + s;
const ONLINE_MS = 150000;
const LISTING_MS = 100000;

export class Net extends EventTarget {
  constructor(identity, profile) {
    super();
    this.id = identity; this.profile = profile;
    this.users = new Map(); // uid -> {uid, name, photo, bio, course, status, room, ts, signPub, ecdhPub}
    this.listings = new Map(); // roomId -> listing (freshest valid one)
    this.policy = { ...DEFAULT_POLICY, ...store.get('policy', {}) };
    this.status = 'connecting';
    this.myRoom = null;
    this.outbox = store.u.get('outbox', {});
    this.bus = new MultiBus(BROKERS, {
      will: { topic: T('pres/' + identity.uid), payload: '', retain: true },
      onMessage: (t, m, r) => this._msg(t, m, r).catch((e) => console.warn(e)),
      onStatus: (s) => {
        const on = Object.values(s).some((x) => x === 'online');
        this.status = on ? 'online' : 'offline';
        this.emit('status', this.status);
      },
      onConnect: () => this.announce(),
    });
    ['pres/+', 'rooms/+/+', 'admin/policy', 'inbox/' + identity.uid].forEach((t) => this.bus.subscribe(T(t)));
    this.timer = setInterval(() => { this.announce(); this.flushOutbox(); this.emit('users'); this.emit('rooms'); }, 45000);
    this.loadPolicyFile();
  }
  emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  async announce() {
    const p = this.profile;
    const body = {
      type: 'pres', name: p.name, photo: p.photo || '', bio: p.bio || '', course: p.course || '',
      status: p.status || 'online', room: this.myRoom, ts: Date.now(),
    };
    this.bus.publish(T('pres/' + this.id.uid), { mid: C.randId(), ...(await C.seal(this.id, body)) }, { retain: true });
  }
  setRoom(r) { this.myRoom = r; this.announce(); }
  setProfile(p) { this.profile = p; this.announce(); }

  async _msg(topic, m, retained) {
    const rest = topic.slice(NS.length + 1);
    if (rest.startsWith('pres/')) {
      const uid = rest.slice(5);
      if (!m) { const u = this.users.get(uid); if (u) { u.ts = 0; this.emit('users'); } return; }
      const env = await C.open(m);
      if (!env || env.from.uid !== uid || env.body.type !== 'pres') return;
      const b = env.body;
      const prev = this.users.get(uid);
      if (prev && prev.ts > b.ts) return;
      const u = { uid, ...b, signPub: env.from.signPub, ecdhPub: env.from.ecdhPub };
      this.users.set(uid, u);
      this.rememberContact(u);
      const wasOnline = prev && this.isOnline(prev);
      if (!wasOnline && this.isOnline(u)) { this.flushOutbox(uid); this.emit('online', u); }
      this.emit('users');
    } else if (rest.startsWith('rooms/')) {
      const [, roomId, pub] = rest.split('/');
      const key = roomId + '/' + pub;
      if (!m) { this._dropListing(key); return; }
      const env = await C.open(m);
      if (!env || env.from.uid !== pub || env.body.type !== 'listing' || env.body.id !== roomId) return;
      const l = { ...env.body, by: pub, key };
      const cur = this.listings.get(roomId);
      if (!cur || cur.key === key || cur.ts < l.ts) this.listings.set(roomId, l);
      this.emit('rooms');
    } else if (rest === 'admin/policy') {
      if (m) await this.applyPolicy(m);
    } else if (rest === 'inbox/' + this.id.uid) {
      if (m) await this._inbox(m);
    } else {
      this.emit('raw', { topic: rest, m, retained });
    }
  }
  _dropListing(key) {
    for (const [id, l] of this.listings) if (l.key === key) { this.listings.delete(id); this.emit('rooms'); }
  }

  isOnline(u) { return u && u.ts && Date.now() - u.ts < ONLINE_MS; }
  onlineUsers() { return [...this.users.values()].filter((u) => this.isOnline(u) && !this.isBanned(u.uid)); }
  publicRooms() {
    const now = Date.now(), out = [];
    for (const l of this.listings.values()) {
      if (now - l.ts > LISTING_MS) continue;
      if (this.policy.closedRooms.includes(l.id)) continue;
      out.push(l);
    }
    for (const g of this.policy.officialGroups || []) {
      const large = g.large !== false && this.policy.allowLargeRooms !== false;
      const cap = large ? Math.min(this.policy.maxLargeCapacity || 200, 200) : this.policy.maxCapacity;
      const live = out.find((l) => l.id === g.id);
      if (!live) out.push({ ...g, official: true, large, count: 0, cap, ts: 0 });
      else live.official = true;
    }
    return out.sort((a, b) => (b.official ? 1 : 0) - (a.official ? 1 : 0) || (b.count || 0) - (a.count || 0));
  }

  // ---- contacts (people I've seen or talked to)
  rememberContact(u) {
    const c = store.u.get('contacts', {});
    const old = c[u.uid] || {};
    c[u.uid] = { uid: u.uid, name: u.name, photo: u.photo || old.photo || '', course: u.course || '', signPub: u.signPub, ecdhPub: u.ecdhPub, seen: Date.now(), fav: old.fav };
    store.u.set('contacts', c);
  }
  contact(uid) { return this.users.get(uid) || store.u.get('contacts', {})[uid]; }

  // ---- policy
  async applyPolicy(m) {
    if (!m || !m.policy || !m.sig) return false;
    if (!(await C.verify(ADMIN_SIGN_PUB, m.policy, m.sig))) return false;
    if ((m.policy.version || 0) < (this.policy.version || 0)) return false;
    this.policy = { ...DEFAULT_POLICY, ...m.policy };
    store.set('policy', this.policy);
    store.set('policySigned', m);
    this.emit('policy', this.policy);
    return true;
  }
  async loadPolicyFile() {
    try {
      const r = await fetch(new URL('../policy.json', import.meta.url), { cache: 'no-cache' });
      if (r.ok) await this.applyPolicy(await r.json());
    } catch (e) { /* offline or not present */ }
  }
  isBanned(uid) {
    const p = this.policy;
    return p.banned.includes(uid) || (p.suspended[uid] && p.suspended[uid] > Date.now());
  }

  // ---- encrypted inbox
  async sendTo(uid, body, ecdhPubHint) {
    const u = this.contact(uid);
    const ecdh = ecdhPubHint || (u && u.ecdhPub);
    if (!ecdh) return false;
    const inner = await C.seal(this.id, { ...body, to: uid, ts: Date.now() });
    const box = await C.encrypt(await C.pairKey(this.id, ecdh), inner);
    this.bus.publish(T('inbox/' + uid), { mid: C.randId(), fe: this.id.ecdhPub, box });
    return true;
  }
  async _inbox(m) {
    if (!m.fe || !m.box) return;
    const inner = await C.decrypt(await C.pairKey(this.id, m.fe), m.box);
    const env = inner && (await C.open(inner));
    if (!env || env.from.ecdhPub !== m.fe || env.body.to !== this.id.uid) return;
    if (Date.now() - env.body.ts > 7 * 864e5) return;
    const from = env.from.uid, b = env.body;
    if (this.isBanned(from) || store.u.get('blocked', []).includes(from)) return;
    if (!this.users.has(from)) this.rememberContact({ uid: from, name: b.fromName || 'Student', signPub: env.from.signPub, ecdhPub: env.from.ecdhPub });
    if (b.type === 'dm') {
      const list = store.u.get('dm:' + from, []);
      if (!list.find((x) => x.id === b.id)) {
        store.push('dm:' + from, { id: b.id, from, text: b.text, att: b.att, ts: b.ts }, 500);
        this.markUnread(from, 1);
        this.emit('dm', { from, msg: b });
      }
      this.sendTo(from, { type: 'ack', id: b.id }, env.from.ecdhPub);
    } else if (b.type === 'ack') {
      this._acked(from, b.id);
    } else if (b.type === 'invite' || b.type === 'call' || b.type === 'call-cancel' || b.type === 'call-decline') {
      this.emit(b.type, { from, ...b });
    } else if (b.type === 'typing') {
      this.emit('typing', { from });
    }
  }
  markUnread(uid, n) {
    const un = store.u.get('unread', {});
    un[uid] = n ? (un[uid] || 0) + n : 0;
    store.u.set('unread', un);
    this.emit('unread');
  }
  async sendDM(uid, text, att) {
    const msg = { type: 'dm', id: C.randId(), text, att, fromName: this.profile.name };
    store.push('dm:' + uid, { id: msg.id, from: this.id.uid, text, att, ts: Date.now(), pending: true }, 500);
    (this.outbox[uid] = this.outbox[uid] || []).push(msg);
    store.u.set('outbox', this.outbox);
    await this.sendTo(uid, msg);
    return msg.id;
  }
  _acked(uid, id) {
    const box = this.outbox[uid];
    if (box) { this.outbox[uid] = box.filter((x) => x.id !== id); store.u.set('outbox', this.outbox); }
    const list = store.u.get('dm:' + uid, []);
    const m = list.find((x) => x.id === id);
    if (m && m.pending) { delete m.pending; store.u.set('dm:' + uid, list); this.emit('dm-ack', { uid, id }); }
  }
  flushOutbox(onlyUid) {
    for (const uid of Object.keys(this.outbox)) {
      if (onlyUid && uid !== onlyUid) continue;
      if (!this.isOnline(this.users.get(uid))) continue;
      for (const msg of this.outbox[uid]) this.sendTo(uid, msg);
    }
  }

  // ---- reports & stats for the super admin
  async report(r) {
    const id = C.randId();
    const env = await C.seal(this.id, { ...r, id, ts: Date.now(), reporterName: this.profile.name });
    const box = await C.sealTo(ADMIN_ECDH_PUB, env);
    this.bus.publish(T('reports/' + id), { mid: id, box }, { retain: true });
    return id;
  }
  async publishStats(s) {
    const env = await C.seal(this.id, { type: 'stats', ...s });
    this.bus.publish(T('stats/' + s.room + '-' + s.start), { mid: C.randId(), ...env }, { retain: true });
  }

  async logout() {
    clearInterval(this.timer);
    this.bus.clear(T('pres/' + this.id.uid));
    await new Promise((r) => setTimeout(r, 300));
    this.bus.end();
  }
}
