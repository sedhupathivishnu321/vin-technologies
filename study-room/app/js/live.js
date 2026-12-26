// YouTube live: composites the room (compositor in recorder.js), encodes it with the browser's own
// H.264 + AAC encoders and sends it to YouTube from this computer. No server of ours is involved.
//  - website: a small Rust/WebAssembly packager (live.wasm) makes HLS segments, uploaded over HTTPS;
//  - desktop app: the Rust program publishes over RTMPS, which works with every YouTube stream key.
import * as store from './store.js';
import * as yt from './youtube.js';
import { Compositor } from './recorder.js';
import { TEST_INGEST } from './config.js';
import { $, $$, esc, ic, toast, modal, dur } from './util.js';

const QUALITY = {
  480: { w: 854, h: 480, br: 1200000, codecs: ['avc1.4D401F', 'avc1.42E01F'] },
  720: { w: 1280, h: 720, br: 2800000, codecs: ['avc1.4D401F', 'avc1.42E01F'] },
  1080: { w: 1920, h: 1080, br: 5000000, codecs: ['avc1.4D4028', 'avc1.42E028'] },
};
const FPS = 30, SR = 48000;
const native = () => !!(window.vinDesktop && window.vinDesktop.live);

// Accepts a bare key or a pasted server address that contains it.
export function cleanKey(s) {
  s = String(s || '').trim();
  const m = s.match(/[?&]cid=([^&]+)/) || s.match(/\/live2?\/([^/?#\s]+)/);
  const k = m ? m[1] : s;
  return /^[A-Za-z0-9_-]{8,80}$/.test(k) ? k : '';
}

async function videoConfig(q) {
  for (const codec of q.codecs) for (const hardwareAcceleration of ['no-preference', 'prefer-software']) {
    const c = { codec, width: q.w, height: q.h, bitrate: q.br, framerate: FPS, latencyMode: 'realtime', hardwareAcceleration, avc: { format: 'annexb' } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch (e) {}
  }
  return null;
}
const audioConfig = { codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: 2, bitrate: 128000, aac: { format: 'aac' } };
export async function supported() {
  if (typeof VideoEncoder !== 'function' || typeof AudioEncoder !== 'function' || typeof MediaStreamTrackProcessor !== 'function' || typeof WebAssembly !== 'object') return false;
  try { return !!(await videoConfig(QUALITY[720])) && (await AudioEncoder.isConfigSupported(audioConfig)).supported; } catch (e) { return false; }
}

// ---------------------------------------------------------------- website: HLS over HTTPS
class HlsSink {
  constructor(key) {
    this.base = TEST_INGEST || 'https://a.upload.youtube.com/http_upload_hls?cid=' + encodeURIComponent(key) + '&copy=0&file=';
    this.id = 'vsr' + Date.now().toString(36); // file names must be unique across restarts
    this.q = []; this.acked = 0; this.lost = 0; this.bytes = 0; this.fails = 0; this.state = 'connecting';
  }
  async open() {
    const r = await fetch(new URL('../live.wasm', import.meta.url));
    if (!r.ok) throw new Error('The streaming module could not be loaded.');
    this.x = (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports;
    this.x.hls_start(...this.give(new TextEncoder().encode(this.id)));
  }
  give(u8) { const p = this.x.buf_alloc(u8.length); new Uint8Array(this.x.memory.buffer, p, u8.length).set(u8); return [p, u8.length]; }
  async push(batch) { if (this.x.hls_push(...this.give(batch)) > 0) this.collect(); }
  collect() {
    let n;
    while ((n = this.x.seg_next()) >= 0) this.q.push({ n, data: new Uint8Array(this.x.memory.buffer, this.x.seg_ptr(), this.x.seg_len()).slice() });
    // YouTube accepts at most five waiting segments; on a slow upload the oldest one is skipped
    while (this.q.length > 5) { const d = this.q.splice(this.busy ? 1 : 0, 1)[0]; this.lost++; this.acked = Math.max(this.acked, d.n + 1); this.state = 'slow'; }
    if (!this.busy) this.busy = this.run().finally(() => { this.busy = null; });
  }
  text(upto, end) { const n = this.x.playlist(this.acked, upto, end ? 1 : 0); return new Uint8Array(this.x.memory.buffer, this.x.text_ptr(), n).slice(); }
  // YouTube does not let pages read its answer, so "delivered" means the upload finished without a network error.
  async post(file, data) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
    try { await fetch(this.base + file, { method: 'POST', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', body: data, signal: c.signal }); } finally { clearTimeout(t); }
  }
  async run() {
    while (this.q.length) {
      const s = this.q[0];
      try {
        await this.post(this.id + '.m3u8', this.text(s.n, this.ended && this.q.length === 1));
        await this.post(this.id + '-' + s.n + '.ts', s.data);
        this.bytes += s.data.length; this.acked = Math.max(this.acked, s.n + 1); this.fails = 0;
        if (this.state !== 'slow' || this.q.length < 3) this.state = 'sending';
        const i = this.q.indexOf(s); if (i >= 0) this.q.splice(i, 1);
      } catch (e) {
        if (this.dead) return;
        this.state = 'retry';
        if (++this.fails > 20) { this.state = 'error'; this.error = 'YouTube could not be reached for a while. Check your internet connection.'; return; }
        await new Promise((r) => setTimeout(r, Math.min(5000, 500 * this.fails)));
      }
    }
  }
  async status() { return { state: this.state, bytes: this.bytes, lost: this.lost, error: this.error }; }
  async close() {
    this.ended = true;
    if (this.x) { if (this.x.hls_finish() > 0) this.collect(); await Promise.race([this.busy, new Promise((r) => setTimeout(r, 6000))]); }
    this.dead = true; this.q = []; if (this.x) this.x.hls_stop();
  }
}
// ---------------------------------------------------------------- desktop app: RTMPS from Rust
class NativeSink {
  constructor(key) { this.key = key; this.d = window.vinDesktop.live; }
  async open() { await this.d.start(this.key); }
  async push(b) { await this.d.push(b); }
  async status() { return this.d.status(); }
  async close() { await this.d.stop(); }
}

// ---------------------------------------------------------------- one broadcast
export class LiveSession extends EventTarget {
  constructor(app, room, { key, quality, broadcast }) {
    super();
    Object.assign(this, { app, room, key, broadcast, q: QUALITY[quality] || QUALITY[720] });
    this.st = { state: 'starting', bytes: 0, lost: 0 }; this.t0 = Date.now(); this.buf = []; this.size = 0;
  }
  changed() { this.dispatchEvent(new Event('change')); window.dispatchEvent(new Event('vsr-live')); }
  async start() {
    try {
      const vc = await videoConfig(this.q);
      if (!vc) throw new Error('This computer cannot encode ' + this.q.h + 'p video. Choose a lower quality.');
      this.sink = native() ? new NativeSink(this.key) : new HlsSink(this.key);
      await this.sink.open();
      if (this.stopping) return;
      const bad = (e) => this.fail('Video encoding stopped: ' + (e.message || e));
      this.ve = new VideoEncoder({ output: (c) => this.add(1, c.type === 'key', c.timestamp, c), error: bad });
      this.ve.configure(vc);
      this.ae = new AudioEncoder({ output: (c) => this.addAudio(c), error: bad });
      this.ae.configure(audioConfig);
      this.p0 = performance.now(); this.lastKey = -1e9;
      this.comp = new Compositor(this.room, { width: this.q.w, height: this.q.h, fps: FPS, label: 'LIVE', sampleRate: SR });
      this.comp.open(() => this.frame());
      this.readAudio(this.comp.audioTrack);
      this.poll = setInterval(() => this.tick(), 1000);
      this.onUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
      window.addEventListener('beforeunload', this.onUnload);
    } catch (e) { await this.stop(); throw e; }
  }
  now() { return Math.round((performance.now() - this.p0) * 1000); }
  frame() {
    if (this.stopping || this.ve.state !== 'configured') return;
    const t = this.now();
    if (this.inT == null && t < 3e6) return; // picture and sound start together
    if (this.ve.encodeQueueSize <= 4) { // a computer that cannot keep up skips frames instead of falling behind
      const keyFrame = t - this.lastKey >= 2e6;
      if (keyFrame) this.lastKey = t;
      const f = new VideoFrame(this.comp.cv, { timestamp: t });
      this.ve.encode(f, { keyFrame }); f.close();
    }
    if (this.buf.length && t - (this.lastFlush || 0) > 100000) { this.lastFlush = t; this.flush(); }
  }
  async readAudio(track) {
    const r = this.reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
    try {
      for (;;) {
        const { value, done } = await r.read();
        if (done || this.stopping) { if (value) value.close(); break; }
        // Time is taken where the sound enters, so the encoder's own delay cannot shift it against the picture.
        const now = this.now(), len = (value.numberOfFrames / SR) * 1e6;
        if (this.inT == null) { this.inT = Math.max(0, now - len); this.at = this.inT; }
        this.inT += len;
        if (now - this.inT > 400000) { const gap = now - this.inT; this.inT += gap; this.at += gap; } // sleep, suspended audio
        if (this.ae.state === 'configured') this.ae.encode(value);
        value.close();
      }
    } catch (e) { if (!this.stopping) this.fail('Sound capture stopped: ' + (e.message || e)); }
  }
  addAudio(c) {
    this.add(2, true, this.at, c); this.at += 1024e6 / SR;
  }
  add(kind, key, ts, chunk) {
    if (!this.rolling) {
      // The first picture takes the encoder a second or more; use it as a warm-up and begin with a fresh
      // key frame, so the stream does not start with a frozen picture and missing sound.
      if (kind === 1 && !this.warm) { this.warm = true; this.lastKey = -1e9; return; }
      if (kind === 2) { (this.held = this.held || []).push([ts, chunk]); if (this.held.length > 500) this.held.shift(); return; }
      if (!key) return;
      this.rolling = true;
      this.pack(kind, key, ts, chunk);
      for (const [t, c] of this.held || []) if (t >= ts) this.pack(2, true, t, c);
      this.held = null; return;
    }
    this.pack(kind, key, ts, chunk);
  }
  pack(kind, key, ts, chunk) {
    const u = new Uint8Array(14 + chunk.byteLength), d = new DataView(u.buffer);
    d.setUint8(0, kind); d.setUint8(1, key ? 1 : 0); d.setUint32(2, chunk.byteLength, true); d.setFloat64(6, Math.max(0, ts), true);
    chunk.copyTo(u.subarray(14));
    this.buf.push(u); this.size += u.length;
  }
  flush() {
    const all = new Uint8Array(this.size); let o = 0;
    for (const u of this.buf) { all.set(u, o); o += u.length; }
    this.buf = []; this.size = 0;
    this.chain = (this.chain || Promise.resolve()).then(() => this.sink.push(all)).catch((e) => this.fail(String(e.message || e)));
    return this.chain;
  }
  async tick() {
    const s = await this.sink.status().catch((e) => ({ state: 'error', error: String(e) }));
    if (this.stopping) return;
    this.kbps = Math.round(((s.bytes - (this.st.bytes || 0)) * 8) / 1000);
    this.st = s;
    if (s.state === 'error') { this.fail(s.error || 'The connection to YouTube ended.'); return; }
    if (this.broadcast && !(this.n = ((this.n || 0) + 1) % 8)) {
      try { this.remote = await yt.broadcastStatus(this.broadcast); } catch (e) {}
      if (this.remote && this.remote.life === 'complete' && !this.stopping) { this.fail('The broadcast was ended on YouTube.'); return; }
    }
    this.changed();
  }
  fail(msg) { if (this.stopping) return; toast('YouTube live stopped. ' + msg, 'bad', 10000); this.stop(); }
  stop() { return this.stopping || (this.stopping = this._stop()); }
  async _stop() {
    clearInterval(this.poll);
    if (this.onUnload) window.removeEventListener('beforeunload', this.onUnload);
    if (this.app.live === this) this.app.live = null;
    const r = this.room.state.recording;
    if (r && r.kind === 'live' && r.by === this.room.me && this.room.phase === 'in') this.room.setRecording(false);
    if (this.comp) this.comp.close();
    if (this.reader) this.reader.cancel().catch(() => {});
    for (const e of [this.ve, this.ae]) if (e && e.state === 'configured') { await Promise.race([e.flush().catch(() => {}), new Promise((x) => setTimeout(x, 1500))]); if (e.state !== 'closed') e.close(); }
    if (this.sink) { if (this.buf.length) await this.flush(); try { await this.sink.close(); } catch (e) {} }
    if (this.broadcast) yt.endBroadcast(this.broadcast);
    this.changed();
  }
}

// ---------------------------------------------------------------- dialogs
export function liveDialog(app, room) { if (app.live) onAir(app); else setup(app, room); }

async function setup(app, room) {
  if (!(await supported())) {
    modal(`<h2>${ic('live')} YouTube live</h2><p>This browser cannot encode live video. Use Chrome or Edge on a computer, or the Study Room desktop app.</p><div class="row end"><button class="btn primary" data-close>OK</button></div>`);
    return;
  }
  const can = await yt.canSignIn(), me = yt.signedIn(), saved = store.u.get('ytKey', '');
  let mode = can && !saved ? 'account' : 'key', busy = false;
  modal(`<h2>${ic('live')} Go live on YouTube</h2>
    <div class="tabs" role="tablist"><button type="button" role="tab" data-m="account">YouTube channel</button><button type="button" role="tab" data-m="key">Stream key</button></div>
    <div class="col">
      <div data-p="account" class="col">
        ${can ? `<p id="yl-who"></p>
        <div class="row"><button type="button" class="btn" id="yl-in">Sign in with Google</button></div>
        <label class="fld"><span>Title on YouTube</span><input id="yl-title" maxlength="100" value="${esc(room.state.name)}"></label>
        <label class="fld"><span>Who can watch</span><select id="yl-priv"><option value="unlisted">Unlisted: anyone with the link</option><option value="public">Public: everyone</option><option value="private">Private: only you</option></select></label>` : `<p id="yl-who"><b>You can go live right now with a stream key.</b> Signing in with your channel is not switched on yet.</p>
        <div class="row wrap"><button type="button" class="btn primary" id="yl-usekey">Use a stream key</button></div>
        ${window.vinDesktop ? '' : '<p class="fine">Do you own this website? <a href="#/youtube-setup" data-close>Set up sign-in</a> with a step-by-step guide. Your call keeps running.</p>'}`}
      </div>
      <div data-p="key" class="col">
        <ol class="ys-do"><li><a href="https://studio.youtube.com" target="_blank" rel="noopener">Open YouTube Studio</a>, then <b>Create</b> → <b>Go live</b> → <b>Stream</b>.</li>${native() ? '<li>Copy the <b>stream key</b>.</li>' : '<li>Make a <b>new stream key</b> and choose the type <b>HLS</b>.</li><li>Copy the key.</li>'}<li>Paste it here:</li></ol>
        <label class="fld"><span>Stream key</span><input id="yl-key" type="password" autocomplete="off" spellcheck="false" value="${esc(saved)}"></label>
        ${native() ? '' : '<p class="fine">Keys of the usual type (RTMP) do not work from a web page. Use the Study Room desktop app for those.</p>'}
        <label class="chk"><input type="checkbox" id="yl-rem" ${saved ? 'checked' : ''}> Remember the key on this device</label>
        <p class="fine">Anyone who has this key can stream to your channel. It is sent only to YouTube.</p>
      </div>
      <label class="fld"><span>Quality</span><select id="yl-q"><option value="480">480p (1.5 Mbps upload)</option><option value="720" selected>720p (3 Mbps upload)</option><option value="1080">1080p (5.5 Mbps upload, fast computer)</option></select></label>
      <p class="fine">Everyone in the room is asked first. Until a person agrees, they do not appear in the broadcast at all.</p>
      <p class="err" id="yl-err" role="alert"></p>
      <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn primary" id="yl-go">Go live</button></div>
    </div>`, {
    onMount: (el, close) => {
      const err = (m) => { $('#yl-err', el).textContent = m || ''; };
      const draw = () => {
        $$('[data-m]', el).forEach((b) => { b.classList.toggle('on', b.dataset.m === mode); b.setAttribute('aria-selected', b.dataset.m === mode); });
        $$('[data-p]', el).forEach((p) => { p.hidden = p.dataset.p !== mode; });
        const ch = yt.signedIn();
        if (can) {
          $('#yl-who', el).innerHTML = ch ? `Signed in as <b>${esc(ch.name)}</b>` : 'Sign in with the Google account of your YouTube channel. Study Room creates the broadcast for you.';
          $('#yl-in', el).textContent = ch ? 'Use another account' : 'Sign in with Google';
          $('#yl-in', el).disabled = busy;
        }
        $('#yl-go', el).hidden = !can && mode === 'account';
        $('#yl-go', el).disabled = busy || (mode === 'account' && !ch);
        $('#yl-go', el).textContent = busy ? 'Starting…' : 'Go live';
      };
      $$('[data-m]', el).forEach((b) => { b.onclick = () => { mode = b.dataset.m; err(''); draw(); }; });
      const uk = $('#yl-usekey', el); if (uk) uk.onclick = () => { mode = 'key'; draw(); $('#yl-key', el).focus(); };
      if (can) $('#yl-in', el).onclick = async () => {
        err(''); if (yt.signedIn()) yt.signOut();
        busy = true; draw(); $('#yl-go', el).textContent = 'Go live';
        try { await yt.signIn(); } catch (e) { err(e.message || String(e)); }
        busy = false; draw();
      };
      $('#yl-go', el).onclick = async () => {
        if (busy) return;
        const quality = $('#yl-q', el).value;
        let key = '', broadcast = null;
        err('');
        if (mode === 'key') {
          key = cleanKey($('#yl-key', el).value);
          if (!key) { err('That does not look like a YouTube stream key.'); return; }
          if ($('#yl-rem', el).checked) store.u.set('ytKey', key); else store.u.del('ytKey');
        }
        busy = true; draw();
        try {
          if (mode === 'account') { broadcast = await yt.createBroadcast({ title: $('#yl-title', el).value, privacy: $('#yl-priv', el).value, protocol: native() ? 'rtmp' : 'hls' }); key = broadcast.key; }
          if (room.phase !== 'in' || app.live || app.recorder) throw new Error('The room is not ready for a broadcast.');
          const s = new LiveSession(app, room, { key, quality, broadcast });
          app.live = s;
          room.setRecording(true, 'live');
          await s.start();
          close(); onAir(app);
        } catch (e) {
          if (broadcast && !app.live) yt.endBroadcast(broadcast);
          err(e.message || String(e)); busy = false; draw();
        }
      };
      draw();
    },
  });
}

function onAir(app) {
  const s = app.live; if (!s) return;
  const link = s.broadcast && s.broadcast.watch;
  modal(`<h2>${ic('live', 'red')} YouTube live</h2><div class="col">
    <p id="ya-st" role="status"></p><p class="fine" id="ya-d"></p>
    ${link ? `<label class="fld"><span>Watch link</span><input id="ya-l" readonly value="${esc(link)}"></label>` : ''}
    <div class="row wrap">${link ? '<button class="btn sm" id="ya-c">Copy link</button>' : ''}<a class="btn sm" href="${link ? esc(link) : 'https://studio.youtube.com/'}" target="_blank" rel="noopener">${link ? 'Open on YouTube' : 'Open YouTube Studio'}</a></div>
    <div class="row end"><button class="btn" data-close>Close</button><button class="btn danger" id="ya-x">Stop broadcast</button></div></div>`, {
    onMount: (el, close) => {
      const draw = () => {
        if (!el.isConnected || app.live !== s) { s.removeEventListener('change', draw); if (el.isConnected) close(); return; }
        const r = s.remote, sent = s.st.state === 'sending' || s.st.state === 'live';
        $('#ya-st', el).innerHTML = s.st.state === 'retry' ? '<b>Reconnecting to YouTube…</b>' : s.st.state === 'slow' ? '<b>Your upload is too slow for this quality.</b> Parts of the picture are being skipped.'
          : r && r.life === 'live' ? '<b>On air.</b> YouTube is showing the broadcast.'
            : sent ? (native() ? '<b>Connected.</b> YouTube is receiving the stream.' : '<b>Sending to YouTube.</b>') + (r ? ' Waiting for YouTube to go live.' : ' Check the picture in YouTube Studio.') : '<b>Connecting to YouTube…</b>';
        const agreed = [...s.room.members.keys()].filter((u) => s.room.consented(u)).length;
        $('#ya-d', el).textContent = dur(Date.now() - s.t0) + ' · ' + (s.st.bytes / 1048576).toFixed(1) + ' MB sent · ' + agreed + ' of ' + s.room.members.size + ' people agreed to be shown' + (s.st.lost ? ' · ' + s.st.lost + ' parts skipped' : '') + (r && r.health && r.health !== 'noData' ? ' · stream health: ' + r.health : '');
      };
      s.addEventListener('change', draw); draw();
      const c = $('#ya-c', el); if (c) c.onclick = () => navigator.clipboard.writeText(link).then(() => toast('Link copied.', 'ok'));
      $('#ya-x', el).onclick = async () => { $('#ya-x', el).disabled = true; await s.stop(); close(); toast('The broadcast has ended.', 'ok'); };
    },
  });
}
