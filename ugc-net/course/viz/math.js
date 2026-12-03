/* Engineering Mathematics visualizations */
(function () {
  var C = VZ.C, f = VZ.f;

  VZ.add('matrix', {
    type: 'plot', title: '2×2 matrix as a transformation: eigenvectors stay on their own line',
    lead: 'The blue square is the unit square after multiplying by A. Red arrows are the real eigenvectors scaled by their eigenvalues.',
    params: [{ k: 'a', l: 'a₁₁', min: -3, max: 3, st: 0.1, v: 2 }, { k: 'b', l: 'a₁₂', min: -3, max: 3, st: 0.1, v: 1 }, { k: 'c', l: 'a₂₁', min: -3, max: 3, st: 0.1, v: 1 }, { k: 'd', l: 'a₂₂', min: -3, max: 3, st: 0.1, v: 2 }],
    panels: [{ xr: [-5, 5], yr: [-4, 4], eq: true, h: 340, draw: function (P, p) {
      var A = function (x, y) { return [p.a * x + p.b * y, p.c * x + p.d * y]; };
      for (var k = -4; k <= 4; k++) { P.line([A(k, -4), A(k, 4)], C[0], { w: 0.7, a: 0.35 }); P.line([A(-4, k), A(4, k)], C[0], { w: 0.7, a: 0.35 }); }
      P.area([A(0, 0), A(1, 0), A(1, 1), A(0, 1)], C[0], 0.25);
      P.arrow(0, 0, p.a, p.c, C[0], { label: 'Ae₁' }); P.arrow(0, 0, p.b, p.d, C[2], { label: 'Ae₂' });
      var tr = p.a + p.d, det = p.a * p.d - p.b * p.c, D = tr * tr - 4 * det;
      if (D >= 0) [(tr + Math.sqrt(D)) / 2, (tr - Math.sqrt(D)) / 2].forEach(function (l) { var v = Math.abs(p.b) > 1e-9 ? [p.b, l - p.a] : (Math.abs(p.c) > 1e-9 ? [l - p.d, p.c] : (Math.abs(l - p.a) < 1e-9 ? [1, 0] : [0, 1])); var n = Math.hypot(v[0], v[1]); v = [v[0] / n, v[1] / n]; P.line([[-6 * v[0], -6 * v[1]], [6 * v[0], 6 * v[1]]], C[1], { w: 1, dash: true }); P.arrow(0, 0, l * v[0], l * v[1], C[1], { label: 'λ=' + l.toFixed(2) }); });
    } }],
    info: function (p) { var tr = p.a + p.d, det = p.a * p.d - p.b * p.c, D = tr * tr - 4 * det; var ev = D >= 0 ? ((tr + Math.sqrt(D)) / 2).toFixed(3) + ', ' + ((tr - Math.sqrt(D)) / 2).toFixed(3) : (tr / 2).toFixed(3) + ' ± j' + (Math.sqrt(-D) / 2).toFixed(3);
      return '<b>trace</b> = ' + f(tr) + ' (= λ₁+λ₂) · <b>det</b> = ' + f(det) + ' (= λ₁λ₂ = area scale factor) · <b>eigenvalues</b>: ' + ev + (Math.abs(det) < 1e-9 ? ' · <b class="bad">singular: the plane collapses to a line, rank &lt; 2</b>' : '') + (D < 0 ? ' · complex eigenvalues: the map rotates every vector, so no real eigen-direction exists.' : ''); },
    tasks: ['Make the matrix symmetric (a₁₂ = a₂₁). Notice the two eigenvectors are always perpendicular.', 'Set a₁₁=1, a₁₂=2, a₂₁=2, a₂₂=4. The determinant becomes 0 and the square flattens to a line.', 'Set a₁₁=0, a₁₂=−1, a₂₁=1, a₂₂=0 (90° rotation). Eigenvalues become ±j.']
  });

  var FN = [
    { n: 'x³ − 3x', f: function (x) { return x * x * x - 3 * x; }, d: function (x) { return 3 * x * x - 3; } },
    { n: 'sin x', f: Math.sin, d: Math.cos },
    { n: 'x² e^(−x)', f: function (x) { return x * x * Math.exp(-x); }, d: function (x) { return (2 * x - x * x) * Math.exp(-x); } },
    { n: 'ln(1+x²)', f: function (x) { return Math.log(1 + x * x); }, d: function (x) { return 2 * x / (1 + x * x); } }
  ];
  VZ.add('calculus', {
    type: 'plot', title: 'Derivative as slope, integral as area (Riemann sum)',
    params: [{ k: 'fn', l: 'f(x)', opts: FN.map(function (q) { return q.n; }), v: 0 }, { k: 'x0', l: 'tangent at x₀', min: -3, max: 3, st: 0.05, v: 1.2 }, { k: 'a', l: 'lower limit a', min: -3, max: 3, st: 0.1, v: -1 }, { k: 'b', l: 'upper limit b', min: -3, max: 3, st: 0.1, v: 2 }, { k: 'n', l: 'rectangles n', min: 1, max: 60, st: 1, v: 6 }],
    panels: [{ xr: [-3.2, 3.2], yr: [-4, 4], xl: 'x', yl: 'f(x)', h: 320, draw: function (P, p) {
      var F = FN[p.fn], a = Math.min(p.a, p.b), b = Math.max(p.a, p.b), n = Math.round(p.n), h = (b - a) / n;
      for (var i = 0; i < n; i++) { var xm = a + (i + 0.5) * h, y = F.f(xm); P.area([[a + i * h, 0], [a + i * h, y], [a + (i + 1) * h, y], [a + (i + 1) * h, 0]], C[3], 0.25); }
      P.fn(F.f, C[0], { w: 2.4 }); var m = F.d(p.x0), y0 = F.f(p.x0);
      P.fn(function (x) { return y0 + m * (x - p.x0); }, C[1], { w: 1.5, dash: true }); P.pts([[p.x0, y0]], C[1], 5);
    } }],
    info: function (p) { var F = FN[p.fn], a = Math.min(p.a, p.b), b = Math.max(p.a, p.b), n = Math.round(p.n), h = (b - a) / n, s = 0, ex = 0, N = 2000; for (var i = 0; i < n; i++) s += F.f(a + (i + 0.5) * h) * h; for (i = 0; i < N; i++) ex += F.f(a + (i + 0.5) * (b - a) / N) * (b - a) / N;
      return "<b>f′(x₀)</b> = " + f(F.d(p.x0)) + ' (slope of the red tangent) · <b>midpoint sum</b> with n=' + n + ': ' + f(s, 4) + ' · <b>∫ₐᵇ f dx</b> ≈ ' + f(ex, 4) + ' · error ' + f(Math.abs(s - ex)); },
    tasks: ['For x³ − 3x, slide x₀ until the tangent is flat. These are the stationary points x = ±1 (f′ = 0).', 'Increase n and watch the midpoint sum approach the exact integral. The error falls roughly as 1/n².', 'For sin x, set a = −3 and b = 3. The odd function integrates to zero.']
  });

  VZ.add('ode2', {
    type: 'plot', title: "Second-order linear ODE: y″ + 2ζω y′ + ω² y = 0",
    lead: 'The characteristic equation m² + 2ζωm + ω² = 0 decides the shape of the solution.',
    params: [{ k: 'z', l: 'damping ζ', min: 0, max: 2.5, st: 0.01, v: 0.3 }, { k: 'w', l: 'ω (rad/s)', min: 0.5, max: 6, st: 0.1, v: 2 }, { k: 'y0', l: 'y(0)', min: -2, max: 2, st: 0.1, v: 1 }, { k: 'v0', l: "y′(0)", min: -4, max: 4, st: 0.1, v: 0 }],
    panels: [{ xr: [0, 10], yr: [-2.2, 2.2], xl: 't', yl: 'y(t)', draw: function (P, p) {
      var r = VZ.M.rk4(function (t, x) { return [x[1], -2 * p.z * p.w * x[1] - p.w * p.w * x[0]]; }, [p.y0, p.v0], 10, 600);
      P.line(r.map(function (q) { return [q[0], q[1][0]]; }), C[0], { w: 2.4 });
      if (p.z < 1) { var a = p.z * p.w, A = Math.hypot(p.y0, (p.v0 + a * p.y0) / (p.w * Math.sqrt(1 - p.z * p.z))); P.fn(function (t) { return A * Math.exp(-a * t); }, C[1], { w: 1, dash: true }); P.fn(function (t) { return -A * Math.exp(-a * t); }, C[1], { w: 1, dash: true }); }
    } }, { xr: [-6, 2], yr: [-6, 6], eq: true, xl: 'Re m', yl: 'Im m', h: 230, draw: function (P, p) {
      var D = p.z * p.z - 1, a = -p.z * p.w; var R = D >= 0 ? [[a + p.w * Math.sqrt(D), 0], [a - p.w * Math.sqrt(D), 0]] : [[a, p.w * Math.sqrt(-D)], [a, -p.w * Math.sqrt(-D)]];
      P.circle(0, 0, p.w, P.mute, { dash: true }); P.cross(R, C[1], 6);
    } }],
    info: function (p) { var t = p.z === 0 ? 'undamped: pure oscillation at ω' : p.z < 1 ? 'under-damped: complex roots, decaying oscillation at ω_d = ω√(1−ζ²) = ' + f(p.w * Math.sqrt(1 - p.z * p.z)) + ' rad/s' : Math.abs(p.z - 1) < 0.005 ? 'critically damped: repeated root m = −ω, y = (A + Bt)e^(−ωt)' : 'over-damped: two real negative roots, no oscillation'; return '<b>roots</b> m = −ζω ± ω√(ζ²−1). ' + t + '.'; },
    tasks: ['Set ζ = 0 to get a sustained oscillation. The roots sit on the imaginary axis.', 'Set ζ = 1 for critical damping, the fastest return to zero without overshoot.', 'Raise ζ above 1. One root moves towards the origin and the response becomes sluggish.']
  });

  var FIELDS = [
    { n: 'F = (x, y) source', F: function (x, y, a) { return [x, y]; } },
    { n: 'F = (−y, x) rotation', F: function (x, y) { return [-y, x]; } },
    { n: 'F = (y, 0) shear flow', F: function (x, y) { return [y, 0]; } },
    { n: 'F = (x, −y) saddle', F: function (x, y) { return [x, -y]; } },
    { n: 'F = (x − αy, αx + y) spiral', F: function (x, y, a) { return [x - a * y, a * x + y]; } },
    { n: 'F = r̂ / r (line charge)', F: function (x, y) { var r2 = x * x + y * y + 0.05; return [x / r2, y / r2]; } }
  ];
  VZ.add('vfield', {
    type: 'plot', title: 'Vector field: divergence (spreading) and curl (rotation) at a probe point',
    params: [{ k: 'fi', l: 'field', opts: FIELDS.map(function (q) { return q.n; }), v: 1 }, { k: 'al', l: 'α', min: -2, max: 2, st: 0.1, v: 1 }, { k: 'px', l: 'probe x', min: -2.5, max: 2.5, st: 0.05, v: 1 }, { k: 'py', l: 'probe y', min: -2.5, max: 2.5, st: 0.05, v: 0.5 }],
    panels: [{ xr: [-3, 3], yr: [-3, 3], eq: true, h: 340, draw: function (P, p) {
      var F = FIELDS[p.fi].F, mx = 0, g = [];
      for (var x = -2.75; x <= 2.8; x += 0.5) for (var y = -2.75; y <= 2.8; y += 0.5) { var v = F(x, y, p.al); g.push([x, y, v]); mx = Math.max(mx, Math.hypot(v[0], v[1])); }
      g.forEach(function (q) { var s = 0.42 / (mx || 1); P.arrow(q[0], q[1], q[0] + q[2][0] * s, q[1] + q[2][1] * s, C[0], { w: 1.4, head: 6, a: 0.8 }); });
      P.circle(p.px, p.py, 0.25, C[1], { w: 2 });
    } }],
    info: function (p) { var F = FIELDS[p.fi].F, h = 1e-4, x = p.px, y = p.py; var dPdx = (F(x + h, y, p.al)[0] - F(x - h, y, p.al)[0]) / (2 * h), dQdy = (F(x, y + h, p.al)[1] - F(x, y - h, p.al)[1]) / (2 * h), dQdx = (F(x + h, y, p.al)[1] - F(x - h, y, p.al)[1]) / (2 * h), dPdy = (F(x, y + h, p.al)[0] - F(x, y - h, p.al)[0]) / (2 * h);
      var v = F(x, y, p.al); return 'At (' + x.toFixed(2) + ', ' + y.toFixed(2) + '): <b>F</b> = (' + f(v[0]) + ', ' + f(v[1]) + ') · <b>∇·F</b> = ∂P/∂x + ∂Q/∂y = ' + f(dPdx + dQdy) + ' · <b>(∇×F)·ẑ</b> = ∂Q/∂x − ∂P/∂y = ' + f(dQdx - dPdy) + (Math.abs(dQdx - dPdy) < 1e-6 ? ' (irrotational, so F = ∇φ is possible)' : '') + (Math.abs(dPdx + dQdy) < 1e-6 ? ' (solenoidal)' : ''); },
    tasks: ['The source field has divergence 2 everywhere and zero curl.', 'The rotation field has zero divergence and curl 2. Every closed loop around the origin picks up circulation.', 'The shear flow (y, 0) moves only sideways, yet it has curl −1. Rotation is about velocity gradients, not curved paths.']
  });

  VZ.add('dist', {
    type: 'plot', title: 'Probability distributions: shaded area = P(X ≤ x₀)',
    params: [{ k: 'd', l: 'distribution', opts: ['Normal (μ, σ)', 'Exponential (λ)', 'Uniform (a=μ−σ√3, b=μ+σ√3)', 'Binomial (n, p)', 'Poisson (λ)'], v: 0 }, { k: 'mu', l: 'μ', min: -3, max: 6, st: 0.1, v: 2 }, { k: 'sg', l: 'σ', min: 0.2, max: 3, st: 0.05, v: 1 }, { k: 'lam', l: 'λ', min: 0.2, max: 8, st: 0.1, v: 3 }, { k: 'n', l: 'n', min: 1, max: 30, st: 1, v: 10 }, { k: 'pp', l: 'p', min: 0.01, max: 0.99, st: 0.01, v: 0.3 }, { k: 'x0', l: 'x₀', min: -4, max: 14, st: 0.1, v: 3 }],
    panels: [{ xr: function (p) { return p.d === 3 ? [-0.8, p.n + 0.8] : p.d === 4 ? [-0.8, Math.max(10, p.lam * 3)] : p.d === 1 ? [-0.3, 6 / p.lam + 0.5] : [p.mu - 4.5 * p.sg, p.mu + 4.5 * p.sg]; },
      yr: function (p) { if (p.d === 0) return [0, 0.45 / p.sg]; if (p.d === 1) return [0, p.lam * 1.1]; if (p.d === 2) return [0, 1.3 / (2 * p.sg * Math.sqrt(3))]; return [0, 0.45]; }, xl: 'x', yl: 'f(x) or P(X=k)', h: 300, draw: function (P, p, M) {
      var s3 = p.sg * Math.sqrt(3);
      var pdf = [function (x) { return Math.exp(-(x - p.mu) * (x - p.mu) / (2 * p.sg * p.sg)) / (p.sg * Math.sqrt(2 * Math.PI)); }, function (x) { return x < 0 ? 0 : p.lam * Math.exp(-p.lam * x); }, function (x) { return x >= p.mu - s3 && x <= p.mu + s3 ? 1 / (2 * s3) : 0; }][p.d];
      if (p.d <= 2) { P.fn(pdf, C[1], { fill: C[1], to: p.x0, w: 0.1, n: 300 }); P.fn(pdf, C[0], { w: 2.4, n: 600 }); P.vline(p.x0, C[1], 'x₀'); }
      else { var pts = []; var K = p.d === 3 ? p.n : Math.ceil(Math.max(10, p.lam * 3)); for (var k = 0; k <= K; k++) pts.push([k, p.d === 3 ? M.nCr(p.n, k) * Math.pow(p.pp, k) * Math.pow(1 - p.pp, p.n - k) : Math.exp(-p.lam) * Math.pow(p.lam, k) / M.fact(k)]); P.bars(pts, pts.map(function (q) { return q[0] <= p.x0 ? C[1] : C[0]; }), 0.7); }
    } }],
    info: function (p, M) { var s3 = p.sg * Math.sqrt(3), cdf, mean, vr, x = p.x0, k;
      if (p.d === 0) { cdf = 0.5 * (1 + M.erf((x - p.mu) / (p.sg * Math.SQRT2))); mean = p.mu; vr = p.sg * p.sg; }
      else if (p.d === 1) { cdf = x < 0 ? 0 : 1 - Math.exp(-p.lam * x); mean = 1 / p.lam; vr = 1 / (p.lam * p.lam); }
      else if (p.d === 2) { cdf = M.clamp((x - p.mu + s3) / (2 * s3), 0, 1); mean = p.mu; vr = p.sg * p.sg; }
      else if (p.d === 3) { cdf = 0; for (k = 0; k <= Math.floor(x) && k <= p.n; k++) cdf += M.nCr(p.n, k) * Math.pow(p.pp, k) * Math.pow(1 - p.pp, p.n - k); mean = p.n * p.pp; vr = p.n * p.pp * (1 - p.pp); }
      else { cdf = 0; for (k = 0; k <= Math.floor(x); k++) cdf += Math.exp(-p.lam) * Math.pow(p.lam, k) / M.fact(k); mean = p.lam; vr = p.lam; }
      return '<b>P(X ≤ ' + x.toFixed(2) + ')</b> = ' + cdf.toFixed(4) + ' · <b>mean</b> = ' + f(mean) + ' · <b>variance</b> = ' + f(vr) + (p.d === 0 ? ' · z = (x₀−μ)/σ = ' + f((x - p.mu) / p.sg) : '') + (p.d === 1 ? ' · memoryless: P(X > s+t | X > s) = P(X > t)' : ''); },
    tasks: ['For the Normal curve, put x₀ at μ + σ. The shaded area is about 0.8413, and the band μ ± σ holds 68.3%.', 'For the Binomial, set n = 30 and p = 0.1, then compare with Poisson at λ = 3. They nearly match (rare-event limit).', 'For the Exponential, the mean is 1/λ but P(X ≤ mean) = 1 − e⁻¹ ≈ 0.632, not 0.5.']
  });

  VZ.add('complex', {
    type: 'plot', title: 'Complex numbers: powers and n-th roots of z = r∠θ',
    params: [{ k: 'r', l: '|z| = r', min: 0.3, max: 2, st: 0.01, v: 1.2 }, { k: 'th', l: 'θ (degrees)', min: -180, max: 180, st: 1, v: 40 }, { k: 'n', l: 'n', min: 2, max: 8, st: 1, v: 3 }],
    panels: [{ xr: [-2.5, 2.5], yr: [-2.2, 2.2], eq: true, h: 340, xl: 'Re', yl: 'Im', draw: function (P, p) {
      var th = p.th * Math.PI / 180, n = Math.round(p.n);
      P.circle(0, 0, 1, P.mute, { dash: true });
      P.arrow(0, 0, p.r * Math.cos(th), p.r * Math.sin(th), C[0], { label: 'z' });
      var rn = Math.pow(p.r, n); if (rn < 2.4) P.arrow(0, 0, rn * Math.cos(n * th), rn * Math.sin(n * th), C[2], { label: 'zⁿ' });
      var rr = Math.pow(p.r, 1 / n), pts = []; for (var k = 0; k < n; k++) { var a = (th + 2 * Math.PI * k) / n; pts.push([rr * Math.cos(a), rr * Math.sin(a)]); }
      P.line(pts.concat([pts[0]]), C[1], { w: 1, dash: true }); P.pts(pts, C[1], 5);
    } }],
    info: function (p) { var th = p.th * Math.PI / 180, n = Math.round(p.n); return '<b>z</b> = ' + f(p.r * Math.cos(th)) + ' + j' + f(p.r * Math.sin(th)) + ' · <b>zⁿ</b> = rⁿ∠nθ = ' + f(Math.pow(p.r, n)) + '∠' + (p.th * n).toFixed(0) + '° (De Moivre) · the ' + n + ' red roots have modulus r^(1/n) = ' + f(Math.pow(p.r, 1 / n)) + ', are spaced 360°/' + n + ' apart, form a regular polygon and sum to zero.'; },
    tasks: ['Set r = 1 and θ = 0 to get the n-th roots of unity.', 'With r slightly above 1, increase n. The point zⁿ spirals outwards fast.']
  });

  var NF = [
    { n: 'x³ − 2x − 5', f: function (x) { return x * x * x - 2 * x - 5; }, d: function (x) { return 3 * x * x - 2; }, a: 2, b: 3 },
    { n: 'cos x − x', f: function (x) { return Math.cos(x) - x; }, d: function (x) { return -Math.sin(x) - 1; }, a: 0, b: 1 },
    { n: 'x² − 2', f: function (x) { return x * x - 2; }, d: function (x) { return 2 * x; }, a: 1, b: 2 },
    { n: 'e^x − 3x', f: function (x) { return Math.exp(x) - 3 * x; }, d: function (x) { return Math.exp(x) - 3; }, a: 0, b: 1 }
  ];
  VZ.add('newton', {
    type: 'plot', title: 'Root finding: Newton–Raphson vs bisection',
    params: [{ k: 'fn', l: 'f(x)', opts: NF.map(function (q) { return q.n; }), v: 0 }, { k: 'm', l: 'method', opts: ['Newton–Raphson', 'Bisection on [a, b]'], v: 0 }, { k: 'x0', l: 'starting x₀', min: -1, max: 4, st: 0.05, v: 3 }, { k: 'k', l: 'iterations', min: 1, max: 8, st: 1, v: 3 }],
    panels: [{ xr: [-1, 4], yr: [-8, 20], xl: 'x', yl: 'f(x)', h: 300, draw: function (P, p) {
      var F = NF[p.fn]; P.fn(F.f, C[0], { w: 2.4 }); var it = run(p);
      if (p.m === 0) it.forEach(function (x, i) { if (i === it.length - 1) return; var y = F.f(x); P.line([[x, 0], [x, y]], C[3], { w: 1, dash: true }); P.line([[x, y], [it[i + 1], 0]], C[1], { w: 1.5 }); P.pts([[x, y]], C[1], 3.5); });
      else it.forEach(function (q, i) { P.line([[q[0], -0.6 - i * 0.6], [q[1], -0.6 - i * 0.6]], C[1], { w: 3 }); });
    } }],
    info: function (p) { var it = run(p), F = NF[p.fn]; if (p.m === 0) return it.map(function (x, i) { return 'x<sub>' + i + '</sub> = ' + x.toFixed(6); }).join(' → ') + '<br>Newton: x<sub>n+1</sub> = x<sub>n</sub> − f(x<sub>n</sub>)/f′(x<sub>n</sub>). Near a simple root the number of correct digits roughly doubles each step (quadratic convergence).';
      return it.map(function (q, i) { return '[' + q[0].toFixed(4) + ', ' + q[1].toFixed(4) + ']'; }).join(' → ') + '<br>Bisection halves the bracket each step, so after k steps the error is at most (b−a)/2^k (linear, guaranteed while f(a)f(b) &lt; 0). Starting bracket [' + F.a + ', ' + F.b + '].'; },
    tasks: ['Compare 3 Newton steps with 3 bisection steps on x² − 2 (root √2 ≈ 1.414214).', 'For x³ − 2x − 5, start Newton at x₀ = 0.8, near where f′ = 0. The first step overshoots wildly.']
  });
  function run(p) { var F = NF[p.fn], k = Math.round(p.k); if (p.m === 0) { var x = p.x0, r = [x]; for (var i = 0; i < k; i++) { var d = F.d(x); if (Math.abs(d) < 1e-12) break; x = x - F.f(x) / d; r.push(x); if (Math.abs(x) > 1e6) break; } return r; } var a = F.a, b = F.b, out = [[a, b]]; for (i = 0; i < k; i++) { var m = (a + b) / 2; if (F.f(a) * F.f(m) <= 0) b = m; else a = m; out.push([a, b]); } return out; }
})();
