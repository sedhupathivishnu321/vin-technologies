// Relay-tree planner for large meetings. Each media source (one person's camera, screen or
// voice) is delivered through its own tree: the source feeds a few viewers, each of them
// forwards to a few more, and so on. This class only does the bookkeeping; it runs on the
// source's device, which coordinates its own tree. Pure logic, so it can be unit-tested.

// Upload cost of forwarding one stream to one child, in "relay units" (1 unit ~ 400 kbps).
// v = camera tile (320x180, ~160 kbps), h = spotlighted camera (640x360, ~400 kbps),
// s = presenter's screen (~500 kbps), a = voice (~32 kbps), f = file transfer (no budget).
export const COST = { v: 0.4, h: 1, s: 1.25, a: 0.1, f: 0 };
export const BITRATE = { v: 160000, h: 400000, s: 500000, a: 40000 };
// Most children one node may feed in a single tree.
export const FANOUT = { v: 4, h: 4, s: 4, a: 10 };

export class TreePlanner {
  // src: uid of the source; kind: 'v' | 'h' | 's' | 'a'
  // freeOf(uid): spare relay units a node reported (for the source: its own spare units)
  constructor(src, kind, freeOf) {
    this.src = src; this.kind = kind; this.freeOf = freeOf;
    this.nodes = new Map(); // uid -> { parent: uid|null, kids: Set, passive: bool }
    this.reserved = new Map(); // uid -> units promised but not yet confirmed
    this.waiting = []; // uids that could not be placed yet
  }
  node(u) {
    if (u === this.src) return null;
    let n = this.nodes.get(u);
    if (!n) { n = { parent: null, kids: new Set(), passive: false }; this.nodes.set(u, n); }
    return n;
  }
  kids(u) { return u === this.src ? this.rootKids() : (this.nodes.get(u) ? this.nodes.get(u).kids : new Set()); }
  rootKids() { const s = new Set(); for (const [u, n] of this.nodes) if (n.parent === this.src) s.add(u); return s; }
  attached(u) {
    let hops = 0;
    while (u !== this.src) {
      const n = this.nodes.get(u);
      if (!n || !n.parent || ++hops > 64) return false;
      u = n.parent;
    }
    return true;
  }
  depth(u) {
    let d = 0, hops = 0;
    while (u !== this.src) { const n = this.nodes.get(u); if (!n || !n.parent || ++hops > 64) return Infinity; u = n.parent; d++; }
    return d;
  }
  descendants(u) {
    const out = new Set(), st = [...this.kids(u)];
    while (st.length) { const x = st.pop(); if (out.has(x)) continue; out.add(x); for (const k of this.kids(x)) st.push(k); }
    return out;
  }
  spare(u) { return (this.freeOf(u) || 0) - (this.reserved.get(u) || 0); }
  // Best parent for v: shallowest attached node with a free fan-out slot and enough upload.
  pick(v, exclude = new Set()) {
    const cost = COST[this.kind], fan = FANOUT[this.kind];
    const desc = this.descendants(v);
    let best = null, bd = Infinity, bs = -Infinity;
    for (const c of [this.src, ...this.nodes.keys()]) {
      if (c === v || desc.has(c) || exclude.has(c)) continue;
      if (c !== this.src && !this.attached(c)) continue;
      if (this.kids(c).size >= fan) continue;
      const sp = this.spare(c);
      if (sp + 1e-9 < cost) continue;
      const d = this.depth(c);
      if (d < bd || (d === bd && sp > bs)) { best = c; bd = d; bs = sp; }
    }
    return best;
  }
  // No free slot, but v can relay: take the slot of a shallow node that cannot relay (X) and
  // hang X under v instead. Returns { parent, displaced } or null.
  insertion(v, exclude = new Set()) {
    const cost = COST[this.kind];
    if (this.spare(v) + 1e-9 < cost) return null;
    const desc = this.descendants(v);
    let best = null, bd = Infinity;
    for (const [x, n] of this.nodes) {
      if (x === v || desc.has(x) || !n.parent || exclude.has(n.parent) || n.kids.size || !this.attached(x)) continue;
      if (this.spare(x) + 1e-9 >= cost) continue; // x could relay itself; leave it
      const d = this.depth(x);
      if (d < bd) { best = { parent: n.parent, displaced: x }; bd = d; }
    }
    return best;
  }
  reserve(p) { this.reserved.set(p, (this.reserved.get(p) || 0) + COST[this.kind]); }
  unreserve(p) { const r = (this.reserved.get(p) || 0) - COST[this.kind]; if (r <= 1e-9) this.reserved.delete(p); else this.reserved.set(p, r); }
  attach(v, p) {
    const n = this.node(v);
    if (n.parent && n.parent !== this.src && this.nodes.get(n.parent)) this.nodes.get(n.parent).kids.delete(v);
    n.parent = p;
    if (p !== this.src) this.node(p).kids.add(v);
    n.passive = false;
    this.waiting = this.waiting.filter((x) => x !== v);
  }
  detach(v) {
    const n = this.nodes.get(v); if (!n) return;
    if (n.parent && n.parent !== this.src && this.nodes.get(n.parent)) this.nodes.get(n.parent).kids.delete(v);
    n.parent = null;
  }
  // A node left the meeting: drop it; its children (with their own subtrees) need new parents.
  remove(x) {
    const n = this.nodes.get(x);
    this.waiting = this.waiting.filter((u) => u !== x);
    this.reserved.delete(x);
    if (!n) return [];
    this.detach(x);
    const orphans = [...n.kids];
    for (const k of orphans) { const kn = this.nodes.get(k); if (kn) kn.parent = null; }
    this.nodes.delete(x);
    return orphans;
  }
  // Viewer no longer wants the stream. Leaves are dropped; relays stay as passive forwarders.
  unsub(v) {
    const n = this.nodes.get(v); if (!n) return { drop: false };
    if (n.kids.size) { n.passive = true; return { drop: false }; }
    const parent = n.parent;
    this.detach(v); this.nodes.delete(v);
    this.waiting = this.waiting.filter((u) => u !== v);
    return { drop: true, parent };
  }
  // Passive relays whose children all left can be released.
  releasable() { return [...this.nodes].filter(([, n]) => n.passive && !n.kids.size).map(([u]) => u); }
  stats() {
    let maxD = 0, sum = 0, n = 0, unplaced = 0;
    for (const u of this.nodes.keys()) { const d = this.depth(u); if (d === Infinity) { unplaced++; continue; } maxD = Math.max(maxD, d); sum += d; n++; }
    return { placed: n, unplaced, maxDepth: maxD, avgDepth: n ? sum / n : 0 };
  }
}
