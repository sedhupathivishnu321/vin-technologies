/* VIN PCB Studio — starter projects used by the course lessons (?template=name). Built from a netlist so the
 * schematic is drawn with net labels; the student can redraw it with wires as an exercise. */
(function () {
  "use strict";
  var G = typeof window !== "undefined" ? window : global, VS = G.VS = G.VS || {};
  VS.RULES = { clear: 0.2, minW: 0.15, traceW: 0.3, minDrill: 0.3, minRing: 0.13, edge: 0.3, viaD: 0.7, viaDrill: 0.35, maskExp: 0.05 };
  VS.blank = function (name) {
    return { v: 1, name: name || "untitled", sch: { parts: [], wires: [], labels: [], nc: [] }, pcb: { board: { w: 50, h: 40 }, comps: [], traces: [], vias: [], pours: [], texts: [], rules: JSON.parse(JSON.stringify(VS.RULES)) }, nets: {} };
  };
  var uid = 0; VS.uid = function () { uid++; return "o" + Date.now().toString(36) + uid; };

  VS.fromNetlist = function (spec) {
    var P = VS.blank(spec.name), cols = spec.cols || 4, i = 0;
    P.pcb.board = { w: spec.board[0], h: spec.board[1] };
    var pinNets = {};
    Object.keys(spec.nets).forEach(function (n) { spec.nets[n].forEach(function (rp) { pinNets[rp] = n; }); });
    // lay symbols out in rows; each row is as tall as its tallest symbol
    var rows = [], rowY = [], yAcc = 0;
    spec.parts.forEach(function (row, k) { var r = Math.floor(k / cols); (rows[r] = rows[r] || []).push(row); });
    rows.forEach(function (rw, r) {
      var top = 0, bot = 0;
      rw.forEach(function (row) { VS.SYM[row[1]].pins.concat([{ y: -30 }, { y: 30 }]).forEach(function (pn) { top = Math.min(top, pn.y); bot = Math.max(bot, pn.y); }); });
      rowY[r] = yAcc - top + 60; yAcc = rowY[r] + bot + 60;
    });
    spec.parts.forEach(function (row) {
      var ref = row[0], type = row[1], s = VS.SYM[type];
      var x = 160 + (i % cols) * 280, y = Math.round(rowY[Math.floor(i / cols)] / 10) * 10; i++;
      var part = { id: VS.uid(), ref: ref, type: type, value: row[2] || s.value, fp: row[3] || (VS.fpOptions(s)[0] || {}).fp || "", x: x, y: y, rot: 0 };
      P.sch.parts.push(part);
      s.pins.forEach(function (pin) {
        var net = pinNets[ref + "." + pin.num]; if (!net) return;
        var a = VS.pinPos(part, pin), d = VS.pinDir(part, pin), b = [a[0] + d[0] * 20, a[1] + d[1] * 20];
        P.sch.wires.push({ id: VS.uid(), pts: [a, b] });
        P.sch.labels.push({ id: VS.uid(), x: b[0], y: b[1], name: net, dir: d[0] < 0 ? "L" : "R" });
      });
      if (row[4] != null) P.pcb.comps.push({ ref: ref, x: row[4], y: row[5], rot: row[6] || 0, side: "F" });
    });
    if (spec.nc) { P.sch.nc = VS.netlist(P.sch).unconnected.map(function (u) { return { id: VS.uid(), x: u.x, y: u.y }; }); }
    P.nets = VS.netlist(P.sch).pinNet;
    if (spec.pours) P.pcb.pours = spec.pours.slice();
    if (spec.text) P.pcb.texts.push({ text: spec.text, x: spec.board[0] / 2, y: spec.board[1] - 2.2, h: 1.5, side: "F" });
    return P;
  };

  VS.TEMPLATES = {
    led: { title: "LED + resistor (beginner)", spec: { name: "led-indicator", board: [30, 20], text: "VIN LED",
      parts: [["J1", "J2", "PWR 5V", "PinHeader_1x02", 5, 10, 0], ["R1", "R", "330", "AXIAL-0.4", 15, 6, 0], ["D1", "LED", "Red", "LED_5MM", 21, 13, 0]],
      nets: { VCC: ["J1.1", "R1.1"], LED_A: ["R1.2", "D1.2"], GND: ["D1.1", "J1.2"] } } },
    "555": { title: "555 LED flasher (beginner capstone)", spec: { name: "555-flasher", board: [50, 35], text: "555 FLASHER",
      parts: [["U1", "NE555", "NE555", "DIP-8", 22, 16, 0], ["R1", "R", "1k", "AXIAL-0.4", 10, 6, 0], ["R2", "R", "10k", "AXIAL-0.4", 10, 13, 0], ["C1", "CP", "10uF", "CP_RADIAL-5x11", 9, 23, 0],
        ["C2", "C", "10nF", "C_DISC-0.2", 34, 25, 0], ["C3", "C", "100nF", "C_DISC-0.2", 34, 6, 0], ["R3", "R", "330", "AXIAL-0.4", 38, 15, 90], ["D1", "LED", "Red", "LED_5MM", 44, 26, 90], ["J1", "J2", "PWR 5-9V", "PinHeader_1x02", 4, 30, 90]],
      nets: { VCC: ["J1.1", "U1.8", "U1.4", "R1.1", "C3.1"], GND: ["J1.2", "U1.1", "C1.2", "C2.2", "D1.1", "C3.2"], DIS: ["R1.2", "R2.1", "U1.7"], THR: ["R2.2", "U1.6", "U1.2", "C1.1"],
        CTRL: ["U1.5", "C2.1"], OUT: ["U1.3", "R3.1"], LED_A: ["R3.2", "D1.2"] } } },
    psu: { title: "7805 5 V power supply (intermediate)", spec: { name: "psu-7805", board: [50, 35], text: "5V PSU",
      parts: [["J1", "JACK", "DC 9-12V", "BARREL_JACK", 7, 17, 0], ["D1", "D", "1N4007", "DO-41", 20, 6, 0], ["C1", "CP", "100uF", "CP_RADIAL-8x11", 18, 20, 90], ["C2", "C", "100nF", "C_DISC-0.2", 26, 28, 0],
        ["U1", "LM7805", "LM7805", "TO-220", 30, 12, 0], ["C3", "C", "100nF", "C_DISC-0.2", 38, 28, 0], ["C4", "CP", "47uF", "CP_RADIAL-5x11", 40, 20, 90], ["R1", "R", "1k", "AXIAL-0.4", 41, 5, 0], ["D2", "LED", "Green", "LED_3MM", 46, 12, 90], ["J2", "J2", "5V OUT", "PinHeader_1x02", 46, 26, 0]],
      nets: { VJACK: ["J1.1", "D1.2"], VIN: ["D1.1", "C1.1", "C2.1", "U1.1"], GND: ["J1.2", "C1.2", "C2.2", "U1.2", "C3.2", "C4.2", "D2.1", "J2.2"], "+5V": ["U1.3", "C3.1", "C4.1", "R1.1", "J2.1"], PWR_LED: ["R1.2", "D2.2"] },
      pours: [{ layer: "B", net: "GND" }] } },
    atmega: { title: "ATmega328P minimal board (intermediate project)", spec: { name: "atmega328-minimal", board: [62, 46], text: "VIN UNO-MINI", nc: true,
      parts: [["U1", "ATMEGA328P", "ATmega328P", "DIP-28", 31, 23, 0], ["Y1", "XTAL", "16MHz", "HC49", 16, 29, 90], ["C1", "C", "22pF", "C_DISC-0.2", 9, 24, 90], ["C2", "C", "22pF", "C_DISC-0.2", 9, 35, 90],
        ["C3", "C", "100nF", "C_DISC-0.2", 20, 9, 0], ["C4", "C", "100nF", "C_DISC-0.2", 43, 38, 0], ["R1", "R", "10k", "AXIAL-0.4", 18, 4, 0], ["SW1", "SW", "RESET", "SW_TACT_6MM", 7, 9, 0],
        ["J1", "J6", "ICSP", "PinHeader_1x06", 55, 23, 0], ["J2", "J2", "PWR 5V", "PinHeader_1x02", 4, 41, 90], ["R2", "R", "330", "AXIAL-0.4", 46, 8, 0], ["D1", "LED", "D13", "LED_3MM", 53, 8, 90]],
      nets: { VCC: ["U1.7", "U1.20", "C3.1", "C4.1", "R1.1", "J1.2", "J2.1"], GND: ["U1.8", "U1.22", "C1.2", "C2.2", "C3.2", "C4.2", "SW1.2", "J1.6", "J2.2", "D1.1"],
        XTAL1: ["U1.9", "Y1.1", "C1.1"], XTAL2: ["U1.10", "Y1.2", "C2.1"], RESET: ["U1.1", "R1.2", "SW1.1", "J1.5"], MISO: ["U1.18", "J1.1"], SCK: ["U1.19", "J1.3", "R2.1"], MOSI: ["U1.17", "J1.4"], LED_A: ["R2.2", "D1.2"] } } },
    opamp: { title: "LM358 non-inverting amplifier (intermediate)", spec: { name: "lm358-amp", board: [45, 30], text: "GAIN 11",
      parts: [["U1", "LM358", "LM358", "SOIC-8", 22, 15, 0], ["R1", "R", "10k", "R_0805", 14, 8, 0], ["R2", "R", "100k", "R_0805", 30, 8, 0], ["C1", "C", "100nF", "C_0805", 30, 22, 0], ["J1", "J3", "IN / PWR", "PinHeader_1x03", 4, 15, 0], ["J2", "J2", "OUT", "PinHeader_1x02", 41, 15, 0]],
      nets: { "+5V": ["J1.1", "U1.8", "C1.1"], GND: ["J1.3", "U1.4", "C1.2", "R1.1", "J2.2", "U1.5"], IN: ["J1.2", "U1.3"], FB: ["R1.2", "R2.1", "U1.2"], OUT: ["U1.1", "R2.2", "J2.1"], B_FB: ["U1.6", "U1.7"] } } }
  };
  VS.template = function (name) { var t = VS.TEMPLATES[name]; return t ? VS.fromNetlist(t.spec) : null; };
})();
