/* VIN PCB Studio — part library: schematic symbols (grid units, 10 = one grid step) and footprints (millimetres).
 * Every symbol pin has a number; a footprint pad with the same number is the same electrical pin
 * (or the footprint option gives a `map` {pinNum: padNum} when the package numbering differs). */
(function () {
  "use strict";
  var VS = window.VS = window.VS || {};

  /* ------------------------------------------------------------------ footprints (mm) */
  function pad(num, x, y, shape, w, h, drill) { return { num: String(num), x: x, y: y, shape: shape, w: w, h: h == null ? w : h, drill: drill || 0 }; }
  function rectSilk(w, h) { var a = w / 2, b = h / 2; return [[-a, -b, a, -b], [a, -b, a, b], [a, b, -a, b], [-a, b, -a, -b]]; }
  function circleSilk(r, n) { var s = [], k = n || 24; for (var i = 0; i < k; i++) { var t1 = i / k * 2 * Math.PI, t2 = (i + 1) / k * 2 * Math.PI; s.push([r * Math.cos(t1), r * Math.sin(t1), r * Math.cos(t2), r * Math.sin(t2)]); } return s; }
  function bboxOf(pads, silk, m) {
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    pads.forEach(function (p) { x0 = Math.min(x0, p.x - p.w / 2); x1 = Math.max(x1, p.x + p.w / 2); y0 = Math.min(y0, p.y - p.h / 2); y1 = Math.max(y1, p.y + p.h / 2); });
    silk.forEach(function (l) { x0 = Math.min(x0, l[0], l[2]); x1 = Math.max(x1, l[0], l[2]); y0 = Math.min(y0, l[1], l[3]); y1 = Math.max(y1, l[1], l[3]); });
    m = m == null ? 0.25 : m; return [x0 - m, y0 - m, x1 + m, y1 + m];
  }
  function fp(name, desc, pads, silk, extra) { var f = { name: name, desc: desc, pads: pads, silk: silk || [] }; f.court = bboxOf(pads, f.silk); if (extra) for (var k in extra) f[k] = extra[k]; return f; }

  function axial(name, pitch, padD, drill, bodyW, bodyH, desc) {
    var a = pitch / 2;
    var silk = rectSilk(bodyW, bodyH).concat([[-a + padD / 2 + 0.3, 0, -bodyW / 2, 0], [bodyW / 2, 0, a - padD / 2 - 0.3, 0]]);
    return fp(name, desc, [pad(1, -a, 0, "rect", padD, padD, drill), pad(2, a, 0, "circle", padD, padD, drill)], silk);
  }
  function smd2(name, gap, pw, ph, desc) {
    var a = gap / 2, b = ph / 2 + 0.25;
    return fp(name, desc, [pad(1, -a, 0, "rect", pw, ph), pad(2, a, 0, "rect", pw, ph)], [[-a + pw / 2 + 0.2, -b, a - pw / 2 - 0.2, -b], [-a + pw / 2 + 0.2, b, a - pw / 2 - 0.2, b]]);
  }
  function dip(n, row) {
    row = row || 7.62; var half = n / 2, pads = [], h = (half - 1) * 2.54, x = row / 2;
    for (var i = 0; i < half; i++) pads.push(pad(i + 1, -x, -h / 2 + i * 2.54, i ? "oval" : "rect", 1.6, 1.6, 0.8));
    for (i = 0; i < half; i++) pads.push(pad(half + i + 1, x, h / 2 - i * 2.54, "oval", 1.6, 1.6, 0.8));
    var w = row - 2.6, top = -h / 2 - 1.6, bot = h / 2 + 1.6;
    var silk = [[-w / 2, top, -0.8, top], [0.8, top, w / 2, top], [w / 2, top, w / 2, bot], [w / 2, bot, -w / 2, bot], [-w / 2, bot, -w / 2, top]];
    for (var k = 0; k < 6; k++) { var t1 = Math.PI * k / 6, t2 = Math.PI * (k + 1) / 6; silk.push([-0.8 * Math.cos(t1), top + 0.8 * Math.sin(t1), -0.8 * Math.cos(t2), top + 0.8 * Math.sin(t2)]); }
    return fp("DIP-" + n, n + "-pin dual in-line, 2.54 mm pitch, " + row + " mm rows", pads, silk);
  }
  function soic(n) {
    var half = n / 2, pads = [], h = (half - 1) * 1.27, x = 2.475;
    for (var i = 0; i < half; i++) pads.push(pad(i + 1, -x, -h / 2 + i * 1.27, "rect", 1.95, 0.6));
    for (i = 0; i < half; i++) pads.push(pad(half + i + 1, x, h / 2 - i * 1.27, "rect", 1.95, 0.6));
    var b = h / 2 + 0.75;
    return fp("SOIC-" + n, n + "-pin small-outline IC, 1.27 mm pitch", pads, [[-1.95, -b, 1.95, -b], [1.95, -b, 1.95, b], [1.95, b, -1.95, b], [-1.95, b, -1.95, -b], [-3.6, -h / 2 - 0.6, -3.6, -h / 2 + 0.6]]);
  }
  function header(n) {
    var pads = [], h = (n - 1) * 2.54;
    for (var i = 0; i < n; i++) pads.push(pad(i + 1, 0, -h / 2 + i * 2.54, i ? "circle" : "rect", 1.7, 1.7, 1.0));
    return fp("PinHeader_1x" + (n < 10 ? "0" : "") + n, n + "-pin header, 2.54 mm pitch", pads, rectSilk(2.54, n * 2.54));
  }
  function inline3(name, pitch, shape, w, h, drill, silk, desc) {
    return fp(name, desc, [pad(1, -pitch, 0, "rect", w, h, drill), pad(2, 0, 0, shape, w, h, drill), pad(3, pitch, 0, shape, w, h, drill)], silk);
  }

  var FP = {};
  function add(f) { FP[f.name] = f; return f; }
  add(axial("AXIAL-0.4", 10.16, 1.6, 0.8, 6.3, 2.5, "Axial through-hole resistor, 0.4 in (10.16 mm) lead spacing"));
  add(axial("DO-41", 10.16, 2.0, 1.0, 5.2, 2.7, "Axial diode DO-41 (1N4007), 10.16 mm spacing"));
  (function () { var f = FP["DO-41"]; f.silk.push([-1.6, -1.35, -1.6, 1.35], [-1.3, -1.35, -1.3, 1.35]); })();
  add(smd2("R_0603", 1.6, 0.8, 0.95, "0603 (1608 metric) chip")); add(smd2("R_0805", 1.9, 1.0, 1.3, "0805 (2012 metric) chip")); add(smd2("R_1206", 2.9, 1.15, 1.8, "1206 (3216 metric) chip"));
  add(smd2("C_0603", 1.6, 0.8, 0.95, "0603 chip capacitor")); add(smd2("C_0805", 1.9, 1.0, 1.3, "0805 chip capacitor")); add(smd2("L_1210", 3.0, 1.3, 2.6, "1210 chip inductor"));
  add(smd2("LED_0805", 1.9, 1.0, 1.3, "0805 chip LED (pad 1 = cathode)")); FP.LED_0805.silk.push([-2.0, -0.9, -2.0, 0.9]);
  add(smd2("SOD-123", 3.3, 0.9, 1.2, "SOD-123 diode (pad 1 = cathode)")); FP["SOD-123"].silk.push([-2.4, -0.8, -2.4, 0.8]);
  add(fp("C_DISC-0.2", "Ceramic disc capacitor, 5.08 mm spacing", [pad(1, -2.54, 0, "circle", 1.6, 1.6, 0.8), pad(2, 2.54, 0, "circle", 1.6, 1.6, 0.8)], rectSilk(7.0, 3.0)));
  add(fp("CP_RADIAL-5x11", "Electrolytic capacitor D5 mm, 2.0 mm spacing (pad 1 = +)", [pad(1, -1.0, 0, "rect", 1.6, 1.6, 0.8), pad(2, 1.0, 0, "circle", 1.6, 1.6, 0.8)], circleSilk(2.75).concat([[-3.6, -2.2, -2.6, -2.2], [-3.1, -2.7, -3.1, -1.7]])));
  add(fp("CP_RADIAL-8x11", "Electrolytic capacitor D8 mm, 3.5 mm spacing (pad 1 = +)", [pad(1, -1.75, 0, "rect", 1.8, 1.8, 1.0), pad(2, 1.75, 0, "circle", 1.8, 1.8, 1.0)], circleSilk(4.25).concat([[-5.2, -3.4, -4.2, -3.4], [-4.7, -3.9, -4.7, -2.9]])));
  add(fp("LED_5MM", "5 mm through-hole LED, 2.54 mm spacing (square pad 1 = cathode)", [pad(1, -1.27, 0, "rect", 1.8, 1.8, 0.9), pad(2, 1.27, 0, "circle", 1.8, 1.8, 0.9)], circleSilk(2.9).concat([[-2.9, -1.5, -2.9, 1.5]])));
  add(fp("LED_3MM", "3 mm through-hole LED, 2.54 mm spacing (square pad 1 = cathode)", [pad(1, -1.27, 0, "rect", 1.6, 1.6, 0.8), pad(2, 1.27, 0, "circle", 1.6, 1.6, 0.8)], circleSilk(1.9)));
  add(inline3("TO-92", 2.54, "circle", 1.5, 1.5, 0.75, [[-2.6, 1.6, 2.6, 1.6]].concat(circleSilk(2.6, 24).filter(function (l) { return l[1] < 1.5 && l[3] < 1.5; })), "TO-92 inline (wide 2.54 mm pitch); pins 1-2-3"));
  add(inline3("TO-220", 2.54, "oval", 1.8, 2.4, 1.1, rectSilk(10.2, 4.6).concat([[-5.1, -1.2, 5.1, -1.2]]), "TO-220 vertical; pins 1-2-3"));
  add(fp("SOT-23", "SOT-23 three-lead SMD", [pad(1, -0.95, 1.1, "rect", 0.8, 0.9), pad(2, 0.95, 1.1, "rect", 0.8, 0.9), pad(3, 0, -1.1, "rect", 0.8, 0.9)], [[-1.5, -0.65, -0.6, -0.65], [0.6, -0.65, 1.5, -0.65], [-1.5, -0.65, -1.5, 0.3], [1.5, -0.65, 1.5, 0.3]]));
  add(fp("SOT-223", "SOT-223 regulator, tab = pin 2", [pad(1, -2.3, 3.15, "rect", 1.0, 2.0), pad(2, 0, 3.15, "rect", 1.0, 2.0), pad(3, 2.3, 3.15, "rect", 1.0, 2.0), pad(2, 0, -3.15, "rect", 3.3, 2.0)], rectSilk(6.7, 3.7)));
  add(dip(8)); add(dip(14)); add(dip(16)); add(dip(28)); add(soic(8)); add(soic(14));
  [2, 3, 4, 6].forEach(function (n) { add(header(n)); });
  add(fp("HC49", "HC-49 crystal, 4.88 mm spacing", [pad(1, -2.44, 0, "circle", 1.5, 1.5, 0.8), pad(2, 2.44, 0, "circle", 1.5, 1.5, 0.8)], rectSilk(10.5, 4.6)));
  add(fp("SW_TACT_6MM", "6 x 6 mm tactile switch (pads with the same number are joined inside)", [pad(1, -3.25, -2.25, "circle", 2.0, 2.0, 1.1), pad(1, -3.25, 2.25, "circle", 2.0, 2.0, 1.1), pad(2, 3.25, -2.25, "circle", 2.0, 2.0, 1.1), pad(2, 3.25, 2.25, "circle", 2.0, 2.0, 1.1)], rectSilk(6.0, 6.0).concat(circleSilk(1.75))));
  add(inline3("TRIMPOT_3296W", 2.54, "circle", 1.6, 1.6, 0.8, rectSilk(9.5, 4.8), "3296W multi-turn trimmer, 2.54 mm pitch"));
  add(fp("BUZZER_12MM", "12 mm buzzer, 7.6 mm spacing (pad 1 = +)", [pad(1, -3.8, 0, "rect", 2.0, 2.0, 1.0), pad(2, 3.8, 0, "circle", 2.0, 2.0, 1.0)], circleSilk(6.0)));
  add(fp("FUSE_1206", "1206 SMD fuse", smd2("x", 2.9, 1.15, 1.8).pads, smd2("x", 2.9, 1.15, 1.8).silk));
  add(fp("L_RADIAL-8MM", "Radial power inductor D8 mm, 5 mm spacing", [pad(1, -2.5, 0, "circle", 2.0, 2.0, 1.0), pad(2, 2.5, 0, "circle", 2.0, 2.0, 1.0)], circleSilk(4.2)));
  add(fp("BARREL_JACK", "2.1 mm DC barrel jack (1 = centre +, 2 = sleeve)", [pad(1, 0, -3.0, "rect", 3.0, 3.0, 1.6), pad(2, 0, 3.0, "oval", 3.0, 3.0, 1.6)], rectSilk(9.0, 14.0)));
  add(fp("MOUNTING_HOLE_3.2", "M3 mounting hole, non-plated 3.2 mm", [], circleSilk(3.2), { holes: [{ x: 0, y: 0, d: 3.2 }] }));
  FP["MOUNTING_HOLE_3.2"].court = [-3.4, -3.4, 3.4, 3.4];

  /* ------------------------------------------------------------------ symbols (grid units) */
  function P(num, name, x, y, dir) { return { num: String(num), name: name || "", x: x, y: y, dir: dir }; }
  var two = function (draw) { return { pins: [P(1, "1", -30, 0, "L"), P(2, "2", 30, 0, "R")], draw: draw, refAt: [0, -16], valAt: [0, 22] }; };
  var SYM = {};
  function sym(key, o) { o.key = key; SYM[key] = o; return o; }

  sym("R", Object.assign(two([["l", -30, 0, -20, 0], ["r", -20, -6, 40, 12], ["l", 20, 0, 30, 0]]), { title: "Resistor", prefix: "R", value: "1k", fps: ["AXIAL-0.4", "R_0805", "R_0603", "R_1206"], cat: "Passive" }));
  sym("C", Object.assign(two([["l", -30, 0, -4, 0], ["l", -4, -12, -4, 12], ["l", 4, -12, 4, 12], ["l", 4, 0, 30, 0]]), { title: "Capacitor (ceramic)", prefix: "C", value: "100nF", fps: ["C_0805", "C_DISC-0.2", "C_0603"], cat: "Passive" }));
  sym("CP", Object.assign(two([["l", -30, 0, -4, 0], ["l", -4, -12, -4, 12], ["p", "M 8 -12 Q 2 0 8 12"], ["l", 5, 0, 30, 0], ["t", -14, -8, "+", 10]]), { title: "Capacitor (electrolytic, polarised)", prefix: "C", value: "100uF", fps: ["CP_RADIAL-5x11", "CP_RADIAL-8x11"], cat: "Passive", pins: [P(1, "+", -30, 0, "L"), P(2, "-", 30, 0, "R")] }));
  sym("L", Object.assign(two([["l", -30, 0, -20, 0], ["p", "M -20 0 a 5 5 0 0 1 10 0 a 5 5 0 0 1 10 0 a 5 5 0 0 1 10 0 a 5 5 0 0 1 10 0"], ["l", 20, 0, 30, 0]]), { title: "Inductor", prefix: "L", value: "10uH", fps: ["L_1210", "L_RADIAL-8MM"], cat: "Passive" }));
  sym("FUSE", Object.assign(two([["l", -30, 0, 30, 0], ["r", -16, -6, 32, 12]]), { title: "Fuse", prefix: "F", value: "500mA", fps: ["FUSE_1206"], cat: "Passive" }));
  sym("D", { title: "Diode", prefix: "D", value: "1N4007", fps: ["DO-41", "SOD-123"], cat: "Semiconductor", pins: [P(1, "K", 30, 0, "R"), P(2, "A", -30, 0, "L")],
    draw: [["l", -30, 0, -8, 0], ["p", "M -8 -10 L 8 0 L -8 10 Z"], ["l", 8, -10, 8, 10], ["l", 8, 0, 30, 0]], refAt: [0, -16], valAt: [0, 24] });
  sym("LED", { title: "LED", prefix: "D", value: "Red", fps: ["LED_5MM", "LED_3MM", "LED_0805"], cat: "Semiconductor", pins: [P(1, "K", 30, 0, "R"), P(2, "A", -30, 0, "L")],
    draw: [["l", -30, 0, -8, 0], ["p", "M -8 -10 L 8 0 L -8 10 Z"], ["l", 8, -10, 8, 10], ["l", 8, 0, 30, 0], ["l", 0, -12, 8, -20], ["l", 6, -12, 14, -20]], refAt: [0, -26], valAt: [0, 24] });
  var bjt = function (pnp) {
    var d = [["c", 0, 0, 18], ["l", -30, 0, -6, 0], ["l", -6, -12, -6, 12], ["l", -6, -5, 10, -18], ["l", 10, -18, 10, -30], ["l", -6, 5, 10, 18], ["l", 10, 18, 10, 30]];
    d.push(pnp ? ["p", "M -6 5 L 0 13 L 3 6 Z"] : ["p", "M 10 18 L 1 15 L 6 9 Z"]);
    return d;
  };
  sym("Q_NPN", { title: "NPN transistor", prefix: "Q", value: "2N3904", cat: "Semiconductor", pins: [P(1, "E", 10, 30, "D"), P(2, "B", -30, 0, "L"), P(3, "C", 10, -30, "U")], draw: bjt(false),
    fps: ["TO-92", { fp: "SOT-23", map: { 1: "2", 2: "1", 3: "3" } }], refAt: [28, -6], valAt: [28, 8] });
  sym("Q_PNP", { title: "PNP transistor", prefix: "Q", value: "2N3906", cat: "Semiconductor", pins: [P(1, "E", 10, -30, "U"), P(2, "B", -30, 0, "L"), P(3, "C", 10, 30, "D")],
    draw: [["c", 0, 0, 18], ["l", -30, 0, -6, 0], ["l", -6, -12, -6, 12], ["l", -6, -5, 10, -18], ["l", 10, -18, 10, -30], ["l", -6, 5, 10, 18], ["l", 10, 18, 10, 30], ["p", "M -6 -5 L 2 -8 L -1 -14 Z"]],
    fps: ["TO-92", { fp: "SOT-23", map: { 1: "2", 2: "1", 3: "3" } }], refAt: [28, -6], valAt: [28, 8] });
  sym("NMOS", { title: "N-channel MOSFET", prefix: "Q", value: "IRLZ44N", cat: "Semiconductor", pins: [P(1, "G", -30, 0, "L"), P(2, "D", 10, -30, "U"), P(3, "S", 10, 30, "D")],
    draw: [["c", 0, 0, 18], ["l", -30, 0, -8, 0], ["l", -8, -10, -8, 10], ["l", -4, -12, -4, -6], ["l", -4, -3, -4, 3], ["l", -4, 6, -4, 12], ["l", -4, -9, 10, -9], ["l", 10, -9, 10, -30], ["l", -4, 9, 10, 9], ["l", 10, 9, 10, 30], ["l", -4, 0, 10, 0], ["l", 10, 0, 10, 9], ["p", "M -4 0 L 3 -3 L 3 3 Z"]],
    fps: ["TO-220", { fp: "SOT-23", map: { 1: "1", 2: "3", 3: "2" } }], refAt: [28, -6], valAt: [28, 8] });
  sym("POT", { title: "Potentiometer / trimmer", prefix: "RV", value: "10k", cat: "Passive", fps: ["TRIMPOT_3296W"], pins: [P(1, "1", -30, 0, "L"), P(2, "W", 0, -30, "U"), P(3, "3", 30, 0, "R")],
    draw: [["l", -30, 0, -20, 0], ["r", -20, -6, 40, 12], ["l", 20, 0, 30, 0], ["l", 0, -30, 0, -10], ["p", "M 0 -7 L -4 -14 L 4 -14 Z"]], refAt: [0, 18], valAt: [0, 30] });
  sym("SW", { title: "Push button", prefix: "SW", value: "TACT", cat: "Electromechanical", fps: ["SW_TACT_6MM"], pins: [P(1, "1", -30, 0, "L"), P(2, "2", 30, 0, "R")],
    draw: [["l", -30, 0, -14, 0], ["c", -12, 0, 2], ["c", 12, 0, 2], ["l", 14, 0, 30, 0], ["l", -14, -8, 14, -8], ["l", 0, -8, 0, -16]], refAt: [0, -22], valAt: [0, 16] });
  sym("XTAL", Object.assign(two([["l", -30, 0, -10, 0], ["l", -10, -10, -10, 10], ["r", -6, -12, 12, 24], ["l", 10, -10, 10, 10], ["l", 10, 0, 30, 0]]), { title: "Crystal", prefix: "Y", value: "16MHz", fps: ["HC49"], cat: "Passive", refAt: [0, -18], valAt: [0, 26] }));
  sym("BUZZER", { title: "Buzzer", prefix: "BZ", value: "5V", cat: "Electromechanical", fps: ["BUZZER_12MM"], pins: [P(1, "+", -30, 0, "L"), P(2, "-", 30, 0, "R")],
    draw: [["l", -30, 0, -12, 0], ["p", "M -12 6 A 12 12 0 0 1 12 6 Z"], ["l", 12, 0, 30, 0], ["l", -12, 0, -12, 6], ["l", 12, 0, 12, 6]], refAt: [0, -18], valAt: [0, 20] });
  function conn(n) {
    var pins = [], draw = [["r", -10, -10, 20, n * 20]];
    for (var i = 0; i < n; i++) { pins.push(P(i + 1, String(i + 1), -30, i * 20, "L")); draw.push(["l", -30, i * 20, -10, i * 20], ["t", 0, i * 20 + 4, String(i + 1), 9]); }
    return { title: n + "-pin header / connector", prefix: "J", value: "Conn_1x" + n, cat: "Connector", fps: ["PinHeader_1x0" + n], pins: pins, draw: draw, refAt: [0, -16], valAt: [0, n * 20 + 6] };
  }
  [2, 3, 4, 6].forEach(function (n) { sym("J" + n, conn(n)); });
  sym("JACK", { title: "DC barrel jack", prefix: "J", value: "DC 2.1mm", cat: "Connector", fps: ["BARREL_JACK"], pins: [P(1, "+", 30, 0, "R"), P(2, "-", 30, 20, "R")],
    draw: [["r", -20, -10, 30, 40], ["l", 10, 0, 30, 0], ["l", 10, 20, 30, 20], ["t", -5, 4, "+", 10], ["t", -5, 24, "-", 10]], refAt: [-5, -16], valAt: [-5, 44] });

  function ic(title, prefix, value, left, right, fps, cat) {
    var n = Math.max(left.length, right.length), longest = 0;
    left.concat(right).forEach(function (p) { longest = Math.max(longest, p[1].length); });
    var W = Math.max(60, Math.ceil((longest * 2 * 6 + 24) / 20) * 20), H = n * 20 + 20, top = -Math.floor(n / 2) * 20 - 10;
    var pins = [], draw = [["r", -W / 2, top, W, H]];
    left.forEach(function (p, i) { var y = top + 20 + i * 20; pins.push(P(p[0], p[1], -W / 2 - 20, y, "L")); draw.push(["l", -W / 2 - 20, y, -W / 2, y], ["t", -W / 2 + 4, y + 3, p[1], 8, "start"], ["t", -W / 2 - 10, y - 3, p[0], 7]); });
    right.forEach(function (p, i) { var y = top + 20 + i * 20; pins.push(P(p[0], p[1], W / 2 + 20, y, "R")); draw.push(["l", W / 2, y, W / 2 + 20, y], ["t", W / 2 - 4, y + 3, p[1], 8, "end"], ["t", W / 2 + 10, y - 3, p[0], 7]); });
    return { title: title, prefix: prefix, value: value, fps: fps, pins: pins, draw: draw, refAt: [0, top - 8], valAt: [0, top + H + 14], cat: cat || "IC" };
  }
  sym("NE555", ic("555 timer", "U", "NE555", [[2, "TRIG"], [6, "THR"], [7, "DIS"], [5, "CTRL"]], [[8, "VCC"], [4, "RESET"], [3, "OUT"], [1, "GND"]], ["DIP-8", "SOIC-8"]));
  sym("LM358", ic("Dual op-amp", "U", "LM358", [[3, "IN1+"], [2, "IN1-"], [5, "IN2+"], [6, "IN2-"]], [[8, "V+"], [1, "OUT1"], [7, "OUT2"], [4, "V-"]], ["DIP-8", "SOIC-8"]));
  sym("74HC00", ic("Quad 2-input NAND", "U", "74HC00", [[1, "1A"], [2, "1B"], [4, "2A"], [5, "2B"], [9, "3A"], [10, "3B"], [12, "4A"], [13, "4B"]], [[14, "VCC"], [3, "1Y"], [6, "2Y"], [8, "3Y"], [11, "4Y"], [7, "GND"]], ["DIP-14", "SOIC-14"]));
  sym("ATMEGA328P", ic("ATmega328P microcontroller", "U", "ATmega328P",
    [[1, "RESET"], [9, "XTAL1"], [10, "XTAL2"], [7, "VCC"], [20, "AVCC"], [21, "AREF"], [8, "GND"], [22, "GND"], [2, "PD0/RXD"], [3, "PD1/TXD"], [4, "PD2"], [5, "PD3"], [6, "PD4"], [11, "PD5"], [12, "PD6"], [13, "PD7"]],
    [[14, "PB0"], [15, "PB1"], [16, "PB2/SS"], [17, "PB3/MOSI"], [18, "PB4/MISO"], [19, "PB5/SCK"], [23, "PC0"], [24, "PC1"], [25, "PC2"], [26, "PC3"], [27, "PC4/SDA"], [28, "PC5/SCL"]], ["DIP-28"]));
  function reg(title, value, nIn, nGnd, nOut, fps) {
    return { title: title, prefix: "U", value: value, cat: "Power", fps: fps, pins: [P(nIn, "IN", -50, 0, "L"), P(nGnd, "GND", 0, 30, "D"), P(nOut, "OUT", 50, 0, "R")],
      draw: [["r", -30, -16, 60, 32], ["l", -50, 0, -30, 0], ["l", 30, 0, 50, 0], ["l", 0, 16, 0, 30], ["t", -26, 3, "IN", 8, "start"], ["t", 26, 3, "OUT", 8, "end"], ["t", 0, 12, "GND", 8]], refAt: [0, -22], valAt: [0, 44] };
  }
  sym("LM7805", reg("7805 5 V linear regulator", "LM7805", 1, 2, 3, ["TO-220"]));
  sym("AMS1117", reg("AMS1117-3.3 LDO regulator", "AMS1117-3.3", 3, 1, 2, ["SOT-223"]));
  sym("MH", { title: "Mounting hole (M3)", prefix: "H", value: "M3", cat: "Mechanical", fps: ["MOUNTING_HOLE_3.2"], pins: [], draw: [["c", 0, 0, 10], ["c", 0, 0, 4]], refAt: [0, -16], valAt: [0, 22] });

  function power(name, ground) {
    return { title: name + (ground ? " (ground symbol)" : " (power symbol)"), prefix: "#PWR", value: name, kind: "power", cat: "Power symbols", fps: [], pins: [P(1, name, 0, 0, ground ? "U" : "D")],
      draw: ground ? [["l", 0, 0, 0, 10], ["l", -12, 10, 12, 10], ["l", -7, 15, 7, 15], ["l", -2, 20, 2, 20]] : [["l", 0, 0, 0, -10], ["l", -10, -10, 10, -10]],
      refAt: null, valAt: ground ? [0, 32] : [0, -16] };
  }
  sym("GND", power("GND", true)); sym("VCC", power("VCC")); sym("+5V", power("+5V")); sym("+3V3", power("+3V3")); sym("+12V", power("+12V"));

  /* ------------------------------------------------------------------ helpers */
  // footprint option list for a symbol, normalised to [{fp, map}]
  VS.fpOptions = function (s) { return (s.fps || []).map(function (o) { return typeof o === "string" ? { fp: o, map: null } : o; }); };
  VS.padFor = function (s, fpName, pinNum) {
    var o = VS.fpOptions(s).filter(function (x) { return x.fp === fpName; })[0];
    return o && o.map && o.map[pinNum] ? String(o.map[pinNum]) : String(pinNum);
  };
  VS.pinForPad = function (s, fpName, padNum) {
    var o = VS.fpOptions(s).filter(function (x) { return x.fp === fpName; })[0];
    if (o && o.map) { for (var k in o.map) if (String(o.map[k]) === String(padNum)) return k; }
    return String(padNum);
  };
  VS.FP = FP; VS.SYM = SYM;
  VS.CATS = ["Passive", "Semiconductor", "IC", "Power", "Connector", "Electromechanical", "Mechanical", "Power symbols"];
})();
