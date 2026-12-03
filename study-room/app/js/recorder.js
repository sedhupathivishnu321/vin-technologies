// Session recorder (runs on the host's/moderator's computer; nothing is uploaded).
// Composites the video of participants who consented into a 1280x720 grid and mixes their
// audio, then saves a .webm file locally. People who declined appear as a blank "not recorded" tile.
export class Recorder {
  constructor(room) { this.room = room; }
  start() {
    const room = this.room;
    this.cv = document.createElement('canvas'); this.cv.width = 1280; this.cv.height = 720;
    const c = this.cv.getContext('2d');
    this.ac = new AudioContext();
    this.dest = this.ac.createMediaStreamDestination();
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
        if (m.consent === true && t) want.set(m.uid, t);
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
      const screenOwner = [...room.members.values()].map((m) => ({ uid: m.uid, m, s: m.uid !== room.me && room.streamOf(m.uid, 'screen') })).find((x) => x.m.screen && x.m.consent === true && x.s);
      if (room.media.screen) tiles.push({ name: 'Screen (' + room.prof().name + ')', track: room.media.screen, key: 'my-screen', ok: true });
      else if (screenOwner) tiles.push({ name: 'Screen', stream: screenOwner.s, key: 'scr-' + screenOwner.uid, ok: true });
      const people = room.large ? [room.state.spotlight, ...room.tileUids(), room.me].filter((u, i, a) => u && a.indexOf(u) === i && room.members.has(u)).map((u) => room.members.get(u)) : [...room.members.values()];
      for (const m of people) {
        const me = m.uid === room.me;
        const p = room.peers.get(m.uid);
        const ok = me || m.consent === true;
        const track = me && room.media.camOn ? room.media.cam : null;
        const stream = me ? null : (m.cam && room.streamOf(m.uid, 'cam'));
        tiles.push({ name: m.prof.name, track, stream: ok ? stream : null, key: 'cam-' + m.uid, ok });
      }
      const n = tiles.length, cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
      const tw = 1280 / cols, th = 720 / rows;
      c.fillStyle = '#0b1220'; c.fillRect(0, 0, 1280, 720);
      tiles.forEach((t, i) => {
        const x = (i % cols) * tw, y = Math.floor(i / cols) * th;
        c.fillStyle = '#1a2438'; c.fillRect(x + 3, y + 3, tw - 6, th - 6);
        let st = t.stream;
        if (t.track) {
          this._ms = this._ms || new Map();
          const k = t.key + t.track.id;
          if (!this._ms.has(k)) this._ms.set(k, new MediaStream([t.track]));
          st = this._ms.get(k);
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
          c.fillText(t.ok ? t.name : t.name + ' (not recorded)', x + tw / 2, y + th / 2);
          c.textAlign = 'left';
        }
        c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x + 3, y + th - 30, Math.min(tw - 6, 20 + t.name.length * 9), 27);
        c.fillStyle = '#fff'; c.font = '500 15px Inter, sans-serif'; c.fillText(t.name, x + 12, y + th - 11);
      });
      c.fillStyle = '#dc2626'; c.beginPath(); c.arc(24, 24, 8, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.font = '600 14px Inter, sans-serif'; c.fillText('REC  ' + room.state.name, 40, 29);
    };
    this.iv = setInterval(draw, 1000 / 20); // setInterval keeps running in background tabs (rAF would pause)
    draw();
    const stream = new MediaStream([...this.cv.captureStream(20).getVideoTracks(), ...this.dest.stream.getAudioTracks()]);
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    this.chunks = [];
    this.mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1500000 });
    this.mr.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.mr.start(1000);
    this.t0 = Date.now();
  }
  stop() {
    return new Promise((res) => {
      if (!this.mr) return res(null);
      this.mr.onstop = () => {
        clearInterval(this.iv);
        this.vids.forEach((v) => { v.srcObject = null; });
        this.ac.close().catch(() => {});
        const blob = new Blob(this.chunks, { type: 'video/webm' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = (this.room.state.name || 'session').replace(/[^\w-]+/g, '_') + '-' + new Date(this.t0).toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.webm';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        res({ size: blob.size, ms: Date.now() - this.t0 });
      };
      this.mr.stop();
    });
  }
}
