// HybridRoom: a Room that behaves exactly like the small full-mesh room unless
// state.large is set. Large meetings (up to 200) work without any server:
//  - control traffic (chat, state, polls, whiteboard, reactions, "me" state) goes over the
//    encrypted, signed room channel on the rendezvous brokers instead of 200 data channels;
//  - every media source (a camera, a screen, a speaker's voice) is delivered through its own
//    relay tree of viewers (see tree.js), coordinated by the source's own device;
//  - each viewer receives only what it shows: the presenter (screen / spotlight), the voices of
//    allowed speakers, and the 4-8 cameras the viewer picked (auto-filled with speakers);
//  - only the host, moderators and people the host allowed can speak or present.
import { Room, syncSender } from './room.js';
import { TreePlanner, COST, FANOUT, BITRATE } from './tree.js';
import * as C from './crypto.js';
import * as store from './store.js';

const KINDS = ['v', 'h', 's', 'a'];
// Priority when upload is short: voice > presenter screen > spotlight > camera tiles.
const PRIO = { a: 3, s: 2, h: 1, v: 0 };
// Not worth repairing when lost.
const EPHEMERAL = ['react', 'typing'];
// Only the newest one per object counts.
const LATEST = ['vote', 'wb-move', 'rec', 'wb-pages', 'wb-goto', 'wb-open', 'prefs'];
const objId = (m) => m.id || (m.s && m.s.id) || (m.msg && m.msg.id) || (m.poll && m.poll.id) || (m.f && m.f.id) || '';
const MOBILE = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || '');

export class HybridRoom extends Room {
  constructor(o) {
    super(o);
    this.edges = new Map(); // key -> edge { key, tree, kind, peer, dir: 'down'|'up', pc, ... }
    this.incoming = new Map(); // tree -> { edge, stream }
    this.planners = new Map(); // tree (mine) -> TreePlanner
    this.pendingFeeds = new Map(); // tree|child -> { par, exclude, timer }
    this.subs = new Map(); // tree -> { at, full }
    this.audioEls = new Map(); // src uid -> <audio>
    this.knownIds = new Set();
    this.watch = new Set(store.u.get('watch:' + this.id, []));
    this.orphanSent = new Map();
    this.localMuted = new Set();
    this.suspect = new Map(); // uid -> until: relays that stopped answering
    this.orphanLog = new Map(); // parent uid -> [timestamps of orphan reports]
    this.qe = C.randId().slice(0, 8); this.q = 0; this.sentLog = []; // numbered broadcasts, see "repair" below
  }
  get large() { return !!this.state.large; }
  get beatMs() { return this.large ? 20000 : 12000; }
  get ghostMs() { return this.large ? 65000 : 40000; }
  maxTiles() { return Math.max(4, Math.min(8, +this.s.maxTiles || 6)); }
  relayCap() {
    const r = this.s.relay || (MOBILE || this.s.lowBandwidth ? 'leaf' : 'normal');
    return r === 'leaf' ? 0 : r === 'high' ? 10 : 5;
  }
  usage() { let u = 0; for (const e of this.edges.values()) if (e.dir === 'down') u += COST[e.kind] || 0; return u; }
  free() { return Math.max(0, this.relayCap() - this.usage()); }
  preemptable(kind) {
    let u = 0;
    for (const e of this.edges.values()) if (e.dir === 'down' && e.kind !== 'f' && PRIO[e.kind] < PRIO[kind]) u += COST[e.kind];
    return u;
  }
  isSpeaker(uid) {
    if (this.role(uid) !== 'student' || this.state.speakers.includes(uid) || this.actingHost() === uid) return true;
    const sharing = uid === this.me ? !!this.media.screen : !!(this.members.get(uid) || {}).screen;
    return sharing && this.canShare(uid);
  }

  // ------------------------------------------------------------------ control plane over the bus
  bcast(obj) {
    if (!this.large) return super.bcast(obj);
    if (this.phase !== 'in') return;
    if (EPHEMERAL.includes(obj.t)) { this.send({ t: 'c', m: obj }); return; }
    const q = ++this.q, now = Date.now();
    this.sentLog.push({ q, at: now, m: obj });
    while (this.sentLog.length > 300 || (this.sentLog[0] && now - this.sentLog[0].at > 180000)) this.sentLog.shift();
    this.send({ t: 'c', m: obj, q, e: this.qe });
    clearTimeout(this.qT);
    if (obj.t === 'end' || obj.t === 'bye') { this.send({ t: 'c', m: obj, q, e: this.qe }); return; } // no time left for a repair
    this.qT = setTimeout(() => { if (this.phase === 'in') this.send({ t: 'q', q: this.q, e: this.qe }); }, 2000);
  }

