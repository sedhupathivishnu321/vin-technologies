// Guided setup of YouTube channel sign-in for the site owner (#/youtube-setup). Google wants the owner
// to accept its terms and create the client ID by hand; this page opens the right Google page for each
// step, hands over the text to paste, checks the result, tests it, and switches it on for everyone.
import * as store from './store.js';
import * as yt from './youtube.js';
import { publishYtClient, hasAdminKey } from './admin.js';
import { $, $$, esc, ic, toast } from './util.js';

const HERE = location.href.split('#')[0].split('?')[0];
const REDIRECT = new URL('yt-auth.html', HERE).href;
const G = 'https://console.cloud.google.com/';

// What is wrong with a pasted "client ID" (empty text = nothing).
export function idProblem(s) {
  if (!s) return 'Paste the Client ID first.';
  if (/GOCSPX-/i.test(s)) return 'That is the Client secret. Keep it private and do not send it to anyone. Copy the other one, the Client ID.';
  if (/^AIza/.test(s)) return 'That is an API key. Copy the Client ID from the Clients page.';
  if (/@/.test(s)) return 'That is an email address. Copy the Client ID, which ends in .apps.googleusercontent.com.';
  return yt.validClientId(s) ? '' : 'A Client ID ends in .apps.googleusercontent.com. Copy it again with the copy icon on the Google page.';
}
// People often paste the whole line or the downloaded file: pick the ID out of it.
export const findId = (s) => { const m = /[\w-]{10,120}\.apps\.googleusercontent\.com/.exec(s || ''); return m ? m[0] : (s || '').trim(); };

