/* Communications visualizations */
(function () {
  var C = VZ.C, f = VZ.f, eng = VZ.eng, M = VZ.M;

  VZ.add('matched', {
    type: 'plot', title: 'Matched filter: the output SNR peaks at t = T',
    params: [{ k: 'A', l: 'pulse amplitude A', min: 0.2, max: 2, st: 0.05, v: 1 }, { k: 'T', l: 'pulse width T (ms)', min: 0.5, max: 4, st: 0.1, v: 2 }, { k: 'sg', l: 'noise σ (per sample)', min: 0, max: 3, st: 0.05, v: 1 }],
    panels: [{ xr: [0, 8], yr: [-4, 4], xl: 't (ms)', yl: 'r(t)', h: 210, draw: function (P, p) { var r = M.rng(3), pts = []; for (var t = 0; t <= 8; t += 0.02) pts.push([t, (t < p.T ? p.A : 0) + p.sg * M.gauss(r)]); P.line(pts, C[0], { w: 1 }); P.line([[0, p.A], [p.T, p.A], [p.T, 0], [8, 0]], C[1], { w: 2 }); } },
      { xr: [0, 8], yr: function (p) { return [-0.4 * p.A * p.A * p.T, p.A * p.A * p.T * 1.3]; }, xl: 't (ms)', yl: 'y(t)', h: 210, draw: function (P, p) { var r = M.rng(3), x = []; for (var t = 0; t <= 8; t += 0.02) x.push((t < p.T ? p.A : 0) + p.sg * M.gauss(r)); var y = [], ideal = []; for (var i = 0; i < x.length; i++) { var s = 0, s0 = 0; for (var k = 0; k <= i; k++) { var tau = (i - k) * 0.02; if (tau < p.T) { s += x[k] * p.A * 0.02; s0 += ((k * 0.02) < p.T ? p.A : 0) * p.A * 0.02; } } y.push([i * 0.02, s]); ideal.push([i * 0.02, s0]); } P.line(y, C[0], { w: 1.2 }); P.line(ideal, C[1], { w: 2.4 }); P.vline(p.T, C[2], 't = T'); } }],
    info: function (p) { var E = p.A * p.A * p.T * 1e-3; return 'Matched filter h(t) = s(T − t). The output for a rectangular pulse is a triangle peaking at t = T with value E = A²T = ' + eng(E, 'J') + '. <b>(SNR)_max = 2E/N₀</b>, which depends only on the pulse energy, not its shape. For a rectangular pulse it is equivalent to an integrate-and-dump receiver. Red: noise-free; blue: with noise.'; },
    tasks: ['Double T. The peak doubles, and so does the SNR, because a longer pulse carries more energy.']
  });

  VZ.add('am', {
    type: 'plot', title: 'Amplitude modulation: waveform, envelope and spectrum',
    params: [{ k: 'ty', l: 'type', opts: ['DSB-FC (conventional AM)', 'DSB-SC'], v: 0 }, { k: 'mu', l: 'modulation index µ', min: 0, max: 1.5, st: 0.01, v: 0.6 }, { k: 'fm', l: 'f_m (kHz)', min: 1, max: 10, st: 0.5, v: 2 }, { k: 'fc', l: 'f_c (kHz)', min: 20, max: 60, st: 1, v: 30 }, { k: 'Ac', l: 'A_c', min: 0.5, max: 2, st: 0.1, v: 1 }],
    panels: [{ xr: [0, 1], yr: function (p) { return [-p.Ac * (1 + p.mu) * 1.15, p.Ac * (1 + p.mu) * 1.15]; }, xl: 't (ms)', h: 220, draw: function (P, p) { var m = function (t) { return p.ty === 0 ? p.Ac * (1 + p.mu * Math.cos(2 * Math.PI * p.fm * t)) : p.Ac * p.mu * Math.cos(2 * Math.PI * p.fm * t); }; P.fn(function (t) { return m(t) * Math.cos(2 * Math.PI * p.fc * t); }, C[0], { w: 1.2, n: 2000 }); P.fn(m, C[1], { w: 1.6, dash: true }); P.fn(function (t) { return -m(t); }, C[1], { w: 1.6, dash: true }); } },
      { xr: [0, 75], yr: function (p) { return [0, p.Ac * 1.2]; }, xl: 'f (kHz)', yl: 'amplitude', h: 200, draw: function (P, p) { var b = [[p.fc - p.fm, p.Ac * p.mu / 2], [p.fc + p.fm, p.Ac * p.mu / 2]]; if (p.ty === 0) b.push([p.fc, p.Ac]); P.bars(b, [C[2], C[2], C[0]], 0.8, { labels: b.map(function (q) { return f(q[0]) + 'k'; }) }); } }],
    info: function (p) { var eta = p.mu * p.mu / (2 + p.mu * p.mu); return (p.ty === 0 ? '<b>Efficiency</b> η = µ²/(2 + µ²) = ' + (100 * eta).toFixed(1) + '% (maximum 33.3% at µ = 1) · total power P_t = P_c(1 + µ²/2) = ' + f(p.Ac * p.Ac / 2 * (1 + p.mu * p.mu / 2)) + ' (R = 1 Ω) · ' + (p.mu > 1 ? '<b class="bad">over-modulation</b>: the envelope crosses zero and an envelope detector distorts.' : 'envelope detection works because µ ≤ 1 (needs 1/f_c ≪ RC ≪ 1/f_m).') : 'DSB-SC: no carrier, so all power is in the sidebands (η = 100%). The envelope is |m(t)|, so it needs coherent detection (or a Costas loop). Phase reversals appear at the zero crossings of m(t).') + ' Bandwidth = 2f_m = ' + 2 * p.fm + ' kHz (SSB: f_m).'; },
    tasks: ['Push µ above 1 and watch the envelope cross zero (over-modulation).', 'At µ = 1 only a third of the power carries information.']
  });

  VZ.add('fm', {
    type: 'plot', title: 'Frequency modulation: Bessel spectrum and Carson bandwidth',
    params: [{ k: 'b', l: 'modulation index β', min: 0, max: 10, st: 0.05, v: 2.4 }, { k: 'fm', l: 'f_m (kHz)', min: 1, max: 15, st: 0.5, v: 5 }, { k: 'fc', l: 'f_c (kHz)', min: 50, max: 150, st: 5, v: 100 }],
    panels: [{ xr: [0, 0.6], yr: [-1.3, 1.3], xl: 't (ms)', h: 200, draw: function (P, p) { P.fn(function (t) { return Math.cos(2 * Math.PI * p.fc * t + p.b * Math.sin(2 * Math.PI * p.fm * t)); }, C[0], { w: 1.2, n: 2500 }); P.fn(function (t) { return 0.3 * Math.sin(2 * Math.PI * p.fm * t) - 1.15; }, C[1], { w: 1.4 }); } },
      { xr: function (p) { return [p.fc - 16 * p.fm * 0.9 - 5, p.fc + 16 * p.fm * 0.9 + 5]; }, yr: [-0.5, 1.05], xl: 'f (kHz)', yl: 'Jₙ(β)', h: 220, draw: function (P, p) { var b = []; for (var n = -16; n <= 16; n++) { var J = M.besselJ(Math.abs(n), p.b) * (n < 0 && n % 2 ? -1 : 1); b.push([p.fc + n * p.fm, J]); } P.bars(b, b.map(function (q) { return q[1] >= 0 ? C[0] : C[1]; }), p.fm * 0.5); var B = 2 * (p.b + 1) * p.fm; P.vline(p.fc - B / 2, C[2], 'Carson'); P.vline(p.fc + B / 2, C[2]); } }],
    info: function (p) { var J0 = M.besselJ(0, p.b), s = 0, n; for (n = 0; n <= 30; n++) { var J = M.besselJ(n, p.b); s += (n ? 2 : 1) * J * J; if (s > 0.98) break; } return '<b>Carson bandwidth</b> B = 2(β + 1)f_m = 2(Δf + f_m) = ' + f(2 * (p.b + 1) * p.fm) + ' kHz · frequency deviation Δf = βf_m = ' + f(p.b * p.fm) + ' kHz · carrier amplitude J₀(β) = ' + f(J0) + (Math.abs(J0) < 0.02 ? ' <b>(carrier null: β ≈ 2.405, used to calibrate deviation)</b>' : '') + ' · 98% of the power lies within ±' + n + ' sidebands. Total power stays A_c²/2 whatever β is. Narrowband FM (β ≪ 1) looks like AM with one pair of sidebands but in phase quadrature. ' + (p.b < 0.3 ? 'NBFM regime.' : 'WBFM regime.'); },
    tasks: ['Set β = 2.405. The carrier vanishes.', 'Compare β = 5 against Carson’s estimate by counting the significant bars.']
  });

  VZ.add('fom', {
    type: 'plot', title: 'Noise performance: output SNR vs input (baseband) SNR',
    params: [{ k: 'mu', l: 'AM index µ', min: 0.1, max: 1, st: 0.05, v: 1 }, { k: 'b', l: 'FM index β', min: 1, max: 10, st: 0.5, v: 5 }, { k: 'pm', l: 'mean-square message (normalised)', min: 0.1, max: 1, st: 0.05, v: 0.5 }],
    panels: [{ xr: [0, 50], yr: [-10, 70], xl: 'γ = S_i/(N₀W) (dB)', yl: 'S_o/N_o (dB)', h: 290, draw: function (P, p) { var am = 10 * Math.log10(p.mu * p.mu * p.pm / (1 + p.mu * p.mu * p.pm)), fm = 10 * Math.log10(3 * p.b * p.b * p.pm), th = 10 * Math.log10(20 * (p.b + 1)); P.fn(function (g) { return g; }, C[0], { w: 2, label: 'DSB-SC / SSB' }); P.fn(function (g) { return g + am; }, C[1], { w: 2, label: 'AM (envelope)' }); P.fn(function (g) { return g >= th ? g + fm : g + fm - 3 * (th - g); }, C[2], { w: 2.4, label: 'FM' }); P.vline(th, C[3], 'FM threshold'); } }],
    info: function (p) { var am = p.mu * p.mu * p.pm / (1 + p.mu * p.mu * p.pm); return '<b>Figure of merit</b> (S_o/N_o)/γ: DSB-SC = SSB = 1 · AM = µ²⟨m²⟩/(1 + µ²⟨m²⟩) = ' + f(am) + ' (1/3 for single-tone µ = 1) · FM = 3β²⟨m²⟩ = ' + f(3 * p.b * p.b * p.pm) + ' (single tone: 1.5β²) above threshold · pre-emphasis and de-emphasis add a further ~13 dB for FM broadcast. FM trades bandwidth for SNR (6 dB per doubling of β). Below threshold (~10–13 dB carrier-to-noise) FM fails abruptly; AM shows a similar threshold with envelope detection.'; },
    tasks: ['Double β. The FM line rises by 6 dB.']
  });

  VZ.add('deltamod', {
    type: 'plot', title: 'Delta modulation: step size, granular noise and slope overload',
    params: [{ k: 'd', l: 'step δ', min: 0.02, max: 0.5, st: 0.01, v: 0.15 }, { k: 'fs', l: 'sampling rate f_s (samples per signal period)', min: 8, max: 100, st: 1, v: 30 }, { k: 'A', l: 'signal amplitude A', min: 0.2, max: 1.5, st: 0.05, v: 1 }],
    panels: [{ xr: [0, 2], yr: [-1.8, 1.8], xl: 'signal periods', h: 260, draw: function (P, p) { var x = function (t) { return p.A * Math.sin(2 * Math.PI * t); }; P.fn(x, C[0], { w: 1.8 }); var y = 0, pts = [], N = Math.round(p.fs * 2); for (var i = 0; i < N; i++) { var t = i / p.fs; y += x(t) >= y ? p.d : -p.d; pts.push([t, y], [(i + 1) / p.fs, y]); } P.line(pts, C[1], { w: 2 }); } }],
    info: function (p) { var need = 2 * Math.PI * p.A / p.fs; return 'No slope overload requires δ·f_s ≥ max|dm/dt| = 2πf_mA, i.e. δ ≥ 2πA/(samples per period) = ' + f(need) + '. ' + (p.d < need ? '<b class="bad">Slope overload</b>: the staircase cannot keep up with the signal.' : 'Tracking is OK; granular noise ∝ δ²/3 when the signal is flat.') + ' A 1-bit code means bit rate = f_s. Adaptive DM varies δ to fight both problems. PCM instead uses n bits per sample: bit rate = n·f_s, SQNR = 6.02n + 1.76 dB.'; },
    tasks: ['Lower δ until the staircase lags on the steep slopes (slope overload).']
  });

  VZ.add('linecode', {
    type: 'html', title: 'Line codes: NRZ, RZ, Manchester, AMI and NRZ-I',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p" style="flex:1"><span class="vz-pl">bit stream</span><input id="lb" value="1011000110"></label></div><div id="lo"></div>';
      var go = function () { var b = el.querySelector('#lb').value.replace(/[^01]/g, '').slice(0, 24).split('').map(Number); if (!b.length) return; var W = 40, codes = [
        ['Unipolar NRZ', function () { return b.map(function (x) { return [x, x]; }); }],
        ['Polar NRZ', function () { return b.map(function (x) { var v = x ? 1 : -1; return [v, v]; }); }],
        ['Unipolar RZ', function () { return b.map(function (x) { return [x, 0]; }); }],
        ['Manchester (IEEE 802.3: 1 = low→high)', function () { return b.map(function (x) { return x ? [-1, 1] : [1, -1]; }); }],
        ['AMI (bipolar)', function () { var last = -1; return b.map(function (x) { if (!x) return [0, 0]; last = -last; return [last, last]; }); }],
        ['NRZ-I (1 = transition)', function () { var lv = -1; return b.map(function (x) { if (x) lv = -lv; return [lv, lv]; }); }]];
        var svg = '<svg class="fg" viewBox="0 0 ' + (200 + b.length * W) + ' ' + (30 + codes.length * 56) + '" width="100%">' + b.map(function (x, i) { return '<text class="t" x="' + (190 + i * W + W / 2) + '" y="16" text-anchor="middle">' + x + '</text><line class="g" x1="' + (190 + i * W) + '" y1="22" x2="' + (190 + i * W) + '" y2="' + (30 + codes.length * 56) + '"/>'; }).join('');
        codes.forEach(function (c, k) { var y0 = 50 + k * 56, lv = c[1](), d = ''; lv.forEach(function (h, i) { [0, 1].forEach(function (s) { var y = y0 - h[s] * 16, x = 190 + i * W + s * W / 2; d += (d ? 'L' : 'M') + x + ' ' + y + 'L' + (x + W / 2) + ' ' + y; }); }); svg += '<text class="t" x="4" y="' + (y0 + 4) + '">' + c[0] + '</text><line class="g" x1="190" y1="' + y0 + '" x2="' + (190 + b.length * W) + '" y2="' + y0 + '"/><path d="' + d + '" fill="none" stroke="' + C[k % C.length] + '" stroke-width="2.2"/>'; });
        el.querySelector('#lo').innerHTML = svg + '</svg><div class="vz-info">NRZ: first spectral null at R_b, has DC and loses sync on long runs. RZ and Manchester: null at 2R_b (double bandwidth) but self-clocking, and Manchester has no DC. AMI: no DC, detects single errors (bipolar violation), first null at R_b; long runs of 0s are handled by B8ZS/HDB3 substitution. NRZ-I is insensitive to polarity inversion.</div>';
      };
      el.querySelector('input').oninput = go; go();
    },
    tasks: ['Enter a long run of zeros. Only Manchester keeps transitions for clock recovery.']
  });

  VZ.add('raisedcos', {
    type: 'plot', title: 'Nyquist pulse shaping: raised-cosine spectrum and zero-ISI pulse',
    params: [{ k: 'a', l: 'roll-off α', min: 0, max: 1, st: 0.01, v: 0.35 }, { k: 'Rb', l: 'symbol rate R_s (kbaud)', min: 1, max: 100, st: 1, v: 10 }],
    panels: [{ xr: [-4, 4], yr: [-0.3, 1.1], xl: 't / T_s', yl: 'p(t)', h: 220, draw: function (P, p) { P.fn(function (t) { var d = 1 - Math.pow(2 * p.a * t, 2); return M.sinc(t) * (Math.abs(d) < 1e-6 ? Math.PI / 4 : Math.cos(Math.PI * p.a * t) / d); }, C[0], { w: 2.4, n: 1000 }); P.stem([-3, -2, -1, 1, 2, 3].map(function (k) { return [k, 0]; }), C[1]); } },
      { xr: [-1.1, 1.1], yr: [0, 1.15], xl: 'f / R_s', yl: 'P(f)·R_s', h: 200, draw: function (P, p) { P.fn(function (fq) { var a = Math.abs(fq), f1 = (1 - p.a) / 2, f2 = (1 + p.a) / 2; return a <= f1 ? 1 : a <= f2 ? 0.5 * (1 + Math.cos(Math.PI / p.a * (a - f1))) : 0; }, C[2], { w: 2.4, n: 800, fill: C[2] }); P.vline(0.5, P.mute, 'R_s/2'); } }],
    info: function (p) { return '<b>Bandwidth</b> B = (R_s/2)(1 + α) = ' + f(p.Rb / 2 * (1 + p.a)) + ' kHz (baseband; passband double). α = 0 gives the ideal Nyquist (sinc) filter: minimum bandwidth R_s/2 but slow tails and no timing tolerance. Zero crossings fall at every non-zero multiple of T_s, so there is no ISI at the sampling instants. Spectral efficiency = 2/(1 + α) baud/Hz.'; },
    tasks: ['Compare α = 0 and α = 1. The tails die much faster with α = 1 but the bandwidth doubles.']
  });

  VZ.add('constellation', {
    type: 'plot', title: 'Digital modulation in AWGN: constellation scatter and BER',
    params: [{ k: 'm', l: 'scheme', opts: ['BPSK', 'QPSK', '8-PSK', '16-QAM', 'BFSK (coherent)'], v: 1 }, { k: 'eb', l: 'E_b/N₀ (dB)', min: -2, max: 20, st: 0.5, v: 8 }],
    panels: [{ xr: [-2, 2], yr: [-2, 2], eq: true, xl: 'I', yl: 'Q', h: 300, draw: function (P, p) { var pts = cons(p.m), k = Math.log2(pts.length), Es = pts.reduce(function (s, q) { return s + q[0] * q[0] + q[1] * q[1]; }, 0) / pts.length, N0 = Es / k / Math.pow(10, p.eb / 10), sg = Math.sqrt(N0 / 2), r = M.rng(11), sc = 1.3 / Math.sqrt(Es); var noisy = []; for (var i = 0; i < 1500; i++) { var s = pts[Math.floor(r() * pts.length)]; noisy.push([(s[0] + sg * M.gauss(r)) * sc, (s[1] + sg * M.gauss(r)) * sc]); } P.pts(noisy, C[0], 1.3); P.pts(pts.map(function (q) { return [q[0] * sc, q[1] * sc]; }), C[1], 5); } },
      { xr: [-2, 20], yr: [-8, 0], xl: 'E_b/N₀ (dB)', yl: 'log₁₀ BER', h: 300, draw: function (P, p) { [0, 1, 2, 3, 4].forEach(function (m) { P.fn(function (e) { return Math.log10(Math.max(1e-12, ber(m, e))); }, m === p.m ? C[1] : '#b8bfca', { w: m === p.m ? 2.6 : 1.2 }); }); P.pts([[p.eb, Math.log10(Math.max(1e-12, ber(p.m, p.eb)))]], C[1], 5); } }],
    info: function (p) { var b = ber(p.m, p.eb); return '<b>BER</b> ≈ ' + f(b) + ' at E_b/N₀ = ' + p.eb + ' dB. BPSK and QPSK: P_b = Q(√(2E_b/N₀)), the same BER but QPSK halves the bandwidth. Coherent BFSK needs 3 dB more: Q(√(E_b/N₀)). M-PSK: P_s ≈ 2Q(√(2E_s/N₀)·sin(π/M)). 16-QAM: P_b ≈ (3/8)·erfc(√(0.4E_b/N₀)). Bandwidth efficiency log₂M bits/s/Hz (Nyquist). A minimum-distance (ML) detector chooses the nearest constellation point.'; },
    tasks: ['Find the E_b/N₀ for BER = 10⁻⁵ with BPSK. It is about 9.6 dB.', 'At equal E_b/N₀, 16-QAM points are packed closer together and its errors rise.']
  });
  function cons(m) { var r = []; if (m === 0) return [[-1, 0], [1, 0]]; if (m === 4) return [[1, 0], [0, 1]]; if (m === 3) { for (var i = -3; i <= 3; i += 2) for (var j = -3; j <= 3; j += 2) r.push([i, j]); return r; } var Mm = m === 1 ? 4 : 8; for (i = 0; i < Mm; i++) r.push([Math.cos(2 * Math.PI * i / Mm + (m === 1 ? Math.PI / 4 : 0)), Math.sin(2 * Math.PI * i / Mm + (m === 1 ? Math.PI / 4 : 0))]); return r; }
  function ber(m, eb) { var g = Math.pow(10, eb / 10); if (m <= 1) return M.Q(Math.sqrt(2 * g)); if (m === 4) return M.Q(Math.sqrt(g)); if (m === 2) return 2 * M.Q(Math.sqrt(2 * 3 * g) * Math.sin(Math.PI / 8)) / 3; return 0.375 * M.erfc(Math.sqrt(0.4 * g)); }

  VZ.add('entropy', {
    type: 'html', title: 'Information theory: entropy and Huffman coding',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p" style="flex:1"><span class="vz-pl">symbol probabilities (any positive numbers, normalised automatically)</span><input id="hp" value="0.4 0.2 0.2 0.1 0.1"></label></div><div id="ho"></div><canvas class="vz-cv" id="hc" style="height:200px"></canvas>';
      var go = function () { var pr = el.querySelector('#hp').value.trim().split(/[\s,]+/).map(Number).filter(function (x) { return x > 0; }); if (pr.length < 2) { el.querySelector('#ho').innerHTML = '<p class="bad">Enter at least two probabilities.</p>'; return; } var s = pr.reduce(function (a, b) { return a + b; }, 0); pr = pr.map(function (x) { return x / s; });
        var nodes = pr.map(function (p, i) { return { p: p, sy: [i] }; }), code = pr.map(function () { return ''; });
        while (nodes.length > 1) { nodes.sort(function (a, b) { return a.p - b.p; }); var a = nodes.shift(), b = nodes.shift(); a.sy.forEach(function (i) { code[i] = '1' + code[i]; }); b.sy.forEach(function (i) { code[i] = '0' + code[i]; }); nodes.push({ p: a.p + b.p, sy: a.sy.concat(b.sy) }); }
        var H = -pr.reduce(function (t, p) { return t + p * Math.log2(p); }, 0), L = pr.reduce(function (t, p, i) { return t + p * code[i].length; }, 0);
        el.querySelector('#ho').innerHTML = '<table class="vz-tab"><tr><th>symbol</th><th>p</th><th>self-information log₂(1/p)</th><th>Huffman code</th></tr>' + pr.map(function (p, i) { return '<tr><td>s' + (i + 1) + '</td><td>' + f(p) + '</td><td>' + f(-Math.log2(p)) + ' bits</td><td class="mono">' + code[i] + '</td></tr>'; }).join('') + '</table><div class="vz-info"><b>H</b> = −Σ p log₂p = ' + f(H, 4) + ' bits/symbol (max log₂' + pr.length + ' = ' + f(Math.log2(pr.length)) + ' for equiprobable) · <b>average length</b> L = ' + f(L, 4) + ' · <b>efficiency</b> H/L = ' + (100 * H / L).toFixed(2) + '% · redundancy ' + (100 * (1 - H / L)).toFixed(2) + '%. Source coding theorem: H ≤ L < H + 1. Kraft inequality Σ2^(−lᵢ) ≤ 1 holds (= ' + f(code.reduce(function (t, c) { return t + Math.pow(2, -c.length); }, 0)) + '). Ties can give different codes with the same L.</div>';
        var cv = el.querySelector('#hc'); if (!cv.clientWidth) return; var P = new VZ.Panel(cv, { xr: [0, 1], yr: [0, 1.05], xl: 'p', yl: 'H_b(p)', h: 200 }); P.fn(function (p) { return p <= 0 || p >= 1 ? 0 : -p * Math.log2(p) - (1 - p) * Math.log2(1 - p); }, C[0], { w: 2.4 }); P.text(0.02, 0.95, 'binary entropy: max 1 bit at p = 0.5; BSC capacity C = 1 − H_b(p)', P.ink);
      };
      el.querySelector('input').oninput = go; setTimeout(go, 30); go();
    },
    tasks: ['Enter 0.5 0.25 0.125 0.125 (dyadic probabilities). The efficiency is exactly 100%.', 'Enter four equal probabilities. Each symbol needs 2 bits and H = 2.']
  });

  VZ.add('linkbudget', {
    type: 'form', title: 'Link budget: Friis free-space path loss, received power and SNR',
    inputs: [{ k: 'Pt', l: 'transmit power (dBm)', v: 30 }, { k: 'Gt', l: 'G_t (dBi)', v: 15 }, { k: 'Gr', l: 'G_r (dBi)', v: 10 }, { k: 'fG', l: 'frequency (GHz)', v: 2.4 }, { k: 'dk', l: 'distance (km)', v: 10 }, { k: 'L', l: 'other losses (dB)', v: 3 }, { k: 'B', l: 'bandwidth (MHz)', v: 20 }, { k: 'NF', l: 'receiver noise figure (dB)', v: 5 }],
    out: function (p) { var lam = 3e8 / (p.fG * 1e9), fspl = 20 * Math.log10(4 * Math.PI * p.dk * 1e3 / lam), Pr = p.Pt + p.Gt + p.Gr - fspl - p.L, N = -174 + 10 * Math.log10(p.B * 1e6) + p.NF, snr = Pr - N; return '<table class="vz-tab"><tr><td>Wavelength λ</td><td>' + eng(lam, 'm') + '</td></tr><tr><td>Free-space path loss 20 log(4πd/λ)</td><td>' + f(fspl) + ' dB</td></tr><tr><td>Received power P_r = P_t + G_t + G_r − FSPL − L</td><td><b>' + f(Pr) + ' dBm</b></td></tr><tr><td>Noise floor −174 + 10 log B + NF</td><td>' + f(N) + ' dBm</td></tr><tr><td>SNR</td><td><b>' + f(snr) + ' dB</b></td></tr><tr><td>Shannon capacity B·log₂(1 + SNR)</td><td>' + eng(p.B * 1e6 * Math.log2(1 + Math.pow(10, snr / 10)), 'bit/s') + '</td></tr></table><p>Doubling the distance costs 6 dB; doubling the frequency also costs 6 dB with fixed antenna gains. kT₀ = −174 dBm/Hz at 290 K. Cascaded noise (Friis): F = F₁ + (F₂ − 1)/G₁ + …, so the first stage (LNA) dominates. Optical fibre: loss = α(dB/km) × L plus connector and splice losses.</p>'; },
    tasks: ['Double the distance and confirm that P_r drops by 6 dB.']
  });
})();