  // ------------------------------------------------------------------ repair of lost messages
  // The brokers deliver "at most once". Every broadcast is numbered; the latest number is
  // repeated 2 s later and in each beat, so a receiver sees gaps and asks the sender again.
  rxOf(uid, q, e, isMsg) {
    const m = this.members.get(uid); if (!m || uid === this.me) return null;
    if (!m.rx || m.rx.e !== e) {
      const fresh = !!m.rx || (m.joinedAt || 0) > (this.joinedAt || 0); // I was here from their first message on
      m.rx = { e, base: fresh ? 0 : q - (isMsg ? 1 : 0), max: 0, got: new Set(), tries: new Map() };
    }
    const x = m.rx;
    x.max = Math.max(x.max, q);
    if (x.max - x.base > 150) x.base = x.max - 150;
    return x;
  }
  // false = already handled
  rxMsg(uid, b) {
    if (!Number.isSafeInteger(b.q) || b.q < 1) return true;
    const x = this.rxOf(uid, b.q, b.e, true); if (!x) return true;
    const dup = b.q <= x.base || x.got.has(b.q);
    if (b.q > x.base) x.got.add(b.q);
    this.rxSettle(uid, x);
    return !dup || !!b.r;
  }
  rxLatest(uid, b) {
    if (!Number.isSafeInteger(b.q) || b.q < 0) return;
    const x = this.rxOf(uid, b.q, b.e, false); if (x) this.rxSettle(uid, x);
  }
  rxSettle(uid, x) {
    while (x.got.has(x.base + 1)) { x.base++; x.got.delete(x.base); x.tries.delete(x.base); }
    // wait a moment first: the message may only be late, not lost
    if (x.max > x.base && !x.timer) x.timer = setTimeout(() => { x.timer = null; this.rxAsk(uid, x); }, 900 + Math.random() * 500);
  }
  rxAsk(uid, x) {
    const m = this.members.get(uid);
    if (this.phase !== 'in' || !m || m.rx !== x) return;
    const ask = [];
    for (let q = x.base + 1; q <= x.max && ask.length < 40; q++) {
      if (x.got.has(q)) continue;
      const n = (x.tries.get(q) || 0) + 1;
      if (n > 6) x.got.add(q); else { x.tries.set(q, n); ask.push(q); }
    }
    if (ask.length) this.send({ t: 'c-req', q: ask, e: x.e }, uid);
    while (x.got.has(x.base + 1)) { x.base++; x.got.delete(x.base); x.tries.delete(x.base); }
    if (x.max > x.base) x.timer = setTimeout(() => { x.timer = null; this.rxAsk(uid, x); }, 3000);
  }
  onResend(from, b) {
    if (b.e !== this.qe || !Array.isArray(b.q)) return;
    const extra = new Set();
    for (const q of b.q.slice(0, 40)) {
      const i = this.sentLog.findIndex((x) => x.q === q);
      let m = null;
      if (i >= 0) {
        m = this.sentLog[i].m;
        const later = this.sentLog.slice(i + 1), id = objId(m);
        // never let an old value overwrite a newer one: settings are resent as they are now
        if (m.t === 'state') m = { t: 'state', patch: Object.fromEntries(Object.keys(m.patch).map((k) => [k, this.state[k]])) };
        else if (m.t === 'me') m = this.meMsg();
        else if (LATEST.includes(m.t) && later.some((y) => y.m.t === m.t && (m.t === 'rec' || objId(y.m) === id))) m = null;
        else if (m.t.startsWith('wb') && later.some((y) => y.m.t === 'wb-clear')) m = null;
        else if (id) for (const y of later) if (objId(y.m) === id) extra.add(y); // e.g. the "delete" that followed
      }
      this.send({ t: 'c', m, q, e: this.qe, r: 1 }, from);
    }
    for (const y of extra) if (!b.q.includes(y.q)) this.send({ t: 'c', m: y.m, q: y.q, e: this.qe, r: 1 }, from);
  }
  ctl(uid, obj) { if (!this.large) return super.ctl(uid, obj); this.send({ t: 'c', m: obj }, uid); }
  connect(uid) { if (!this.large) return super.connect(uid); }
  memberSummary(m) {
    if (!this.large) return super.memberSummary(m);
    const rx = m.uid === this.me ? [this.qe, this.q] : m.rx ? [m.rx.e, m.rx.max] : null;
    return { uid: m.uid, prof: { name: m.prof.name, course: m.prof.course || '' }, joinedAt: m.joinedAt, st: stOf(m), rx };
  }
  beatExtra() {
    if (!this.large) return {};
    const m = this.members.get(this.me) || {};
    const x = { st: { ...stOf(m), mic: this.media.micOn, cam: this.media.camOn, screen: !!this.media.screen, sa: !!this.media.screenAudio }, free: this.free(), freeP: Math.round((this.free() + this.preemptable('s')) * 100) / 100, freeH: Math.round((this.free() + this.preemptable('h')) * 100) / 100, prof: { name: this.prof().name, course: this.prof().course }, q: this.q, e: this.qe };
    if (this.actingHost() === this.me) x.ids = [...this.members.keys()];
    return x;
  }
  onBeat(from, b) {
    if (!this.large) return super.onBeat(from, b);
    if (this.phase !== 'in') return;
    if (b.ids && b.acting === from) this.knownIds = new Set(b.ids);
    let m = this.members.get(from);
    if (!m && this.knownIds.has(from)) m = this.addMember(from, b.prof, b.joinedAt);
    if (!m) return super.onBeat(from, b);
    m.lastBeat = Date.now(); m.free = b.free || 0; m.freeP = b.freeP == null ? m.free : b.freeP; m.freeH = b.freeH == null ? m.free : b.freeH;
    if (b.st) Object.assign(m, b.st);
    this.rxLatest(from, b);
    this.scheduleReconcile();
  }
  onAdmit(from, b) {
    super.onAdmit(from, b);
    if (!this.large) return;
    for (const x of b.members || []) { const m = this.members.get(x.uid); if (m && x.st) Object.assign(m, x.st); if (m && !m.rx && Array.isArray(x.rx) && x.uid !== this.me && Number.isSafeInteger(x.rx[1])) m.rx = { e: x.rx[0], base: x.rx[1], max: x.rx[1], got: new Set(), tries: new Map() }; }
    const askSync = (n) => {
      if (this.synced || this.phase !== 'in' || n > 5) return;
      const ah = this.actingHost();
      if (ah && ah !== this.me) this.ctl(ah, { t: 'sync-req' });
      setTimeout(() => askSync(n + 1), 5000);
    };
    askSync(0);
    this.scheduleReconcile();
  }
  syncMsg() {
    const m = super.syncMsg();
    if (!this.large) return m;
    // keep the message within public-broker size limits
    m.chat = m.chat.slice(-100); m.att = (m.att || []).slice(-400);
    let wb = m.wb, size = JSON.stringify(wb).length;
    while (size > 120000 && wb.length) { wb = wb.slice(Math.ceil(wb.length / 4)); size = JSON.stringify(wb).length; }
    m.wb = wb;
    return m;
  }
  onCtl(uid, b) {
    super.onCtl(uid, b);
    if (this.large && (b.t === 'me' || b.t === 'state' || b.t === 'sync')) this.scheduleReconcile();
  }
  applyPatch(uid, patch) { super.applyPatch(uid, patch); if (this.large) this.scheduleReconcile(); }
  addMember(uid, prof, joinedAt) { const m = super.addMember(uid, prof, joinedAt); if (this.large) this.scheduleReconcile(); return m; }
  removeMember(uid, why) {
    if (this.large) this.memberGone(uid);
    super.removeMember(uid, why);
  }

