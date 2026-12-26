// Local microphone / camera / screen capture with device selection and low-bandwidth profiles.
// When a screen is shared with sound (a video, a tab, system audio), that sound is mixed with
// the microphone into ONE outgoing audio track, so others hear both. Muting the microphone
// keeps the shared sound playing.
export class Media extends EventTarget {
  constructor(settings) {
    super();
    this.s = settings;
    this.mic = null; this.cam = null; this.screen = null; this.screenAudio = null;
    this.mix = null; // { ac, dest, track, micNode, scrNode, scrGain }
    this.micOn = false; this.camOn = false;
    // camWant is what the user asked for; camOn is what is really running. Opening a camera takes a
    // second or more, so every request gets a number and only the newest one may keep its camera:
    // "off" therefore always wins, however fast the button is pressed.
    this.camWant = false; this.micWant = false;
    this.camSeq = 0; this.micSeq = 0; this.scrSeq = 0;
    this.facing = 'user'; // 'user' = front camera, 'environment' = back camera
    this.camCount = 0;
    this.error = '';
    this.countCams();
  }
  async countCams() {
    try { this.camCount = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length; } catch (e) {}
    return this.camCount;
  }
  // Phones/tablets (or any device with 2+ cameras) can swap between front and back camera.
  canFlip() { return this.camCount > 1 || /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent || ''); }
  get mirrored() { return this.facing !== 'environment'; }
  // The audio track that is sent to others: the mix while sharing sound, otherwise the mic.
  get audio() { return this.mix ? this.mix.track : this.mic; }
  emit() { this.dispatchEvent(new Event('change')); }
  audioConstraints() {
    return {
      deviceId: this.s.mic ? { ideal: this.s.mic } : undefined,
      echoCancellation: true, noiseSuppression: this.s.noiseSuppression !== false, autoGainControl: true,
    };
  }
  videoConstraints(facing) {
    const low = this.s.lowBandwidth;
    return {
      // back camera must be exact (otherwise the front one comes back); front camera is a preference
      ...(facing === 'environment' ? { facingMode: { exact: 'environment' } } : facing === 'user' ? { facingMode: { ideal: 'user' } } : { deviceId: this.s.cam ? { ideal: this.s.cam } : undefined }),
      width: { ideal: low ? 320 : 960 }, height: { ideal: low ? 180 : 540 }, frameRate: { ideal: low ? 12 : 24, max: 30 },
    };
  }
  // Opens the microphone; returns false when it was cancelled (left the room, device switched).
  async getMic() {
    const seq = ++this.micSeq;
    const st = await navigator.mediaDevices.getUserMedia({ audio: this.audioConstraints() });
    const t = st.getAudioTracks()[0];
    if (seq !== this.micSeq) { t.stop(); return false; }
    if (this.mic) { this.mic.onended = null; this.mic.stop(); }
    this.mic = t;
    t.onended = () => { if (this.mic === t) { this.mic = null; this.micOn = this.micWant = false; if (this.mix) this.rebuildMix(); this.emit(); } };
    if (this.mix) this.rebuildMix();
    return true;
  }
  async init({ mic = true, cam = true } = {}) {
    this.error = '';
    const jobs = [(async () => {
      this.micWant = mic;
      try { if (!(await this.getMic())) return; this.mic.enabled = this.micWant; this.micOn = this.micWant; }
      catch (e) { this.micWant = false; this.error = 'Microphone unavailable (' + (e.name || e) + ')'; }
    })()];
    if (cam && !this.s.audioOnly) jobs.push(this.setCam(true, true));
    await Promise.all(jobs);
    this.emit();
  }
  async setMic(on) {
    this.micWant = !!on;
    if (on && !this.mic) {
      try { if (!(await this.getMic())) return false; }
      catch (e) { this.micWant = false; this.error = 'Microphone blocked: allow it in the browser address bar.'; this.emit(); return false; }
    }
    if (this.mic) this.mic.enabled = this.micWant;
    this.micOn = !!(this.micWant && this.mic);
    this.emit(); return true;
  }
  // Used when a host mutes you: the mic goes silent, shared screen sound is unaffected.
  forceMicOff() { if (this.mic) this.mic.enabled = false; this.micOn = this.micWant = false; }
  // Stops the running camera right now (the camera light goes off).
  dropCam() { if (this.cam) { this.cam.onended = null; this.cam.stop(); this.cam = null; } this.camOn = false; }
  // Opens a camera for request `seq`. Returns the track, or null if a newer request replaced it.
  async openCam(constraints, seq) {
    const st = await navigator.mediaDevices.getUserMedia({ video: constraints });
    const t = st.getVideoTracks()[0];
    if (seq !== this.camSeq) { t.stop(); return null; }
    return t;
  }
  useCam(t) {
    this.dropCam();
    this.cam = t; this.camOn = true;
    t.onended = () => { if (this.cam === t) { this.cam = null; this.camOn = this.camWant = false; this.emit(); } };
  }
  async setCam(on, quiet) {
    on = !!on;
    if (on && this.camWant && this.camP) return this.camP; // already opening
    this.camWant = on;
    const seq = ++this.camSeq;
    this.camP = null;
    if (!on) { this.dropCam(); if (!quiet) this.emit(); return true; }
    if (this.cam && this.cam.readyState === 'live') { this.camOn = true; if (!quiet) this.emit(); return true; }
    const job = (async () => {
      try {
        let t;
        try { t = await this.openCam(this.videoConstraints(this.facing === 'environment' ? 'environment' : undefined), seq); }
        catch (e) {
          if (seq !== this.camSeq) return true;
          if (this.facing !== 'environment') throw e;
          this.facing = 'user'; t = await this.openCam(this.videoConstraints(), seq);
        }
        if (!t) return true; // switched off (or left) while it was opening
        this.useCam(t);
        this.countCams();
      } catch (e) {
        if (seq !== this.camSeq) return true;
        this.error = 'Camera unavailable (' + (e.name || e) + ')';
        this.camOn = this.camWant = false; this.camP = null; if (!quiet) this.emit(); return false;
      }
      this.camP = null;
      if (!quiet) this.emit();
      return true;
    })();
    this.camP = job;
    if (!quiet) this.emit(); // show "starting" at once
    return job;
  }
  // Swap front <-> back camera. The old camera is stopped first because many phones
  // cannot open two cameras at once. Falls back to cycling through camera devices.
  async flipCamera() {
    if (!this.camWant) return false;
    const next = this.facing === 'user' ? 'environment' : 'user';
    const seq = ++this.camSeq; this.camP = null;
    const curId = this.cam && this.cam.getSettings ? this.cam.getSettings().deviceId : '';
    this.dropCam();
    const gone = () => seq !== this.camSeq;
    let track = null, back = false;
    try { track = await this.openCam(this.videoConstraints(next), seq); } catch (e) {
      try { // no facingMode support (e.g. desktop with 2 webcams): pick the next device
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
        if (!gone() && cams.length > 1) {
          const i = cams.findIndex((d) => d.deviceId === curId);
          const pick = cams[(i + 1) % cams.length];
          track = await this.openCam({ ...this.videoConstraints(), deviceId: { exact: pick.deviceId } }, seq);
          if (track) this.s.cam = pick.deviceId;
        }
      } catch (e2) {}
    }
    if (gone()) return true;
    if (!track) { // put the previous camera back
      back = true;
      try { track = await this.openCam(this.videoConstraints(this.facing === 'user' ? undefined : this.facing), seq); } catch (e3) {}
      if (gone()) return true;
    }
    if (track) {
      this.useCam(track);
      if (!back) { const fm = track.getSettings ? track.getSettings().facingMode : ''; this.facing = fm === 'environment' || fm === 'user' ? fm : next; }
    } else this.camWant = false;
    this.emit(); return !!track && !back;
  }
  // Returns { ok, audio } — audio tells whether sound is being shared too.
  async startScreen() {
    const seq = ++this.scrSeq;
    try {
      let wantAudio = true;
      if (window.vinDesktop && window.vinDesktop.pickScreen) {
        const pick = await window.vinDesktop.pickScreen();
        if (!pick || seq !== this.scrSeq) return { ok: false };
        wantAudio = pick.audio !== false;
      }
      const st = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: this.s.lowBandwidth ? 5 : 15 }, width: { max: 1920 }, height: { max: 1080 } },
        audio: wantAudio ? {
          // keep the shared sound clean, and leave out the call's own audio where the browser allows it
          echoCancellation: true, noiseSuppression: false, autoGainControl: false,
          suppressLocalAudioPlayback: false, restrictOwnAudio: true,
        } : false,
        systemAudio: 'include', windowAudio: 'system', selfBrowserSurface: 'exclude', surfaceSwitching: 'include',
      });
      if (seq !== this.scrSeq) { st.getTracks().forEach((t) => t.stop()); return { ok: false, cancelled: true }; }
      this.attachScreen(st.getVideoTracks()[0], st.getAudioTracks()[0] || null);
      return { ok: true, audio: !!this.screenAudio };
    } catch (e) { return { ok: false }; }
  }
  attachScreen(video, audio) {
    this.stopScreen(true);
    this.screen = video;
    try { this.screen.contentHint = 'detail'; } catch (e) {}
    this.screen.onended = () => this.stopScreen();
    if (audio) {
      this.screenAudio = audio;
      audio.onended = () => { this.screenAudio = null; this.teardownMix(); this.emit(); };
      this.rebuildMix();
    }
    this.emit();
  }
  rebuildMix() {
    this.teardownMix();
    if (!this.screenAudio) return;
    const ac = new AudioContext({ latencyHint: 'interactive' });
    const dest = ac.createMediaStreamDestination();
    const scrNode = ac.createMediaStreamSource(new MediaStream([this.screenAudio]));
    const scrGain = ac.createGain(); scrGain.gain.value = this.s.screenAudioGain ?? 0.9;
    scrNode.connect(scrGain).connect(dest);
    let micNode = null;
    if (this.mic) { micNode = ac.createMediaStreamSource(new MediaStream([this.mic])); micNode.connect(dest); }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const track = dest.stream.getAudioTracks()[0];
    try { track.contentHint = 'music'; } catch (e) {}
    this.mix = { ac, dest, track, micNode, scrNode, scrGain };
  }
  teardownMix() {
    if (!this.mix) return;
    try { this.mix.track.stop(); } catch (e) {}
    this.mix.ac.close().catch(() => {});
    this.mix = null;
  }
  setScreenAudioVolume(v) { this.s.screenAudioGain = v; if (this.mix) this.mix.scrGain.gain.value = v; }
  stopScreen(quiet) {
    this.scrSeq++;
    if (this.screen) { this.screen.onended = null; this.screen.stop(); this.screen = null; }
    if (this.screenAudio) { this.screenAudio.onended = null; this.screenAudio.stop(); this.screenAudio = null; }
    this.teardownMix();
    if (!quiet) this.emit();
  }
  async switchDevice(kind, deviceId) {
    if (kind === 'mic') {
      this.s.mic = deviceId;
      if (this.mic) { this.mic.onended = null; this.mic.stop(); this.mic = null; }
      try { if (await this.getMic()) { this.mic.enabled = this.micWant; this.micOn = this.micWant; } } catch (e) { this.micOn = this.micWant = false; }
    } else if (kind === 'cam') {
      this.s.cam = deviceId;
      if (this.camWant) { this.camSeq++; this.camP = null; this.facing = 'user'; this.dropCam(); await this.setCam(true, true); }
    }
    this.emit();
  }
  async applyProfile() { // re-acquire camera with new low-bandwidth constraints
    if (this.cam) { try { await this.cam.applyConstraints(this.videoConstraints(this.facing === 'environment' ? 'environment' : undefined)); } catch (e) {} }
  }
  static async devices() {
    try {
      const d = await navigator.mediaDevices.enumerateDevices();
      return {
        mic: d.filter((x) => x.kind === 'audioinput'), cam: d.filter((x) => x.kind === 'videoinput'),
        speaker: d.filter((x) => x.kind === 'audiooutput'),
      };
    } catch (e) { return { mic: [], cam: [], speaker: [] }; }
  }
  // Releases every device, including ones that are still being opened.
  stopAll() {
    this.camSeq++; this.micSeq++; this.camP = null;
    this.camWant = this.micWant = false;
    this.stopScreen(true);
    this.dropCam();
    if (this.mic) { this.mic.onended = null; this.mic.stop(); this.mic = null; }
    this.micOn = false;
  }
}
