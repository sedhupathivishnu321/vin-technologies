/* Digital Circuits visualizations (mostly interactive HTML widgets) */
(function () {
  var C = VZ.C, f = VZ.f, esc = VZ.esc;
  function h(tag, attrs, inner) { return '<' + tag + (attrs ? ' ' + attrs : '') + '>' + (inner || '') + '</' + tag + '>'; }

  VZ.add('baseconv', {
    type: 'html', title: 'Number systems: base conversion, signed representations, BCD, Gray and IEEE-754',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p"><span class="vz-pl">value</span><input id="bv" value="-45.375"></label><label class="vz-p"><span class="vz-pl">input base</span><select id="bb"><option value="10">decimal</option><option value="2">binary</option><option value="8">octal</option><option value="16">hex</option></select></label><label class="vz-p"><span class="vz-pl">word length n</span><input id="bn" type="number" value="8" min="2" max="32"></label></div><div class="vz-info" id="bo"></div>';
      var go = function () {
        var s = el.querySelector('#bv').value.trim(), base = +el.querySelector('#bb').value, n = Math.max(2, Math.min(32, +el.querySelector('#bn').value || 8));
        var neg = s[0] === '-'; if (neg) s = s.slice(1); var parts = s.split('.'), ip = parseInt(parts[0] || '0', base), fp = 0;
        if (isNaN(ip)) { el.querySelector('#bo').innerHTML = '<b class="bad">Not a valid number in that base.</b>'; return; }
        if (parts[1]) for (var i = 0; i < parts[1].length; i++) fp += parseInt(parts[1][i], base) / Math.pow(base, i + 1);
        var v = (neg ? -1 : 1) * (ip + fp), a = Math.abs(v), I = Math.floor(a), F = a - I;
        function fr(b) { var o = '', x = F; for (var k = 0; k < 10 && x > 1e-12; k++) { x *= b; var d = Math.floor(x); o += d.toString(b).toUpperCase(); x -= d; } return o ? '.' + o : ''; }
        var rows = [['Decimal', v], ['Binary', (v < 0 ? '−' : '') + I.toString(2) + fr(2)], ['Octal', (v < 0 ? '−' : '') + I.toString(8) + fr(8)], ['Hexadecimal', (v < 0 ? '−' : '') + I.toString(16).toUpperCase() + fr(16)]];
        var lim = Math.pow(2, n - 1), out = '';
        if (Number.isInteger(v)) {
          if (v >= -lim && v < lim) { var tc = ((v % Math.pow(2, n)) + Math.pow(2, n)) % Math.pow(2, n); rows.push(["2's complement (" + n + ' bits)', pad(tc.toString(2), n)]); rows.push(["1's complement", v < 0 ? pad((Math.pow(2, n) - 1 + v).toString(2), n) : pad(v.toString(2), n)]); rows.push(['Sign-magnitude', (v < 0 ? '1' : '0') + pad(Math.abs(v).toString(2), n - 1)]); }
          else out += '<p class="bad">' + v + ' does not fit in ' + n + "-bit 2's complement (range " + (-lim) + ' … ' + (lim - 1) + ').</p>';
          if (v >= 0) { rows.push(['BCD (8421)', String(v).split('').map(function (d) { return pad((+d).toString(2), 4); }).join(' ')]); rows.push(['Excess-3', String(v).split('').map(function (d) { return pad((+d + 3).toString(2), 4); }).join(' ')]); rows.push(['Gray code of binary', (v ^ (v >> 1)).toString(2)]); }
        }
        var b = new DataView(new ArrayBuffer(4)); b.setFloat32(0, v); var bits = pad((b.getUint32(0) >>> 0).toString(2), 32);
        rows.push(['IEEE-754 single', '<span class="bad">' + bits[0] + '</span> <span style="color:' + C[0] + '">' + bits.slice(1, 9) + '</span> ' + bits.slice(9) + ' (sign | exponent, bias 127 → ' + (parseInt(bits.slice(1, 9), 2) - 127) + ' | mantissa)']);
        el.querySelector('#bo').innerHTML = '<table class="vz-tab">' + rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td class="mono">' + r[1] + '</td></tr>'; }).join('') + '</table>' + out + "<p>n-bit 2's complement range: −2^(n−1) … 2^(n−1)−1 = " + (-lim) + ' … ' + (lim - 1) + ". Negate: invert all bits and add 1. Sign extension copies the MSB.</p>";
      };
      el.querySelectorAll('input,select').forEach(function (i) { i.oninput = go; }); go();
    },
    tasks: ['Type −1 with n = 8. All eight bits are 1 in 2’s complement.', 'Enter 0.1. Its binary expansion never ends, which is why 0.1 cannot be stored exactly.']
  });
  function pad(s, n) { while (s.length < n) s = '0' + s; return s; }

  VZ.add('hamming', {
    type: 'html', title: 'Hamming (7,4) code: encode, inject an error, compute the syndrome, correct',
    render: function (el) {
      var d = [1, 0, 1, 1], flip = -1;
      function draw() {
        var p1 = d[0] ^ d[1] ^ d[3], p2 = d[0] ^ d[2] ^ d[3], p4 = d[1] ^ d[2] ^ d[3], cw = [p1, p2, d[0], p4, d[1], d[2], d[3]], rx = cw.slice(); if (flip >= 0) rx[flip] ^= 1;
        var s1 = rx[0] ^ rx[2] ^ rx[4] ^ rx[6], s2 = rx[1] ^ rx[2] ^ rx[5] ^ rx[6], s4 = rx[3] ^ rx[4] ^ rx[5] ^ rx[6], syn = s4 * 4 + s2 * 2 + s1, names = ['p₁', 'p₂', 'd₁', 'p₄', 'd₂', 'd₃', 'd₄'];
        el.innerHTML = '<p>Data bits (click to toggle): ' + d.map(function (b, i) { return '<button type="button" class="bit" data-d="' + i + '">' + b + '</button>'; }).join('') + '</p>' +
          '<p>Codeword (positions 1–7). Click a position to flip it in the channel:</p><div class="bits">' + rx.map(function (b, i) { return '<button type="button" class="bit ' + (i === flip ? 'err' : (i === 0 || i === 1 || i === 3 ? 'par' : '')) + '" data-f="' + i + '">' + b + '<small>' + (i + 1) + ' ' + names[i] + '</small></button>'; }).join('') + '</div>' +
          '<div class="vz-info">p₁ checks positions 1,3,5,7 · p₂ checks 2,3,6,7 · p₄ checks 4,5,6,7 (even parity).<br>Syndrome s₄s₂s₁ = ' + s4 + s2 + s1 + ' = <b>' + syn + '</b> → ' + (syn ? 'error at position ' + syn + '; flip it back to correct.' : 'no error detected.') + '<br>Minimum distance 3: corrects 1 error or detects 2. Code rate 4/7. Hamming bound: 2^r ≥ m + r + 1.</div>';
        el.querySelectorAll('[data-d]').forEach(function (b) { b.onclick = function () { d[+b.dataset.d] ^= 1; flip = -1; draw(); }; });
        el.querySelectorAll('[data-f]').forEach(function (b) { b.onclick = function () { flip = flip === +b.dataset.f ? -1 : +b.dataset.f; draw(); }; });
      }
      draw();
    },
    tasks: ['Flip any single bit. The syndrome points straight at its position.', 'Flipping two bits (change data after one flip) would show how double errors get mis-corrected.']
  });

  /* boolean expression parser: vars A-D, ' (NOT), + (OR), . or juxtaposition (AND), ^ (XOR), parentheses */
  function parse(s) {
    var i = 0; s = s.replace(/\s+/g, '').toUpperCase();
    function expr() { var v = term(); while (s[i] === '+' || s[i] === '^') { var op = s[i++], r = term(); v = op === '+' ? or(v, r) : xor(v, r); } return v; }
    function term() { var v = fac(); while (i < s.length && (s[i] === '.' || s[i] === '(' || /[A-D01]/.test(s[i]))) { if (s[i] === '.') i++; var r = fac(); v = and(v, r); } return v; }
    function fac() { var v; if (s[i] === '(') { i++; v = expr(); if (s[i] !== ')') throw 0; i++; } else if (/[A-D]/.test(s[i])) { var c = s[i++]; v = function (e) { return e[c]; }; } else if (s[i] === '0' || s[i] === '1') { var k = +s[i++]; v = function () { return k; }; } else throw 0; while (s[i] === "'") { i++; v = not(v); } return v; }
    function or(a, b) { return function (e) { return a(e) | b(e); }; } function and(a, b) { return function (e) { return a(e) & b(e); }; } function xor(a, b) { return function (e) { return a(e) ^ b(e); }; } function not(a) { return function (e) { return 1 - a(e); }; }
    var r = expr(); if (i !== s.length) throw 0; return r;
  }
  VZ.add('truth', {
    type: 'html', title: 'Boolean expression → truth table, minterms and maxterms',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p" style="flex:1"><span class="vz-pl">F(A,B,C) or F(A,B,C,D). Use \' for NOT, + for OR, . or juxtaposition for AND, ^ for XOR</span><input id="te" value="AB + A\'C + BC"></label><label class="vz-p"><span class="vz-pl">variables</span><select id="tn"><option>3</option><option>4</option></select></label></div><div id="to"></div>';
      var go = function () { var n = +el.querySelector('#tn').value, V = 'ABCD'.slice(0, n).split(''), F; try { F = parse(el.querySelector('#te').value); } catch (e) { el.querySelector('#to').innerHTML = '<p class="bad">Could not parse the expression.</p>'; return; }
        var mins = [], rows = ''; for (var m = 0; m < (1 << n); m++) { var e = {}; V.forEach(function (v, k) { e[v] = (m >> (n - 1 - k)) & 1; }); var y = F(e) & 1; if (y) mins.push(m); rows += '<tr' + (y ? ' class="on"' : '') + '><td>' + m + '</td>' + V.map(function (v) { return '<td>' + e[v] + '</td>'; }).join('') + '<td><b>' + y + '</b></td></tr>'; }
        var maxs = []; for (m = 0; m < (1 << n); m++) if (mins.indexOf(m) < 0) maxs.push(m);
        el.querySelector('#to').innerHTML = '<div class="vz-split"><table class="vz-tab tt"><tr><th>m</th>' + V.map(function (v) { return '<th>' + v + '</th>'; }).join('') + '<th>F</th></tr>' + rows + '</table><div class="vz-info">F = Σm(' + mins.join(', ') + ')<br>F = ΠM(' + maxs.join(', ') + ')<br>Minimal SOP: <b>' + VZ.qm(n, mins, []) + '</b><br>Dual: swap + and ·, swap 0 and 1. Complement: F\' = Σm(' + maxs.join(', ') + ').<br>The consensus theorem says AB + A\'C + BC = AB + A\'C, so try it here.</div></div>';
      };
      el.querySelectorAll('input,select').forEach(function (i) { i.oninput = go; }); go();
    },
    tasks: ["Check De Morgan's law: (A+B)' and A'B' give the same truth table.", "Enter A^B^C. Odd parity has minterms 1, 2, 4, 7, and no two of them can be grouped."]
  });

  /* Quine-McCluskey with greedy/Petrick cover */
  VZ.qm = function (n, ones, dc) {
    if (!ones.length) return '0'; if (ones.length + dc.length === (1 << n)) return '1';
    var terms = ones.concat(dc).map(function (m) { return { v: m, mask: 0, ms: [m] }; }), primes = [];
    while (terms.length) { var next = [], used = {}, seen = {};
      for (var i = 0; i < terms.length; i++) for (var j = i + 1; j < terms.length; j++) { var a = terms[i], b = terms[j]; if (a.mask !== b.mask) continue; var d = a.v ^ b.v; if (d && !(d & (d - 1))) { used[i] = used[j] = 1; var k = (a.v & ~d) + '/' + (a.mask | d); if (!seen[k]) { seen[k] = 1; next.push({ v: a.v & ~d, mask: a.mask | d, ms: a.ms.concat(b.ms) }); } } }
      terms.forEach(function (t, i) { if (!used[i]) primes.push(t); }); terms = next; }
    var need = ones.slice(), chosen = [];
    while (need.length) { var ess = null; for (i = 0; i < need.length && !ess; i++) { var cov = primes.filter(function (p) { return p.ms.indexOf(need[i]) >= 0; }); if (cov.length === 1) ess = cov[0]; }
      if (!ess) { var best = null, bc = -1; primes.forEach(function (p) { var c = p.ms.filter(function (m) { return need.indexOf(m) >= 0; }).length * 10 - pop(p.mask) * -1; if (c > bc) { bc = c; best = p; } }); ess = best; }
      chosen.push(ess); need = need.filter(function (m) { return ess.ms.indexOf(m) < 0; }); primes = primes.filter(function (p) { return p !== ess; }); }
    var V = 'ABCD'.slice(0, n); return chosen.map(function (p) { var s = ''; for (var k = 0; k < n; k++) { var bit = 1 << (n - 1 - k); if (p.mask & bit) continue; s += V[k] + (p.v & bit ? '' : "'"); } return s || '1'; }).join(' + ');
    function pop(x) { var c = 0; while (x) { c += x & 1; x >>= 1; } return c; }
  };

  VZ.add('kmap', {
    type: 'html', title: 'Karnaugh map: click cells (0 → 1 → X) and read the minimal SOP',
    render: function (el) {
      var n = 4, cells = new Array(16).fill(0); [0, 2, 5, 7, 8, 10, 13, 15].forEach(function (m) { cells[m] = 1; });
      var G = [0, 1, 3, 2];
      function draw() {
        var rowsV = n === 4 ? G : [0, 1], colsV = G, rl = n === 4 ? 'AB' : 'A', cl = n === 4 ? 'CD' : 'BC';
        var t = '<table class="kmap"><tr><th>' + rl + ' \\ ' + cl + '</th>' + colsV.map(function (c) { return '<th>' + pad(c.toString(2), 2) + '</th>'; }).join('') + '</tr>';
        rowsV.forEach(function (r) { t += '<tr><th>' + pad(r.toString(2), n === 4 ? 2 : 1) + '</th>'; colsV.forEach(function (c) { var m = n === 4 ? r * 4 + c : r * 4 + c; var v = cells[m]; t += '<td class="k' + v + '" data-m="' + m + '">' + (v === 2 ? 'X' : v) + '<small>' + m + '</small></td>'; }); t += '</tr>'; });
        t += '</table>'; var ones = [], dc = []; for (var m = 0; m < (1 << n); m++) { if (cells[m] === 1) ones.push(m); if (cells[m] === 2) dc.push(m); }
        el.innerHTML = '<div class="vz-ctl"><label class="vz-p"><span class="vz-pl">variables</span><select id="kn"><option value="4"' + (n === 4 ? ' selected' : '') + '>4 (A,B,C,D)</option><option value="3"' + (n === 3 ? ' selected' : '') + '>3 (A,B,C)</option></select></label><button type="button" id="kc" class="vz-play">Clear</button></div><div class="vz-split">' + t + '<div class="vz-info">F = Σm(' + ones.join(', ') + ')' + (dc.length ? ' + d(' + dc.join(', ') + ')' : '') + '<br><b>Minimal SOP:</b> ' + VZ.qm(n, ones, dc) + '<br>Minimal POS: group the 0s to get F\', then complement: F\' = ' + VZ.qm(n, (function () { var z = []; for (var m = 0; m < (1 << n); m++) if (cells[m] === 0) z.push(m); return z; })(), dc) + '<br>Rows and columns follow Gray-code order, so neighbouring cells (including wrap-around edges and corners) differ in exactly one variable. Groups must be powers of 2; a group of 2^k cells removes k variables.</div></div>';
        el.querySelector('#kn').onchange = function () { n = +this.value; cells = new Array(16).fill(0); draw(); };
        el.querySelector('#kc').onclick = function () { cells = new Array(16).fill(0); draw(); };
        el.querySelectorAll('td[data-m]').forEach(function (td) { td.onclick = function () { var m = +td.dataset.m; cells[m] = (cells[m] + 1) % 3; draw(); if (window.VZ.onUse) window.VZ.onUse('kmap'); }; });
      }
      draw();
    },
    tasks: ['The preset is the 4-corner and centre pattern, which simplifies to B\'D\' + BD.', 'Mark a cell as X (don’t care) and see whether it lets a group grow larger.']
  });

  VZ.add('adder', {
    type: 'html', title: 'Ripple-carry adder / subtractor (4 or 8 bits) with overflow flags',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p"><span class="vz-pl">A (decimal)</span><input id="aa" type="number" value="5"></label><label class="vz-p"><span class="vz-pl">B (decimal)</span><input id="ab" type="number" value="6"></label><label class="vz-p"><span class="vz-pl">operation</span><select id="ao"><option value="0">A + B</option><option value="1">A − B (add 2\'s complement)</option></select></label><label class="vz-p"><span class="vz-pl">bits n</span><select id="an"><option>4</option><option selected>8</option></select></label><label class="vz-p"><span class="vz-pl">full-adder carry delay (ns)</span><input id="ad" type="number" value="2"></label></div><div id="ao2"></div>';
      var go = function () { var n = +el.querySelector('#an').value, mod = 1 << n, A = ((+el.querySelector('#aa').value % mod) + mod) % mod, B0 = ((+el.querySelector('#ab').value % mod) + mod) % mod, sub = +el.querySelector('#ao').value, B = sub ? (~B0) & (mod - 1) : B0, c = sub, cs = [c], S = 0;
        for (var i = 0; i < n; i++) { var a = (A >> i) & 1, b = (B >> i) & 1, s = a ^ b ^ c; c = (a & b) | (c & (a ^ b)); S |= s << i; cs.push(c); }
        var sA = A >= mod / 2 ? A - mod : A, sB = B0 >= mod / 2 ? B0 - mod : B0, sS = S >= mod / 2 ? S - mod : S, V = cs[n] ^ cs[n - 1];
        el.querySelector('#ao2').innerHTML = '<table class="vz-tab mono"><tr><td>carries</td><td>' + cs.slice(0, n).reverse().join(' ') + '</td></tr><tr><td>A</td><td>' + pad(A.toString(2), n).split('').join(' ') + '</td></tr><tr><td>' + (sub ? "B' (+1 via c₀)" : 'B') + '</td><td>' + pad(B.toString(2), n).split('').join(' ') + '</td></tr><tr><td>Sum</td><td><b>' + pad(S.toString(2), n).split('').join(' ') + '</b></td></tr></table><div class="vz-info">Unsigned: ' + A + (sub ? ' − ' : ' + ') + B0 + ' → ' + S + ' with carry-out C = ' + cs[n] + (sub ? ' (C = 1 means no borrow)' : (cs[n] ? ' (unsigned overflow)' : '')) + '<br>Signed: ' + sA + (sub ? ' − ' : ' + ') + sB + ' → ' + sS + ', <b>overflow V = c_n ⊕ c_(n−1) = ' + V + '</b>' + (V ? ' (the result does not fit)' : '') + '<br>Full adder: S = a⊕b⊕c, C = ab + c(a⊕b). Worst-case ripple delay = n·t_c = ' + n * (+el.querySelector('#ad').value) + ' ns. A carry-lookahead adder uses G = ab and P = a⊕b to cut this to about log n levels.</div>';
      };
      el.querySelectorAll('input,select').forEach(function (i) { i.oninput = go; }); go();
    },
    tasks: ['Try 100 + 50 with n = 8. The signed result overflows (the true 150 > 127) and V = 1.']
  });

  VZ.add('mux', {
    type: 'html', title: 'Implementing any 3-variable function with a 4:1 multiplexer',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p" style="flex:1"><span class="vz-pl">minterms of F(A,B,C), comma separated (A,B on select lines)</span><input id="mm" value="1,2,6,7"></label></div><div id="mo"></div>';
      var go = function () { var ms = el.querySelector('#mm').value.split(/[ ,]+/).map(Number).filter(function (x) { return x >= 0 && x < 8; });
        var rows = '', ins = []; for (var s = 0; s < 4; s++) { var m0 = s * 2, m1 = s * 2 + 1, a = ms.indexOf(m0) >= 0, b = ms.indexOf(m1) >= 0, v = a && b ? '1' : !a && !b ? '0' : b ? 'C' : "C'"; ins.push(v); rows += '<tr><td>' + pad(s.toString(2), 2) + '</td><td>I' + s + '</td><td>m' + m0 + ' (C=0): ' + (a ? 1 : 0) + '</td><td>m' + m1 + ' (C=1): ' + (b ? 1 : 0) + '</td><td><b>' + v + '</b></td></tr>'; }
        el.querySelector('#mo').innerHTML = '<table class="vz-tab"><tr><th>AB</th><th>input</th><th>first minterm</th><th>second minterm</th><th>connect</th></tr>' + rows + '</table><div class="vz-info">Rule: with A, B on the select lines, input I_k sees the pair (m_2k, m_2k+1). If both are 1 connect 1, if neither connect 0, if only C = 1 connect C, if only C = 0 connect C\'. So I₀..I₃ = ' + ins.join(', ') + '. A 2ⁿ:1 MUX can realise any (n+1)-variable function. A 3:8 decoder plus an OR gate on the minterm outputs also works.</div>';
      };
      el.querySelector('input').oninput = go; go();
    },
    tasks: ['Enter 1,2,4,7 (odd parity, A⊕B⊕C). The inputs come out as C, C\', C\', C.']
  });

  VZ.add('flipflop', {
    type: 'html', title: 'Flip-flop timing diagram: click the input bits for each clock edge',
    render: function (el) {
      var ty = 1, A = [1, 0, 1, 1, 0, 0, 1, 0, 1, 1], B = [0, 0, 1, 1, 1, 0, 1, 0, 0, 1], q0 = 0;
      function draw() {
        var names = [['S', 'R'], ['J', 'K'], ['D', ''], ['T', '']][ty], Q = [], q = q0, notes = [];
        for (var i = 0; i < A.length; i++) { var a = A[i], b = B[i], nq = q; if (ty === 0) { if (a && b) { notes.push(i); nq = q; } else nq = a ? 1 : b ? 0 : q; } else if (ty === 1) nq = a && b ? 1 - q : a ? 1 : b ? 0 : q; else if (ty === 2) nq = a; else nq = a ? 1 - q : q; q = nq; Q.push(q); }
        var W = 36, row = function (lab, vals, col, click) { var d = '', x = 50, y0 = 0; vals.forEach(function (v, i) { var y = v ? 6 : 26; d += (i ? 'L' + x + ' ' + y : 'M' + x + ' ' + y) + 'L' + (x + W) + ' ' + y; x += W; }); return '<g transform="translate(0,' + click.y + ')"><text class="t" x="4" y="20">' + lab + '</text><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2.2"/>' + (click.k ? vals.map(function (v, i) { return '<rect x="' + (50 + i * W) + '" y="0" width="' + W + '" height="32" fill="transparent" style="cursor:pointer" data-k="' + click.k + '" data-i="' + i + '"/>'; }).join('') : '') + '</g>'; };
        var clk = ''; for (var i = 0; i < A.length; i++) clk += 'M' + (50 + i * W) + ' 26L' + (50 + i * W + W / 2) + ' 26L' + (50 + i * W + W / 2) + ' 6L' + (50 + (i + 1) * W) + ' 6L' + (50 + (i + 1) * W) + ' 26';
        var svg = '<svg class="fg" viewBox="0 0 ' + (60 + A.length * W) + ' 175" width="100%"><text class="t" x="4" y="20">CLK</text><path d="' + clk + '" fill="none" stroke="currentColor" stroke-width="1.6"/>' + row(names[0], A, C[0], { y: 36, k: 'a' }) + (names[1] ? row(names[1], B, C[2], { y: 72, k: 'b' }) : '') + row('Q', Q, C[1], { y: names[1] ? 108 : 72 }) + '</svg>';
        el.innerHTML = '<div class="vz-ctl"><label class="vz-p"><span class="vz-pl">flip-flop</span><select id="ft"><option value="0">SR</option><option value="1">JK</option><option value="2">D</option><option value="3">T</option></select></label><label class="vz-p"><span class="vz-pl">initial Q</span><select id="fq"><option>0</option><option>1</option></select></label></div>' + svg + '<div class="vz-info">Inputs are sampled at each rising edge (the middle of every clock slot). Q after each edge: ' + Q.join(' ') + '. Characteristic equations: SR Q⁺ = S + R\'Q (SR = 11 not allowed' + (notes.length ? '; <b class="bad">S = R = 1 at edge ' + notes.map(function (x) { return x + 1; }).join(', ') + '</b>' : '') + '), JK Q⁺ = JQ\' + K\'Q (11 toggles), D Q⁺ = D, T Q⁺ = T ⊕ Q. Click a waveform slot to toggle that input bit.</div>';
        el.querySelector('#ft').value = ty; el.querySelector('#fq').value = q0;
        el.querySelector('#ft').onchange = function () { ty = +this.value; draw(); }; el.querySelector('#fq').onchange = function () { q0 = +this.value; draw(); };
        el.querySelectorAll('rect[data-k]').forEach(function (r) { r.onclick = function () { var arr = r.dataset.k === 'a' ? A : B; arr[+r.dataset.i] ^= 1; draw(); if (window.VZ.onUse) window.VZ.onUse('flipflop'); }; });
      }
      draw();
    },
    tasks: ['Set J = K = 1 on every edge. Q toggles, giving a divide-by-2 output.', 'A D flip-flop simply delays D by one clock.']
  });

  VZ.add('counter', {
    type: 'html', title: 'Counters: binary, mod-N, ring and Johnson state sequences',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p"><span class="vz-pl">counter</span><select id="ct"><option value="0">binary up (mod 2ⁿ)</option><option value="1">mod-N (reset at N)</option><option value="2">ring (one-hot)</option><option value="3">Johnson (twisted ring)</option><option value="4">binary down</option></select></label><label class="vz-p"><span class="vz-pl">flip-flops n</span><input id="cn" type="number" value="3" min="2" max="6"></label><label class="vz-p"><span class="vz-pl">N (for mod-N)</span><input id="cN" type="number" value="6" min="2" max="64"></label><label class="vz-p"><span class="vz-pl">t_pd per FF (ns)</span><input id="cd" type="number" value="10"></label></div><div id="co"></div>';
      var go = function () { var t = +el.querySelector('#ct').value, n = Math.max(2, Math.min(6, +el.querySelector('#cn').value || 3)), N = +el.querySelector('#cN').value || 6, td = +el.querySelector('#cd').value || 10, seq = [], s;
        if (t === 0) for (s = 0; s < (1 << n); s++) seq.push(s); else if (t === 4) for (s = (1 << n) - 1; s >= 0; s--) seq.push(s); else if (t === 1) for (s = 0; s < Math.min(N, 1 << n); s++) seq.push(s); else if (t === 2) for (s = 0; s < n; s++) seq.push(1 << (n - 1 - s)); else { var x = 0; for (s = 0; s < 2 * n; s++) { seq.push(x); x = ((x >> 1) | ((1 - (x & 1)) << (n - 1))) & ((1 << n) - 1); } }
        var mod = seq.length, W = 22, svg = '<svg class="fg" viewBox="0 0 ' + (50 + (mod * 2) * W) + ' ' + (20 + n * 34) + '" width="100%">';
        for (var b = n - 1; b >= 0; b--) { var y = 10 + (n - 1 - b) * 34, d = ''; for (var i = 0; i < mod * 2; i++) { var v = (seq[i % mod] >> b) & 1, yy = v ? y : y + 22; d += (i ? 'L' : 'M') + (40 + i * W) + ' ' + yy + 'L' + (40 + (i + 1) * W) + ' ' + yy; } svg += '<text class="t" x="2" y="' + (y + 16) + '">Q' + b + '</text><path d="' + d + '" fill="none" stroke="' + C[b % C.length] + '" stroke-width="2"/>'; }
        svg += '</svg>';
        el.querySelector('#co').innerHTML = svg + '<div class="vz-info">States: ' + seq.map(function (v) { return pad(v.toString(2), n); }).join(' → ') + ' → (repeat)<br><b>Modulus = ' + mod + '</b> · Q' + (n - 1) + ' frequency = f_clk/' + (t === 2 || t === 3 ? mod : (t === 1 ? mod : Math.pow(2, n))) + ' (for binary counters each stage divides by 2) · ring counter uses n FFs for mod n; Johnson uses n FFs for mod 2n · ripple (asynchronous) worst-case settling = n·t_pd = ' + n * td + ' ns, so f_max ≈ ' + f(1000 / (n * td)) + ' MHz; a synchronous counter needs only t_pd + t_gate + t_setup.' + (t === 1 ? ' For mod-' + N + ' with asynchronous reset, NAND the outputs that are 1 in state ' + N + ' = ' + pad(N.toString(2), n) + ' into CLR' + (N > (1 << n) ? ' <b class="bad">(N exceeds 2ⁿ: use more flip-flops)</b>' : '') + '.' : '') + '</div>';
      };
      el.querySelectorAll('input,select').forEach(function (i) { i.oninput = go; }); go();
    },
    tasks: ['A Johnson counter with 4 FFs gives 8 states. Decoding each state needs only a 2-input gate.']
  });

  VZ.add('fsm', {
    type: 'html', title: 'Sequence-detector FSM (Mealy, overlapping) built from the pattern',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p"><span class="vz-pl">pattern to detect</span><input id="fp" value="1011"></label><label class="vz-p" style="flex:1"><span class="vz-pl">input stream</span><input id="fs" value="0101101101011"></label><label class="vz-p"><span class="vz-pl">overlap allowed</span><select id="fo"><option value="1">yes</option><option value="0">no</option></select></label></div><div id="fo2"></div>';
      var go = function () { var P = el.querySelector('#fp').value.replace(/[^01]/g, ''), X = el.querySelector('#fs').value.replace(/[^01]/g, ''), ov = +el.querySelector('#fo').value; if (!P) return; var k = P.length, T = [];
        for (var s = 0; s < k; s++) { T.push([0, 1].map(function (b) { var str = P.slice(0, s) + b, out = 0, ns; if (str === P) { out = 1; if (!ov) return [0, out]; } for (ns = Math.min(str.length, k) - (str === P ? 1 : 0); ns > 0; ns--) if (str.slice(str.length - ns) === P.slice(0, ns)) break; return [ns, out]; })); }
        var st = 0, trace = [], outs = ''; for (var i = 0; i < X.length; i++) { var t = T[st][+X[i]]; trace.push('S' + st); outs += t[1]; st = t[0]; }
        var tbl = '<table class="vz-tab"><tr><th>state (bits matched)</th><th>x = 0 → next / z</th><th>x = 1 → next / z</th></tr>' + T.map(function (r, s) { return '<tr><td>S' + s + ' "' + P.slice(0, s) + '"</td><td>S' + r[0][0] + ' / ' + r[0][1] + '</td><td>S' + r[1][0] + ' / ' + r[1][1] + '</td></tr>'; }).join('') + '</table>';
        el.querySelector('#fo2').innerHTML = tbl + '<div class="vz-info mono">x: ' + X.split('').join(' ') + '<br>z: ' + outs.split('').join(' ') + '</div><div class="vz-info">Mealy detector: ' + k + ' states, needing ⌈log₂' + k + '⌉ = ' + Math.ceil(Math.log2(Math.max(2, k))) + ' flip-flops. A Moore version needs ' + (k + 1) + ' states because the output belongs to the state. Next-state rule: on a mismatch, fall back to the longest prefix of the pattern that is still a suffix of what was seen (KMP failure function).</div>';
      };
      el.querySelectorAll('input,select').forEach(function (i) { i.oninput = go; }); go();
    },
    tasks: ['Compare overlapping and non-overlapping detection for pattern 11 on the stream 1111.']
  });

  VZ.add('timing', {
    type: 'form', title: 'Synchronous timing: maximum clock frequency and hold check',
    inputs: [{ k: 'tcq', l: 't_clk→Q (ns)', v: 1 }, { k: 'tmax', l: 'combinational max delay (ns)', v: 6 }, { k: 'tmin', l: 'combinational min delay (ns)', v: 0.5 }, { k: 'tsu', l: 't_setup (ns)', v: 1.5 }, { k: 'th', l: 't_hold (ns)', v: 1 }, { k: 'sk', l: 'clock skew (capture − launch) (ns)', v: 0.5 }],
    out: function (p) { var T = p.tcq + p.tmax + p.tsu - p.sk, hold = p.tcq + p.tmin - p.th - p.sk; return '<p><b>Setup constraint</b>: T_clk ≥ t_cq + t_comb,max + t_su − t_skew = ' + f(T) + ' ns → <b>f_max = ' + f(1000 / T) + ' MHz</b></p><p><b>Hold constraint</b>: t_cq + t_comb,min ≥ t_hold + t_skew → slack = ' + f(hold) + ' ns ' + (hold >= 0 ? '(met)' : '<b class="bad">(VIOLATED: add delay buffers on the short path; a slower clock does not fix hold)</b>') + '</p><p>Positive skew (capture clock arrives late) helps setup but hurts hold. Pipelining splits t_comb across registers, so throughput rises while latency grows by the register overhead.</p>'; },
    tasks: ['Raise the skew to 2 ns. Setup improves but hold fails.']
  });

  VZ.add('memory', {
    type: 'form', title: 'Memory organisation: chips, address lines and decoders',
    inputs: [{ k: 'W', l: 'required words (e.g. 65536)', v: 65536 }, { k: 'B', l: 'required word width (bits)', v: 16 }, { k: 'w', l: 'chip words', v: 16384 }, { k: 'b', l: 'chip width (bits)', v: 8 }],
    out: function (p) { var rows = Math.ceil(p.W / p.w), cols = Math.ceil(p.B / p.b), a = Math.ceil(Math.log2(p.W)), ac = Math.ceil(Math.log2(p.w)); return '<table class="vz-tab"><tr><td>Chips needed</td><td>' + rows + ' (depth) × ' + cols + ' (width) = <b>' + rows * cols + '</b></td></tr><tr><td>Total capacity</td><td>' + f(p.W * p.B / 8 / 1024) + ' KB</td></tr><tr><td>Address lines (system)</td><td>log₂ ' + p.W + ' = ' + a + '</td></tr><tr><td>Address lines per chip</td><td>' + ac + '</td></tr><tr><td>Lines for chip select</td><td>' + (a - ac) + ' → a ' + (a - ac) + ':' + Math.pow(2, a - ac) + ' decoder</td></tr></table><p>Width expansion puts chips side by side on the same address. Depth expansion uses the high address bits to choose a row of chips. A RAM with 2^m words × n bits has m address pins and n data pins. DRAM multiplexes row and column addresses, so it needs only m/2 address pins.</p>'; },
    tasks: ['Build 64K × 16 from 16K × 8 chips. You need 4 × 2 = 8 chips and a 2:4 decoder.']
  });

  VZ.add('adc', {
    type: 'plot', title: 'Quantization: n-bit ADC staircase, error and SQNR',
    params: [{ k: 'n', l: 'bits n', min: 1, max: 8, st: 1, v: 3 }, { k: 'Vr', l: 'full scale V_FS (V)', min: 1, max: 10, st: 0.5, v: 8 }, { k: 'A', l: 'input amplitude (fraction of FS/2)', min: 0.1, max: 1, st: 0.05, v: 1 }, { k: 'rnd', l: 'rounding (else truncation)', chk: true, v: 1 }],
    panels: [{ xr: [0, 1], yr: function (p) { return [-0.5, p.Vr + 0.5]; }, xl: 'time (one period)', yl: 'V', h: 240, draw: function (P, p) { var L = Math.pow(2, p.n), D = p.Vr / L, x = function (t) { return p.Vr / 2 + p.A * (p.Vr / 2 - 1e-9) * Math.sin(2 * Math.PI * t); }, qz = function (t) { var c = p.rnd ? Math.round(x(t) / D - 0.5) : Math.floor(x(t) / D); c = Math.max(0, Math.min(L - 1, c)); return (c + (p.rnd ? 0.5 : 0)) * D; }; P.fn(x, C[0], { w: 1.6, n: 800 }); P.fn(qz, C[1], { w: 2.2, n: 1600 }); } },
      { xr: [0, 1], yr: function (p) { var D = p.Vr / Math.pow(2, p.n); return [-D, D]; }, xl: 'time', yl: 'error', h: 160, draw: function (P, p) { var L = Math.pow(2, p.n), D = p.Vr / L, x = function (t) { return p.Vr / 2 + p.A * (p.Vr / 2 - 1e-9) * Math.sin(2 * Math.PI * t); }; P.fn(function (t) { var c = p.rnd ? Math.round(x(t) / D - 0.5) : Math.floor(x(t) / D); c = Math.max(0, Math.min(L - 1, c)); return x(t) - (c + (p.rnd ? 0.5 : 0)) * D; }, C[2], { w: 1.4, n: 1600 }); P.hline(D / 2, P.mute); P.hline(-D / 2, P.mute); } }],
    info: function (p) { var D = p.Vr / Math.pow(2, p.n); return '<b>Resolution</b> Δ = V_FS/2ⁿ = ' + eng(D, 'V') + ' · ' + Math.pow(2, p.n) + ' levels · max error ±Δ/2 (rounding) or Δ (truncation) · noise power Δ²/12 · <b>SQNR</b> = 6.02n + 1.76 = ' + f(6.02 * p.n + 1.76) + ' dB for a full-scale sine (each extra bit adds 6 dB) · conversion times: flash 1 clock (2ⁿ − 1 comparators), successive approximation n clocks, dual-slope up to 2^(n+1) clocks · DAC output for code k = k·Δ (R-2R ladder).'; },
    tasks: ['Go from 3 bits to 4 bits. The error band halves (+6 dB).']
  });

  VZ.add('pipeline', {
    type: 'html', title: 'Instruction pipeline: space-time diagram, stalls and speed-up',
    render: function (el) {
      el.innerHTML = '<div class="vz-ctl"><label class="vz-p"><span class="vz-pl">stages k</span><input id="pk" type="number" value="5" min="2" max="8"></label><label class="vz-p"><span class="vz-pl">instructions n</span><input id="pn" type="number" value="6" min="1" max="12"></label><label class="vz-p"><span class="vz-pl">stall cycles after instruction #</span><input id="ps" type="number" value="3" min="0" max="12"></label><label class="vz-p"><span class="vz-pl">stalls</span><input id="pc" type="number" value="1" min="0" max="4"></label></div><div id="po"></div>';
      var go = function () { var k = Math.max(2, Math.min(8, +el.querySelector('#pk').value || 5)), n = Math.max(1, Math.min(12, +el.querySelector('#pn').value || 6)), sa = +el.querySelector('#ps').value || 0, sc = +el.querySelector('#pc').value || 0, names = ['IF', 'ID', 'EX', 'MEM', 'WB', 'S6', 'S7', 'S8'];
        var start = [], cur = 0; for (var i = 0; i < n; i++) { start.push(cur); cur += 1 + (i + 1 === sa ? sc : 0); }
        var total = start[n - 1] + k, t = '<div class="pipe"><table class="vz-tab"><tr><th></th>' + Array.from({ length: total }, function (_, c) { return '<th>' + (c + 1) + '</th>'; }).join('') + '</tr>';
        for (i = 0; i < n; i++) { t += '<tr><td>I' + (i + 1) + '</td>'; for (var c = 0; c < total; c++) { var s = c - start[i]; t += s >= 0 && s < k ? '<td class="ps s' + s + '">' + names[s] + '</td>' : '<td></td>'; } t += '</tr>'; }
        t += '</table></div>';
        el.querySelector('#po').innerHTML = t + '<div class="vz-info">Total cycles = (k + n − 1) + stalls = ' + (k + n - 1) + ' + ' + (sa >= 1 && sa < n ? sc : 0) + ' = <b>' + total + '</b> · non-pipelined = n·k = ' + n * k + ' · <b>speed-up</b> = ' + f(n * k / total) + ' (ideal limit k = ' + k + ' as n → ∞) · CPI with stalls = 1 + stalls per instruction. Hazards: structural (resource clash), data (RAW, fixed by forwarding or stalls), control (branches, fixed by flush, prediction or delayed branch).</div>';
      };
      el.querySelectorAll('input').forEach(function (i) { i.oninput = go; }); go();
    },
    tasks: ['Set n = 100 mentally: the speed-up approaches k. A 1-cycle stall per branch with 20% branches raises the CPI to 1.2.']
  });
})();