  // ------------------------------------------------------------------ signals for trees / edges
  heard(uid) { const m = this.members.get(uid); if (m) m.lastSig = Date.now(); }
  silentFor(uid) { const m = this.members.get(uid); return m ? Date.now() - Math.max(m.lastSig || 0, m.lastBeat || 0, m.joinedAt || 0) : Infinity; }
  onSig(from, b) {
    this.heard(from);
    if (b.t === 'c') { if (!this.members.has(from) || (this.phase === 'in' && !this.rxMsg(from, b))) return; if (b.m && typeof b.m === 'object') this.onCtl(from, b.m); return; }
    if (!this.large || this.phase !== 'in' || !this.members.has(from)) return;
    if (this.state.bans.includes(from)) return;
    switch (b.t) {
      case 'q': return this.rxLatest(from, b);
      case 'c-req': return this.onResend(from, b);
      case 'sub': return this.onSub(from, b.tree);
      case 'unsub': return this.onUnsub(from, b.tree);
      case 'orphan': return this.onOrphan(from, b.tree, b.pre ? null : b.par, b.pre ? b.par : null);
      case 'sub-full': { const s = this.subs.get(b.tree); if (s) { s.full = true; s.at = Date.now(); } if (b.tree.endsWith(':h')) this.scheduleReconcile(); this.emit('media', b.tree.split(':')[0]); return; }
      case 'feed': return this.onFeed(from, b);
      case 'feed-res': return this.onFeedRes(from, b);
      case 'dropped': {
        const inc = this.incoming.get(b.tree);
        if (inc && inc.edge.peer === from) { this.closeEdge(inc.edge.key); this.reportOrphan(b.tree, from, true); }
        return;
      }
      case 'unfeed': if (from === b.tree.split(':')[0]) this.closeEdge(edgeKey(b.tree, this.me, b.child)); return;
      case 'e-offer': return this.onEdgeOffer(from, b);
      case 'e-answer': return this.onEdgeAnswer(from, b);
      case 'e-ice': return this.onEdgeIce(from, b);
      case 'file-link': return this.onFileLink(from, b);
    }
  }

