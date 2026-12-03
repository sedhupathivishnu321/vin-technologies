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
  async getMic() {
    const st = await navigator.mediaDevices.getUserMedia({ audio: this.audioConstraints() });
    this.mic = st.getAudioTracks()[0];
    if (this.mix) this.rebuildMix();
  }
  async init({ mic = true, cam = true } = {}) {
    this.error = '';
    try { await this.getMic(); this.mic.enabled = mic; this.micOn = mic; }
    catch (e) { this.error = 'Microphone unavailable (' + (e.name || e) + ')'; }
    if (cam && !this.s.audioOnly) await this.setCam(true, true);
    this.emit();
  }
  async setMic(on) {
    if (on && !this.mic) {
      try { await this.getMic(); } catch (e) { this.error = 'Microphone blocked: allow it in the browser address bar.'; this.emit(); return false; }
    }
    if (this.mic) this.mic.enabled = on;
    this.micOn = !!(on && this.mic);
    this.emit(); return true;
  }
  // Used when a host mutes you: the mic goes silent, shared screen sound is unaffected.
  forceMicOff() { if (this.mic) this.mic.enabled = false; this.micOn = false; }
  async setCam(on, quiet) {
    if (on) {
      if (!this.cam) {
        try {
          let st;
          try { st = await navigator.mediaDevices.getUserMedia({ video: this.videoConstraints(this.facing === 'environment' ? 'environment' : undefined) }); }
          catch (e) { if (this.facing !== 'environment') throw e; this.facing = 'user'; st = await navigator.mediaDevices.getUserMedia({ video: this.videoConstraints() }); }
          this.cam = st.getVideoTracks()[0];
          this.cam.onended = () => { this.cam = null; this.camOn = false; this.emit(); };
          this.countCams();
        } catch (e) {
          this.error = 'Camera unavailable (' + (e.name || e) + ')';
          this.camOn = false; if (!quiet) this.emit(); return false;
        }
      }
      this.camOn = true;
    } else {
      if (this.cam) { this.cam.stop(); this.cam = null; }
      this.camOn = false;
    }
    if (!quiet) this.emit();
    return true;
  }
  // Swap front <-> back camera. The old camera is stopped first because many phones
  // cannot open two cameras at once. Falls back to cycling through camera devices.
  async flipCamera() {
    const next = this.facing === 'user' ? 'environment' : 'user';
    const old = this.cam;
    if (old) old.stop();
    let track = null;
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: this.videoConstraints(next) });
      track = st.getVideoTracks()[0];
    } catch (e) {
      try { // no facingMode support (e.g. desktop with 2 webcams): pick the next device
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
        if (cams.length > 1) {
          const curId = old && old.getSettings ? old.getSettings().deviceId : '';
          const i = cams.findIndex((d) => d.deviceId === curId);
          const pick = cams[(i + 1) % cams.length];
          const st = await navigator.mediaDevices.getUserMedia({ video: { ...this.videoConstraints(), deviceId: { exact: pick.deviceId } } });
          track = st.getVideoTracks()[0];
          this.s.cam = pick.deviceId;
        }
      } catch (e2) {}
    }
    if (!track) { // put the previous camera back
      try { const st = await navigator.mediaDevices.getUserMedia({ video: this.videoConstraints(this.facing === 'user' ? undefined : this.facing) }); track = st.getVideoTracks()[0]; } catch (e3) {}
      this.cam = track; this.camOn = !!track;
      if (track) track.onended = () => { this.cam = null; this.camOn = false; this.emit(); };
      this.emit(); return false;
    }
    const fm = track.getSettings ? track.getSettings().facingMode : '';
    this.facing = fm === 'environment' || fm === 'user' ? fm : next;
    this.cam = track; this.camOn = true;
    track.onended = () => { this.cam = null; this.camOn = false; this.emit(); };
    this.emit(); return true;
  }
  // Returns { ok, audio } — audio tells whether sound is being shared too.
  async startScreen() {
    try {
      let wantAudio = true;
      if (window.vinDesktop && window.vinDesktop.pickScreen) {
        const pick = await window.vinDesktop.pickScreen();
        if (!pick) return { ok: false };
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
    if (this.screen) { this.screen.onended = null; this.screen.stop(); this.screen = null; }
    if (this.screenAudio) { this.screenAudio.onended = null; this.screenAudio.stop(); this.screenAudio = null; }
    this.teardownMix();
    if (!quiet) this.emit();
  }
  async switchDevice(kind, deviceId) {
    if (kind === 'mic') {
      this.s.mic = deviceId;
      const was = this.micOn;
      if (this.mic) this.mic.stop();
      this.mic = null;
      try { await this.getMic(); this.mic.enabled = was; } catch (e) { this.micOn = false; }
    } else if (kind === 'cam') {
      this.s.cam = deviceId;
      if (this.camOn) { if (this.cam) this.cam.stop(); this.cam = null; await this.setCam(true, true); }
    }
    this.emit();
  }
  async applyProfile() { // re-acquire camera with new low-bandwidth constraints
    if (this.cam) { try { await this.cam.applyConstraints(this.videoConstraints()); } catch (e) {} }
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
  stopAll() {
    this.stopScreen(true);
    [this.mic, this.cam].forEach((t) => t && t.stop());
    this.mic = this.cam = null; this.micOn = this.camOn = false;
  }
}
