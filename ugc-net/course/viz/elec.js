/* Electronic Devices + Analog Circuits visualizations */
(function () {
  var C = VZ.C, f = VZ.f, eng = VZ.eng, M = VZ.M;
  var q = 1.602e-19, kB = 8.617e-5, eps0 = 8.854e-14;
  var MAT = [{ n: 'Si', Eg: 1.12, ni: 1.5e10, er: 11.7 }, { n: 'Ge', Eg: 0.66, ni: 2.4e13, er: 16 }, { n: 'GaAs', Eg: 1.42, ni: 2.1e6, er: 12.9 }];
  function niT(m, T) { return m.ni * Math.pow(T / 300, 1.5) * Math.exp(-m.Eg / (2 * kB) * (1 / T - 1 / 300)); }

  VZ.add('fermi', {
    type: 'plot', title: 'Fermi–Dirac distribution and Fermi-level position vs doping and temperature',
    params: [{ k: 'm', l: 'material', opts: MAT.map(function (x) { return x.n; }), v: 0 }, { k: 'ty', l: 'doping type', opts: ['n-type (donors N_D)', 'p-type (acceptors N_A)'], v: 0 }, { k: 'N', l: 'doping (cm⁻³)', min: 1e10, max: 1e19, log: true, v: 1e16 }, { k: 'T', l: 'T (K)', min: 150, max: 600, st: 5, v: 300 }],
    panels: [{ xr: [0, 1], yr: [-0.8, 0.8], xl: 'f(E)', yl: 'E − E_i (eV)', h: 300, draw: function (P, p) {
      var m = MAT[p.m], s = st(p), kT = kB * p.T; P.hline(m.Eg / 2, C[0], 'E_c'); P.hline(-m.Eg / 2, C[1], 'E_v'); P.hline(0, P.mute, 'E_i'); P.hline(s.EF, C[2], 'E_F', false);
      var pts = []; for (var i = 0; i <= 400; i++) { var E = -0.8 + 1.6 * i / 400; pts.push([1 / (1 + Math.exp((E - s.EF) / kT)), E]); } P.line(pts, C[3], { w: 2.4 });
    } }],
    info: function (p) { var s = st(p), m = MAT[p.m]; return '<b>n<sub>i</sub>(' + p.T + ' K)</b> = ' + f(s.ni) + ' cm⁻³ (∝ T^1.5 e^(−E_g/2kT)) · <b>n</b> = ' + f(s.n) + ', <b>p</b> = ' + f(s.p) + ' cm⁻³ (np = n<sub>i</sub>²) · <b>E_F − E_i</b> = kT ln(n/n<sub>i</sub>) = ' + f(s.EF, 3) + ' eV · ' + (s.ni > p.N ? '<b class="bad">intrinsic regime</b>: n<sub>i</sub> exceeds the doping, so the device stops behaving as doped.' : 'extrinsic regime, ' + m.n + ' E_g = ' + m.Eg + ' eV.'); },
    tasks: ['Raise T to 600 K with N = 10¹⁴. E_F slides back to E_i because n<sub>i</sub> overtakes the doping.', 'Each tenfold rise in doping moves E_F by kT·ln 10 ≈ 60 meV at 300 K.']
  });
  function st(p) { var m = MAT[p.m], ni = niT(m, p.T), N = p.N, maj = N / 2 + Math.sqrt(N * N / 4 + ni * ni), mn = ni * ni / maj; var n = p.ty === 0 ? maj : mn, pp = p.ty === 0 ? mn : maj; return { ni: ni, n: n, p: pp, EF: kB * p.T * Math.log(n / ni) }; }

  VZ.add('mobility', {
    type: 'plot', title: 'Mobility, conductivity and drift velocity in silicon',
    params: [{ k: 'N', l: 'doping N (cm⁻³)', min: 1e13, max: 1e20, log: true, v: 1e16 }, { k: 'ty', l: 'type', opts: ['n-type', 'p-type'], v: 0 }, { k: 'E', l: 'field E (V/cm)', min: 10, max: 1e5, log: true, v: 1000 }],
    panels: [{ xr: [1e13, 1e20], logx: true, yr: [0, 1500], xl: 'N (cm⁻³)', yl: 'µ (cm²/V·s)', h: 230, draw: function (P, p) { P.fn(function (N) { return mu(N, 0); }, C[0], { w: 2.2, label: 'electrons' }); P.fn(function (N) { return mu(N, 1); }, C[1], { w: 2.2, label: 'holes' }); P.pts([[p.N, mu(p.N, p.ty)]], C[2], 6); } },
      { xr: [10, 1e5], logx: true, yr: [0, 1.2e7], xl: 'E (V/cm)', yl: 'v_d (cm/s)', h: 230, draw: function (P, p) { var m = mu(p.N, p.ty), vs = 1e7; P.fn(function (E) { return m * E / (1 + m * E / vs); }, C[0], { w: 2.2 }); P.fn(function (E) { return m * E; }, C[3], { w: 1, dash: true }); P.hline(vs, C[1], 'v_sat'); P.pts([[p.E, m * p.E / (1 + m * p.E / vs)]], C[2], 6); } }],
    info: function (p) { var m = mu(p.N, p.ty), s = q * p.N * m; return '<b>µ</b> = ' + f(m) + ' cm²/V·s (impurity scattering lowers µ at high doping; lattice scattering lowers it at high T, µ ∝ T^−3/2) · <b>σ</b> = qNµ = ' + f(s) + ' S/cm · <b>ρ</b> = ' + f(1 / s) + ' Ω·cm · <b>J</b> = σE = ' + f(s * p.E) + ' A/cm² · D = µ·kT/q = ' + f(m * 0.02585) + ' cm²/s (Einstein relation).'; },
    tasks: ['Compare electrons and holes at N = 10¹⁶. µₙ/µₚ ≈ 3, which is why NMOS is faster than PMOS.', 'Raise E to 10⁵ V/cm. The drift velocity saturates near 10⁷ cm/s and Ohm’s law no longer holds.']
  });
  function mu(N, h) { return h ? 47.7 + 447.3 / (1 + Math.pow(N / 6.3e16, 0.76)) : 65 + 1265 / (1 + Math.pow(N / 8.5e16, 0.72)); }

  VZ.add('carriers', {
    type: 'plot', title: 'Excess carriers: recombination in time, diffusion in space',
    params: [{ k: 'tau', l: 'lifetime τ (µs)', min: 0.1, max: 100, log: true, v: 1 }, { k: 'D', l: 'diffusion coeff. D (cm²/s)', min: 1, max: 40, st: 0.5, v: 12 }, { k: 'p0', l: 'Δp(0) (×10¹⁴ cm⁻³)', min: 0.1, max: 10, st: 0.1, v: 5 }],
    panels: [{ xr: function (p) { return [0, 5 * Math.sqrt(p.D * p.tau * 1e-6) * 1e4]; }, yr: function (p) { return [0, p.p0 * 1.1]; }, xl: 'x (µm)', yl: 'Δp(x)', h: 220, draw: function (P, p) { var L = Math.sqrt(p.D * p.tau * 1e-6) * 1e4; P.fn(function (x) { return p.p0 * Math.exp(-x / L); }, C[0], { w: 2.4 }); P.vline(L, C[1], 'L_p'); } },
      { xr: function (p) { return [0, 5 * p.tau]; }, yr: function (p) { return [0, p.p0 * 1.1]; }, xl: 't (µs)', yl: 'Δp(t)', h: 220, draw: function (P, p) { P.fn(function (t) { return p.p0 * Math.exp(-t / p.tau); }, C[2], { w: 2.4 }); P.vline(p.tau, C[1], 'τ'); } }],
    info: function (p) { var L = Math.sqrt(p.D * p.tau * 1e-6); return '<b>Diffusion length</b> L = √(Dτ) = ' + eng(L / 100, 'm') + ' · diffusion current density at x = 0: J = qD·Δp(0)/L = ' + f(q * p.D * p.p0 * 1e14 / L) + ' A/cm² · the continuity equation ∂Δp/∂t = D ∂²Δp/∂x² − Δp/τ gives these two exponentials. A long τ (an indirect-gap material such as Si) means long L.'; },
    tasks: ['Increase τ by 4×. L only doubles because L ∝ √τ.']
  });

  VZ.add('pn', {
    type: 'plot', title: 'PN junction: depletion width, field and built-in potential',
    params: [{ k: 'NA', l: 'N_A (cm⁻³)', min: 1e14, max: 1e19, log: true, v: 1e17 }, { k: 'ND', l: 'N_D (cm⁻³)', min: 1e14, max: 1e19, log: true, v: 1e15 }, { k: 'Va', l: 'applied bias V_a (V)', min: -10, max: 0.6, st: 0.05, v: 0 }],
    panels: [{ xr: function (p) { var s = pj(p); return [-s.xp * 1e4 * 1.6 - 0.05, s.xn * 1e4 * 1.6 + 0.05]; }, yr: function (p) { var s = pj(p); return [-s.Em * 1.2, s.Em * 0.15]; }, xl: 'x (µm)', yl: 'E (V/cm)', h: 240, draw: function (P, p) { var s = pj(p); P.line([[-s.xp * 1e4 * 2, 0], [-s.xp * 1e4, 0], [0, -s.Em], [s.xn * 1e4, 0], [s.xn * 1e4 * 2, 0]], C[0], { w: 2.4, fill: C[0] }); P.vline(-s.xp * 1e4, C[1], '−x_p'); P.vline(s.xn * 1e4, C[2], 'x_n'); P.vline(0, P.mute); } }],
    info: function (p) { var s = pj(p); return '<b>V_bi</b> = V_T ln(N_A N_D / n<sub>i</sub>²) = ' + f(s.Vbi) + ' V · <b>W</b> = √(2ε(V_bi − V_a)(1/N_A + 1/N_D)/q) = ' + eng(s.W / 100, 'm') + ' · x_n = ' + eng(s.xn / 100, 'm') + ', x_p = ' + eng(s.xp / 100, 'm') + ' (N_A x_p = N_D x_n: the depletion region extends mostly into the lightly doped side) · <b>E_max</b> = ' + f(s.Em) + ' V/cm · C_j = ε/W = ' + f(s.Cj * 1e9) + ' nF/cm² (C_j ∝ (V_bi − V)^−1/2 for an abrupt junction).'; },
    tasks: ['Apply −8 V reverse bias. W grows and C_j falls, which is the principle of the varactor.', 'Make N_A ≫ N_D (a one-sided p⁺n junction). Almost all of W lies on the n side.']
  });
  function pj(p) { var es = 11.7 * eps0, ni = 1.5e10, Vbi = 0.02585 * Math.log(p.NA * p.ND / (ni * ni)), V = Math.max(Vbi - p.Va, 0.02), W = Math.sqrt(2 * es * V / q * (1 / p.NA + 1 / p.ND)), xn = W * p.NA / (p.NA + p.ND), xp = W * p.ND / (p.NA + p.ND); return { Vbi: Vbi, W: W, xn: xn, xp: xp, Em: q * p.ND * xn / es, Cj: es / W }; }

  VZ.add('diodeiv', {
    type: 'plot', title: 'Diode I–V curve with load line: finding the operating point',
    params: [{ k: 'Is', l: 'I_S (A)', min: 1e-15, max: 1e-8, log: true, v: 1e-14 }, { k: 'n', l: 'ideality n', min: 1, max: 2, st: 0.05, v: 1 }, { k: 'Vs', l: 'source V_S (V)', min: -12, max: 5, st: 0.1, v: 2 }, { k: 'R', l: 'R (Ω)', min: 10, max: 2000, st: 10, v: 200 }, { k: 'Vz', l: 'Zener V_Z (V)', min: 2, max: 12, st: 0.1, v: 5.1 }],
    panels: [{ xr: function (p) { return [-p.Vz - 1.5, 1.2]; }, yr: [-20, 20], xl: 'V_D (V)', yl: 'I_D (mA)', h: 300, draw: function (P, p) { P.fn(function (v) { return Id(p, v) * 1e3; }, C[0], { w: 2.4, n: 1200 }); P.fn(function (v) { return (p.Vs - v) / p.R * 1e3; }, C[1], { w: 1.6, dash: true }); var o = op(p); P.pts([[o.V, o.I * 1e3]], C[2], 6); } }],
    info: function (p) { var o = op(p), VT = 0.02585; return '<b>Q-point</b>: V_D = ' + f(o.V, 4) + ' V, I_D = ' + eng(o.I, 'A') + ' · <b>r_d</b> = nV_T/I_D = ' + (o.I > 1e-9 ? eng(p.n * VT / o.I, 'Ω') : '∞') + ' · ' + (o.V < -p.Vz + 0.01 ? 'operating in <b>Zener breakdown</b>: the voltage stays near −V_Z.' : o.V > 0.4 ? 'forward biased: a tenfold rise in current needs only +' + f(p.n * VT * Math.log(10) * 1000, 3) + ' mV (≈60 mV/decade for n = 1).' : 'reverse biased: only the tiny leakage current I_S flows.') + ' The load line runs through (V_S, 0) and (0, V_S/R).'; },
    tasks: ['Set V_S = −10 V. The diode sits in breakdown at about −V_Z. This is how a Zener regulator works.', 'Change I_S by 10×. V_D moves by about 60 mV (V_D falls about 2 mV/°C because I_S rises with temperature).']
  });
  function Id(p, v) { var VT = 0.02585; if (v < -p.Vz) return -p.Is - (-v - p.Vz) / 2; return p.Is * (Math.exp(Math.min(v / (p.n * VT), 80)) - 1); }
  function op(p) { var a = -p.Vz - 50, b = Math.max(p.Vs, 1.5), g = function (v) { return Id(p, v) - (p.Vs - v) / p.R; }; for (var i = 0; i < 200; i++) { var m = (a + b) / 2; if (g(m) > 0) b = m; else a = m; } return { V: (a + b) / 2, I: (p.Vs - (a + b) / 2) / p.R }; }

  VZ.add('bjtchar', {
    type: 'plot', title: 'BJT output characteristics, Early effect and the load line',
    params: [{ k: 'beta', l: 'β', min: 50, max: 300, st: 5, v: 100 }, { k: 'VA', l: 'Early voltage V_A (V)', min: 10, max: 300, st: 5, v: 80 }, { k: 'VCC', l: 'V_CC (V)', min: 5, max: 20, st: 0.5, v: 12 }, { k: 'RC', l: 'R_C (kΩ)', min: 0.5, max: 10, st: 0.1, v: 2 }, { k: 'IB', l: 'I_B at Q (µA)', min: 0, max: 60, st: 1, v: 25 }],
    panels: [{ xr: function (p) { return [0, p.VCC * 1.15]; }, yr: function (p) { return [0, Math.max(p.VCC / p.RC, p.beta * 0.06) * 1.15]; }, xl: 'V_CE (V)', yl: 'I_C (mA)', h: 300, draw: function (P, p) {
      for (var ib = 10; ib <= 60; ib += 10) { var I = ib; P.fn(function (v) { return Ic(p, I, v); }, ib === Math.round(p.IB / 10) * 10 ? C[0] : '#9aa4b2', { w: 1.6 }); P.text(p.VCC * 1.12, Ic(p, I, p.VCC * 1.1), I + ' µA', P.mute, 'right'); }
      P.fn(function (v) { return Ic(p, p.IB, v); }, C[0], { w: 2.6 }); P.fn(function (v) { return (p.VCC - v) / p.RC; }, C[1], { w: 1.8, dash: true }); var o = qb(p); P.pts([[o.V, o.I]], C[2], 6);
    } }],
    info: function (p) { var o = qb(p); return '<b>Q-point</b>: V_CE = ' + f(o.V) + ' V, I_C = ' + f(o.I) + ' mA · ' + (o.V < 0.25 ? '<b class="bad">saturation</b>: β·I_B exceeds what R_C can supply, so I_C = (V_CC − V_CE,sat)/R_C.' : o.I < 0.01 ? 'cut-off.' : 'active region.') + ' r_o = V_A/I_C = ' + (o.I > 0 ? f(p.VA / o.I) + ' kΩ' : '∞') + ' (slope of the curve) · g_m = I_C/V_T = ' + f(o.I / 0.02585) + ' mA/V · for maximum symmetric swing put Q at the middle of the load line (V_CE ≈ V_CC/2).'; },
    tasks: ['Raise I_B until the dot slides into saturation at the left end of the load line.', 'Lower V_A. The curves tilt more and the output resistance r_o falls.']
  });
  function Ic(p, ib, v) { return p.beta * ib * 1e-3 * (1 + v / p.VA) * (1 - Math.exp(-v / 0.08)); }
  function qb(p) { var a = 0, b = p.VCC; for (var i = 0; i < 80; i++) { var m = (a + b) / 2; if (Ic(p, p.IB, m) > (p.VCC - m) / p.RC) b = m; else a = m; } var V = (a + b) / 2; return { V: V, I: (p.VCC - V) / p.RC }; }

  VZ.add('bjtbias', {
    type: 'plot', title: 'Voltage-divider bias: exact Thevenin analysis and stability',
    params: [{ k: 'VCC', l: 'V_CC (V)', min: 5, max: 24, st: 0.5, v: 12 }, { k: 'R1', l: 'R₁ (kΩ)', min: 1, max: 200, st: 1, v: 47 }, { k: 'R2', l: 'R₂ (kΩ)', min: 1, max: 100, st: 1, v: 10 }, { k: 'RC', l: 'R_C (kΩ)', min: 0.1, max: 10, st: 0.1, v: 2.2 }, { k: 'RE', l: 'R_E (kΩ)', min: 0, max: 5, st: 0.05, v: 1 }, { k: 'beta', l: 'β', min: 30, max: 400, st: 5, v: 100 }],
    panels: [{ xr: function (p) { return [0, p.VCC * 1.05]; }, yr: function (p) { return [0, p.VCC / (p.RC + p.RE) * 1.15]; }, xl: 'V_CE (V)', yl: 'I_C (mA)', h: 260, draw: function (P, p) { P.fn(function (v) { return (p.VCC - v) / (p.RC + p.RE); }, C[1], { w: 2 }); var s = bb(p); P.pts([[s.VCE, s.IC]], C[2], 6); var s2 = bb(Object.assign({}, p, { beta: p.beta * 2 })); P.ring([[s2.VCE, s2.IC]], C[3], 6); P.text(s2.VCE, s2.IC, '2β', C[3], 'left', -8); } }],
    info: function (p) { var s = bb(p); return '<b>V_TH</b> = V_CC·R₂/(R₁+R₂) = ' + f(s.VTH) + ' V, <b>R_TH</b> = R₁∥R₂ = ' + f(s.RTH) + ' kΩ · I_B = (V_TH − 0.7)/(R_TH + (β+1)R_E) = ' + f(s.IB * 1000) + ' µA · <b>I_C</b> = ' + f(s.IC) + ' mA · <b>V_CE</b> = ' + f(s.VCE) + ' V' + (s.sat ? ' <b class="bad">(saturated)</b>' : '') + ' · stability factor S = (1+β)/(1 + βR_E/(R_E+R_TH)) = ' + f(s.S) + ' (ideal 1; fixed bias gives 1+β = ' + (1 + p.beta) + '). The hollow dot shows the Q-point if β doubles: a large R_E keeps it nearly fixed.'; },
    tasks: ['Set R_E = 0 and compare the two dots. The Q-point now swings wildly with β.', 'Check the rule of thumb (β+1)R_E ≥ 10·R_TH. When it holds, I_C ≈ (V_TH − 0.7)/R_E.']
  });
  function bb(p) { var VTH = p.VCC * p.R2 / (p.R1 + p.R2), RTH = p.R1 * p.R2 / (p.R1 + p.R2), IB = Math.max(0, (VTH - 0.7) / (RTH + (p.beta + 1) * p.RE)), IC = p.beta * IB, VCE = p.VCC - IC * p.RC - (IC + IB) * p.RE, sat = VCE < 0.2; if (sat) { VCE = 0.2; IC = (p.VCC - 0.2) / (p.RC + p.RE); } return { VTH: VTH, RTH: RTH, IB: IB, IC: IC, VCE: VCE, sat: sat, S: (1 + p.beta) / (1 + p.beta * p.RE / (p.RE + RTH || 1e-9)) }; }

  VZ.add('mosfet', {
    type: 'plot', title: 'MOSFET characteristics (square law) and the common-source load line',
    params: [{ k: 'Vt', l: 'V_t (V)', min: 0.2, max: 2, st: 0.05, v: 0.7 }, { k: 'k', l: "k = µnCox(W/L) (mA/V²)", min: 0.1, max: 5, st: 0.05, v: 1 }, { k: 'lam', l: 'λ (1/V)', min: 0, max: 0.1, st: 0.005, v: 0.02 }, { k: 'VGS', l: 'V_GS at Q (V)', min: 0, max: 4, st: 0.05, v: 1.7 }, { k: 'VDD', l: 'V_DD (V)', min: 2, max: 10, st: 0.1, v: 5 }, { k: 'RD', l: 'R_D (kΩ)', min: 0.2, max: 20, st: 0.1, v: 4 }],
    panels: [{ xr: function (p) { return [0, p.VDD * 1.1]; }, yr: function (p) { return [0, Math.max(p.VDD / p.RD, 0.5 * p.k * Math.pow(3.3 - p.Vt, 2)) * 1.1]; }, xl: 'V_DS (V)', yl: 'I_D (mA)', h: 300, draw: function (P, p) {
      for (var v = 1; v <= 3.5; v += 0.5) { var g = v; P.fn(function (x) { return idm(p, g, x); }, '#9aa4b2', { w: 1.2 }); }
      P.fn(function (x) { return 0.5 * p.k * x * x; }, C[3], { w: 1, dash: true, label: 'V_DS = V_ov' });
      P.fn(function (x) { return idm(p, p.VGS, x); }, C[0], { w: 2.6 }); P.fn(function (x) { return (p.VDD - x) / p.RD; }, C[1], { w: 1.8, dash: true }); var o = qm(p); P.pts([[o.V, o.I]], C[2], 6);
    } }],
    info: function (p) { var o = qm(p), ov = p.VGS - p.Vt; return '<b>Q</b>: V_DS = ' + f(o.V) + ' V, I_D = ' + f(o.I) + ' mA · region: ' + (ov <= 0 ? 'cut-off (V_GS < V_t)' : o.V >= ov ? '<b>saturation</b> (V_DS ≥ V_GS − V_t = ' + f(ov) + ' V), the amplifier region' : '<b>triode</b> (V_DS < V_ov), a voltage-controlled resistor with r_DS ≈ 1/(k·V_ov) = ' + f(1 / (p.k * ov)) + ' kΩ') + ' · g_m = k·V_ov = 2I_D/V_ov = ' + f(ov > 0 ? p.k * ov : 0) + ' mA/V · r_o = 1/(λI_D) = ' + (p.lam && o.I ? f(1 / (p.lam * o.I)) + ' kΩ' : '∞') + ' · voltage gain −g_m(R_D∥r_o) ≈ ' + f(ov > 0 && o.V >= ov ? -p.k * ov * (p.RD * (p.lam ? 1 / (p.lam * o.I) : 1e9) / (p.RD + (p.lam ? 1 / (p.lam * o.I) : 1e9))) : 0); },
    tasks: ['Raise V_GS until the Q-point crosses the dashed V_DS = V_ov boundary into triode. The gain collapses.', 'Set λ = 0. The saturation curves turn flat and r_o becomes infinite.']
  });
  function idm(p, vgs, vds) { var ov = vgs - p.Vt; if (ov <= 0) return 0; return vds < ov ? p.k * (ov * vds - vds * vds / 2) * (1 + p.lam * vds) : 0.5 * p.k * ov * ov * (1 + p.lam * vds); }
  function qm(p) { var a = 0, b = p.VDD; for (var i = 0; i < 80; i++) { var m = (a + b) / 2; if (idm(p, p.VGS, m) > (p.VDD - m) / p.RD) b = m; else a = m; } var V = (a + b) / 2; return { V: V, I: (p.VDD - V) / p.RD }; }

  VZ.add('cmosinv', {
    type: 'plot', title: 'CMOS inverter voltage-transfer characteristic and noise margins',
    params: [{ k: 'VDD', l: 'V_DD (V)', min: 1, max: 5, st: 0.1, v: 3.3 }, { k: 'Vtn', l: 'V_tn (V)', min: 0.2, max: 1.2, st: 0.05, v: 0.6 }, { k: 'Vtp', l: '|V_tp| (V)', min: 0.2, max: 1.2, st: 0.05, v: 0.6 }, { k: 'r', l: 'k_n / k_p', min: 0.2, max: 5, st: 0.05, v: 1 }],
    panels: [{ xr: function (p) { return [0, p.VDD]; }, yr: function (p) { return [0, p.VDD * 1.05]; }, eq: true, xl: 'V_in (V)', yl: 'V_out (V)', h: 300, draw: function (P, p) { var c = vtc(p); P.line(c.pts, C[0], { w: 2.6 }); P.fn(function (x) { return x; }, P.mute, { w: 1, dash: true }); P.pts([[c.VM, c.VM]], C[1], 5); P.vline(c.VIL, C[2], 'V_IL'); P.vline(c.VIH, C[3], 'V_IH'); } }],
    info: function (p) { var c = vtc(p); return '<b>V_M</b> = (V_DD − |V_tp| + V_tn√r)/(1 + √r) = ' + f(c.VM) + ' V · V_IL ≈ ' + f(c.VIL) + ' V, V_IH ≈ ' + f(c.VIH) + ' V (slope = −1 points) · <b>NM_L</b> = V_IL − V_OL = ' + f(c.VIL) + ' V, <b>NM_H</b> = V_OH − V_IH = ' + f(p.VDD - c.VIH) + ' V · static power ≈ 0 because one transistor is always off; dynamic power = αC_LV_DD²f. A symmetric VTC (V_M = V_DD/2) needs k_n = k_p, i.e. (W/L)_p ≈ 2–3×(W/L)_n.'; },
    tasks: ['Set k_n/k_p = 1 with equal thresholds. V_M sits at V_DD/2.', 'Make the NMOS stronger (r = 4). V_M shifts lower.']
  });
  function vtc(p) {
    var lam = 0.02; function In(vi, vo) { var ov = vi - p.Vtn; if (ov <= 0) return 0; return (vo < ov ? p.r * (ov * vo - vo * vo / 2) : p.r * ov * ov / 2) * (1 + lam * vo); }
    function Ip(vi, vo) { var ov = p.VDD - vi - p.Vtp, vsd = p.VDD - vo; if (ov <= 0) return 0; return (vsd < ov ? (ov * vsd - vsd * vsd / 2) : ov * ov / 2) * (1 + lam * vsd); }
    var pts = [], N = 300; for (var i = 0; i <= N; i++) { var vi = p.VDD * i / N, a = 0, b = p.VDD; for (var k = 0; k < 60; k++) { var m = (a + b) / 2; if (In(vi, m) - Ip(vi, m) > 0) b = m; else a = m; } pts.push([vi, (a + b) / 2]); }
    var VIL = 0, VIH = p.VDD, found = false; for (i = 1; i < pts.length; i++) { var s = (pts[i][1] - pts[i - 1][1]) / (pts[i][0] - pts[i - 1][0]); if (!found && s < -1) { VIL = pts[i][0]; found = true; } if (found && s > -1 && pts[i][0] > VIL + 0.01) { VIH = pts[i][0]; break; } }
    var sr = Math.sqrt(p.r); return { pts: pts, VM: (p.VDD - p.Vtp + p.Vtn * sr) / (1 + sr), VIL: VIL, VIH: VIH };
  }

  VZ.add('diffusion', {
    type: 'plot', title: 'Dopant diffusion profiles and junction depth',
    params: [{ k: 'ty', l: 'source', opts: ['constant surface concentration (pre-deposition, erfc)', 'limited source / drive-in (Gaussian)'], v: 0 }, { k: 'D', l: 'D (cm²/s)', min: 1e-15, max: 1e-11, log: true, v: 1e-13 }, { k: 't', l: 'time t (min)', min: 5, max: 600, st: 5, v: 60 }, { k: 'Cs', l: 'C_s (cm⁻³) or Q (cm⁻²)·10⁵', min: 1e15, max: 1e21, log: true, v: 1e20 }, { k: 'NB', l: 'background N_B (cm⁻³)', min: 1e14, max: 1e18, log: true, v: 1e16 }],
    panels: [{ xr: function (p) { return [0, Math.max(0.2, 7 * Math.sqrt(p.D * p.t * 60) * 1e4)]; }, yr: [14, 21.5], xl: 'depth x (µm)', yl: 'log₁₀ C (cm⁻³)', h: 280, draw: function (P, p) { P.fn(function (x) { return Math.log10(Math.max(1, prof(p, x * 1e-4))); }, C[0], { w: 2.4 }); P.hline(Math.log10(p.NB), C[1], 'N_B'); var xj = xjf(p); if (xj) P.vline(xj * 1e4, C[2], 'x_j'); } }],
    info: function (p) { var L = 2 * Math.sqrt(p.D * p.t * 60), xj = xjf(p); return '<b>Diffusion length</b> 2√(Dt) = ' + eng(L / 100, 'm') + ' · <b>junction depth</b> x_j = ' + (xj ? eng(xj / 100, 'm') : 'none (profile never exceeds N_B)') + ' · ' + (p.ty === 0 ? 'C(x,t) = C_s·erfc(x/2√(Dt)), dose Q(t) = 2C_s√(Dt/π) = ' + f(2 * p.Cs * Math.sqrt(p.D * p.t * 60 / Math.PI)) + ' cm⁻² grows with √t.' : 'C(x,t) = (Q/√(πDt))·exp(−x²/4Dt). The total dose Q stays fixed: the surface concentration falls as the profile spreads.') + ' D rises exponentially with temperature: D = D₀e^(−E_a/kT).'; },
    tasks: ['Quadruple t. The depth x_j roughly doubles (∝ √t).']
  });
  function prof(p, x) { var Dt = p.D * p.t * 60; return p.ty === 0 ? p.Cs * M.erfc(x / (2 * Math.sqrt(Dt))) : (p.Cs * 1e-5) / Math.sqrt(Math.PI * Dt) * Math.exp(-x * x / (4 * Dt)); }
  function xjf(p) { if (prof(p, 0) <= p.NB) return 0; var a = 0, b = 1e-2; for (var i = 0; i < 100; i++) { var m = (a + b) / 2; if (prof(p, m) > p.NB) a = m; else b = m; } return (a + b) / 2; }

  VZ.add('clipper', {
    type: 'plot', title: 'Diode clipper (limiter): output waveform and transfer characteristic',
    params: [{ k: 'Vm', l: 'input peak V_m (V)', min: 1, max: 15, st: 0.5, v: 10 }, { k: 'VH', l: 'upper reference V₁ (V)', min: -5, max: 12, st: 0.5, v: 4 }, { k: 'VL', l: 'lower reference −V₂ (V)', min: -12, max: 5, st: 0.5, v: -3 }, { k: 'Vg', l: 'diode drop V_γ (V)', min: 0, max: 0.8, st: 0.1, v: 0.7 }, { k: 'two', l: 'clip both sides', chk: true, v: 1 }],
    panels: [{ xr: [0, 2], yr: function (p) { return [-p.Vm * 1.15, p.Vm * 1.15]; }, xl: 'cycles', h: 230, draw: function (P, p) { P.fn(function (t) { return p.Vm * Math.sin(2 * Math.PI * t); }, '#9aa4b2', { w: 1.2, dash: true }); P.fn(function (t) { return clip(p, p.Vm * Math.sin(2 * Math.PI * t)); }, C[0], { w: 2.6 }); } },
      { xr: function (p) { return [-p.Vm, p.Vm]; }, yr: function (p) { return [-p.Vm, p.Vm]; }, eq: true, xl: 'v_in', yl: 'v_out', h: 230, draw: function (P, p) { P.fn(function (v) { return clip(p, v); }, C[1], { w: 2.4 }); } }],
    info: function (p) { return 'With ideal diodes plus V_γ the output is limited to ' + (p.two ? '[' + f(p.VL - p.Vg) + ', ' + f(p.VH + p.Vg) + '] V' : '≤ ' + f(p.VH + p.Vg) + ' V') + '. The transfer characteristic has slope 1 while the diodes are off and slope 0 (ideal) while a diode conducts. Find the break points first; the waveform follows from them.'; },
    tasks: ['Set V₁ below 0. The output never reaches the positive peak, and part of the negative half-cycle is clipped too.']
  });
  function clip(p, v) { var hi = p.VH + p.Vg, lo = p.VL - p.Vg; if (v > hi) return hi; if (p.two && v < lo) return lo; return v; }

  VZ.add('clamper', {
    type: 'plot', title: 'Diode clamper: DC level shifting (peak-to-peak preserved)',
    params: [{ k: 'Vm', l: 'input peak V_m (V)', min: 1, max: 15, st: 0.5, v: 5 }, { k: 'pol', l: 'type', opts: ['positive clamper (lifts the waveform)', 'negative clamper (pushes it down)'], v: 0 }, { k: 'VB', l: 'bias battery V_B (V)', min: -8, max: 8, st: 0.5, v: 0 }, { k: 'Vg', l: 'diode drop V_γ (V)', min: 0, max: 0.8, st: 0.1, v: 0 }],
    panels: [{ xr: [0, 2], yr: function (p) { return [-p.Vm * 2.4 - 8, p.Vm * 2.4 + 8]; }, xl: 'cycles', h: 260, draw: function (P, p) { P.fn(function (t) { return p.Vm * Math.sin(2 * Math.PI * t); }, '#9aa4b2', { w: 1.2, dash: true }); var sh = p.pol === 0 ? p.Vm + p.VB - p.Vg : -p.Vm + p.VB + p.Vg; P.fn(function (t) { return p.Vm * Math.sin(2 * Math.PI * t) + sh; }, C[0], { w: 2.6 }); P.hline(sh, C[1], 'new DC level'); } }],
    info: function (p) { var sh = p.pol === 0 ? p.Vm + p.VB - p.Vg : -p.Vm + p.VB + p.Vg; return 'Output = input + ' + f(sh) + ' V. The ' + (p.pol === 0 ? 'minimum' : 'maximum') + ' is clamped to ' + f(p.pol === 0 ? p.VB - p.Vg : p.VB + p.Vg) + ' V. The capacitor charges to V_m ∓ V_B in the first cycle and then holds it; this needs RC ≫ T (typically 5RC > 10T). The peak-to-peak value stays 2V_m = ' + f(2 * p.Vm) + ' V.'; },
    tasks: ['A positive clamper with V_B = 0 gives an output that swings from 0 to 2V_m. A voltage doubler is a clamper followed by a peak detector.']
  });

  VZ.add('rectifier', {
    type: 'plot', title: 'Rectifier with capacitor filter: ripple and DC output',
    params: [{ k: 'ty', l: 'type', opts: ['half-wave', 'full-wave (centre-tap)', 'full-wave bridge'], v: 1 }, { k: 'Vm', l: 'peak V_m (V)', min: 5, max: 40, st: 0.5, v: 17 }, { k: 'RL', l: 'R_L (Ω)', min: 50, max: 5000, st: 10, v: 500 }, { k: 'Cu', l: 'C (µF)', min: 0, max: 2200, st: 10, v: 470 }, { k: 'fr', l: 'f (Hz)', min: 50, max: 60, st: 10, v: 50 }],
    panels: [{ xr: [0, 60], yr: function (p) { return [-2, p.Vm * 1.1]; }, xl: 't (ms)', yl: 'v_o (V)', h: 260, draw: function (P, p) { var s = sim(p); P.fn(function (t) { return rect(p, t / 1000); }, '#9aa4b2', { w: 1.2, dash: true, n: 800 }); P.line(s.pts, C[0], { w: 2.4 }); P.hline(s.avg, C[1], 'V_dc'); } }],
    info: function (p) { var s = sim(p), fr = p.ty === 0 ? p.fr : 2 * p.fr, C_ = p.Cu * 1e-6, Vp = p.Vm - (p.ty === 2 ? 1.4 : 0.7); return 'Simulated V_dc = ' + f(s.avg) + ' V, ripple V_r(p-p) = ' + f(s.rip) + ' V · formula V_r ≈ V_p/(f_r R C) = ' + (C_ ? f(Vp / (fr * p.RL * C_)) : '—') + ' V with ripple frequency f_r = ' + fr + ' Hz · ripple factor ≈ 1/(2√3 f_r R C) = ' + (C_ ? f(1 / (2 * Math.sqrt(3) * fr * p.RL * C_)) : (p.ty === 0 ? '1.21' : '0.482') + ' (no filter)') + ' · PIV = ' + (p.ty === 1 ? '2V_m' : 'V_m') + ' · without a filter V_dc = ' + (p.ty === 0 ? 'V_m/π' : '2V_m/π') + ' = ' + f(p.ty === 0 ? Vp / Math.PI : 2 * Vp / Math.PI) + ' V, rectification efficiency ' + (p.ty === 0 ? '40.6%' : '81.2%') + '.'; },
    tasks: ['Set C = 0 to see the raw rectified wave, then add capacitance and watch the ripple shrink.', 'Halve R_L. The ripple doubles because the load draws more current between peaks.']
  });
  function rect(p, t) { var v = p.Vm * Math.sin(2 * Math.PI * p.fr * t), d = p.ty === 2 ? 1.4 : 0.7; if (p.ty === 0) return Math.max(0, v - d); return Math.max(0, Math.abs(v) - d); }
  function sim(p) { var C_ = p.Cu * 1e-6, dt = 2e-5, vc = 0, pts = [], s = 0, n = 0, mx = -1e9, mn = 1e9; for (var t = 0; t <= 0.06; t += dt) { var r = rect(p, t); if (r >= vc) vc = r; else vc = C_ > 0 ? vc * Math.exp(-dt / (p.RL * C_)) : r; if (vc < r) vc = r; pts.push([t * 1000, vc]); if (t > 0.03) { s += vc; n++; mx = Math.max(mx, vc); mn = Math.min(mn, vc); } } return { pts: pts, avg: s / n, rip: mx - mn }; }

  VZ.add('amp', {
    type: 'plot', title: 'Single-transistor amplifier: small-signal gain, R_in and R_out',
    params: [{ k: 'cfg', l: 'configuration', opts: ['BJT common-emitter', 'BJT common-base', 'BJT common-collector (follower)', 'MOS common-source', 'MOS common-gate', 'MOS common-drain (follower)'], v: 0 }, { k: 'I', l: 'I_C / I_D (mA)', min: 0.1, max: 5, st: 0.05, v: 1 }, { k: 'beta', l: 'β (BJT)', min: 20, max: 400, st: 5, v: 100 }, { k: 'Vov', l: 'V_ov (MOS) (V)', min: 0.1, max: 1, st: 0.05, v: 0.25 }, { k: 'VA', l: 'V_A (V)', min: 10, max: 500, st: 5, v: 100 }, { k: 'RC', l: 'R_C / R_D (kΩ)', min: 0.5, max: 20, st: 0.1, v: 5 }, { k: 'RE', l: 'R_E / R_S unbypassed (kΩ)', min: 0, max: 5, st: 0.05, v: 0 }, { k: 'RL', l: 'R_L (kΩ)', min: 0.5, max: 100, st: 0.5, v: 10 }, { k: 'Rs', l: 'source R_sig (kΩ)', min: 0, max: 50, st: 0.5, v: 1 }],
    panels: [{ xr: [0, 2], yr: function (p) { var m = Math.max(12, Math.abs(an(p).Gv) * 10 * 1.2); return [-m, m]; }, xl: 'cycles (v_sig = 10 mV peak)', yl: 'mV', h: 220, draw: function (P, p) { var g = an(p).Gv; P.fn(function (t) { return 10 * Math.sin(2 * Math.PI * t); }, C[0], { w: 2, label: 'v_sig' }); P.fn(function (t) { return 10 * g * Math.sin(2 * Math.PI * t); }, C[1], { w: 2.4, label: 'v_o' }); } }],
    info: function (p) { var a = an(p); return '<b>g_m</b> = ' + f(a.gm) + ' mA/V' + (a.rpi ? ', r_π = β/g_m = ' + f(a.rpi) + ' kΩ' : '') + ', r_o = V_A/I = ' + f(a.ro) + ' kΩ · <b>A_v</b> = ' + f(a.Av) + ' (' + f(VZ.M.db(a.Av)) + ' dB) · <b>R_in</b> = ' + (isFinite(a.Rin) ? f(a.Rin) + ' kΩ' : '∞') + ' · <b>R_out</b> = ' + f(a.Rout) + ' kΩ · overall G_v = A_v·R_in/(R_in + R_sig) = <b>' + f(a.Gv) + '</b>. ' + a.note; },
    tasks: ['Add an unbypassed R_E to the CE stage. The gain falls to about −R_C/R_E but becomes insensitive to β.', 'Compare CB and CE. The voltage gains have the same magnitude, but CB has a very low R_in ≈ 1/g_m.', 'A follower has A_v ≈ 1 with a high R_in and a low R_out: it is a buffer.']
  });
  function pr(a, b) { return a * b / (a + b); }
  function an(p) {
    var bjt = p.cfg < 3, gm = bjt ? p.I / 0.02585 : 2 * p.I / p.Vov, rpi = bjt ? p.beta / gm : 0, ro = p.VA / p.I, RL = pr(p.RC, p.RL), Av, Rin, Rout, note = '';
    switch (p.cfg) {
      case 0: Rin = rpi + (p.beta + 1) * p.RE; Av = -p.beta * pr(RL, ro) / Rin; Rout = p.RE ? p.RC : pr(p.RC, ro); note = 'Inverting, high gain, moderate R_in. With R_E: A_v ≈ −(R_C∥R_L)/(r_e + R_E).'; break;
      case 1: Rin = 1 / gm * p.beta / (p.beta + 1); Av = gm * RL; Rout = p.RC; note = 'Non-inverting, current gain α ≈ 1, low R_in. Used as a current buffer and in cascodes (no Miller effect).'; break;
      case 2: var RE = pr(p.RE || 1e9, p.RL); Rin = rpi + (p.beta + 1) * RE; Av = (p.beta + 1) * RE / Rin; Rout = pr(p.RE || 1e9, (rpi + p.Rs) / (p.beta + 1)); note = 'Emitter follower: A_v just below 1, R_in multiplied by (β+1), R_out divided by (β+1).'; break;
      case 3: Rin = Infinity; Av = -gm * pr(RL, ro) / (1 + gm * p.RE); Rout = p.RE ? p.RC : pr(p.RC, ro); note = 'Infinite gate input resistance. Intrinsic gain g_m·r_o = ' + f(gm * ro) + '.'; break;
      case 4: Rin = 1 / gm; Av = gm * RL; Rout = p.RC; note = 'Common gate: low R_in = 1/g_m, non-inverting.'; break;
      default: var RS = pr(p.RE || 1e9, p.RL); Rin = Infinity; Av = gm * RS / (1 + gm * RS); Rout = pr(p.RE || 1e9, 1 / gm); note = 'Source follower: A_v = g_mR/(1 + g_mR) < 1, R_out ≈ 1/g_m.';
    }
    var Gv = Av * (isFinite(Rin) ? Rin / (Rin + p.Rs) : 1); return { gm: gm, rpi: rpi, ro: ro, Av: Av, Rin: Rin, Rout: Rout, Gv: Gv, note: note };
  }

  VZ.add('mirror', {
    type: 'plot', title: 'Current mirror: output current vs output voltage',
    params: [{ k: 'Iref', l: 'I_REF (mA)', min: 0.05, max: 5, st: 0.05, v: 1 }, { k: 'm', l: 'ratio m = (W/L)₂/(W/L)₁ or A₂/A₁', min: 0.25, max: 8, st: 0.25, v: 2 }, { k: 'VA', l: 'V_A (V)', min: 5, max: 200, st: 5, v: 50 }, { k: 'beta', l: 'β (BJT; 1000 ≈ MOS)', min: 20, max: 1000, st: 10, v: 100 }, { k: 'Vsat', l: 'minimum V_out (V)', min: 0.1, max: 1, st: 0.05, v: 0.3 }, { k: 'cas', l: 'cascode output', chk: true, v: 0 }],
    panels: [{ xr: [0, 10], yr: function (p) { return [0, p.m * p.Iref * 1.4]; }, xl: 'V_out (V)', yl: 'I_out (mA)', h: 280, draw: function (P, p) { P.fn(function (v) { return io(p, v); }, C[0], { w: 2.6, n: 500 }); P.hline(p.m * p.Iref, C[2], 'm·I_REF'); } }],
    info: function (p) { var I0 = p.m * p.Iref / (1 + (1 + p.m) / p.beta), ro = p.VA / I0, Rout = p.cas ? ro * (p.beta > 500 ? 40 : p.beta / 2) : ro; return 'Ideal I_out = m·I_REF = ' + f(p.m * p.Iref) + ' mA · with finite β: I_out = m·I_REF/(1 + (1+m)/β) = ' + f(I0) + ' mA · <b>R_out</b> = ' + (p.cas ? 'cascode ≈ g_m r_o² (or βr_o/2 for BJT) ≈ ' : 'r_o = V_A/I_out = ') + f(Rout) + ' kΩ · the slope above V_min is 1/R_out. Below V_min the output transistor leaves the active/saturation region and the mirror fails.'; },
    tasks: ['Turn on the cascode. The output curve becomes almost flat (a better current source), but V_min rises.', 'Lower β to 20 with m = 4. The base-current error becomes obvious.']
  });
  function io(p, v) { var I0 = p.m * p.Iref / (1 + (1 + p.m) / p.beta), vmin = p.cas ? p.Vsat + 0.7 : p.Vsat, Rout = p.cas ? p.VA / I0 * (p.beta > 500 ? 40 : p.beta / 2) : p.VA / I0; if (v < vmin) return I0 * (1 - Math.exp(-v / (vmin / 3))) * (v / vmin); return I0 * (1 + (v - 0.7) / (Rout * I0)); }

  VZ.add('diffpair', {
    type: 'plot', title: 'Differential pair: large-signal transfer and gains',
    params: [{ k: 'I', l: 'tail current I_EE (mA)', min: 0.1, max: 4, st: 0.05, v: 1 }, { k: 'RC', l: 'R_C (kΩ)', min: 1, max: 20, st: 0.5, v: 10 }, { k: 'REE', l: 'tail resistance R_EE (kΩ)', min: 1, max: 1000, log: true, v: 100 }, { k: 'mos', l: 'MOS pair (V_ov = 0.2 V)', chk: true, v: 0 }],
    panels: [{ xr: [-150, 150], yr: function (p) { return [0, p.I * 1.1]; }, xl: 'v_id (mV)', yl: 'I_C1, I_C2 (mA)', h: 260, draw: function (P, p) { P.fn(function (v) { return ic1(p, v); }, C[0], { w: 2.4, label: 'I₁' }); P.fn(function (v) { return p.I - ic1(p, v); }, C[1], { w: 2.4, label: 'I₂' }); P.vline(p.mos ? 283 : 2 * 25.85, P.mute); P.vline(p.mos ? -283 : -2 * 25.85, P.mute); } }],
    info: function (p) { var gm = p.mos ? p.I / 0.2 : p.I / 2 / 0.02585, Ad = gm * p.RC, Acm = p.RC / (2 * p.REE); return '<b>g_m</b> per device = ' + f(gm) + ' mA/V · <b>A_d</b> (differential output) = g_m R_C = ' + f(Ad) + ', single-ended = ' + f(Ad / 2) + ' · <b>A_cm</b> (single-ended) ≈ R_C/(2R_EE) = ' + f(Acm) + ' · <b>CMRR</b> = ' + f(Ad / 2 / Acm) + ' = ' + f(VZ.M.db(Ad / 2 / Acm)) + ' dB · ' + (p.mos ? 'the MOS pair steers all the current when |v_id| > √2·V_ov.' : 'the BJT pair is linear only for |v_id| ≲ 2V_T ≈ 50 mV; I_C1 = I_EE/(1 + e^(−v_id/V_T)).') + ' Raising R_EE (for example with a current-source tail) raises the CMRR.'; },
    tasks: ['Increase R_EE from 10 kΩ to 1 MΩ. The CMRR improves by 40 dB.']
  });
  function ic1(p, v) { if (!p.mos) return p.I / (1 + Math.exp(-v / 25.85)); var vov = 0.2, x = v / 1000, lim = Math.SQRT2 * vov; if (x >= lim) return p.I; if (x <= -lim) return 0; return p.I / 2 + p.I / (2 * vov) * x * Math.sqrt(1 - x * x / (4 * vov * vov)) / 1; }

  VZ.add('opampfb', {
    type: 'plot', title: 'Negative feedback: gain–bandwidth trade-off',
    params: [{ k: 'A0', l: 'open-loop gain A₀', min: 1e3, max: 1e6, log: true, v: 2e5 }, { k: 'fb', l: 'open-loop pole f_b (Hz)', min: 1, max: 100, log: true, v: 5 }, { k: 'B', l: 'feedback factor β', min: 0.001, max: 1, log: true, v: 0.01 }],
    panels: [{ xr: [0.1, 1e7], logx: true, yr: [-20, 120], xl: 'f (Hz)', yl: 'gain (dB)', h: 280, draw: function (P, p) { var A = function (fq) { return M.cdiv([p.A0, 0], [1, fq / p.fb]); }; P.fn(function (fq) { return M.db(M.cabs(A(fq))); }, C[0], { w: 2.2, label: 'open loop' }); P.fn(function (fq) { var a = A(fq); return M.db(M.cabs(M.cdiv(a, M.cadd([1, 0], M.cmul([p.B, 0], a))))); }, C[1], { w: 2.6, label: 'closed loop' }); P.hline(M.db(1 / p.B), C[3], '1/β'); } }],
    info: function (p) { var T = p.A0 * p.B; return '<b>Loop gain</b> A₀β = ' + f(T) + ' · <b>A_f</b> = A₀/(1 + A₀β) = ' + f(p.A0 / (1 + T)) + ' ≈ 1/β · <b>f_H,closed</b> = f_b(1 + A₀β) = ' + eng(p.fb * (1 + T), 'Hz') + ' · GBW = A₀f_b = ' + eng(p.A0 * p.fb, 'Hz') + ' (constant) · desensitivity: dA_f/A_f = (1/(1+A₀β))·dA/A. Series-mixing feedback multiplies R_in by (1 + A₀β); shunt-mixing divides it.'; },
    tasks: ['Set β = 1 (voltage follower). The bandwidth equals the GBW.', 'Change A₀ by 10×. The closed-loop gain barely moves: that is desensitivity.']
  });

  VZ.add('opampckt', {
    type: 'plot', title: 'Op-amp amplifiers with saturation and slew-rate limiting',
    params: [{ k: 'cfg', l: 'circuit', opts: ['inverting: −R_f/R₁', 'non-inverting: 1 + R_f/R₁', 'voltage follower'], v: 0 }, { k: 'Rf', l: 'R_f (kΩ)', min: 1, max: 100, st: 1, v: 20 }, { k: 'R1', l: 'R₁ (kΩ)', min: 1, max: 100, st: 1, v: 10 }, { k: 'Vi', l: 'input peak (V)', min: 0.1, max: 10, st: 0.1, v: 2 }, { k: 'Vs', l: '±V_sat (V)', min: 3, max: 15, st: 0.5, v: 12 }, { k: 'SR', l: 'slew rate (V/µs)', min: 0.1, max: 20, st: 0.1, v: 0.5 }, { k: 'fk', l: 'f (kHz)', min: 0.1, max: 100, log: true, v: 10 }],
    panels: [{ xr: [0, 2], yr: function (p) { return [-p.Vs * 1.2, p.Vs * 1.2]; }, xl: 'cycles', yl: 'V', h: 270, draw: function (P, p) { P.fn(function (t) { return p.Vi * Math.sin(2 * Math.PI * t); }, C[0], { w: 1.6, label: 'v_in' }); P.line(oc(p), C[1], { w: 2.6 }); P.hline(p.Vs, P.mute); P.hline(-p.Vs, P.mute); } }],
    info: function (p) { var g = gain(p), fmax = p.SR * 1e6 / (2 * Math.PI * Math.min(p.Vs, Math.abs(g) * p.Vi)); return '<b>Gain</b> = ' + f(g) + ' · ideal output peak = ' + f(Math.abs(g) * p.Vi) + ' V' + (Math.abs(g) * p.Vi > p.Vs ? ' <b class="bad">(clipped at ±V_sat)</b>' : '') + ' · full-power bandwidth f_max = SR/(2πV_p) = ' + eng(fmax, 'Hz') + (p.fk * 1e3 > fmax ? ' <b class="bad">exceeded: the output is slew-limited (triangular)</b>' : '') + ' · ideal op-amp rules: no input current, and v₊ = v₋ (virtual short) while feedback is negative.'; },
    tasks: ['Raise the frequency until the sine turns into a triangle. That is slew-rate limiting, not a bandwidth limit.']
  });
  function gain(p) { return p.cfg === 0 ? -p.Rf / p.R1 : p.cfg === 1 ? 1 + p.Rf / p.R1 : 1; }
  function oc(p) { var g = gain(p), T = 1 / (p.fk * 1e3), N = 1200, dt = 2 * T / N, v = 0, sr = p.SR * 1e6, out = []; for (var k = 0; k < 3; k++) for (var i = 0; i <= N; i++) { var tgt = M.clamp(g * p.Vi * Math.sin(2 * Math.PI * i / N * 2), -p.Vs, p.Vs), d = M.clamp(tgt - v, -sr * dt, sr * dt); v += d; if (k === 2) out.push([i / N * 2, v]); } return out; }

  VZ.add('integrator', {
    type: 'plot', title: 'Op-amp integrator and differentiator',
    params: [{ k: 'm', l: 'circuit', opts: ['integrator: v_o = −(1/RC)∫v_in dt', 'differentiator: v_o = −RC·dv_in/dt'], v: 0 }, { k: 'w', l: 'input', opts: ['square', 'sine', 'triangle'], v: 0 }, { k: 'RC', l: 'RC (ms)', min: 0.05, max: 5, log: true, v: 0.5 }, { k: 'fk', l: 'f (kHz)', min: 0.1, max: 5, log: true, v: 1 }],
    panels: [{ xr: [0, 2], yr: [-3, 3], xl: 'cycles (input ±1 V)', h: 260, draw: function (P, p) { var x = function (t) { var ph = t % 1; return p.w === 0 ? (ph < 0.5 ? 1 : -1) : p.w === 1 ? Math.sin(2 * Math.PI * t) : (ph < 0.5 ? -1 + 4 * ph : 3 - 4 * ph); }; P.fn(x, C[0], { w: 1.6, n: 1000 }); var T = 1 / (p.fk * 1e3), RC = p.RC * 1e-3, N = 1000, out = []; if (p.m === 0) { var acc = 0, raw = []; for (var i = 0; i <= N; i++) { raw.push(acc); acc += -x(i / N * 2) * (2 * T / N) / RC; } var mn = raw.reduce(function (a, b) { return a + b; }, 0) / raw.length; raw.forEach(function (v, i) { out.push([i / N * 2, v - mn]); }); } else { for (i = 1; i <= N; i++) { var t0 = (i - 1) / N * 2, t1 = i / N * 2; var d = -(x(t1) - x(t0)) / ((t1 - t0) * T) * RC; out.push([t1, M.clamp(d, -2.9, 2.9)]); } } P.line(out, C[1], { w: 2.4 }); } }],
    info: function (p) { var T = 1 / (p.fk * 1e3), RC = p.RC * 1e-3; return (p.m === 0 ? 'A square wave integrates to a triangle of peak-to-peak V·T/(2RC) = ' + f(T / (2 * RC)) + ' V. A sine of amplitude 1 gives amplitude 1/(ωRC) = ' + f(1 / (2 * Math.PI * p.fk * 1e3 * RC)) + ' with a +90° shift. A practical integrator needs a resistor across C to limit DC gain.' : 'The differentiator turns a triangle into a square of height RC·slope = ' + f(RC * 4 / T) + ' V and a square into spikes. Its gain rises with frequency (ωRC), so it amplifies noise; practical versions add a series input resistor.'); },
    tasks: ['Integrate a square wave, then switch to a triangle input on the differentiator. The two operations undo each other.']
  });

  VZ.add('actfilter', {
    type: 'plot', title: 'Second-order active filters: low-pass, high-pass, band-pass, notch',
    params: [{ k: 'ty', l: 'type', opts: ['low-pass', 'high-pass', 'band-pass', 'notch'], v: 0 }, { k: 'f0', l: 'f₀ (Hz)', min: 10, max: 1e4, log: true, v: 1000 }, { k: 'Q', l: 'Q', min: 0.3, max: 10, log: true, v: 0.707 }, { k: 'K', l: 'gain K', min: 1, max: 10, st: 0.1, v: 1 }],
    panels: [{ xr: [1, 1e5], logx: true, yr: [-60, 30], xl: 'f (Hz)', yl: '|H| (dB)', h: 280, draw: function (P, p) { P.fn(function (fq) { return M.db(M.cabs(Hf(p, fq))); }, C[0], { w: 2.6, n: 800 }); P.vline(p.f0, C[2], 'f₀'); P.hline(M.db(p.K) - 3, P.mute, '−3 dB'); } }],
    info: function (p) { return 'H(s) = K·{ω₀², s², (ω₀/Q)s, s² + ω₀²}/(s² + (ω₀/Q)s + ω₀²). Peak at f₀ for Q > 0.707: gain = KQ (LP/HP). Q = 0.707 is the maximally flat Butterworth response. Band-pass bandwidth = f₀/Q = ' + eng(p.f0 / p.Q, 'Hz') + '. Equal-component Sallen–Key: f₀ = 1/(2πRC), Q = 1/(3 − K), so K = 3 makes it oscillate. Roll-off is 40 dB/dec (second order).'; },
    tasks: ['Raise Q to 5 on the low-pass. A resonant peak of about +14 dB appears at f₀.']
  });
  function Hf(p, fq) { var s = [0, fq / p.f0], d = M.cadd(M.cadd(M.cmul(s, s), M.cdiv(s, [p.Q, 0])), [1, 0]), n = [[1, 0], M.cmul(s, s), M.cdiv(s, [p.Q, 0]), M.cadd(M.cmul(s, s), [1, 0])][p.ty]; return M.cmul([p.K, 0], M.cdiv(n, d)); }

  VZ.add('schmitt', {
    type: 'plot', title: 'Comparator vs Schmitt trigger with a noisy input',
    params: [{ k: 'hy', l: 'positive feedback (hysteresis)', chk: true, v: 1 }, { k: 'R1', l: 'R₁ (kΩ) (+in to V_ref)', min: 1, max: 100, st: 1, v: 10 }, { k: 'R2', l: 'R₂ (kΩ) (output to +in)', min: 1, max: 200, st: 1, v: 47 }, { k: 'Vref', l: 'V_ref (V)', min: -5, max: 5, st: 0.1, v: 0 }, { k: 'Vs', l: '±V_sat (V)', min: 5, max: 15, st: 0.5, v: 12 }, { k: 'nz', l: 'noise (V rms)', min: 0, max: 1.5, st: 0.05, v: 0.4 }],
    panels: [{ xr: [0, 2], yr: function (p) { return [-p.Vs * 1.15, p.Vs * 1.15]; }, xl: 'cycles', h: 230, draw: function (P, p) { var s = sch(p); P.line(s.inp, C[0], { w: 1.2 }); P.line(s.out, C[1], { w: 2.4 }); var th = thr(p); P.hline(th[0], C[2], 'V_UT'); P.hline(th[1], C[3], 'V_LT'); } },
      { xr: [-6, 6], yr: function (p) { return [-p.Vs * 1.15, p.Vs * 1.15]; }, xl: 'v_in (V)', yl: 'v_out', h: 230, draw: function (P, p) { var th = thr(p); P.line([[-6, p.Vs], [th[0], p.Vs], [th[0], -p.Vs], [6, -p.Vs]], C[1], { w: 2.2 }); P.line([[6, -p.Vs], [th[1], -p.Vs], [th[1], p.Vs], [-6, p.Vs]], C[0], { w: 2.2, dash: true }); } }],
    info: function (p) { var th = thr(p); return 'Inverting Schmitt trigger: <b>V_UT</b> = (R₂V_ref + R₁V_sat)/(R₁+R₂) = ' + f(th[0]) + ' V, <b>V_LT</b> = ' + f(th[1]) + ' V, <b>hysteresis</b> = 2R₁V_sat/(R₁+R₂) = ' + f(th[0] - th[1]) + ' V. ' + (p.hy ? 'Noise smaller than the hysteresis cannot cause false switching.' : '<b class="bad">Without hysteresis</b> the output chatters every time noise re-crosses the threshold.') + ' Adding an RC from the output to the − input makes an astable multivibrator with T = 2RC·ln((1+β)/(1−β)), β = R₁/(R₁+R₂).'; },
    tasks: ['Turn off the hysteresis with noise at 0.4 V. Count the extra transitions.', 'Make the hysteresis larger than the peak noise (about 3σ) and the chatter disappears.']
  });
  function thr(p) { if (!p.hy) return [p.Vref, p.Vref]; var a = p.R1 / (p.R1 + p.R2), b = p.R2 / (p.R1 + p.R2); return [b * p.Vref + a * p.Vs, b * p.Vref - a * p.Vs]; }
  function sch(p) { var r = M.rng(7), th = thr(p), st = 1, inp = [], out = []; for (var i = 0; i <= 1200; i++) { var t = i / 600, v = 5 * Math.sin(2 * Math.PI * t) + p.nz * M.gauss(r); if (st === 1 && v > th[0]) st = -1; else if (st === -1 && v < th[1]) st = 1; inp.push([t, v]); out.push([t, st * p.Vs]); } return { inp: inp, out: out }; }

  VZ.add('oscillator', {
    type: 'plot', title: 'Oscillators and the Barkhausen criterion: loop gain = 1∠0°',
    params: [{ k: 'ty', l: 'feedback network', opts: ['Wien bridge (needs A = 3, non-inverting)', 'RC phase shift, 3 sections (needs A = −29)'], v: 0 }, { k: 'R', l: 'R (kΩ)', min: 1, max: 100, st: 1, v: 10 }, { k: 'Cn', l: 'C (nF)', min: 1, max: 100, st: 1, v: 16 }, { k: 'A', l: '|amplifier gain|', min: 1, max: 40, st: 0.1, v: 3 }],
    panels: [{ xr: [10, 1e5], logx: true, yr: [-60, 20], xl: 'f (Hz)', yl: '|Aβ| (dB)', h: 210, draw: function (P, p) { P.fn(function (fq) { return M.db(p.A * M.cabs(beta(p, fq))); }, C[0], { w: 2.4 }); P.hline(0, P.mute, '0 dB'); P.vline(f0(p), C[2], 'f₀'); } },
      { xr: [10, 1e5], logx: true, yr: [-200, 200], xl: 'f (Hz)', yl: '∠β (deg)', h: 190, draw: function (P, p) { P.fn(function (fq) { return M.carg(beta(p, fq)) * 180 / Math.PI; }, C[1], { w: 2.4 }); P.vline(f0(p), C[2]); } }],
    info: function (p) { var g = p.A * M.cabs(beta(p, f0(p))); return '<b>f₀</b> = ' + (p.ty === 0 ? '1/(2πRC)' : '1/(2πRC√6)') + ' = ' + eng(f0(p), 'Hz') + ' · |β(f₀)| = ' + (p.ty === 0 ? '1/3' : '1/29') + ' · loop gain at f₀ = ' + f(g) + ' → ' + (g > 1.02 ? 'oscillation grows until the amplifier saturates (amplitude control needed)' : g < 0.98 ? 'oscillation dies out' : 'sustained oscillation') + '. At f₀ the network phase is ' + (p.ty === 0 ? '0°, so the amplifier must be non-inverting.' : '180°, so the amplifier must be inverting.') + ' Colpitts: f₀ = 1/(2π√(L·C₁C₂/(C₁+C₂))); Hartley: f₀ = 1/(2π√((L₁+L₂)C)).'; },
    tasks: ['Set A slightly above 3 for the Wien bridge. The 0 dB crossing lands exactly at f₀.']
  });
  function f0(p) { var RC = p.R * 1e3 * p.Cn * 1e-9; return p.ty === 0 ? 1 / (2 * Math.PI * RC) : 1 / (2 * Math.PI * RC * Math.sqrt(6)); }
  function beta(p, fq) { var x = 2 * Math.PI * fq * p.R * 1e3 * p.Cn * 1e-9; if (p.ty === 0) return M.cdiv([1, 0], [3, x - 1 / x]); return M.cdiv([1, 0], [1 - 5 / (x * x), -(6 / x - 1 / (x * x * x))]); }

  VZ.add('miller', {
    type: 'plot', title: 'Miller effect: why C_µ dominates the high-frequency response',
    params: [{ k: 'Av', l: '|mid-band gain| A_v', min: 1, max: 300, st: 1, v: 100 }, { k: 'Cmu', l: 'C_µ (pF)', min: 0.1, max: 10, st: 0.1, v: 2 }, { k: 'Cpi', l: 'C_π (pF)', min: 1, max: 50, st: 0.5, v: 10 }, { k: 'Rs', l: "R_sig' (kΩ)", min: 0.1, max: 20, st: 0.1, v: 2 }],
    panels: [{ xr: [1e3, 1e10], logx: true, yr: [0, 60], xl: 'f (Hz)', yl: '|gain| (dB)', h: 260, draw: function (P, p) { var fm = fh(p, true), fn = fh(p, false); P.fn(function (fq) { return M.db(p.Av / Math.hypot(1, fq / fm)); }, C[1], { w: 2.6, label: 'with Miller' }); P.fn(function (fq) { return M.db(p.Av / Math.hypot(1, fq / fn)); }, C[0], { w: 1.6, dash: true, label: 'C_µ ignored' }); P.vline(fm, C[1], 'f_H'); } }],
    info: function (p) { var Cin = p.Cpi + p.Cmu * (1 + p.Av); return '<b>C_in</b> = C_π + C_µ(1 + A_v) = ' + f(Cin) + ' pF (C_µ is multiplied ' + f(1 + p.Av) + '×) · <b>f_H</b> ≈ 1/(2πR_sig\'C_in) = ' + eng(fh(p, true), 'Hz') + ' vs ' + eng(fh(p, false), 'Hz') + ' without Miller · output-side Miller capacitance ≈ C_µ(1 + 1/A_v). A cascode (CE + CB) keeps the CE gain ≈ 1 and so removes the Miller multiplication. Miller compensation in op-amps uses this effect on purpose (pole splitting).'; },
    tasks: ['Double A_v. The bandwidth nearly halves, so the gain–bandwidth product stays roughly constant.']
  });
  function fh(p, mil) { var C_ = (p.Cpi + (mil ? p.Cmu * (1 + p.Av) : 0)) * 1e-12; return 1 / (2 * Math.PI * p.Rs * 1e3 * C_); }
})();