  // ------------------------------------------------------------------ what I want to receive
  scheduleReconcile() {
    if (!this.large || this.phase !== 'in') return;
    clearTimeout(this.recT);
    this.recT = setTimeout(() => this.reconcile(), 400);
  }
  wanted() {
    const want = new Set();
    const others = [...this.members.values()].filter((m) => m.uid !== this.me);
    for (const m of others) {
      if (this.isSpeaker(m.uid)) want.add(m.uid + ':a');
      if (m.screen && this.canShare(m.uid)) want.add(m.uid + ':s');
    }
    const spot = this.state.spotlight;
    const spotM = spot && spot !== this.me && this.members.get(spot);
    if (spotM && spotM.cam) this.wantHQ(spot, want);
    // my own pinned person (double-tap): full quality too, thumbnail if relays are full
    const pin = this.localPin, pinM = pin && pin !== this.me && pin !== spot && this.members.get(pin);
    if (pinM && pinM.cam && !this.s.audioOnly) this.wantHQ(pin, want);
    if (!this.s.audioOnly) for (const u of this.tileUids()) want.add(u + ':v');
    return want;
  }
  wantHQ(uid, want) {
    this.hFull = this.hFull || {};
    const hs = this.subs.get(uid + ':h');
    if (hs && hs.full && !this.incoming.has(uid + ':h')) this.hFull[uid] = Date.now() + 60000;
    if ((this.hFull[uid] || 0) > Date.now()) want.add(uid + ':v'); else want.add(uid + ':h');
  }
  setLocalPin(uid) { this.localPin = uid || null; this.reconcile(); }
  // Cameras shown as tiles: the viewer's own picks first, then speakers/hosts with cameras on.
  tileUids() {
    const n = this.maxTiles();
    const has = (u) => { const m = this.members.get(u); return m && m.cam && u !== this.me && u !== this.state.spotlight && u !== this.localPin && !this.state.videoOff[u] && !store.u.get('blocked', []).includes(u); };
    const out = [...this.watch].filter(has).slice(0, n);
    if (out.length < n) {
      const rank = (u) => (this.role(u) === 'host' ? 0 : this.role(u) === 'mod' ? 1 : this.isSpeaker(u) ? 2 : 3);
      // fill empty tiles with every camera that is on: speakers first, then by join order
      const auto = [...this.members.keys()].filter((u) => has(u) && !out.includes(u))
        .sort((a, b) => rank(a) - rank(b) || (this.members.get(a).joinedAt || 0) - (this.members.get(b).joinedAt || 0));
      out.push(...auto.slice(0, n - out.length));
    }
    return out;
  }
  setWatch(uid, on) {
    if (on) {
      if (this.watch.size >= this.maxTiles() && !this.watch.has(uid)) return 'You can watch up to ' + this.maxTiles() + ' cameras. Unwatch someone first (or raise the limit under More).';
      this.watch.add(uid);
    } else this.watch.delete(uid);
    store.u.set('watch:' + this.id, [...this.watch]);
    this.reconcile(); this.emit('update');
    return '';
  }
  reconcile() {
    if (!this.large || this.phase !== 'in') return;
    const want = this.wanted();
    for (const t of want) if (!this.subs.has(t)) this.subscribe(t);
    for (const t of [...this.subs.keys()]) if (!want.has(t)) this.unsubscribe(t);
    if (!this.subTimer) this.subTimer = setInterval(() => this.retrySubs(), 4000);
    this.emit('media', '');
  }
  subscribe(tree) {
    const src = tree.split(':')[0];
    this.subs.set(tree, { at: Date.now(), full: false });
    this.send({ t: 'sub', tree, pri: this.isSpeaker(this.me) ? 0 : 1 }, src);
  }
  unsubscribe(tree) {
    const src = tree.split(':')[0];
    this.subs.delete(tree);
    if (this.members.has(src)) this.send({ t: 'unsub', tree }, src);
    if (!this.downKids(tree).length) this.dropIncoming(tree);
    this.emit('media', src);
  }
  retrySubs() {
    const now = Date.now();
    for (const [tree, P] of this.planners) {
      P.waiting = P.waiting.filter((w) => this.members.has(w));
      for (const w of [...P.waiting]) this.place(tree, w, new Set());
    }
    for (const [tree, s] of this.subs) {
      if (this.incoming.has(tree)) continue;
      if (now - s.at > (s.full ? 12000 : 9000)) this.subscribe(tree);
    }
    // release forwarding of trees nobody below me needs any more
    for (const tree of [...this.incoming.keys()]) if (!this.subs.has(tree) && !this.downKids(tree).length) this.dropIncoming(tree);
  }

