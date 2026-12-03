/* UGC NET Electronic Science course: visualizations for topics outside the GATE syllabus
   (power amplifiers, regulators, 555/PLL, 8085/8086/8051, C, microwave, radar, satellite, cellular,
   fibre, power electronics, optoelectronics, measurements, transducers). Uses VZ from core.js. */
(function () {
  var C = VZ.C, f = VZ.f, eng = VZ.eng, M = VZ.M, PI = Math.PI;
  function hx(v, n) { v = v >>> 0; var s = v.toString(16).toUpperCase(); while (s.length < (n || 2)) s = '0' + s; return s; }
  function bin(v, n) { var s = (v >>> 0).toString(2); while (s.length < (n || 8)) s = '0' + s; return s; }

  /* ---------------- Unit 3 ---------------- */
  VZ.add('poweramp', {
    type: 'plot', title: 'Power amplifier classes: output, supply power, dissipation and efficiency',
    params: [{ k: 'cl', l: 'class', opts: ['A (series-fed)', 'A (transformer-coupled)', 'B push-pull', 'AB push-pull'], v: 2 }, { k: 'x', l: 'signal level V_p / V_p,max', min: 0, max: 1, st: 0.01, v: 0.8 }, { k: 'V', l: 'V_CC (V)', min: 6, max: 40, st: 1, v: 20 }, { k: 'R', l: 'R_L (Ω)', min: 4, max: 32, st: 1, v: 8 }],
    panels: [{ xr: [0, 2], yr: [-1.2, 1.2], xl: 'time (cycles)', yl: 'normalised', h: 210, draw: function (P, p) {
      var x = p.x, s = function (t) { return x * Math.sin(2 * PI * t); };
      P.fn(s, '#9aa4b2', { w: 1.2, dash: true, n: 500 });
      if (p.cl < 2) { P.fn(function (t) { return 0.5 + 0.5 * s(t); }, C[0], { w: 2.2, n: 500 }); P.hline(0.5, C[1], 'I_CQ'); }
      else { var dz = p.cl === 2 ? 0.08 : 0; P.fn(function (t) { var v = s(t); return Math.abs(v) < dz ? 0 : v - Math.sign(v) * dz; }, C[0], { w: 2.2, n: 800 }); P.fn(function (t) { return Math.max(0, s(t)); }, C[2], { w: 1.2, n: 500 }); P.fn(function (t) { return Math.min(0, s(t)); }, C[1], { w: 1.2, n: 500 }); }
    } }, { xr: [0, 1], yr: [0, 1.05], xl: 'signal level V_p / V_p,max', yl: 'power / P_ac,max', h: 210, draw: function (P, p) {
      var cl = p.cl, pa = function (x) { return x * x; }, pd = function (x) { return cl === 0 ? 4 : cl === 1 ? 2 : (4 / PI) * x; };
      P.fn(pa, C[2], { w: 2, label: 'P_ac' }); P.fn(pd, C[0], { w: 2, label: 'P_dc' }); P.fn(function (x) { return pd(x) - pa(x); }, C[1], { w: 2, label: 'P_D' });
      P.vline(p.x, P.mute);
    } }],
    info: function (p) {
      var V = p.V, R = p.R, x = p.x, Pmax, Pdc, Pac, eta;
      if (p.cl === 0) { var Icq = V / (2 * R); Pmax = V * Icq / 4; Pdc = V * Icq; Pac = Pmax * x * x; }
      else if (p.cl === 1) { Pmax = V * V / (2 * R); Pdc = 2 * Pmax; Pac = Pmax * x * x; }
      else { Pmax = V * V / (2 * R); Pac = Pmax * x * x; Pdc = 2 * V * V * x / (PI * R); }
      eta = Pdc ? Pac / Pdc * 100 : 0;
      return '<b>P_ac</b> = ' + f(Pac) + ' W (max ' + f(Pmax) + ' W) · <b>P_dc</b> = ' + f(Pdc) + ' W · <b>transistor dissipation</b> = ' + f(Pdc - Pac) + ' W · <b>efficiency</b> = ' + f(eta) + '% (theoretical maximum ' + ['25', '50', '78.5', '≈ 78.5'][p.cl] + '%). ' + (p.cl >= 2 ? 'Peak dissipation of each transistor V_CC²/(π²R_L) = ' + f(V * V / (PI * PI * R)) + ' W occurs at V_p = 0.636 V_CC. ' : 'In class A the dissipation is largest with no signal. ') + (p.cl === 2 ? 'The flat steps near zero crossing are crossover distortion.' : '');
    },
    tasks: ['In class B, move the signal level and find where the red dissipation curve peaks (about 0.64).', 'Compare class A series-fed at full drive: three quarters of the supply power becomes heat.', 'Switch to class AB and see the crossover steps disappear.']
  });

  VZ.add('zenerreg', {
    type: 'plot', title: 'Zener shunt regulator: when regulation holds and where the power goes',
    params: [{ k: 'Vi', l: 'input V_i (V)', min: 6, max: 30, st: 0.5, v: 15 }, { k: 'Vz', l: 'Zener V_Z (V)', min: 3.3, max: 15, st: 0.1, v: 9.1 }, { k: 'Rs', l: 'series R_S (Ω)', min: 22, max: 1000, st: 1, v: 100 }, { k: 'RL', l: 'load R_L (Ω)', min: 20, max: 5000, st: 10, v: 500 }, { k: 'Pz', l: 'Zener rating (W)', min: 0.25, max: 5, st: 0.25, v: 1 }],
    panels: [{ xr: [0, 5000], yr: function (p) { return [0, p.Vi * 1.05]; }, xl: 'R_L (Ω)', yl: 'V_out (V)', h: 240, draw: function (P, p) {
      P.fn(function (RL) { var Vo = p.Vi * RL / (RL + p.Rs); return Math.min(Vo, p.Vz); }, C[0], { w: 2.4, n: 500 });
      P.hline(p.Vz, C[2], 'V_Z'); P.vline(p.RL, C[1], 'R_L'); var Rmin = p.Vz * p.Rs / (p.Vi - p.Vz); if (Rmin > 0) P.vline(Rmin, P.mute, 'R_L,min');
    } }],
    info: function (p) {
      var on = p.Vi * p.RL / (p.RL + p.Rs) >= p.Vz, Is = (p.Vi - p.Vz) / p.Rs, IL = on ? p.Vz / p.RL : p.Vi / (p.RL + p.Rs), Iz = on ? Is - IL : 0, Pz = Iz * p.Vz, Izm = p.Pz / p.Vz;
      return (on ? '<b class="good">Regulating</b>: V_out = ' + f(p.Vz) + ' V' : '<b class="bad">Out of regulation</b>: the Zener is off, V_out = ' + f(p.Vi * p.RL / (p.RL + p.Rs)) + ' V') + ' · I_S = (V_i − V_Z)/R_S = ' + eng(Is, 'A') + ' · I_L = ' + eng(IL, 'A') + ' · I_Z = ' + eng(Iz, 'A') + ' · P_Z = ' + f(Pz) + ' W ' + (Pz > p.Pz ? '<b class="bad">exceeds the rating!</b>' : '') + ' · worst case (no load) P_Z = ' + f(Is * p.Vz) + ' W' + (Is > Izm ? ' <b class="bad">&gt; rating: increase R_S</b>' : '') + ' · minimum load R_L = V_Z R_S/(V_i − V_Z) = ' + f(p.Vz * p.Rs / Math.max(p.Vi - p.Vz, 1e-9)) + ' Ω.';
    },
    tasks: ['Reduce R_L until regulation is lost and check it against R_L,min.', 'Disconnect the load (R_L = 5000 Ω) and raise V_i: watch the Zener dissipation approach its rating.']
  });

  VZ.add('timer555', {
    type: 'plot', title: '555 timer: capacitor voltage, thresholds and output (astable / monostable)',
    params: [{ k: 'm', l: 'mode', opts: ['astable', 'monostable'], v: 0 }, { k: 'RA', l: 'R_A or R (kΩ)', min: 1, max: 100, st: 0.5, v: 10 }, { k: 'RB', l: 'R_B (kΩ, astable)', min: 1, max: 100, st: 0.5, v: 22 }, { k: 'Cu', l: 'C (µF)', min: 0.01, max: 10, st: 0.01, v: 1 }, { k: 'dio', l: 'diode across R_B', chk: true, v: 0 }],
    panels: [{ xr: function (p) { var T = p.m ? 1.1 * p.RA * p.Cu * 3 : 0.693 * (p.RA + 2 * p.RB) * p.Cu * 3.2; return [0, T]; }, yr: [-0.1, 1.15], xl: 't (ms)', yl: 'v / V_CC', h: 260, draw: function (P, p) {
      var pts = [], out = [], v = 0, o = 1, dt = (P.xr[1]) / 3000, t;
      if (p.m) { var tau = p.RA * p.Cu; for (t = 0; t <= P.xr[1]; t += dt) { var tt = t % (P.xr[1] / 2.5); var trig = tt < dt * 2; if (trig) { o = 1; v = 0; } if (o) { v += (1 - v) * dt / tau; if (v >= 2 / 3) { o = 0; } } else v = 0; pts.push([t, v]); out.push([t, o ? 1.1 : 0.02]); } }
      else { v = 1 / 3; o = 1; var tc = (p.dio ? p.RA : p.RA + p.RB) * p.Cu, td = p.RB * p.Cu; for (t = 0; t <= P.xr[1]; t += dt) { if (o) { v += (1 - v) * dt / tc; if (v >= 2 / 3) o = 0; } else { v -= v * dt / td; if (v <= 1 / 3) o = 1; } pts.push([t, v]); out.push([t, o ? 1.1 : 0.02]); } }
      P.hline(2 / 3, C[1], '2V_CC/3'); P.hline(1 / 3, C[2], 'V_CC/3'); P.line(out, '#9aa4b2', { w: 1.6 }); P.line(pts, C[0], { w: 2.2 });
    } }],
    info: function (p) {
      if (p.m) return '<b>Monostable</b>: pulse width T = 1.1RC = ' + f(1.1 * p.RA * p.Cu) + ' ms (independent of V_CC). The grey trace is the output; the capacitor charges toward V_CC until it reaches 2V_CC/3.';
      var tH = 0.693 * (p.dio ? p.RA : p.RA + p.RB) * p.Cu, tL = 0.693 * p.RB * p.Cu;
      return '<b>Astable</b>: t_H = 0.693(' + (p.dio ? 'R_A' : 'R_A + R_B') + ')C = ' + f(tH) + ' ms · t_L = 0.693R_BC = ' + f(tL) + ' ms · f = ' + f(1000 / (tH + tL)) + ' Hz · duty cycle = ' + f(tH / (tH + tL) * 100) + '%' + (p.dio ? ' (diode lets the duty cycle go below 50%)' : ' (always above 50% without a diode)') + '.';
    },
    tasks: ['Make the duty cycle as close to 50% as you can without the diode, then tick the diode and set R_A = R_B.', 'Switch to monostable and double C: the pulse doubles.']
  });

  /* ---------------- Unit 5: 8085 / 8086 / 8051 / C ---------------- */
  VZ.add('flags85', {
    type: 'form', title: '8085 ALU and flags: add, subtract, AND, OR, XOR, compare',
    inputs: [{ k: 'a', l: 'accumulator A (decimal 0–255)', v: 154 }, { k: 'b', l: 'operand B (decimal 0–255)', v: 135 }, { k: 'op', l: 'operation', opts: ['ADD B', 'SUB B', 'ANA B', 'ORA B', 'XRA B', 'CMP B', 'INR A', 'DCR A'], v: 0 }],
    out: function (p) {
      var a = Math.max(0, Math.min(255, Math.round(p.a))), b = Math.max(0, Math.min(255, Math.round(p.b))), r, cy = null, ac, names = ['ADD B', 'SUB B', 'ANA B', 'ORA B', 'XRA B', 'CMP B', 'INR A', 'DCR A'], op = names[p.op];
      switch (p.op) {
        case 0: r = a + b; cy = r > 255 ? 1 : 0; ac = ((a & 15) + (b & 15)) > 15 ? 1 : 0; break;
        case 1: case 5: r = a - b; cy = a < b ? 1 : 0; ac = (a & 15) < (b & 15) ? 1 : 0; break;
        case 2: r = a & b; cy = 0; ac = 1; break;
        case 3: r = a | b; cy = 0; ac = 0; break;
        case 4: r = a ^ b; cy = 0; ac = 0; break;
        case 6: r = a + 1; ac = (a & 15) === 15 ? 1 : 0; break;
        default: r = a - 1; ac = (a & 15) === 0 ? 1 : 0;
      }
      var R = r & 255, s = R >> 7, z = R === 0 ? 1 : 0, pp = (bin(R).split('1').length - 1) % 2 === 0 ? 1 : 0;
      var res = p.op === 5 ? 'A unchanged = ' + hx(a) + 'H (result discarded)' : 'A = ' + hx(R) + 'H = ' + bin(R) + 'B';
      return '<table class="vz-tab"><tr><td>Operation</td><td><b>' + op + '</b> with A = ' + hx(a) + 'H, B = ' + hx(b) + 'H</td></tr><tr><td>Result</td><td>' + res + '</td></tr><tr><td>Flags</td><td>S = ' + s + ' · Z = ' + z + ' · AC = ' + ac + ' · P = ' + pp + ' · CY = ' + (cy == null ? 'unchanged (INR/DCR do not affect CY)' : cy) + '</td></tr><tr><td>Flag register</td><td>' + s + z + '×' + ac + '×' + pp + '×' + (cy == null ? '–' : cy) + ' (S Z – AC – P – CY)</td></tr></table>' + (p.op === 5 ? '<p>CMP: A &lt; B gives CY = 1; A = B gives Z = 1; A &gt; B gives CY = 0 and Z = 0.</p>' : '');
    },
    tasks: ['Add 9AH (154) and 87H (135): CY = 1, AC = 1, P = 1.', 'Use CMP with equal numbers and check that Z = 1.', 'Find two numbers whose sum sets Z = 1 and CY = 1.']
  });

  VZ.add('sim85', {
    type: 'html', title: 'Mini 8085 simulator: type a program, step through it and watch registers and flags',
    render: function (c) {
      var DEF = 'MVI A, 05H\nMVI B, 03H\nMVI C, 00H\nLOOP: ADD B\nINR C\nCPI 14H\nJC LOOP\nSTA 2050H\nHLT';
      c.innerHTML = '<div class="s85"><textarea id="s85src" rows="11" spellcheck="false" style="width:100%;font-family:ui-monospace,monospace;font-size:13px">' + DEF + '</textarea><div class="cnav"><button type="button" class="btn" id="s85step">Step</button><button type="button" class="btn btn-p" id="s85run">Run</button><button type="button" class="btn" id="s85rst">Reset</button></div><div id="s85out"></div><p class="small">Supported: MOV, MVI, LXI, LDA, STA, LHLD, SHLD, LDAX, STAX, XCHG, ADD, ADI, ADC, ACI, SUB, SUI, SBB, SBI, INR, DCR, INX, DCX, DAD, ANA, ANI, ORA, ORI, XRA, XRI, CMP, CPI, CMA, CMC, STC, RLC, RRC, RAL, RAR, JMP, JC, JNC, JZ, JNZ, JP, JM, JPE, JPO, PUSH, POP, CALL, RET, NOP, HLT. Numbers in hex need an H suffix.</p></div>';
      var S, prog, labels, err;
      function reset() { S = { A: 0, B: 0, C: 0, D: 0, E: 0, H: 0, L: 0, SP: 0xFFFF, F: { S: 0, Z: 0, AC: 0, P: 0, CY: 0 }, pc: 0, mem: {}, halt: false, n: 0, stack: [] }; parse(); show(); }
      function num(t) { t = t.trim().toUpperCase(); if (/^[0-9A-F]+H$/.test(t)) return parseInt(t.slice(0, -1), 16); if (/^\d+$/.test(t)) return parseInt(t, 10); if (labels[t] != null) return labels[t]; throw new Error('bad number ' + t); }
      function parse() { err = ''; prog = []; labels = {}; document.getElementById('s85src').value.split('\n').forEach(function (ln) { ln = ln.replace(/;.*/, '').trim(); if (!ln) return; var m = ln.match(/^(\w+):\s*(.*)$/); if (m) { labels[m[1].toUpperCase()] = prog.length; ln = m[2].trim(); if (!ln) return; } var sp = ln.indexOf(' '), op = (sp < 0 ? ln : ln.slice(0, sp)).toUpperCase(), args = sp < 0 ? [] : ln.slice(sp + 1).split(',').map(function (s) { return s.trim().toUpperCase(); }); prog.push({ op: op, a: args, src: ln }); }); }
      function rv(r) { if (r === 'M') return S.mem[(S.H << 8) | S.L] || 0; return S[r]; }
      function wv(r, v) { v &= 255; if (r === 'M') S.mem[(S.H << 8) | S.L] = v; else S[r] = v; }
      function flags(r, cy, ac) { var R = r & 255; S.F.S = R >> 7; S.F.Z = R ? 0 : 1; S.F.P = (bin(R).split('1').length - 1) % 2 ? 0 : 1; if (cy != null) S.F.CY = cy; if (ac != null) S.F.AC = ac; return R; }
      function rp(n) { return n === 'B' ? [S.B, S.C] : n === 'D' ? [S.D, S.E] : n === 'H' ? [S.H, S.L] : null; }
      function grp(n) { if (n === 'SP') return S.SP; var x = rp(n); return (x[0] << 8) | x[1]; }
      function srp(n, v) { v &= 0xFFFF; if (n === 'SP') { S.SP = v; return; } var h = v >> 8, l = v & 255; if (n === 'B') { S.B = h; S.C = l; } else if (n === 'D') { S.D = h; S.E = l; } else { S.H = h; S.L = l; } }
      function add(v, c) { var a = S.A, r = a + v + c; S.A = flags(r, r > 255 ? 1 : 0, ((a & 15) + (v & 15) + c) > 15 ? 1 : 0); }
      function sub(v, c, keep) { var a = S.A, r = a - v - c; var R = flags(r, r < 0 ? 1 : 0, ((a & 15) - (v & 15) - c) < 0 ? 1 : 0); if (!keep) S.A = R; }
      function cond(o) { var F = S.F; return { JC: F.CY, JNC: !F.CY, JZ: F.Z, JNZ: !F.Z, JP: !F.S, JM: F.S, JPE: F.P, JPO: !F.P }[o]; }
      function push(v) { S.SP = (S.SP - 2) & 0xFFFF; S.mem[S.SP + 1] = v >> 8; S.mem[S.SP] = v & 255; }
      function pop() { var v = ((S.mem[S.SP + 1] || 0) << 8) | (S.mem[S.SP] || 0); S.SP = (S.SP + 2) & 0xFFFF; return v; }
      function step() {
        if (S.halt || err) return; if (S.pc >= prog.length) { S.halt = true; return; }
        var I = prog[S.pc], o = I.op, a = I.a, nx = S.pc + 1;
        try {
          switch (o) {
            case 'MOV': wv(a[0], rv(a[1])); break; case 'MVI': wv(a[0], num(a[1])); break; case 'LXI': srp(a[0], num(a[1])); break;
            case 'LDA': S.A = S.mem[num(a[0])] || 0; break; case 'STA': S.mem[num(a[0])] = S.A; break;
            case 'LHLD': var ad = num(a[0]); S.L = S.mem[ad] || 0; S.H = S.mem[ad + 1] || 0; break; case 'SHLD': ad = num(a[0]); S.mem[ad] = S.L; S.mem[ad + 1] = S.H; break;
            case 'LDAX': S.A = S.mem[grp(a[0])] || 0; break; case 'STAX': S.mem[grp(a[0])] = S.A; break;
            case 'XCHG': var t1 = S.D, t2 = S.E; S.D = S.H; S.E = S.L; S.H = t1; S.L = t2; break;
            case 'ADD': add(rv(a[0]), 0); break; case 'ADI': add(num(a[0]), 0); break; case 'ADC': add(rv(a[0]), S.F.CY); break; case 'ACI': add(num(a[0]), S.F.CY); break;
            case 'SUB': sub(rv(a[0]), 0); break; case 'SUI': sub(num(a[0]), 0); break; case 'SBB': sub(rv(a[0]), S.F.CY); break; case 'SBI': sub(num(a[0]), S.F.CY); break;
            case 'CMP': sub(rv(a[0]), 0, true); break; case 'CPI': sub(num(a[0]), 0, true); break;
            case 'INR': var v0 = rv(a[0]); wv(a[0], flags(v0 + 1, null, (v0 & 15) === 15 ? 1 : 0)); break;
            case 'DCR': v0 = rv(a[0]); wv(a[0], flags(v0 - 1, null, (v0 & 15) === 0 ? 1 : 0)); break;
            case 'INX': srp(a[0], grp(a[0]) + 1); break; case 'DCX': srp(a[0], grp(a[0]) - 1); break;
            case 'DAD': var s2 = grp('H') + grp(a[0]); S.F.CY = s2 > 0xFFFF ? 1 : 0; srp('H', s2); break;
            case 'ANA': S.A = flags(S.A & rv(a[0]), 0, 1); break; case 'ANI': S.A = flags(S.A & num(a[0]), 0, 1); break;
            case 'ORA': S.A = flags(S.A | rv(a[0]), 0, 0); break; case 'ORI': S.A = flags(S.A | num(a[0]), 0, 0); break;
            case 'XRA': S.A = flags(S.A ^ rv(a[0]), 0, 0); break; case 'XRI': S.A = flags(S.A ^ num(a[0]), 0, 0); break;
            case 'CMA': S.A = (~S.A) & 255; break; case 'CMC': S.F.CY ^= 1; break; case 'STC': S.F.CY = 1; break;
            case 'RLC': S.F.CY = S.A >> 7; S.A = ((S.A << 1) | S.F.CY) & 255; break; case 'RRC': S.F.CY = S.A & 1; S.A = (S.A >> 1) | (S.F.CY << 7); break;
            case 'RAL': var c0 = S.F.CY; S.F.CY = S.A >> 7; S.A = ((S.A << 1) | c0) & 255; break; case 'RAR': c0 = S.F.CY; S.F.CY = S.A & 1; S.A = (S.A >> 1) | (c0 << 7); break;
            case 'JMP': nx = num(a[0]); break; case 'JC': case 'JNC': case 'JZ': case 'JNZ': case 'JP': case 'JM': case 'JPE': case 'JPO': if (cond(o)) nx = num(a[0]); break;
            case 'PUSH': if (a[0] === 'PSW') { var F = S.F; push((S.A << 8) | (F.S << 7 | F.Z << 6 | F.AC << 4 | F.P << 2 | 2 | F.CY)); } else push(grp(a[0])); break;
            case 'POP': var w = pop(); if (a[0] === 'PSW') { S.A = w >> 8; var fl = w & 255; S.F = { S: fl >> 7 & 1, Z: fl >> 6 & 1, AC: fl >> 4 & 1, P: fl >> 2 & 1, CY: fl & 1 }; } else srp(a[0], w); break;
            case 'CALL': push(nx); nx = num(a[0]); break; case 'RET': nx = pop(); break;
            case 'NOP': break; case 'HLT': S.halt = true; break;
            default: throw new Error('unsupported instruction ' + o);
          }
        } catch (e) { err = 'Line "' + I.src + '": ' + e.message; }
        S.pc = nx; S.n++; if (S.n > 5000) { err = 'Stopped after 5000 steps (infinite loop?)'; }
      }
      function show() {
        var cur = prog[S.pc], mem = Object.keys(S.mem).filter(function (k) { return +k < 0xFF00; }).sort(function (x, y) { return x - y; }).slice(0, 12);
        document.getElementById('s85out').innerHTML = (err ? '<p class="bad">' + err + '</p>' : '') + '<table class="vz-tab"><tr><th>A</th><th>B</th><th>C</th><th>D</th><th>E</th><th>H</th><th>L</th><th>SP</th><th>S Z AC P CY</th></tr><tr><td>' + ['A', 'B', 'C', 'D', 'E', 'H', 'L'].map(function (r) { return hx(S[r]); }).join('</td><td>') + '</td><td>' + hx(S.SP, 4) + '</td><td>' + [S.F.S, S.F.Z, S.F.AC, S.F.P, S.F.CY].join(' ') + '</td></tr></table><p>' + (S.halt ? '<b>Halted</b> after ' + S.n + ' instructions.' : 'Next: <code>' + (cur ? cur.src : 'end') + '</code> · executed ' + S.n) + '</p>' + (mem.length ? '<p>Memory: ' + mem.map(function (k) { return hx(+k, 4) + 'H = ' + hx(S.mem[k]) + 'H'; }).join(' · ') + '</p>' : '');
        if (window.VZ.onUse) window.VZ.onUse('sim85');
      }
      document.getElementById('s85step').onclick = function () { if (S.n === 0 && S.pc === 0) parse(); step(); show(); };
      document.getElementById('s85run').onclick = function () { parse(); var k = 0; while (!S.halt && !err && k++ < 6000) step(); show(); };
      document.getElementById('s85rst').onclick = reset;
      reset();
    },
    tasks: ['Run the sample: it multiplies by repeated addition until A ≥ 14H. Predict A and C before running.', 'Write a program that finds the larger of 37H and 52H using CMP and JC.', 'PUSH B then POP D and check that DE now equals BC.']
  });

  VZ.add('seg86', {
    type: 'form', title: '8086 segmentation: logical address to 20-bit physical address',
    inputs: [{ k: 'seg', l: 'segment register (hex digits, e.g. 2000)', v: 2000 }, { k: 'off', l: 'offset (hex digits, e.g. 0540)', v: 540 }],
    out: function (p) {
      var s = parseInt(String(Math.round(p.seg)), 16) & 0xFFFF, o = parseInt(String(Math.round(p.off)), 16) & 0xFFFF, pa = (s * 16 + o) & 0xFFFFF;
      return '<table class="vz-tab"><tr><td>Segment × 10H</td><td>' + hx(s, 4) + 'H → ' + hx(s * 16, 5) + 'H</td></tr><tr><td>+ Offset</td><td>' + hx(o, 4) + 'H</td></tr><tr><td><b>Physical address</b></td><td><b>' + hx(pa, 5) + 'H</b></td></tr><tr><td>Segment spans</td><td>' + hx(s * 16, 5) + 'H to ' + hx((s * 16 + 0xFFFF) & 0xFFFFF, 5) + 'H (64 KB)</td></tr><tr><td>Same location as</td><td>' + hx((s + 1) & 0xFFFF, 4) + ':' + hx((o - 16) & 0xFFFF, 4) + ' and ' + hx((s - 1) & 0xFFFF, 4) + ':' + hx((o + 16) & 0xFFFF, 4) + ' (segments overlap every 16 bytes)</td></tr></table><p>Type the hex digits without the H (the box treats them as hex). Default pairs: CS:IP, DS:BX/SI/DI, SS:SP/BP, ES:DI.</p>';
    },
    tasks: ['CS = 3000, IP = 1234 → 31234H.', 'Find two different segment:offset pairs that give the same physical address.']
  });

  VZ.add('ppi8255', {
    type: 'html', title: '8255 control word builder (I/O mode and BSR mode)',
    render: function (c) {
      c.innerHTML = '<div class="vz-ctl"><label class="vz-p"><span class="vz-pl">mode set</span><select id="pmode"><option value="1">I/O mode (D7 = 1)</option><option value="0">BSR mode (D7 = 0)</option></select></label><span id="pio"><label class="vz-p"><span class="vz-pl">Group A mode</span><select id="pga"><option>0</option><option>1</option><option>2</option></select></label><label class="vz-p"><span class="vz-pl">Port A</span><select id="ppa"><option value="0">output</option><option value="1">input</option></select></label><label class="vz-p"><span class="vz-pl">Port C upper</span><select id="pcu"><option value="0">output</option><option value="1">input</option></select></label><label class="vz-p"><span class="vz-pl">Group B mode</span><select id="pgb"><option>0</option><option>1</option></select></label><label class="vz-p"><span class="vz-pl">Port B</span><select id="ppb"><option value="0">output</option><option value="1">input</option></select></label><label class="vz-p"><span class="vz-pl">Port C lower</span><select id="pcl"><option value="0">output</option><option value="1">input</option></select></label></span><span id="pbsr" style="display:none"><label class="vz-p"><span class="vz-pl">bit of port C</span><select id="pbit"><option>0</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option><option>6</option><option>7</option></select></label><label class="vz-p"><span class="vz-pl">action</span><select id="pset"><option value="1">set</option><option value="0">reset</option></select></label></span></div><div class="vz-info" id="pout"></div>';
      function g(id) { return +document.getElementById(id).value; }
      function draw() {
        var io = g('pmode'), w; document.getElementById('pio').style.display = io ? '' : 'none'; document.getElementById('pbsr').style.display = io ? 'none' : '';
        if (io) { var ga = g('pga'); w = 0x80 | ((ga === 2 ? 2 : ga) << 5) | (g('ppa') << 4) | (g('pcu') << 3) | (g('pgb') << 2) | (g('ppb') << 1) | g('pcl'); }
        else w = (g('pbit') << 1) | g('pset');
        document.getElementById('pout').innerHTML = '<b>Control word = ' + hx(w) + 'H</b> = ' + bin(w).split('').join(' ') + ' (D7 … D0). ' + (io ? 'D7 = 1 I/O mode · D6 D5 group A mode · D4 port A · D3 port C upper · D2 group B mode · D1 port B · D0 port C lower (1 = input). Write it to the control register (A1 A0 = 11).' + (g('pga') === 2 ? ' Mode 2 makes port A bidirectional and uses PC3–PC7 for handshaking.' : '') : 'BSR: D3 D2 D1 select PC' + g('pbit') + ', D0 = ' + g('pset') + ' to ' + (g('pset') ? 'set' : 'reset') + ' it. BSR words never change the port modes.');
        if (window.VZ.onUse) window.VZ.onUse('ppi8255');
      }
      Array.prototype.forEach.call(c.querySelectorAll('select'), function (s) { s.onchange = draw; }); draw();
    },
    tasks: ['Build 80H (all ports output, mode 0) and 9BH (all inputs).', 'Find the BSR word that sets PC7 (0FH).']
  });

  VZ.add('timer51', {
    type: 'form', title: '8051 timer reload and baud-rate calculator',
    inputs: [{ k: 'fo', l: 'crystal (MHz)', v: 11.0592 }, { k: 'ms', l: 'desired delay (ms) for mode 1', v: 10 }, { k: 'baud', l: 'desired baud rate (timer 1, mode 2)', v: 9600 }, { k: 'smod', l: 'SMOD (0 or 1)', v: 0 }],
    out: function (p) {
      var Tm = 12 / p.fo, cnt = Math.round(p.ms * 1000 / Tm), ok = cnt <= 65536 && cnt > 0, N = 65536 - cnt;
      var div = Math.pow(2, p.smod ? 1 : 0) * p.fo * 1e6 / (384 * p.baud), th = Math.round(div), act = Math.pow(2, p.smod ? 1 : 0) * p.fo * 1e6 / (384 * th), errp = (act - p.baud) / p.baud * 100;
      return '<table class="vz-tab"><tr><td>Machine cycle</td><td>12 / ' + f(p.fo) + ' MHz = ' + f(Tm) + ' µs</td></tr><tr><td>Counts for ' + f(p.ms) + ' ms</td><td>' + cnt + (ok ? '' : ' <b class="bad">&gt; 65536: use a loop of shorter delays</b>') + '</td></tr><tr><td>TH0:TL0 (mode 1)</td><td>' + (ok ? hx(N, 4) + 'H → TH0 = ' + hx(N >> 8) + 'H, TL0 = ' + hx(N & 255) + 'H' : '—') + '</td></tr><tr><td>TH1 for ' + p.baud + ' baud</td><td>256 − ' + th + ' = ' + hx((256 - th) & 255) + 'H (actual ' + f(act, 4) + ' baud, error ' + f(errp) + '%)</td></tr></table><p>Baud = 2^SMOD/32 × f_osc/(12(256 − TH1)). With 11.0592 MHz every standard rate divides exactly, which is why that odd-looking crystal is used.</p>';
    },
    tasks: ['With 11.0592 MHz, 9600 baud needs TH1 = FDH with 0% error. Try 12 MHz and see the error.', 'Find TH0:TL0 for a 50 ms delay at 12 MHz (3CB0H).']
  });

  VZ.add('cexpr', {
    type: 'form', title: 'C operators lab: integer division, modulo, shifts, bitwise and increments',
    inputs: [{ k: 'a', l: 'int a', v: 13 }, { k: 'b', l: 'int b', v: 5 }],
    out: function (p) {
      var a = Math.trunc(p.a) | 0, b = Math.trunc(p.b) | 0, tr = function (x, y) { return y === 0 ? 'undefined (÷0)' : String(Math.trunc(x / y)); }, md = function (x, y) { return y === 0 ? 'undefined' : String(x % y); };
      var rows = [['a / b', tr(a, b), 'integer division truncates toward zero'], ['a % b', md(a, b), 'sign follows a'], ['(float)a / b', b ? (a / b).toFixed(4) : 'inf', 'promotion to float'], ['a &amp; b', a & b, bin(a & 255) + ' AND ' + bin(b & 255)], ['a | b', a | b, 'OR'], ['a ^ b', a ^ b, 'XOR'], ['~a', ~a, '−a − 1'], ['a &lt;&lt; 2', a << 2, 'a × 4'], ['a &gt;&gt; 1', a >> 1, 'arithmetic shift for int'], ['a &gt; b &amp;&amp; b', (a > b && b) ? 1 : 0, 'logical result is 0 or 1'], ['a++ + 1 (then a)', (a + 1) + ' (a becomes ' + (a + 1) + ')', 'post-increment uses old value'], ['++a + 1 (then a)', (a + 2) + ' (a becomes ' + (a + 1) + ')', 'pre-increment uses new value'], ['a == b ? a : b', a === b ? a : b, 'conditional operator']];
      return '<table class="vz-tab"><tr><th>expression</th><th>value</th><th>why</th></tr>' + rows.map(function (r) { return '<tr><td><code>' + r[0] + '</code></td><td><b>' + r[1] + '</b></td><td>' + r[2] + '</td></tr>'; }).join('') + '</table>';
    },
    tasks: ['Try a = −7, b = 2: C gives −3 and −1 (not −4 and 1).', 'Check that ~a always equals −a − 1.']
  });

  VZ.add('cmem', {
    type: 'html', title: 'Arrays and pointers in memory: a[i] ≡ *(a + i) and row-major layout',
    render: function (c) {
      c.innerHTML = '<div class="vz-ctl"><label class="vz-p"><span class="vz-pl">element type</span><select id="cty"><option value="1">char (1 byte)</option><option value="2">short (2)</option><option value="4" selected>int (4)</option><option value="8">double (8)</option></select></label><label class="vz-p"><span class="vz-pl">rows</span><input id="crw" type="number" value="3" min="1" max="6"></label><label class="vz-p"><span class="vz-pl">columns</span><input id="ccl" type="number" value="4" min="1" max="8"></label><label class="vz-p"><span class="vz-pl">base address</span><input id="cba" type="number" value="1000"></label><label class="vz-p"><span class="vz-pl">i</span><input id="ci" type="number" value="2" min="0"></label><label class="vz-p"><span class="vz-pl">j</span><input id="cj" type="number" value="1" min="0"></label></div><div id="cgrid"></div><div class="vz-info" id="cout"></div>';
      function v(id) { return Math.max(0, Math.round(+document.getElementById(id).value || 0)); }
      function draw() {
        var s = v('cty') || 4, R = Math.max(1, Math.min(6, v('crw'))), Cc = Math.max(1, Math.min(8, v('ccl'))), B = v('cba'), i = Math.min(v('ci'), R - 1), j = Math.min(v('cj'), Cc - 1), h = '<div style="display:grid;grid-template-columns:repeat(' + Cc + ',minmax(52px,1fr));gap:4px;margin:8px 0">';
        for (var r = 0; r < R; r++) for (var q = 0; q < Cc; q++) { var on = r === i && q === j; h += '<div style="border:1px solid var(--line,#ddd);border-radius:6px;padding:4px;text-align:center;font-size:12px;' + (on ? 'background:#0369a1;color:#fff' : '') + '">a[' + r + '][' + q + ']<br><b>' + (B + (r * Cc + q) * s) + '</b></div>'; }
        document.getElementById('cgrid').innerHTML = h + '</div>';
        document.getElementById('cout').innerHTML = '&amp;a[' + i + '][' + j + '] = base + (i × cols + j) × size = ' + B + ' + (' + i + '×' + Cc + ' + ' + j + ')×' + s + ' = <b>' + (B + (i * Cc + j) * s) + '</b> · sizeof(a) = ' + R * Cc * s + ' bytes · a + 1 (pointer to row) = ' + (B + Cc * s) + ' · &amp;a[0][0] + 1 = ' + (B + s) + '. For a 1-D view, *(p + k) reads address base + k × size.';
        if (window.VZ.onUse) window.VZ.onUse('cmem');
      }
      Array.prototype.forEach.call(c.querySelectorAll('input,select'), function (e) { e.oninput = draw; e.onchange = draw; }); draw();
    },
    tasks: ['int a[3][4] at 1000: a[2][1] is at 1036.', 'Change the type to double and see every address step by 8.']
  });

  /* ---------------- Unit 6 ---------------- */
  VZ.add('gunn', {
    type: 'plot', title: 'Gunn effect: velocity–field curve, negative differential mobility and transit frequency',
    params: [{ k: 'E', l: 'applied field (kV/cm)', min: 0, max: 15, st: 0.1, v: 5 }, { k: 'L', l: 'active length (µm)', min: 2, max: 50, st: 1, v: 10 }],
    panels: [{ xr: [0, 15], yr: [0, 2.4], xl: 'E (kV/cm)', yl: 'drift velocity (10⁷ cm/s)', h: 250, draw: function (P, p) {
      var v = function (E) { var mu = 0.8, Et = 3.2, vs = 0.85; return (mu * E + vs * Math.pow(E / 4, 4)) / (1 + Math.pow(E / 4, 4)); };
      P.fn(v, C[0], { w: 2.4 }); P.vline(3.2, C[1], 'threshold'); P.pts([[p.E, v(p.E)]], C[1], 6);
      P.area([[3.2, 0], [3.2, 2.4], [8, 2.4], [8, 0]], C[1], 0.07);
    } }],
    info: function (p) {
      var ndr = p.E > 3.2 && p.E < 8;
      return 'Field ' + f(p.E) + ' kV/cm: ' + (ndr ? '<b>negative differential mobility</b>: electrons transfer to the heavy upper valley, so velocity falls as field rises. Domains form and drift, giving current pulses.' : p.E <= 3.2 ? 'ohmic region (lower valley, high mobility).' : 'saturated region.') + ' Transit-time frequency f = v_d/L ≈ 10⁷ cm/s ÷ ' + p.L + ' µm = <b>' + f(1e5 / (p.L * 1e-6) / 1e9) + ' GHz</b>. Threshold voltage across the device ≈ 3.2 kV/cm × L = ' + f(3.2e5 * p.L * 1e-6) + ' V.';
    },
    tasks: ['Move the field past 3.2 kV/cm and watch the slope turn negative.', 'Find the length that gives a 10 GHz oscillator.']
  });

  VZ.add('radar', {
    type: 'plot', title: 'Pulse radar: echo timing, unambiguous range, resolution and the fourth-root law',
    params: [{ k: 'R', l: 'target range (km)', min: 1, max: 300, st: 1, v: 60 }, { k: 'prf', l: 'PRF (Hz)', min: 200, max: 5000, st: 50, v: 1000 }, { k: 'tau', l: 'pulse width (µs)', min: 0.1, max: 10, st: 0.1, v: 1 }, { k: 'Pt', l: 'peak power (kW)', min: 1, max: 1000, st: 1, v: 100 }],
    panels: [{ xr: function (p) { return [0, 2.2e3 / p.prf]; }, yr: [-0.1, 1.2], xl: 't (ms)', h: 200, draw: function (P, p) {
      var T = 1000 / p.prf, td = 2 * p.R * 1e3 / 3e8 * 1000, w = p.tau / 1000, a = Math.min(1, 40 / p.R), pts = [];
      for (var t = 0; t <= P.xr[1]; t += P.xr[1] / 4000) { var y = 0, tm = t % T; if (tm < w * 3 + 0.002) y = 1; var te = (t - td); if (te >= 0) { var tt = te % T; if (tt < w * 3 + 0.002) y = Math.max(y, a * 0.8); } pts.push([t, y]); }
      P.line(pts, C[0], { w: 1.8 }); P.vline(T, P.mute, 'next pulse'); P.vline(td % T, C[1], td > T ? 'echo (ambiguous!)' : 'echo');
    } }],
    info: function (p) {
      var Run = 3e8 / (2 * p.prf) / 1000, td = 2 * p.R * 1e3 / 3e8 * 1e6;
      return 'Echo delay t = 2R/c = ' + f(td) + ' µs · <b>R_unamb</b> = c/2PRF = ' + f(Run) + ' km ' + (p.R > Run ? '<b class="bad">target beyond R_unamb: it appears at ' + f(p.R % Run) + ' km</b>' : '') + ' · <b>range resolution</b> cτ/2 = ' + f(150 * p.tau) + ' m · duty cycle τ·PRF = ' + f(p.tau * 1e-6 * p.prf) + ' · average power = ' + f(p.Pt * p.tau * 1e-6 * p.prf * 1000) + ' W · R_max ∝ P_t^¼: ×16 power doubles the range (relative range now ' + f(Math.pow(p.Pt / 100, 0.25)) + '× the 100 kW value).';
    },
    tasks: ['Raise the PRF until the target falls outside the unambiguous range.', 'Halve the pulse width: resolution improves but average power falls.']
  });

  /* ---------------- Unit 7 ---------------- */
  VZ.add('orbit', {
    type: 'plot', title: 'Satellite orbits: altitude, period, velocity and delay (Kepler’s third law)',
    params: [{ k: 'h', l: 'altitude (km)', min: 200, max: 40000, st: 50, v: 35786, log: true }],
    panels: [{ xr: [-50000, 50000], yr: [-50000, 50000], eq: true, h: 300, noaxes: true, draw: function (P, p) {
      P.circle(0, 0, 6378, '#15803d', { fill: '#15803d', fa: 0.25, w: 2 }); P.circle(0, 0, 42164, P.mute, { w: 1, dash: true }); var r = 6378 + p.h; P.circle(0, 0, r, C[0], { w: 2.2 });
      var T = 2 * PI * Math.sqrt(Math.pow(r * 1e3, 3) / 3.986e14), ang = (p.t || 0) * 2 * PI / Math.max(4, T / 3600 * 2); P.pts([[r * Math.cos(ang), r * Math.sin(ang)]], C[1], 6); P.text(0, -45000, 'dashed: GEO (42 164 km radius)', P.mute, 'center');
    } }],
    anim: true,
    info: function (p) {
      var r = (6378 + p.h) * 1e3, T = 2 * PI * Math.sqrt(r * r * r / 3.986e14), v = Math.sqrt(3.986e14 / r);
      return '<b>Period</b> T = 2π√(a³/µ) = ' + (T < 7200 ? f(T / 60) + ' min' : f(T / 3600) + ' h') + ' · <b>velocity</b> = ' + f(v / 1000) + ' km/s · one-way delay straight down ≈ ' + f(p.h / 3e5 * 1000) + ' ms · ' + (Math.abs(p.h - 35786) < 300 ? '<b>geostationary</b>: period one sidereal day, satellite appears fixed.' : p.h < 2000 ? 'LEO: short delay, needs a constellation and tracking.' : p.h < 30000 ? 'MEO: navigation satellites (GPS ≈ 20 200 km, 12 h).' : 'near-GEO.');
    },
    tasks: ['Set 35 786 km and confirm a 23.93 h period.', 'Set 20 200 km: the period is about 12 h (GPS).']
  });

  VZ.add('cellreuse', {
    type: 'plot', title: 'Hexagonal frequency reuse: cluster size, D/R and co-channel interference',
    params: [{ k: 'i', l: 'shift i', min: 1, max: 4, st: 1, v: 2 }, { k: 'j', l: 'shift j', min: 0, max: 3, st: 1, v: 1 }, { k: 'n', l: 'path-loss exponent n', min: 2, max: 5, st: 0.1, v: 4 }],
    panels: [{ xr: [-9, 9], yr: [-8, 8], eq: true, h: 320, noaxes: true, draw: function (P, p) {
      var N = p.i * p.i + p.i * p.j + p.j * p.j, cols = ['#0369a1', '#b91c1c', '#15803d', '#a16207', '#6d28d9', '#0e7490', '#be185d', '#4b5563', '#9333ea', '#ea580c', '#0891b2', '#65a30d', '#db2777', '#57534e', '#2563eb', '#dc2626', '#16a34a', '#ca8a04', '#7c3aed'];
      function center(q, r) { return [1.5 * q, Math.sqrt(3) * (r + q / 2)]; }
      // co-channel offset vector in axial coords: (i, j) moves
      var co = {}; function key(q, r) { return q + ',' + r; }
      var A = [p.i, p.j], Bv = [-p.j, p.i + p.j];
      for (var a = -6; a <= 6; a++) for (var b = -6; b <= 6; b++) co[key(a * A[0] + b * Bv[0], a * A[1] + b * Bv[1])] = 1;
      for (var q = -7; q <= 7; q++) for (var r = -8; r <= 8; r++) { var c = center(q, r); if (Math.abs(c[0]) > 9.5 || Math.abs(c[1]) > 8.5) continue; var pts = []; for (var k = 0; k <= 6; k++) { var an = PI / 3 * k; pts.push([c[0] + Math.cos(an), c[1] + Math.sin(an)]); } var isCo = co[key(q, r)]; P.line(pts, '#9aa4b2', { w: 1, fill: isCo ? (q === 0 && r === 0 ? '#b91c1c' : '#0369a1') : null, fa: isCo ? 0.45 : 0 }); }
      var d = center(p.i, p.j); P.arrow(0, 0, d[0], d[1], '#111', { w: 1.6, label: 'D' });
    } }],
    info: function (p) { var N = p.i * p.i + p.i * p.j + p.j * p.j, Q = Math.sqrt(3 * N), si = Math.pow(Q, p.n) / 6; return '<b>Cluster size</b> N = i² + ij + j² = ' + N + ' · <b>D/R</b> = √(3N) = ' + f(Q) + ' · <b>S/I</b> = (D/R)ⁿ/6 = ' + f(si) + ' = ' + f(10 * Math.log10(si)) + ' dB ' + (10 * Math.log10(si) >= 18 ? '(meets the 18 dB AMPS target)' : '(below 18 dB)') + ' · channels per cell = total/N. Shaded cells reuse the red cell’s channels.'; },
    tasks: ['Find the smallest N that gives S/I ≥ 18 dB with n = 4 (N = 7).', 'With n = 3 how large must N be?']
  });

  VZ.add('fibre', {
    type: 'plot', title: 'Optical fibre: acceptance cone, NA, V-number and number of modes',
    params: [{ k: 'n1', l: 'core index n₁', min: 1.44, max: 1.6, st: 0.001, v: 1.48 }, { k: 'd', l: 'n₁ − n₂', min: 0.001, max: 0.05, st: 0.001, v: 0.01 }, { k: 'a', l: 'core radius a (µm)', min: 1, max: 50, st: 0.5, v: 4.5 }, { k: 'lam', l: 'wavelength (µm)', min: 0.8, max: 1.7, st: 0.01, v: 1.31 }, { k: 'gi', l: 'graded index', chk: true, v: 0 }],
    panels: [{ xr: [-2, 12], yr: [-3, 3], h: 220, noaxes: true, draw: function (P, p) {
      var NA = Math.sqrt(p.n1 * p.n1 - Math.pow(p.n1 - p.d, 2)), th = Math.asin(Math.min(1, NA));
      P.area([[0, -1], [12, -1], [12, 1], [0, 1]], C[0], 0.12); P.area([[0, 1], [12, 1], [12, 2], [0, 2]], C[5], 0.08); P.area([[0, -2], [12, -2], [12, -1], [0, -1]], C[5], 0.08);
      P.line([[-2, -2 * Math.tan(th)], [0, 0], [-2, 2 * Math.tan(th)]], C[1], { w: 1.4, dash: true });
      var ang = Math.asin(Math.sin(th) / p.n1), x = 0, y = 0, dir = 1, pts = [[-2, -2 * Math.tan(th)], [0, 0]];
      if (p.gi) { for (var xx = 0; xx <= 12; xx += 0.05) pts.push([xx, 0.9 * Math.sin(xx * 1.3)]); }
      else { while (x < 12) { var dx = (1 - dir * y) / Math.tan(ang); if (!isFinite(dx) || dx <= 0) break; x += dx; y = dir; pts.push([Math.min(x, 12), y]); dir = -dir; if (pts.length > 60) break; } }
      P.line(pts, C[1], { w: 2 }); P.text(6, 2.5, 'cladding n₂ = ' + (p.n1 - p.d).toFixed(3), P.mute, 'center'); P.text(6, 0.0, 'core n₁', P.mute, 'center', -18);
    } }],
    info: function (p) { var n2 = p.n1 - p.d, NA = Math.sqrt(p.n1 * p.n1 - n2 * n2), V = 2 * PI * p.a * NA / p.lam, D = p.d / p.n1, M_ = p.gi ? V * V / 4 : V * V / 2; return '<b>NA</b> = √(n₁² − n₂²) = ' + f(NA) + ' · acceptance half-angle = ' + f(Math.asin(Math.min(NA, 1)) * 180 / PI) + '° · Δ = ' + f(D * 100) + '% · <b>V</b> = 2πa·NA/λ = ' + f(V) + ' → ' + (V < 2.405 ? '<b>single-mode</b>' : 'multimode, about <b>' + Math.round(M_) + '</b> modes') + ' · single-mode cut-off λ_c = ' + f(2 * PI * p.a * NA / 2.405) + ' µm · modal spread per km ' + (V < 2.405 ? '≈ 0' : f((p.gi ? p.n1 * D * D / 8 : p.n1 * D) / 3e8 * 1e3 * 1e9) + ' ns') + '.'; },
    tasks: ['Reduce the core radius until V drops below 2.405 (single-mode).', 'Tick graded index and see the modal spread fall by a factor of about 8/Δ.']
  });

  /* ---------------- Unit 8 ---------------- */
  VZ.add('scr', {
    type: 'plot', title: 'SCR forward characteristic: gate current, breakover, latching and holding',
    params: [{ k: 'Ig', l: 'gate current I_G (mA)', min: 0, max: 30, st: 0.5, v: 0 }, { k: 'Vbo', l: 'V_BO at I_G = 0 (V)', min: 100, max: 800, st: 10, v: 400 }],
    panels: [{ xr: [-100, 900], yr: [-2, 30], xl: 'V_AK (V)', yl: 'I_A (mA, schematic)', h: 260, draw: function (P, p) {
      var Vb = p.Vbo * Math.max(0.02, 1 - Math.pow(p.Ig / 30, 0.7)); P.line([[-100, -0.5], [0, 0], [Vb, 1.2]], C[0], { w: 2.2 }); P.line([[Vb, 1.2], [5, 4]], C[0], { w: 1.2, dash: true }); P.line([[3, 3], [6, 30]], C[0], { w: 2.4 });
      P.hline(3, C[2], 'holding I_H'); P.hline(6, C[1], 'latching I_L'); P.vline(Vb, C[1], 'V_BO');
    } }],
    info: function (p) { var Vb = p.Vbo * Math.max(0.02, 1 - Math.pow(p.Ig / 30, 0.7)); return 'With I_G = ' + p.Ig + ' mA the forward breakover voltage drops to about <b>' + f(Vb) + ' V</b>. Once the anode current exceeds the <b>latching current</b> the gate can be removed; the SCR stays ON (≈ 1–2 V drop) until the current falls below the <b>holding current</b>. Two-transistor model: I_A = (α₂I_G + I_CBO1 + I_CBO2)/(1 − (α₁ + α₂)); latching when α₁ + α₂ → 1.'; },
    tasks: ['Increase I_G until the SCR behaves like a diode (very low breakover).', 'Explain why I_L must be larger than I_H.']
  });

  VZ.add('phasectrl', {
    type: 'plot', title: 'Phase-controlled rectifier: firing angle, output waveform and average voltage',
    params: [{ k: 'ty', l: 'converter', opts: ['1φ half-wave, R load', '1φ full converter, R load', '1φ full converter, highly inductive load', '1φ semi-converter (any load)'], v: 2 }, { k: 'al', l: 'firing angle α (°)', min: 0, max: 180, st: 1, v: 60 }, { k: 'V', l: 'supply rms (V)', min: 100, max: 440, st: 10, v: 230 }],
    panels: [{ xr: [0, 720], yr: function (p) { var m = p.V * Math.SQRT2 * 1.15; return [-m, m]; }, xl: 'ωt (degrees)', yl: 'v_o (V)', h: 260, draw: function (P, p) {
      var Vm = p.V * Math.SQRT2, a = p.al, ty = p.ty, vs = function (d) { return Vm * Math.sin(d * PI / 180); };
      P.fn(vs, '#9aa4b2', { w: 1, dash: true, n: 720 });
      var vo = function (d) { var x = d % 360, v = vs(d); if (ty === 0) return (x >= a && x < 180) ? v : 0; if (ty === 1 || ty === 3) { var y = d % 180; return y >= a ? Math.abs(v) : 0; } var k = Math.floor((d - a) / 180); return k % 2 === 0 ? vs(d) : -vs(d); };
      var pts = []; for (var d = 0; d <= 720; d += 0.5) pts.push([d, vo(d)]); P.line(pts, C[0], { w: 2.2, fill: C[0], fa: 0.12 });
      var avg = 0, n = 0; for (d = 360; d < 720; d += 0.5) { avg += vo(d); n++; } P.hline(avg / n, C[1], 'V_dc');
    } }],
    info: function (p) { var Vm = p.V * Math.SQRT2, c = Math.cos(p.al * PI / 180), v = [Vm / (2 * PI) * (1 + c), Vm / PI * (1 + c), 2 * Vm / PI * c, Vm / PI * (1 + c)][p.ty], fm = ['V_m(1 + cos α)/2π', 'V_m(1 + cos α)/π', '2V_m cos α/π', 'V_m(1 + cos α)/π'][p.ty]; return '<b>V_dc</b> = ' + fm + ' = ' + f(v) + ' V · V_m = ' + f(Vm) + ' V · ' + (p.ty === 2 ? (p.al > 90 ? '<b>inversion</b>: average output negative, power flows from the DC side back to the AC mains (needs a DC source such as a regenerating motor).' : 'rectification. Displacement factor cos α = ' + f(c) + ', input PF ≈ 0.9 cos α = ' + f(0.9 * c) + '.') : 'output never goes negative.'); },
    tasks: ['In the full converter with inductive load, push α past 90° and watch V_dc go negative.', 'Compare the semi-converter at α = 120°: it cannot invert.']
  });

  VZ.add('spwm', {
    type: 'plot', title: 'Sinusoidal PWM: reference vs carrier, switched output and its fundamental',
    params: [{ k: 'ma', l: 'modulation index m_a', min: 0.1, max: 1.3, st: 0.01, v: 0.8 }, { k: 'mf', l: 'frequency ratio m_f = f_c/f_r', min: 3, max: 31, st: 2, v: 15 }],
    panels: [{ xr: [0, 1], yr: [-1.4, 1.4], xl: 'time (one period)', h: 200, draw: function (P, p) { var tri = function (t) { var x = (t * p.mf) % 1; return x < 0.5 ? 4 * x - 1 : 3 - 4 * x; }; P.fn(tri, '#9aa4b2', { w: 1, n: 3000 }); P.fn(function (t) { return p.ma * Math.sin(2 * PI * t); }, C[1], { w: 2 }); } },
      { xr: [0, 1], yr: [-1.4, 1.4], xl: 'time (one period)', yl: 'v_o / (V_s/2)', h: 200, draw: function (P, p) { var tri = function (t) { var x = (t * p.mf) % 1; return x < 0.5 ? 4 * x - 1 : 3 - 4 * x; }; P.fn(function (t) { return p.ma * Math.sin(2 * PI * t) >= tri(t) ? 1 : -1; }, C[0], { w: 1.4, n: 4000 }); var A1 = p.ma <= 1 ? p.ma : 1 + (4 / PI - 1) * (1 - Math.exp(-(p.ma - 1) * 2)); P.fn(function (t) { return A1 * Math.sin(2 * PI * t); }, C[2], { w: 2.2 }); } }],
    info: function (p) { return 'Half-bridge fundamental peak ≈ m_a·V_s/2 for m_a ≤ 1 (linear region) ' + (p.ma > 1 ? '<b>over-modulation: output grows non-linearly toward the square-wave limit (4/π)(V_s/2) and low-order harmonics appear</b>' : '') + ' · dominant harmonics around m_f = ' + p.mf + ' and 2m_f ± 1, i.e. at ' + p.mf + '×50 = ' + p.mf * 50 + ' Hz for a 50 Hz output; an odd m_f keeps quarter-wave symmetry. Raising m_f pushes harmonics higher so a small filter removes them.'; },
    tasks: ['Vary m_a and watch the green fundamental follow it linearly up to 1.', 'Increase m_f and count the pulses per cycle.']
  });

  VZ.add('solarcell', {
    type: 'plot', title: 'Solar cell: I–V and P–V curves, maximum power point and fill factor',
    params: [{ k: 'G', l: 'irradiance (W/m²)', min: 100, max: 1200, st: 10, v: 1000 }, { k: 'T', l: 'temperature (°C)', min: 0, max: 75, st: 1, v: 25 }, { k: 'A', l: 'area (cm²)', min: 10, max: 250, st: 1, v: 100 }],
    panels: [{ xr: [0, 0.75], yr: function (p) { return [0, p.A * 0.035 * 1.15 * p.G / 1000 + 0.01]; }, xl: 'V (V)', yl: 'I (A) and P (W)', h: 260, draw: function (P, p) {
      var Vt = 0.02585 * (p.T + 273) / 298, Isc = p.A * 0.035 * p.G / 1000 * (1 + 0.0005 * (p.T - 25)), I0 = p.A * 1e-11 * Math.pow((p.T + 273) / 298, 3) * Math.exp(-1.12 / Vt + 1.12 / 0.02585) / 1, I = function (V) { return Math.max(0, Isc - I0 * (Math.exp(V / (1.3 * Vt)) - 1)); };
      P.fn(I, C[0], { w: 2.4, label: 'I' }); P.fn(function (V) { return V * I(V); }, C[1], { w: 2, label: 'P' });
      var best = 0, bv = 0; for (var V = 0; V < 0.8; V += 0.001) { var pw = V * I(V); if (pw > best) { best = pw; bv = V; } } P.pts([[bv, I(bv)], [bv, best]], C[2], 5); P.vline(bv, C[2], 'MPP');
    } }],
    info: function (p) {
      var Vt = 0.02585 * (p.T + 273) / 298, Isc = p.A * 0.035 * p.G / 1000 * (1 + 0.0005 * (p.T - 25)), I0 = p.A * 1e-11 * Math.pow((p.T + 273) / 298, 3) * Math.exp(-1.12 / Vt + 1.12 / 0.02585), I = function (V) { return Math.max(0, Isc - I0 * (Math.exp(V / (1.3 * Vt)) - 1)); };
      var Voc = 1.3 * Vt * Math.log(Isc / I0 + 1), best = 0, bv = 0; for (var V = 0; V < 0.8; V += 0.0005) { var pw = V * I(V); if (pw > best) { best = pw; bv = V; } }
      var FF = best / (Voc * Isc), eta = best / (p.G * p.A * 1e-4) * 100;
      return '<b>I_sc</b> = ' + f(Isc) + ' A · <b>V_oc</b> = ' + f(Voc) + ' V · <b>P_max</b> = ' + f(best) + ' W at ' + f(bv) + ' V · <b>fill factor</b> = ' + f(FF) + ' · <b>efficiency</b> = ' + f(eta) + '%. I_sc is proportional to light; V_oc rises only logarithmically with light and falls about 2 mV/°C with temperature.';
    },
    tasks: ['Halve the irradiance: I_sc halves but V_oc barely moves.', 'Heat the cell to 75 °C and watch V_oc and efficiency fall.']
  });

  /* ---------------- Unit 9 ---------------- */
  VZ.add('meterext', {
    type: 'form', title: 'PMMC meter: shunt, multiplier, sensitivity and loading error',
    inputs: [{ k: 'Im', l: 'full-scale current I_m (mA)', v: 1 }, { k: 'Rm', l: 'meter resistance R_m (Ω)', v: 100 }, { k: 'I', l: 'ammeter range wanted (A)', v: 1 }, { k: 'V', l: 'voltmeter range wanted (V)', v: 10 }, { k: 'Rth', l: 'source (Thevenin) resistance being measured (kΩ)', v: 10 }],
    out: function (p) {
      var Im = p.Im / 1000, m = p.I / Im, Rsh = p.Rm / (m - 1), Rs = p.V / Im - p.Rm, Rv = p.V / Im, S = 1 / Im, Rt = p.Rth * 1000, err = Rt / (Rt + Rv) * 100;
      return '<table class="vz-tab"><tr><td>Ammeter shunt (m = ' + f(m) + ')</td><td>R_sh = R_m/(m − 1) = <b>' + eng(Rsh, 'Ω') + '</b></td></tr><tr><td>Voltmeter multiplier</td><td>R_s = V/I_m − R_m = <b>' + eng(Rs, 'Ω') + '</b></td></tr><tr><td>Sensitivity</td><td>1/I_m = ' + eng(S, 'Ω/V') + ' → input resistance on ' + p.V + ' V range = ' + eng(Rv, 'Ω') + '</td></tr><tr><td>Loading error</td><td>Measuring across ' + eng(Rt, 'Ω') + ': reads ' + f(100 - err) + '% of the true voltage (error ' + f(err) + '%) ' + (err > 5 ? '<b class="bad">use a more sensitive meter or a DMM</b>' : '') + '</td></tr></table>';
    },
    tasks: ['Compare a 1 mA movement with a 50 µA one when measuring across 100 kΩ.', 'Find the shunt to make a 100 µA, 1 kΩ movement read 10 A.']
  });

  VZ.add('lissajous', {
    type: 'plot', title: 'Lissajous figures: frequency ratio and phase on a CRO in X–Y mode',
    params: [{ k: 'fy', l: 'f_y (vertical)', min: 1, max: 5, st: 1, v: 2 }, { k: 'fx', l: 'f_x (horizontal)', min: 1, max: 5, st: 1, v: 1 }, { k: 'ph', l: 'phase φ (°)', min: 0, max: 180, st: 1, v: 30 }],
    panels: [{ xr: [-1.2, 1.2], yr: [-1.2, 1.2], eq: true, h: 300, draw: function (P, p) { P.fn(function () { return 0; }, 'transparent'); var pts = []; for (var t = 0; t <= 2 * PI + 0.01; t += 0.004) pts.push([Math.sin(p.fx * t), Math.sin(p.fy * t + p.ph * PI / 180)]); P.line(pts, C[0], { w: 2.2 }); } }],
    info: function (p) { var g = function (a, b) { return b ? g(b, a % b) : a; }, d = g(p.fy, p.fx); return '<b>f_y : f_x = ' + p.fy / d + ' : ' + p.fx / d + '</b> = (horizontal tangencies) : (vertical tangencies). ' + (p.fy === p.fx ? 'Equal frequencies: an ellipse whose shape gives the phase, sin φ = Y₀/Y_max = ' + f(Math.sin(p.ph * PI / 180)) + ' (0° and 180° give straight lines, 90° a circle for equal amplitudes).' : 'Count where the figure touches the top edge and the side edge to read the ratio.'); },
    tasks: ['Set equal frequencies and vary φ from 0° to 180°.', 'Set 3 : 2 and count the tangencies.']
  });

  VZ.add('straingauge', {
    type: 'plot', title: 'Strain-gauge Wheatstone bridge: quarter, half and full bridge outputs',
    params: [{ k: 'n', l: 'configuration', opts: ['quarter bridge (1 active)', 'half bridge (2 active)', 'full bridge (4 active)'], v: 0 }, { k: 'G', l: 'gauge factor G', min: 1.8, max: 150, st: 0.1, v: 2 }, { k: 'Vs', l: 'excitation (V)', min: 1, max: 15, st: 0.5, v: 10 }, { k: 'e', l: 'strain (µε)', min: 0, max: 3000, st: 10, v: 500 }],
    panels: [{ xr: [0, 3000], yr: function (p) { var k = [1, 2, 4][p.n]; return [0, k * p.Vs * p.G * 3000e-6 / 4 * 1000 * 1.1]; }, xl: 'strain (µε)', yl: 'V_out (mV)', h: 240, draw: function (P, p) { var k = [1, 2, 4][p.n]; P.fn(function (e) { var x = p.G * e * 1e-6; return k === 1 ? p.Vs * x / (4 + 2 * x) * 1000 : k * p.Vs * x / 4 * 1000; }, C[0], { w: 2.4 }); P.fn(function (e) { return k * p.Vs * p.G * e * 1e-6 / 4 * 1000; }, '#9aa4b2', { w: 1.2, dash: true }); P.vline(p.e, C[1]); } }],
    info: function (p) { var k = [1, 2, 4][p.n], x = p.G * p.e * 1e-6, vo = k === 1 ? p.Vs * x / (4 + 2 * x) : k * p.Vs * x / 4; return 'ΔR/R = Gε = ' + f(x * 1e6) + ' × 10⁻⁶ · <b>V_out</b> = ' + f(vo * 1000) + ' mV (approximation k·V_s·Gε/4 = ' + f(k * p.Vs * x / 4 * 1000) + ' mV). ' + (k === 1 ? 'The quarter bridge is slightly non-linear (solid vs dashed). ' : 'Half and full bridges are linear and temperature-compensated because active gauges sit in adjacent arms. ') + 'Semiconductor gauges (G ≈ 100+) give much larger outputs but drift with temperature.'; },
    tasks: ['Switch from quarter to full bridge: the output quadruples.', 'Set G = 120 (semiconductor) and compare the output at 500 µε.']
  });
})();
