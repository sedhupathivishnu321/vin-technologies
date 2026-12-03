// Local persistence (this device only). Keys are namespaced per signed-in user.
const P = 'vsr:';
export function get(k, d) {
  try { const v = localStorage.getItem(P + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; }
}
export function set(k, v) {
  try { localStorage.setItem(P + k, JSON.stringify(v)); return true; }
  catch (e) { trim(); try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch (e2) { return false; } }
}
export function del(k) { localStorage.removeItem(P + k); }
// On quota errors drop the oldest room histories first.
function trim() {
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(P) && k.includes(':hist:'));
  keys.sort((a, b) => (JSON.parse(localStorage.getItem(a) || '{}').t || 0) - (JSON.parse(localStorage.getItem(b) || '{}').t || 0));
  keys.slice(0, Math.max(1, Math.ceil(keys.length / 3))).forEach((k) => localStorage.removeItem(k));
}

let U = 'anon';
export function setUser(uid) { U = uid || 'anon'; }
export const u = {
  get: (k, d) => get(U + ':' + k, d),
  set: (k, v) => set(U + ':' + k, v),
  del: (k) => del(U + ':' + k),
  keys: (prefix) => Object.keys(localStorage)
    .filter((k) => k.startsWith(P + U + ':' + prefix)).map((k) => k.slice((P + U + ':').length)),
};

export const DEFAULT_SETTINGS = {
  theme: 'auto', mic: '', cam: '', speaker: '', lowBandwidth: false, audioOnly: false,
  notifyDesktop: true, sounds: true, joinMuted: false, joinCamOff: false, shortcuts: true,
  turn: [], noiseSuppression: true, mirror: true,
};
export function settings() { return { ...DEFAULT_SETTINGS, ...u.get('settings', {}) }; }
export function saveSettings(s) { u.set('settings', s); }

// capped arrays
export function push(k, item, cap = 300) {
  const a = u.get(k, []); a.push(item);
  if (a.length > cap) a.splice(0, a.length - cap);
  u.set(k, a); return a;
}