  // ------------------------------------------------------------------ coordinator (trees I source)
  planner(tree) {
    let P = this.planners.get(tree);
    if (!P) {
      const kind = tree.split(':')[1];
      P = new TreePlanner(this.me, kind, (u) => {
        if (u === this.me) return this.relayCap() + 4 - this.usage() + (kind === 's' || kind === 'a' || kind === 'h' ? this.preemptable(kind) : 0);
        const m = this.members.get(u);
        if (!m) return 0;
        if (m.free == null) return 2;
        // camera tiles give way to a spotlight at relays too, not only at the source
        return kind === 's' || kind === 'a' ? (m.freeP ?? m.free) : kind === 'h' ? (m.freeH ?? m.free) : m.free;
      });
      this.planners.set(tree, P);
    }
    return P;
  }
  canSource(kind) {
    if (kind === 'a') return this.isSpeaker(this.me);
    if (kind === 's') return this.canShare(this.me);
    return true;
  }
  onSub(from, tree) {
    const [src, kind] = tree.split(':');
    if (src !== this.me || !KINDS.includes(kind) || !this.canSource(kind)) return;
    const P = this.planner(tree);
    const n = P.nodes.get(from);
    if (n && n.parent && P.attached(from)) {
      // already placed; maybe the edge died without an orphan report
      const parent = n.parent;
      if (parent === this.me && !this.edges.has(edgeKey(tree, this.me, from))) this.feed(tree, from);
      else if (parent !== this.me) this.send({ t: 'feed', tree, child: from }, parent);
      n.passive = false;
      return;
    }
    this.place(tree, from, new Set());
  }
  markSuspect(u, ms = 45000) { if (u && u !== this.me) this.suspect.set(u, Date.now() + ms); }
  place(tree, v, exclude) {
    const P = this.planner(tree);
    if (this.pendingFeeds.has(tree + '|' + v)) return;
    const now = Date.now();
    for (const [u, until] of this.suspect) { if (until < now) this.suspect.delete(u); else exclude.add(u); }
    let par = P.pick(v, exclude);
    let displaced = null;
    if (!par) {
      const ins = P.insertion(v, exclude);
      if (ins) { par = ins.parent; displaced = ins.displaced; }
    }
    if (!par) {
      if (!P.waiting.includes(v)) P.waiting.push(v);
      this.send({ t: 'sub-full', tree }, v);
      return;
    }
    P.reserve(par);
    const k = tree + '|' + v;
    const done = (ok) => this.feedResult(tree, v, par, ok, exclude, displaced);
    if (par === this.me) { done(this.feed(tree, v, displaced)); return; }
    this.pendingFeeds.set(k, { par, done, timer: setTimeout(() => { if (this.silentFor(par) > 9000) this.markSuspect(par); done(false); }, 7000) });
    this.send({ t: 'feed', tree, child: v, drop: displaced || undefined }, par);
  }
  feedResult(tree, v, par, ok, exclude, displaced) {
    const k = tree + '|' + v;
    const pf = this.pendingFeeds.get(k);
    if (pf) { clearTimeout(pf.timer); this.pendingFeeds.delete(k); }
    const P = this.planners.get(tree); if (!P) return;
    P.unreserve(par);
    if (!ok) { exclude.add(par); if (exclude.size < 30 && this.members.has(v)) this.place(tree, v, exclude); return; }
    if (displaced) {
      // v took displaced's slot; the old parent stops feeding it and v feeds it instead
      P.attach(v, par);
      P.detach(displaced);
      if (par === this.me) this.closeEdge(edgeKey(tree, this.me, displaced));
      else this.send({ t: 'unfeed', tree, child: displaced }, par);
      this.place(tree, displaced, new Set());
    } else P.attach(v, par);
    for (const w of [...P.waiting]) { if (this.members.has(w)) this.place(tree, w, new Set()); else P.waiting = P.waiting.filter((x) => x !== w); }
  }
  onFeedRes(from, b) {
    const pf = this.pendingFeeds.get(b.tree + '|' + b.child);
    if (pf && pf.par === from) pf.done(!!b.ok);
  }
  onUnsub(from, tree) {
    const P = this.planners.get(tree); if (!P || tree.split(':')[0] !== this.me) return;
    const r = P.unsub(from);
    if (r.drop && r.parent) {
      if (r.parent === this.me) this.closeEdge(edgeKey(tree, this.me, from));
      else this.send({ t: 'unfeed', tree, child: from }, r.parent);
    }
    this.releasePassive(tree);
  }
  releasePassive(tree) {
    const P = this.planners.get(tree); if (!P) return;
    for (const u of P.releasable()) this.onUnsub(u, tree);
  }
  onOrphan(from, tree, par, preemptedBy) {
    const P = this.planners.get(tree); if (!P || tree.split(':')[0] !== this.me) return;
    if (this.pendingFeeds.has(tree + '|' + from)) return;
    const exclude = new Set(preemptedBy ? [preemptedBy] : []);
    if (par && par !== this.me) {
      exclude.add(par);
      const log = (this.orphanLog.get(par) || []).filter((t) => Date.now() - t < 15000);
      log.push(Date.now()); this.orphanLog.set(par, log);
      if (log.length >= 2 && this.silentFor(par) > 8000) {
        // several viewers lost the same relay: treat it as gone and re-home all its children now
        // (if it is actually alive, it will notice its own feed stopped and re-subscribe)
        this.markSuspect(par);
        for (const [t2, P2] of this.planners) {
          if (!P2.nodes.has(par)) continue;
          const orphans = P2.remove(par);
          this.closeEdge(edgeKey(t2, this.me, par));
          for (const kid of orphans) if (kid !== from && !this.pendingFeeds.has(t2 + '|' + kid)) this.place(t2, kid, new Set([par]));
        }
      }
    }
    P.detach(from);
    this.place(tree, from, exclude);
  }
  memberGone(uid) {
    // trees I coordinate: re-home the gone node's children (with their subtrees)
    for (const [tree, P] of this.planners) {
      for (const o of P.remove(uid)) this.place(tree, o, new Set());
      for (const [k, pf] of this.pendingFeeds) if (k.startsWith(tree + '|') && pf.par === uid) pf.done(false);
      this.releasePassive(tree);
    }
    // edges with that person
    for (const [k, e] of [...this.edges]) if (e.peer === uid) this.closeEdge(k);
    // streams sourced by that person
    for (const tree of [...this.subs.keys()]) if (tree.startsWith(uid + ':')) { this.subs.delete(tree); this.dropIncoming(tree); }
    this.watch.delete(uid);
  }

