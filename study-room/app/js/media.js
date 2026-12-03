// Local microphone / camera / screen capture with device selection and low-bandwidth profiles.
export class Media extends EventTarget {
  constructor(settings) {
    super();
    this.s = settings;
    this.audio = null; this.cam = null; this.screen = null;
    this.micOn = false; this.camOn = false;
    this.error = '';
  }
  emit() { this.dispatchEvent(new Event('change')); }
  audioConstraints() {
    return {
      deviceId: this.s.mic ? { ideal: this.s.mic } : undefined,
      echoCancellation: true, noiseSuppression: this.s.noiseSuppression !== false, autoGainControl: true,
    };
  }
  videoConstraints() {
    const low = this.s.lowBandwidth;
    return {
      deviceId: this.s.cam ? { ideal: this.s.cam } : undefined,
      width: { ideal: low ? 320 : 960 }, height: { ideal: low ? 180 : 540 }, frameRate: { ideal: low ? 12 : 24, max: 30 },
    };
  }
  async init({ mic = true, cam = true } = {}) {
    this.error = '';
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: this.audioConstraints() });
      this.audio = st.getAudioTracks()[0];
      this.audio.enabled = mic; this.micOn = mic;
    } catch (e) { this.error = 'Microphone unavailable (' + (e.name || e) + ')'; }
    if (cam && !this.s.audioOnly) await this.setCam(true, true);
    this.emit();
  }
  async setMic(on) {
    if (on && !this.audio) {
      try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: this.audioConstraints() });
        this.audio = st.getAudioTracks()[0];
      } catch (e) { this.error = 'Microphone blocked: allow it in the browser address bar.'; this.emit(); return false; }
    }
    if (this.audio) this.audio.enabled = on;
    this.micOn = !!(on && this.audio);
    this.emit(); return true;
  }
  async setCam(on, quiet) {
    if (on) {
      if (!this.cam) {
        try {
          const st = await navigator.mediaDevices.getUserMedia({ video: this.videoConstraints() });
          this.cam = st.getVideoTracks()[0];
          this.cam.onended = () => { this.cam = null; this.camOn = false; this.emit(); };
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
  async startScreen() {
    try {
      if (window.vinDesktop && window.vinDesktop.pickScreen) {
        const ok = await window.vinDesktop.pickScreen();
        if (!ok) return false;
      }
      const st = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: this.s.lowBandwidth ? 5 : 15 }, width: { max: 1920 }, height: { max: 1080 } }, audio: false,
      });
      this.screen = st.getVideoTracks()[0];
      try { this.screen.contentHint = 'detail'; } catch (e) {}
      this.screen.onended = () => { this.screen = null; this.emit(); };
      this.emit(); return true;
    } catch (e) { return false; }
  }
  stopScreen() { if (this.screen) { this.screen.stop(); this.screen = null; this.emit(); } }
  async switchDevice(kind, deviceId) {
    if (kind === 'mic') {
      this.s.mic = deviceId;
      const was = this.micOn;
      if (this.audio) this.audio.stop();
      this.audio = null;
      try {
        const st = await navigator.mediaDevices.getUserMedia({ audio: this.audioConstraints() });
        this.audio = st.getAudioTracks()[0]; this.audio.enabled = was;
      } catch (e) { this.micOn = false; }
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
    [this.audio, this.cam, this.screen].forEach((t) => t && t.stop());
    this.audio = this.cam = this.screen = null; this.micOn = this.camOn = false;
  }
}
