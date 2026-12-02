/* VIN PCB Studio — editor UI (schematic, PCB, board view, outputs). */
(function () {
  "use strict";
  var VS = window.VS, $ = function (s) { return document.querySelector(s); };
  var SAVE = "ll-pcbstudio:autosave";
  var svg = $("#cv"), stage = $("#stage"), left = $("#left"), right = $("#right"), hint = $("#hint");
  var P, undo = [], redo = [], tab = "sch", sel = null, tool = "select", placing = null, wire = null, route = null, layer = "F";
  var view = { sch: { s: 1.6, x: 80, y: 60 }, pcb: { s: 9, x: 40, y: 40 }, "3d": { s: 9, x: 40, y: 40 } };
  var mouse = { x: 0, y: 0, wx: 0, wy: 0 }, drag = null, results = null, side3d = "F", show3dParts = true, routeAlt = false, grid = 1.27 / 2;
  var COL = { F: "#d64545", B: "#3f7fe0", silk: "#efe9d6", board: "#0d3b22", edge: "#e9c46a", rat: "#f2f2f2", sel: "#ffd23f" };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var r3 = function (v) { return Math.round(v * 1000) / 1000; };

  /* ------------------------------------------------------------------ state */
  function snap() { undo.push(JSON.stringify(P)); if (undo.length > 80) undo.shift(); redo = []; }
  function save() { try { localStorage.setItem(SAVE, JSON.stringify(P)); } catch (e) { msg("Browser storage is full; use Save to keep a file."); } }
  var saveT; function changed() { clearTimeout(saveT); saveT = setTimeout(save, 300); results = null; render(); }
  function load(p) {
    P = p; P.sch.nc = P.sch.nc || []; P.pcb.pours = P.pcb.pours || []; P.pcb.texts = P.pcb.texts || []; P.nets = P.nets || {};
    P.pcb.rules = Object.assign({}, VS.RULES, P.pcb.rules || {});
    sel = null; wire = null; route = null; placing = null; results = null; $("#pname").value = P.name; fit(); buildPanels(); render(); save();
  }
  function msg(t) { $("#stMsg").textContent = t || ""; }
  function partById(id) { return P.sch.parts.filter(function (p) { return p.id === id; })[0]; }
  function partByRef(r) { return P.sch.parts.filter(function (p) { return p.ref === r; })[0]; }
  function compByRef(r) { return P.pcb.comps.filter(function (c) { return c.ref === r; })[0]; }

  /* ------------------------------------------------------------------ coordinates */
  function toWorld(ev) {
    var b = svg.getBoundingClientRect(), v = view[tab] || view.pcb, sx = ev.clientX - b.left, sy = ev.clientY - b.top;
    var x = (sx - v.x) / v.s, y = (sy - v.y) / v.s;
    if (tab === "3d" && side3d === "B") x = P.pcb.board.w - x;
    return [x, y, sx, sy];
  }
  var snapS = function (v) { return Math.round(v / 10) * 10; };
  var snapP = function (v) { return Math.round(v / grid) * grid; };
  function fit() {
    var b = svg.getBoundingClientRect(), W = b.width || 800, H = b.height || 600;
    var bw = P.pcb.board.w, bh = P.pcb.board.h, extra = 0;
    P.pcb.comps.forEach(function (c) { extra = Math.max(extra, c.x - bw + 8); });
    var s = Math.min((W - 60) / (bw + Math.max(extra, 0)), (H - 60) / bh); s = Math.max(2, Math.min(40, s));
    view.pcb = { s: s, x: 30, y: (H - bh * s) / 2 }; view["3d"] = { s: Math.min((W - 60) / bw, (H - 60) / bh), x: 0, y: 0 };
    view["3d"].x = (W - bw * view["3d"].s) / 2; view["3d"].y = (H - bh * view["3d"].s) / 2;
    if (P.sch.parts.length) {
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      P.sch.parts.forEach(function (p) { var b = symBox(p); x0 = Math.min(x0, b[0] - 90); y0 = Math.min(y0, b[1] - 30); x1 = Math.max(x1, b[2] + 90); y1 = Math.max(y1, b[3] + 30); });
      var ss = Math.max(0.4, Math.min(2.4, Math.min(W / (x1 - x0), H / (y1 - y0))));
      view.sch = { s: ss, x: -x0 * ss + (W - (x1 - x0) * ss) / 2, y: -y0 * ss + Math.max(10, (H - (y1 - y0) * ss) / 2) };
    }
  }

  /* ------------------------------------------------------------------ symbol drawing */
  function symSvg(p, opts) {
    var s = VS.SYM[p.type]; if (!s) return "";
    var r = p.rot || 0, o = [], col = opts && opts.ghost ? "#7a5c14" : "#8b1d1d", fill = s.kind === "power" ? "none" : "#fff8e6";
    var T = function (x, y) { var q = VS.rot(x, y, r); return [p.x + q[0], p.y + q[1]]; };
    s.draw.forEach(function (d) {
      if (d[0] === "l") { var a = T(d[1], d[2]), b = T(d[3], d[4]); o.push('<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '"/>'); }
      else if (d[0] === "r") { var c1 = T(d[1], d[2]), c2 = T(d[1] + d[3], d[2] + d[4]); o.push('<rect x="' + Math.min(c1[0], c2[0]) + '" y="' + Math.min(c1[1], c2[1]) + '" width="' + Math.abs(c2[0] - c1[0]) + '" height="' + Math.abs(c2[1] - c1[1]) + '" fill="' + fill + '"/>'); }
      else if (d[0] === "c") { var c = T(d[1], d[2]); o.push('<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + d[3] + '" fill="none"/>'); }
      else if (d[0] === "p") o.push('<path d="' + d[1] + '" transform="translate(' + p.x + " " + p.y + ") rotate(" + r + ')" fill="' + (/Z$/.test(d[1]) ? col : "none") + '"/>');
      else if (d[0] === "t") {
        var t = T(d[1], d[2]), anc = d[5] || "middle";
        if (r === 180) anc = anc === "start" ? "end" : anc === "end" ? "start" : anc;
        o.push('<text x="' + t[0] + '" y="' + t[1] + '" font-size="' + (d[4] || 9) + '" text-anchor="' + anc + '" stroke="none" fill="#333">' + esc(d[3]) + "</text>");
      }
    });
    function label(at, txt, size, color) {
      if (!at) return; var q = VS.rot(at[0], at[1], r), anc = "middle", y = p.y + q[1];
      if (r === 90 || r === 270) { anc = q[0] >= 0 ? "start" : "end"; y += 3; }
      o.push('<text x="' + (p.x + q[0]) + '" y="' + y + '" font-size="' + size + '" text-anchor="' + anc + '" stroke="none" fill="' + color + '" font-weight="600">' + esc(txt) + "</text>");
    }
    label(s.refAt, p.ref, 10, "#0b4f8a"); label(s.valAt, p.value, 9.5, "#444");
    var hit = "";
    if (!opts || !opts.ghost) {
      var bb = symBox(p); hit = '<rect class="hit" x="' + bb[0] + '" y="' + bb[1] + '" width="' + (bb[2] - bb[0]) + '" height="' + (bb[3] - bb[1]) + '" fill="transparent" stroke="' + (opts && opts.sel ? COL.sel : "none") + '" stroke-width="2" stroke-dasharray="4 3"/>';
    }
    return '<g data-part="' + esc(p.id) + '" stroke="' + col + '" stroke-width="1.6" fill="none" font-family="system-ui,sans-serif"' + (opts && opts.ghost ? ' opacity=".6"' : "") + ">" + hit + o.join("") + "</g>";
  }
  function symBox(p) {
    var s = VS.SYM[p.type], x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    function inc(x, y) { var q = VS.rot(x, y, p.rot || 0); x0 = Math.min(x0, p.x + q[0]); x1 = Math.max(x1, p.x + q[0]); y0 = Math.min(y0, p.y + q[1]); y1 = Math.max(y1, p.y + q[1]); }
    s.draw.forEach(function (d) { if (d[0] === "l") { inc(d[1], d[2]); inc(d[3], d[4]); } else if (d[0] === "r") { inc(d[1], d[2]); inc(d[1] + d[3], d[2] + d[4]); } else if (d[0] === "c") { inc(d[1] - d[3], d[2] - d[3]); inc(d[1] + d[3], d[2] + d[3]); } });
    s.pins.forEach(function (pin) { inc(pin.x, pin.y); });
    if (x0 > x1) { x0 = p.x - 10; x1 = p.x + 10; y0 = p.y - 10; y1 = p.y + 10; }
    return [x0 - 4, y0 - 4, x1 + 4, y1 + 4];
  }
  function miniIcon(type) {
    var s = VS.SYM[type], fake = { id: "", ref: "", value: "", type: type, x: 0, y: 0, rot: 0 }, bb = symBox(fake);
    var inner = symSvg(fake, { ghost: true }).replace(/<text[^>]*>[^<]*<\/text>/g, "");
    return '<svg viewBox="' + bb[0] + " " + bb[1] + " " + (bb[2] - bb[0]) + " " + (bb[3] - bb[1]) + '" aria-hidden="true">' + inner + "</svg>";
  }

  /* ------------------------------------------------------------------ render: schematic */
  function renderSch() {
    var v = view.sch, nl = VS.netlist(P.sch), o = [];
    o.push('<defs><pattern id="gp" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r=".9" fill="#c9c2b0"/></pattern></defs>');
    o.push('<g transform="translate(' + v.x + " " + v.y + ") scale(" + v.s + ')">');
    o.push('<rect x="-4000" y="-4000" width="8000" height="8000" fill="url(#gp)"/>');
    P.sch.wires.forEach(function (w) {
      var pts = w.pts.map(function (q) { return q.join(","); }).join(" "), on = sel && sel.kind === "wire" && sel.id === w.id;
      o.push('<g data-wire="' + w.id + '"><polyline points="' + pts + '" stroke="transparent" stroke-width="10" fill="none"/><polyline points="' + pts + '" stroke="' + (on ? "#e0a800" : "#1f7a3a") + '" stroke-width="' + (on ? 2.6 : 1.8) + '" fill="none" stroke-linejoin="round"/></g>');
    });
    nl.junctions.forEach(function (j) { o.push('<circle cx="' + j[0] + '" cy="' + j[1] + '" r="3.2" fill="#1f7a3a"/>'); });
    P.sch.nc.forEach(function (n) { var on = sel && sel.kind === "nc" && sel.id === n.id; o.push('<g data-nc="' + n.id + '" stroke="' + (on ? "#e0a800" : "#2346a0") + '" stroke-width="1.8"><rect x="' + (n.x - 6) + '" y="' + (n.y - 6) + '" width="12" height="12" fill="transparent" stroke="none"/><line x1="' + (n.x - 5) + '" y1="' + (n.y - 5) + '" x2="' + (n.x + 5) + '" y2="' + (n.y + 5) + '"/><line x1="' + (n.x + 5) + '" y1="' + (n.y - 5) + '" x2="' + (n.x - 5) + '" y2="' + (n.y + 5) + '"/></g>'); });
    P.sch.parts.forEach(function (p) { o.push(symSvg(p, { sel: sel && sel.kind === "part" && sel.id === p.id })); });
    var unc = {}; nl.unconnected.forEach(function (u) { unc[u.x + "," + u.y] = 1; });
    P.sch.parts.forEach(function (p) { var s = VS.SYM[p.type]; s.pins.forEach(function (pin) { var q = VS.pinPos(p, pin); if (unc[q[0] + "," + q[1]]) o.push('<rect x="' + (q[0] - 2.5) + '" y="' + (q[1] - 2.5) + '" width="5" height="5" fill="none" stroke="#c2410c" stroke-width="1"/>'); }); });
    P.sch.labels.forEach(function (l) {
      var on = sel && sel.kind === "label" && sel.id === l.id, w = l.name.length * 6.4 + 10, L = l.dir === "L" ? -1 : 1;
      o.push('<g data-label="' + l.id + '"><path d="M' + l.x + " " + l.y + " l" + 6 * L + " -7 h" + w * L + " v14 h" + (-w * L) + ' z" fill="' + (on ? "#fff1b8" : "#eef4ff") + '" stroke="' + (on ? "#e0a800" : "#2346a0") + '" stroke-width="1.2"/><text x="' + (l.x + 9 * L) + '" y="' + (l.y + 4) + '" text-anchor="' + (L < 0 ? "end" : "start") + '" font-size="10.5" font-family="system-ui,sans-serif" fill="#1d3a8a" font-weight="600">' + esc(l.name) + "</text></g>");
    });
    if (wire) {
      var pts = wire.pts.concat(elbow(wire.pts[wire.pts.length - 1], [snapS(mouse.wx), snapS(mouse.wy)]));
      o.push('<polyline points="' + pts.map(function (q) { return q.join(","); }).join(" ") + '" stroke="#1f7a3a" stroke-width="1.8" fill="none" stroke-dasharray="5 3"/>');
    }
    if (placing) o.push(symSvg({ id: "", type: placing.type, ref: VS.SYM[placing.type].prefix + "?", value: VS.SYM[placing.type].value, x: snapS(mouse.wx), y: snapS(mouse.wy), rot: placing.rot }, { ghost: true }));
    if (results && results.sch) results.list.forEach(function (r) { if (r.x || r.y) o.push('<circle cx="' + r.x + '" cy="' + r.y + '" r="8" fill="none" stroke="' + (r.type === "error" ? "#dc2626" : "#f59e0b") + '" stroke-width="2"/>'); });
    o.push("</g>");
    svg.innerHTML = o.join("");
  }
  function elbow(a, c) {
    if (a[0] === c[0] || a[1] === c[1]) return [c];
    return Math.abs(c[0] - a[0]) >= Math.abs(c[1] - a[1]) ? [[c[0], a[1]], c] : [[a[0], c[1]], c];
  }

  /* ------------------------------------------------------------------ render: PCB */
  function padSvg(p, color, extra) {
    var s = "";
    if (p.shape === "rect") s = '<rect x="' + r3(p.x - p.w / 2) + '" y="' + r3(p.y - p.h / 2) + '" width="' + p.w + '" height="' + p.h + '" fill="' + color + '"' + (extra || "") + "/>";
    else { var rr = Math.min(p.w, p.h) / 2; s = '<rect x="' + r3(p.x - p.w / 2) + '" y="' + r3(p.y - p.h / 2) + '" width="' + p.w + '" height="' + p.h + '" rx="' + rr + '" fill="' + color + '"' + (extra || "") + "/>"; }
    return s;
  }
  function renderPcb() {
    var v = view.pcb, pcb = P.pcb, R = pcb.rules, items = VS.copper(P), uf = VS.connectivity(P, items), rats = VS.ratsnest(P, items, uf), pads = items.filter(function (s) { return s.src.t === "pad"; });
    var padList = VS.pads(P), o = [], other = layer === "F" ? "B" : "F";
    o.push('<g transform="translate(' + v.x + " " + v.y + ") scale(" + v.s + ')">');
    // grid dots
    o.push('<defs><pattern id="pg" width="' + (grid * 4) + '" height="' + (grid * 4) + '" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="' + (0.6 / v.s) + '" fill="#3a4450"/></pattern></defs>');
    o.push('<rect x="-200" y="-200" width="' + (pcb.board.w + 600) + '" height="' + (pcb.board.h + 400) + '" fill="url(#pg)"/>');
    o.push('<rect x="0" y="0" width="' + pcb.board.w + '" height="' + pcb.board.h + '" fill="' + COL.board + '" stroke="' + COL.edge + '" stroke-width="' + (1.5 / v.s) + '"/>');
    // courtyards (hit areas)
    pcb.comps.forEach(function (c) {
      var b = VS.courtyard(P, c); if (!b) return; var on = sel && sel.kind === "comp" && sel.ref === c.ref;
      o.push('<rect data-ref="' + esc(c.ref) + '" x="' + r3(b[0]) + '" y="' + r3(b[1]) + '" width="' + r3(b[2] - b[0]) + '" height="' + r3(b[3] - b[1]) + '" fill="' + (on ? "rgba(255,210,63,.12)" : "rgba(255,255,255,.015)") + '" stroke="' + (on ? COL.sel : "rgba(255,255,255,.12)") + '" stroke-width="' + (1 / v.s) + '" stroke-dasharray="' + (3 / v.s) + '"/>');
    });
    function pourSvg(po) {
      var id = "pm" + po.layer + po.net.replace(/\W/g, "_"), m = ['<mask id="' + id + '"><rect x="' + R.edge + '" y="' + R.edge + '" width="' + (pcb.board.w - 2 * R.edge) + '" height="' + (pcb.board.h - 2 * R.edge) + '" fill="#fff"/>'];
      padList.forEach(function (p) { if (p.net !== po.net && p.layers.indexOf(po.layer) >= 0) m.push(padSvg({ x: p.x, y: p.y, w: p.w + 2 * R.clear, h: p.h + 2 * R.clear, shape: p.shape }, "#000")); });
      pcb.traces.forEach(function (t) { if (t.layer === po.layer && t.net !== po.net) m.push('<line x1="' + t.a[0] + '" y1="' + t.a[1] + '" x2="' + t.b[0] + '" y2="' + t.b[1] + '" stroke="#000" stroke-width="' + (t.w + 2 * R.clear) + '" stroke-linecap="round"/>'); });
      pcb.vias.forEach(function (vi) { if (vi.net !== po.net) m.push('<circle cx="' + vi.x + '" cy="' + vi.y + '" r="' + (vi.d / 2 + R.clear) + '" fill="#000"/>'); });
      VS.holes(P).forEach(function (h) { m.push('<circle cx="' + h.x + '" cy="' + h.y + '" r="' + (h.d / 2 + R.clear) + '" fill="#000"/>'); });
      m.push("</mask>");
      return m.join("") + '<rect x="0" y="0" width="' + pcb.board.w + '" height="' + pcb.board.h + '" fill="' + COL[po.layer] + '" opacity="' + (po.layer === layer ? 0.38 : 0.16) + '" mask="url(#' + id + ')"/>';
    }
    [other, layer].forEach(function (L) {
      var op = L === layer ? 1 : 0.45;
      pcb.pours.filter(function (po) { return po.layer === L; }).forEach(function (po) { o.push(pourSvg(po)); });
      o.push('<g opacity="' + op + '">');
      pcb.traces.forEach(function (t, i) {
        if (t.layer !== L) return; var on = sel && sel.kind === "trace" && sel.i === i;
        o.push('<line data-t="' + i + '" x1="' + t.a[0] + '" y1="' + t.a[1] + '" x2="' + t.b[0] + '" y2="' + t.b[1] + '" stroke="' + (on ? COL.sel : COL[L]) + '" stroke-width="' + t.w + '" stroke-linecap="round"/>');
      });
      padList.forEach(function (p) { if (!p.drill && p.layers[0] === L) o.push(padSvg(p, COL[L], ' data-ref="' + esc(p.ref) + '"')); });
      o.push("</g>");
    });
    padList.forEach(function (p) { if (p.drill) o.push(padSvg(p, "#c8a23a", ' data-ref="' + esc(p.ref) + '"') + '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + p.drill / 2 + '" fill="#101418" pointer-events="none"/>'); });
    pcb.vias.forEach(function (vi, i) { var on = sel && sel.kind === "via" && sel.i === i; o.push('<g data-v="' + i + '"><circle cx="' + vi.x + '" cy="' + vi.y + '" r="' + vi.d / 2 + '" fill="' + (on ? COL.sel : "#b8b8b8") + '"/><circle cx="' + vi.x + '" cy="' + vi.y + '" r="' + vi.drill / 2 + '" fill="#101418"/></g>'); });
    VS.holes(P).forEach(function (h) { o.push('<circle cx="' + h.x + '" cy="' + h.y + '" r="' + h.d / 2 + '" fill="#000" stroke="#777" stroke-width="' + 1 / v.s + '"/>'); });
    // silk
    ["B", "F"].forEach(function (L) { var segs = VS.silk(P, L); if (!segs.length) return; o.push('<path d="' + segs.map(function (s) { return "M" + r3(s[0]) + " " + r3(s[1]) + "L" + r3(s[2]) + " " + r3(s[3]); }).join("") + '" stroke="' + (L === "F" ? COL.silk : "#b9a7d9") + '" stroke-width="0.15" stroke-linecap="round" fill="none" opacity="' + (L === "F" ? 0.9 : 0.5) + '" pointer-events="none"/>'); });
    // pad numbers when zoomed in
    if (v.s > 12) padList.forEach(function (p) { o.push('<text x="' + p.x + '" y="' + (p.y + 0.25) + '" font-size="0.7" text-anchor="middle" fill="#fff" pointer-events="none" font-family="system-ui">' + esc(p.num) + "</text>"); });
    if (v.s > 18) padList.forEach(function (p) { if (p.net) o.push('<text x="' + p.x + '" y="' + (p.y + Math.min(p.h, 1.6) / 2 + 0.5) + '" font-size="0.42" text-anchor="middle" fill="#ffe08a" pointer-events="none" font-family="system-ui">' + esc(p.net) + "</text>"); });
    // ratsnest
    rats.forEach(function (l) { o.push('<line x1="' + l.a[0] + '" y1="' + l.a[1] + '" x2="' + l.b[0] + '" y2="' + l.b[1] + '" stroke="' + COL.rat + '" stroke-width="' + (1 / v.s) + '" opacity=".75" pointer-events="none"/>'); });
    // route preview
    if (route) {
      var seg = routeSegs(), w = P.pcb.rules.traceW;
      seg.forEach(function (sg) { o.push('<line x1="' + sg[0][0] + '" y1="' + sg[0][1] + '" x2="' + sg[1][0] + '" y2="' + sg[1][1] + '" stroke="' + COL[route.layer] + '" stroke-width="' + w + '" stroke-linecap="round" opacity=".7" pointer-events="none"/>'); });
      o.push('<circle cx="' + route.at[0] + '" cy="' + route.at[1] + '" r="' + (3 / v.s) + '" fill="#fff" pointer-events="none"/>');
      // highlight net
      pads.forEach(function (s) { if (s.net === route.net) o.push('<circle cx="' + s.cx + '" cy="' + s.cy + '" r="' + (5 / v.s) + '" fill="none" stroke="#fff" stroke-width="' + (1.2 / v.s) + '" pointer-events="none"/>'); });
    }
    if (results && !results.sch) results.list.forEach(function (r) { o.push('<circle cx="' + r.x + '" cy="' + r.y + '" r="' + (7 / v.s) + '" fill="none" stroke="' + (r.type === "error" ? "#ff3b3b" : "#f5b301") + '" stroke-width="' + (2 / v.s) + '" pointer-events="none"/>'); });
    o.push("</g>");
    svg.innerHTML = o.join("");
    var st = rats.length ? rats.length + " connection" + (rats.length > 1 ? "s" : "") + " left to route" : (pcb.comps.length ? "All connections routed" : "");
    $("#stTool").textContent = "Layer: " + (layer === "F" ? "Top" : "Bottom") + " · Grid " + grid + " mm · " + st;
    var ul = $("#ratsInfo"); if (ul) ul.innerHTML = rats.length ? '<span class="badmsg">' + rats.length + " unrouted</span>" : (pcb.comps.length ? '<span class="okmsg">All routed</span>' : "");
  }

  /* ------------------------------------------------------------------ render: board view */
  function render3d() {
    var v = view["3d"], pcb = P.pcb, padList = VS.pads(P), L = side3d, o = [], W = pcb.board.w;
    var mir = L === "B" ? ' transform="translate(' + W + ' 0) scale(-1 1)"' : "";
    o.push('<g transform="translate(' + v.x + " " + v.y + ") scale(" + v.s + ')"><g' + mir + ">");
    o.push('<rect x="-0.3" y="-0.3" width="' + (W + 0.6) + '" height="' + (pcb.board.h + 0.6) + '" rx="0.6" fill="#000" opacity=".35" transform="translate(.6 .8)"/>');
    o.push('<rect x="0" y="0" width="' + W + '" height="' + pcb.board.h + '" rx="0.5" fill="#14532d"/>');
    pcb.pours.filter(function (po) { return po.layer === L; }).forEach(function () { o.push('<rect x="' + pcb.rules.edge + '" y="' + pcb.rules.edge + '" width="' + (W - 2 * pcb.rules.edge) + '" height="' + (pcb.board.h - 2 * pcb.rules.edge) + '" fill="#1c6b3a"/>'); });
    pcb.traces.forEach(function (t) { if (t.layer === L) o.push('<line x1="' + t.a[0] + '" y1="' + t.a[1] + '" x2="' + t.b[0] + '" y2="' + t.b[1] + '" stroke="#23803f" stroke-width="' + t.w + '" stroke-linecap="round"/>'); });
    padList.forEach(function (p) { if (p.layers.indexOf(L) >= 0) o.push(padSvg(p, "#d9b44a")); if (p.drill) o.push('<circle cx="' + p.x + '" cy="' + p.y + '" r="' + p.drill / 2 + '" fill="#1d232b"/>'); });
    pcb.vias.forEach(function (vi) { o.push('<circle cx="' + vi.x + '" cy="' + vi.y + '" r="' + vi.d / 2 + '" fill="#2a8a47"/><circle cx="' + vi.x + '" cy="' + vi.y + '" r="' + vi.drill / 2 + '" fill="#1d232b"/>'); });
    VS.holes(P).forEach(function (h) { o.push('<circle cx="' + h.x + '" cy="' + h.y + '" r="' + h.d / 2 + '" fill="#1d232b"/>'); });
    var segs = VS.silk(P, L);
    o.push('<path d="' + segs.map(function (s) { return "M" + r3(s[0]) + " " + r3(s[1]) + "L" + r3(s[2]) + " " + r3(s[3]); }).join("") + '" stroke="#f4f4f0" stroke-width="0.15" stroke-linecap="round" fill="none"/>');
    if (show3dParts) pcb.comps.forEach(function (c) {
      if ((c.side || "F") !== L) return; var part = partByRef(c.ref); if (!part) return; var b = VS.courtyard(P, c); if (!b) return;
      var f = part.fp, x = b[0] + 0.3, y = b[1] + 0.3, w = b[2] - b[0] - 0.6, h = b[3] - b[1] - 0.6, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, body = "";
      if (/^(DIP|SOIC|SOT|TO-)/.test(f)) body = '<rect x="' + (x + (/DIP|SOIC/.test(f) ? (c.rot % 180 ? 0 : w * 0.18) : 0)) + '" y="' + (y + (/DIP|SOIC/.test(f) && c.rot % 180 ? h * 0.18 : 0)) + '" width="' + (/DIP|SOIC/.test(f) && !(c.rot % 180) ? w * 0.64 : w) + '" height="' + (/DIP|SOIC/.test(f) && c.rot % 180 ? h * 0.64 : h) + '" rx="0.3" fill="#202020" stroke="#444" stroke-width="0.1"/>';
      else if (/AXIAL|DO-41/.test(f)) body = '<rect x="' + (cx - (c.rot % 180 ? 1.2 : 3.1)) + '" y="' + (cy - (c.rot % 180 ? 3.1 : 1.2)) + '" width="' + (c.rot % 180 ? 2.4 : 6.2) + '" height="' + (c.rot % 180 ? 6.2 : 2.4) + '" rx="1" fill="' + (f === "DO-41" ? "#1b1b1b" : "#d7c08e") + '"/>';
      else if (/CP_RADIAL/.test(f)) body = '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.min(w, h) / 2 + '" fill="#26418f" stroke="#6b84c7" stroke-width="0.2"/>';
      else if (/LED/.test(f)) body = '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.min(w, h) / 2.2 + '" fill="' + (/green/i.test(part.value) ? "#3ddc84" : /blue/i.test(part.value) ? "#4ea3ff" : "#ff4b4b") + '" opacity=".85"/>';
      else if (/PinHeader/.test(f)) body = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#111"/>';
      else if (/C_DISC/.test(f)) body = '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + w / 2 + '" ry="' + h / 2 + '" fill="#d48b2c"/>';
      else if (/HC49/.test(f)) body = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + Math.min(w, h) / 2 + '" fill="#c0c4c8"/>';
      else if (/SW_TACT/.test(f)) body = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#2b2b2b"/><circle cx="' + cx + '" cy="' + cy + '" r="1.7" fill="#555"/>';
      else if (/^(R_|C_|L_|LED_0|FUSE|SOD)/.test(f)) body = '<rect x="' + (cx - w / 4) + '" y="' + (cy - h / 3) + '" width="' + w / 2 + '" height="' + h / 1.5 + '" fill="' + (/^C_/.test(f) ? "#a07a4a" : "#222") + '"/>';
      else if (/BARREL/.test(f)) body = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#1a1a1a"/>';
      else if (/TRIMPOT/.test(f)) body = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#2f5fb3"/>';
      else if (/BUZZER|L_RADIAL/.test(f)) body = '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.min(w, h) / 2 + '" fill="#1a1a1a"/>';
      o.push('<g opacity=".93">' + body + "</g>");
    });
    o.push("</g></g>");
    svg.innerHTML = o.join("");
    $("#stTool").textContent = "Board view · " + (L === "F" ? "Top side" : "Bottom side (seen from below)") + " · " + pcb.board.w + " × " + pcb.board.h + " mm";
  }

  /* ------------------------------------------------------------------ outputs */
  function renderOut() {
    var drc = VS.drc(P), errs = drc.filter(function (d) { return d.type === "error"; }), files = VS.fabFiles(P), pcb = P.pcb, R = pcb.rules;
    var minW = pcb.traces.reduce(function (m, t) { return Math.min(m, t.w); }, Infinity), drills = VS.pads(P).filter(function (p) { return p.drill; }).map(function (p) { return p.drill; }).concat(pcb.vias.map(function (v) { return v.drill; }));
    var o = ['<div class="card"><h2 style="margin:0 0 6px">Manufacturing outputs</h2><p class="small">Gerber RS-274X (X2), Excellon drill, bill of materials and pick-and-place files, ready to upload to a PCB fabrication service.</p>',
      errs.length ? '<p class="badmsg">DRC shows ' + errs.length + " error(s). Fix them on the PCB tab before you order, or the board may not work.</p>" : '<p class="okmsg">DRC passed: no errors.</p>',
      '<div class="btns"><button class="pri" id="dlZip">Download Gerber + drill ZIP</button><button id="dlBom">BOM (CSV)</button><button id="dlCpl">Pick-and-place (CSV)</button><button id="dlSch">Schematic (SVG)</button><button id="dlNet">Netlist (TXT)</button></div></div>',
      '<div class="card"><h3 style="margin-top:0">Board summary</h3><table><tr><th>Size</th><td>' + pcb.board.w + " × " + pcb.board.h + " mm</td></tr><tr><th>Copper layers</th><td>2 (top, bottom)</td></tr>",
      "<tr><th>Parts</th><td>" + pcb.comps.length + "</td></tr><tr><th>Tracks / vias</th><td>" + pcb.traces.length + " / " + pcb.vias.length + "</td></tr>",
      "<tr><th>Narrowest track</th><td>" + (isFinite(minW) ? minW + " mm" : "-") + "</td></tr><tr><th>Smallest hole</th><td>" + (drills.length ? Math.min.apply(null, drills) + " mm" : "-") + "</td></tr>",
      "<tr><th>Rules used</th><td>clearance " + R.clear + " mm, min track " + R.minW + " mm, min drill " + R.minDrill + " mm, edge " + R.edge + " mm</td></tr></table>",
      '<p class="small">Typical order settings for a first board: FR-4, 1.6 mm thick, 1 oz (35 µm) copper, HASL finish, green solder mask, white silkscreen.</p></div>',
      '<div class="card"><h3 style="margin-top:0">Files in the ZIP</h3><table><tr><th>File</th><th>What it is</th><th>Size</th></tr>'];
    var what = { gtl: "Top copper", gbl: "Bottom copper", gts: "Top solder mask", gbs: "Bottom solder mask", gtp: "Top paste (SMD stencil)", gto: "Top silkscreen", gbo: "Bottom silkscreen", gm1: "Board outline", drl: "Drill holes", csv: "Assembly data", txt: "Notes" };
    Object.keys(files).forEach(function (f) { var ext = f.split(".").pop(); o.push("<tr><td><a href='#' data-pv=\"" + esc(f) + '">' + esc(f) + "</a></td><td>" + (f.indexOf("NPTH") >= 0 ? "Non-plated holes" : f.indexOf("BOM") >= 0 ? "Bill of materials" : f.indexOf("CPL") >= 0 ? "Pick-and-place" : what[ext] || "") + "</td><td>" + (files[f].length / 1024).toFixed(1) + " kB</td></tr>"); });
    o.push('</table><pre id="pv">Click a file name to preview it.</pre></div>');
    var bom = VS.bom(P);
    o.push('<div class="card"><h3 style="margin-top:0">Bill of materials</h3><table>' + bom.map(function (r, i) { return "<tr>" + r.map(function (c) { return (i ? "<td>" : "<th>") + esc(c) + (i ? "</td>" : "</th>"); }).join("") + "</tr>"; }).join("") + "</table></div>");
    var ov = $("#outView"); ov.innerHTML = o.join("");
    var name = (P.name || "board").replace(/[^\w-]+/g, "_");
    $("#dlZip").onclick = function () { download(name + "-gerbers.zip", VS.zip(VS.fabFiles(P)), "application/zip"); };
    $("#dlBom").onclick = function () { download(name + "-BOM.csv", VS.csv(VS.bom(P)), "text/csv"); };
    $("#dlCpl").onclick = function () { download(name + "-CPL.csv", VS.csv(VS.cpl(P)), "text/csv"); };
    $("#dlNet").onclick = function () { var nl = VS.netlist(P.sch), t = Object.keys(nl.nets).sort().map(function (n) { return n + ": " + nl.nets[n].map(function (m) { return m.ref + "." + m.pin; }).join(" "); }).join("\r\n"); download(name + "-netlist.txt", t + "\r\n", "text/plain"); };
    $("#dlSch").onclick = function () { var keep = tab; tab = "sch"; renderSch(); var s = svg.outerHTML.replace("<svg ", '<svg width="1600" height="1100" style="background:#fff" '); tab = keep; download(name + "-schematic.svg", s, "image/svg+xml"); render(); };
    ov.querySelectorAll("[data-pv]").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); $("#pv").textContent = files[a.getAttribute("data-pv")].slice(0, 6000); }; });
  }
  function download(name, data, type) {
    var b = new Blob([data], { type: type }), a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  function render() {
    stage.className = "stage " + (tab === "pcb" ? "pcb" : tab === "3d" ? "b3d" : "");
    $("#outView").hidden = tab !== "out"; svg.style.display = tab === "out" ? "none" : "block";
    if (tab === "sch") { renderSch(); $("#stTool").textContent = "Tool: " + (placing ? "place " + VS.SYM[placing.type].title : tool) + " · " + P.sch.parts.filter(function (p) { return VS.SYM[p.type].kind !== "power"; }).length + " parts"; }
    else if (tab === "pcb") renderPcb(); else if (tab === "3d") render3d(); else renderOut();
    renderProps();
    hint.textContent = hintText();
  }
  function hintText() {
    if (tab === "sch") {
      if (placing) return "Click to place " + VS.SYM[placing.type].title + ". R rotates. Esc stops.";
      if (tool === "wire") return wire ? "Click to add a corner. Click a pin or wire to finish. Esc stops." : "Wire tool: click a pin to start a wire.";
      if (tool === "label") return "Label tool: click the end of a wire or a pin to name that net.";
      if (tool === "nc") return "No-connect: click an unused pin to mark it as intentionally open.";
      if (!P.sch.parts.length) return "Start by picking a part from the library on the left, or open a starter project.";
      return "";
    }
    if (tab === "pcb") {
      if (route) return "Routing net " + route.net + " on " + (route.layer === "F" ? "top" : "bottom") + ". Click to add corners · V via · / corner style · Esc to stop.";
      if (tool === "route") return "Route tool: click a pad to start a track. Thin white lines show what still needs connecting.";
      if (!P.pcb.comps.length) return "No parts on the PCB yet. Place parts in the schematic and give them footprints.";
      return "Drag parts onto the board. R rotate · F flip · X route tool.";
    }
    return "";
  }

  /* ------------------------------------------------------------------ panels */
  function buildPanels() {
    if (tab === "sch") {
      var h = ['<h3 class="sec">Tools</h3><div class="tools">',
        tb("select", "Select (S)"), tb("wire", "Wire (W)"), tb("label", "Net label (L)"), tb("nc", "No-connect (Q)"),
        '</div><div class="btns"><button id="bAnn">Annotate</button><button id="bErc">Check (ERC)</button></div>',
        '<h3 class="sec">Library</h3><div class="lib"><input id="libq" placeholder="Search parts…" aria-label="Search parts"></div><div id="libl"></div>'];
      left.innerHTML = h.join("");
      $("#libq").oninput = fillLib; fillLib();
      $("#bAnn").onclick = function () { snap(); VS.annotate(P.sch); changed(); msg("Designators numbered."); };
      $("#bErc").onclick = runErc;
    } else if (tab === "pcb") {
      var R = P.pcb.rules;
      left.innerHTML = ['<h3 class="sec">Tools</h3><div class="tools">', tb("select", "Select (S)"), tb("route", "Route (X)"), "</div>",
        '<h3 class="sec">Active layer</h3>', '<div class="layer" data-l="F"><span class="sw" style="background:' + COL.F + '"></span>Top copper (1)</div>', '<div class="layer" data-l="B"><span class="sw" style="background:' + COL.B + '"></span>Bottom copper (2)</div>',
        '<h3 class="sec">Board</h3><div class="row"><label>Width mm</label><input id="bw" type="number" min="5" max="300" step="0.5" value="' + P.pcb.board.w + '"></div><div class="row"><label>Height mm</label><input id="bh" type="number" min="5" max="300" step="0.5" value="' + P.pcb.board.h + '"></div>',
        '<div class="row"><label>Grid mm</label><select id="grid">' + [0.1, 0.25, 0.5, 0.635, 1, 1.27, 2.54].map(function (g) { return "<option" + (g === grid ? " selected" : "") + ">" + g + "</option>"; }).join("") + "</select></div>",
        '<h3 class="sec">Design rules (mm)</h3>', rule("traceW", "Track width"), rule("clear", "Clearance"), rule("minW", "Min track"), rule("minDrill", "Min drill"), rule("viaD", "Via size"), rule("viaDrill", "Via drill"), rule("edge", "Edge gap"),
        '<h3 class="sec">Copper pour</h3><div class="row"><select id="pNet">' + netOptions("GND") + '</select><select id="pLay"><option value="B">Bottom</option><option value="F">Top</option></select></div><div class="btns"><button id="bPour">Add pour</button></div><div id="pours"></div>',
        '<h3 class="sec">Actions</h3><div class="btns"><button id="bPack">Pack parts on board</button><button id="bAuto">Autoroute</button><button id="bClr">Remove all tracks</button><button id="bDrc" class="pri">Run DRC</button></div><div id="ratsInfo" class="small"></div>'].join("");
      left.querySelectorAll(".layer").forEach(function (d) { d.onclick = function () { setLayer(d.getAttribute("data-l")); }; });
      setLayer(layer, true);
      $("#bw").onchange = function () { snap(); P.pcb.board.w = Math.max(5, +this.value || 50); changed(); };
      $("#bh").onchange = function () { snap(); P.pcb.board.h = Math.max(5, +this.value || 40); changed(); };
      $("#grid").onchange = function () { grid = +this.value; render(); };
      left.querySelectorAll("[data-rule]").forEach(function (inp) { inp.onchange = function () { snap(); P.pcb.rules[inp.getAttribute("data-rule")] = Math.max(0.05, +inp.value || R[inp.getAttribute("data-rule")]); changed(); }; });
      $("#bPour").onclick = function () { var net = $("#pNet").value, L = $("#pLay").value; if (!net) return; if (P.pcb.pours.some(function (p) { return p.layer === L && p.net === net; })) return msg("That pour already exists."); snap(); P.pcb.pours = P.pcb.pours.filter(function (p) { return p.layer !== L; }); P.pcb.pours.push({ layer: L, net: net }); changed(); fillPours(); };
      fillPours();
      $("#bPack").onclick = pack;
      $("#bAuto").onclick = function () { snap(); msg("Routing…"); setTimeout(function () { var t0 = performance.now(), r = VS.autoroute(P); changed(); msg("Autorouter: " + r.routed + " connection(s) routed, " + r.failed.length + " failed (" + Math.round(performance.now() - t0) + " ms)." + (r.failed.length ? " Move parts apart or route the rest by hand." : "")); }, 20); };
      $("#bClr").onclick = function () { if (!P.pcb.traces.length && !P.pcb.vias.length) return; if (!confirm("Remove every track and via?")) return; snap(); P.pcb.traces = []; P.pcb.vias = []; changed(); };
      $("#bDrc").onclick = runDrc;
    } else if (tab === "3d") {
      left.innerHTML = '<h3 class="sec">View</h3><div class="btns"><button id="v3F">Top side</button><button id="v3B">Bottom side</button></div><label class="row"><input type="checkbox" id="v3p"' + (show3dParts ? " checked" : "") + '> Show parts</label><p class="small">This is a picture of how the finished board should look: green solder mask, gold pads (HASL/ENIG), white silkscreen. Parts are drawn as simple shapes.</p>';
      $("#v3F").onclick = function () { side3d = "F"; render(); }; $("#v3B").onclick = function () { side3d = "B"; render(); };
      $("#v3p").onchange = function () { show3dParts = this.checked; render(); };
    } else {
      left.innerHTML = '<h3 class="sec">Ordering checklist</h3><ol class="small" style="padding-left:18px"><li>DRC shows no errors.</li><li>Every part has the footprint you will actually buy.</li><li>Board size and holes match the enclosure.</li><li>Open the ZIP in a Gerber viewer and check each layer.</li><li>Upload the ZIP to your PCB maker; choose 2 layers, 1.6 mm, 1 oz.</li></ol>';
    }
  }
  function tb(t, label) { return '<button data-tool="' + t + '" class="' + (tool === t ? "on" : "") + '">' + label + "</button>"; }
  function rule(k, label) { return '<div class="row"><label>' + label + '</label><input type="number" step="0.01" min="0.05" data-rule="' + k + '" value="' + P.pcb.rules[k] + '"></div>'; }
  function netOptions(def) { var n = Object.keys(VS.netlist(P.sch).nets).sort(); return n.map(function (x) { return "<option" + (x === def ? " selected" : "") + ">" + esc(x) + "</option>"; }).join(""); }
  function fillPours() {
    var d = $("#pours"); if (!d) return;
    d.innerHTML = P.pcb.pours.map(function (p, i) { return '<div class="row small">' + esc(p.net) + " on " + (p.layer === "F" ? "top" : "bottom") + ' <button data-rp="' + i + '">Remove</button></div>'; }).join("");
    d.querySelectorAll("[data-rp]").forEach(function (b) { b.onclick = function () { snap(); P.pcb.pours.splice(+b.getAttribute("data-rp"), 1); changed(); fillPours(); }; });
  }
  function setLayer(L, quiet) {
    layer = L; left.querySelectorAll(".layer").forEach(function (d) { d.classList.toggle("on", d.getAttribute("data-l") === L); });
    if (route && !quiet) { route.layer = L; }
    if (!quiet) render();
  }
  function fillLib() {
    var q = ($("#libq").value || "").toLowerCase(), h = [];
    VS.CATS.forEach(function (cat) {
      var ks = Object.keys(VS.SYM).filter(function (k) { var s = VS.SYM[k]; return s.cat === cat && (!q || (s.title + " " + k + " " + s.value).toLowerCase().indexOf(q) >= 0); });
      if (!ks.length) return; h.push('<div class="cat">' + cat + "</div>");
      ks.forEach(function (k) { h.push('<button class="part' + (placing && placing.type === k ? " on" : "") + '" data-sym="' + esc(k) + '" title="' + esc(VS.SYM[k].title) + '">' + miniIcon(k) + "<span>" + esc(VS.SYM[k].title) + "</span></button>"); });
    });
    $("#libl").innerHTML = h.join("");
    $("#libl").querySelectorAll("[data-sym]").forEach(function (b) { b.onclick = function () { placing = { type: b.getAttribute("data-sym"), rot: 0 }; tool = "select"; wire = null; fillLib(); render(); svg.focus(); }; });
  }
  left.addEventListener("click", function (e) { var b = e.target.closest("[data-tool]"); if (!b) return; setTool(b.getAttribute("data-tool")); });
  function setTool(t) {
    tool = t; placing = null; wire = null; route = null;
    left.querySelectorAll("[data-tool]").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-tool") === t); });
    if (tab === "sch" && $("#libl")) fillLib();
    render();
  }

  function renderProps() {
    var h = [];
    if (tab === "sch" && sel && sel.kind === "part") {
      var p = partById(sel.id); if (!p) { sel = null; return renderProps(); }
      var s = VS.SYM[p.type];
      h.push('<h3 class="sec">' + esc(s.title) + "</h3>");
      if (s.kind !== "power") h.push('<div class="row"><label>Designator</label><input id="pRef" value="' + esc(p.ref) + '"></div>');
      h.push('<div class="row"><label>' + (s.kind === "power" ? "Net name" : "Value") + '</label><input id="pVal" value="' + esc(p.value) + '"></div>');
      if (s.fps.length) h.push('<div class="row"><label>Footprint</label><select id="pFp">' + VS.fpOptions(s).map(function (o) { return "<option" + (o.fp === p.fp ? " selected" : "") + ">" + esc(o.fp) + "</option>"; }).join("") + "</select></div><p class='small'>" + esc((VS.FP[p.fp] || {}).desc || "") + "</p>");
      h.push('<div class="btns"><button id="pRot">Rotate (R)</button><button id="pDel">Delete</button></div>');
      if (s.pins.length) {
        var nl = VS.netlist(P.sch);
        h.push('<h3 class="sec">Pins</h3><table class="small">' + s.pins.map(function (pin) { return "<tr><td>" + esc(pin.num) + "</td><td>" + esc(pin.name) + "</td><td>" + esc(nl.pinNet[p.ref + "." + pin.num] || "—") + "</td></tr>"; }).join("") + "</table>");
      }
    } else if (tab === "sch" && sel && sel.kind === "label") {
      var l = P.sch.labels.filter(function (x) { return x.id === sel.id; })[0];
      if (l) h.push('<h3 class="sec">Net label</h3><div class="row"><label>Net name</label><input id="lName" value="' + esc(l.name) + '"></div><div class="btns"><button id="pDel">Delete</button></div><p class="small">Every pin or wire touching a label with the same name is on the same net, even without a drawn wire.</p>');
    } else if (tab === "sch" && sel && (sel.kind === "wire" || sel.kind === "nc")) {
      h.push('<h3 class="sec">' + (sel.kind === "wire" ? "Wire" : "No-connect flag") + '</h3><div class="btns"><button id="pDel">Delete</button></div>');
    } else if (tab === "pcb" && sel && sel.kind === "comp") {
      var c = compByRef(sel.ref), pp = partByRef(sel.ref);
      if (c && pp) h.push('<h3 class="sec">' + esc(c.ref) + " · " + esc(pp.value) + '</h3><p class="small">' + esc(pp.fp) + '</p><div class="row"><label>X mm</label><input id="cX" type="number" step="0.1" value="' + r3(c.x) + '"></div><div class="row"><label>Y mm</label><input id="cY" type="number" step="0.1" value="' + r3(c.y) + '"></div>' +
        '<div class="row"><label>Rotation</label><select id="cR">' + [0, 90, 180, 270].map(function (a) { return "<option" + (a === (c.rot || 0) ? " selected" : "") + ">" + a + "</option>"; }).join("") + '</select></div><div class="row"><label>Side</label><select id="cS"><option value="F"' + (c.side !== "B" ? " selected" : "") + '>Top</option><option value="B"' + (c.side === "B" ? " selected" : "") + ">Bottom</option></select></div>");
    } else if (tab === "pcb" && sel && sel.kind === "trace") {
      var t = P.pcb.traces[sel.i];
      if (t) h.push('<h3 class="sec">Track</h3><p class="small">Net <b>' + esc(t.net || "none") + "</b> · length " + r3(Math.hypot(t.a[0] - t.b[0], t.a[1] - t.b[1])) + ' mm</p><div class="row"><label>Width mm</label><input id="tW" type="number" step="0.05" min="0.1" value="' + t.w + '"></div><div class="row"><label>Layer</label><select id="tL"><option value="F"' + (t.layer === "F" ? " selected" : "") + '>Top</option><option value="B"' + (t.layer === "B" ? " selected" : "") + '>Bottom</option></select></div><div class="btns"><button id="tNet">Widen whole net</button><button id="pDel">Delete (Del)</button></div>');
    } else if (tab === "pcb" && sel && sel.kind === "via") {
      var vi = P.pcb.vias[sel.i];
      if (vi) h.push('<h3 class="sec">Via</h3><p class="small">Net <b>' + esc(vi.net || "none") + '</b></p><div class="row"><label>Size mm</label><input id="vD" type="number" step="0.05" value="' + vi.d + '"></div><div class="row"><label>Drill mm</label><input id="vH" type="number" step="0.05" value="' + vi.drill + '"></div><div class="btns"><button id="pDel">Delete (Del)</button></div>');
    }
    if (!h.length) h.push(tab === "sch" ? '<h3 class="sec">Properties</h3><p class="small">Select a part, wire or label to edit it.</p>' : tab === "pcb" ? '<h3 class="sec">Properties</h3><p class="small">Select a part, track or via.</p>' : "");
    if (results && ((results.sch && tab === "sch") || (!results.sch && tab === "pcb"))) {
      var errs = results.list.filter(function (r) { return r.type === "error"; }).length;
      h.push('<h3 class="sec">' + (results.sch ? "Schematic check" : "Design rule check") + "</h3>" + (results.list.length ? '<p class="' + (errs ? "badmsg" : "small") + '">' + errs + " error(s), " + (results.list.length - errs) + " warning(s)</p>" : '<p class="okmsg">No problems found.</p>'));
      h.push('<ul class="res">' + results.list.slice(0, 200).map(function (r, i) { return '<li class="' + r.type + '" data-ri="' + i + '">' + esc(r.msg) + "</li>"; }).join("") + "</ul>");
    }
    right.innerHTML = h.join("");
    bindProps();
  }
  function bindProps() {
    var on = function (id, ev, fn) { var e = document.getElementById(id); if (e) e[ev] = fn; };
    on("pRef", "onchange", function () { var p = partById(sel.id), v = this.value.trim().toUpperCase(); if (!v) return; if (partByRef(v) && partByRef(v) !== p) return msg(v + " is already used."); snap(); var c = compByRef(p.ref); if (c) c.ref = v; p.ref = v; P.nets = VS.netlist(P.sch).pinNet; changed(); });
    on("pVal", "onchange", function () { snap(); partById(sel.id).value = this.value.trim(); changed(); });
    on("pFp", "onchange", function () { snap(); partById(sel.id).fp = this.value; changed(); });
    on("pRot", "onclick", rotateSel);
    on("pDel", "onclick", deleteSel);
    on("lName", "onchange", function () { var v = this.value.trim(); if (!v) return; snap(); P.sch.labels.filter(function (x) { return x.id === sel.id; })[0].name = v; changed(); });
    on("cX", "onchange", function () { snap(); compByRef(sel.ref).x = +this.value; changed(); });
    on("cY", "onchange", function () { snap(); compByRef(sel.ref).y = +this.value; changed(); });
    on("cR", "onchange", function () { snap(); compByRef(sel.ref).rot = +this.value; changed(); });
    on("cS", "onchange", function () { snap(); compByRef(sel.ref).side = this.value; changed(); });
    on("tW", "onchange", function () { snap(); P.pcb.traces[sel.i].w = Math.max(0.05, +this.value); changed(); });
    on("tL", "onchange", function () { snap(); P.pcb.traces[sel.i].layer = this.value; changed(); });
    on("tNet", "onclick", function () { var t = P.pcb.traces[sel.i], w = t.w; snap(); P.pcb.traces.forEach(function (x) { if (x.net === t.net) x.w = w; }); changed(); msg("All tracks of " + t.net + " set to " + w + " mm."); });
    on("vD", "onchange", function () { snap(); P.pcb.vias[sel.i].d = +this.value; changed(); });
    on("vH", "onchange", function () { snap(); P.pcb.vias[sel.i].drill = +this.value; changed(); });
    right.querySelectorAll("[data-ri]").forEach(function (li) { li.onclick = function () { var r = results.list[+li.getAttribute("data-ri")]; centerOn(r.x, r.y); }; });
  }
  function centerOn(x, y) { var v = view[tab], b = svg.getBoundingClientRect(); if (!v) return; if (tab === "pcb") v.s = Math.max(v.s, 14); v.x = b.width / 2 - x * v.s; v.y = b.height / 2 - y * v.s; render(); }
  function runErc() { results = { sch: true, list: VS.erc(P.sch) }; render(); msg(results.list.length ? results.list.length + " item(s) to review." : "Schematic check passed."); }
  function runDrc() { results = { sch: false, list: VS.drc(P) }; render(); var e = results.list.filter(function (r) { return r.type === "error"; }).length; msg(e ? "DRC: " + e + " error(s)." : "DRC passed: no errors."); }

  /* ------------------------------------------------------------------ schematic -> PCB */
  function syncPcb() {
    var nl = VS.netlist(P.sch); P.nets = nl.pinNet;
    var want = P.sch.parts.filter(function (p) { var s = VS.SYM[p.type]; return s.kind !== "power" && p.fp && VS.FP[p.fp]; });
    var refs = {}; want.forEach(function (p) { refs[p.ref] = 1; });
    var before = P.pcb.comps.length;
    P.pcb.comps = P.pcb.comps.filter(function (c) { return refs[c.ref]; });
    var removed = before - P.pcb.comps.length, added = 0, y = 4;
    P.pcb.comps.forEach(function (c) { if (c.x > P.pcb.board.w) y = Math.max(y, c.y + 8); });
    want.forEach(function (p) {
      if (compByRef(p.ref)) return;
      var f = VS.FP[p.fp], hgt = f.court[3] - f.court[1], wid = f.court[2] - f.court[0];
      P.pcb.comps.push({ ref: p.ref, x: r3(snapP(P.pcb.board.w + 6 + wid / 2)), y: r3(snapP(y + hgt / 2)), rot: 0, side: "F" }); y += hgt + 2; added++;
    });
    // tracks keep their net names; flag any whose net vanished
    if (added || removed) msg((added ? added + " part(s) added beside the board" : "") + (added && removed ? ", " : "") + (removed ? removed + " removed" : "") + ".");
  }
  function pack() {
    snap();
    var comps = P.pcb.comps.slice().sort(function (a, b) { var A = VS.courtyard(P, a), B = VS.courtyard(P, b); return (B[3] - B[1]) - (A[3] - A[1]); });
    var x = 2, y = 2, rowH = 0, W = P.pcb.board.w, fails = 0;
    comps.forEach(function (c) {
      var b = VS.courtyard(P, c), w = b[2] - b[0], h = b[3] - b[1];
      if (x + w > W - 1) { x = 2; y += rowH + 1.5; rowH = 0; }
      c.x = r3(snapP(x + (c.x - b[0]))); c.y = r3(snapP(y + (c.y - b[1]))); x += w + 1.5; rowH = Math.max(rowH, h);
      if (y + h > P.pcb.board.h - 1) fails++;
    });
    changed(); msg(fails ? "Some parts did not fit; make the board bigger." : "Parts packed. Now arrange them so connected parts sit close together.");
  }

  /* ------------------------------------------------------------------ editing helpers */
  function rotateSel() {
    if (placing) { placing.rot = (placing.rot + 90) % 360; return render(); }
    if (!sel) return;
    if (tab === "sch" && sel.kind === "part") { snap(); var p = partById(sel.id); p.rot = ((p.rot || 0) + 90) % 360; changed(); }
    else if (tab === "pcb" && sel.kind === "comp") { snap(); var c = compByRef(sel.ref); c.rot = ((c.rot || 0) + 90) % 360; changed(); }
  }
  function deleteSel() {
    if (!sel) return; snap();
    if (sel.kind === "part") { var p = partById(sel.id); P.sch.parts = P.sch.parts.filter(function (x) { return x.id !== sel.id; }); if (p) P.pcb.comps = P.pcb.comps.filter(function (c) { return c.ref !== p.ref; }); }
    else if (sel.kind === "wire") P.sch.wires = P.sch.wires.filter(function (x) { return x.id !== sel.id; });
    else if (sel.kind === "label") P.sch.labels = P.sch.labels.filter(function (x) { return x.id !== sel.id; });
    else if (sel.kind === "nc") P.sch.nc = P.sch.nc.filter(function (x) { return x.id !== sel.id; });
    else if (sel.kind === "trace") P.pcb.traces.splice(sel.i, 1);
    else if (sel.kind === "via") P.pcb.vias.splice(sel.i, 1);
    else if (sel.kind === "comp") { undo.pop(); return msg("Delete parts in the schematic; the PCB follows it."); }
    sel = null; changed();
  }
  function nextRef(prefix) { var n = 1; while (partByRef(prefix + n)) n++; return prefix + n; }
  function pinsAt(x, y) { var out = []; P.sch.parts.forEach(function (p) { VS.SYM[p.type].pins.forEach(function (pin) { var q = VS.pinPos(p, pin); if (q[0] === x && q[1] === y) out.push({ p: p, pin: pin }); }); }); return out; }
  function wireHit(x, y) { return P.sch.wires.some(function (w) { for (var i = 1; i < w.pts.length; i++) if (VS.onSeg([x, y], w.pts[i - 1], w.pts[i])) return true; return false; }); }

  // PCB copper under a point (same net preferred)
  function copperAt(x, y, wantNet, onlyLayer) {
    var pads = VS.pads(P), best = null;
    pads.forEach(function (p) { if (Math.abs(x - p.x) <= p.w / 2 && Math.abs(y - p.y) <= p.h / 2 && (!onlyLayer || p.layers.indexOf(onlyLayer) >= 0)) if (!best || (wantNet && p.net === wantNet)) best = { t: "pad", x: p.x, y: p.y, net: p.net, layers: p.layers }; });
    if (best) return best;
    P.pcb.vias.forEach(function (v) { if (Math.hypot(x - v.x, y - v.y) <= v.d / 2) best = { t: "via", x: v.x, y: v.y, net: v.net, layers: ["F", "B"] }; });
    if (best) return best;
    P.pcb.traces.forEach(function (t) {
      if (onlyLayer && t.layer !== onlyLayer) return;
      if (VS.d2pt(x, y, t.a[0], t.a[1], t.b[0], t.b[1]) <= t.w / 2 + 0.05) {
        var ea = Math.hypot(x - t.a[0], y - t.a[1]), eb = Math.hypot(x - t.b[0], y - t.b[1]), pt;
        if (Math.min(ea, eb) < Math.max(0.8, t.w)) pt = ea < eb ? t.a : t.b;
        else { var dx = t.b[0] - t.a[0], dy = t.b[1] - t.a[1], u = ((x - t.a[0]) * dx + (y - t.a[1]) * dy) / (dx * dx + dy * dy); pt = [r3(t.a[0] + u * dx), r3(t.a[1] + u * dy)]; }
        best = { t: "trace", x: pt[0], y: pt[1], net: t.net, layers: [t.layer] };
      }
    });
    return best;
  }
  function routeTarget() {
    var c = copperAt(mouse.wx, mouse.wy, route.net, route.layer);
    if (c && c.net === route.net && (c.t !== "trace")) return [c.x, c.y];
    return [r3(snapP(mouse.wx)), r3(snapP(mouse.wy))];
  }
  function routeSegs() {
    var a = route.at, c = routeTarget(), dx = c[0] - a[0], dy = c[1] - a[1], ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax < 1e-6 && ay < 1e-6) return [];
    if (ax < 1e-6 || ay < 1e-6 || Math.abs(ax - ay) < 1e-6) return [[a, c]];
    var m;
    if (!routeAlt) m = ax > ay ? [r3(a[0] + Math.sign(dx) * (ax - ay)), a[1]] : [a[0], r3(a[1] + Math.sign(dy) * (ay - ax))];
    else m = ax > ay ? [r3(a[0] + Math.sign(dx) * ay), c[1]] : [c[0], r3(a[1] + Math.sign(dy) * ax)];
    return [[a, m], [m, c]];
  }
  function commitRoute() {
    var segs = routeSegs(); if (!segs.length) return null;
    segs.forEach(function (s) { P.pcb.traces.push({ a: [s[0][0], s[0][1]], b: [s[1][0], s[1][1]], w: P.pcb.rules.traceW, layer: route.layer, net: route.net }); });
    return segs[segs.length - 1][1];
  }

  /* ------------------------------------------------------------------ mouse */
  svg.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  svg.addEventListener("pointerdown", function (e) {
    svg.focus(); var w = toWorld(e); mouse.wx = w[0]; mouse.wy = w[1];
    if (e.button === 2) { if (route) { route = null; render(); } else if (wire) finishWire(); else if (placing) { placing = null; fillLib(); render(); } return; }
    if (e.button === 1 || tab === "3d") { drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: view[tab].x, vy: view[tab].y }; svg.setPointerCapture(e.pointerId); return; }
    if (tab === "sch") schDown(e, w); else if (tab === "pcb") pcbDown(e, w);
  });
  svg.addEventListener("pointermove", function (e) {
    var w = toWorld(e); mouse.wx = w[0]; mouse.wy = w[1];
    $("#stPos").textContent = tab === "sch" ? "x " + snapS(w[0]) + "  y " + snapS(w[1]) : (tab === "pcb" || tab === "3d") ? "x " + w[0].toFixed(2) + " mm  y " + w[1].toFixed(2) + " mm" : "";
    if (drag && drag.pan) { var v = view[tab]; v.x = drag.vx + e.clientX - drag.sx; v.y = drag.vy + e.clientY - drag.sy; return schedule(); }
    if (drag && drag.part) {
      var p = partById(drag.part), nx = snapS(w[0] - drag.dx), ny = snapS(w[1] - drag.dy);
      if (nx !== p.x || ny !== p.y) { if (!drag.moved) { snap(); drag.moved = true; } moveSchPart(p, nx, ny, drag.att); }
      return schedule();
    }
    if (drag && drag.comp) {
      var c = compByRef(drag.comp), cx = r3(snapP(w[0] - drag.dx)), cy = r3(snapP(w[1] - drag.dy));
      if (cx !== c.x || cy !== c.y) { if (!drag.moved) { snap(); drag.moved = true; } c.x = cx; c.y = cy; }
      return schedule();
    }
    if (wire || placing || route) schedule();
  });
  svg.addEventListener("pointerup", function () { if (drag && (drag.moved || drag.part || drag.comp)) { if (drag.moved) changed(); } drag = null; });
  svg.addEventListener("dblclick", function () { if (wire) finishWire(); else if (route) { route = null; render(); } });
  svg.addEventListener("wheel", function (e) {
    e.preventDefault(); var v = view[tab]; if (!v) return; var b = svg.getBoundingClientRect(), sx = e.clientX - b.left, sy = e.clientY - b.top;
    var k = Math.exp(-e.deltaY * 0.0015), lim = tab === "sch" ? [0.25, 8] : [1, 120], ns = Math.max(lim[0], Math.min(lim[1], v.s * k));
    v.x = sx - (sx - v.x) * ns / v.s; v.y = sy - (sy - v.y) * ns / v.s; v.s = ns; schedule();
  }, { passive: false });
  var raf = 0; function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; tab === "sch" ? renderSch() : tab === "pcb" ? renderPcb() : render3d(); }); }

  function schDown(e, w) {
    var x = snapS(w[0]), y = snapS(w[1]);
    if (placing) {
      snap(); var s = VS.SYM[placing.type];
      var p = { id: VS.uid(), ref: s.kind === "power" ? "#PWR" : nextRef(s.prefix), type: placing.type, value: s.value, fp: (VS.fpOptions(s)[0] || {}).fp || "", x: x, y: y, rot: placing.rot };
      P.sch.parts.push(p); sel = { kind: "part", id: p.id }; if (!e.shiftKey && s.kind !== "power") { placing = null; fillLib(); } changed(); return;
    }
    if (tool === "wire") {
      if (!wire) { wire = { pts: [[x, y]] }; return render(); }
      var last = wire.pts[wire.pts.length - 1], add = elbow(last, [x, y]);
      if (x === last[0] && y === last[1]) return finishWire();
      add.forEach(function (q) { wire.pts.push(q); });
      if (pinsAt(x, y).length || wireHit(x, y) || P.sch.labels.some(function (l) { return l.x === x && l.y === y; })) finishWire(); else render();
      return;
    }
    if (tool === "label") {
      var name = prompt("Net name (for example GND, VCC, SDA):", lastLabel || ""); if (!name) return;
      name = name.trim().toUpperCase().replace(/\s+/g, "_").slice(0, 24); lastLabel = name;
      snap(); P.sch.labels.push({ id: VS.uid(), x: x, y: y, name: name }); changed(); return;
    }
    if (tool === "nc") { if (!pinsAt(x, y).length) return msg("Click exactly on the end of a pin."); snap(); P.sch.nc.push({ id: VS.uid(), x: x, y: y }); changed(); return; }
    var g = e.target.closest("[data-part],[data-wire],[data-label],[data-nc]");
    if (g && g.hasAttribute("data-part")) {
      var p2 = partById(g.getAttribute("data-part")); sel = { kind: "part", id: p2.id };
      drag = { part: p2.id, dx: w[0] - p2.x, dy: w[1] - p2.y, att: attachedEnds(p2) }; svg.setPointerCapture(e.pointerId); render(); return;
    }
    if (g && g.hasAttribute("data-wire")) { sel = { kind: "wire", id: g.getAttribute("data-wire") }; return render(); }
    if (g && g.hasAttribute("data-label")) { sel = { kind: "label", id: g.getAttribute("data-label") }; return render(); }
    if (g && g.hasAttribute("data-nc")) { sel = { kind: "nc", id: g.getAttribute("data-nc") }; return render(); }
    sel = null; drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: view.sch.x, vy: view.sch.y }; svg.setPointerCapture(e.pointerId); render();
  }
  var lastLabel = "";
  function finishWire() {
    if (wire && wire.pts.length >= 2) {
      var pts = wire.pts.filter(function (q, i, a) { return !i || q[0] !== a[i - 1][0] || q[1] !== a[i - 1][1]; });
      if (pts.length >= 2) { snap(); P.sch.wires.push({ id: VS.uid(), pts: pts }); wire = null; changed(); return; }
    }
    wire = null; render();
  }
  function attachedEnds(p) {
    var s = VS.SYM[p.type], out = [];
    s.pins.forEach(function (pin, pi) {
      var q = VS.pinPos(p, pin);
      P.sch.wires.forEach(function (w) { [0, w.pts.length - 1].forEach(function (ei) { if (w.pts[ei][0] === q[0] && w.pts[ei][1] === q[1]) out.push({ w: w.id, ei: ei, pi: pi }); }); });
      P.sch.labels.forEach(function (l) { if (l.x === q[0] && l.y === q[1]) out.push({ l: l.id, pi: pi }); });
      P.sch.nc.forEach(function (n) { if (n.x === q[0] && n.y === q[1]) out.push({ n: n.id, pi: pi }); });
    });
    return out;
  }
  function moveSchPart(p, nx, ny, att) {
    p.x = nx; p.y = ny; var s = VS.SYM[p.type];
    att.forEach(function (a) {
      var q = VS.pinPos(p, s.pins[a.pi]);
      if (a.l) { var l = P.sch.labels.filter(function (x) { return x.id === a.l; })[0]; if (l) { l.x = q[0]; l.y = q[1]; } return; }
      if (a.n) { var n = P.sch.nc.filter(function (x) { return x.id === a.n; })[0]; if (n) { n.x = q[0]; n.y = q[1]; } return; }
      var w = P.sch.wires.filter(function (x) { return x.id === a.w; })[0]; if (!w) return;
      var e = w.pts[a.ei], ni = a.ei === 0 ? 1 : w.pts.length - 2, nb = w.pts[ni];
      if (w.pts.length === 2) {
        e[0] = q[0]; e[1] = q[1];
        if (e[0] !== nb[0] && e[1] !== nb[1]) { var corner = [e[0], nb[1]]; if (a.ei === 0) w.pts.splice(1, 0, corner); else w.pts.splice(w.pts.length - 1, 0, corner); }
        return;
      }
      var horiz = nb[1] === e[1]; e[0] = q[0]; e[1] = q[1];
      if (horiz) nb[1] = q[1]; else nb[0] = q[0];
    });
  }
  function pcbDown(e, w) {
    if (tool === "route") {
      if (!route) {
        var c = copperAt(w[0], w[1], null, null);
        if (!c) return msg("Start on a pad, track or via.");
        if (!c.net) return msg("That pad is not connected to anything in the schematic.");
        var L = c.layers.length === 1 ? c.layers[0] : layer; setLayer(L, true);
        route = { net: c.net, layer: L, at: [c.x, c.y] }; return render();
      }
      var tgt = routeTarget(); snap();
      var end = commitRoute(); if (!end) { undo.pop(); return; }
      route.at = end;
      var hit = copperAt(end[0], end[1], route.net, route.layer);
      var newCount = routeSegs().length;
      if (hit && hit.net === route.net && hit.t !== "trace" && (Math.abs(hit.x - tgt[0]) < 1e-6 && Math.abs(hit.y - tgt[1]) < 1e-6)) { route = null; changed(); return; }
      changed(); return;
    }
    var g = e.target.closest("[data-v],[data-t],[data-ref]");
    if (g && g.hasAttribute("data-v")) { sel = { kind: "via", i: +g.getAttribute("data-v") }; return render(); }
    if (g && g.hasAttribute("data-t")) { sel = { kind: "trace", i: +g.getAttribute("data-t") }; return render(); }
    if (g && g.hasAttribute("data-ref")) {
      var c2 = compByRef(g.getAttribute("data-ref")); if (!c2) return; sel = { kind: "comp", ref: c2.ref };
      drag = { comp: c2.ref, dx: w[0] - c2.x, dy: w[1] - c2.y }; svg.setPointerCapture(e.pointerId); render(); return;
    }
    sel = null; drag = { pan: true, sx: e.clientX, sy: e.clientY, vx: view.pcb.x, vy: view.pcb.y }; svg.setPointerCapture(e.pointerId); render();
  }

  /* ------------------------------------------------------------------ keyboard */
  document.addEventListener("keydown", function (e) {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || document.querySelector("dialog[open]")) return;
    var k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); return doUndo(); }
    if ((e.ctrlKey || e.metaKey) && (k === "y" || (e.shiftKey && k === "z"))) { e.preventDefault(); return doRedo(); }
    if ((e.ctrlKey || e.metaKey) && k === "s") { e.preventDefault(); return saveFile(); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === "escape") { if (wire) return finishWire(); if (route) { route = null; return render(); } if (placing) { placing = null; if ($("#libl")) fillLib(); return render(); } sel = null; results = null; setTool("select"); return; }
    if (k === "delete" || k === "backspace") { e.preventDefault(); return deleteSel(); }
    if (k === "r") return rotateSel();
    if (k === "s") return setTool("select");
    if (tab === "sch") {
      if (k === "w") return setTool("wire"); if (k === "l") return setTool("label"); if (k === "q") return setTool("nc");
    }
    if (tab === "pcb") {
      if (k === "x") return setTool("route");
      if (k === "1") return setLayer("F"); if (k === "2") return setLayer("B");
      if (k === "/") { routeAlt = !routeAlt; return render(); }
      if (k === "f" && sel && sel.kind === "comp") { snap(); var c = compByRef(sel.ref); c.side = c.side === "B" ? "F" : "B"; return changed(); }
      if (k === "v" && route) {
        snap(); var end = commitRoute() || route.at;
        P.pcb.vias.push({ x: end[0], y: end[1], d: P.pcb.rules.viaD, drill: P.pcb.rules.viaDrill, net: route.net });
        route.at = end; route.layer = route.layer === "F" ? "B" : "F"; setLayer(route.layer, true); changed(); return;
      }
    }
  });
  function doUndo() { if (!undo.length) return; redo.push(JSON.stringify(P)); P = JSON.parse(undo.pop()); sel = null; route = null; wire = null; buildPanels(); changed(); }
  function doRedo() { if (!redo.length) return; undo.push(JSON.stringify(P)); P = JSON.parse(redo.pop()); sel = null; buildPanels(); changed(); }

  /* ------------------------------------------------------------------ top bar */
  function switchTab(t) {
    if (t === tab) return;
    wire = null; route = null; placing = null; sel = null;
    if (t !== "sch") syncPcb();
    tab = t; tool = "select";
    document.querySelectorAll(".tabs button").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-tab") === t); });
    if (results && ((results.sch && t !== "sch") || (!results.sch && t !== "pcb"))) results = null;
    buildPanels(); render(); save();
  }
  document.querySelectorAll(".tabs button").forEach(function (b) { b.onclick = function () { switchTab(b.getAttribute("data-tab")); }; });
  $("#pname").onchange = function () { P.name = this.value.trim() || "untitled"; save(); };
  $("#bNew").onclick = function () { if (P.sch.parts.length && !confirm("Start a new empty project? Unsaved changes in this one will be lost (use Save first to keep a copy).")) return; snap(); load(VS.blank("untitled")); };
  var selT = $("#selTpl");
  Object.keys(VS.TEMPLATES).forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = VS.TEMPLATES[k].title; selT.appendChild(o); });
  selT.onchange = function () { var k = this.value; this.value = ""; if (!k) return; if (P.sch.parts.length && !confirm("Replace the current project with the starter project?")) return; snap(); load(VS.template(k)); msg("Loaded starter project: " + VS.TEMPLATES[k].title); };
  $("#bOpen").onclick = function () { $("#file").click(); };
  $("#file").onchange = function () {
    var f = this.files[0]; if (!f) return; var rd = new FileReader();
    rd.onload = function () { try { var p = JSON.parse(rd.result); if (!p.sch || !p.pcb) throw new Error("not a VIN PCB Studio file"); snap(); load(p); msg("Opened " + f.name); } catch (e) { alert("Could not open this file: " + e.message); } };
    rd.readAsText(f); this.value = "";
  };
  function saveFile() { download((P.name || "board").replace(/[^\w-]+/g, "_") + ".vinpcb", JSON.stringify(P, null, 1), "application/json"); }
  $("#bSave").onclick = saveFile;
  $("#bUndo").onclick = doUndo; $("#bRedo").onclick = doRedo;
  $("#bHelp").onclick = function () { $("#dlgHelp").showModal(); };
  window.addEventListener("resize", function () { render(); });

  /* ------------------------------------------------------------------ start */
  var q = new URLSearchParams(location.search), tpl = q.get("template"), saved = null;
  try { saved = JSON.parse(localStorage.getItem(SAVE) || "null"); } catch (e) { saved = null; }
  if (tpl && VS.TEMPLATES[tpl]) { if (saved && saved.sch && saved.sch.parts.length) try { localStorage.setItem("ll-pcbstudio:previous", JSON.stringify(saved)); } catch (e) { /* ignore */ } load(VS.template(tpl)); msg("Starter project loaded. Your previous work was kept as a backup in this browser."); }
  else if (saved && saved.sch && saved.pcb) load(saved);
  else load(VS.blank("my-first-board"));
  var startTab = q.get("tab"); if (startTab && /^(sch|pcb|3d|out)$/.test(startTab)) switchTab(startTab);
  window.VSApp = { get P() { return P; }, switchTab: switchTab, load: load };
})();