  // ------------------------------------------------------------------ relay side
  // The coordinator asks me to forward `tree` to `child`.
  onFeed(from, b) {
    const ok = from === b.tree.split(':')[0] && this.feed(b.tree, b.child, b.drop);
    this.send({ t: 'feed-res', tree: b.tree, child: b.child, ok }, from);
  }
  // `drop`: the child whose slot is taken over. A full relay could never add first and drop later.
  feed(tree, child, drop) {
    const [src, kind] = tree.split(':');
    if (!this.members.has(child) || child === this.me || this.state.bans.includes(child)) return false;
    const mine = src === this.me;
    if (!mine && !this.incoming.has(tree) && !this.subs.has(tree)) return false;
    const budget = this.relayCap() + (mine ? 4 : 0);
    const key = edgeKey(tree, this.me, child);
    const existing = this.edges.get(key);
    if (!existing && drop && drop !== child) this.closeEdge(edgeKey(tree, this.me, drop));
    if (!existing && this.usage() + COST[kind] > budget + 1e-9) {
      if (!this.makeRoom(kind, this.usage() + COST[kind] - budget)) return false;
    }
    if (!existing && this.downKids(tree).length >= FANOUT[kind]) return false;
    this.openDown(tree, kind, child);
    return true;
  }
  // Drop lower-priority forwarding (camera tiles first) to free `need` units for `kind`.
  makeRoom(kind, need) {
    const victims = [...this.edges.values()].filter((e) => e.dir === 'down' && e.kind !== 'f' && PRIO[e.kind] < PRIO[kind])
      .sort((a, b) => PRIO[a.kind] - PRIO[b.kind]);
    let freed = 0; const drop = [];
    for (const e of victims) { if (freed >= need - 1e-9) break; drop.push(e); freed += COST[e.kind]; }
    if (freed < need - 1e-9) return false;
    for (const e of drop) {
      this.closeEdge(e.key);
      if (e.tree.split(':')[0] === this.me) { this.onOrphan(e.peer, e.tree, null, this.me); }
      else this.send({ t: 'dropped', tree: e.tree }, e.peer);
    }
    return true;
  }
  downKids(tree) { const out = []; for (const e of this.edges.values()) if (e.dir === 'down' && e.tree === tree) out.push(e.peer); return out; }
  treeTrack(tree) {
    const [src, kind] = tree.split(':');
    if (src === this.me) {
      if (kind === 'a') return this.media.audio || null;
      if (kind === 's') return this.canShare(this.me) ? this.media.screen : null;
      return this.media.camOn && !this.state.videoOff[this.me] ? this.media.cam : null;
    }
    const inc = this.incoming.get(tree);
    if (!inc) return null;
    return (kind === 'a' ? inc.stream.getAudioTracks() : inc.stream.getVideoTracks())[0] || null;
  }
  newEdgePc(e) {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers() });
    e.pc = pc; e.ice = [];
    pc.onicecandidate = (ev) => { if (ev.candidate) this.send({ t: 'e-ice', key: e.key, eid: e.eid, cand: ev.candidate.toJSON() }, e.peer); };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') { clearTimeout(e.failT); e.up = true; if (e.dir === 'down') this.edgeBitrate(e); }
      if (st === 'failed' || st === 'closed') this.edgeDied(e);
      if (st === 'disconnected') { clearTimeout(e.failT); e.failT = setTimeout(() => { if (pc.connectionState !== 'connected') this.edgeDied(e); }, 6000); }
      this.emit('peer', e.peer);
    };
    e.failT = setTimeout(() => { if (pc.connectionState !== 'connected') this.edgeDied(e); }, 20000);
    return pc;
  }
  async openDown(tree, kind, child) {
    try { return await this.openDown2(tree, kind, child); } catch (err) { /* edge closed while being set up */ return null; }
  }
  async openDown2(tree, kind, child) {
    const key = edgeKey(tree, this.me, child);
    this.closeEdge(key);
    const e = { key, tree, kind, peer: child, dir: 'down', eid: C.randId(6) };
    this.edges.set(key, e);
    const pc = this.newEdgePc(e);
    if (kind === 'f') {
      e.file = pc.createDataChannel('file', { negotiated: true, id: 1 });
      e.file.binaryType = 'arraybuffer'; e.file.bufferedAmountLowThreshold = 1 << 18;
    } else {
      const tr = pc.addTransceiver(kind === 'a' ? 'audio' : 'video', { direction: 'sendonly' });
      await syncSender(tr.sender, () => this.treeTrack(tree));
      if (kind !== 'a') try { tr.sender.track && (tr.sender.track.contentHint = kind === 's' ? 'detail' : 'motion'); } catch (err) {}
    }
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (this.edges.get(key) !== e) return null;
    this.send({ t: 'e-offer', key, eid: e.eid, tree, kind, sdp: pc.localDescription.sdp }, child);
    return e;
  }
  edgeBitrate(e) {
    if (e.kind === 'f') return;
    const s = e.pc.getSenders()[0]; if (!s) return;
    const prm = s.getParameters();
    if (!prm.encodings || !prm.encodings.length) return;
    const low = this.s.lowBandwidth;
    let br = BITRATE[e.kind];
    if (e.kind === 'a') { const src = e.tree.split(':')[0]; if (src === this.me ? this.media.screenAudio : (this.members.get(src) || {}).sa) br = 96000; }
    prm.encodings[0].maxBitrate = Math.round(br * (low ? 0.6 : 1));
    if (e.kind === 'v') prm.encodings[0].scaleResolutionDownBy = 3;
    if (e.kind === 'h') prm.encodings[0].scaleResolutionDownBy = 1.5;
    if (e.kind === 's') prm.encodings[0].maxFramerate = 8;
    if (e.kind === 'v') prm.encodings[0].maxFramerate = 12;
    s.setParameters(prm).catch(() => {});
  }
  async onEdgeOffer(from, b) {
    try { await this.onEdgeOffer2(from, b); } catch (err) { /* superseded edge */ }
  }
  async onEdgeOffer2(from, b) {
    const [src, kind] = b.tree.split(':');
    if (kind === 'f') { if (!b.key.startsWith('f:')) return; }
    else if (!this.subs.has(b.tree) && !this.downKids(b.tree).length) { this.send({ t: 'unsub', tree: b.tree }, src); return; }
    if (b.key !== (kind === 'f' ? 'f:' : '') + edgeKey(b.tree, from, this.me)) return;
    this.closeEdge(b.key);
    const e = { key: b.key, tree: b.tree, kind, peer: from, dir: 'up', eid: b.eid };
    this.edges.set(b.key, e);
    const pc = this.newEdgePc(e);
    if (kind === 'f') {
      e.file = pc.createDataChannel('file', { negotiated: true, id: 1 });
      e.file.binaryType = 'arraybuffer';
      e.file.onmessage = (ev) => {
        this.onFileData(from, ev.data);
        if (typeof ev.data === 'string' && ev.data.includes('"end"')) setTimeout(() => this.closeEdge(e.key), 800);
      };
    }
    pc.ontrack = (ev) => {
      const stream = new MediaStream([ev.track]);
      const prev = this.incoming.get(b.tree);
      this.incoming.set(b.tree, { edge: e, stream });
      if (prev && prev.edge !== e) setTimeout(() => this.closeEdge(prev.edge.key), 1500);
      this.orphanSent.delete(b.tree);
      const s = this.subs.get(b.tree); if (s) s.full = false;
      // children of mine keep receiving through the new upstream
      for (const d of this.edges.values()) if (d.dir === 'down' && d.tree === b.tree) {
        const sd = d.pc.getSenders()[0]; if (sd) sd.replaceTrack(ev.track).catch(() => {});
      }
      if (kind === 'a') this.attachAudioSrc(src, stream);
      this.emit('media', src);
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: b.sdp });
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    if (this.edges.get(b.key) !== e) return;
    this.send({ t: 'e-answer', key: b.key, eid: e.eid, sdp: pc.localDescription.sdp }, from);
    for (const c of e.ice.splice(0)) pc.addIceCandidate(c).catch(() => {});
  }
  async onEdgeAnswer(from, b) {
    const e = this.edges.get(b.key);
    if (!e || e.peer !== from || e.dir !== 'down' || e.eid !== b.eid || e.pc.signalingState !== 'have-local-offer') return;
    try { await e.pc.setRemoteDescription({ type: 'answer', sdp: b.sdp }); } catch (err) { return; }
    for (const c of e.ice.splice(0)) e.pc.addIceCandidate(c).catch(() => {});
    if (e.kind === 'f') e.file.onopen = () => this.serveFileOn(e, e.fileId);
  }
  onEdgeIce(from, b) {
    const e = this.edges.get(b.key);
    if (!e || e.peer !== from || e.eid !== b.eid) return;
    if (e.pc.remoteDescription) e.pc.addIceCandidate(b.cand).catch(() => {});
    else e.ice.push(b.cand);
  }
  edgeDied(e) {
    if (this.edges.get(e.key) !== e) return;
    this.closeEdge(e.key);
    if (e.dir === 'up' && e.kind !== 'f') this.reportOrphan(e.tree, e.peer);
  }
  reportOrphan(tree, par, preempted) {
    const src = tree.split(':')[0];
    if (!this.members.has(src) || (!this.subs.has(tree) && !this.downKids(tree).length)) return;
    const last = this.orphanSent.get(tree) || 0;
    if (!preempted && Date.now() - last < 3000) return;
    this.orphanSent.set(tree, Date.now());
    this.send({ t: 'orphan', tree, par, pre: !!preempted }, src);
  }
  closeEdge(key) {
    const e = this.edges.get(key); if (!e) return;
    this.edges.delete(key);
    clearTimeout(e.failT);
    try { e.pc.close(); } catch (err) {}
    if (e.dir === 'up') {
      const inc = this.incoming.get(e.tree);
      if (inc && inc.edge === e) {
        this.incoming.delete(e.tree);
        if (e.kind === 'a') this.detachAudioSrc(e.tree.split(':')[0]);
        this.emit('media', e.tree.split(':')[0]);
      }
    }
  }
  dropIncoming(tree) {
    for (const [k, e] of [...this.edges]) if (e.dir === 'up' && e.tree === tree) this.closeEdge(k);
    this.incoming.delete(tree);
  }
  async updateSenders() {
    if (!this.large) return super.updateSenders();
    for (const e of this.edges.values()) {
      if (e.dir !== 'down' || e.kind === 'f' || e.tree.split(':')[0] !== this.me) continue;
      const s = e.pc.getSenders()[0];
      if (s) await syncSender(s, () => this.treeTrack(e.tree));
    }
    this.applyBitrate();
  }
  applyBitrate() { if (!this.large) return super.applyBitrate(); for (const e of this.edges.values()) if (e.dir === 'down' && e.up) this.edgeBitrate(e); }
  async mediaChanged() {
    if (this.large && this.media.micOn && !this.isSpeaker(this.me)) {
      this.media.forceMicOff();
      this.emit('toast', 'In a large meeting only speakers can talk. Raise your hand to ask the host.');
    }
    return super.mediaChanged();
  }

  // ------------------------------------------------------------------ audio, levels, stats
  attachAudioSrc(src, stream) {
    let el = this.audioEls.get(src);
    if (!el) { el = document.createElement('audio'); el.autoplay = true; el.style.display = 'none'; document.body.appendChild(el); this.audioEls.set(src, el); }
    el.srcObject = stream;
    if (this.s.speaker && el.setSinkId) el.setSinkId(this.s.speaker).catch(() => {});
    el.play().catch(() => this.emit('autoplay-blocked'));
    this.applyAudioRules();
  }
  resumeAudio() { super.resumeAudio(); for (const el of this.audioEls.values()) el.play().catch(() => {}); }
  detachAudioSrc(src) { const el = this.audioEls.get(src); if (el) { el.srcObject = null; el.remove(); this.audioEls.delete(src); } }
  applyAudioRules() {
    if (!this.large) return super.applyAudioRules();
    const blocked = store.u.get('blocked', []);
    const paused = this.state.session === 'paused';
    for (const [src, el] of this.audioEls) {
      const hm = this.state.hardMuted[src];
      el.muted = !!((hm && (hm < 0 || hm > Date.now())) || blocked.includes(src) || (paused && !this.canModerate(src)) || this.localMuted?.has(src) || !this.isSpeaker(src));
    }
  }
  setSpeaker(id) { super.setSpeaker(id); for (const el of this.audioEls.values()) if (el.setSinkId) el.setSinkId(id).catch(() => {}); }
  levelSources() {
    if (!this.large) return super.levelSources();
    const out = [[this.me, this.media.micOn && this.media.mic ? this.media.mic : null]];
    for (const [tree, inc] of this.incoming) if (tree.endsWith(':a')) out.push([tree.split(':')[0], inc.stream.getAudioTracks()[0]]);
    return out;
  }
  streamOf(uid, kind) {
    if (!this.large) return super.streamOf(uid, kind);
    if (kind === 'cam') { const h = this.incoming.get(uid + ':h') || this.incoming.get(uid + ':v'); return h ? h.stream : null; }
    const inc = this.incoming.get(uid + ':' + (kind === 'screen' ? 's' : 'a'));
    return inc ? inc.stream : null;
  }
  async pollStats() {
    if (!this.large) return super.pollStats();
    let worst = 'good';
    for (const [tree, inc] of this.incoming) {
      const e = inc.edge;
      try {
        const st = await e.pc.getStats();
        let rtt = 0, lost = 0, recv = 0, frames = 0;
        st.forEach((r) => {
          if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') rtt = (r.currentRoundTripTime || 0) * 1000;
          if (r.type === 'inbound-rtp') { lost += r.packetsLost || 0; recv += r.packetsReceived || 0; frames += r.framesDecoded || 0; }
        });
        const dL = lost - (e.pl || 0), dR = recv - (e.pr || 0); e.pl = lost; e.pr = recv; e.frames = frames;
        const loss = dR + dL > 0 ? dL / (dR + dL) : 0;
        e.q = rtt > 400 || loss > 0.08 ? 'poor' : rtt > 200 || loss > 0.03 ? 'fair' : 'good';
        e.rtt = Math.round(rtt); e.loss = Math.round(loss * 1000) / 10;
        if (e.q === 'poor' || (e.q === 'fair' && worst === 'good')) worst = e.q;
      } catch (err) {}
    }
    this.quality = this.bus && !this.bus.online() ? 'offline' : worst;
    this.emit('stats', this.quality);
  }
  medianRtt() {
    if (!this.large) return super.medianRtt();
    const v = [...this.incoming.values()].map((i) => i.edge.rtt).filter((x) => x > 0).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : 0;
  }
  // Depth of my position in a tree (for "connection details").
  treeInfo() {
    const rows = [];
    for (const [tree, inc] of this.incoming) rows.push({ tree, from: inc.edge.peer, q: inc.edge.q, rtt: inc.edge.rtt, loss: inc.edge.loss, kids: this.downKids(tree).length });
    return { rows, usage: Math.round(this.usage() * 100) / 100, cap: this.relayCap(), sourcing: [...this.planners].map(([t, P]) => ({ tree: t, ...P.stats() })) };
  }

  // ------------------------------------------------------------------ files (on-demand data edge)
  requestFile(id) {
    if (!this.large) return super.requestFile(id);
    const f = this.files.get(id);
    if (!f || f.blob || f.progress != null) return;
    const src = f.holders.find((u) => u !== this.me && this.members.has(u));
    if (!src) { this.emit('toast', 'Nobody who has this file is in the room right now.'); return; }
    f.progress = 0; f.parts = []; f.got = 0; f.last = Date.now();
    this.send({ t: 'file-link', id }, src);
    this.emit('files');
  }
  async onFileLink(from, b) {
    const f = this.files.get(b.id);
    if (!f || !f.blob) return;
    await this.openDownFile('f' + b.id + ':f', from, b.id);
  }
  async openDownFile(tree, child, fileId) {
    const key = 'f:' + edgeKey(tree, this.me, child);
    this.closeEdge(key);
    const e = { key, tree, kind: 'f', peer: child, dir: 'down', fileId, eid: C.randId(6) };
    this.edges.set(key, e);
    const pc = this.newEdgePc(e);
    e.file = pc.createDataChannel('file', { negotiated: true, id: 1 });
    e.file.binaryType = 'arraybuffer'; e.file.bufferedAmountLowThreshold = 1 << 18;
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.send({ t: 'e-offer', key, eid: e.eid, tree, kind: 'f', sdp: pc.localDescription.sdp }, child);
    return e;
  }

  // ------------------------------------------------------------------ host actions for large rooms
  setSpeakerRole(uid, on) {
    const sp = this.state.speakers.filter((x) => x !== uid);
    if (on) { if (sp.length >= 12) return 'Up to 12 extra speakers.'; sp.push(uid); }
    this.patch({ speakers: sp });
    if (on) this.ctl(uid, { t: 'ask-unmute', uid });
    return '';
  }
  setSpotlight(uid) { this.patch({ spotlight: uid || '' }); }

  async _leave(quiet, reason) {
    clearInterval(this.subTimer); clearTimeout(this.recT); clearTimeout(this.qT);
    for (const k of [...this.edges.keys()]) this.closeEdge(k);
    for (const src of [...this.audioEls.keys()]) this.detachAudioSrc(src);
    return super._leave(quiet, reason);
  }
}

function edgeKey(tree, from, to) { return tree + '|' + from + '>' + to; }
function stOf(m) { return { mic: !!m.mic, cam: !!m.cam, screen: !!m.screen, sa: !!m.sa, hand: !!m.hand, handAt: m.handAt || 0 }; }
