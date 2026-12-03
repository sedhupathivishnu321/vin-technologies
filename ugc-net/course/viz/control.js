/* Control Systems visualizations */
(function () {
  var C = VZ.C, f = VZ.f, M = VZ.M;

  VZ.add('feedback', {
    type: 'plot', title: 'Why feedback? Open loop vs closed loop for G(s) = K/(s + a)',
    params: [{ k: 'K', l: 'forward gain K', min: 0.5, max: 50, st: 0.5, v: 10 }, { k: 'a', l: 'plant pole a', min: 0.2, max: 5, st: 0.1, v: 1 }, { k: 'H', l: 'feedback H', min: 0, max: 1, st: 0.01, v: 1 }, { k: 'dG', l: 'plant change ΔK/K (%)', min: -50, max: 50, st: 1, v: 20 }, { k: 'd', l: 'step disturbance at output', min: 0, max: 1, st: 0.05, v: 0.3 }],
    panels: [{ xr: [0, 6], yr: function (p) { return [0, Math.max(1.4, p.K / p.a * 1.2 * (1 + Math.max(0, p.dG) / 100) + p.d)]; }, xl: 't (s)', yl: 'output', h: 280, draw: function (P, p) {
      /* open loop is pre-scaled to the same nominal DC gain as the closed loop */
      var norm = (p.K / (p.a + p.K * p.H)) / (p.K / p.a);
      var ol = function (t, k) { return k / p.a * (1 - Math.exp(-p.a * t)) * norm + (t > 3 ? p.d : 0); }, cl = function (t, k) { var den = p.a + k * p.H, y = k / den * (1 - Math.exp(-den * t)); if (t > 3) y += p.d * p.a / den + p.d * (1 - p.a / den) * Math.exp(-den * (t - 3)); return y; };
      P.fn(function (t) { return ol(t, p.K); }, C[0], { w: 2, label: 'open loop' }); P.fn(function (t) { return ol(t, p.K * (1 + p.dG / 100)); }, C[0], { w: 1.2, dash: true });
      P.fn(function (t) { return cl(t, p.K); }, C[1], { w: 2.6, label: 'closed loop' }); P.fn(function (t) { return cl(t, p.K * (1 + p.dG / 100)); }, C[1], { w: 1.2, dash: true }); P.vline(3, P.mute, 'disturbance');
    } }],
    info: function (p) { var L = p.K * p.H / p.a, T = p.K / (p.a + p.K * p.H); return '<b>T(s)</b> = G/(1 + GH) = ' + f(p.K) + '/(s + ' + f(p.a + p.K * p.H) + ') · DC gain ' + f(T) + ' · <b>time constant</b> 1/(a + KH) = ' + f(1 / (p.a + p.K * p.H)) + ' s vs open loop 1/a = ' + f(1 / p.a) + ' s (faster by 1 + loop gain = ' + f(1 + L) + ') · <b>sensitivity</b> S = 1/(1 + GH) = ' + f(1 / (1 + L)) + ' at DC: a ' + p.dG + '% change in K gives only ' + f(p.dG / (1 + L)) + '% change in the closed-loop output (dashed curves) · output disturbance is reduced by the same factor. The open-loop curve is pre-scaled to the same nominal gain for a fair comparison.'; },
    tasks: ['Set H = 0 (open loop). The dashed curve now moves the full ±20%.', 'Raise K. The closed loop gets faster and less sensitive. Too much gain in a higher-order loop causes instability.']
  });

  VZ.add('msd', {
    type: 'plot', title: 'Mass–spring–damper: m ẍ + b ẋ + k x = F(t)',
    params: [{ k: 'm', l: 'mass m (kg)', min: 0.1, max: 5, st: 0.1, v: 1 }, { k: 'b', l: 'damping b (N·s/m)', min: 0, max: 10, st: 0.1, v: 1 }, { k: 'k', l: 'stiffness k (N/m)', min: 0.5, max: 40, st: 0.5, v: 10 }, { k: 'F', l: 'step force F (N)', min: 0, max: 20, st: 0.5, v: 10 }],
    panels: [{ xr: [0, 10], yr: function (p) { return [0, p.F / p.k * 2.1 + 0.01]; }, xl: 't (s)', yl: 'x (m)', h: 260, draw: function (P, p) { P.line(M.stepTF([p.F], [p.m, p.b, p.k], 10, 800), C[0], { w: 2.6 }); P.hline(p.F / p.k, C[2], 'F/k'); } }],
    info: function (p) { var wn = Math.sqrt(p.k / p.m), z = p.b / (2 * Math.sqrt(p.k * p.m)); return 'X(s)/F(s) = 1/(ms² + bs + k) · <b>ωₙ</b> = √(k/m) = ' + f(wn) + ' rad/s · <b>ζ</b> = b/(2√(km)) = ' + f(z) + ' · steady state x = F/k = ' + f(p.F / p.k) + ' m.<br><b>Analogies</b>. Force–voltage: m ↔ L, b ↔ R, k ↔ 1/C, x ↔ q, velocity ↔ current. Force–current: m ↔ C, b ↔ 1/R, k ↔ 1/L, velocity ↔ voltage.'; },
    tasks: ['Find the b that gives critical damping: b = 2√(km).']
  });

  VZ.add('testsig', {
    type: 'plot', title: 'Standard test inputs and a first-order system’s response, G = 1/(τs + 1)',
    params: [{ k: 'in', l: 'input', opts: ['unit impulse δ(t)', 'unit step u(t)', 'unit ramp t·u(t)', 'unit parabola (t²/2)u(t)'], v: 2 }, { k: 'tau', l: 'τ (s)', min: 0.1, max: 3, st: 0.05, v: 1 }],
    panels: [{ xr: [0, 8], yr: function (p) { return [0, [1 / p.tau * 1.1, 1.2, 8, 32][p.in]]; }, xl: 't (s)', h: 270, draw: function (P, p) { var T = p.tau, r = [null, function () { return 1; }, function (t) { return t; }, function (t) { return t * t / 2; }][p.in], c = [function (t) { return Math.exp(-t / T) / T; }, function (t) { return 1 - Math.exp(-t / T); }, function (t) { return t - T + T * Math.exp(-t / T); }, function (t) { return t * t / 2 - T * t + T * T * (1 - Math.exp(-t / T)); }][p.in]; if (r) P.fn(r, P.mute, { w: 1.4, dash: true, label: 'r(t)' }); P.fn(c, C[0], { w: 2.6, label: 'c(t)' }); } }],
    info: function (p) { return ['Impulse response h(t) = (1/τ)e^(−t/τ), the derivative of the step response. Its Laplace transform is the transfer function itself.', 'Step response 1 − e^(−t/τ): reaches 63.2% at τ, settles (2%) in 4τ, steady-state error 0.', 'Ramp response t − τ + τe^(−t/τ): the output follows with a constant lag; steady-state error = τ = ' + f(p.tau) + ' (a type-0 closed loop seen as a type-1 open loop).', 'Parabolic input: the error grows without bound for a first-order system (needs type ≥ 2 to follow).'][p.in] + ' The responses to step, ramp and parabola are successive integrals of each other.'; },
    tasks: ['Compare the ramp lag with τ. They are equal.']
  });

  VZ.add('ess', {
    type: 'plot', title: 'Steady-state error, system type and error constants (unity feedback)',
    params: [{ k: 'ty', l: 'system type N', opts: ['type 0: K/((s+1)(0.5s+1))', 'type 1: K/(s(s+2))', 'type 2: K(s+0.5)/(s²(s+3))'], v: 1 }, { k: 'K', l: 'K', min: 0.5, max: 20, st: 0.5, v: 4 }, { k: 'in', l: 'input', opts: ['unit step', 'unit ramp', 'unit parabola'], v: 1 }],
    panels: [{ xr: [0, 12], yr: function (p) { return [0, [1.8, 13, 75][p.in]]; }, xl: 't (s)', h: 280, draw: function (P, p) { var tf = sys(p), r = [function () { return 1; }, function (t) { return t; }, function (t) { return t * t / 2; }][p.in]; P.fn(r, P.mute, { w: 1.4, dash: true, label: 'r(t)' }); var num = tf.n, den = M.padd(tf.d, tf.n); P.line(M.stepTF(num, den, 12, 1500, r), C[0], { w: 2.6, label: 'c(t)' }); } }],
    info: function (p) { var c = consts(p), e = [1 / (1 + c.Kp), 1 / c.Kv, 1 / c.Ka][p.in]; return '<b>Kp</b> = lim G(s) = ' + f(c.Kp) + ', <b>Kv</b> = lim sG(s) = ' + f(c.Kv) + ', <b>Ka</b> = lim s²G(s) = ' + f(c.Ka) + ' (s → 0) · <b>e_ss</b> = ' + ['1/(1 + Kp)', '1/Kv', '1/Ka'][p.in] + ' = <b>' + f(e) + '</b>. Rule: an input of type tⁿ needs system type > n for zero error, gives a finite error when type = n, and an infinite error when type < n (if the loop is stable).'; },
    tasks: ['A type-1 system with a ramp input has error 1/Kv. Doubling K halves it.', 'Feed a step to the type-0 system. The error is 1/(1 + K).']
  });
  function sys(p) { return [{ n: [p.K], d: [0.5, 1.5, 1] }, { n: [p.K], d: [1, 2, 0] }, { n: [p.K, 0.5 * p.K], d: [1, 3, 0, 0] }][p.ty]; }
  function consts(p) { return [{ Kp: p.K, Kv: 0, Ka: 0 }, { Kp: Infinity, Kv: p.K / 2, Ka: 0 }, { Kp: Infinity, Kv: Infinity, Ka: p.K * 0.5 / 3 }][p.ty]; }

  VZ.add('routh', {
    type: 'html', title: 'Routh–Hurwitz table builder (handles zero pivots and zero rows)',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p" style="flex:1"><span class="vz-pl">characteristic polynomial coefficients, highest power first (use K for a gain, e.g. 1 6 11 6+K)</span><input id="rc" value="1 2 3 4 5"></label><label class="vz-p"><span class="vz-pl">K (if used)</span><input id="rk" type="number" value="10"></label></div><div id="ro"></div>';
      var go = function () {
        var K = +el.querySelector('#rk').value || 0, raw = el.querySelector('#rc').value.trim().split(/[\s,]+/), co;
        try { co = raw.map(function (s) { return Function('K', 'return (' + s.replace(/[^0-9K+\-*/.()e]/g, '') + ')')(K); }); } catch (e) { el.querySelector('#ro').innerHTML = '<p class="bad">Could not read the coefficients.</p>'; return; }
        if (co.some(function (x) { return !isFinite(x); }) || co.length < 2) { el.querySelector('#ro').innerHTML = '<p class="bad">Enter at least two numeric coefficients.</p>'; return; }
        var n = co.length - 1, w = Math.ceil((n + 1) / 2), rows = [[], []], notes = [], eps = 1e-6;
        for (var i = 0; i <= n; i++) rows[i % 2].push(co[i]); rows.forEach(function (r) { while (r.length < w) r.push(0); });
        for (var r = 2; r <= n; r++) {
          var a = rows[r - 2], b = rows[r - 1];
          if (b.every(function (x) { return Math.abs(x) < 1e-12; })) { var ord = n - r + 2, aux = a.map(function (x, k) { return x * (ord - 2 * k); }); notes.push('Row s^' + (n - r + 1) + ' was all zeros: replaced by the derivative of the auxiliary polynomial from row s^' + ord + ' (symmetric roots, e.g. on the jω-axis).'); rows[r - 1] = b = aux.slice(0, w); }
          if (Math.abs(b[0]) < 1e-12) { b[0] = eps; notes.push('Zero first element in row s^' + (n - r + 1) + ': replaced by ε → 0⁺.'); }
          var nr = []; for (var k = 0; k < w; k++) nr.push(((b[0] * (a[k + 1] || 0)) - (a[0] * (b[k + 1] || 0))) / b[0]); rows.push(nr);
        }
        rows = rows.slice(0, n + 1); var fc = rows.map(function (r) { return r[0]; }), ch = 0; for (i = 1; i < fc.length; i++) if (Math.sign(fc[i]) !== Math.sign(fc[i - 1]) && Math.abs(fc[i]) > 1e-12 && Math.abs(fc[i - 1]) > 1e-12) ch++;
        var rts = M.roots(co), rhp = rts.filter(function (z) { return z[0] > 1e-7; }).length, jw = rts.filter(function (z) { return Math.abs(z[0]) <= 1e-7; }).length;
        el.querySelector('#ro').innerHTML = '<table class="vz-tab routh">' + rows.map(function (r, i) { return '<tr><th>s^' + (n - i) + '</th>' + r.map(function (x, k) { return '<td' + (k === 0 ? ' class="fc"' : '') + '>' + (Math.abs(x - eps) < 1e-9 ? 'ε' : f(x)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table><div class="vz-info">First-column sign changes = <b>' + ch + '</b> = number of right-half-plane roots. ' + (ch === 0 && !notes.some(function (s) { return /zeros/.test(s); }) ? '<b>Stable</b>.' : ch ? '<b class="bad">Unstable</b>.' : 'Marginally stable (roots on the jω-axis).') + (notes.length ? '<br>' + notes.join('<br>') : '') + '<br>Numerical roots: ' + rts.map(function (z) { return f(z[0]) + (z[1] ? (z[1] > 0 ? ' + j' : ' − j') + f(Math.abs(z[1])) : ''); }).join(', ') + ' (' + rhp + ' in the RHP, ' + jw + ' on the jω-axis).<br>Necessary condition: all coefficients present and of the same sign.</div>';
      };
      el.querySelectorAll('input').forEach(function (i) { i.oninput = go; }); go();
    },
    tasks: ['Type 1 6 11 6+K and find the K at which the s¹ row becomes 0. That is K_max = 60, and ω follows from the auxiliary equation 6s² + 66 = 0.', 'Try 1 1 2 2 3 (a zero pivot appears).']
  });

  VZ.add('rootlocus', {
    type: 'plot', title: 'Root locus of 1 + K·N(s)/D(s) = 0 (closed-loop poles as K grows)',
    params: [{ k: 'pre', l: 'open-loop G(s)', opts: ['1/(s(s+2)(s+4))', '(s+1)/(s(s+2)(s+5))', '1/(s(s+1))', '1/((s+1)(s²+2s+5))', '(s+3)/((s+1)(s+2))', '1/(s(s+4)(s²+4s+20))'], v: 0 }, { k: 'K', l: 'K', min: 0.1, max: 400, log: true, v: 10 }],
    panels: [{ xr: [-8, 3], yr: [-7, 7], eq: true, xl: 'σ', yl: 'jω', h: 360, draw: function (P, p) { var g = RL[p.pre], pl = M.roots(g.d), zr = M.roots(g.n); var Ks = []; for (var i = 0; i <= 260; i++) Ks.push(Math.pow(10, -3 + 6.5 * i / 260)); Ks.forEach(function (K) { var r = M.roots(M.padd(g.d, g.n.map(function (x) { return x * K; }))); P.pts(r, C[0], 1.6); }); P.cross(pl, C[1], 7); P.ring(zr, C[2], 6); P.pts(M.roots(M.padd(g.d, g.n.map(function (x) { return x * p.K; }))), C[3], 6); } }],
    info: function (p) { var g = RL[p.pre], cl = M.roots(M.padd(g.d, g.n.map(function (x) { return x * p.K; }))), pl = M.roots(g.d), zr = M.roots(g.n), na = pl.length - zr.length, cen = (pl.reduce(function (s, z) { return s + z[0]; }, 0) - zr.reduce(function (s, z) { return s + z[0]; }, 0)) / (na || 1), st = cl.every(function (z) { return z[0] < -1e-9; });
      return 'Closed-loop poles at K = ' + f(p.K) + ' (gold): ' + cl.map(function (z) { return f(z[0]) + (Math.abs(z[1]) > 1e-6 ? (z[1] > 0 ? '+j' : '−j') + f(Math.abs(z[1])) : ''); }).join(', ') + ' → <b>' + (st ? 'stable' : 'unstable') + '</b>.<br>Rules: the locus starts at the poles (×) at K = 0 and ends at the zeros (○) or at infinity. There are ' + na + ' asymptotes at angles (2q+1)·180°/' + na + ' meeting at centroid σ = (Σp − Σz)/(P − Z) = ' + f(cen) + '. A real-axis point is on the locus if an odd number of poles and zeros lie to its right. Breakaway points satisfy dK/ds = 0. The jω-crossing comes from Routh.'; },
    tasks: ['For 1/(s(s+2)(s+4)), find the K where the locus crosses the jω-axis. Routh gives K = 48 and ω = √8.', 'Adding a zero (second option) pulls the locus to the left, which helps stability.']
  });
  var RL = [{ n: [1], d: M.pmul([1, 0], M.pmul([1, 2], [1, 4])) }, { n: [1, 1], d: M.pmul([1, 0], M.pmul([1, 2], [1, 5])) }, { n: [1], d: [1, 1, 0] }, { n: [1], d: M.pmul([1, 1], [1, 2, 5]) }, { n: [1, 3], d: M.pmul([1, 1], [1, 2]) }, { n: [1], d: M.pmul(M.pmul([1, 0], [1, 4]), [1, 4, 20]) }];

  VZ.add('nyquist', {
    type: 'plot', title: 'Nyquist plot of G(s) = K / [sᴺ (1 + sT₁)(1 + sT₂)]',
    params: [{ k: 'K', l: 'K', min: 0.1, max: 50, log: true, v: 2 }, { k: 'N', l: 'type N', min: 0, max: 1, st: 1, v: 1 }, { k: 'T1', l: 'T₁ (s)', min: 0.05, max: 5, log: true, v: 1 }, { k: 'T2', l: 'T₂ (s)', min: 0, max: 5, st: 0.05, v: 0.5 }],
    panels: [{ xr: [-4, 2], yr: [-3.5, 3.5], eq: true, xl: 'Re G', yl: 'Im G', h: 360, draw: function (P, p) { var pts = [], neg = []; for (var i = 0; i <= 1500; i++) { var w = Math.pow(10, -2.5 + 5.5 * i / 1500), g = Gn(p, w); pts.push(g); neg.push([g[0], -g[1]]); } P.line(pts, C[0], { w: 2.4 }); P.line(neg, C[0], { w: 1.4, dash: true }); P.cross([[-1, 0]], C[1], 7); P.circle(0, 0, 1, P.mute, { dash: true, w: 1 }); var m = nm(p); if (m.wpc) P.pts([[-1 / Math.pow(10, m.gm / 20), 0]], C[3], 5); } }],
    info: function (p) { var m = nm(p); return 'Solid: ω from 0⁺ to ∞; dashed: its mirror image (negative ω). ' + (p.N ? 'With a pole at the origin the plot starts at infinity and is closed by an infinite semicircle.' : '') + ' Nyquist criterion: Z = N + P. With P = 0 open-loop RHP poles, the closed loop is stable if the plot does not encircle −1. <b>GM</b> = ' + (m.wpc ? f(m.gm) + ' dB (the plot crosses the negative real axis at ' + f(-1 / Math.pow(10, m.gm / 20)) + ')' : '∞ (no crossing of the negative real axis)') + ' · <b>PM</b> = ' + (m.wgc ? f(m.pm) + '° (where |G| = 1, the dashed unit circle)' : '—') + ' → ' + ((m.wpc ? m.gm > 0 : true) && (m.wgc ? m.pm > 0 : true) ? '<b>stable</b>' : '<b class="bad">unstable</b>') + '.'; },
    tasks: ['With N = 1 and T₁ = 1, T₂ = 0.5, raise K until the curve passes through −1. That happens at K = (T₁+T₂)/(T₁T₂) = 3.', 'Set T₂ = 0. The phase never reaches −180°, so the gain margin is infinite.']
  });
  function Gn(p, w) { var s = [0, w], d = M.cmul(M.cadd([1, 0], M.cmul(s, [p.T1, 0])), M.cadd([1, 0], M.cmul(s, [p.T2, 0]))); if (p.N) d = M.cmul(d, s); return M.cdiv([p.K, 0], d); }
  function nm(p) { var r = {}, pm = null, pp = null; for (var i = 0; i <= 4000; i++) { var w = Math.pow(10, -3 + 6 * i / 4000), g = Gn(p, w), mag = M.cabs(g), ph = -90 * p.N - (Math.atan(w * p.T1) + Math.atan(w * p.T2)) * 180 / Math.PI; if (pm != null && pm > 1 && mag <= 1 && !r.wgc) { r.wgc = w; r.pm = 180 + ph; } if (pp != null && pp > -180 && ph <= -180 && !r.wpc) { r.wpc = w; r.gm = -M.db(mag); } pm = mag; pp = ph; } return r; }

  VZ.add('pid', {
    type: 'plot', title: 'P, PI, PD and PID control of the plant 1/((s+1)(s+2))',
    params: [{ k: 'Kp', l: 'K_p', min: 0, max: 50, st: 0.5, v: 10 }, { k: 'Ki', l: 'K_i', min: 0, max: 40, st: 0.5, v: 0 }, { k: 'Kd', l: 'K_d', min: 0, max: 10, st: 0.1, v: 0 }],
    panels: [{ xr: [0, 8], yr: [0, 1.8], xl: 't (s)', yl: 'y(t)', h: 290, draw: function (P, p) { var num = [p.Kd, p.Kp, p.Ki], den = M.padd(M.pmul([1, 0], [1, 3, 2]), num); P.hline(1, P.mute); P.line(M.stepTF(num, den, 8, 1600), C[0], { w: 2.6 }); } }],
    info: function (p) { var num = [p.Kd, p.Kp, p.Ki], den = M.padd(M.pmul([1, 0], [1, 3, 2]), num), r = M.roots(den).filter(function (z) { return !(Math.abs(z[0]) < 1e-9 && Math.abs(z[1]) < 1e-9 && p.Ki === 0); }), st = r.every(function (z) { return z[0] < 1e-9; }), ess = p.Ki > 0 ? 0 : 1 / (1 + p.Kp / 2);
      return 'C(s) = K_p + K_i/s + K_d s · steady-state error to a step = ' + (p.Ki > 0 ? '<b>0</b> (integral action adds a pole at the origin, making the loop type 1)' : '1/(1 + K_p/2) = <b>' + f(ess) + '</b>') + ' · closed loop ' + (st ? 'stable' : '<b class="bad">unstable</b>') + '. P: faster, smaller error, more overshoot. I: removes the steady-state error but slows the response and adds overshoot. D: adds damping (phase lead) and amplifies noise.'; },
    tasks: ['With only P, the output never reaches 1. Add K_i = 10 to remove the error.', 'Add K_d = 2 to tame the overshoot.']
  });

  VZ.add('leadlag', {
    type: 'plot', title: 'Lead and lag compensators: C(s) = (1 + sT)/(1 + αsT)',
    params: [{ k: 'a', l: 'α (α < 1 lead, α > 1 lag)', min: 0.05, max: 20, log: true, v: 0.1 }, { k: 'T', l: 'T (s)', min: 0.01, max: 10, log: true, v: 0.5 }],
    panels: [{ xr: [0.01, 1e3], logx: true, yr: [-30, 30], xl: 'ω (rad/s)', yl: '|C| (dB)', h: 210, draw: function (P, p) { P.fn(function (w) { return M.db(M.cabs(Cl(p, w))); }, C[0], { w: 2.4 }); P.vline(1 / (p.T * Math.sqrt(p.a)), C[2], 'ω_m'); } },
      { xr: [0.01, 1e3], logx: true, yr: [-90, 90], xl: 'ω (rad/s)', yl: '∠C (deg)', h: 210, draw: function (P, p) { P.fn(function (w) { return M.carg(Cl(p, w)) * 180 / Math.PI; }, C[1], { w: 2.4 }); P.vline(1 / (p.T * Math.sqrt(p.a)), C[2]); } }],
    info: function (p) { var phm = Math.asin((1 - p.a) / (1 + p.a)) * 180 / Math.PI; return (p.a < 1 ? '<b>Lead</b>: zero at −1/T = ' + f(-1 / p.T) + ', pole at −1/(αT) = ' + f(-1 / (p.a * p.T)) + '. Maximum phase lead φ_m = sin⁻¹((1−α)/(1+α)) = ' + f(phm) + '° at ω_m = 1/(T√α) = ' + f(1 / (p.T * Math.sqrt(p.a))) + ' rad/s, where the gain is −10 log α = ' + f(-10 * Math.log10(p.a)) + ' dB. It improves PM and bandwidth (a speedier response) and behaves like PD.' : '<b>Lag</b>: maximum phase lag ' + f(-phm) + '°. Placed a decade below ω_gc, it lowers the high-frequency gain by 20 log α = ' + f(20 * Math.log10(p.a)) + ' dB, so the low-frequency gain (steady-state accuracy) can be raised without hurting PM. It behaves like PI.'); },
    tasks: ['Find the α that gives 40° of lead. sin 40° = (1−α)/(1+α) gives α ≈ 0.217.']
  });
  function Cl(p, w) { return M.cdiv([1, w * p.T], [1, w * p.a * p.T]); }

  VZ.add('phase', {
    type: 'plot', title: 'State-space phase portrait: ẋ = A x (2×2)',
    params: [{ k: 'a', l: 'a₁₁', min: -4, max: 4, st: 0.1, v: 0 }, { k: 'b', l: 'a₁₂', min: -4, max: 4, st: 0.1, v: 1 }, { k: 'c', l: 'a₂₁', min: -4, max: 4, st: 0.1, v: -2 }, { k: 'd', l: 'a₂₂', min: -4, max: 4, st: 0.1, v: -0.6 }],
    panels: [{ xr: [-3, 3], yr: [-3, 3], eq: true, xl: 'x₁', yl: 'x₂', h: 340, draw: function (P, p) { var fA = function (t, x) { return [p.a * x[0] + p.b * x[1], p.c * x[0] + p.d * x[1]]; }; var starts = []; for (var k = 0; k < 12; k++) { var an = k * Math.PI / 6; starts.push([2.6 * Math.cos(an), 2.6 * Math.sin(an)]); } starts.push([0.3, 0.1], [-0.3, -0.1]); starts.forEach(function (s, i) { var r = M.rk4(fA, s, 6, 500).map(function (q) { return q[1]; }).filter(function (x) { return Math.abs(x[0]) < 20 && Math.abs(x[1]) < 20; }); P.line(r, C[i % 2 ? 0 : 5], { w: 1.4 }); if (r.length > 3) { var e = r[Math.min(30, r.length - 1)], e0 = r[Math.min(26, r.length - 2)]; P.arrow(e0[0], e0[1], e[0], e[1], C[1], { head: 7, w: 1 }); } P.pts([s], C[3], 2.5); }); } }],
    info: function (p) { var tr = p.a + p.d, det = p.a * p.d - p.b * p.c, D = tr * tr - 4 * det, ty = det < 0 ? 'saddle point (unstable)' : D < 0 ? (Math.abs(tr) < 1e-9 ? 'centre (marginally stable, closed orbits)' : tr < 0 ? 'stable focus (spiral in)' : 'unstable focus (spiral out)') : (tr < 0 ? 'stable node' : 'unstable node'); return 'Eigenvalues of A: ' + (D >= 0 ? f((tr + Math.sqrt(D)) / 2) + ', ' + f((tr - Math.sqrt(D)) / 2) : f(tr / 2) + ' ± j' + f(Math.sqrt(-D) / 2)) + ' → <b>' + ty + '</b>. Characteristic equation |sI − A| = s² − (' + f(tr) + ')s + ' + f(det) + ' = 0. Solution x(t) = e^(At)x(0), with the state-transition matrix Φ(t) = L⁻¹[(sI − A)⁻¹]. Transfer function G(s) = C(sI − A)⁻¹B + D.'; },
    tasks: ['Set a₂₂ = 0 with a₁₂ = 1 and a₂₁ = −2 to get a centre (undamped oscillator).', 'Make the determinant negative. Trajectories escape along one eigenvector: a saddle.']
  });

  VZ.add('ctrb', {
    type: 'html', title: 'Controllability and observability (Kalman rank tests)',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p" style="flex:1"><span class="vz-pl">A (rows separated by ;)</span><input id="ca" value="0 1 0; 0 0 1; -6 -11 -6"></label><label class="vz-p"><span class="vz-pl">B (column)</span><input id="cb" value="0; 0; 1"></label><label class="vz-p"><span class="vz-pl">C (row)</span><input id="cc" value="1 0 0"></label></div><div id="co"></div>';
      var go = function () { try {
        var A = el.querySelector('#ca').value.split(';').map(function (r) { return r.trim().split(/[\s,]+/).map(Number); }), B = el.querySelector('#cb').value.split(';').map(function (r) { return +r.trim(); }), Cr = el.querySelector('#cc').value.trim().split(/[\s,]+/).map(Number), n = A.length;
        if (A.some(function (r) { return r.length !== n || r.some(isNaN); }) || B.length !== n || Cr.length !== n) throw 0;
        var mv = function (Mx, v) { return Mx.map(function (r) { return r.reduce(function (s, x, j) { return s + x * v[j]; }, 0); }); }, vm = function (v, Mx) { return v.map(function (_, j) { return v.reduce(function (s, x, i) { return s + x * Mx[i][j]; }, 0); }); };
        var Qc = [B], Qo = [Cr]; for (var i = 1; i < n; i++) { Qc.push(mv(A, Qc[i - 1])); Qo.push(vm(Qo[i - 1], A)); }
        var QcM = A.map(function (_, r) { return Qc.map(function (col) { return col[r]; }); }), rc = rank(QcM), ro = rank(Qo);
        var show = function (Mx) { return '<table class="vz-tab mono">' + Mx.map(function (r) { return '<tr>' + r.map(function (x) { return '<td>' + f(x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>'; };
        el.querySelector('#co').innerHTML = '<div class="vz-split"><div><b>Q_c = [B AB A²B …]</b>' + show(QcM) + '</div><div><b>Q_o = [C; CA; CA² …]</b>' + show(Qo) + '</div></div><div class="vz-info">rank Q_c = ' + rc + ' → <b>' + (rc === n ? 'completely controllable' : 'not controllable') + '</b> · rank Q_o = ' + ro + ' → <b>' + (ro === n ? 'completely observable' : 'not observable') + '</b> (n = ' + n + '). A pole-zero cancellation in the transfer function means some mode is uncontrollable or unobservable. In controllable canonical form the system is always controllable. Duality: (A, B) is controllable ⇔ (Aᵀ, Bᵀ) is observable.</div>';
      } catch (e) { el.querySelector('#co').innerHTML = '<p class="bad">Check the matrix sizes (A must be n×n, B n×1, C 1×n).</p>'; } };
      el.querySelectorAll('input').forEach(function (i) { i.oninput = go; }); go();
    },
    tasks: ['Change B to 1; 0; 0 for the companion matrix. Is it still controllable?', 'Try A = −1 0; 0 −2 with B = 1; 0. The second mode cannot be reached.']
  });
  function rank(Mx) { var m = Mx.map(function (r) { return r.slice(); }), rk = 0, rows = m.length, cols = m[0].length; for (var c = 0; c < cols && rk < rows; c++) { var piv = -1, best = 1e-9; for (var r = rk; r < rows; r++) if (Math.abs(m[r][c]) > best) { best = Math.abs(m[r][c]); piv = r; } if (piv < 0) continue; var t = m[rk]; m[rk] = m[piv]; m[piv] = t; for (r = 0; r < rows; r++) if (r !== rk) { var fct = m[r][c] / m[rk][c]; for (var k = c; k < cols; k++) m[r][k] -= fct * m[rk][k]; } rk++; } return rk; }

  VZ.add('mason', {
    type: 'form', title: "Mason's gain formula for a two-loop signal-flow graph",
    lead: 'Forward path P₁ = G₁G₂G₃ and a second path P₂ = G₄ (from input straight to node 3). Loops: L₁ = −G₁H₁ and L₂ = −G₂G₃H₂, with H₁ touching only G₁. Set any branch to 0 to remove it.',
    inputs: [{ k: 'G1', l: 'G₁', v: 2 }, { k: 'G2', l: 'G₂', v: 3 }, { k: 'G3', l: 'G₃', v: 1 }, { k: 'G4', l: 'G₄', v: 0.5 }, { k: 'H1', l: 'H₁', v: 0.5 }, { k: 'H2', l: 'H₂', v: 0.2 }],
    out: function (p) { var L1 = -p.G1 * p.H1, L2 = -p.G2 * p.G3 * p.H2, D = 1 - (L1 + L2) + L1 * L2, P1 = p.G1 * p.G2 * p.G3, P2 = p.G4, D1 = 1, D2 = 1 - L1; return '<p>Loops: L₁ = ' + f(L1) + ', L₂ = ' + f(L2) + '. They do not touch, so the pair product L₁L₂ = ' + f(L1 * L2) + ' enters Δ.</p><p><b>Δ</b> = 1 − (L₁ + L₂) + L₁L₂ = ' + f(D) + '</p><p>P₁ touches both loops, so Δ₁ = 1. P₂ (into node 3) does not touch L₁, so Δ₂ = 1 − L₁ = ' + f(D2) + '.</p><p><b>T = (P₁Δ₁ + P₂Δ₂)/Δ = ' + f((P1 * D1 + P2 * D2) / D) + '</b></p><p>Mason: T = ΣP_kΔ_k/Δ, with Δ = 1 − Σ(individual loops) + Σ(products of non-touching pairs) − Σ(triples) + …</p>'; },
    tasks: ['Set G₄ = 0 and H₂ = 0 and check against block-diagram reduction: G₁G₂G₃/(1 + G₁H₁).']
  });
})();
