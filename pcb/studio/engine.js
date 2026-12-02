/* VIN PCB Studio — engine: schematic netlist, PCB geometry, connectivity, ratsnest, DRC and a grid autorouter.
 * Pure functions on plain JSON so they run in the browser and in Node tests. */
(function () {
  "use strict";
  var VS = (typeof window !== "undefined" ? window : global).VS = (typeof window !== "undefined" ? window : global).VS || {};

  function rot(x, y, r) { r = ((r % 360) + 360) % 360; return r === 90 ? [-y, x] : r === 180 ? [-x, -y] : r === 270 ? [y, -x] : [x, y]; }
  VS.rot = rot;
  var key = function (x, y) { return Math.round(x) + "," + Math.round(y); };

  /* ------------------------------------------------------------------ union-find */
  function UF() { this.p = {}; }
  UF.prototype.find = function (a) { var p = this.p; if (!(a in p)) p[a] = a; while (p[a] !== a) { p[a] = p[p[a]]; a = p[a]; } return a; };
  UF.prototype.union = function (a, b) { var x = this.find(a), y = this.find(b); if (x !== y) this.p[x] = y; };
  VS.UF = UF;

  /* ------------------------------------------------------------------ schematic */
  VS.pinPos = function (part, pin) { var q = rot(pin.x, pin.y, part.rot || 0); return [part.x + q[0], part.y + q[1]]; };
  VS.pinDir = function (part, pin) {
    var v = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] }[pin.dir] || [0, 0];
    return rot(v[0], v[1], part.rot || 0);
  };
  function onSeg(p, a, b) {
    var cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    if (Math.abs(cross) > 0.5) return false;
    return p[0] >= Math.min(a[0], b[0]) - 0.5 && p[0] <= Math.max(a[0], b[0]) + 0.5 && p[1] >= Math.min(a[1], b[1]) - 0.5 && p[1] <= Math.max(a[1], b[1]) + 0.5;
  }
  VS.onSeg = onSeg;

  // returns { pinNet: {"R1.1": "GND"}, nets: {GND: [{ref, pin}]}, unconnected: [{ref,pin,x,y}], junctions: [[x,y]] }
  VS.netlist = function (sch) {
    var uf = new UF(), SYM = VS.SYM, wires = sch.wires || [], labels = sch.labels || [], parts = sch.parts || [];
    var endCount = {};
    wires.forEach(function (w) {
      for (var i = 1; i < w.pts.length; i++) uf.union(key(w.pts[0][0], w.pts[0][1]), key(w.pts[i][0], w.pts[i][1]));
      [w.pts[0], w.pts[w.pts.length - 1]].forEach(function (e) { var k = key(e[0], e[1]); endCount[k] = (endCount[k] || 0) + 1; });
      for (var j = 1; j < w.pts.length - 1; j++) { var k2 = key(w.pts[j][0], w.pts[j][1]); endCount[k2] = (endCount[k2] || 0) + 2; }
    });
    var junctions = {};
    wires.forEach(function (w) {
      [w.pts[0], w.pts[w.pts.length - 1]].forEach(function (e) {
        wires.forEach(function (w2) {
          if (w2 === w) return;
          for (var i = 1; i < w2.pts.length; i++) if (onSeg(e, w2.pts[i - 1], w2.pts[i])) {
            uf.union(key(e[0], e[1]), key(w2.pts[0][0], w2.pts[0][1]));
            var isEnd = (e[0] === w2.pts[0][0] && e[1] === w2.pts[0][1]) || (e[0] === w2.pts[w2.pts.length - 1][0] && e[1] === w2.pts[w2.pts.length - 1][1]);
            if (!isEnd) junctions[key(e[0], e[1])] = [e[0], e[1]];
          }
        });
      });
    });
    labels.forEach(function (l) { uf.union(key(l.x, l.y), "L:" + l.name); });
    var pinPts = [];
    parts.forEach(function (p) {
      var s = SYM[p.type]; if (!s) return;
      s.pins.forEach(function (pin) {
        var q = VS.pinPos(p, pin), k = key(q[0], q[1]);
        if (s.kind === "power") uf.union(k, "L:" + p.value);
        else { uf.union("P:" + p.ref + "." + pin.num, k); pinPts.push({ ref: p.ref, pin: pin.num, x: q[0], y: q[1], k: k }); }
        endCount[k] = (endCount[k] || 0) + 1;
      });
    });
    Object.keys(endCount).forEach(function (k) { if (endCount[k] >= 3) { var a = k.split(",").map(Number); junctions[k] = a; } });
    // members per root
    var roots = {};
    Object.keys(uf.p).forEach(function (n) { var r = uf.find(n); (roots[r] = roots[r] || []).push(n); });
    var pinNet = {}, nets = {}, unconnected = [], auto = 0, used = {}, ncs = {};
    (sch.nc || []).forEach(function (q) { ncs[key(q.x, q.y)] = 1; });
    var rootName = {};
    pinPts.sort(function (a, b) { return a.ref.localeCompare(b.ref, undefined, { numeric: true }) || a.pin.localeCompare(b.pin, undefined, { numeric: true }); });
    pinPts.forEach(function (pp) {
      var r = uf.find("P:" + pp.ref + "." + pp.pin);
      if (!(r in rootName)) {
        var mem = roots[r] || [], lbl = mem.filter(function (m) { return m.indexOf("L:") === 0; }).map(function (m) { return m.slice(2); }).sort();
        var pins = mem.filter(function (m) { return m.indexOf("P:") === 0; });
        var name = lbl[0];
        if (!name) { do { auto++; name = "N$" + auto; } while (used[name]); }
        used[name] = 1; rootName[r] = name;
        if (pins.length < 2 && !lbl.length) rootName[r] = "";
      }
      var nm = rootName[r];
      var mem2 = roots[r] || [], others = mem2.filter(function (m) { return m.indexOf("P:") === 0 || m.indexOf("L:") === 0; });
      if (others.length < 2 && !ncs[pp.k]) unconnected.push(pp);
      if (!nm) return;
      pinNet[pp.ref + "." + pp.pin] = nm;
      (nets[nm] = nets[nm] || []).push({ ref: pp.ref, pin: pp.pin });
    });
    return { pinNet: pinNet, nets: nets, unconnected: unconnected, junctions: Object.keys(junctions).map(function (k) { return junctions[k]; }) };
  };

  VS.erc = function (sch) {
    var out = [], nl = VS.netlist(sch), seen = {};
    (sch.parts || []).forEach(function (p) {
      var s = VS.SYM[p.type]; if (!s || s.kind === "power") return;
      if (seen[p.ref]) out.push({ type: "error", msg: "Duplicate designator " + p.ref, x: p.x, y: p.y }); seen[p.ref] = 1;
      if (/\?$/.test(p.ref)) out.push({ type: "error", msg: p.ref + " is not annotated (run Annotate)", x: p.x, y: p.y });
      if (s.fps.length && !p.fp) out.push({ type: "error", msg: p.ref + " has no footprint", x: p.x, y: p.y });
    });
    nl.unconnected.forEach(function (u) { out.push({ type: "warning", msg: "Pin " + u.ref + "." + u.pin + " is not connected to anything", x: u.x, y: u.y }); });
    Object.keys(nl.nets).forEach(function (n) { if (nl.nets[n].length === 1) { var m = nl.nets[n][0]; out.push({ type: "warning", msg: "Net " + n + " has only one pin (" + m.ref + "." + m.pin + ")", x: 0, y: 0 }); } });
    return out;
  };

  // give every "R?" a free number, per prefix
  VS.annotate = function (sch) {
    var taken = {};
    sch.parts.forEach(function (p) { var m = /^([A-Z#]+)(\d+)$/.exec(p.ref); if (m) taken[p.ref] = 1; });
    sch.parts.slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; }).forEach(function (p) {
      if (!/\?$/.test(p.ref)) return;
      var pre = p.ref.slice(0, -1), n = 1; while (taken[pre + n]) n++; p.ref = pre + n; taken[p.ref] = 1;
    });
  };

  /* ------------------------------------------------------------------ PCB geometry */
  VS.compFp = function (sch, ref) { var p = (sch.parts || []).filter(function (x) { return x.ref === ref; })[0]; return p ? VS.FP[p.fp] : null; };
  VS.localToWorld = function (c, x, y) {
    if (c.side === "B") x = -x;
    var q = rot(x, y, c.rot || 0); return [c.x + q[0], c.y + q[1]];
  };
  // world pads with nets and layers
  VS.pads = function (proj) {
    var out = [], sch = proj.sch, pcb = proj.pcb;
    pcb.comps.forEach(function (c) {
      var part = sch.parts.filter(function (p) { return p.ref === c.ref; })[0]; if (!part) return;
      var f = VS.FP[part.fp]; if (!f) return;
      var s = VS.SYM[part.type];
      f.pads.forEach(function (pd, i) {
        var q = VS.localToWorld(c, pd.x, pd.y), sw = (c.rot || 0) % 180 !== 0;
        var pin = VS.pinForPad(s, part.fp, pd.num);
        out.push({ ref: c.ref, num: pd.num, idx: i, x: q[0], y: q[1], w: sw ? pd.h : pd.w, h: sw ? pd.w : pd.h, shape: pd.shape, drill: pd.drill,
          layers: pd.drill ? ["F", "B"] : [c.side === "B" ? "B" : "F"], net: proj.nets[c.ref + "." + pin] || "" });
      });
    });
    return out;
  };
  VS.holes = function (proj) {
    var out = [];
    proj.pcb.comps.forEach(function (c) {
      var f = VS.compFp(proj.sch, c.ref); if (!f || !f.holes) return;
      f.holes.forEach(function (h) { var q = VS.localToWorld(c, h.x, h.y); out.push({ x: q[0], y: q[1], d: h.d, ref: c.ref }); });
    });
    return out;
  };
  VS.courtyard = function (proj, c) {
    var f = VS.compFp(proj.sch, c.ref); if (!f) return null;
    var a = VS.localToWorld(c, f.court[0], f.court[1]), b = VS.localToWorld(c, f.court[2], f.court[3]);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  };

  /* copper shapes: {k:'cap', ax,ay,bx,by,r} or {k:'rect', x0,y0,x1,y1}, plus layers, net, src */
  function padShape(p) {
    if (p.shape === "rect") return { k: "rect", x0: p.x - p.w / 2, y0: p.y - p.h / 2, x1: p.x + p.w / 2, y1: p.y + p.h / 2 };
    var r = Math.min(p.w, p.h) / 2, dx = Math.max(0, p.w / 2 - r), dy = Math.max(0, p.h / 2 - r);
    return { k: "cap", ax: p.x - dx, ay: p.y - dy, bx: p.x + dx, by: p.y + dy, r: r };
  }
  VS.copper = function (proj, pads) {
    pads = pads || VS.pads(proj);
    var items = [];
    pads.forEach(function (p, i) { var s = padShape(p); s.layers = p.layers; s.net = p.net; s.src = { t: "pad", i: i, ref: p.ref, num: p.num }; s.cx = p.x; s.cy = p.y; items.push(s); });
    proj.pcb.traces.forEach(function (t, i) { items.push({ k: "cap", ax: t.a[0], ay: t.a[1], bx: t.b[0], by: t.b[1], r: t.w / 2, layers: [t.layer], net: t.net || "", src: { t: "trace", i: i }, cx: (t.a[0] + t.b[0]) / 2, cy: (t.a[1] + t.b[1]) / 2 }); });
    proj.pcb.vias.forEach(function (v, i) { items.push({ k: "cap", ax: v.x, ay: v.y, bx: v.x, by: v.y, r: v.d / 2, layers: ["F", "B"], net: v.net || "", src: { t: "via", i: i }, cx: v.x, cy: v.y }); });
    items.forEach(function (s) {
      if (s.k === "rect") s.bb = [s.x0, s.y0, s.x1, s.y1];
      else s.bb = [Math.min(s.ax, s.bx) - s.r, Math.min(s.ay, s.by) - s.r, Math.max(s.ax, s.bx) + s.r, Math.max(s.ay, s.by) + s.r];
    });
    return items;
  };

  function d2pt(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    t = Math.max(0, Math.min(1, t)); var x = ax + t * dx - px, y = ay + t * dy - py; return Math.sqrt(x * x + y * y);
  }
  function segX(a, b, c, d) {
    function o(p, q, r) { var v = (q[1] - p[1]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[1] - q[1]); return v > 1e-12 ? 1 : v < -1e-12 ? -1 : 0; }
    var o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
    return o1 !== o2 && o3 !== o4 && o1 && o2 && o3 && o4;
  }
  function segSeg(ax, ay, bx, by, cx, cy, dx, dy) {
    if (segX([ax, ay], [bx, by], [cx, cy], [dx, dy])) return 0;
    return Math.min(d2pt(ax, ay, cx, cy, dx, dy), d2pt(bx, by, cx, cy, dx, dy), d2pt(cx, cy, ax, ay, bx, by), d2pt(dx, dy, ax, ay, bx, by));
  }
  function ptRect(x, y, r) { var dx = Math.max(r.x0 - x, 0, x - r.x1), dy = Math.max(r.y0 - y, 0, y - r.y1); return Math.sqrt(dx * dx + dy * dy); }
  function segRect(ax, ay, bx, by, r) {
    var inside = function (x, y) { return x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1; };
    if (inside(ax, ay) || inside(bx, by)) return 0;
    var c = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
    for (var i = 0; i < 4; i++) if (segX([ax, ay], [bx, by], c[i], c[(i + 1) % 4])) return 0;
    var m = Math.min(ptRect(ax, ay, r), ptRect(bx, by, r));
    c.forEach(function (q) { m = Math.min(m, d2pt(q[0], q[1], ax, ay, bx, by)); });
    return m;
  }
  // edge-to-edge distance between two copper shapes (negative / zero = touching or overlapping)
  function dist(s, t) {
    if (s.k === "cap" && t.k === "cap") return segSeg(s.ax, s.ay, s.bx, s.by, t.ax, t.ay, t.bx, t.by) - s.r - t.r;
    if (s.k === "rect" && t.k === "rect") { var dx = Math.max(s.x0 - t.x1, 0, t.x0 - s.x1), dy = Math.max(s.y0 - t.y1, 0, t.y0 - s.y1); return Math.sqrt(dx * dx + dy * dy); }
    var c = s.k === "cap" ? s : t, r = s.k === "rect" ? s : t;
    return segRect(c.ax, c.ay, c.bx, c.by, r) - c.r;
  }
  VS.dist = dist; VS.segSeg = segSeg; VS.d2pt = d2pt;
  function share(a, b) { for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) return true; return false; }
  function bbNear(a, b, m) { return a[0] - m <= b[2] && b[0] - m <= a[2] && a[1] - m <= b[3] && b[1] - m <= a[3]; }

  /* ------------------------------------------------------------------ connectivity + ratsnest */
  VS.connectivity = function (proj, items) {
    items = items || VS.copper(proj);
    var uf = new UF(), n = items.length, pours = proj.pcb.pours || [];
    for (var i = 0; i < n; i++) uf.find(i);
    for (i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      var a = items[i], b = items[j];
      if (!share(a.layers, b.layers) || !bbNear(a.bb, b.bb, 0.001)) continue;
      if (dist(a, b) <= 1e-4) uf.union(i, j);
    }
    pours.forEach(function (po) {
      var first = -1;
      for (var k = 0; k < n; k++) if (items[k].net === po.net && items[k].layers.indexOf(po.layer) >= 0) { if (first < 0) first = k; else uf.union(first, k); }
    });
    return uf;
  };
  // [{net, a:[x,y], b:[x,y]}] — shortest links that would join the separate copper islands of every net
  VS.ratsnest = function (proj, items, uf) {
    items = items || VS.copper(proj); uf = uf || VS.connectivity(proj, items);
    var byNet = {}, lines = [];
    items.forEach(function (s, i) { if (s.src.t === "pad" && s.net) (byNet[s.net] = byNet[s.net] || []).push(i); });
    Object.keys(byNet).forEach(function (net) {
      var groups = {}, idx = byNet[net];
      idx.forEach(function (i) { var r = uf.find(i); (groups[r] = groups[r] || []).push(i); });
      var gs = Object.keys(groups).map(function (k) { return groups[k]; });
      if (gs.length < 2) return;
      var inTree = [gs[0]], rest = gs.slice(1);
      while (rest.length) {
        var best = null;
        inTree.forEach(function (g) { g.forEach(function (i) { rest.forEach(function (h, hi) { h.forEach(function (j) {
          var a = items[i], b = items[j], d = Math.hypot(a.cx - b.cx, a.cy - b.cy);
          if (!best || d < best.d) best = { d: d, a: [a.cx, a.cy], b: [b.cx, b.cy], hi: hi, ia: i, ib: j };
        }); }); }); });
        lines.push({ net: net, a: best.a, b: best.b, ia: best.ia, ib: best.ib });
        inTree.push(rest[best.hi]); rest.splice(best.hi, 1);
      }
    });
    return lines;
  };

  /* ------------------------------------------------------------------ DRC */
  VS.drc = function (proj) {
    var pcb = proj.pcb, R = pcb.rules, out = [], items = VS.copper(proj), n = items.length;
    var W = pcb.board.w, H = pcb.board.h;
    function label(s) { return s.src.t === "pad" ? "pad " + s.src.ref + "." + s.src.num : s.src.t === "via" ? "via" : "track"; }
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      var a = items[i], b = items[j];
      if (!share(a.layers, b.layers) || !bbNear(a.bb, b.bb, R.clear)) continue;
      if (a.src.t === "pad" && b.src.t === "pad" && a.src.ref === b.src.ref && a.src.num === b.src.num) continue;
      var d = dist(a, b);
      if (a.net && a.net === b.net) continue;
      if (d <= 1e-4) out.push({ type: "error", rule: "short", msg: "Short: " + label(a) + " (" + (a.net || "no net") + ") touches " + label(b) + " (" + (b.net || "no net") + ")", x: (a.cx + b.cx) / 2, y: (a.cy + b.cy) / 2 });
      else if (d < R.clear - 1e-4) out.push({ type: "error", rule: "clearance", msg: "Clearance " + d.toFixed(3) + " mm < " + R.clear + " mm between " + label(a) + " and " + label(b), x: (a.cx + b.cx) / 2, y: (a.cy + b.cy) / 2 });
    }
    pcb.traces.forEach(function (t) { if (t.w < R.minW - 1e-6) out.push({ type: "error", rule: "width", msg: "Track width " + t.w + " mm < minimum " + R.minW + " mm (net " + (t.net || "?") + ")", x: (t.a[0] + t.b[0]) / 2, y: (t.a[1] + t.b[1]) / 2 }); });
    pcb.vias.forEach(function (v) {
      if (v.drill < R.minDrill - 1e-6) out.push({ type: "error", rule: "drill", msg: "Via drill " + v.drill + " mm < minimum " + R.minDrill + " mm", x: v.x, y: v.y });
      var ring = (v.d - v.drill) / 2; if (ring < R.minRing - 1e-6) out.push({ type: "error", rule: "ring", msg: "Via annular ring " + ring.toFixed(3) + " mm < " + R.minRing + " mm", x: v.x, y: v.y });
    });
    VS.pads(proj).forEach(function (p) {
      if (p.drill && p.drill < R.minDrill - 1e-6) out.push({ type: "error", rule: "drill", msg: "Pad " + p.ref + "." + p.num + " drill " + p.drill + " mm < " + R.minDrill + " mm", x: p.x, y: p.y });
    });
    items.forEach(function (s) {
      var e = Math.min(s.bb[0], s.bb[1], W - s.bb[2], H - s.bb[3]);
      if (e < R.edge - 1e-4) out.push({ type: "error", rule: "edge", msg: (e < 0 ? "Outside the board: " : "Too close to board edge (" + e.toFixed(2) + " mm < " + R.edge + " mm): ") + label(s), x: s.cx, y: s.cy });
    });
    var cy = pcb.comps.map(function (c) { return { c: c, b: VS.courtyard(proj, c) }; }).filter(function (x) { return x.b; });
    for (i = 0; i < cy.length; i++) for (j = i + 1; j < cy.length; j++) {
      var p = cy[i].b, q = cy[j].b;
      if (cy[i].c.side === cy[j].c.side && p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3]) out.push({ type: "warning", rule: "courtyard", msg: "Parts overlap: " + cy[i].c.ref + " and " + cy[j].c.ref, x: (cy[i].c.x + cy[j].c.x) / 2, y: (cy[i].c.y + cy[j].c.y) / 2 });
    }
    VS.ratsnest(proj, items).forEach(function (l) { out.push({ type: "error", rule: "unrouted", msg: "Unrouted connection on net " + l.net, x: (l.a[0] + l.b[0]) / 2, y: (l.a[1] + l.b[1]) / 2 }); });
    return out;
  };

  /* ------------------------------------------------------------------ autorouter (two-layer grid A*) */
  // Routes every ratsnest link it can. Returns {routed, failed}. Adds traces/vias to proj.pcb in place.
  VS.autoroute = function (proj, opt) {
    opt = opt || {};
    var pcb = proj.pcb, R = pcb.rules, g = opt.grid || 0.25, w = opt.width || R.traceW, viaD = R.viaD, viaDr = R.viaDrill;
    var NX = Math.floor(pcb.board.w / g) + 1, NY = Math.floor(pcb.board.h / g) + 1, N = NX * NY;
    var netIds = {}, netNames = [""];
    function nid(n) { if (!n) return 0; if (!(n in netIds)) { netIds[n] = netNames.length; netNames.push(n); } return netIds[n]; }
    var MULTI = 65535;
    var keep = { F: new Uint16Array(N), B: new Uint16Array(N) };
    function mark(layer, x, y, net) { var i = y * NX + x, v = keep[layer][i]; keep[layer][i] = v === 0 || v === net ? net : MULTI; }
    function stamp(s, netId) {
      var m = R.clear + w / 2 + (s.k === "cap" ? s.r : 0);
      var x0 = Math.max(0, Math.floor((s.bb[0] - R.clear - w / 2) / g)), x1 = Math.min(NX - 1, Math.ceil((s.bb[2] + R.clear + w / 2) / g));
      var y0 = Math.max(0, Math.floor((s.bb[1] - R.clear - w / 2) / g)), y1 = Math.min(NY - 1, Math.ceil((s.bb[3] + R.clear + w / 2) / g));
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        var px = x * g, py = y * g, d = s.k === "cap" ? d2pt(px, py, s.ax, s.ay, s.bx, s.by) : ptRect(px, py, s);
        var lim = s.k === "cap" ? m : R.clear + w / 2;
        if (d < lim - 1e-6) s.layers.forEach(function (L) { mark(L, x, y, netId || MULTI); });
      }
    }
    var items = VS.copper(proj);
    items.forEach(function (s) { stamp(s, nid(s.net)); });
    VS.holes(proj).forEach(function (h) { stamp({ k: "cap", ax: h.x, ay: h.y, bx: h.x, by: h.y, r: h.d / 2, layers: ["F", "B"], bb: [h.x - h.d / 2, h.y - h.d / 2, h.x + h.d / 2, h.y + h.d / 2] }, 0); });
    var edge = R.edge + w / 2;
    for (var y = 0; y < NY; y++) for (var x = 0; x < NX; x++) {
      if (x * g < edge || y * g < edge || pcb.board.w - x * g < edge || pcb.board.h - y * g < edge) { keep.F[y * NX + x] = MULTI; keep.B[y * NX + x] = MULTI; }
    }
    var viaBlockR = viaD / 2 + R.clear;
    function free(L, i, net) { var v = keep[L][i]; return v === 0 || v === net; }
    function viaOk(i, net) {
      var cx = i % NX, cy = (i / NX) | 0, rr = Math.ceil((viaBlockR - w / 2) / g);
      for (var dy = -rr; dy <= rr; dy++) for (var dx = -rr; dx <= rr; dx++) {
        var x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= NX || y >= NY) return false;
        if ((dx * dx + dy * dy) * g * g > (viaBlockR - w / 2) * (viaBlockR - w / 2)) continue;
        if (!free("F", y * NX + x, net) || !free("B", y * NX + x, net)) return false;
      }
      return true;
    }
    var DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    function astar(sa, sLayers, goalSet, net) {
      // node id = layer*N + cell
      var gScore = new Float32Array(2 * N).fill(Infinity), came = new Int32Array(2 * N).fill(-1), closed = new Uint8Array(2 * N);
      var heap = [], tx = goalSet.cx, ty = goalSet.cy;
      function h(i) { var x = i % NX, y = (i / NX) | 0; var dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); }
      function push(n, f) { heap.push([f, n]); var c = heap.length - 1; while (c > 0) { var p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; var t = heap[p]; heap[p] = heap[c]; heap[c] = t; c = p; } }
      function pop() { var top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; var c = 0; for (;;) { var l = 2 * c + 1, r = l + 1, m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; var t = heap[m]; heap[m] = heap[c]; heap[c] = t; c = m; } } return top; }
      sLayers.forEach(function (L) { var n = (L === "B" ? N : 0) + sa; gScore[n] = 0; push(n, h(sa)); });
      var budget = opt.maxNodes || 400000;
      while (heap.length && budget-- > 0) {
        var cur = pop()[1]; if (closed[cur]) continue; closed[cur] = 1;
        var L = cur >= N ? "B" : "F", cell = cur % N;
        if (goalSet.cells[cell] && goalSet.layers.indexOf(L) >= 0) { var path = []; for (var c = cur; c >= 0; c = came[c]) path.push(c); return path.reverse(); }
        var cx = cell % NX, cy = (cell / NX) | 0, base = L === "B" ? N : 0;
        for (var k = 0; k < 8; k++) {
          var nx = cx + DIRS[k][0], ny = cy + DIRS[k][1]; if (nx < 0 || ny < 0 || nx >= NX || ny >= NY) continue;
          var ni = ny * NX + nx; if (!free(L, ni, net)) continue;
          if (k >= 4 && (!free(L, cy * NX + nx, net) || !free(L, ny * NX + cx, net))) continue;
          var nn = base + ni, ng = gScore[cur] + DIRS[k][2];
          if (came[cur] >= 0) { var pc = came[cur] % N, px = pc % NX, py = (pc / NX) | 0; if (came[cur] >= N === (cur >= N) && (cx - px !== DIRS[k][0] || cy - py !== DIRS[k][1])) ng += 0.3; }
          if (ng < gScore[nn]) { gScore[nn] = ng; came[nn] = cur; push(nn, ng + h(ni)); }
        }
        var other = L === "B" ? cell : N + cell;
        if (!closed[other] && free(L === "B" ? "F" : "B", cell, net) && viaOk(cell, net)) {
          var vg = gScore[cur] + (opt.viaCost || 12);
          if (vg < gScore[other]) { gScore[other] = vg; came[other] = cur; push(other, vg + h(cell)); }
        }
      }
      return null;
    }
    var routed = 0, failed = [];
    var links = VS.ratsnest(proj, items).map(function (l) { l.len = Math.hypot(l.a[0] - l.b[0], l.a[1] - l.b[1]); return l; }).sort(function (a, b) { return a.len - b.len; });
    links.forEach(function (l) {
      // recompute: an earlier route may already have joined these islands
      var it = VS.copper(proj), uf = VS.connectivity(proj, it), A = it[l.ia], B = it[l.ib];
      if (!A || !B || A.src.t !== "pad" || B.src.t !== "pad") { failed.push(l); return; }
      if (uf.find(l.ia) === uf.find(l.ib)) return;
      var net = nid(l.net);
      var sc = Math.round(A.cy / g) * NX + Math.round(A.cx / g);
      var goal = { cells: {}, layers: B.layers, cx: Math.round(B.cx / g), cy: Math.round(B.cy / g) };
      goal.cells[Math.round(B.cy / g) * NX + Math.round(B.cx / g)] = 1;
      var path = astar(sc, A.layers, goal, net);
      if (!path) { failed.push(l); return; }
      // path -> segments
      var pts = path.map(function (n) { var L = n >= N ? "B" : "F", c = n % N; return { L: L, x: (c % NX) * g, y: ((c / NX) | 0) * g }; });
      pts[0].x = A.cx; pts[0].y = A.cy; pts[pts.length - 1].x = B.cx; pts[pts.length - 1].y = B.cy;
      var runStart = 0;
      function emit(i0, i1) {
        var simp = [pts[i0]];
        for (var i = i0 + 1; i < i1; i++) {
          var p = simp[simp.length - 1], q = pts[i], r = pts[i + 1];
          var d1x = Math.sign(+(q.x - p.x).toFixed(6)), d1y = Math.sign(+(q.y - p.y).toFixed(6)), d2x = Math.sign(+(r.x - q.x).toFixed(6)), d2y = Math.sign(+(r.y - q.y).toFixed(6));
          if (d1x !== d2x || d1y !== d2y) simp.push(q);
        }
        simp.push(pts[i1]);
        for (i = 1; i < simp.length; i++) if (simp[i].x !== simp[i - 1].x || simp[i].y !== simp[i - 1].y)
          pcb.traces.push({ a: [+simp[i - 1].x.toFixed(4), +simp[i - 1].y.toFixed(4)], b: [+simp[i].x.toFixed(4), +simp[i].y.toFixed(4)], w: w, layer: pts[i0].L, net: l.net });
      }
      for (var i = 1; i < pts.length; i++) {
        if (pts[i].L !== pts[i - 1].L) {
          emit(runStart, i - 1);
          pcb.vias.push({ x: +pts[i].x.toFixed(4), y: +pts[i].y.toFixed(4), d: viaD, drill: viaDr, net: l.net });
          runStart = i;
        }
      }
      emit(runStart, pts.length - 1);
      // block the new copper for later nets
      VS.copper({ sch: proj.sch, pcb: { traces: pcb.traces.slice(-200), vias: pcb.vias.slice(-50), comps: [] }, nets: {} }, []).forEach(function (s) { if (s.net === l.net) stamp(s, net); });
      routed++;
    });
    return { routed: routed, failed: failed };
  };
})();
