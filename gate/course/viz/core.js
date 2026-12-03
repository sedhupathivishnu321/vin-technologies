/* VIN GATE Course - interactive visualization engine (no dependencies).
   VZ.add(id, spec) registers a widget; VZ.mount(el, id) renders it.
   spec.type: 'plot' (sliders + canvas panels), 'form' (number inputs + computed html), 'html' (custom render). */
(function () {
  'use strict';
  var VZ = window.VZ = { reg: {}, C: ['#0369a1', '#b91c1c', '#15803d', '#a16207', '#6d28d9', '#0e7490', '#be185d'] };
  VZ.add = function (id, spec) { VZ.reg[id] = spec; };

  /* ---------- numeric helpers ---------- */
  var M = VZ.M = {
    clamp: function (x, a, b) { return Math.max(a, Math.min(b, x)); },
    lin: function (a, b, n) { var r = []; for (var i = 0; i < n; i++) r.push(a + (b - a) * i / (n - 1)); return r; },
    erf: function (x) { var s = x < 0 ? -1 : 1; x = Math.abs(x); var t = 1 / (1 + 0.3275911 * x); var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return s * y; },
    erfc: function (x) { return 1 - M.erf(x); },
    Q: function (x) { return 0.5 * M.erfc(x / Math.SQRT2); },
    fact: function (n) { var r = 1; for (var i = 2; i <= n; i++) r *= i; return r; },
    nCr: function (n, r) { if (r < 0 || r > n) return 0; r = Math.min(r, n - r); var x = 1; for (var i = 1; i <= r; i++) x = x * (n - r + i) / i; return Math.round(x); },
    besselJ: function (n, x) { var s = 0; for (var k = 0; k < 40; k++) { var t = Math.pow(-1, k) * Math.pow(x / 2, 2 * k + n) / (M.fact(k) * M.fact(k + n)); s += t; if (Math.abs(t) < 1e-12 && k > n) break; } return s; },
    sinc: function (x) { return Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x); },
    db: function (x) { return 20 * Math.log10(Math.max(Math.abs(x), 1e-12)); },
    /* seeded RNG so pictures are stable */
    rng: function (seed) { var s = seed >>> 0 || 1; return function () { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; },
    gauss: function (r) { var u = Math.max(r(), 1e-12), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); },
    /* complex numbers as [re, im] */
    c: function (a, b) { return [a, b || 0]; },
    cadd: function (a, b) { return [a[0] + b[0], a[1] + b[1]]; },
    csub: function (a, b) { return [a[0] - b[0], a[1] - b[1]]; },
    cmul: function (a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; },
    cdiv: function (a, b) { var d = b[0] * b[0] + b[1] * b[1] || 1e-300; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; },
    cabs: function (a) { return Math.hypot(a[0], a[1]); },
    carg: function (a) { return Math.atan2(a[1], a[0]); },
    cexp: function (a) { var e = Math.exp(a[0]); return [e * Math.cos(a[1]), e * Math.sin(a[1])]; },
    /* polynomial (coeffs highest power first) evaluated at complex s */
    peval: function (p, s) { var r = [0, 0]; for (var i = 0; i < p.length; i++) r = M.cadd(M.cmul(r, s), [p[i], 0]); return r; },
    pmul: function (a, b) { var r = new Array(a.length + b.length - 1).fill(0); for (var i = 0; i < a.length; i++) for (var j = 0; j < b.length; j++) r[i + j] += a[i] * b[j]; return r; },
    padd: function (a, b) { var n = Math.max(a.length, b.length), r = []; for (var i = 0; i < n; i++) { var x = a[i - (n - a.length)] || 0, y = b[i - (n - b.length)] || 0; r.push(x + y); } return r; },
    fromRoots: function (roots) { var p = [[1, 0]]; roots.forEach(function (z) { var q = []; for (var i = 0; i <= p.length; i++) { var a = p[i] || [0, 0], b = p[i - 1] ? M.cmul(p[i - 1], [-z[0], -z[1]]) : [0, 0]; q.push(M.cadd(a, b)); } p = q; }); return p.map(function (x) { return x[0]; }); },
    /* Durand-Kerner roots of real polynomial */
    roots: function (p) {
      while (p.length > 1 && Math.abs(p[0]) < 1e-14) p = p.slice(1);
      var n = p.length - 1; if (n < 1) return [];
      var a = p.map(function (x) { return x / p[0]; });
      var z = []; for (var i = 0; i < n; i++) z.push(M.cmul([0.4, 0.9], i ? M.cpow([0.4, 0.9], i) : [1, 0]));
      for (var it = 0; it < 500; it++) {
        var mx = 0;
        for (i = 0; i < n; i++) {
          var num = M.peval(a, z[i]), den = [1, 0];
          for (var j = 0; j < n; j++) if (j !== i) den = M.cmul(den, M.csub(z[i], z[j]));
          var d = M.cdiv(num, den); z[i] = M.csub(z[i], d); mx = Math.max(mx, M.cabs(d));
        }
        if (mx < 1e-12) break;
      }
      return z.map(function (x) { return [Math.abs(x[0]) < 1e-9 ? 0 : x[0], Math.abs(x[1]) < 1e-9 ? 0 : x[1]]; });
    },
    cpow: function (a, n) { var r = [1, 0]; for (var i = 0; i < n; i++) r = M.cmul(r, a); return r; },
    /* RK4 integrate dx/dt = f(t, x) */
    rk4: function (f, x0, t1, n) { var h = t1 / n, x = x0.slice(), out = [[0, x.slice()]]; for (var i = 0; i < n; i++) { var t = i * h; var k1 = f(t, x), k2 = f(t + h / 2, add(x, k1, h / 2)), k3 = f(t + h / 2, add(x, k2, h / 2)), k4 = f(t + h, add(x, k3, h)); for (var j = 0; j < x.length; j++) x[j] += h / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]); out.push([t + h, x.slice()]); } return out; function add(a, b, s) { return a.map(function (v, k) { return v + b[k] * s; }); } },
    /* step response of N(s)/D(s) via controllable canonical state space */
    stepTF: function (num, den, T, n, input) {
      while (den.length > 1 && Math.abs(den[0]) < 1e-14) den = den.slice(1);
      var a0 = den[0]; den = den.map(function (x) { return x / a0; }); num = num.map(function (x) { return x / a0; });
      var N = den.length - 1; while (num.length < den.length) num = [0].concat(num);
      var d0 = num[0]; var b = []; for (var i = 1; i <= N; i++) b.push(num[i] - d0 * den[i]);
      input = input || function () { return 1; };
      var f = function (t, x) { var u = input(t), dx = new Array(N); for (var i = 0; i < N - 1; i++) dx[i] = x[i + 1]; var s = u; for (i = 0; i < N; i++) s -= den[N - i] * x[i]; dx[N - 1] = s; return dx; };
      var res = M.rk4(f, new Array(N).fill(0), T, n || 400);
      return res.map(function (r) { var y = d0 * input(r[0]); for (var i = 0; i < N; i++) y += b[N - 1 - i] * r[1][i]; return [r[0], y]; });
    }
  };

  /* ---------- formatting ---------- */
  VZ.f = function (v, d) { if (!isFinite(v)) return v > 0 ? '∞' : (v < 0 ? '−∞' : '—'); d = d == null ? 3 : d; var a = Math.abs(v); if (a !== 0 && (a < 1e-3 || a >= 1e6)) return v.toExponential(2).replace('e', '×10^').replace(/\^\+?(-?\d+)/, function (m, e) { return '<sup>' + e + '</sup>'; }); return (+v.toPrecision(d + 1)).toString().replace('-', '−'); };
  VZ.eng = function (v, u) { if (!isFinite(v)) return '∞ ' + (u || ''); var a = Math.abs(v), P = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']]; if (a === 0) return '0 ' + (u || ''); for (var i = 0; i < P.length; i++) if (a >= P[i][0] * 0.9995) return (+(v / P[i][0]).toPrecision(4)).toString().replace('-', '−') + ' ' + P[i][1] + (u || ''); return VZ.f(v) + ' ' + (u || ''); };
  VZ.deg = function (r) { return (r * 180 / Math.PI).toFixed(1) + '°'; };

  /* ---------- canvas panel ---------- */
  function css(n, d) { var v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || d; }
  function nice(span, n) { var raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p; }

  function Panel(cv, opt) {
    this.cv = cv; this.o = opt;
    var dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 600, h = opt.h || 240;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px';
    var g = this.g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = w; this.H = h;
    this.ink = css('--ink', '#0b1220'); this.mute = css('--mute', '#4b5563'); this.lc = css('--line', '#e7e2d6'); this.bg = css('--card', '#fff');
    var L = opt.noaxes ? 8 : 52, R = 12, T = 12, B = opt.noaxes ? 8 : 34;
    var xr = opt.xr, yr = opt.yr;
    if (opt.eq) { /* equal aspect: expand the smaller range */
      var pw = w - L - R, ph = h - T - B, sx = pw / (xr[1] - xr[0]), sy = ph / (yr[1] - yr[0]);
      if (sx > sy) { var cx = (xr[0] + xr[1]) / 2, hw = pw / sy / 2; xr = [cx - hw, cx + hw]; } else { var cy = (yr[0] + yr[1]) / 2, hh = ph / sx / 2; yr = [cy - hh, cy + hh]; }
    }
    this.xr = xr; this.yr = yr; this.L = L; this.R = R; this.T = T; this.B = B; this.logx = !!opt.logx;
    g.fillStyle = this.bg; g.fillRect(0, 0, w, h);
    if (!opt.noaxes) this.axes();
  }
  Panel.prototype.X = function (x) { var a = this.xr[0], b = this.xr[1]; if (this.logx) { x = Math.log10(Math.max(x, 1e-300)); a = Math.log10(a); b = Math.log10(b); } return this.L + (x - a) / (b - a) * (this.W - this.L - this.R); };
  Panel.prototype.Y = function (y) { return this.H - this.B - (y - this.yr[0]) / (this.yr[1] - this.yr[0]) * (this.H - this.T - this.B); };
  Panel.prototype.axes = function () {
    var g = this.g, o = this.o, self = this;
    g.font = '11px system-ui,sans-serif'; g.lineWidth = 1;
    var ys = nice(this.yr[1] - this.yr[0], 5), y0 = Math.ceil(this.yr[0] / ys) * ys;
    for (var y = y0; y <= this.yr[1] + 1e-9; y += ys) { var Y = this.Y(y); g.strokeStyle = this.lc; g.beginPath(); g.moveTo(this.L, Y); g.lineTo(this.W - this.R, Y); g.stroke(); g.fillStyle = this.mute; g.textAlign = 'right'; g.fillText(tick(y, ys), this.L - 5, Y + 4); }
    if (this.logx) {
      for (var e = Math.floor(Math.log10(this.xr[0])); e <= Math.ceil(Math.log10(this.xr[1])); e++) for (var k = 1; k < 10; k++) { var xv = k * Math.pow(10, e); if (xv < this.xr[0] || xv > this.xr[1]) continue; var X = this.X(xv); g.strokeStyle = this.lc; g.globalAlpha = k === 1 ? 1 : 0.45; g.beginPath(); g.moveTo(X, this.T); g.lineTo(X, this.H - this.B); g.stroke(); g.globalAlpha = 1; if (k === 1) { g.fillStyle = this.mute; g.textAlign = 'center'; g.fillText(xv >= 1e3 || xv < 1e-2 ? '1e' + e : String(xv), X, this.H - this.B + 14); } }
    } else {
      var xs = nice(this.xr[1] - this.xr[0], 7), x0 = Math.ceil(this.xr[0] / xs) * xs;
      for (var x = x0; x <= this.xr[1] + 1e-9; x += xs) { var Xp = this.X(x); g.strokeStyle = this.lc; g.beginPath(); g.moveTo(Xp, this.T); g.lineTo(Xp, this.H - this.B); g.stroke(); g.fillStyle = this.mute; g.textAlign = 'center'; g.fillText(tick(x, xs), Xp, this.H - this.B + 14); }
    }
    g.strokeStyle = this.mute; g.globalAlpha = 0.7;
    if (this.yr[0] < 0 && this.yr[1] > 0) { g.beginPath(); g.moveTo(this.L, this.Y(0)); g.lineTo(this.W - this.R, this.Y(0)); g.stroke(); }
    if (!this.logx && this.xr[0] < 0 && this.xr[1] > 0) { g.beginPath(); g.moveTo(this.X(0), this.T); g.lineTo(this.X(0), this.H - this.B); g.stroke(); }
    g.globalAlpha = 1; g.strokeRect(this.L, this.T, this.W - this.L - this.R, this.H - this.T - this.B);
    g.fillStyle = this.ink; g.font = '12px system-ui,sans-serif';
    if (o.xl) { g.textAlign = 'right'; g.fillText(o.xl, this.W - this.R - 2, this.H - 4); }
    if (o.yl) { g.save(); g.translate(12, this.T + 4); g.rotate(-Math.PI / 2); g.textAlign = 'right'; g.fillText(o.yl, 0, 0); g.restore(); }
    function tick(v, s) { if (Math.abs(v) < s * 1e-6) return '0'; var a = Math.abs(v); if (a >= 1e4 || a < 1e-3) return v.toExponential(0); return (+v.toFixed(Math.max(0, -Math.floor(Math.log10(s)) + 1))).toString(); }
    void self;
  };
  Panel.prototype.clip = function (on) { var g = this.g; if (on) { g.save(); g.beginPath(); g.rect(this.L, this.T, this.W - this.L - this.R, this.H - this.T - this.B); g.clip(); } else g.restore(); };
  Panel.prototype.line = function (pts, col, o) {
    o = o || {}; var g = this.g; if (!pts.length) return; this.clip(true);
    g.strokeStyle = col || VZ.C[0]; g.lineWidth = o.w || 2; g.setLineDash(o.dash ? [6, 4] : []); g.globalAlpha = o.a || 1;
    g.beginPath(); var pen = false;
    for (var i = 0; i < pts.length; i++) { var p = pts[i]; if (p == null || !isFinite(p[1]) || Math.abs(p[1]) > 1e9) { pen = false; continue; } var X = this.X(p[0]), Y = this.Y(p[1]); if (!pen) { g.moveTo(X, Y); pen = true; } else g.lineTo(X, Y); }
    if (o.fill) { g.fillStyle = o.fill; g.globalAlpha = o.fa || 0.18; g.closePath(); g.fill(); g.globalAlpha = o.a || 1; }
    g.stroke(); g.setLineDash([]); g.globalAlpha = 1; this.clip(false);
    if (o.label) this.text(pts[pts.length - 1][0], pts[pts.length - 1][1], o.label, col, 'right', -6);
  };
  Panel.prototype.fn = function (f, col, o) {
    o = o || {}; var a = o.from != null ? o.from : this.xr[0], b = o.to != null ? o.to : this.xr[1], n = o.n || 400, pts = [];
    for (var i = 0; i <= n; i++) { var x = this.logx ? Math.pow(10, Math.log10(a) + (Math.log10(b) - Math.log10(a)) * i / n) : a + (b - a) * i / n; var y; try { y = f(x); } catch (e) { y = NaN; } pts.push([x, y]); }
    if (o.fill) { var base = o.base || 0; var poly = [[a, base]].concat(pts, [[b, base]]); this.area(poly, o.fill); }
    this.line(pts, col, o); return pts;
  };
  Panel.prototype.area = function (poly, col, alpha) { var g = this.g; this.clip(true); g.fillStyle = col; g.globalAlpha = alpha || 0.18; g.beginPath(); poly.forEach(function (p, i) { var X = this.X(p[0]), Y = this.Y(p[1]); if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }, this); g.closePath(); g.fill(); g.globalAlpha = 1; this.clip(false); };
  Panel.prototype.pts = function (pts, col, r, o) { var g = this.g; o = o || {}; this.clip(true); pts.forEach(function (p) { g.beginPath(); g.arc(this.X(p[0]), this.Y(p[1]), r || 4, 0, 7); if (o.hollow) { g.strokeStyle = col; g.lineWidth = 2; g.stroke(); } else { g.fillStyle = col || VZ.C[0]; g.fill(); } if (o.x) { g.strokeStyle = col; g.lineWidth = 2; var X = this.X(p[0]), Y = this.Y(p[1]), s = (r || 5); g.beginPath(); g.moveTo(X - s, Y - s); g.lineTo(X + s, Y + s); g.moveTo(X + s, Y - s); g.lineTo(X - s, Y + s); g.stroke(); } }, this); this.clip(false); };
  Panel.prototype.cross = function (pts, col, r) { var g = this.g; this.clip(true); g.strokeStyle = col || VZ.C[1]; g.lineWidth = 2.2; pts.forEach(function (p) { var X = this.X(p[0]), Y = this.Y(p[1]), s = r || 6; g.beginPath(); g.moveTo(X - s, Y - s); g.lineTo(X + s, Y + s); g.moveTo(X + s, Y - s); g.lineTo(X - s, Y + s); g.stroke(); }, this); this.clip(false); };
  Panel.prototype.ring = function (pts, col, r) { this.pts(pts, col, r || 6, { hollow: true }); };
  Panel.prototype.stem = function (pts, col) { var g = this.g; this.clip(true); g.strokeStyle = g.fillStyle = col || VZ.C[0]; g.lineWidth = 1.8; pts.forEach(function (p) { var X = this.X(p[0]), Y0 = this.Y(0), Y = this.Y(p[1]); g.beginPath(); g.moveTo(X, Y0); g.lineTo(X, Y); g.stroke(); g.beginPath(); g.arc(X, Y, 3.5, 0, 7); g.fill(); }, this); this.clip(false); };
  Panel.prototype.bars = function (pts, col, w, o) { var g = this.g; o = o || {}; this.clip(true); pts.forEach(function (p, i) { var X1 = this.X(p[0] - w / 2), X2 = this.X(p[0] + w / 2), Y0 = this.Y(o.base || 0), Y = this.Y(p[1]); g.fillStyle = Array.isArray(col) ? col[i % col.length] : (col || VZ.C[0]); g.globalAlpha = o.a || 0.85; g.fillRect(X1, Math.min(Y, Y0), Math.max(1, X2 - X1), Math.abs(Y0 - Y)); g.globalAlpha = 1; if (o.labels) { g.fillStyle = this.ink; g.font = '11px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(o.labels[i], (X1 + X2) / 2, Math.min(Y, Y0) - 4); } }, this); this.clip(false); };
  Panel.prototype.arrow = function (x1, y1, x2, y2, col, o) {
    o = o || {}; var g = this.g, X1 = this.X(x1), Y1 = this.Y(y1), X2 = this.X(x2), Y2 = this.Y(y2); var a = Math.atan2(Y2 - Y1, X2 - X1), L = Math.hypot(X2 - X1, Y2 - Y1); if (L < 0.5) return; var hs = Math.min(o.head || 9, L * 0.45);
    this.clip(true); g.strokeStyle = g.fillStyle = col || VZ.C[0]; g.lineWidth = o.w || 2; g.globalAlpha = o.a || 1; g.beginPath(); g.moveTo(X1, Y1); g.lineTo(X2, Y2); g.stroke();
    g.beginPath(); g.moveTo(X2, Y2); g.lineTo(X2 - hs * Math.cos(a - 0.4), Y2 - hs * Math.sin(a - 0.4)); g.lineTo(X2 - hs * Math.cos(a + 0.4), Y2 - hs * Math.sin(a + 0.4)); g.closePath(); g.fill(); g.globalAlpha = 1; this.clip(false);
    if (o.label) this.text(x2, y2, o.label, col, 'left', -6);
  };
  Panel.prototype.text = function (x, y, s, col, al, dy, dx) { var g = this.g; g.fillStyle = col || this.ink; g.font = '12px system-ui,sans-serif'; g.textAlign = al || 'left'; g.fillText(s, this.X(x) + (dx || (al === 'left' ? 6 : al === 'right' ? -6 : 0)), this.Y(y) + (dy || 4)); };
  Panel.prototype.vline = function (x, col, label, dash) { this.line([[x, this.yr[0]], [x, this.yr[1]]], col || this.mute, { w: 1.3, dash: dash !== false }); if (label) { var g = this.g; g.fillStyle = col || this.mute; g.font = '11px system-ui,sans-serif'; g.textAlign = 'left'; g.fillText(label, this.X(x) + 4, this.T + 12); } };
  Panel.prototype.hline = function (y, col, label, dash) { this.line([[this.xr[0], y], [this.xr[1], y]], col || this.mute, { w: 1.3, dash: dash !== false }); if (label) this.text(this.xr[0], y, label, col || this.mute, 'left', -5, 6); };
  Panel.prototype.circle = function (x, y, r, col, o) { o = o || {}; var g = this.g; this.clip(true); g.beginPath(); g.ellipse(this.X(x), this.Y(y), Math.abs(this.X(x + r) - this.X(x)), Math.abs(this.Y(y + r) - this.Y(y)), 0, 0, 7); if (o.fill) { g.fillStyle = o.fill; g.globalAlpha = o.fa || 0.15; g.fill(); g.globalAlpha = 1; } g.strokeStyle = col || this.mute; g.lineWidth = o.w || 1.4; g.setLineDash(o.dash ? [5, 4] : []); g.stroke(); g.setLineDash([]); this.clip(false); };
  Panel.prototype.heat = function (f, lo, hi) { /* diverging colour map, blue (lo) - white - red (hi) */
    var g = this.g, x0 = this.L, y0 = this.T, w = Math.floor(this.W - this.L - this.R), h = Math.floor(this.H - this.T - this.B), st = 4;
    for (var j = 0; j < h; j += st) for (var i = 0; i < w; i += st) {
      var x = this.xr[0] + (i + st / 2) / w * (this.xr[1] - this.xr[0]), y = this.yr[1] - (j + st / 2) / h * (this.yr[1] - this.yr[0]);
      var v = f(x, y), t = M.clamp((v - lo) / (hi - lo), 0, 1) * 2 - 1; var r, gg, b;
      if (t > 0) { r = 255; gg = b = Math.round(255 * (1 - t * 0.75)); } else { b = 255; r = gg = Math.round(255 * (1 + t * 0.75)); }
      g.fillStyle = 'rgb(' + r + ',' + gg + ',' + b + ')'; g.fillRect(x0 + i, y0 + j, st, st);
    }
  };
  VZ.Panel = Panel;

  /* ---------- mounting ---------- */
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  VZ.el = el;

  VZ.mount = function (host, id) {
    var spec = VZ.reg[id]; host.innerHTML = '';
    if (!spec) { host.innerHTML = '<p class="muted">Visualization not available.</p>'; return; }
    var box = el('div', 'vz'); host.appendChild(box);
    box.appendChild(el('h3', 'vz-t', spec.title));
    if (spec.lead) box.appendChild(el('p', 'vz-lead', spec.lead));
    if (spec.type === 'html') { var c = el('div', 'vz-html'); box.appendChild(c); spec.render(c, VZ); tasks(box, spec); return; }
    var ctr = el('div', 'vz-ctl'); box.appendChild(ctr);
    var p = {}, inputs = {};
    (spec.params || spec.inputs || []).forEach(function (q) {
      var w = el('label', 'vz-p'); var lab = el('span', 'vz-pl', q.l); w.appendChild(lab); var inp;
      if (q.opts) { inp = el('select'); q.opts.forEach(function (o, i) { var op = el('option', null, o); op.value = i; inp.appendChild(op); }); inp.value = q.v || 0; p[q.k] = +inp.value; }
      else if (spec.type === 'form' || q.num) { inp = el('input'); inp.type = 'number'; inp.step = 'any'; inp.value = q.v; p[q.k] = +q.v; }
      else if (q.chk) { inp = el('input'); inp.type = 'checkbox'; inp.checked = !!q.v; p[q.k] = q.v ? 1 : 0; }
      else { inp = el('input'); inp.type = 'range'; inp.min = q.log ? Math.log10(q.min) : q.min; inp.max = q.log ? Math.log10(q.max) : q.max; inp.step = q.log ? (Math.log10(q.max) - Math.log10(q.min)) / 200 : (q.st || (q.max - q.min) / 100); inp.value = q.log ? Math.log10(q.v) : q.v; p[q.k] = q.v; }
      var out = el('b', 'vz-pv');
      function rd() { var v; if (q.opts) v = +inp.value; else if (q.chk) v = inp.checked ? 1 : 0; else { v = +inp.value; if (q.log) v = Math.pow(10, v); if (!isFinite(v)) v = 0; } p[q.k] = v; out.innerHTML = q.opts || q.chk || spec.type === 'form' || q.num ? (q.u ? q.u : '') : VZ.f(v, 3) + (q.u ? ' ' + q.u : ''); }
      rd(); inp.addEventListener('input', function () { rd(); draw(); if (window.VZ.onUse) window.VZ.onUse(id); });
      w.appendChild(inp); w.appendChild(out); ctr.appendChild(w); inputs[q.k] = { inp: inp, q: q, rd: rd };
    });
    var cvs = []; var stage = el('div', 'vz-stage' + ((spec.panels || []).length > 1 ? ' two' : '')); box.appendChild(stage);
    (spec.panels || []).forEach(function (pn) { var cv = el('canvas', 'vz-cv'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', spec.title); stage.appendChild(cv); cvs.push(cv); });
    var info = el('div', 'vz-info'); box.appendChild(info);
    var raf = null, t0 = performance.now(), playing = !!spec.anim;
    if (spec.anim) { var pb = el('button', 'vz-play', '❚❚ Pause'); pb.type = 'button'; pb.onclick = function () { playing = !playing; pb.innerHTML = playing ? '❚❚ Pause' : '▶ Play'; if (playing) { t0 = performance.now() - p.t * 1000; loop(); } }; ctr.appendChild(pb); }
    function draw() {
      if (!box.isConnected) { if (raf) cancelAnimationFrame(raf); return; }
      if (p.t == null) p.t = 0;
      (spec.panels || []).forEach(function (pn, i) {
        var xr = typeof pn.xr === 'function' ? pn.xr(p) : pn.xr, yr = typeof pn.yr === 'function' ? pn.yr(p) : pn.yr;
        var P = new Panel(cvs[i], { xr: xr, yr: yr, xl: typeof pn.xl === 'function' ? pn.xl(p) : pn.xl, yl: typeof pn.yl === 'function' ? pn.yl(p) : pn.yl, eq: pn.eq, logx: typeof pn.logx === 'function' ? pn.logx(p) : pn.logx, h: pn.h || (spec.panels.length > 1 ? 230 : 280), noaxes: pn.noaxes });
        try { pn.draw(P, p, M); } catch (e) { if (window.console) console.warn(id, e); }
      });
      if (spec.info || spec.out) { try { info.innerHTML = (spec.info || spec.out)(p, M); } catch (e) { info.textContent = 'Check the inputs.'; } }
      if (window.renderMathInElement && /\\\(|\$/.test(info.innerHTML)) { try { renderMathInElement(info, { delimiters: [{ left: '\\(', right: '\\)', display: false }, { left: '$', right: '$', display: false }], throwOnError: false }); } catch (e) {} }
    }
    function loop() { if (!playing || !box.isConnected) return; p.t = (performance.now() - t0) / 1000; draw(); raf = requestAnimationFrame(loop); }
    var ro = window.ResizeObserver ? new ResizeObserver(function () { draw(); }) : null; if (ro) ro.observe(stage);
    draw(); if (spec.anim) loop();
    tasks(box, spec);
  };
  function tasks(box, spec) {
    if (!spec.tasks || !spec.tasks.length) return;
    var t = el('div', 'vz-tasks', '<b>Try this</b><ol>' + spec.tasks.map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>');
    box.appendChild(t);
  }

  /* helper used by html widgets */
  VZ.num = function (v) { var x = parseFloat(v); return isFinite(x) ? x : 0; };
  VZ.esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
})();