export function ytSetup(v) {
  if (window.vinDesktop) {
    v.innerHTML = `<div class="page narrow"><h1>YouTube sign-in setup</h1><div class="card"><p>Please open this page in Chrome or Edge, because Google has to send you back to the website:</p><p><code>https://vintechnologies.co.in/study-room/app/#/youtube-setup</code></p></div></div>`;
    return;
  }
  const s = { step: 0, mail: '', id: '', ...store.u.get('ytSetup', {}) };
  let ch = null, live = yt.siteClientId(), busy = false, gone = false;
  const save = () => store.u.set('ytSetup', { step: s.step, mail: s.mail, id: s.id });
  // opens Google with the right account already chosen
  const url = (p) => G + p + (p.includes('?') ? '&' : '?') + (s.mail ? 'authuser=' + encodeURIComponent(s.mail) : '');
  const go = (p, label) => `<a class="btn primary" target="_blank" rel="noopener" href="${esc(url(p))}">${ic('globe')} ${label}</a>`;
  const copy = (label, text) => `<div class="ys-copy"><span><small>${label}</small><code>${esc(text)}</code></span><button class="btn sm" data-copy="${esc(text)}">${ic('copy')} Copy</button></div>`;
  const list = (...x) => `<ol class="ys-do">${x.map((t) => `<li>${t}</li>`).join('')}</ol>`;

  const STEPS = [
    ['Your Gmail', () => `<p>Which Gmail owns your YouTube channel? We use it only to open the right Google account and to fill in the text you copy. It stays on this device.</p>
      <label class="fld"><span>Gmail of your YouTube channel</span><input id="ys-mail" type="email" autocomplete="email" value="${esc(s.mail)}" placeholder="name@gmail.com"></label>
      <p class="fine">Not sure? Open <a href="https://www.youtube.com/account" target="_blank" rel="noopener">your YouTube account page</a>. It shows the Gmail at the top.</p>`],
    ['Create a project', () => go('projectcreate', 'Open Google: new project') + list('Paste the project name.', 'Click <b>Create</b> and wait a few seconds.', 'If Google asks you to accept its terms, tick the box first. No payment is needed.') + copy('Project name', 'VIN Study Room')],
    ['Turn on YouTube', () => go('apis/library/youtube.googleapis.com', 'Open Google: YouTube Data API') + list('Look at the top of the page: the project must be <b>VIN Study Room</b>. If not, click it and choose that one.', 'Click <b>Enable</b>.')],
    ['Describe the app', () => go('auth/overview', 'Open Google: app details') + list('Click <b>Get started</b>.', 'Paste the app name and choose your Gmail as support email.', 'Choose <b>External</b>.', 'Paste your Gmail as contact email, agree, and click <b>Create</b>.') + copy('App name', 'VIN Study Room') + copy('Your Gmail', s.mail)
      + `<hr><p><b>Then allow yourself to sign in:</b></p>` + go('auth/audience', 'Open Google: audience') + list('Under <b>Test users</b>, click <b>Add users</b>.', 'Paste your Gmail and save. Add the Gmail of anyone else who will go live on their own channel.') + `<p class="fine">Students who only join your rooms do not need to be added.</p>`],
    ['Create the ID', () => go('auth/clients/create', 'Open Google: create client') + list('Application type: <b>Web application</b>.', 'Under <b>Authorized JavaScript origins</b>, click <b>Add URI</b> and paste the first address.', 'Under <b>Authorized redirect URIs</b>, click <b>Add URI</b> and paste the second address.', 'Click <b>Create</b>. Google shows your <b>Client ID</b>: copy it.') + copy('1. JavaScript origin', location.origin) + copy('2. Redirect URI', REDIRECT)
      + `<label class="fld"><span>Paste the Client ID here</span><input id="ys-id" value="${esc(s.id)}" placeholder="1234-abc.apps.googleusercontent.com" autocomplete="off" spellcheck="false"></label><p class="fine">Do not paste the Client secret. It is not needed.</p>`],
    ['Test and switch on', () => `<p>Sign in once with <b>${esc(s.mail || 'your Gmail')}</b> to check that everything works. Nothing is posted to your channel.</p>
      <div class="ys-ok" ${ch ? '' : 'hidden'}>${ic('check')} It works. Connected to <b>${esc(ch ? ch.name : '')}</b></div>
      <div class="row wrap"><button class="btn ${ch ? '' : 'primary'}" id="ys-test">${ch ? 'Test again' : busy ? 'Open the sign-in window again' : 'Sign in with Google'}</button></div>
      ${busy ? '<p class="fine" role="status">Waiting for you to finish in the Google window…</p>' : ''}
      <details class="ys-help" ${busy ? 'open' : ''}><summary>What Google may show you</summary><ul>
        <li><b>“Google hasn’t verified this app”</b>: normal, it is your own app. Click <b>Continue</b>.</li>
        <li><b>Access blocked / error 403: access_denied</b>: your Gmail is missing under Test users. <button class="link" data-step="3">Go to step 4</button></li>
        <li><b>Error 400: redirect_uri_mismatch</b>: the second address was not pasted exactly. <button class="link" data-step="4">Go to step 5</button></li>
        <li><b>Error 401: invalid_client</b>: the Client ID is incomplete. <button class="link" data-step="4">Go to step 5</button></li>
        <li>You just changed something at Google? It can take a few minutes to work.</li></ul></details>
      ${ch ? `<hr>${live === s.id ? `<div class="ys-ok">${ic('check')} Sign-in is switched on for everyone. In a room, click <b>YouTube</b> to go live.</div>` : `<p><b>Last click: switch it on for everyone</b></p>
        <p class="fine">Needs your admin key file, <code>study-room-admin-key.json</code>. It stays on this computer.</p>
        ${hasAdminKey() ? '<button class="btn primary" id="ys-pub">Switch on for everyone</button>' : `<label class="btn primary">${ic('lock')} Choose the key file and switch on<input type="file" accept=".json,application/json" hidden id="ys-key"></label>`}
        <p class="fine">No key file here? Sign-in already works in this browser. Send the Client ID to the person who looks after the website:</p>${copy('Client ID', s.id)}`}` : ''}`],
  ];

  const leaveStep = () => { // returns what is missing
    if (s.step === 0) { s.mail = $('#ys-mail', v).value.trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.mail)) return 'Enter your Gmail address.'; }
    if (s.step === 4) { const id = findId($('#ys-id', v).value), p = idProblem(id); if (p) return p; if (id !== s.id) ch = null; s.id = id; }
    return '';
  };
  const draw = (msg = '') => {
    if (gone) return;
    const n = STEPS.length, [title, body] = STEPS[s.step];
    v.innerHTML = `<div class="page narrow ys"><h1>YouTube sign-in setup</h1>
      <p class="muted">You do this once, and it is free. Take your time: your progress is saved, so you can close this page and come back.</p>
      <ol class="ys-bar" aria-label="Steps">${STEPS.map(([t], i) => `<li class="${i < s.step ? 'done' : i === s.step ? 'now' : ''}"><button ${i > s.step ? 'disabled' : ''} data-step="${i}" title="${t}" aria-label="Step ${i + 1}: ${t}" ${i === s.step ? 'aria-current="step"' : ''}>${i < s.step ? ic('check') : i + 1}</button></li>`).join('')}</ol>
      <section class="card"><small class="muted">Step ${s.step + 1} of ${n}</small><h2>${title}</h2><div class="col ys-body">${body()}</div>
        <p class="err" id="ys-err" role="alert">${esc(msg)}</p>
        <div class="row">${s.step ? '<button class="btn" id="ys-back">Back</button>' : ''}<span class="grow"></span>${s.step < n - 1 ? `<button class="btn primary" id="ys-next">${s.step === 0 ? 'Start' : s.step === 4 ? 'Check and continue' : 'Done, next step'}</button>` : ''}</div></section>
      <p class="fine">Want to go live today? A <b>stream key</b> works without this setup: in a room, click <b>YouTube</b> → <b>Stream key</b>.</p></div>`;
    const jump = (i) => { s.step = i; save(); draw(); v.scrollTo && v.scrollTo(0, 0); };
    $$('[data-step]', v).forEach((b) => { b.onclick = () => jump(+b.dataset.step); });
    $$('[data-copy]', v).forEach((b) => { b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => { b.innerHTML = ic('check') + ' Copied'; setTimeout(() => { if (b.isConnected) b.innerHTML = ic('copy') + ' Copy'; }, 2000); }, () => toast('Select the text and press Ctrl+C.', 'warn')); });
    const back = $('#ys-back', v); if (back) back.onclick = () => jump(s.step - 1);
    const next = $('#ys-next', v); if (next) next.onclick = () => { const e = leaveStep(); if (e) { $('#ys-err', v).textContent = e; return; } jump(s.step + 1); };
    $$('#ys-mail,#ys-id', v).forEach((i) => { i.onkeydown = (e) => { if (e.key === 'Enter') next.click(); }; });
    const test = $('#ys-test', v);
    if (test) test.onclick = async () => {
      const run = ++attempt; busy = true; ch = null; const p = yt.signIn(s.id); draw();
      try { const c = await p; if (run !== attempt) return; ch = c; busy = false; if (!live) yt.setClientId(s.id); draw(); } catch (e) { if (run !== attempt) return; busy = false; draw(e.message || String(e)); }
    };
    const publish = async (file) => {
      try { await publishYtClient(s.id, file); live = s.id; draw(); toast('YouTube sign-in is on for everyone.', 'ok'); } catch (e) { $('#ys-err', v).textContent = e.message || String(e); }
    };
    const pub = $('#ys-pub', v); if (pub) pub.onclick = () => publish();
    const key = $('#ys-key', v); if (key) key.onchange = () => { if (key.files[0]) publish(key.files[0]); };
  };
  let attempt = 0;
  if (s.step >= STEPS.length || s.step < 0) s.step = 0;
  draw();
  return () => { gone = true; };
}
