/* VIN Technologies billing software: GST invoices (course sales are invoiced automatically; manual invoices for workshops,
 * college lab licences, kits etc.), list/search, cancel, re-send, dashboard and CSV export. All data lives in the Apps Script backend. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = PCB.esc, money = PCB.money, CFG = null, INV = [], tab = "dash";
  var GSTIN_RE = /^[0-3][0-9][A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
  var app = $("#app");
  function err(m) { var e = $("#err"); if (e) e.textContent = m || ""; }
  function call(b) { return PCB.post(b).then(function (j) { if (!j || j.error) throw new Error((j && j.error) || "Request failed"); return j; }); }

  function start() {
    $("#signin").innerHTML = "<p>Loading…</p>";
    call({ a: "admin.config" }).then(function (c) {
      CFG = c; var a = PCB.auth(); $("#who").innerHTML = esc(a.email) + ' · <button id="out" class="linkb" style="background:none;border:0;cursor:pointer;text-decoration:underline">Sign out</button>';
      $("#out").onclick = function () { sessionStorage.removeItem("pcb-auth"); location.reload(); };
      shell(); return loadInv();
    }).catch(function (e) { $("#signin").innerHTML = '<h1>Billing software</h1><p class="err">' + esc(e.message) + '</p><p><button onclick="sessionStorage.removeItem(\'pcb-auth\');location.reload()">Sign in with another account</button></p>'; });
  }
  function shell() {
    app.innerHTML = (CFG.billingReady ? "" : '<div class="warnbox"><b>Billing is switched off.</b> Set the GSTIN and registered address in site_config.py, run build.py and paste the new Config.gs into Apps Script. Until then invoices cannot be issued.</div>') +
      '<div class="tabs noprint">' + [["dash", "Dashboard"], ["list", "Invoices"], ["new", "New invoice"], ["orders", "Course orders"], ["learners", "Learners & certificates"]].map(function (t) { return '<button data-t="' + t[0] + '">' + t[1] + "</button>"; }).join("") + '</div><div id="view"></div>';
    $$(".tabs button").forEach(function (b) { b.onclick = function () { tab = b.getAttribute("data-t"); render(); }; });
  }
  function loadInv() { return call({ a: "admin.list" }).then(function (j) { INV = j.invoices; render(); }); }
  function render() {
    $$(".tabs button").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-t") === tab); });
    ({ dash: dash, list: list, new: form, orders: orders, learners: learners })[tab]();
  }
  var live = function (i) { return i.status !== "cancelled"; };
  var sum = function (a, k) { return a.reduce(function (n, i) { return n + Number(i[k] || 0); }, 0); };
  var ym = function (i) { return i.date.slice(0, 7); };

  /* -------------------------------------------------- dashboard */
  function dash() {
    var months = {}, fy = {}, L = INV.filter(live);
    L.forEach(function (i) { (months[ym(i)] = months[ym(i)] || []).push(i); fy[i.fy] = 1; });
    var cur = new Date().toISOString().slice(0, 7), m = months[cur] || [];
    var k = function (lab, v) { return '<div class="kpi"><b>' + v + "</b><span>" + lab + "</span></div>"; };
    var h = ['<div class="card"><h2>This month (' + cur + ")</h2><div class=\"kpis\">" + k("Invoices", m.length) + k("Taxable value", "₹ " + money(sum(m, "taxable"))) + k("CGST", "₹ " + money(sum(m, "cgst"))) + k("SGST", "₹ " + money(sum(m, "sgst"))) + k("IGST", "₹ " + money(sum(m, "igst"))) + k("Total billed", "₹ " + money(sum(m, "total"))) + "</div></div>"];
    h.push('<div class="card"><h2>Month by month</h2><table><tr><th>Month</th><th class="r">Invoices</th><th class="r">B2B</th><th class="r">Taxable</th><th class="r">CGST</th><th class="r">SGST</th><th class="r">IGST</th><th class="r">Total</th></tr>' +
      Object.keys(months).sort().reverse().map(function (mo) { var a = months[mo]; return "<tr><td>" + mo + '</td><td class="r">' + a.length + '</td><td class="r">' + a.filter(function (i) { return i.buyerGstin; }).length + '</td><td class="r">' + money(sum(a, "taxable")) + '</td><td class="r">' + money(sum(a, "cgst")) + '</td><td class="r">' + money(sum(a, "sgst")) + '</td><td class="r">' + money(sum(a, "igst")) + '</td><td class="r">' + money(sum(a, "total")) + "</td></tr>"; }).join("") +
      "</table>" + (L.length ? "" : '<p class="muted">No invoices yet.</p>') + '<p class="muted">Cancelled invoices are excluded from totals. Seller: ' + esc(CFG.seller.name) + " · GSTIN " + esc(CFG.seller.gstin || "not set") + " · " + esc(CFG.seller.state) + "</p></div>");
    $("#view").innerHTML = h.join("");
  }

  /* -------------------------------------------------- invoice list */
  function list() {
    var months = {}; INV.forEach(function (i) { months[ym(i)] = 1; });
    $("#view").innerHTML = '<div class="card"><div class="filters noprint"><input id="fq" placeholder="Search number, buyer, e-mail, GSTIN"><select id="fm"><option value="">All months</option>' + Object.keys(months).sort().reverse().map(function (m) { return "<option>" + m + "</option>"; }).join("") +
      '</select><select id="fs"><option value="">All</option><option value="issued">Issued</option><option value="cancelled">Cancelled</option></select><button id="csv">Export CSV (GSTR-1 style)</button><button id="reload">Refresh</button></div><div id="tbl"></div></div>';
    function filt() {
      var q = $("#fq").value.toLowerCase(), m = $("#fm").value, s = $("#fs").value;
      return INV.filter(function (i) { return (!m || ym(i) === m) && (!s || i.status === s) && (!q || [i.number, i.buyerName, i.buyerEmail, i.buyerGstin, i.orderId].join(" ").toLowerCase().indexOf(q) >= 0); });
    }
    function draw() {
      var a = filt();
      $("#tbl").innerHTML = '<table><tr><th>Invoice</th><th>Date</th><th>Billed to</th><th>GSTIN</th><th>Place of supply</th><th class="r">Taxable</th><th class="r">Tax</th><th class="r">Total</th><th>Status</th><th class="noprint"></th></tr>' +
        a.map(function (i) { return "<tr><td><b>" + esc(i.number) + '</b> <span class="badge ' + (i.type === "course" ? "course" : "") + '">' + esc(i.type) + "</span></td><td>" + i.date.slice(0, 10) + "</td><td>" + esc(i.buyerName) + '<br><span class="muted">' + esc(i.buyerEmail) + "</span></td><td>" + esc(i.buyerGstin || "B2C") + "</td><td>" + esc(i.buyerState) + '</td><td class="r">' + money(i.taxable) + '</td><td class="r">' + money(Number(i.cgst) + Number(i.sgst) + Number(i.igst)) + '</td><td class="r">' + money(i.total) + '</td><td><span class="badge ' + (i.status === "cancelled" ? "cancelled" : "") + '">' + esc(i.status) + '</span></td><td class="noprint"><button data-v="' + esc(i.number) + '">View</button> <button data-r="' + esc(i.number) + '">Re-send</button> ' + (i.status !== "cancelled" ? '<button class="danger" data-c="' + esc(i.number) + '">Cancel</button>' : "") + "</td></tr>"; }).join("") + "</table>" +
        '<p class="muted">' + a.length + " invoice(s) · total of issued: ₹ " + money(sum(a.filter(live), "total")) + "</p>";
    }
    $("#fq").oninput = draw; $("#fm").onchange = draw; $("#fs").onchange = draw; draw();
    $("#reload").onclick = loadInv;
    $("#csv").onclick = function () { csv(filt()); };
    $("#tbl").onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.v) view(b.dataset.v);
      if (b.dataset.r) { b.disabled = true; call({ a: "admin.resend", number: b.dataset.r }).then(function () { b.textContent = "Sent ✓"; }).catch(function (x) { alert(x.message); b.disabled = false; }); }
      if (b.dataset.c) { var why = prompt("Cancel invoice " + b.dataset.c + "?\nThe number is kept (GST rules) and marked CANCELLED. If it was a course sale, the learner's access is removed.\n\nReason:"); if (!why) return; call({ a: "admin.cancel", number: b.dataset.c, reason: why }).then(loadInv).catch(function (x) { alert(x.message); }); }
    };
  }
  function view(num) {
    var i = INV.filter(function (x) { return x.number === num; })[0]; if (!i) return;
    var o = JSON.parse(JSON.stringify(i)); o.seller = { name: CFG.seller.name, address: CFG.seller.address, gstin: CFG.seller.gstin, state: CFG.seller.state, stateCode: CFG.seller.stateCode, email: PCB.cfg.seller.email, phone: PCB.cfg.seller.phone };
    var d = document.createElement("dialog"); d.innerHTML = '<div class="noprint" style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:8px"><button class="pri" id="pp">Print / PDF</button><button id="cl">Close</button></div>' + PCB.invoiceHtml(o);
    document.body.appendChild(d); d.showModal(); $("#cl", d).onclick = function () { d.close(); d.remove(); };
    $("#pp", d).onclick = function () { var w = window.open("", "_blank"); w.document.write('<html><head><title>' + esc(num) + '</title><link rel="stylesheet" href="/billing/billing.css"></head><body>' + PCB.invoiceHtml(o) + "<script>onload=function(){print()}<\/script></body></html>"); w.document.close(); };
  }
  function csv(a) {
    var rows = [["Invoice number", "Invoice date", "Type", "Status", "Buyer", "Buyer GSTIN", "B2B/B2C", "Place of supply", "State code", "SAC/HSN", "GST rate", "Taxable value", "CGST", "SGST", "IGST", "Invoice total", "Payment", "Reference", "Order ID", "Buyer e-mail"]];
    a.forEach(function (i) { i.items.forEach(function (it, k) { rows.push([i.number, i.date.slice(0, 10), i.type, i.status, i.buyerName, i.buyerGstin, i.buyerGstin ? "B2B" : "B2C", i.buyerState, i.buyerStateCode, it.sac, it.gst, it.value, it.cgst, it.sgst, it.igst, k ? "" : i.total, i.paymentMode, i.paymentRef, i.orderId, i.buyerEmail]); }); });
    var t = rows.map(function (r) { return r.map(function (v) { v = String(v == null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","); }).join("\r\n");
    var bl = new Blob(["﻿" + t], { type: "text/csv" }), l = document.createElement("a"); l.href = URL.createObjectURL(bl); l.download = "invoices-" + new Date().toISOString().slice(0, 10) + ".csv"; l.click();
  }

  /* -------------------------------------------------- new invoice */
  function form() {
    var st = Object.keys(CFG.states).sort(function (a, b) { return CFG.states[a].localeCompare(CFG.states[b]); }).map(function (c) { return '<option value="' + c + '"' + (c === CFG.seller.stateCode ? " selected" : "") + ">" + esc(CFG.states[c]) + " (" + c + ")</option>"; }).join("");
    $("#view").innerHTML = '<div class="card"><h2>New tax invoice</h2><p class="muted">For sales outside the website (workshops, college lab licences, kits, consulting). Course purchases on the website are invoiced automatically.</p>' +
      '<h3>Billed to</h3><div class="row"><div><label>Name / business name *</label><input id="bName"></div><div><label>Contact person</label><input id="bContact"></div><div><label>E-mail (invoice is sent here)</label><input id="bEmail" type="email"></div><div><label>Phone</label><input id="bPhone"></div></div>' +
      '<div class="row"><div style="grid-column:span 2"><label>Address *</label><input id="bAddr"></div><div><label>State / place of supply *</label><select id="bState">' + st + '</select></div><div><label>Buyer GSTIN (B2B, optional)</label><input id="bGstin" style="text-transform:uppercase" maxlength="15"></div></div>' +
      '<h3>Items</h3><label style="display:inline-flex;gap:6px;align-items:center;margin:4px 0"><input type="checkbox" id="incl" style="width:auto;min-height:0"> Rates I enter include GST</label><table class="items"><tr><th>Description of goods / service *</th><th>SAC/HSN</th><th>Qty</th><th>Unit</th><th>Rate (₹)</th><th>GST %</th><th class="r">Amount</th><th></th></tr><tbody id="items"></tbody></table><button id="addItem">+ Add item</button>' +
      '<div class="row"><div><label>Payment mode</label><select id="pMode"><option>UPI</option><option>Bank transfer</option><option>Cash</option><option>Cheque</option><option>Card</option><option>Online</option><option>Not yet paid</option></select></div><div><label>Payment reference (UTR / cheque no.)</label><input id="pRef"></div><div style="grid-column:span 2"><label>Notes (printed on invoice)</label><input id="notes" maxlength="300"></div></div>' +
      '<div id="tot" class="card" style="background:#faf7f0"></div><button class="pri" id="issue">Issue invoice and e-mail it</button> <span class="muted">A copy always goes to ' + esc(PCB.cfg.seller.email) + '.</span><p class="err" id="fErr"></p><div id="done"></div></div>';
    function row(it) {
      it = it || { desc: "", sac: CFG.sac, qty: 1, unit: "Nos", rate: "", gst: CFG.gstRate };
      var tr = document.createElement("tr");
      tr.innerHTML = '<td><input data-f="desc" value="' + esc(it.desc) + '"></td><td><input data-f="sac" value="' + esc(it.sac) + '" style="width:90px"></td><td><input data-f="qty" type="number" min="0" step="any" value="' + it.qty + '" style="width:70px"></td><td><input data-f="unit" value="' + esc(it.unit) + '" style="width:70px"></td><td><input data-f="rate" type="number" min="0" step="0.01" value="' + it.rate + '" style="width:110px"></td><td><select data-f="gst">' + [18, 5, 0, 40].map(function (g) { return "<option" + (g === it.gst ? " selected" : "") + ">" + g + "</option>"; }).join("") + '</select></td><td class="r" data-amt></td><td><button data-del>✕</button></td>';
      $("#items").appendChild(tr);
    }
    row(); $("#addItem").onclick = function () { row(); calc(); };
    $("#items").onclick = function (e) { if (e.target.dataset.del !== undefined && $$("#items tr").length > 1) { e.target.closest("tr").remove(); calc(); } };
    function items() {
      var incl = $("#incl").checked;
      return $$("#items tr").map(function (tr) { var g = function (f) { return $('[data-f="' + f + '"]', tr).value; }; var gst = +g("gst"), rate = +g("rate"); if (incl) rate = Math.round(rate / (1 + gst / 100) * 100) / 100; return { desc: g("desc").trim(), sac: g("sac").trim(), qty: +g("qty"), unit: g("unit").trim(), rate: rate, gst: gst, tr: tr }; });
    }
    function calc() {
      var intra = $("#bState").value === CFG.seller.stateCode, tx = 0, c = 0, s = 0, ig = 0;
      items().forEach(function (it) { var v = Math.round(it.qty * it.rate * 100) / 100, t = Math.round(v * it.gst) / 100; $("[data-amt]", it.tr).textContent = money(v); tx += v; if (intra) { var h = Math.round(t / 2 * 100) / 100; c += h; s += Math.round((t - h) * 100) / 100; } else ig += t; });
      $("#tot").innerHTML = "<table><tr><td>Taxable value</td><td class=\"r\">₹ " + money(tx) + "</td></tr>" + (intra ? '<tr><td>CGST</td><td class="r">₹ ' + money(c) + '</td></tr><tr><td>SGST</td><td class="r">₹ ' + money(s) + "</td></tr>" : '<tr><td>IGST</td><td class="r">₹ ' + money(ig) + "</td></tr>") + '<tr><th>Invoice total</th><th class="r">₹ ' + money(tx + c + s + ig) + "</th></tr></table><p class=\"muted\">" + (intra ? "Intra-state supply (" + esc(CFG.seller.state) + "): CGST + SGST" : "Inter-state supply: IGST") + "</p>";
    }
    $("#view").addEventListener("input", calc); $("#bState").onchange = calc; calc();
    $("#issue").onclick = function () {
      $("#fErr").textContent = "";
      var g = $("#bGstin").value.trim().toUpperCase(), sc = $("#bState").value;
      if (!$("#bName").value.trim() || !$("#bAddr").value.trim()) return $("#fErr").textContent = "Buyer name and address are required.";
      if (g && !GSTIN_RE.test(g)) return $("#fErr").textContent = "Buyer GSTIN is not valid.";
      if (g && g.slice(0, 2) !== sc) return $("#fErr").textContent = "GSTIN state code (" + g.slice(0, 2) + ") does not match the place of supply (" + sc + ").";
      var its = items().map(function (it) { return { desc: it.desc, sac: it.sac, qty: it.qty, unit: it.unit, rate: it.rate, gst: it.gst }; });
      if (its.some(function (it) { return !it.desc || !(it.qty > 0) || !(it.rate >= 0); })) return $("#fErr").textContent = "Every item needs a description, quantity and rate.";
      if (!confirm("Issue this invoice? Invoice numbers are permanent and consecutive; mistakes must be corrected by cancelling and re-issuing.")) return;
      var btn = $("#issue"); btn.disabled = true; btn.textContent = "Issuing…";
      call({ a: "admin.create", buyer: { name: $("#bName").value, contact: $("#bContact").value, email: $("#bEmail").value, phone: $("#bPhone").value, address: $("#bAddr").value, stateCode: sc, gstin: g }, items: its, paymentMode: $("#pMode").value, paymentRef: $("#pRef").value, notes: $("#notes").value })
        .then(function (j) { $("#done").innerHTML = '<p class="ok">Invoice ' + esc(j.invoice.number) + " issued for ₹ " + money(j.invoice.total) + " and e-mailed.</p>"; btn.textContent = "Issued"; return call({ a: "admin.list" }); })
        .then(function (j) { INV = j.invoices; })
        .catch(function (x) { $("#fErr").textContent = x.message; btn.disabled = false; btn.textContent = "Issue invoice and e-mail it"; });
    };
  }

  /* -------------------------------------------------- orders + learners */
  function orders() {
    $("#view").innerHTML = '<div class="card"><p>Loading…</p></div>';
    call({ a: "admin.orders" }).then(function (j) {
      $("#view").innerHTML = '<div class="card"><h2>Course orders</h2><table><tr><th>Order</th><th>Created</th><th>Learner</th><th>Level</th><th class="r">Amount</th><th>Status</th><th>PayU ID</th><th>Invoice</th></tr>' +
        j.orders.map(function (o) { return "<tr><td>" + esc(o.id) + "</td><td>" + esc(o.createdAt.slice(0, 16).replace("T", " ")) + "</td><td>" + esc(o.name) + '<br><span class="muted">' + esc(o.email) + "</span></td><td>" + esc(o.level) + '</td><td class="r">' + money(o.amount) + "</td><td>" + esc(o.status) + "</td><td>" + esc(o.payuId) + "</td><td>" + esc(o.invoice) + "</td></tr>"; }).join("") + "</table></div>";
    }).catch(function (e) { $("#view").innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
  }
  function learners() {
    $("#view").innerHTML = '<div class="card"><p>Loading…</p></div>';
    call({ a: "admin.learners" }).then(function (j) {
      $("#view").innerHTML = '<div class="card"><h2>Enrolments</h2><table><tr><th>Learner</th><th>Level</th><th>Since</th><th>Invoice</th><th>Status</th></tr>' + j.enrolments.map(function (e) { return "<tr><td>" + esc(e.name) + '<br><span class="muted">' + esc(e.email) + "</span></td><td>" + esc(e.level) + "</td><td>" + esc(e.enrolledAt.slice(0, 10)) + "</td><td>" + esc(e.invoice) + "</td><td>" + esc(e.status) + "</td></tr>"; }).join("") + "</table></div>" +
        '<div class="card"><h2>Certificates</h2><table><tr><th>ID</th><th>Name</th><th>Level</th><th>Score</th><th>Issued</th></tr>' + j.certificates.map(function (c) { return '<tr><td><a href="/pcb/certificate/?id=' + encodeURIComponent(c.id) + '" target="_blank">' + esc(c.id) + "</a></td><td>" + esc(c.name) + '<br><span class="muted">' + esc(c.email) + "</span></td><td>" + esc(c.level) + "</td><td>" + esc(c.score) + "%</td><td>" + esc(c.issuedAt.slice(0, 10)) + "</td></tr>"; }).join("") + "</table></div>";
    }).catch(function (e) { $("#view").innerHTML = '<p class="err">' + esc(e.message) + "</p>"; });
  }

  if (!PCB.cfg.api && !(/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && localStorage.getItem("pcbApi"))) { $("#signin").innerHTML = "<h1>Billing software</h1><p>The backend is not connected yet: deploy the Apps Script web app and set API_URL in site_config.py, then run build.py.</p>"; return; }
  PCB.needAuth($("#signin"), start, "Sign in with an authorised Google account.");
})();
