/* VIN Technologies PCB Design Course — shared front-end (sign-in, API, lessons, quizzes, calculators, checkout, exam, certificates, invoices). */
(function () {
  "use strict";
  var C = window.PCB_CONFIG || {}, $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var API = (LOCAL && localStorage.getItem("pcbApi")) || C.api || "";
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var money = function (v) { return Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var qs = new URLSearchParams(location.search);
  var LV = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };

  /* ------------------------------------------------------------ API */
  function get(params) {
    if (!API) return Promise.reject(new Error("Online services are not switched on yet."));
    return fetch(API + "?" + new URLSearchParams(params)).then(function (r) { return r.json(); });
  }
  function post(body) {
    if (!API) return Promise.reject(new Error("Online services are not switched on yet."));
    var t = token(); if (t) body.idToken = t;
    return fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) }).then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.error && /sign in|expired/i.test(j.error)) { sessionStorage.removeItem("pcb-auth"); } return j; });
  }

  /* ------------------------------------------------------------ Google sign-in */
  function auth() { try { var a = JSON.parse(sessionStorage.getItem("pcb-auth") || "null"); return a && a.exp * 1000 > Date.now() + 60000 ? a : null; } catch (e) { return null; } }
  function token() { var a = auth(); return a ? a.tok : ""; }
  function decode(jwt) { var p = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"); return JSON.parse(decodeURIComponent(escape(atob(p)))); }
  var gisP = null;
  function gis() { if (!gisP) gisP = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = res; s.onerror = function () { rej(new Error("Could not load Google sign-in")); }; document.head.appendChild(s); }); return gisP; }
  function signIn(el, done, text) {
    el.innerHTML = '<p>' + esc(text || "Sign in with your Google account to continue.") + '</p><div class="gbtn"></div>';
    var box = $(".gbtn", el);
    if (LOCAL && localStorage.getItem("pcbTestUser")) {
      var b = document.createElement("button"); b.className = "btn primary"; b.id = "testSignIn"; b.textContent = "Sign in (local test: " + localStorage.getItem("pcbTestUser") + ")";
      b.onclick = function () { var u = localStorage.getItem("pcbTestUser"); sessionStorage.setItem("pcb-auth", JSON.stringify({ tok: "test:" + u, exp: Date.now() / 1000 + 3600, email: u.split(":")[0], name: u.split(":")[1] || u })); done(); acct(); };
      box.appendChild(b); return;
    }
    if (!C.clientId) { box.textContent = "Sign-in is not configured."; return; }
    gis().then(function () {
      google.accounts.id.initialize({ client_id: C.clientId, callback: function (r) { var p = decode(r.credential); sessionStorage.setItem("pcb-auth", JSON.stringify({ tok: r.credential, exp: p.exp, email: p.email, name: p.name })); done(); acct(); } });
      google.accounts.id.renderButton(box, { theme: "outline", size: "large", text: "signin_with", shape: "pill" });
    }).catch(function (e) { box.textContent = e.message; });
  }
  function needAuth(el, done, text) { if (auth()) done(); else signIn(el, done, text); }
  function acct() {
    var el = $("#acct"); if (!el) return; var a = auth();
    el.innerHTML = a ? '<a href="/pcb/account/">My courses</a> <button class="linkbtn" id="signOut" title="' + esc(a.email) + '">Sign out</button>' : "";
    var so = $("#signOut"); if (so) so.onclick = function () { sessionStorage.removeItem("pcb-auth"); try { google.accounts.id.disableAutoSelect(); } catch (e) { } location.reload(); };
  }

  /* ------------------------------------------------------------ progress (this browser) */
  var PKEY = "ll-pcb:done";
  function done() { try { return JSON.parse(localStorage.getItem(PKEY) || "{}"); } catch (e) { return {}; } }
  function setDone(k, v) { var d = done(); if (v) d[k] = Date.now(); else delete d[k]; try { localStorage.setItem(PKEY, JSON.stringify(d)); } catch (e) { } paintDone(); }
  function paintDone() {
    var d = done();
    $$("[data-done]").forEach(function (el) { el.classList.toggle("done", !!d[el.getAttribute("data-done")]); });
    $$("[data-complete]").forEach(function (b) { var k = b.getAttribute("data-complete"); b.textContent = d[k] ? "✓ Completed (click to undo)" : "Mark lesson complete"; b.classList.toggle("isdone", !!d[k]); });
    $$("[data-progress]").forEach(function (el) {
      var lv = el.getAttribute("data-progress"), tot = +el.getAttribute("data-total"), n = Object.keys(d).filter(function (k) { return k.indexOf(lv + "/") === 0; }).length;
      el.innerHTML = n ? '<div class="bar"><span style="width:' + Math.min(100, n * 100 / tot) + '%"></span></div><span class="small">' + n + " of " + tot + " lessons completed in this browser</span>" : "";
    });
  }
  document.addEventListener("click", function (e) { var b = e.target.closest("[data-complete]"); if (!b) return; var k = b.getAttribute("data-complete"); setDone(k, !done()[k]); });

  /* ------------------------------------------------------------ quizzes */
  function quizzes(root) {
    $$(".quiz", root).forEach(function (box) {
      if (box.dataset.ready) return; box.dataset.ready = 1;
      var Q = JSON.parse(box.getAttribute("data-quiz") || "[]"), name = "q" + Math.random().toString(36).slice(2, 7);
      box.innerHTML = Q.map(function (q, i) {
        return '<fieldset class="qq"><legend>' + (i + 1) + ". " + esc(q.q) + "</legend>" + q.o.map(function (o, j) { return '<label><input type="radio" name="' + name + i + '" value="' + j + '"> ' + esc(o) + "</label>"; }).join("") + '<p class="why" hidden></p></fieldset>';
      }).join("") + '<button class="btn primary qcheck">Check answers</button> <span class="qscore"></span>';
      $(".qcheck", box).onclick = function () {
        var right = 0;
        Q.forEach(function (q, i) {
          var fs = $$(".qq", box)[i], sel = $("input:checked", fs), why = $(".why", fs);
          $$("label", fs).forEach(function (l, j) { l.classList.toggle("ok", j === q.a); l.classList.toggle("bad", !!sel && +sel.value === j && j !== q.a); });
          if (sel && +sel.value === q.a) right++;
          why.hidden = false; why.textContent = (sel && +sel.value === q.a ? "Correct. " : "Answer: " + q.o[q.a] + ". ") + q.why;
        });
        $(".qscore", box).textContent = right + " / " + Q.length + " correct";
      };
    });
  }

  /* ------------------------------------------------------------ calculators */
  var E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
  function e12up(v) { if (!(v > 0)) return 0; var d = Math.pow(10, Math.floor(Math.log10(v))); for (var i = 0; i < 12; i++) if (E12[i] * d >= v - 1e-9) return +(E12[i] * d).toPrecision(3); return 10 * d; }
  function msZ(er, h, w, t) { return 87 / Math.sqrt(er + 1.41) * Math.log(5.98 * h / (0.8 * w + t)); }
  function slZ(er, b, w, t) { return 60 / Math.sqrt(er) * Math.log(1.9 * b / (0.8 * w + t)); }
  function solveW(f, target) { var lo = 0.005, hi = 30; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (f(m) > target) lo = m; else hi = m; } return (lo + hi) / 2; }
  var CALCS = {
    ipc2221: { t: "Track width (IPC-2221)", f: [["I", "Current (A)", 1], ["dT", "Temperature rise (°C)", 10], ["oz", "Copper (oz)", 1], ["L", "Track length (mm)", 50], ["lay", "Layer", "ext", [["ext", "Outer"], ["int", "Inner"]]]],
      run: function (v) { var k = v.lay === "int" ? 0.024 : 0.048, A = Math.pow(v.I / (k * Math.pow(v.dT, 0.44)), 1 / 0.725), th = 1.378 * v.oz, wmil = A / th, wmm = wmil * 0.0254;
        var R = 1.72e-8 * (1 + 0.00393 * (v.dT + 0)) * (v.L / 1000) / ((wmm / 1000) * (th * 25.4e-6));
        return "Minimum width <b>" + wmm.toFixed(3) + " mm</b> (" + wmil.toFixed(1) + " mil) · cross-section " + A.toFixed(1) + " mil²<br>Resistance ≈ " + (R * 1000).toFixed(1) + " mΩ · drop at " + v.I + " A ≈ " + (R * v.I * 1000).toFixed(0) + " mV"; } },
    microstrip: { t: "Microstrip impedance (IPC-2141)", f: [["er", "Dielectric constant εr", 4.3], ["h", "Height to plane h (mm)", 0.2], ["t", "Copper thickness t (mm)", 0.035], ["w", "Track width w (mm)", 0.34], ["z", "Target Z₀ (Ω) to solve width", 50]],
      run: function (v) { var z = msZ(v.er, v.h, v.w, v.t), ee = (v.er + 1) / 2 + (v.er - 1) / 2 / Math.sqrt(1 + 12 * v.h / v.w), ws = solveW(function (w) { return msZ(v.er, v.h, w, v.t); }, v.z), r = v.w / v.h;
        return "Z₀ ≈ <b>" + z.toFixed(1) + " Ω</b> · εeff ≈ " + ee.toFixed(2) + " · delay ≈ " + (3.336 * Math.sqrt(ee)).toFixed(2) + " ps/mm<br>Width for " + v.z + " Ω ≈ <b>" + ws.toFixed(3) + " mm</b>" + (r < 0.1 || r > 2 ? '<br><span class="warn">w/h outside 0.1–2: formula less accurate.</span>' : ""); } },
    stripline: { t: "Symmetric stripline impedance", f: [["er", "Dielectric constant εr", 4.3], ["b", "Plane-to-plane spacing b (mm)", 0.4], ["t", "Copper thickness t (mm)", 0.018], ["w", "Track width w (mm)", 0.12], ["z", "Target Z₀ (Ω) to solve width", 50]],
      run: function (v) { var z = slZ(v.er, v.b, v.w, v.t), ws = solveW(function (w) { return slZ(v.er, v.b, w, v.t); }, v.z);
        return "Z₀ ≈ <b>" + z.toFixed(1) + " Ω</b> · delay ≈ " + (3.336 * Math.sqrt(v.er)).toFixed(2) + " ps/mm<br>Width for " + v.z + " Ω ≈ <b>" + ws.toFixed(3) + " mm</b>" + (v.w / v.b > 0.35 ? '<br><span class="warn">w/b above 0.35: formula less accurate.</span>' : ""); } },
    led: { t: "LED series resistor", f: [["vs", "Supply (V)", 5], ["vf", "LED forward voltage (V)", 2], ["i", "Current (mA)", 10]],
      run: function (v) { var R = (v.vs - v.vf) / (v.i / 1000), Rs = e12up(R), I = (v.vs - v.vf) / Rs * 1000; if (!(R > 0)) return '<span class="warn">Supply must exceed the LED voltage.</span>';
        return "R = <b>" + R.toFixed(0) + " Ω</b> → nearest E12 above: <b>" + Rs + " Ω</b> (" + I.toFixed(1) + " mA)<br>Resistor power ≈ " + (I * I / 1e6 * Rs * 1000).toFixed(0) + " mW"; } },
    "555": { t: "555 astable", f: [["r1", "R1 (kΩ)", 1], ["r2", "R2 (kΩ)", 10], ["c", "C (µF)", 10]],
      run: function (v) { var R1 = v.r1 * 1e3, R2 = v.r2 * 1e3, Cc = v.c * 1e-6, th = 0.693 * (R1 + R2) * Cc, tl = 0.693 * R2 * Cc;
        return "f ≈ <b>" + (1 / (th + tl)).toFixed(3) + " Hz</b> · high " + (th * 1000).toFixed(1) + " ms · low " + (tl * 1000).toFixed(1) + " ms · duty " + (100 * th / (th + tl)).toFixed(1) + "%"; } },
    reflection: { t: "Reflection coefficient", f: [["z0", "Line Z₀ (Ω)", 50], ["zl", "Load Z_L (Ω)", 75]],
      run: function (v) { var g = (v.zl - v.z0) / (v.zl + v.z0), a = Math.abs(g);
        return "Γ = <b>" + g.toFixed(3) + "</b> · return loss " + (a > 0 ? (-20 * Math.log10(a)).toFixed(1) + " dB" : "∞") + " · VSWR " + (a < 1 ? ((1 + a) / (1 - a)).toFixed(2) : "∞"); } },
    target: { t: "PDN target impedance", f: [["v", "Rail voltage (V)", 1.0], ["r", "Allowed ripple (%)", 3], ["di", "Transient current (A)", 2]],
      run: function (v) { return "Z_target = <b>" + (v.v * v.r / 100 / v.di * 1000).toFixed(1) + " mΩ</b>"; } },
    thermalvia: { t: "Thermal via resistance", f: [["d", "Via drill (mm)", 0.3], ["p", "Plating (µm)", 25], ["L", "Board thickness (mm)", 1.6], ["n", "Number of vias", 10]],
      run: function (v) { var A = Math.PI * (v.d / 1000) * (v.p / 1e6), R = (v.L / 1000) / (385 * A);
        return "One via ≈ <b>" + R.toFixed(0) + " °C/W</b> · " + v.n + " in parallel ≈ <b>" + (R / v.n).toFixed(1) + " °C/W</b>"; } }
  };
  function calcs(root) {
    $$(".calcbox", root).forEach(function (box) {
      var c = CALCS[box.getAttribute("data-calc")]; if (!c || box.dataset.ready) return; box.dataset.ready = 1;
      box.innerHTML = "<h3>" + esc(c.t) + "</h3>" + c.f.map(function (f) {
        return '<label><span>' + esc(f[1]) + "</span>" + (f[3] ? '<select data-k="' + f[0] + '">' + f[3].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === f[2] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>" : '<input type="number" step="any" data-k="' + f[0] + '" value="' + f[2] + '">') + "</label>";
      }).join("") + '<div class="cres" aria-live="polite"></div>';
      function upd() { var v = {}; $$("[data-k]", box).forEach(function (i) { v[i.getAttribute("data-k")] = i.tagName === "SELECT" ? i.value : parseFloat(i.value); }); try { $(".cres", box).innerHTML = c.run(v); } catch (e) { $(".cres", box).textContent = "Check the inputs."; } }
      box.addEventListener("input", upd); upd();
    });
  }

  /* ------------------------------------------------------------ invoice rendering (same layout as the e-mailed PDF) */
  function invoiceHtml(o) {
    var intra = o.buyerStateCode === o.seller.stateCode, d = new Date(o.date);
    var rows = o.items.map(function (it, i) { return "<tr><td>" + (i + 1) + "</td><td>" + esc(it.desc) + "</td><td>" + esc(it.sac) + '</td><td class="r">' + it.qty + " " + esc(it.unit) + '</td><td class="r">' + money(it.rate) + '</td><td class="r">' + money(it.value) + '</td><td class="r">' + it.gst + "%</td>" + (intra ? '<td class="r">' + money(it.cgst) + '</td><td class="r">' + money(it.sgst) + "</td>" : '<td class="r">' + money(it.igst) + "</td>") + "</tr>"; }).join("");
    return '<div class="invoice"><div class="ihead"><div><h2>' + esc(o.seller.name) + "</h2><div>" + esc(o.seller.address) + "</div><div><b>GSTIN:</b> " + esc(o.seller.gstin) + " · <b>State:</b> " + esc(o.seller.state) + " (" + esc(o.seller.stateCode) + ")</div><div>" + esc(o.seller.email) + (o.seller.phone ? " · " + esc(o.seller.phone) : "") + "</div></div>" +
      '<div class="r"><h2>TAX INVOICE</h2>' + (o.status === "cancelled" ? '<div class="cancelled">CANCELLED</div>' : '<div class="small">Original for recipient</div>') + "</div></div>" +
      '<table class="itab"><tr><td><b>Invoice no:</b> ' + esc(o.number) + "<br><b>Date:</b> " + d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) + "<br><b>Place of supply:</b> " + esc(o.buyerState) + " (" + esc(o.buyerStateCode) + ")<br><b>Reverse charge:</b> No" + (o.orderId ? "<br><b>Order ID:</b> " + esc(o.orderId) : "") + "</td>" +
      "<td><b>Billed to</b><br>" + esc(o.buyerName) + (o.buyerContact ? "<br>Attn: " + esc(o.buyerContact) : "") + "<br>" + esc(o.buyerAddress) + "<br>" + esc(o.buyerState) + "<br>" + esc(o.buyerEmail) + (o.buyerPhone ? " · " + esc(o.buyerPhone) : "") + (o.buyerGstin ? "<br><b>GSTIN:</b> " + esc(o.buyerGstin) : "<br>Unregistered (B2C)") + "</td></tr></table>" +
      '<table class="itab"><tr><th>#</th><th>Description of service</th><th>SAC</th><th class="r">Qty</th><th class="r">Rate (₹)</th><th class="r">Taxable (₹)</th><th class="r">GST</th>' + (intra ? '<th class="r">CGST (₹)</th><th class="r">SGST (₹)</th>' : '<th class="r">IGST (₹)</th>') + "</tr>" + rows + "</table>" +
      '<table class="itab tot"><tr><td>Taxable value</td><td class="r">₹ ' + money(o.taxable) + "</td></tr>" + (intra ? '<tr><td>CGST</td><td class="r">₹ ' + money(o.cgst) + '</td></tr><tr><td>SGST</td><td class="r">₹ ' + money(o.sgst) + "</td></tr>" : '<tr><td>IGST</td><td class="r">₹ ' + money(o.igst) + "</td></tr>") +
      '<tr><th>Invoice total</th><th class="r">₹ ' + money(o.total) + "</th></tr></table><p><b>Amount in words:</b> " + esc(o.words) + "</p><p><b>Payment:</b> " + esc(o.paymentMode || "-") + (o.paymentRef ? " · " + esc(o.paymentRef) : "") + (o.status === "cancelled" ? "<br><b>Cancelled:</b> " + esc(o.cancelReason) : "") + (o.notes ? "<br><b>Notes:</b> " + esc(o.notes) : "") + '</p><p class="small">Computer-generated invoice; no signature required.</p></div>';
  }
  function split(total, stateCode) {
    var rate = (C.gstRate || 18) / 100, taxable = Math.round(total / (1 + rate) * 100) / 100, tax = Math.round((total - taxable) * 100) / 100, sell = (C.seller.gstin || "").slice(0, 2), intra = stateCode === sell;
    return { taxable: taxable, tax: tax, intra: intra, cgst: intra ? Math.round(tax / 2 * 100) / 100 : 0, sgst: intra ? Math.round((tax - Math.round(tax / 2 * 100) / 100) * 100) / 100 : 0, igst: intra ? 0 : tax };
  }

  /* ------------------------------------------------------------ pages */
  var P = {};
  P.lesson = function () { quizzes(); calcs(); };
  P.level = function () {
    var el = $(".enrollbox[data-level]"); if (!el || !auth() || !API) return;
    var lv = el.getAttribute("data-level");
    post({ a: "me" }).then(function (m) { if (m.ok && m.enrolled[lv]) { var en = $("[data-enroll]", el); en.textContent = "You are enrolled: continue learning"; en.href = "/pcb/learn/?level=" + lv + "&l=" + C.outline[lv].lessons[0].slug; $("[data-exam]", el).hidden = false; } });
  };
  P.learn = function () {
    var lv = qs.get("level"), slug = qs.get("l"), O = C.outline[lv], art = $("#lesson");
    if (!O || lv === "beginner") { location.href = "/pcb/"; return; }
    var idx = O.lessons.map(function (x) { return x.slug; }).indexOf(slug); if (idx < 0) { idx = 0; slug = O.lessons[0].slug; }
    $("#side").innerHTML = '<div class="lsh">' + esc(O.title) + ' level</div><ol>' + O.lessons.map(function (L, i) { return '<li data-done="' + lv + "/" + L.slug + '"' + (i === idx ? " class=on" : "") + '><a href="/pcb/learn/?level=' + lv + "&l=" + L.slug + '"><span class="n">' + (i + 1) + "</span>" + esc(L.title) + "</a></li>"; }).join("") + '</ol><p><a class="btn small" href="/pcb/exam/?level=' + lv + '">Certificate exam</a></p>';
    var L = O.lessons[idx]; document.title = L.title + " | " + O.title + " PCB Design Course | VIN Technologies";
    var head = '<nav class="crumb"><a href="/pcb/">PCB Design Course</a> › <a href="/pcb/' + lv + '/">' + esc(O.title) + "</a> › " + esc(L.title) + "</nav><h1>" + (idx + 1) + ". " + esc(L.title) + '</h1><p class="lead">' + esc(L.summary) + "</p>";
    function nav() {
      var pv = O.lessons[idx - 1], nx = O.lessons[idx + 1];
      return '<div class="lnav">' + (pv ? '<a class="btn" href="/pcb/learn/?level=' + lv + "&l=" + pv.slug + '">← ' + esc(pv.title) + "</a>" : "<span></span>") + '<button class="btn green" data-complete="' + lv + "/" + L.slug + '">Mark lesson complete</button>' +
        (nx ? '<a class="btn primary" href="/pcb/learn/?level=' + lv + "&l=" + nx.slug + '">' + esc(nx.title) + " →</a>" : '<a class="btn primary" href="/pcb/exam/?level=' + lv + '">Take the certificate exam →</a>') + "</div>";
    }
    function show(j) {
      if (j.ok) { art.innerHTML = head + (j.preview ? '<div class="note">Free preview lesson. <a href="/pcb/enroll/?level=' + lv + '">Enrol</a> to unlock all ' + O.lessons.length + " lessons and the certificate.</div>" : "") + j.html + nav(); quizzes(art); calcs(art); paintDone(); return; }
      if (j.locked) { art.innerHTML = head + '<div class="lockbox"><h2>This lesson is for enrolled learners</h2><p>Enrol in the ' + esc(O.title) + " level (₹" + C.prices[lv].toLocaleString("en-IN") + ' incl. GST) to unlock every lesson, the certificate exam and your certificate.</p><a class="btn primary" href="/pcb/enroll/?level=' + lv + '">Enrol now</a> <a class="btn" href="/pcb/' + lv + '/">See all lessons</a></div>'; return; }
      art.innerHTML = head + '<p class="err">' + esc(j.error || "Could not load the lesson.") + "</p>";
    }
    if (!API) { art.innerHTML = head + '<div class="lockbox"><h2>Opening soon</h2><p>Enrolment for this level opens soon. Meanwhile, take the free <a href="/pcb/beginner/">Beginner level</a>.</p></div>'; return; }
    if (!auth() && idx > 0) { art.innerHTML = head + '<div class="lockbox" id="lsign"></div>'; signIn($("#lsign"), function () { location.reload(); }, "Sign in with the Google account you enrolled with."); return; }
    post({ a: "lesson", level: lv, slug: slug }).then(show).catch(function (e) { show({ error: e.message }); });
  };
  P.enroll = function () {
    var lv = qs.get("level"); if (!LV[lv] || lv === "beginner") { location.href = "/pcb/"; return; }
    var price = C.prices[lv]; $("#eTitle").textContent = "Enrol: " + LV[lv] + " level (₹" + price.toLocaleString("en-IN") + ")";
    if (!API || !C.billingReady) { $("#eSign").innerHTML = '<div class="lockbox"><h2>Enrolment opens soon</h2><p>Payments for the ' + LV[lv] + ' level are being set up. Write to <a href="mailto:' + esc(C.seller.email) + '">' + esc(C.seller.email) + "</a> to be told when it opens, or start the free <a href=\"/pcb/beginner/\">Beginner level</a> now.</p></div>"; return; }
    needAuth($("#eSign"), function () {
      var a = auth(), f = $("#eForm"); $("#eSign").innerHTML = '<p class="small">Signed in as <b>' + esc(a.email) + "</b>. Course access is linked to this Google account.</p>"; f.hidden = false;
      if (!f.name.value) f.name.value = a.name || "";
      function upd() { var s = split(price, f.stateCode.value); $("#eSplit").innerHTML = '<table><tr><td>' + LV[lv] + " level (SAC " + esc(C.sac) + ')</td><td class="r">₹ ' + money(s.taxable) + "</td></tr>" + (f.stateCode.value ? (s.intra ? '<tr><td>CGST ' + C.gstRate / 2 + '%</td><td class="r">₹ ' + money(s.cgst) + '</td></tr><tr><td>SGST ' + C.gstRate / 2 + '%</td><td class="r">₹ ' + money(s.sgst) + "</td></tr>" : '<tr><td>IGST ' + C.gstRate + '%</td><td class="r">₹ ' + money(s.igst) + "</td></tr>") : '<tr><td>GST ' + C.gstRate + '%</td><td class="r">₹ ' + money(s.tax) + "</td></tr>") + '<tr><th>Total</th><th class="r">₹ ' + money(price) + "</th></tr></table>"; $("#ePay").textContent = "Pay ₹" + price.toLocaleString("en-IN") + " securely"; }
      f.stateCode.onchange = upd; upd();
      f.onsubmit = function (e) {
        e.preventDefault(); $("#eErr").textContent = ""; var btn = $("#ePay"); btn.disabled = true; btn.textContent = "Please wait…";
        var b = { a: "checkout", level: lv }; ["name", "phone", "address", "city", "pincode", "stateCode", "business", "gstin"].forEach(function (k) { b[k] = f[k].value.trim(); });
        post(b).then(function (j) {
          if (!j.ok) throw new Error(j.error || "Could not start the payment");
          var pf = document.createElement("form"); pf.method = "POST"; pf.action = j.action;
          Object.keys(j.fields).forEach(function (k) { var i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = j.fields[k]; pf.appendChild(i); });
          sessionStorage.setItem("pcb-last-order", JSON.stringify({ id: j.id, k: j.key })); document.body.appendChild(pf); pf.submit();
        }).catch(function (err) { $("#eErr").textContent = err.message; btn.disabled = false; upd(); });
      };
    }, "Sign in with Google: your course access, invoice and certificate are linked to this account.");
  };
  P.payment = function () {
    var id = qs.get("id"), k = qs.get("k"), box = $("#pay"), tries = 0;
    if (!id) { var last = JSON.parse(sessionStorage.getItem("pcb-last-order") || "null"); if (last) { id = last.id; k = last.k; } }
    function poll() {
      get({ a: "order", id: id, k: k }).then(function (j) {
        if (j.status === "paid") {
          var lv = j.level, first = C.outline[lv].lessons[0].slug;
          box.innerHTML = '<h1>Payment received. Welcome to the ' + LV[lv] + ' level!</h1><p>Order <b>' + esc(j.id) + "</b> · ₹" + money(j.amount) + "</p>" + (j.invoice ? '<p>Your GST tax invoice <b>' + esc(j.invoice) + '</b> has been e-mailed to you, with a copy to our accounts team.</p><p><a class="btn" href="/pcb/invoice/?id=' + encodeURIComponent(j.invoice) + "&k=" + encodeURIComponent(j.invoiceKey) + '">View invoice</a></p>' : "<p>Your tax invoice will be e-mailed to you shortly.</p>") +
            '<p><a class="btn primary" href="/pcb/learn/?level=' + lv + "&l=" + first + '">Start lesson 1</a> <a class="btn" href="/pcb/account/">My courses</a></p>';
          sessionStorage.removeItem("pcb-last-order"); return;
        }
        if (j.status === "failed" || j.status === "tampered") { box.innerHTML = "<h1>Payment not completed</h1><p>No money was taken, or it will be returned automatically by your bank. <a href=\"/pcb/enroll/?level=" + esc(j.level) + '">Try again</a> or contact ' + esc(C.seller.email) + " with order " + esc(j.id) + "."; return; }
        if (++tries < 20) { box.innerHTML = "<h1>Confirming your payment…</h1><p>This usually takes a few seconds.</p>"; setTimeout(poll, 3000); }
        else box.innerHTML = "<h1>Still waiting for confirmation</h1><p>If money was deducted, your enrolment will appear in <a href=\"/pcb/account/\">My courses</a> shortly. Questions: " + esc(C.seller.email) + " (order " + esc(id || "") + ").</p>";
      }).catch(function (e) { box.innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
    }
    if (!id) { box.innerHTML = "<h1>No payment to show</h1><p><a href=\"/pcb/account/\">Go to My courses</a></p>"; return; }
    poll();
  };
  P.invoice = function () {
    get({ a: "invoice", id: qs.get("id"), k: qs.get("k") }).then(function (j) { $("#inv").innerHTML = j.ok ? invoiceHtml(j.invoice) : '<p class="err">Invoice not found.</p>'; if (j.ok) document.title = "Invoice " + j.invoice.number; })
      .catch(function (e) { $("#inv").innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
  };
  P.exam = function () {
    var lv = qs.get("level"), box = $("#exam"); if (!LV[lv] || lv === "beginner") { location.href = "/pcb/"; return; }
    $("h1", box).textContent = LV[lv] + " certificate exam";
    needAuth($("#xSign"), function () {
      $("#xSign").innerHTML = "<p>Loading…</p>";
      post({ a: "exam", level: lv }).then(function (j) {
        if (!j.ok) { $("#xSign").innerHTML = '<div class="lockbox"><p>' + esc(j.error) + '</p><a class="btn primary" href="/pcb/' + lv + '/">Back to the level</a></div>'; return; }
        $("#xSign").innerHTML = '<p>' + j.questions.length + " questions · pass mark " + j.pass + "% · no time limit · if you do not pass you can retry after 30 minutes. Your certificate shows the name you gave at enrolment.</p>" +
          '<form id="xf">' + j.questions.map(function (q) { return '<fieldset class="qq"><legend>' + (q.i + 1) + ". " + esc(q.q) + "</legend>" + q.opts.map(function (o, k) { return '<label><input type="radio" required name="x' + q.i + '" value="' + k + '"> ' + esc(o) + "</label>"; }).join("") + "</fieldset>"; }).join("") +
          '<button class="btn primary" id="xSubmit">Submit answers</button><p class="err" id="xErr"></p></form>';
        $("#xf").onsubmit = function (e) {
          e.preventDefault(); var ans = j.questions.map(function (q) { var s = $('input[name="x' + q.i + '"]:checked'); return s ? +s.value : -1; }); $("#xSubmit").disabled = true;
          post({ a: "submit", level: lv, answers: ans }).then(function (r) {
            if (!r.ok) { $("#xErr").textContent = r.error; $("#xSubmit").disabled = false; return; }
            $$("fieldset.qq").forEach(function (fs, i) { fs.classList.add(r.review[i] ? "right" : "wrong"); });
            box.insertAdjacentHTML("afterbegin", r.passed ? '<div class="pass"><h2>You passed with ' + r.score + "%!</h2><p>Your certificate has been e-mailed to you.</p><p><a class=\"btn primary\" href=\"/pcb/certificate/?id=" + encodeURIComponent(r.certificate) + '">View your certificate</a></p></div>' :
              '<div class="fail"><h2>Score ' + r.score + "% (" + r.right + "/" + r.total + ")</h2><p>The pass mark is " + r.pass + "%. Questions marked red were wrong. Revise those lessons and retry after 30 minutes.</p></div>");
            window.scrollTo(0, 0);
          }).catch(function (er) { $("#xErr").textContent = er.message; $("#xSubmit").disabled = false; });
        };
      }).catch(function (e) { $("#xSign").innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
    }, "Sign in with the Google account you enrolled with.");
  };
  P.cert = function () {
    var f = $("#vForm"), id = qs.get("id");
    function show(id) {
      $("#cert").innerHTML = "<p>Checking…</p>";
      get({ a: "verify", id: id }).then(function (j) {
        if (!j.ok) { $("#cert").innerHTML = '<p class="err">' + esc(j.error || "Not found") + "</p>"; return; }
        var d = new Date(j.issuedAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
        $("#cert").innerHTML = '<p class="okv">✓ Valid certificate issued by ' + esc(j.issuer) + '</p><div class="certificate"><p class="ci">' + esc(j.issuer.toUpperCase()) + '</p><h2>Certificate of Completion</h2><p>This certifies that</p><h3>' + esc(j.name) + '</h3><p>has completed the <b>PCB Design Course: ' + esc(j.level) + " level</b><br>and passed the certificate exam with a score of " + esc(j.score) + "%.</p><p class=\"small\">Issued " + d + " · Certificate ID <b>" + esc(j.id) + "</b><br>Verify at vintechnologies.co.in/pcb/certificate/</p></div><p class=\"noprint\"><button class=\"btn\" onclick=\"print()\">Print / Save as PDF</button></p>";
      }).catch(function (e) { $("#cert").innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
    }
    f.onsubmit = function (e) { e.preventDefault(); var v = $("#vId").value.trim().toUpperCase(); if (v) { history.replaceState(null, "", "?id=" + encodeURIComponent(v)); show(v); } };
    if (id) { $("#vId").value = id; show(id); }
  };
  P.account = function () {
    var box = $("#acc");
    needAuth(box, function () {
      box.innerHTML = "<p>Loading…</p>";
      post({ a: "me" }).then(function (m) {
        if (!m.ok) { box.innerHTML = '<p class="err">' + esc(m.error) + "</p>"; return; }
        var h = ['<p>Signed in as <b>' + esc(m.email) + "</b>" + (m.admin ? ' · <a href="/billing/">Billing software</a>' : "") + "</p><h2>My levels</h2><ul class=\"acc\"><li><b>Beginner</b>: free · <a href=\"/pcb/beginner/\">open</a></li>"];
        ["intermediate", "advanced"].forEach(function (lv) {
          h.push("<li><b>" + LV[lv] + "</b>: " + (m.enrolled[lv] ? 'enrolled · <a href="/pcb/learn/?level=' + lv + "&l=" + C.outline[lv].lessons[0].slug + '">continue</a> · <a href="/pcb/exam/?level=' + lv + '">certificate exam</a>' : 'not enrolled · <a href="/pcb/enroll/?level=' + lv + '">enrol (₹' + C.prices[lv].toLocaleString("en-IN") + ")</a>") + "</li>");
        });
        h.push("</ul><h2>Invoices</h2>" + (m.orders.length ? "<ul class=\"acc\">" + m.orders.map(function (o) { return "<li>" + LV[o.level] + " · " + (o.invoice ? '<a href="/pcb/invoice/?id=' + encodeURIComponent(o.invoice) + "&k=" + encodeURIComponent(o.invoiceKey || "") + '">' + esc(o.invoice) + "</a>" : "invoice pending") + " · order " + esc(o.id) + "</li>"; }).join("") + "</ul>" : "<p class=\"small\">No purchases yet.</p>"));
        h.push("<h2>Certificates</h2>" + (m.certificates.length ? "<ul class=\"acc\">" + m.certificates.map(function (c) { return "<li>" + LV[c.level] + ' · <a href="/pcb/certificate/?id=' + encodeURIComponent(c.id) + '">' + esc(c.id) + "</a></li>"; }).join("") + "</ul>" : "<p class=\"small\">None yet: pass a level's exam to earn one.</p>"));
        box.innerHTML = h.join("");
      }).catch(function (e) { box.innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
    });
  };
  P.tools = function () { calcs(); };

  window.PCB = { cfg: C, get: get, post: post, auth: auth, signIn: signIn, needAuth: needAuth, invoiceHtml: invoiceHtml, esc: esc, money: money, calcs: calcs, quizzes: quizzes };
  acct(); paintDone();
  var kind = document.body.getAttribute("data-page"); if (P[kind]) P[kind]();
})();
