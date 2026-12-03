/* VIN UGC NET Electronic Science course engine (adapted from the VIN GATE course engine).
   UGC NET marking: every question 2 marks, no negative marking, 1.2 minutes per question.
   Module pages carry window.CM (module context); hub/subject pages carry window.CSUB / window.CALL.
   Progress lives in localStorage under KEY (browser-only, no account needed). */
(function () {
  'use strict';
  var KEY = 'vinUgcCourse1', LET = ['A', 'B', 'C', 'D'], PASS = 60;
  var STEPS = [['goals', 'Goals', 'What you will learn'], ['theory', 'Theory', 'Read the lessons'], ['viz', 'Visualize', 'Play with the concept'], ['ex', 'Examples', 'Worked step by step'], ['prac', 'Practice', 'Instant feedback'], ['test', 'Test', 'Graded module test']];
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- storage ---------- */
  function load() { try { var o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && o.mods) return o; } catch (e) {} return { v: 1, mods: {}, last: null }; }
  var S = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function mod(k) { return S.mods[k] || (S.mods[k] = { st: {}, th: [], ex: [], pr: {}, tests: [] }); }
  window.VINCOURSE = { load: load, key: KEY, pass: PASS };

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  function grade(p) { return p >= 90 ? 'A+' : p >= 80 ? 'A' : p >= 70 ? 'B' : p >= 60 ? 'C' : p >= 40 ? 'D' : 'F'; }
  function gradeWord(g) { return { 'A+': 'Outstanding', A: 'Excellent', B: 'Very good', C: 'Pass', D: 'Needs work', F: 'Not yet' }[g]; }
  function fmtT(sec) { sec = Math.max(0, Math.round(sec)); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function rnd(seed) { var s = seed >>> 0 || 7; return function () { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  function shuffle(a, r) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor((r || Math.random)() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function math(el, notes) {
    if (!window.renderMathInElement) return;
    var d = notes ? [{ left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }] : [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }, { left: '\\(', right: '\\)', display: false }];
    try { renderMathInElement(el, { delimiters: d, throwOnError: false, strict: false }); } catch (e) {}
  }
  var scriptCache = {};
  function loadBank(url) {
    if (scriptCache[url]) return scriptCache[url];
    scriptCache[url] = new Promise(function (res, rej) {
      var prev = window.MOCK; window.MOCK = null; var s = document.createElement('script'); s.src = url;
      s.onload = function () { var m = window.MOCK; window.MOCK = prev; if (m && m.qs) m.qs.forEach(function (q) { if (q.gm == null) { q.gm = q.m; q.m = 2; } }); m ? res(m) : rej(new Error('empty bank')); };
      s.onerror = function () { window.MOCK = prev; rej(new Error('bank not found')); }; document.head.appendChild(s);
    });
    return scriptCache[url];
  }
  /* load banks strictly one after another (each sets the same global) */
  function loadBanks(urls) { var out = [], p = Promise.resolve(); urls.forEach(function (u) { p = p.then(function () { return loadBank(u).then(function (m) { out.push(m); }); }); }); return p.then(function () { return out; }); }
  function scrollToEl(el) { /* keep the target below the sticky header + step bar */
    var hdr = document.querySelector('header'), stp = document.getElementById('steps'), off = (hdr ? hdr.offsetHeight : 64) + (stp && getComputedStyle(stp).position === 'sticky' ? stp.offsetHeight : 0) + 12;
    var y = el.getBoundingClientRect().top + window.pageYOffset - off; if (Math.abs(window.pageYOffset - y) > 4) window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }
  function negOf(q) { return 0; }

  function qHTML(q, i, opt) {
    opt = opt || {};
    var h = '<div class="cq" data-i="' + i + '"><div class="cq-h"><b>Q' + (i + 1) + '</b><span class="tag">' + q.m + ' mark' + (q.m > 1 ? 's' : '') + '</span>' + (opt.topic !== false ? '<span class="tag tg">' + esc(q.t) + '</span>' : '') + '</div><div class="qtext">' + q.q + '</div>' + (q.f ? '<div class="figbox">' + q.f + '</div>' : '') + '<div class="cq-o">';
    q.o.forEach(function (o, k) { h += '<button type="button" class="opt" data-k="' + k + '"><b>' + LET[k] + '</b><span>' + o + '</span></button>'; });
    return h + '</div><div class="cq-fb"></div></div>';
  }

  /* ======================================================================
     MODULE PAGE
     ====================================================================== */
  function modulePage() {
    var CM = window.CM, K = CM.s + '-' + CM.n, st = mod(K), stage = $('#stage'), goalsHTML = stage.innerHTML, bankP = null;
    S.last = K; st.seen = Date.now(); save();
    function bank() { return bankP || (bankP = loadBank(CM.bank)); }
    function done(step) { if (!st.st[step]) { st.st[step] = Date.now(); save(); } drawSteps(); }
    var stepsEl = $('#steps');
    function cur() { var h = (location.hash || '').slice(1); return STEPS.some(function (s) { return s[0] === h; }) ? h : 'goals'; }
    function drawSteps() {
      var c = cur(), n = STEPS.filter(function (s) { return st.st[s[0]]; }).length;
      stepsEl.innerHTML = '<div class="sbar"><span style="width:' + Math.round(n / STEPS.length * 100) + '%"></span></div><ol>' + STEPS.map(function (s, i) {
        return '<li class="' + (s[0] === c ? 'on ' : '') + (st.st[s[0]] ? 'ok' : '') + '"><a href="#' + s[0] + '"><i>' + (st.st[s[0]] ? '✓' : i + 1) + '</i><b>' + s[1] + '</b><small>' + s[2] + '</small></a></li>';
      }).join('') + '</ol>';
    }
    function nextBtn(step, label) { var i = STEPS.findIndex(function (s) { return s[0] === step; }), nx = STEPS[i + 1]; return nx ? '<div class="cnav"><a class="btn btn-p" href="#' + nx[0] + '">' + (label || 'Continue to step ' + (i + 2) + ': ' + nx[1]) + ' →</a></div>' : ''; }
    function route() {
      var c = cur(); drawSteps(); scrollToEl(stage);
      ({ goals: goals, theory: theory, viz: viz, ex: examples, prac: practice, test: test })[c]();
    }
    window.addEventListener('hashchange', route);

    /* ---- step 1: goals ---- */
    function goals() {
      stage.innerHTML = goalsHTML;
      var b = st.best != null ? '<p class="best">Your best test score: <b>' + st.best.toFixed(1) + '% (' + grade(st.best) + ')</b>' + (st.passed ? ' · module completed ✓' : '') + '</p>' : '';
      stage.insertAdjacentHTML('beforeend', b + '<div class="cnav"><button class="btn btn-p" id="gStart">I know what to aim for, start the theory →</button></div>');
      $('#gStart').onclick = function () { done('goals'); location.hash = 'theory'; };
      math(stage, true);
    }

    /* ---- step 2: theory, fetched from the notes chapter, one lesson at a time ---- */
    var lessons = null, BOOK = $$('#cbook .bstep').map(function (x) { return { t: x.getAttribute('data-t'), h: x.innerHTML }; });
    function tabs(on) { return BOOK.length ? '<div class="vtabs ttabs"><button type="button" class="vt' + (on === 'g' ? ' on' : '') + '" data-m="g">📘 Step-by-step guide (' + (st.bk || []).length + '/' + BOOK.length + ')</button><button type="button" class="vt' + (on === 'n' ? ' on' : '') + '" data-m="n">📖 Chapter lessons from the notes (deeper reading)</button></div>' : ''; }
    function wireTabs() { $$('.ttabs .vt', stage).forEach(function (b) { b.onclick = function () { st.thMode = b.dataset.m; save(); theory(); }; }); }
    function theory() { if (BOOK.length && st.thMode !== 'n') guide(); else notesTheory(); }
    /* the module's own book-style guide: one numbered step per page */
    function guide() {
      st.bk = st.bk || []; var i = Math.min(st.bkAt || 0, BOOK.length - 1);
      function show(fin) {
        if (fin) {
          stage.innerHTML = tabs('g') + '<div class="bdone"><h2>Guide complete ✓</h2><p>You have worked through all ' + BOOK.length + ' steps of this topic. Next, make the ideas concrete with the interactive model. For more depth and extra solved examples, open the chapter lessons from the notes (optional).</p><div class="cnav"><a class="btn btn-p" href="#viz">Continue to step 3: Visualize →</a><button class="btn" id="bNotes">Read the chapter lessons (optional)</button><button class="btn" id="bAgain">Review the guide again</button></div></div>';
          wireTabs(); $('#bNotes').onclick = function () { st.thMode = 'n'; save(); theory(); }; $('#bAgain').onclick = function () { i = 0; st.bkAt = 0; save(); show(); }; return;
        }
        stage.innerHTML = tabs('g') + '<div class="lessons"><aside class="lnav"><b>Guide steps (' + st.bk.length + '/' + BOOK.length + ' done)</b><ol>' + BOOK.map(function (l, k) { return '<li class="' + (k === i ? 'on ' : '') + (st.bk.indexOf(k) >= 0 ? 'ok' : '') + '"><a href="#theory" data-k="' + k + '">' + esc(l.t) + '</a></li>'; }).join('') + '</ol></aside><article class="lesson book"><div class="lhead">Step ' + (i + 1) + ' of ' + BOOK.length + '</div><h2>' + esc(BOOK[i].t) + '</h2>' + BOOK[i].h + '<div class="cnav">' + (i > 0 ? '<button class="btn" id="lPrev">← Previous step</button>' : '') + '<button class="btn btn-p" id="lOk">' + (i < BOOK.length - 1 ? 'Got it, next step →' : 'Got it, finish the guide ✓') + '</button></div></article></div>';
        wireTabs();
        $$('.lnav a[data-k]', stage).forEach(function (a) { a.onclick = function (e) { e.preventDefault(); i = +a.dataset.k; st.bkAt = i; save(); show(); top(); }; });
        if ($('#lPrev')) $('#lPrev').onclick = function () { i--; st.bkAt = i; save(); show(); top(); };
        $('#lOk').onclick = function () { if (st.bk.indexOf(i) < 0) st.bk.push(i); if (i < BOOK.length - 1) { i++; st.bkAt = i; save(); show(); top(); } else { save(); done('theory'); show(true); top(); } };
        $$('.bx.ex .exa', stage).forEach(function (a) { var b = document.createElement('button'); b.type = 'button'; b.className = 'btn reveal'; b.textContent = 'Try it first, then show the solution'; a.style.display = 'none'; a.parentNode.insertBefore(b, a); b.onclick = function () { a.style.display = ''; b.remove(); }; });
        math(stage, true);
      }
      function top() { var a = $('.lesson') || $('.bdone'); if (a) scrollToEl(a); }
      show();
    }
    function notesTheory() {
      stage.innerHTML = '<p class="muted">Loading the lessons…</p>';
      var p = lessons ? Promise.resolve(lessons) : fetch(CM.notes).then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (t) {
        var doc = new DOMParser().parseFromString(t, 'text/html'), main = doc.querySelector('main.nt') || doc.body, base = CM.notes.replace(/[^/]*$/, '');
        $$('.crumbs,.chlabel,h1,.ctoc,.pager,script,ins', main).forEach(function (e) { e.remove(); });
        $$('img', main).forEach(function (im) { var s = im.getAttribute('src'); if (s && !/^(https?:|\/|data:)/.test(s)) im.setAttribute('src', base + s); im.setAttribute('loading', 'lazy'); });
        var L = [], curL = { t: 'Introduction', h: '' };
        Array.prototype.slice.call(main.childNodes).forEach(function (n) {
          if (n.nodeType === 1 && n.tagName === 'H2') { if (curL.h.trim()) L.push(curL); curL = { t: n.textContent.trim(), h: '' }; }
          else curL.h += n.nodeType === 1 ? n.outerHTML : (n.textContent.trim() ? '<p>' + esc(n.textContent) + '</p>' : '');
        });
        if (curL.h.trim()) L.push(curL);
        return (lessons = L);
      });
      p.then(function (L) {
        var i = Math.min(st.thAt || 0, L.length - 1);
        function show() {
          var read = st.th.length;
          stage.innerHTML = tabs('n') + '<div class="lessons"><aside class="lnav"><b>Lessons (' + read + '/' + L.length + ' understood)</b><ol>' + L.map(function (l, k) { return '<li class="' + (k === i ? 'on ' : '') + (st.th.indexOf(k) >= 0 ? 'ok' : '') + '"><a href="#theory" data-k="' + k + '">' + esc(l.t) + '</a></li>'; }).join('') + '</ol><a class="small" href="' + CM.notes + '" target="_blank" rel="noopener">Open the full chapter in notes ↗</a></aside><article class="lesson"><div class="lhead">Lesson ' + (i + 1) + ' of ' + L.length + '</div><h2>' + esc(L[i].t) + '</h2>' + L[i].h + '<div class="cnav">' + (i > 0 ? '<button class="btn" id="lPrev">← Previous lesson</button>' : '') + '<button class="btn btn-p" id="lOk">' + (i < L.length - 1 ? 'Understood, next lesson →' : 'Understood, finish theory ✓') + '</button></div></article></div>';
          $$('.ans', stage).forEach(function (a) { var b = document.createElement('button'); b.type = 'button'; b.className = 'btn reveal'; b.textContent = 'Try it yourself first, then show the answer'; a.style.display = 'none'; a.parentNode.insertBefore(b, a); b.onclick = function () { a.style.display = ''; b.remove(); }; });
          wireTabs();
          $$('.lnav a[data-k]', stage).forEach(function (a) { a.onclick = function (e) { e.preventDefault(); i = +a.dataset.k; st.thAt = i; save(); show(); top(); }; });
          if ($('#lPrev')) $('#lPrev').onclick = function () { i--; st.thAt = i; save(); show(); top(); };
          $('#lOk').onclick = function () { if (st.th.indexOf(i) < 0) st.th.push(i); if (i < L.length - 1) { i++; st.thAt = i; save(); show(); top(); } else { save(); done('theory'); location.hash = 'viz'; } if (st.th.length >= L.length) done('theory'); };
          math(stage, true);
        }
        function top() { var a = $('.lesson'); if (a) scrollToEl(a); }
        show();
      }).catch(function () { stage.innerHTML = '<p class="bad">Could not load the lessons. <a href="' + CM.notes + '">Read the chapter here</a>.</p>' + nextBtn('theory'); });
    }

    /* ---- step 3: visualizations ---- */
    function viz() {
      var ids = CM.viz.filter(function (v) { return window.VZ && VZ.reg[v]; });
      if (!ids.length) { stage.innerHTML = '<p>No interactive model for this module yet; go straight to the worked examples.</p>' + nextBtn('viz'); done('viz'); return; }
      var used = {}; st.vz = st.vz || {};
      stage.innerHTML = '<p class="lead2">Change the controls and watch what happens. Each model is live: the numbers below the graph are recomputed from the same formulas you just read. Work through the <b>Try this</b> tasks, then mark the step complete.</p>' + (ids.length > 1 ? '<div class="vtabs">' + ids.map(function (v, k) { return '<button type="button" class="vt' + (k ? '' : ' on') + '" data-v="' + v + '">' + (k + 1) + '. ' + esc(VZ.reg[v].title.split(':')[0]) + '</button>'; }).join('') + '</div>' : '') + '<div id="vhost"></div><div class="cnav"><button class="btn btn-p" id="vDone">I explored the model' + (ids.length > 1 ? 's' : '') + ', mark complete →</button></div>';
      var host = $('#vhost');
      VZ.onUse = function (id) { used[id] = 1; st.vz[id] = 1; };
      function show(v) { VZ.mount(host, v); math(host, true); $$('.vt', stage).forEach(function (b) { b.classList.toggle('on', b.dataset.v === v); }); }
      $$('.vt', stage).forEach(function (b) { b.onclick = function () { show(b.dataset.v); }; });
      show(ids[0]);
      $('#vDone').onclick = function () { save(); done('viz'); location.hash = 'ex'; };
    }

    /* ---- step 4: worked examples, solution revealed one step at a time ---- */
    function examples() {
      stage.innerHTML = '<p class="muted">Loading examples…</p>';
      bank().then(function (B) {
        var r = rnd(hash(K + 'ex')), byT = {}; B.qs.forEach(function (q, i) { (byT[q.t] = byT[q.t] || []).push(i); });
        var topics = shuffle(Object.keys(byT), r), pick = [];
        topics.forEach(function (t) { if (pick.length < 4) { var c = byT[t].filter(function (i) { return B.qs[i].gm === 2; }); var arr = c.length ? c : byT[t]; pick.push(arr[Math.floor(r() * arr.length)]); } });
        st.exSet = pick; save();
        stage.innerHTML = '<p class="lead2">Four exam-style problems, one from each concept. <b>Attempt each one first</b> by choosing an option, then reveal the solution one step at a time. Before each step, predict what it will say.</p>' + pick.map(function (qi, k) { return '<section class="wex" data-q="' + qi + '"><h3>Example ' + (k + 1) + ' <small>' + esc(B.qs[qi].t) + '</small></h3>' + qHTML(B.qs[qi], k, { topic: false }) + '<div class="steps-sol"></div><div class="cnav"><button type="button" class="btn nstep">Show step 1</button></div></section>'; }).join('') + nextBtn('ex');
        $$('.wex', stage).forEach(function (sec) {
          var q = B.qs[+sec.dataset.q], parts = q.s.split(/<br\s*\/?>/i).filter(function (x) { return x.replace(/<[^>]*>/g, '').trim(); }), shown = 0, box = $('.steps-sol', sec), btn = $('.nstep', sec);
          $$('.opt', sec).forEach(function (o) { o.onclick = function () { if (sec.dataset.ans) return; sec.dataset.ans = o.dataset.k; var ok = +o.dataset.k === q.a; o.classList.add(ok ? 'ok' : 'no'); $('.cq-fb', sec).innerHTML = ok ? '<b class="good">Correct.</b> Now check whether your method matches the steps below.' : '<b class="bad">Not quite.</b> Reveal the steps to find where your approach diverged.'; }; });
          btn.onclick = function () {
            if (shown < parts.length) { box.insertAdjacentHTML('beforeend', '<div class="sstep"><i>' + (shown + 1) + '</i><div>' + parts[shown] + '</div></div>'); math(box.lastChild); shown++; }
            if (shown >= parts.length) { btn.textContent = 'Answer: (' + LET[q.a] + ')'; btn.disabled = true; $$('.opt', sec).forEach(function (o) { if (+o.dataset.k === q.a) o.classList.add('ok'); }); if (st.ex.indexOf(+sec.dataset.q) < 0) st.ex.push(+sec.dataset.q); save(); if (pick.every(function (p) { return st.ex.indexOf(p) >= 0; })) done('ex'); }
            else btn.textContent = 'Show step ' + (shown + 1) + ' of ' + parts.length;
          };
        });
        math(stage);
      }).catch(fail);
    }

    /* ---- step 5: practice by concept with instant feedback ---- */
    function practice() {
      stage.innerHTML = '<p class="muted">Loading the question bank…</p>';
      bank().then(function (B) {
        var topics = []; B.qs.forEach(function (q) { if (topics.indexOf(q.t) < 0) topics.push(q.t); });
        var sel = st.prT || '__all', queue = [], cq = null, streak = 0;
        function stats(t) { var a = st.pr[t] || [0, 0]; return a; }
        function total() { var a = 0, c = 0; Object.keys(st.pr).forEach(function (t) { a += st.pr[t][0]; c += st.pr[t][1]; }); return [a, c]; }
        function refill() { var pool = []; B.qs.forEach(function (q, i) { if (sel === '__all' || q.t === sel) pool.push(i); }); var seen = st.prSeen || []; var fresh = pool.filter(function (i) { return seen.indexOf(i) < 0; }); queue = shuffle(fresh.length >= 3 ? fresh : pool); }
        function chips() {
          var T = total();
          return '<div class="pr-top"><div><b>Practice: ' + T[0] + ' answered, ' + (T[0] ? Math.round(T[1] / T[0] * 100) : 0) + '% correct</b> · step completes after 10 answers · current streak ' + streak + '</div></div><div class="chips"><button type="button" class="chip' + (sel === '__all' ? ' on' : '') + '" data-t="__all">All concepts (mixed)</button>' + topics.map(function (t) { var a = stats(t), pc = a[0] ? Math.round(a[1] / a[0] * 100) : null, lvl = a[0] >= 3 ? (pc >= 80 ? 'm3' : pc >= 50 ? 'm2' : 'm1') : 'm0'; return '<button type="button" class="chip ' + lvl + (sel === t ? ' on' : '') + '" data-t="' + esc(t) + '">' + esc(t) + '<small>' + (a[0] ? a[1] + '/' + a[0] : 'new') + '</small></button>'; }).join('') + '</div><p class="legend"><span class="chip m3">mastered ≥ 80%</span> <span class="chip m2">developing</span> <span class="chip m1">weak, below 50%</span> <span class="chip m0">not tried</span></p>';
        }
        function next() {
          if (!queue.length) refill(); var qi = queue.shift(); cq = qi; var q = B.qs[qi];
          stage.innerHTML = chips() + '<div class="pr-q">' + qHTML(q, 0) + '<div class="cnav"><button class="btn" id="pSkip">Skip</button><button class="btn btn-p" id="pNext" style="display:none">Next question →</button></div></div>' + (st.st.prac ? nextBtn('prac', 'Go to the module test') : '');
          $$('.chip[data-t]', stage).forEach(function (c) { c.onclick = function () { sel = c.dataset.t; st.prT = sel; save(); refill(); next(); }; });
          var box = $('.pr-q', stage);
          $$('.opt', box).forEach(function (o) { o.onclick = function () {
            if (box.dataset.done) return; box.dataset.done = 1; var ok = +o.dataset.k === q.a, a = st.pr[q.t] || (st.pr[q.t] = [0, 0]); a[0]++; if (ok) a[1]++; streak = ok ? streak + 1 : 0;
            st.prSeen = (st.prSeen || []).concat([qi]).slice(-120); save();
            o.classList.add(ok ? 'ok' : 'no'); $$('.opt', box).forEach(function (x) { if (+x.dataset.k === q.a) x.classList.add('ok'); x.disabled = true; });
            $('.cq-fb', box).innerHTML = '<div class="sol ' + (ok ? 'good' : 'badb') + '"><h4>' + (ok ? '✓ Correct' : '✗ Incorrect: the answer is (' + LET[q.a] + ')') + '</h4>' + q.s + '</div>'; math($('.cq-fb', box));
            $('#pSkip').style.display = 'none'; $('#pNext').style.display = '';
            if (total()[0] >= 10 && !st.st.prac) { done('prac'); $('.cnav', box).insertAdjacentHTML('afterend', '<p class="good">Practice step complete. Keep going to master every concept, or take the module test.</p>' + nextBtn('prac', 'Go to the module test')); }
            var pt = $('.pr-top', stage); if (pt) pt.outerHTML = chips().split('</div><div class="chips">')[0] + '</div>';
          }; });
          $('#pSkip').onclick = next; $('#pNext').onclick = next; math(stage);
        }
        refill(); next();
      }).catch(fail);
    }

    /* ---- step 6: graded module test ---- */
    function test() {
      stage.innerHTML = '<p class="muted">Preparing your test…</p>';
      bank().then(function (B) {
        var saved = st.cur;
        if (saved && saved.qs && !saved.done) return runTest(B, saved);
        var last = st.tests[st.tests.length - 1];
        stage.innerHTML = '<div class="tstart"><h2>Module test: ' + esc(CM.title) + '</h2><div class="stats"><div class="stat"><b>15</b><span>questions</span></div><div class="stat"><b>30</b><span>marks (2 per question)</span></div><div class="stat"><b>' + PASS + '%</b><span>pass mark</span></div><div class="stat"><b>' + (st.best != null ? st.best.toFixed(1) + '%' : '—') + '</b><span>your best</span></div></div><ul class="rules"><li>15 questions drawn across every concept of this module; a fresh set each attempt.</li><li>UGC NET marking: +2 for every correct answer, <b>no negative marking</b>, so attempt every question.</li><li>Timer: 1.2 minutes per question (the UGC NET pace: 150 questions in 180 minutes). The test auto-submits when time runs out.</li><li>After submitting you get your score, grade, concept-wise analysis and full solutions.</li><li>Score ' + PASS + '% or more to complete the module.</li></ul><div class="cnav"><button class="btn btn-p" id="tGo">Start the test</button></div>' + (st.tests.length ? historyHTML() : '') + '</div>';
        $('#tGo').onclick = function () {
          var r = Math.random, byT = {}; B.qs.forEach(function (q, i) { (byT[q.t] = byT[q.t] || []).push(i); });
          var T = shuffle(Object.keys(byT)), lists = T.map(function (t) { return shuffle(byT[t]); }), pick = [], k = 0;
          while (pick.length < Math.min(15, B.qs.length)) { var L = lists[k % lists.length]; if (L.length) pick.push(L.shift()); k++; if (k > 2000) break; }
          pick = shuffle(pick, r); var marks = pick.reduce(function (s, i) { return s + B.qs[i].m; }, 0);
          st.cur = { qs: pick, ans: pick.map(function () { return null; }), rev: pick.map(function () { return 0; }), at: 0, left: pick.length * 72, dur: pick.length * 72, t0: Date.now() }; save(); runTest(B, st.cur);
        };
        void last;
      }).catch(fail);
    }
    function historyHTML() { return '<h3>Your attempts</h3><table class="vz-tab"><tr><th>#</th><th>date</th><th>score</th><th>%</th><th>grade</th><th>time</th></tr>' + st.tests.map(function (t, i) { return '<tr><td>' + (i + 1) + '</td><td>' + new Date(t.d).toLocaleDateString() + '</td><td>' + t.sc.toFixed(2) + ' / ' + t.mx + '</td><td>' + t.pc.toFixed(1) + '</td><td><b class="g' + t.g.replace('+', 'p') + '">' + t.g + '</b></td><td>' + fmtT(t.time) + '</td></tr>'; }).reverse().join('') + '</table>'; }
    var tick = null;
    function runTest(B, T) {
      var qs = T.qs.map(function (i) { return B.qs[i]; });
      function draw() {
        var i = T.at, q = qs[i];
        stage.innerHTML = '<div class="texam"><div class="tmain"><div class="thead"><span>Question ' + (i + 1) + ' of ' + qs.length + '</span><span class="timer" id="tTime">' + fmtT(T.left) + '</span></div>' + qHTML(q, i, { topic: false }) + '<div class="cnav"><button class="btn" id="tPrev"' + (i ? '' : ' disabled') + '>← Previous</button><button class="btn" id="tClr">Clear answer</button><button class="btn" id="tRev">' + (T.rev[i] ? 'Unmark review' : 'Mark for review') + '</button><button class="btn btn-p" id="tNext">' + (i < qs.length - 1 ? 'Save & next →' : 'Review & submit') + '</button></div></div><aside class="tpal"><b>Question palette</b><div class="pal">' + qs.map(function (_, k) { return '<button type="button" class="pq' + (T.ans[k] != null ? ' a' : '') + (T.rev[k] ? ' r' : '') + (k === i ? ' c' : '') + '" data-k="' + k + '">' + (k + 1) + '</button>'; }).join('') + '</div><p class="small"><span class="pq a">·</span> answered <span class="pq r">·</span> marked for review</p><button class="btn btn-p" id="tSub">Submit test</button></aside></div>';
        if (T.ans[i] != null) $$('.opt', stage)[T.ans[i]].classList.add('sel');
        $$('.opt', stage).forEach(function (o) { o.onclick = function () { T.ans[i] = +o.dataset.k; $$('.opt', stage).forEach(function (x) { x.classList.toggle('sel', x === o); }); save(); $$('.pq', stage)[i].classList.add('a'); }; });
        $('#tPrev').onclick = function () { T.at--; save(); draw(); };
        $('#tNext').onclick = function () { if (i < qs.length - 1) { T.at++; save(); draw(); } else confirmSubmit(); };
        $('#tClr').onclick = function () { T.ans[i] = null; save(); draw(); };
        $('#tRev').onclick = function () { T.rev[i] = T.rev[i] ? 0 : 1; save(); draw(); };
        $('#tSub').onclick = confirmSubmit;
        $$('.pal .pq', stage).forEach(function (b) { b.onclick = function () { T.at = +b.dataset.k; save(); draw(); }; });
        math(stage);
      }
      function confirmSubmit() { var un = T.ans.filter(function (a) { return a == null; }).length; if (window.confirm('Submit the test now?' + (un ? '\n' + un + ' question(s) unanswered.' : ''))) finish(); }
      function finish() {
        clearInterval(tick); tick = null; var sc = 0, mx = 0, cor = 0, wr = 0, byT = {};
        qs.forEach(function (q, k) { mx += q.m; var a = T.ans[k], t = byT[q.t] || (byT[q.t] = { n: 0, c: 0, w: 0, sc: 0, mx: 0 }); t.n++; t.mx += q.m; if (a == null) return; if (a === q.a) { sc += q.m; cor++; t.c++; t.sc += q.m; } else { sc -= negOf(q); wr++; t.w++; t.sc -= negOf(q); } });
        var pc = Math.max(0, sc) / mx * 100, g = grade(pc), time = T.dur - T.left, rec = { d: Date.now(), sc: sc, mx: mx, pc: pc, g: g, time: time, cor: cor, wr: wr, n: qs.length };
        st.tests.push(rec); if (st.best == null || pc > st.best) st.best = pc; if (pc >= PASS) { st.passed = true; done('test'); }
        T.done = true; st.cur = null; save(); drawSteps(); result(B, T, qs, rec, byT);
      }
      function timer() { clearInterval(tick); tick = setInterval(function () { if (!document.body.contains(stage) || !$('#tTime')) { clearInterval(tick); return; } T.left--; if (T.left % 5 === 0) save(); var el = $('#tTime'); if (el) { el.textContent = fmtT(T.left); el.classList.toggle('low', T.left < 120); } if (T.left <= 0) { alert('Time is up. Your test is being submitted.'); finish(); } }, 1000); }
      window.addEventListener('hashchange', function h() { clearInterval(tick); window.removeEventListener('hashchange', h); });
      draw(); timer();
    }
    function result(B, T, qs, rec, byT) {
      var weak = Object.keys(byT).filter(function (t) { return byT[t].c / byT[t].n < 0.5; });
      var nm = CM.next ? '<a class="btn btn-p" href="' + CM.next + '">Next module: ' + esc(CM.nextTitle) + ' →</a>' : '<a class="btn btn-p" href="./">Back to the subject roadmap</a>';
      stage.innerHTML = '<div class="res"><div class="rhead"><div class="ring g' + rec.g.replace('+', 'p') + '"><b>' + rec.g + '</b><small>' + gradeWord(rec.g) + '</small></div><div><h2>' + rec.sc.toFixed(2) + ' / ' + rec.mx + ' marks · ' + rec.pc.toFixed(1) + '%</h2><p>' + rec.cor + ' correct · ' + rec.wr + ' wrong · ' + (rec.n - rec.cor - rec.wr) + ' unanswered · time used ' + fmtT(rec.time) + ' · accuracy ' + (rec.cor + rec.wr ? Math.round(rec.cor / (rec.cor + rec.wr) * 100) : 0) + '%</p><p>' + (rec.pc >= PASS ? '<b class="good">Module complete.</b> You cleared the ' + PASS + '% mark.' : '<b class="bad">Below the ' + PASS + '% pass mark.</b> Revise the weak concepts below and retake the test (you get a new set of questions).') + ' Negative marks lost: ' + (rec.cor * 0 + qs.reduce(function (s, q, k) { return s + (T.ans[k] != null && T.ans[k] !== q.a ? negOf(q) : 0); }, 0)).toFixed(2) + '.</p></div></div>' +
        '<h3>Concept-wise analysis</h3><table class="vz-tab"><tr><th>concept</th><th>questions</th><th>correct</th><th>wrong</th><th>marks</th><th>verdict</th></tr>' + Object.keys(byT).map(function (t) { var x = byT[t], r = x.c / x.n; return '<tr><td>' + esc(t) + '</td><td>' + x.n + '</td><td>' + x.c + '</td><td>' + x.w + '</td><td>' + x.sc.toFixed(2) + ' / ' + x.mx + '</td><td>' + (r >= 0.8 ? '<b class="good">strong</b>' : r >= 0.5 ? 'fair' : '<b class="bad">revise</b>') + '</td></tr>'; }).join('') + '</table>' +
        (weak.length ? '<p><b>Revise next:</b> ' + weak.map(function (t) { return '<a href="#prac" class="wk" data-t="' + esc(t) + '">' + esc(t) + '</a>'; }).join(' · ') + ' (opens targeted practice)</p>' : '') +
        '<div class="cnav"><button class="btn" id="rAgain">Retake with new questions</button>' + nm + '</div><h3>Review with full solutions</h3>' +
        qs.map(function (q, k) { var a = T.ans[k], cls = a == null ? 'un' : a === q.a ? 'ok' : 'no'; return '<details class="rv ' + cls + '"' + (cls === 'no' ? ' open' : '') + '><summary><b>Q' + (k + 1) + '</b> ' + (cls === 'ok' ? '✓ +' + q.m : cls === 'no' ? '✗ −' + negOf(q).toFixed(2) : '— 0') + ' <span class="tag">' + esc(q.t) + '</span></summary>' + qHTML(q, k, { topic: false }) + '<div class="sol"><h4>Your answer: ' + (a == null ? 'not answered' : LET[a]) + ' · Correct: ' + LET[q.a] + '</h4>' + q.s + '</div></details>'; }).join('') + historyHTML() + '</div>';
      $$('.rv', stage).forEach(function (d, k) { var q = qs[k]; $$('.opt', d).forEach(function (o) { o.disabled = true; if (+o.dataset.k === q.a) o.classList.add('ok'); else if (+o.dataset.k === T.ans[k]) o.classList.add('no'); }); });
      $$('.wk', stage).forEach(function (a) { a.onclick = function () { st.prT = a.dataset.t; save(); }; });
      $('#rAgain').onclick = function () { test(); };
      math(stage);
    }
    function fail() { stage.innerHTML = '<p class="bad">Could not load this module’s question bank. Check your connection and reload.</p>'; }

    drawSteps(); if (cur() !== 'goals') route(); else goals();
  }

  /* ======================================================================
     SUBJECT + HUB PAGES (progress dashboards)
     ====================================================================== */
  function modStatus(k) { var m = S.mods[k]; if (!m) return { n: 0, best: null, passed: false }; var n = STEPS.filter(function (s) { return m.st[s[0]]; }).length; return { n: n, best: m.best, passed: !!m.passed }; }
  function subjectPage() {
    var D = window.CSUB, done = 0, sum = 0, cnt = 0, nextK = null;
    $$('[data-mk]').forEach(function (el) {
      var k = el.dataset.mk, s = modStatus(k), badge = el.querySelector('.mst');
      if (s.passed) done++; if (s.best != null) { sum += s.best; cnt++; }
      if (!s.passed && !nextK) nextK = el;
      el.classList.toggle('done', s.passed); el.classList.toggle('prog', !s.passed && s.n > 0);
      if (badge) badge.innerHTML = s.passed ? '<b class="g' + grade(s.best).replace('+', 'p') + '">' + grade(s.best) + '</b> ' + s.best.toFixed(0) + '%' : s.n ? s.n + '/6 steps' + (s.best != null ? ' · best ' + s.best.toFixed(0) + '%' : '') : 'not started';
    });
    var tot = D.n, bar = $('#subProg');
    if (bar) bar.innerHTML = '<div class="sbar big"><span style="width:' + Math.round(done / tot * 100) + '%"></span></div><p><b>' + done + ' of ' + tot + '</b> modules completed' + (cnt ? ' · average best test score ' + (sum / cnt).toFixed(1) + '% (' + grade(sum / cnt) + ')' : '') + (nextK ? ' · <a class="btn btn-p" href="' + nextK.getAttribute('href') + '">' + (done || cnt ? 'Continue' : 'Start') + ': ' + esc(nextK.querySelector('h3').textContent) + ' →</a>' : ' · <b class="good">Subject complete!</b>') + '</p>';
    var gt = S.mods[D.s + '-grand']; if (gt && gt.best != null && $('#gtBest')) $('#gtBest').textContent = 'Your best: ' + gt.best.toFixed(1) + '% (' + grade(gt.best) + ')';
  }
  function hubPage() {
    var A = window.CALL, rows = '', allDone = 0, allN = 0, gs = [];
    A.forEach(function (sub) {
      var d = 0, sum = 0, c = 0; sub.m.forEach(function (n) { var s = modStatus(sub.s + '-' + n); if (s.passed) d++; if (s.best != null) { sum += s.best; c++; } });
      allDone += d; allN += sub.m.length; var avg = c ? sum / c : null; if (avg != null) gs.push(avg);
      var card = $('[data-sub="' + sub.s + '"]'); if (card) { var p = card.querySelector('.sprog'); if (p) p.innerHTML = '<div class="sbar"><span style="width:' + Math.round(d / sub.m.length * 100) + '%"></span></div><small>' + d + '/' + sub.m.length + ' modules' + (avg != null ? ' · avg ' + avg.toFixed(0) + '% (' + grade(avg) + ')' : '') + '</small>'; }
      var gt = S.mods[sub.s + '-grand'];
      rows += '<tr><td><a href="' + sub.u + '">' + esc(sub.t) + '</a></td><td>' + d + ' / ' + sub.m.length + '</td><td>' + (avg != null ? avg.toFixed(1) + '%' : '—') + '</td><td>' + (avg != null ? '<b class="g' + grade(avg).replace('+', 'p') + '">' + grade(avg) + '</b>' : '—') + '</td><td>' + (gt && gt.best != null ? gt.best.toFixed(1) + '% (' + grade(gt.best) + ')' : '—') + '</td></tr>';
    });
    var rc = $('#report'); if (rc) rc.innerHTML = '<div class="sbar big"><span style="width:' + Math.round(allDone / allN * 100) + '%"></span></div><p><b>' + allDone + ' of ' + allN + '</b> modules completed across the course.' + (gs.length ? ' Overall average of best scores: <b>' + (gs.reduce(function (a, b) { return a + b; }, 0) / gs.length).toFixed(1) + '%</b>.' : '') + '</p><table class="vz-tab"><tr><th>subject</th><th>modules done</th><th>average best test</th><th>grade</th><th>subject grand test</th></tr>' + rows + '</table>';
    var cont = $('#continue'); if (cont && S.last) { var parts = S.last.split('-'), sub = A.filter(function (x) { return x.s === parts[0]; })[0]; if (sub && parts[1] !== 'grand') { var n = +parts[1]; cont.innerHTML = '<a class="btn btn-p" href="' + sub.u + 'm' + (n < 10 ? '0' : '') + n + '.html">Continue where you left off: ' + esc(sub.t) + ', module ' + n + ' →</a>'; } }
    var ex = $('#pExport'), im = $('#pImport'), rs = $('#pReset');
    if (ex) ex.onclick = function () { var b = new Blob([JSON.stringify(S)], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'vin-ugc-net-course-progress.json'; a.click(); };
    if (im) im.onchange = function () { var fr = new FileReader(); fr.onload = function () { try { var o = JSON.parse(fr.result); if (!o.mods) throw 0; S = o; save(); location.reload(); } catch (e) { alert('That file is not a course progress file.'); } }; if (im.files[0]) fr.readAsText(im.files[0]); };
    if (rs) rs.onclick = function () { if (confirm('Erase all course progress stored in this browser? This cannot be undone.')) { localStorage.removeItem(KEY); location.reload(); } };
  }

  /* ======================================================================
     SUBJECT GRAND TEST (30 questions across all modules)
     ====================================================================== */
  function grandPage() {
    var G = window.CGRAND, K = G.s + '-grand', st = mod(K), stage = $('#stage');
    function start() {
      stage.innerHTML = '<div class="tstart"><div class="stats"><div class="stat"><b>30</b><span>questions</span></div><div class="stat"><b>' + G.mods.length + '</b><span>modules covered</span></div><div class="stat"><b>' + (st.best != null ? st.best.toFixed(1) + '%' : '—') + '</b><span>your best</span></div></div><ul class="rules"><li>One question from each of 30 randomly chosen modules of this unit (modules repeat if the unit has fewer than 30).</li><li>UGC NET marking: 2 marks each, no negative marking; 1.2 minutes per question; auto-submit at time-out.</li><li>Take it after finishing the unit, and again a week before the exam.</li></ul><div class="cnav"><button class="btn btn-p" id="gGo">Start the grand test</button></div></div>';
      $('#gGo').onclick = function () {
        stage.innerHTML = '<p class="muted">Loading questions from ' + G.mods.length + ' modules…</p>';
        var chosen = []; var pool = shuffle(G.mods); while (chosen.length < 30) chosen = chosen.concat(shuffle(pool)); chosen = chosen.slice(0, 30);
        var uniq = chosen.filter(function (v, i) { return chosen.indexOf(v) === i; });
        loadBanks(uniq.map(function (n) { return G.banks[n - 1]; })).then(function (banks) {
          var byN = {}; uniq.forEach(function (n, i) { byN[n] = banks[i]; }); var used = {}, qs = [];
          chosen.forEach(function (n) { var B = byN[n], i, tries = 0; do { i = Math.floor(Math.random() * B.qs.length); tries++; } while (used[n + ':' + i] && tries < 50); used[n + ':' + i] = 1; var q = B.qs[i]; qs.push(Object.assign({}, q, { t: B.title })); });
          runGrand(qs);
        }).catch(function () { stage.innerHTML = '<p class="bad">Could not load the question banks. Check your connection.</p>'; });
      };
    }
    function runGrand(qs) {
      var mx = qs.reduce(function (s, q) { return s + q.m; }, 0), T = { ans: qs.map(function () { return null; }), at: 0, left: qs.length * 72, dur: qs.length * 72 }, tick;
      function draw() {
        var i = T.at, q = qs[i];
        stage.innerHTML = '<div class="texam"><div class="tmain"><div class="thead"><span>Question ' + (i + 1) + ' of ' + qs.length + '</span><span class="timer" id="tTime">' + fmtT(T.left) + '</span></div>' + qHTML(q, i, { topic: false }) + '<div class="cnav"><button class="btn" id="tPrev"' + (i ? '' : ' disabled') + '>← Previous</button><button class="btn" id="tClr">Clear</button><button class="btn btn-p" id="tNext">' + (i < qs.length - 1 ? 'Save & next →' : 'Submit') + '</button></div></div><aside class="tpal"><b>Palette</b><div class="pal">' + qs.map(function (_, k) { return '<button type="button" class="pq' + (T.ans[k] != null ? ' a' : '') + (k === i ? ' c' : '') + '" data-k="' + k + '">' + (k + 1) + '</button>'; }).join('') + '</div><button class="btn btn-p" id="tSub">Submit test</button></aside></div>';
        if (T.ans[i] != null) $$('.opt', stage)[T.ans[i]].classList.add('sel');
        $$('.opt', stage).forEach(function (o) { o.onclick = function () { T.ans[i] = +o.dataset.k; $$('.opt', stage).forEach(function (x) { x.classList.toggle('sel', x === o); }); $$('.pq', stage)[i].classList.add('a'); }; });
        $('#tPrev').onclick = function () { T.at--; draw(); }; $('#tClr').onclick = function () { T.ans[i] = null; draw(); };
        $('#tNext').onclick = function () { if (i < qs.length - 1) { T.at++; draw(); } else sub(); }; $('#tSub').onclick = sub;
        $$('.pal .pq', stage).forEach(function (b) { b.onclick = function () { T.at = +b.dataset.k; draw(); }; }); math(stage);
      }
      function sub() { if (confirm('Submit the grand test?')) fin(); }
      function fin() {
        clearInterval(tick); var sc = 0, cor = 0, wr = 0, byT = {};
        qs.forEach(function (q, k) { var a = T.ans[k], t = byT[q.t] || (byT[q.t] = { n: 0, c: 0 }); t.n++; if (a == null) return; if (a === q.a) { sc += q.m; cor++; t.c++; } else { sc -= negOf(q); wr++; } });
        var pc = Math.max(0, sc) / mx * 100, g = grade(pc); st.tests.push({ d: Date.now(), sc: sc, mx: mx, pc: pc, g: g, time: T.dur - T.left }); if (st.best == null || pc > st.best) st.best = pc; save();
        stage.innerHTML = '<div class="res"><div class="rhead"><div class="ring g' + g.replace('+', 'p') + '"><b>' + g + '</b><small>' + gradeWord(g) + '</small></div><div><h2>' + sc.toFixed(2) + ' / ' + mx + ' · ' + pc.toFixed(1) + '%</h2><p>' + cor + ' correct · ' + wr + ' wrong · ' + (qs.length - cor - wr) + ' unanswered · time ' + fmtT(T.dur - T.left) + '</p></div></div><h3>Modules to revisit</h3><p>' + (Object.keys(byT).filter(function (t) { return byT[t].c < byT[t].n; }).map(esc).join(' · ') || 'None: every module question was answered correctly.') + '</p><div class="cnav"><button class="btn btn-p" id="gAgain">New grand test</button><a class="btn" href="./">Subject roadmap</a></div><h3>Solutions</h3>' + qs.map(function (q, k) { var a = T.ans[k], cls = a == null ? 'un' : a === q.a ? 'ok' : 'no'; return '<details class="rv ' + cls + '"' + (cls === 'no' ? ' open' : '') + '><summary><b>Q' + (k + 1) + '</b> ' + (cls === 'ok' ? '✓' : cls === 'no' ? '✗' : '—') + ' <span class="tag">' + esc(q.t) + '</span></summary>' + qHTML(q, k, { topic: false }) + '<div class="sol"><h4>Your answer: ' + (a == null ? '—' : LET[a]) + ' · Correct: ' + LET[q.a] + '</h4>' + q.s + '</div></details>'; }).join('') + '</div>';
        $$('.rv', stage).forEach(function (d, k) { $$('.opt', d).forEach(function (o) { o.disabled = true; if (+o.dataset.k === qs[k].a) o.classList.add('ok'); else if (+o.dataset.k === T.ans[k]) o.classList.add('no'); }); });
        $('#gAgain').onclick = start; math(stage);
      }
      draw(); tick = setInterval(function () { if (!$('#tTime')) { clearInterval(tick); return; } T.left--; $('#tTime').textContent = fmtT(T.left); if (T.left <= 0) { alert('Time is up.'); fin(); } }, 1000);
    }
    S.last = K; save(); start();
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (window.CM) modulePage(); else if (window.CGRAND) grandPage(); else if (window.CSUB) subjectPage(); else if (window.CALL) hubPage();
    var y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();
  });
})();
