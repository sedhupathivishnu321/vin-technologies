/* Networks, Signals & Systems visualizations */
(function () {
  var C = VZ.C, f = VZ.f, eng = VZ.eng, M = VZ.M;
  function par(a, b) { return a * b / (a + b); }
  function svgR(x1, y1, x2, y2) { /* zig-zag resistor between two points (horizontal or vertical) */
    var h = y1 === y2, L = h ? x2 - x1 : y2 - y1, s = L / 2 - 18, d = 'M' + x1 + ' ' + y1;
    if (h) { d += 'L' + (x1 + s) + ' ' + y1; for (var i = 0; i < 6; i++) d += 'L' + (x1 + s + 3 + i * 6) + ' ' + (y1 + (i % 2 ? 6 : -6)); d += 'L' + (x1 + s + 36) + ' ' + y1 + 'L' + x2 + ' ' + y2; }
    else { d += 'L' + x1 + ' ' + (y1 + s); for (i = 0; i < 6; i++) d += 'L' + (x1 + (i % 2 ? 6 : -6)) + ' ' + (y1 + s + 3 + i * 6); d += 'L' + x1 + ' ' + (y1 + s + 36) + 'L' + x2 + ' ' + y2; }
    return '<path class="w" d="' + d + '"/>';
  }
  function src(x, y, lab) { return '<circle class="w" cx="' + x + '" cy="' + y + '" r="14"/><text class="t" x="' + x + '" y="' + (y - 2) + '" text-anchor="middle">+</text><text class="t" x="' + x + '" y="' + (y + 11) + '" text-anchor="middle">−</text><text class="t" x="' + (x - 20) + '" y="' + (y + 4) + '" text-anchor="end">' + lab + '</text>'; }
  function isrc(x, y, lab) { return '<circle class="w" cx="' + x + '" cy="' + y + '" r="14"/><path class="w" d="M' + x + ' ' + (y + 8) + 'L' + x + ' ' + (y - 8) + 'M' + (x - 4) + ' ' + (y - 3) + 'L' + x + ' ' + (y - 8) + 'L' + (x + 4) + ' ' + (y - 3) + '"/><text class="t" x="' + (x + 20) + '" y="' + (y + 4) + '">' + lab + '</text>'; }
  function t(x, y, s, a) { return '<text class="t" x="' + x + '" y="' + y + '"' + (a ? ' text-anchor="' + a + '"' : '') + '>' + s + '</text>'; }
  VZ.svgR = svgR; VZ.svgSrc = src; VZ.svgI = isrc; VZ.svgT = t;

  VZ.add('seriespar', {
    type: 'form', title: 'Series–parallel network: R₁ in series with (R₂ ∥ R₃)',
    inputs: [{ k: 'V', l: 'V (volts)', v: 12 }, { k: 'R1', l: 'R₁ (Ω)', v: 100 }, { k: 'R2', l: 'R₂ (Ω)', v: 300 }, { k: 'R3', l: 'R₃ (Ω)', v: 600 }],
    out: function (p) {
      var Rp = par(p.R2, p.R3), Rt = p.R1 + Rp, I = p.V / Rt, V1 = I * p.R1, V2 = I * Rp, I2 = V2 / p.R2, I3 = V2 / p.R3;
      var svg = '<svg class="fg" viewBox="0 0 330 170" width="330">' + src(40, 85, p.V + ' V') + '<path class="w" d="M40 71L40 30L80 30"/>' + svgR(80, 30, 180, 30) + '<path class="w" d="M180 30L300 30M220 30L220 50M300 30L300 50"/>' + svgR(220, 50, 220, 120) + svgR(300, 50, 300, 120) + '<path class="w" d="M220 120L220 140L300 140L300 120M220 140L40 140L40 99"/>' + t(130, 20, 'R₁', 'middle') + t(232, 90, 'R₂') + t(312, 90, 'R₃') + '</svg>';
      return svg + '<table class="vz-tab"><tr><th></th><th>R₁</th><th>R₂</th><th>R₃</th><th>Total</th></tr><tr><td>Current</td><td>' + eng(I, 'A') + '</td><td>' + eng(I2, 'A') + '</td><td>' + eng(I3, 'A') + '</td><td>' + eng(I, 'A') + '</td></tr><tr><td>Voltage</td><td>' + eng(V1, 'V') + '</td><td>' + eng(V2, 'V') + '</td><td>' + eng(V2, 'V') + '</td><td>' + eng(p.V, 'V') + '</td></tr><tr><td>Power</td><td>' + eng(I * I * p.R1, 'W') + '</td><td>' + eng(I2 * I2 * p.R2, 'W') + '</td><td>' + eng(I3 * I3 * p.R3, 'W') + '</td><td>' + eng(p.V * I, 'W') + '</td></tr></table>' +
        '<p>R₂∥R₃ = R₂R₃/(R₂+R₃) = ' + eng(Rp, 'Ω') + ', R<sub>eq</sub> = ' + eng(Rt, 'Ω') + '. Current divider: I₂ = I·R₃/(R₂+R₃). KVL check: V₁ + V₂ = ' + eng(V1 + V2, 'V') + '. Power check: the element powers add up to the source power.</p>';
    },
    tasks: ['Make R₃ very large (1e9). The circuit becomes a two-resistor voltage divider.', 'Set R₂ = R₃. The current splits equally and R₂∥R₃ = R₂/2.']
  });

  VZ.add('nodal', {
    type: 'form', title: 'Nodal analysis: build and solve G·V = I for two nodes',
    lead: 'Vs → R₁ → node 1 → R₂ → node 2. R₃ goes from node 1 to ground, R₄ from node 2 to ground, and current source Iₛ is injected into node 2.',
    inputs: [{ k: 'Vs', l: 'Vₛ (V)', v: 10 }, { k: 'R1', l: 'R₁ (Ω)', v: 2 }, { k: 'R2', l: 'R₂ (Ω)', v: 4 }, { k: 'R3', l: 'R₃ (Ω)', v: 4 }, { k: 'R4', l: 'R₄ (Ω)', v: 8 }, { k: 'Is', l: 'Iₛ (A)', v: 1 }],
    out: function (p) {
      var g11 = 1 / p.R1 + 1 / p.R2 + 1 / p.R3, g12 = -1 / p.R2, g22 = 1 / p.R2 + 1 / p.R4, i1 = p.Vs / p.R1, i2 = p.Is, det = g11 * g22 - g12 * g12, v1 = (i1 * g22 - g12 * i2) / det, v2 = (g11 * i2 - g12 * i1) / det;
      var svg = '<svg class="fg" viewBox="0 0 380 170" width="380">' + src(40, 90, 'Vₛ') + '<path class="w" d="M40 76L40 30L70 30"/>' + svgR(70, 30, 150, 30) + svgR(150, 30, 260, 30) + '<path class="w" d="M260 30L330 30"/>' + svgR(150, 30, 150, 140) + svgR(260, 30, 260, 140) + isrc(330, 90, 'Iₛ') + '<path class="w" d="M330 30L330 76M330 104L330 140L40 140L40 104"/><circle class="f" cx="150" cy="30" r="3.5"/><circle class="f" cx="260" cy="30" r="3.5"/>' + t(150, 20, 'V₁', 'middle') + t(260, 20, 'V₂', 'middle') + t(110, 52, 'R₁', 'middle') + t(205, 52, 'R₂', 'middle') + t(160, 95, 'R₃') + t(270, 95, 'R₄') + '</svg>';
      return svg + '<p class="mono">[' + f(g11) + '  ' + f(g12) + '] [V₁]   [' + f(i1) + ']<br>[' + f(g12) + '  ' + f(g22) + '] [V₂] = [' + f(i2) + ']</p>' +
        '<p>Diagonal = sum of conductances at the node. Off-diagonal = minus the conductance joining the two nodes (so the matrix is symmetric when there are no dependent sources). A voltage source in series with R₁ becomes a current Vₛ/R₁ (source transformation).</p><p><b>V₁ = ' + f(v1, 4) + ' V, V₂ = ' + f(v2, 4) + ' V</b> · current in R₂ (1→2) = ' + eng((v1 - v2) / p.R2, 'A') + ' · source current = ' + eng((p.Vs - v1) / p.R1, 'A') + '</p>';
    },
    tasks: ['Set Iₛ = 0 and check V₂ by hand: V₂ = V₁·R₄/(R₂+R₄).', 'Make R₂ very small (1e-6). V₁ and V₂ become almost equal, behaving like a single supernode.']
  });

  VZ.add('mesh', {
    type: 'form', title: 'Mesh analysis: two meshes sharing R₂',
    lead: 'Left mesh: V₁, R₁, R₂. Right mesh: R₂, R₃, V₂ (V₂ opposes the clockwise mesh current I₂).',
    inputs: [{ k: 'V1', l: 'V₁ (V)', v: 10 }, { k: 'V2', l: 'V₂ (V)', v: 5 }, { k: 'R1', l: 'R₁ (Ω)', v: 2 }, { k: 'R2', l: 'R₂ (Ω)', v: 3 }, { k: 'R3', l: 'R₃ (Ω)', v: 6 }],
    out: function (p) {
      var a = p.R1 + p.R2, b = -p.R2, d = p.R2 + p.R3, det = a * d - b * b, I1 = (p.V1 * d - b * (-p.V2)) / det, I2 = (a * (-p.V2) - b * p.V1) / det;
      var svg = '<svg class="fg" viewBox="0 0 360 170" width="360">' + src(40, 90, 'V₁') + '<path class="w" d="M40 76L40 30L60 30"/>' + svgR(60, 30, 180, 30) + svgR(180, 30, 180, 140) + svgR(180, 30, 310, 30) + src(310, 90, '') + t(335, 94, 'V₂') + '<path class="w" d="M310 30L310 76M310 104L310 140L40 140L40 104"/>' + t(120, 20, 'R₁', 'middle') + t(192, 92, 'R₂') + t(245, 20, 'R₃', 'middle') + '<path class="g" d="M95 70a20 20 0 1 1 0.1 0"/><path class="g" d="M240 70a20 20 0 1 1 0.1 0"/>' + t(110, 95, 'I₁', 'middle') + t(255, 95, 'I₂', 'middle') + '</svg>';
      return svg + '<p class="mono">[' + f(a) + '  ' + f(b) + '] [I₁]   [' + f(p.V1) + ']<br>[' + f(b) + '  ' + f(d) + '] [I₂] = [' + f(-p.V2) + ']</p><p>Diagonal = total resistance in the mesh. Off-diagonal = minus the shared resistance. <b>I₁ = ' + eng(I1, 'A') + ', I₂ = ' + eng(I2, 'A') + '</b>. Current in R₂ = I₁ − I₂ = ' + eng(I1 - I2, 'A') + ' (downward), so V<sub>R₂</sub> = ' + eng((I1 - I2) * p.R2, 'V') + '.</p>';
    },
    tasks: ['Choose values that make I₁ = I₂. Then no current flows in the shared R₂.', 'Count the equations: mesh analysis needs b − n + 1 equations. Here b = 3 and n = 2, so 2.']
  });

  VZ.add('thevenin', {
    type: 'plot', title: 'Thevenin equivalent and maximum power transfer',
    lead: 'Vₛ with a divider R₁–R₂ feeds a load R_L across R₂. Seen from the load, this is V_th in series with R_th = R₁ ∥ R₂.',
    params: [{ k: 'Vs', l: 'Vₛ (V)', min: 1, max: 30, st: 0.5, v: 12 }, { k: 'R1', l: 'R₁ (Ω)', min: 1, max: 100, st: 1, v: 30 }, { k: 'R2', l: 'R₂ (Ω)', min: 1, max: 100, st: 1, v: 60 }, { k: 'RL', l: 'R_L (Ω)', min: 1, max: 100, st: 0.5, v: 10 }],
    panels: [{ xr: [0, 100], yr: function (p) { var Vt = p.Vs * p.R2 / (p.R1 + p.R2), Rt = par(p.R1, p.R2); return [0, Vt * Vt / (4 * Rt) * 1.25]; }, xl: 'R_L (Ω)', yl: 'P_L (W)', draw: function (P, p) {
      var Vt = p.Vs * p.R2 / (p.R1 + p.R2), Rt = par(p.R1, p.R2), PL = function (r) { return Vt * Vt * r / ((Rt + r) * (Rt + r)); };
      P.fn(PL, C[0], { w: 2.4, from: 0.01 }); P.vline(Rt, C[2], 'R_L = R_th'); P.pts([[p.RL, PL(p.RL)]], C[1], 6);
      P.fn(function (r) { return Vt * Vt / (Rt + r) * (r / (Rt + r)) / (r / (Rt + r)) * 0 + (r / (Rt + r)) * Vt * Vt / (4 * Rt); }, C[3], { w: 1, dash: true, from: 0.01 });
    } }],
    info: function (p) { var Vt = p.Vs * p.R2 / (p.R1 + p.R2), Rt = par(p.R1, p.R2), PL = Vt * Vt * p.RL / Math.pow(Rt + p.RL, 2); return '<b>V_th</b> = Vₛ·R₂/(R₁+R₂) = ' + f(Vt) + ' V · <b>R_th</b> = R₁∥R₂ = ' + f(Rt) + ' Ω · <b>I_N</b> = ' + eng(Vt / Rt, 'A') + ' · P_L = ' + eng(PL, 'W') + ' · P_max = V_th²/(4R_th) = ' + eng(Vt * Vt / (4 * Rt), 'W') + ' · efficiency (Thevenin model) = R_L/(R_L+R_th) = ' + (100 * p.RL / (p.RL + Rt)).toFixed(1) + '% (only 50% at maximum power). The dashed curve is that efficiency scaled to P_max.'; },
    tasks: ['Move R_L until the red dot sits at the peak. It lands exactly at R_th.', 'Double R₁ and watch both V_th and R_th change. Recompute them by hand.']
  });

  VZ.add('stardelta', {
    type: 'form', title: 'Star ↔ delta (Y–Δ) conversion',
    inputs: [{ k: 'Ra', l: 'Δ: R_ab (Ω)', v: 30 }, { k: 'Rb', l: 'Δ: R_bc (Ω)', v: 60 }, { k: 'Rc', l: 'Δ: R_ca (Ω)', v: 90 }, { k: 'Y1', l: 'Y: R_a (Ω)', v: 10 }, { k: 'Y2', l: 'Y: R_b (Ω)', v: 20 }, { k: 'Y3', l: 'Y: R_c (Ω)', v: 30 }],
    out: function (p) {
      var S = p.Ra + p.Rb + p.Rc, ya = p.Ra * p.Rc / S, yb = p.Ra * p.Rb / S, yc = p.Rb * p.Rc / S;
      var N = p.Y1 * p.Y2 + p.Y2 * p.Y3 + p.Y3 * p.Y1;
      return '<p><b>Δ → Y</b>: each star arm = (product of the two adjacent Δ sides) / (sum of all three).<br>R_a = R_ab·R_ca/ΣR = ' + f(ya) + ' Ω, R_b = R_ab·R_bc/ΣR = ' + f(yb) + ' Ω, R_c = R_bc·R_ca/ΣR = ' + f(yc) + ' Ω.</p>' +
        '<p><b>Y → Δ</b>: each Δ side = (sum of pairwise products) / (the opposite star arm).<br>R_ab = N/R_c = ' + f(N / p.Y3) + ' Ω, R_bc = N/R_a = ' + f(N / p.Y1) + ' Ω, R_ca = N/R_b = ' + f(N / p.Y2) + ' Ω, where N = ' + f(N) + '.</p><p>Balanced case: R_Y = R_Δ/3.</p>' +
        '<svg class="fg" viewBox="0 0 320 140" width="320"><path class="w" d="M40 120L100 20L160 120Z"/>' + t(100, 14, 'a', 'middle') + t(30, 132, 'c') + t(165, 132, 'b') + '<path class="w" d="M250 70L250 20M250 70L200 120M250 70L300 120"/>' + t(250, 14, 'a', 'middle') + t(190, 132, 'c') + t(305, 132, 'b') + t(100, 80, 'Δ', 'middle') + t(262, 75, 'Y') + '</svg>';
    },
    tasks: ['Enter equal Δ sides of 30 Ω. Each star arm should come out as 10 Ω.', 'Convert Δ → Y, type the results into the Y boxes and convert back. You should recover the original Δ.']
  });

  VZ.add('phasor', {
    type: 'plot', anim: true, title: 'Phasors: rotating vectors and their sinusoids (v = v₁ + v₂)',
    params: [{ k: 'A1', l: 'A₁', min: 0, max: 2, st: 0.05, v: 1 }, { k: 'p1', l: 'φ₁ (°)', min: -180, max: 180, st: 1, v: 0 }, { k: 'A2', l: 'A₂', min: 0, max: 2, st: 0.05, v: 0.8 }, { k: 'p2', l: 'φ₂ (°)', min: -180, max: 180, st: 1, v: 90 }, { k: 'sp', l: 'speed', min: 0.05, max: 1, st: 0.05, v: 0.25 }],
    panels: [{ xr: [-3, 3], yr: [-3, 3], eq: true, h: 260, draw: function (P, p) {
      var w = 2 * Math.PI * p.sp * p.t, a1 = w + p.p1 * Math.PI / 180, a2 = w + p.p2 * Math.PI / 180;
      var x1 = p.A1 * Math.cos(a1), y1 = p.A1 * Math.sin(a1), x2 = p.A2 * Math.cos(a2), y2 = p.A2 * Math.sin(a2);
      P.circle(0, 0, Math.hypot(x1 + x2, y1 + y2), P.mute, { dash: true });
      P.arrow(0, 0, x1, y1, C[0], { label: 'V₁' }); P.arrow(x1, y1, x1 + x2, y1 + y2, C[2], { label: 'V₂' }); P.arrow(0, 0, x1 + x2, y1 + y2, C[1], { w: 2.6, label: 'V' });
    } }, { xr: [0, 4], yr: [-3, 3], xl: 'cycles', h: 260, draw: function (P, p) {
      var ph = 2 * Math.PI * p.sp * p.t;
      P.fn(function (c) { return p.A1 * Math.sin(2 * Math.PI * c - ph + Math.PI / 2 * 0 + p.p1 * Math.PI / 180 + ph * 0); }, C[0], { w: 1.5 });
      P.fn(function (c) { return p.A2 * Math.sin(2 * Math.PI * c + p.p2 * Math.PI / 180 - ph); }, C[2], { w: 1.5 });
      P.fn(function (c) { return p.A1 * Math.sin(2 * Math.PI * c + p.p1 * Math.PI / 180 - ph) + p.A2 * Math.sin(2 * Math.PI * c + p.p2 * Math.PI / 180 - ph); }, C[1], { w: 2.6 });
    } }],
    info: function (p) { var re = p.A1 * Math.cos(p.p1 * Math.PI / 180) + p.A2 * Math.cos(p.p2 * Math.PI / 180), im = p.A1 * Math.sin(p.p1 * Math.PI / 180) + p.A2 * Math.sin(p.p2 * Math.PI / 180); return 'Phasor sum V = ' + f(re) + ' + j' + f(im) + ' = <b>' + f(Math.hypot(re, im)) + '∠' + VZ.deg(Math.atan2(im, re)) + '</b>. Adding sinusoids of the same frequency is just vector addition of their phasors. Amplitudes add directly only when φ₁ = φ₂.'; },
    tasks: ['Set φ₂ − φ₁ = 180° with A₁ = A₂. The sum vanishes (destructive interference).', 'Set φ₂ = 90° with A₁ = A₂ = 1. The resultant is √2∠45°.']
  });

  VZ.add('rlcac', {
    type: 'plot', title: 'Series RLC in AC: impedance, phasor diagram and resonance',
    params: [{ k: 'R', l: 'R (Ω)', min: 1, max: 200, st: 1, v: 20 }, { k: 'L', l: 'L (mH)', min: 1, max: 100, st: 1, v: 10 }, { k: 'Cu', l: 'C (µF)', min: 0.1, max: 50, st: 0.1, v: 10 }, { k: 'fr', l: 'f (Hz)', min: 50, max: 2000, st: 5, v: 400 }, { k: 'V', l: 'V (rms)', min: 1, max: 50, st: 1, v: 10 }],
    panels: [{ xr: [50, 2000], yr: function (p) { return [0, p.V / p.R * 1.15]; }, xl: 'f (Hz)', yl: '|I| (A)', draw: function (P, p) {
      var L = p.L / 1e3, Cc = p.Cu / 1e6, I = function (fr) { var w = 2 * Math.PI * fr; return p.V / Math.hypot(p.R, w * L - 1 / (w * Cc)); };
      P.fn(I, C[0], { w: 2.4, n: 800 }); var f0 = 1 / (2 * Math.PI * Math.sqrt(L * Cc)); P.vline(f0, C[2], 'f₀'); P.pts([[p.fr, I(p.fr)]], C[1], 6);
      P.hline(p.V / p.R / Math.SQRT2, C[3], '0.707 I_max');
    } }, { xr: [-2, 2], yr: [-2, 2], eq: true, h: 230, draw: function (P, p) {
      var L = p.L / 1e3, Cc = p.Cu / 1e6, w = 2 * Math.PI * p.fr, X = w * L - 1 / (w * Cc), Z = Math.hypot(p.R, X), I = p.V / Z, VR = I * p.R, VL = I * w * L, VC = I / (w * Cc), s = 1.6 / Math.max(VR, VL, VC, p.V);
      P.arrow(0, 0, 1.2, 0, P.mute, { label: 'I (ref)' }); P.arrow(0, 0, VR * s, 0, C[0], { label: 'V_R' }); P.arrow(VR * s, 0, VR * s, VL * s, C[2], { label: 'V_L' }); P.arrow(VR * s, VL * s, VR * s, (VL - VC) * s, C[3], { label: 'V_C' }); P.arrow(0, 0, VR * s, (VL - VC) * s, C[1], { w: 2.6, label: 'V' });
    } }],
    info: function (p) { var L = p.L / 1e3, Cc = p.Cu / 1e6, w = 2 * Math.PI * p.fr, X = w * L - 1 / (w * Cc), Z = Math.hypot(p.R, X), f0 = 1 / (2 * Math.PI * Math.sqrt(L * Cc)), Q = Math.sqrt(L / Cc) / p.R;
      return '<b>Z</b> = R + j(ωL − 1/ωC) = ' + f(p.R) + (X >= 0 ? ' + j' : ' − j') + f(Math.abs(X)) + ' = ' + f(Z) + '∠' + VZ.deg(Math.atan2(X, p.R)) + ' Ω (' + (X > 0 ? 'inductive, I lags V' : X < 0 ? 'capacitive, I leads V' : 'resistive') + ') · <b>f₀</b> = 1/(2π√LC) = ' + f(f0) + ' Hz · <b>Q</b> = (1/R)√(L/C) = ' + f(Q) + ' · bandwidth = f₀/Q = ' + f(f0 / Q) + ' Hz · at resonance V_L = V_C = Q·V = ' + f(Q * p.V) + ' V (voltage magnification).'; },
    tasks: ['Tune f to f₀. V_L and V_C cancel and V = V_R.', 'Reduce R to raise Q. The resonance peak becomes sharp and narrow.']
  });

  VZ.add('acpower', {
    type: 'plot', title: 'AC power: instantaneous p(t), power triangle and power factor',
    params: [{ k: 'V', l: 'V (rms)', min: 10, max: 240, st: 1, v: 230 }, { k: 'I', l: 'I (rms)', min: 0.5, max: 20, st: 0.5, v: 5 }, { k: 'th', l: 'θ = ∠V − ∠I (°)', min: -90, max: 90, st: 1, v: 37 }],
    panels: [{ xr: [0, 2], yr: function (p) { var m = Math.SQRT2 * p.V * Math.SQRT2 * p.I; return [-m * 0.7, m * 1.15]; }, xl: 'cycles', draw: function (P, p) {
      var Vm = p.V * Math.SQRT2, Im = p.I * Math.SQRT2, th = p.th * Math.PI / 180, s = (Vm * Im) / Vm * 0.9;
      P.fn(function (c) { return Vm * Math.sin(2 * Math.PI * c) * s / Vm * 0 + Vm * Im * 0.4 * Math.sin(2 * Math.PI * c) / Vm * Vm / Vm; }, C[0], { w: 1.3 });
      P.fn(function (c) { return Vm * Im * 0.4 * Math.sin(2 * Math.PI * c - th) / Im * Im / Im; }, C[2], { w: 1.3 });
      P.fn(function (c) { return Vm * Math.sin(2 * Math.PI * c) * Im * Math.sin(2 * Math.PI * c - th); }, C[1], { w: 2.4, fill: C[1] });
      P.hline(p.V * p.I * Math.cos(th), C[3], 'P (average)');
    } }],
    info: function (p) { var th = p.th * Math.PI / 180, S = p.V * p.I, P_ = S * Math.cos(th), Q = S * Math.sin(th); return '<b>S</b> = V·I = ' + eng(S, 'VA') + ' · <b>P</b> = S cos θ = ' + eng(P_, 'W') + ' · <b>Q</b> = S sin θ = ' + eng(Q, 'VAR') + ' · <b>pf</b> = cos θ = ' + Math.cos(th).toFixed(3) + (th > 0 ? ' lagging (inductive load)' : th < 0 ? ' leading (capacitive load)' : ' (unity)') + '. Capacitor needed to raise pf to 1: Q_C = ' + eng(Math.abs(Q), 'VAR') + '. The red p(t) pulses at twice the line frequency; its mean is P. Blue is v (scaled) and green is i (scaled).'; },
    tasks: ['Set θ = 90°. The average power is zero: energy only sloshes between source and load.', 'Set θ = 0. p(t) never goes negative.']
  });

  VZ.add('rc', {
    type: 'plot', title: 'First-order transient: x(t) = x(∞) + [x(0⁺) − x(∞)] e^(−t/τ)',
    params: [{ k: 'kind', l: 'circuit', opts: ['RC (τ = RC)', 'RL (τ = L/R)'], v: 0 }, { k: 'R', l: 'R (kΩ)', min: 0.1, max: 10, st: 0.1, v: 2 }, { k: 'X', l: 'C (µF) or L (H)', min: 0.1, max: 10, st: 0.1, v: 1 }, { k: 'x0', l: 'x(0⁺)', min: -10, max: 10, st: 0.5, v: 0 }, { k: 'xf', l: 'x(∞)', min: -10, max: 10, st: 0.5, v: 8 }],
    panels: [{ xr: function (p) { return [0, 6 * tau(p) * 1e3]; }, yr: [-11, 11], xl: 't (ms)', yl: 'x(t)', draw: function (P, p) {
      var T = tau(p) * 1e3; P.fn(function (t) { return p.xf + (p.x0 - p.xf) * Math.exp(-t / T); }, C[0], { w: 2.6 });
      P.hline(p.xf, C[2], 'x(∞)'); for (var k = 1; k <= 5; k++) P.vline(k * T, P.mute, k + 'τ');
      P.line([[0, p.x0], [T, p.xf]], C[1], { w: 1.2, dash: true });
    } }],
    info: function (p) { var T = tau(p); return '<b>τ</b> = ' + eng(T, 's') + ' · after 1τ the response has covered 63.2% of the change, after 3τ 95%, after 5τ 99.3% · the initial tangent (red) reaches the final value at t = τ · time to reach 50% = τ ln 2 = ' + eng(T * Math.LN2, 's') + (p.kind === 0 ? ' · capacitor voltage is continuous: v_C(0⁺) = v_C(0⁻); at t = ∞ a capacitor acts as an open circuit.' : ' · inductor current is continuous: i_L(0⁺) = i_L(0⁻); at t = ∞ an inductor acts as a short circuit.'); },
    tasks: ['Read off the value at t = τ. It is x(∞) + 0.368 × (x(0⁺) − x(∞)).', 'Double R for the RC case: τ doubles. For the RL case τ halves (τ = L/R).']
  });
  function tau(p) { return p.kind === 0 ? p.R * 1e3 * p.X * 1e-6 : p.X / (p.R * 1e3) * 1e3 * 1e-3 * 1e3 / 1e3; }

  VZ.add('rlc2', {
    type: 'plot', title: 'Second-order step response: ζ and ωₙ decide everything',
    params: [{ k: 'z', l: 'ζ', min: 0.05, max: 2, st: 0.01, v: 0.4 }, { k: 'wn', l: 'ωₙ (rad/s)', min: 0.5, max: 10, st: 0.1, v: 3 }],
    panels: [{ xr: [0, 10], yr: [0, 2], xl: 't (s)', yl: 'c(t)', draw: function (P, p, M) {
      var r = M.stepTF([p.wn * p.wn], [1, 2 * p.z * p.wn, p.wn * p.wn], 10, 800); P.line(r, C[0], { w: 2.6 });
      P.hline(1, P.mute); P.hline(1.02, C[3], '', true); P.hline(0.98, C[3], '', true);
      if (p.z < 1) { var wd = p.wn * Math.sqrt(1 - p.z * p.z), tp = Math.PI / wd, mp = Math.exp(-p.z * Math.PI / Math.sqrt(1 - p.z * p.z)); P.pts([[tp, 1 + mp]], C[1], 5); P.vline(4 / (p.z * p.wn), C[2], 'tₛ (2%)'); }
    } }, { xr: [-12, 2], yr: [-10, 10], eq: true, xl: 'σ', yl: 'jω', h: 230, draw: function (P, p) {
      var D = p.z * p.z - 1, a = -p.z * p.wn; var R = D >= 0 ? [[a + p.wn * Math.sqrt(D), 0], [a - p.wn * Math.sqrt(D), 0]] : [[a, p.wn * Math.sqrt(-D)], [a, -p.wn * Math.sqrt(-D)]];
      P.circle(0, 0, p.wn, P.mute, { dash: true }); if (p.z < 1) { P.line([[0, 0], R[0]], C[3], { w: 1, dash: true }); P.line([[0, 0], R[1]], C[3], { w: 1, dash: true }); } P.cross(R, C[1], 7);
    } }],
    info: function (p) { if (p.z >= 1) return 'ζ ≥ 1: real poles, no overshoot. Rise is slower as ζ grows. Poles: ' + (p.z === 1 ? 'repeated at −ωₙ' : 'two real poles') + '.';
      var wd = p.wn * Math.sqrt(1 - p.z * p.z), mp = Math.exp(-p.z * Math.PI / Math.sqrt(1 - p.z * p.z)); return '<b>M_p</b> = e^(−ζπ/√(1−ζ²)) = ' + (mp * 100).toFixed(1) + '% · <b>t_p</b> = π/ω_d = ' + f(Math.PI / wd) + ' s · <b>t_r</b> = (π − cos⁻¹ζ)/ω_d = ' + f((Math.PI - Math.acos(p.z)) / wd) + ' s · <b>tₛ</b> ≈ 4/(ζωₙ) = ' + f(4 / (p.z * p.wn)) + ' s (2%) · ω_d = ' + f(wd) + ' rad/s · the poles lie at angle cos⁻¹ζ = ' + VZ.deg(Math.acos(p.z)) + ' from the negative real axis.'; },
    tasks: ['Keep ζ fixed and change ωₙ. The overshoot stays the same while the response speeds up or slows down.', 'Find the ζ that gives 16% overshoot. The answer is 0.5, with poles at 60°.']
  });

  VZ.add('polezero', {
    type: 'plot', title: 'Pole locations → impulse response (s-plane)',
    params: [{ k: 's', l: 'pole real part σ', min: -3, max: 1, st: 0.05, v: -0.5 }, { k: 'w', l: 'pole imag ±ω', min: 0, max: 6, st: 0.05, v: 3 }, { k: 'z', l: 'zero at s = −z', min: 0, max: 5, st: 0.05, v: 0 }, { k: 'uz', l: 'include zero', chk: true, v: 0 }],
    panels: [{ xr: [-4, 2], yr: [-7, 7], eq: true, xl: 'σ', yl: 'jω', h: 260, draw: function (P, p) { P.area([[0, -20], [10, -20], [10, 20], [0, 20]], C[1], 0.08); P.cross(p.w > 0 ? [[p.s, p.w], [p.s, -p.w]] : [[p.s, 0]], C[1], 7); if (p.uz) P.ring([[-p.z, 0]], C[0], 6); P.text(0.3, 6, 'unstable (RHP)', C[1]); } },
      { xr: [0, 10], yr: [-2, 2], xl: 't (s)', yl: 'h(t)', h: 260, draw: function (P, p, M) {
        var den = p.w > 0 ? [1, -2 * p.s, p.s * p.s + p.w * p.w] : [1, -p.s], num = p.uz ? [1, p.z] : [p.w > 0 ? Math.max(p.w, 1) : 1];
        if (!p.uz && p.w > 0) num = [p.w];
        var r = M.stepTF(num, M.padd(den, [0]).slice(0), 10, 800); /* step of N/(D·s)?? use impulse via derivative of step */
        var st = M.stepTF(num, den, 10, 800), h = []; for (var i = 1; i < st.length; i++) h.push([st[i][0], (st[i][1] - st[i - 1][1]) / (st[i][0] - st[i - 1][0])]);
        var mx = 0; h.forEach(function (q) { if (q[0] < 10) mx = Math.max(mx, Math.abs(q[1])); }); var sc = mx > 1.8 ? 1.8 / mx : 1; P.line(h.map(function (q) { return [q[0], q[1] * sc]; }), C[0], { w: 2.4 }); void r;
      } }],
    info: function (p) { var st = p.s < -1e-9 ? 'stable: response decays as e^(' + f(p.s) + 't)' : Math.abs(p.s) < 1e-9 ? 'marginally stable: poles on the jω-axis give ' + (p.w > 0 ? 'sustained oscillation' : 'a constant (step-like) impulse response') : 'unstable: response grows as e^(' + f(p.s) + 't)'; return st + (p.w > 0 ? ' · oscillation frequency ω = ' + f(p.w) + ' rad/s' : '') + ' · time constant 1/|σ| = ' + (p.s ? f(1 / Math.abs(p.s)) + ' s' : '∞') + '. Zeros do not affect stability; they change the shape and size of the response.'; },
    tasks: ['Move σ to 0. The oscillation neither grows nor decays.', 'Push the poles further left. The response dies out faster.']
  });

  VZ.add('twoport', {
    type: 'form', title: 'Two-port parameter converter (from Z-parameters)',
    inputs: [{ k: 'z11', l: 'z₁₁ (Ω)', v: 10 }, { k: 'z12', l: 'z₁₂ (Ω)', v: 4 }, { k: 'z21', l: 'z₂₁ (Ω)', v: 4 }, { k: 'z22', l: 'z₂₂ (Ω)', v: 8 }],
    out: function (p) {
      var dz = p.z11 * p.z22 - p.z12 * p.z21, Y = [p.z22 / dz, -p.z12 / dz, -p.z21 / dz, p.z11 / dz], A = [p.z11 / p.z21, dz / p.z21, 1 / p.z21, p.z22 / p.z21], H = [dz / p.z22, p.z12 / p.z22, -p.z21 / p.z22, 1 / p.z22];
      function m(a, n) { return '<td><b>' + n + '</b><br>[' + f(a[0]) + ', ' + f(a[1]) + ';<br> ' + f(a[2]) + ', ' + f(a[3]) + ']</td>'; }
      return '<table class="vz-tab"><tr>' + m([p.z11, p.z12, p.z21, p.z22], 'Z (Ω)') + m(Y, 'Y (S)') + m(A, 'ABCD') + m(H, 'h') + '</tr></table><p>Δz = ' + f(dz) + ' · <b>reciprocal</b> (z₁₂ = z₂₁, AD − BC = 1, h₁₂ = −h₂₁): ' + (Math.abs(p.z12 - p.z21) < 1e-9 ? 'yes' : 'no') + ' (AD − BC = ' + f(A[0] * A[3] - A[1] * A[2]) + ') · <b>symmetric</b> (z₁₁ = z₂₂, A = D): ' + (Math.abs(p.z11 - p.z22) < 1e-9 && Math.abs(p.z12 - p.z21) < 1e-9 ? 'yes' : 'no') + '. A T-network with arms z₁₁−z₁₂, z₂₂−z₁₂ and shunt z₁₂ has these Z-parameters (when reciprocal).</p>';
    },
    tasks: ['Make z₁₁ = z₂₂. Then A = D, and the network looks the same from either side.', 'Cascade two identical networks by squaring the ABCD matrix by hand.']
  });

  VZ.add('topology', {
    type: 'form', title: 'Network topology counter',
    inputs: [{ k: 'n', l: 'nodes n', v: 4 }, { k: 'b', l: 'branches b', v: 6 }],
    out: function (p) {
      var n = Math.round(p.n), b = Math.round(p.b); if (b < n - 1) return '<p class="bad">A connected graph needs at least n − 1 branches.</p>';
      var kn = n * (n - 1) / 2; return '<table class="vz-tab"><tr><td>Twigs (tree branches)</td><td>n − 1 = ' + (n - 1) + '</td></tr><tr><td>Links (chords)</td><td>b − n + 1 = ' + (b - n + 1) + '</td></tr><tr><td>Independent KCL equations (node / cut-set)</td><td>' + (n - 1) + '</td></tr><tr><td>Independent KVL equations (mesh / tie-set)</td><td>' + (b - n + 1) + '</td></tr><tr><td>Fundamental cut-set matrix</td><td>' + (n - 1) + ' × ' + b + '</td></tr><tr><td>Fundamental tie-set matrix</td><td>' + (b - n + 1) + ' × ' + b + '</td></tr><tr><td>Reduced incidence matrix A</td><td>' + (n - 1) + ' × ' + b + '; number of trees = det(A·Aᵀ)</td></tr>' + (b === kn ? '<tr><td>This is the complete graph K' + n + '</td><td>number of trees = n^(n−2) = ' + Math.pow(n, n - 2) + ' (Cayley)</td></tr>' : '<tr><td>Complete graph on n nodes would have</td><td>' + kn + ' branches and ' + Math.pow(n, n - 2) + ' trees</td></tr>') + '</table>';
    },
    tasks: ['Set n = 4 and b = 6 (K₄). It has 16 trees.', 'A planar graph has b − n + 1 meshes. Check this on a circuit you know.']
  });

  var SIG = [function (t) { return t >= 0 && t <= 1 ? 1 : 0; }, function (t) { return t >= 0 && t <= 2 ? (t <= 1 ? t : 2 - t) : 0; }, function (t) { return t >= 0 && t <= 2 ? t / 2 : 0; }, function (t) { return t >= 0 ? Math.exp(-t) : 0; }];
  VZ.add('sigops', {
    type: 'plot', title: 'Signal operations: y(t) = A·x(a·t + b)',
    lead: 'Rule: shift first, then scale. For x(a·t + b) the point x(τ) moves to t = (τ − b)/a.',
    params: [{ k: 's', l: 'x(t)', opts: ['rectangular pulse 0..1', 'triangle 0..2', 'ramp 0..2', 'e^(−t)u(t)'], v: 2 }, { k: 'a', l: 'a (scale; negative = reversal)', min: -3, max: 3, st: 0.1, v: -2 }, { k: 'b', l: 'b (shift)', min: -4, max: 4, st: 0.1, v: 1 }, { k: 'A', l: 'A', min: -2, max: 2, st: 0.1, v: 1 }, { k: 'eo', l: 'show even/odd parts of x', chk: true, v: 0 }],
    panels: [{ xr: [-5, 5], yr: [-2.2, 2.2], xl: 't', draw: function (P, p) {
      var x = SIG[p.s]; P.fn(x, C[0], { w: 1.8, n: 1000, label: 'x(t)' });
      if (Math.abs(p.a) > 1e-3) P.fn(function (t) { return p.A * x(p.a * t + p.b); }, C[1], { w: 2.6, n: 1000, label: 'y(t)' });
      if (p.eo) { P.fn(function (t) { return (x(t) + x(-t)) / 2; }, C[2], { w: 1.4, dash: true, n: 1000, label: 'even' }); P.fn(function (t) { return (x(t) - x(-t)) / 2; }, C[3], { w: 1.4, dash: true, n: 1000, label: 'odd' }); }
    } }],
    info: function (p) { return 'y(t) = ' + f(p.A) + '·x(' + f(p.a) + 't ' + (p.b >= 0 ? '+ ' : '− ') + f(Math.abs(p.b)) + '). x(0) appears at t = ' + f(-p.b / p.a) + '. |a| > 1 compresses, |a| < 1 expands, a < 0 reverses time. Energy scales by A²/|a|.'; },
    tasks: ['Find y(t) = x(−2t + 1) by hand first, then check your sketch here.', 'Turn on even/odd parts. Their sum equals x(t), and the even part is symmetric about t = 0.']
  });

  var CX = [function (t) { return t >= 0 && t <= 1 ? 1 : 0; }, function (t) { return t >= 0 ? Math.exp(-t) : 0; }, function (t) { return t >= 0 && t <= 2 ? 1 - t / 2 : 0; }];
  VZ.add('conv', {
    type: 'plot', title: 'Convolution y(t) = ∫ x(τ) h(t − τ) dτ: flip, shift, multiply, integrate',
    params: [{ k: 'x', l: 'x(τ)', opts: ['rect 0..1', 'e^(−τ)u(τ)', 'triangle 0..2'], v: 0 }, { k: 'h', l: 'h(τ)', opts: ['rect 0..T', 'e^(−τ/T)u(τ)', 'triangle 0..2T'], v: 0 }, { k: 'T', l: 'T', min: 0.5, max: 3, st: 0.1, v: 2 }, { k: 'tt', l: 'shift t', min: -2, max: 6, st: 0.02, v: 1.5 }],
    panels: [{ xr: [-3, 7], yr: [-0.2, 1.3], xl: 'τ', h: 220, draw: function (P, p) {
      var x = CX[p.x], H = hfun(p); P.fn(x, C[0], { w: 2, n: 1000, label: 'x(τ)' }); P.fn(function (u) { return H(p.tt - u); }, C[1], { w: 2, n: 1000, label: 'h(t−τ)' });
      P.fn(function (u) { return x(u) * H(p.tt - u); }, C[3], { w: 1, n: 1000, fill: C[3] }); P.vline(p.tt, C[1], 't');
    } }, { xr: [-3, 7], yr: function (p) { return [-0.1, Math.max(0.5, ymax(p) * 1.2)]; }, xl: 't', yl: 'y(t)', h: 200, draw: function (P, p) {
      var Y = function (t) { return yat(p, t); }; P.fn(Y, C[2], { w: 2.4, n: 300 }); P.pts([[p.tt, Y(p.tt)]], C[1], 5);
    } }],
    info: function (p) { return 'y(' + p.tt.toFixed(2) + ') = area of the shaded product = <b>' + f(yat(p, p.tt), 4) + '</b>. Width of y = width of x + width of h (for finite signals). Its start time is the sum of the start times.'; },
    tasks: ['With rect ⊛ rect and T = 1, the output is a triangle. With T = 2 it becomes a trapezoid.', 'With e^(−τ) ⊛ rect, y(t) rises like a charging capacitor while the pulse overlaps it.']
  });
  function hfun(p) { var T = p.T; return [function (t) { return t >= 0 && t <= T ? 1 : 0; }, function (t) { return t >= 0 ? Math.exp(-t / T) : 0; }, function (t) { return t >= 0 && t <= 2 * T ? 1 - t / (2 * T) : 0; }][p.h]; }
  function yat(p, t) { var x = CX[p.x], H = hfun(p), s = 0, N = 400, a = -1, b = 8, d = (b - a) / N; for (var i = 0; i < N; i++) { var u = a + (i + 0.5) * d; s += x(u) * H(t - u) * d; } return s; }
  function ymax(p) { var m = 0; for (var t = -2; t < 7; t += 0.1) m = Math.max(m, yat(p, t)); return m; }

  VZ.add('fourier', {
    type: 'plot', title: 'Fourier series synthesis: add harmonics one at a time',
    params: [{ k: 'w', l: 'waveform', opts: ['square (odd harmonics, 4/(nπ))', 'triangle (odd, 8/(n²π²))', 'sawtooth (all, 2/(nπ))', 'half-wave rectified sine'], v: 0 }, { k: 'N', l: 'harmonics N', min: 1, max: 51, st: 1, v: 5 }],
    panels: [{ xr: [-1, 1], yr: [-1.5, 1.5], xl: 't / T₀', h: 240, draw: function (P, p) { P.fn(function (t) { return ideal(p.w, t); }, P.mute, { w: 1.2, n: 1000, dash: true }); P.fn(function (t) { return synth(p, t); }, C[0], { w: 2.2, n: 1200 }); } },
      { xr: [0, 22], yr: function (p) { return [0, p.w === 3 ? 0.7 : 1.4]; }, xl: 'harmonic n', yl: '|cₙ| (amplitude)', h: 200, draw: function (P, p) { var pts = []; for (var n = 0; n <= 21; n++) pts.push([n, Math.abs(coef(p.w, n))]); P.bars(pts, pts.map(function (q) { return q[0] <= p.N ? C[0] : '#bbb'; }), 0.5); } }],
    info: function (p) { var tot = [1, 1 / 3, 1 / 3, 0.25][p.w], s = coef(p.w, 0) * coef(p.w, 0); for (var n = 1; n <= p.N; n++) s += coef(p.w, n) * coef(p.w, n) / 2; return 'Power captured by DC + the first ' + Math.round(p.N) + ' harmonics: <b>' + Math.min(100, 100 * s / tot).toFixed(2) + '%</b> (Parseval). ' + (p.w === 0 ? 'Near each jump the partial sum overshoots by about 9% however large N gets (Gibbs phenomenon).' : p.w === 1 ? 'Coefficients fall as 1/n², so a few terms already look perfect (continuous waveform).' : p.w === 2 ? 'The sawtooth has a jump, so its coefficients fall as 1/n and Gibbs ripple appears.' : 'Half-wave rectified: DC = 1/π, fundamental amplitude = 1/2, then even harmonics only.') + ' Symmetry rules: even function → cosine terms only; odd function → sine terms only; half-wave symmetry → odd harmonics only.'; },
    tasks: ['Raise N for the square wave. The overshoot near each jump narrows but never shrinks below about 9%.', 'Check that the triangle wave has about 99.9% of its power by N = 3.']
  });
  function ideal(w, t) { t = ((t % 1) + 1.5) % 1 - 0.5; if (w === 0) return t >= 0 ? 1 : -1; if (w === 1) return 1 - 4 * Math.abs(t); if (w === 2) return 2 * t; return t >= 0 ? Math.sin(2 * Math.PI * t) : 0; }
  function coef(w, n) { if (w === 0) return n % 2 ? 4 / (n * Math.PI) : 0; if (w === 1) return n % 2 ? 8 / (n * n * Math.PI * Math.PI) : 0; if (w === 2) return n ? 2 / (n * Math.PI) : 0; if (n === 0) return 1 / Math.PI; if (n === 1) return 0.5; return n % 2 ? 0 : 2 / (Math.PI * (n * n - 1)); }
  function synth(p, t) { var s = p.w === 3 ? 1 / Math.PI : 0; for (var n = 1; n <= p.N; n++) { var c = coef(p.w, n); if (!c) continue; if (p.w === 0) s += c * Math.sin(2 * Math.PI * n * t); else if (p.w === 1) s += c * Math.cos(2 * Math.PI * n * t); else if (p.w === 2) s += c * Math.pow(-1, n + 1) * Math.sin(2 * Math.PI * n * t); else s += n === 1 ? 0.5 * Math.sin(2 * Math.PI * t) : -c * Math.cos(2 * Math.PI * n * t); } return s; }

  VZ.add('ctft', {
    type: 'plot', title: 'Fourier transform pairs: narrow in time ⇔ wide in frequency',
    params: [{ k: 's', l: 'signal', opts: ['rect of width T', 'Gaussian e^(−πt²/T²)', 'e^(−t/T)u(t)', 'triangle of half-width T'], v: 0 }, { k: 'T', l: 'T', min: 0.2, max: 3, st: 0.05, v: 1 }],
    panels: [{ xr: [-4, 4], yr: [-0.2, 1.3], xl: 't', yl: 'x(t)', h: 200, draw: function (P, p) { var T = p.T; P.fn([function (t) { return Math.abs(t) <= T / 2 ? 1 : 0; }, function (t) { return Math.exp(-Math.PI * t * t / (T * T)); }, function (t) { return t >= 0 ? Math.exp(-t / T) : 0; }, function (t) { return Math.abs(t) <= T ? 1 - Math.abs(t) / T : 0; }][p.s], C[0], { w: 2.4, n: 1000 }); } },
      { xr: [-6, 6], yr: function (p) { return [p.s === 0 ? -0.3 * p.T : 0, p.T * 1.15]; }, xl: 'f (Hz)', yl: 'X(f)', h: 220, draw: function (P, p, M) { var T = p.T; P.fn([function (f) { return T * M.sinc(f * T); }, function (f) { return T * Math.exp(-Math.PI * f * f * T * T); }, function (f) { return T / Math.sqrt(1 + Math.pow(2 * Math.PI * f * T, 2)); }, function (f) { return T * Math.pow(M.sinc(f * T), 2); }][p.s], C[1], { w: 2.4, n: 1200 }); if (p.s === 0 || p.s === 3) { P.vline(1 / T, C[2], '1/T'); P.vline(-1 / T, C[2]); } } }],
    info: function (p) { return ['rect(t/T) ⇔ T·sinc(fT): first nulls at f = ±1/T = ±' + f(1 / p.T) + ' Hz. Halving T doubles the bandwidth. X(0) = area of x(t) = T.', 'The Gaussian is its own transform shape: T e^(−πf²T²). It has the minimum time–bandwidth product.', 'e^(−t/T)u(t) ⇔ T/(1 + j2πfT). |X| is shown; 3-dB bandwidth = 1/(2πT) = ' + f(1 / (2 * Math.PI * p.T)) + ' Hz.', 'triangle = rect ⊛ rect ⇔ T·sinc²(fT): convolution in time is multiplication in frequency.'][p.s]; },
    tasks: ['Shrink T towards 0.2. The pulse approaches an impulse and its spectrum flattens.', 'Compare the rect and the triangle. The smoother signal (triangle) has side-lobes that fall off faster.']
  });

  VZ.add('bode', {
    type: 'plot', title: 'Bode plot: G(s) = K (1 + s/z) / [sᴺ (1 + s/p₁)(1 + s/p₂)]',
    params: [{ k: 'K', l: 'K', min: 0.1, max: 1000, log: true, v: 10 }, { k: 'N', l: 'poles at origin N', min: 0, max: 2, st: 1, v: 1 }, { k: 'p1', l: 'p₁ (rad/s)', min: 0.1, max: 1000, log: true, v: 2 }, { k: 'p2', l: 'p₂ (rad/s)', min: 0.1, max: 1000, log: true, v: 50 }, { k: 'uz', l: 'use zero', chk: true, v: 0 }, { k: 'z', l: 'zero z (rad/s)', min: 0.1, max: 1000, log: true, v: 5 }],
    panels: [{ xr: [0.01, 1e4], logx: true, yr: [-100, 80], xl: 'ω (rad/s)', yl: '|G| (dB)', h: 230, draw: function (P, p) { P.fn(function (w) { return VZ.M.db(VZ.M.cabs(G(p, w))); }, C[0], { w: 2.4, n: 500 }); P.fn(function (w) { return asym(p, w); }, C[3], { w: 1.2, dash: true, n: 500 }); P.hline(0, P.mute); var m = margins(p); if (m.wgc) P.vline(m.wgc, C[2], 'ω_gc'); } },
      { xr: [0.01, 1e4], logx: true, yr: [-270, 90], xl: 'ω (rad/s)', yl: '∠G (deg)', h: 210, draw: function (P, p) { P.fn(function (w) { return phase(p, w); }, C[1], { w: 2.4, n: 500 }); P.hline(-180, P.mute); var m = margins(p); if (m.wpc) P.vline(m.wpc, C[3], 'ω_pc'); } }],
    info: function (p) { var m = margins(p); return 'Low-frequency slope = −20N dB/dec = ' + (-20 * p.N) + ' dB/dec. Each pole adds −20 dB/dec and −90° in total (−45° at its corner); a zero adds the opposite. <b>Gain crossover</b> ω_gc = ' + (m.wgc ? f(m.wgc) + ' rad/s, <b>PM</b> = ' + f(m.pm) + '°' : 'none') + ' · <b>phase crossover</b> ω_pc = ' + (m.wpc ? f(m.wpc) + ' rad/s, <b>GM</b> = ' + f(m.gm) + ' dB' : 'none (GM = ∞)') + ' · closed loop ' + ((m.pm > 0 || !m.wgc) && (m.gm > 0 || !m.wpc) ? 'is <b>stable</b>' : 'is <b>unstable</b>') + ' (minimum-phase rule).'; },
    tasks: ['With N = 1, raise K. The magnitude curve shifts up and the phase margin shrinks.', 'Enable the zero and place it near ω_gc. Its phase lead improves the margin (lead compensation).', 'Set N = 2 without the zero. The phase starts at −180°, so the loop cannot be stable.']
  });
  function G(p, w) { var s = [0, w], num = p.uz ? M.cadd([1, 0], M.cdiv(s, [p.z, 0])) : [1, 0], den = M.cmul(M.cadd([1, 0], M.cdiv(s, [p.p1, 0])), M.cadd([1, 0], M.cdiv(s, [p.p2, 0]))); for (var i = 0; i < p.N; i++) den = M.cmul(den, s); return M.cmul([p.K, 0], M.cdiv(num, den)); }
  function phase(p, w) { var ph = -90 * p.N - Math.atan(w / p.p1) * 180 / Math.PI - Math.atan(w / p.p2) * 180 / Math.PI; if (p.uz) ph += Math.atan(w / p.z) * 180 / Math.PI; return ph; }
  function asym(p, w) { var d = 20 * Math.log10(p.K) - 20 * p.N * Math.log10(w); if (w > p.p1) d -= 20 * Math.log10(w / p.p1); if (w > p.p2) d -= 20 * Math.log10(w / p.p2); if (p.uz && w > p.z) d += 20 * Math.log10(w / p.z); return d; }
  function margins(p) { var r = {}, prev = null, prevP = null; for (var i = 0; i <= 3000; i++) { var w = Math.pow(10, -2 + 6 * i / 3000), mg = M.db(M.cabs(G(p, w))), ph = phase(p, w); if (prev != null && prev > 0 && mg <= 0 && !r.wgc) { r.wgc = w; r.pm = 180 + ph; } if (prevP != null && prevP > -180 && ph <= -180 && !r.wpc) { r.wpc = w; r.gm = -mg; } prev = mg; prevP = ph; } return r; }
  VZ.bodeG = G;

  VZ.add('sampling', {
    type: 'plot', title: 'Sampling and aliasing',
    params: [{ k: 'f0', l: 'signal frequency f₀ (Hz)', min: 0.5, max: 20, st: 0.1, v: 3 }, { k: 'fs', l: 'sampling rate fₛ (Hz)', min: 1, max: 40, st: 0.1, v: 10 }],
    panels: [{ xr: [0, 2], yr: [-1.3, 1.3], xl: 't (s)', h: 230, draw: function (P, p) {
      P.fn(function (t) { return Math.cos(2 * Math.PI * p.f0 * t); }, C[0], { w: 1.6, n: 1500 }); var fa = alias(p); P.fn(function (t) { return Math.cos(2 * Math.PI * fa * t); }, C[1], { w: 1.6, dash: true, n: 800 });
      var pts = []; for (var n = 0; n * (1 / p.fs) <= 2; n++) pts.push([n / p.fs, Math.cos(2 * Math.PI * p.f0 * n / p.fs)]); P.stem(pts, C[2]);
    } }, { xr: [-45, 45], yr: [0, 1.3], xl: 'f (Hz)', h: 200, draw: function (P, p) {
      for (var k = -4; k <= 4; k++) { [p.f0, -p.f0].forEach(function (fq) { P.line([[fq + k * p.fs, 0], [fq + k * p.fs, k === 0 ? 1 : 0.7]], k === 0 ? C[0] : '#999', { w: 2.4 }); }); }
      P.area([[-p.fs / 2, 0], [-p.fs / 2, 1.2], [p.fs / 2, 1.2], [p.fs / 2, 0]], C[2], 0.1); P.vline(p.fs / 2, C[2], 'fₛ/2');
    } }],
    info: function (p) { var fa = alias(p); return 'Nyquist rate = 2f₀ = ' + f(2 * p.f0) + ' Hz. ' + (p.fs > 2 * p.f0 ? '<b>No aliasing</b>: fₛ > 2f₀, so an ideal low-pass at fₛ/2 recovers the signal.' : '<b class="bad">Aliasing</b>: the samples are identical to those of a ' + f(fa) + ' Hz cosine (red dashed), i.e. |f₀ − k·fₛ| folded into [0, fₛ/2].') + ' The spectrum repeats every fₛ (grey copies).'; },
    tasks: ['Set f₀ = 3 Hz and fₛ = 4 Hz. The samples trace a 1 Hz cosine.', 'Set fₛ = 2f₀ exactly. For a cosine sampled at its peaks this works, but for a sine every sample would be 0.']
  });
  function alias(p) { var r = p.f0 % p.fs; return r > p.fs / 2 ? p.fs - r : r; }

  var SEQ = { 'δ[n]': [1], 'u[n]−u[n−4]': [1, 1, 1, 1], '[1 2 3]': [1, 2, 3], '[1 −1]': [1, -1], '(0.5)ⁿ, n=0..7': [1, 0.5, 0.25, 0.125, 0.0625, 0.03125, 0.0156, 0.0078], '[1 2 1]': [1, 2, 1] }; var SK = Object.keys(SEQ);
  VZ.add('dtconv', {
    type: 'plot', title: 'Discrete-time convolution y[n] = Σ x[k] h[n − k]',
    params: [{ k: 'x', l: 'x[n] (starts at n = 0)', opts: SK, v: 2 }, { k: 'h', l: 'h[n] (starts at n = 0)', opts: SK, v: 1 }, { k: 'n', l: 'output index n', min: 0, max: 12, st: 1, v: 2 }],
    panels: [{ xr: [-4, 13], yr: [-1.5, 3.5], xl: 'k', h: 210, draw: function (P, p) { var x = SEQ[SK[p.x]], h = SEQ[SK[p.h]], n = Math.round(p.n); P.stem(x.map(function (v, k) { return [k - 0.08, v]; }), C[0]); P.stem(h.map(function (v, k) { return [n - k + 0.08, v]; }), C[1]); P.text(-3.8, 3.1, 'blue x[k], red h[n−k]'); } },
      { xr: [-4, 13], yr: function (p) { var y = dconv(SEQ[SK[p.x]], SEQ[SK[p.h]]), m = Math.max.apply(null, y.map(Math.abs)); return [-m * 0.6 - 0.2, m * 1.2 + 0.2]; }, xl: 'n', h: 200, draw: function (P, p) { var y = dconv(SEQ[SK[p.x]], SEQ[SK[p.h]]); P.stem(y.map(function (v, k) { return [k, v]; }), C[2]); var n = Math.round(p.n); if (n < y.length) P.ring([[n, y[n]]], C[1], 8); } }],
    info: function (p) { var x = SEQ[SK[p.x]], h = SEQ[SK[p.h]], y = dconv(x, h), n = Math.round(p.n); return 'y = [' + y.map(function (v) { return +v.toFixed(4); }).join(', ') + '] · length = Lx + Lh − 1 = ' + y.length + ' · Σy = Σx · Σh = ' + f(x.reduce(function (a, b) { return a + b; }, 0) * h.reduce(function (a, b) { return a + b; }, 0)) + ' (quick check!) · y[' + n + '] = ' + f(n < y.length ? y[n] : 0); },
    tasks: ['Convolve [1 2 3] with δ[n]. The output is unchanged: δ is the identity.', 'Use the sum check Σy = Σx·Σh to verify a hand calculation in seconds.']
  });
  function dconv(x, h) { var y = new Array(x.length + h.length - 1).fill(0); for (var i = 0; i < x.length; i++) for (var j = 0; j < h.length; j++) y[i + j] += x[i] * h[j]; return y; }
  VZ.dconv = dconv;

  VZ.add('dtft', {
    type: 'plot', title: 'DTFT of simple systems over −π ≤ ω ≤ π',
    params: [{ k: 's', l: 'system', opts: ['moving average of length L', 'first-order y[n] = a·y[n−1] + x[n]', 'first difference x[n] − x[n−1]'], v: 0 }, { k: 'L', l: 'L', min: 2, max: 12, st: 1, v: 4 }, { k: 'a', l: 'a', min: -0.95, max: 0.95, st: 0.01, v: 0.8 }],
    panels: [{ xr: [-Math.PI, Math.PI], yr: function (p) { return [0, p.s === 1 ? 1 / (1 - Math.abs(p.a)) * 1.1 : p.s === 0 ? 1.15 : 2.2]; }, xl: 'ω (rad/sample)', yl: '|H(e^jω)|', h: 240, draw: function (P, p) { P.fn(function (w) { return VZ.M.cabs(H(p, w)); }, C[0], { w: 2.4, n: 800 }); P.vline(Math.PI, P.mute); P.vline(-Math.PI, P.mute); } },
      { xr: [-Math.PI, Math.PI], yr: [-Math.PI, Math.PI], xl: 'ω', yl: '∠H (rad)', h: 180, draw: function (P, p) { P.fn(function (w) { return VZ.M.carg(H(p, w)); }, C[1], { w: 2, n: 800 }); } }],
    info: function (p) { return ['Moving average: H(e^jω) = (1/L)·sin(ωL/2)/sin(ω/2)·e^(−jω(L−1)/2). It is low-pass with nulls at ω = 2πk/L and linear phase.', 'First-order: H = 1/(1 − a e^(−jω)). a > 0 gives a low-pass (peak 1/(1−a) at ω = 0); a < 0 gives a high-pass. Stable because |a| < 1.', 'First difference: |H| = 2|sin(ω/2)|, a simple high-pass that blocks DC.'][p.s] + ' The DTFT is always periodic with period 2π.'; },
    tasks: ['Raise L for the moving average. The main lobe narrows to 2π/L.', 'Flip a to a negative value and watch the filter turn into a high-pass.']
  });
  function H(p, w) { var e = M.cexp([0, -w]); if (p.s === 0) { var s = [0, 0], L = Math.round(p.L); for (var k = 0; k < L; k++) s = M.cadd(s, M.cexp([0, -w * k])); return [s[0] / L, s[1] / L]; } if (p.s === 1) return M.cdiv([1, 0], M.csub([1, 0], M.cmul([p.a, 0], e))); return M.csub([1, 0], e); }

  VZ.add('zplane', {
    type: 'plot', title: 'z-plane: poles, zeros, unit circle, frequency response and impulse response',
    params: [{ k: 'r', l: 'pole radius r', min: 0, max: 1.2, st: 0.01, v: 0.85 }, { k: 'th', l: 'pole angle ±θ (°)', min: 0, max: 180, st: 1, v: 45 }, { k: 'zr', l: 'zero radius', min: 0, max: 1.5, st: 0.01, v: 1 }, { k: 'zt', l: 'zero angle ±(°)', min: 0, max: 180, st: 1, v: 180 }],
    panels: [{ xr: [-1.6, 1.6], yr: [-1.6, 1.6], eq: true, xl: 'Re z', yl: 'Im z', h: 260, draw: function (P, p) { P.circle(0, 0, 1, P.ink, { w: 1.4 }); var a = p.th * Math.PI / 180, b = p.zt * Math.PI / 180; P.cross([[p.r * Math.cos(a), p.r * Math.sin(a)], [p.r * Math.cos(a), -p.r * Math.sin(a)]], C[1], 7); P.ring([[p.zr * Math.cos(b), p.zr * Math.sin(b)], [p.zr * Math.cos(b), -p.zr * Math.sin(b)]], C[0], 6); P.circle(0, 0, p.r, C[1], { dash: true, w: 1 }); } },
      { xr: [0, Math.PI], yr: [-40, 30], xl: 'ω (rad/sample)', yl: '|H| (dB)', h: 260, draw: function (P, p) { P.fn(function (w) { return M.db(M.cabs(Hz(p, w))); }, C[0], { w: 2.4, n: 600 }); P.vline(p.th * Math.PI / 180, C[1], 'θ'); } }],
    info: function (p) { return (p.r < 1 ? '<b>Stable</b> causal system: both poles lie inside the unit circle. ROC is |z| > ' + f(p.r) + ' and contains the unit circle.' : p.r === 1 ? '<b>Marginally stable</b>: poles on the unit circle.' : '<b class="bad">Unstable</b> causal system: a pole lies outside the unit circle.') + ' A pole near the unit circle at angle θ makes a resonant peak at ω ≈ θ. A zero on the unit circle makes a null. Impulse response ∝ rⁿ cos(θn + φ), with decay set by r.'; },
    tasks: ['Move r towards 1. The peak gets taller and sharper (higher Q).', 'Put the zeros at angle 180° on the unit circle. H(−1) = 0, so the Nyquist frequency is blocked: a low-pass resonator.']
  });
  function Hz(p, w) { var z = M.cexp([0, w]), a = p.th * Math.PI / 180, b = p.zt * Math.PI / 180; var num = M.cmul(M.csub(z, [p.zr * Math.cos(b), p.zr * Math.sin(b)]), M.csub(z, [p.zr * Math.cos(b), -p.zr * Math.sin(b)])); var den = M.cmul(M.csub(z, [p.r * Math.cos(a), p.r * Math.sin(a)]), M.csub(z, [p.r * Math.cos(a), -p.r * Math.sin(a)])); return M.cdiv(num, den); }

  VZ.add('fir', {
    type: 'plot', title: 'FIR low-pass design by windowing the ideal sinc',
    params: [{ k: 'N', l: 'taps N (odd)', min: 5, max: 81, st: 2, v: 21 }, { k: 'wc', l: 'cut-off ω_c / π', min: 0.05, max: 0.95, st: 0.01, v: 0.4 }, { k: 'win', l: 'window', opts: ['rectangular', 'Hann', 'Hamming', 'Blackman'], v: 2 }],
    panels: [{ xr: [0, Math.PI], yr: [-100, 10], xl: 'ω (rad/sample)', yl: '|H| (dB)', h: 240, draw: function (P, p) { var h = firh(p); P.fn(function (w) { var s = [0, 0]; h.forEach(function (c, k) { s = M.cadd(s, M.cmul([c, 0], M.cexp([0, -w * k]))); }); return M.db(M.cabs(s)); }, C[0], { w: 2.2, n: 700 }); P.vline(p.wc * Math.PI, C[2], 'ω_c'); P.hline(-6, P.mute); } },
      { xr: function (p) { return [-1, p.N]; }, yr: [-0.3, 1], xl: 'n', yl: 'h[n]', h: 180, draw: function (P, p) { P.stem(firh(p).map(function (c, k) { return [k, c]; }), C[1]); } }],
    info: function (p) { var sl = ['≈ −13 dB (−21 dB stopband)', '≈ −31 dB (−44 dB)', '≈ −41 dB (−53 dB)', '≈ −57 dB (−74 dB)'][p.win], tw = [0.9, 3.1, 3.3, 5.5][p.win]; return 'Window: peak side-lobe ' + sl + '. Transition width ≈ ' + tw + '·2π/N = ' + f(tw * 2 * Math.PI / p.N) + ' rad. The coefficients are symmetric, so the phase is linear with group delay (N−1)/2 = ' + ((p.N - 1) / 2) + ' samples. A larger N narrows the transition; the window choice sets the stopband depth.'; },
    tasks: ['Compare the rectangular and Blackman windows at N = 31. The trade-off is transition width against stopband depth.', 'Double N and confirm that the transition band halves.']
  });
  function firh(p) { var N = Math.round(p.N) | 1, m = (N - 1) / 2, wc = p.wc * Math.PI, h = []; for (var n = 0; n < N; n++) { var k = n - m, ideal = k === 0 ? wc / Math.PI : Math.sin(wc * k) / (Math.PI * k), w = [1, 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (N - 1)), 0.54 - 0.46 * Math.cos(2 * Math.PI * n / (N - 1)), 0.42 - 0.5 * Math.cos(2 * Math.PI * n / (N - 1)) + 0.08 * Math.cos(4 * Math.PI * n / (N - 1))][p.win]; h.push(ideal * w); } return h; }

  VZ.add('iir', {
    type: 'plot', title: 'Analog prototypes for IIR design: Butterworth vs Chebyshev-I',
    params: [{ k: 'N', l: 'order N', min: 1, max: 10, st: 1, v: 4 }, { k: 'rp', l: 'Chebyshev ripple (dB)', min: 0.1, max: 3, st: 0.1, v: 1 }, { k: 'w', l: 'digital ω_c / π (for bilinear)', min: 0.05, max: 0.95, st: 0.01, v: 0.5 }],
    panels: [{ xr: [0, 3], yr: [-60, 5], xl: 'Ω / Ω_c', yl: '|H| (dB)', h: 260, draw: function (P, p) { var N = Math.round(p.N), e = Math.sqrt(Math.pow(10, p.rp / 10) - 1); P.fn(function (x) { return -10 * Math.log10(1 + Math.pow(x, 2 * N)); }, C[0], { w: 2.4, n: 600, label: 'Butterworth' }); P.fn(function (x) { var T = x <= 1 ? Math.cos(N * Math.acos(x)) : Math.cosh(N * Math.acosh(x)); return -10 * Math.log10(1 + e * e * T * T); }, C[1], { w: 2.2, n: 600, label: 'Chebyshev' }); P.hline(-3, P.mute, '−3 dB'); } }],
    info: function (p) { var N = Math.round(p.N); return 'Butterworth: |H|² = 1/(1 + (Ω/Ω_c)^(2N)), maximally flat, −3 dB at Ω_c, roll-off 20N = ' + 20 * N + ' dB/dec. Chebyshev-I: equiripple passband and a steeper transition for the same N. <b>Bilinear transform</b> s = (2/T)(1 − z⁻¹)/(1 + z⁻¹) warps frequency: pre-warp Ω = (2/T)·tan(ω/2). For ω = ' + f(p.w) + 'π, Ω·T/2 = tan(' + f(p.w * 90) + '°) = ' + f(Math.tan(p.w * Math.PI / 2)) + '. Impulse invariance instead maps poles as z = e^(sT) but aliases.'; },
    tasks: ['Find the smallest N that gives −40 dB at Ω = 2Ω_c for each type.', 'The Butterworth poles lie on a circle. The Chebyshev poles lie on an ellipse.']
  });
})();
