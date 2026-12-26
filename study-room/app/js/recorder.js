// Composites the room into one 16:9 picture with one mixed sound track. Used by the local
// recorder (below) and by YouTube live (live.js). room.consented() decides who is included.
// Shortens a name so it never runs into the next picture.
function fitText(c, s, max) {
  if (c.measureText(s).width <= max) return s;
  while (s.length > 1 && c.measureText(s + '…').width > max) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}
export class Compositor {
  constructor(room, { width = 1280, height = 720, fps = 20, label = 'REC', sampleRate } = {}) { Object.assign(this, { room, W: width, H: height, fps, label, sampleRate }); }
  // onFrame runs after every drawn frame.
  open(onFrame) {
    const room = this.room;
    this.cv = document.createElement('canvas'); this.cv.width = this.W; this.cv.height = this.H;
    const c = this.cv.getContext('2d', { alpha: false });
    const k = this.W / 1280; // everything is drawn in 1280x720 units
    this.ac = new AudioContext(this.sampleRate ? { sampleRate: this.sampleRate } : {});
    if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    this.dest = this.ac.createMediaStreamDestination();
    // keeps the sound track running while nobody speaks
    this.quiet = this.ac.createConstantSource(); const zero = this.ac.createGain(); zero.gain.value = 0; this.quiet.connect(zero).connect(this.dest); this.quiet.start();
    this.srcs = new Map();
    this.vids = new Map();
    const vid = (key, stream) => {
      let v = this.vids.get(key);
      if (!v) { v = document.createElement('video'); v.muted = true; v.playsInline = true; this.vids.set(key, v); }
      if (v.srcObject !== stream) { v.srcObject = stream; v.play().catch(() => {}); }
      return v;
    };
    const mixAudio = () => {
      const want = new Map();
      if (room.media.audio && (room.media.micOn || room.media.screenAudio)) want.set('me', room.media.audio);
      for (const m of room.members.values()) {
        if (m.uid === room.me) continue;
        const st = room.streamOf(m.uid, 'audio');
        const t = st && st.getAudioTracks()[0];
        if (room.consented(m.uid) && t) want.set(m.uid, t);
      }
      for (const [k, s] of this.srcs) if (!want.has(k) || s.track !== want.get(k)) { s.node.disconnect(); this.srcs.delete(k); }
      for (const [k, t] of want) if (!this.srcs.has(k)) {
        const node = this.ac.createMediaStreamSource(new MediaStream([t])); node.connect(this.dest);
        this.srcs.set(k, { node, track: t });
      }
    };
    const draw = () => {
      mixAudio();
      const tiles = [];
      const screenOwner = [...room.members.values()].map((m) => ({ uid: m.uid, m, s: m.uid !== room.me && room.streamOf(m.uid, 'screen') })).find((x) => x.m.screen && room.consented(x.uid) && x.s);
      if (room.media.screen) tiles.push({ name: 'Screen (' + room.prof().name + ')', track: room.media.screen, key: 'my-screen', ok: true });
      else if (screenOwner) tiles.push({ name: 'Screen', stream: screenOwner.s, key: 'scr-' + screenOwner.uid, ok: true });
      const people = room.large ? [room.state.spotlight, ...room.tileUids(), room.me].filter((u, i, a) => u && a.indexOf(u) === i && room.members.has(u)).map((u) => room.members.get(u)) : [...room.members.values()];
      for (const m of people) {
        const me = m.uid === room.me;
        const ok = room.consented(m.uid);
        if (!ok && this.label === 'LIVE') continue; // a public broadcast does not even show the name
        const track = me && room.media.camOn ? room.media.cam : null;
        const stream = me ? null : (m.cam && room.streamOf(m.uid, 'cam'));
        tiles.push({ name: m.prof.name, track, stream: ok ? stream : null, key: 'cam-' + m.uid, ok });
      }
      const n = Math.max(1, tiles.length), cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
      const tw = 1280 / cols, th = 720 / rows;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.fillStyle = '#0b1220'; c.fillRect(0, 0, 1280, 720);
      tiles.forEach((t, i) => {
        const x = (i % cols) * tw, y = Math.floor(i / cols) * th;
        c.fillStyle = '#1a2438'; c.fillRect(x + 3, y + 3, tw - 6, th - 6);
        let st = t.stream;
        if (t.track) {
          this._ms = this._ms || new Map();
          const id = t.key + t.track.id;
          if (!this._ms.has(id)) this._ms.set(id, new MediaStream([t.track]));
          st = this._ms.get(id);
        }
        if (st && t.ok) {
          const v = vid(t.key, st);
          if (v.videoWidth) {
            const s = Math.min((tw - 6) / v.videoWidth, (th - 6) / v.videoHeight);
            const w = v.videoWidth * s, h = v.videoHeight * s;
            c.drawImage(v, x + (tw - w) / 2, y + (th - h) / 2, w, h);
          }
        } else {
          c.fillStyle = '#94a3b8'; c.font = '600 22px Inter, sans-serif'; c.textAlign = 'center';
          c.fillText(fitText(c, t.ok ? t.name : t.name + ' (not included)', tw - 30), x + tw / 2, y + th / 2);
          c.textAlign = 'left';
        }
        c.font = '500 15px Inter, sans-serif'; const nm = fitText(c, t.name, tw - 30);
        c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x + 3, y + th - 30, 18 + c.measureText(nm).width, 27);
        c.fillStyle = '#fff'; c.fillText(nm, x + 12, y + th - 11);
      });
      const cap = this.label + '  ' + room.state.name; c.font = '600 14px Inter, sans-serif';
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(10, 10, 38 + c.measureText(cap).width, 28);
      c.fillStyle = '#dc2626'; c.beginPath(); c.arc(24, 24, 8, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.font = '600 14px Inter, sans-serif'; c.fillText(cap, 40, 29);
    };
    // A worker supplies the clock: timers of a page in a background tab are slowed to one per second.
    const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${1000 / this.fps})`], { type: 'text/javascript' }));
    this.clock = new Worker(url); URL.revokeObjectURL(url);
    this.clock.onmessage = () => { try { draw(); if (onFrame) onFrame(); } catch (e) { console.warn('compositor', e); } };
    draw();
  }
  get audioTrack() { return this.dest.stream.getAudioTracks()[0]; }
  close() {
    if (this.clock) this.clock.terminate();
    if (this.vids) this.vids.forEach((v) => { v.srcObject = null; });
    if (this.ac && this.ac.state !== 'closed') this.ac.close().catch(() => {});
  }
}

// Session recorder (runs on the host's/moderator's computer; nothing is uploaded): saves a video file.
export class Recorder {
  constructor(room) { this.room = room; }
  start() {
    this.comp = new Compositor(this.room);
    try {
      this.comp.open();
      const stream = new MediaStream([...this.comp.cv.captureStream(20).getVideoTracks(), this.comp.audioTrack]);
      const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
      this.chunks = [];
      this.mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1500000 });
      this.mr.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
      this.mr.start(1000);
      this.t0 = Date.now();
    } catch (e) { this.comp.close(); throw e; }
  }
  stop() {
    return this.done || (this.done = new Promise((res) => {
      if (!this.mr || this.mr.state === 'inactive') { this.comp.close(); return res(null); }
      this.mr.onstop = () => {
        this.comp.close();
        const type = (this.mr.mimeType || 'video/webm').split(';')[0];
        const blob = new Blob(this.chunks, { type });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = (this.room.state.name || 'session').replace(/[^\w-]+/g, '_') + '-' + new Date(this.t0).toISOString().slice(0, 16).replace(/[:T]/g, '-') + (type === 'video/mp4' ? '.mp4' : '.webm');
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        res({ size: blob.size, ms: Date.now() - this.t0 });
      };
      this.mr.stop();
    }));
  }
}
