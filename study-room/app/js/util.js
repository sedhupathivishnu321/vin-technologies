import * as store from './store.js';

export const $ = (s, r = document) => r.querySelector(s);
// Phone layout? True on narrow screens and on phones forced out of "Desktop site" mode (html.m).
export function isPhone(px = 900) {
  const d = document.documentElement;
  if (d.classList.contains('dz')) return true;
  return matchMedia('(max-width: ' + px + 'px)').matches;
}
// Sets innerHTML only when it changed. Rebuilding a button between mouse-down and mouse-up makes the
// browser drop the click, and room events redraw the controls many times a minute.
export function setHtml(el, html) {
  if (!el || (el._html === html && el.childNodes.length)) return false;
  el._html = html; el.innerHTML = html; return true;
}
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Linkify + word filter for chat text (input is escaped first).
export function richText(s, filter = []) {
  let t = esc(s);
  for (const w of filter) {
    if (!w) continue;
    t = t.replace(new RegExp('\\b' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi'), (m) => '*'.repeat(m.length));
  }
  t = t.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer nofollow">${u}</a>`);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  return t.replace(/\n/g, '<br>');
}
export function initials(n) { return String(n || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?'; }
const HUES = [205, 160, 30, 280, 340, 120, 15, 250, 190, 60];
export function hue(uid) { let h = 0; for (const c of String(uid)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return HUES[h % HUES.length]; }
export function avatar(u, size = 36, extra = '') {
  const name = (u && (u.name || (u.prof && u.prof.name))) || '?';
  const photo = u && (u.photo || (u.prof && u.prof.photo));
  const st = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px`;
  if (photo && /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)) {
    return `<span class="av ${extra}" style="${st}"><img src="${photo}" alt=""></span>`;
  }
  return `<span class="av ${extra}" style="${st};background:hsl(${hue(u && u.uid)} 55% 42%)" aria-hidden="true">${esc(initials(name))}</span>`;
}
export function ago(ts) {
  if (!ts) return '';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
export function clock(ts) { return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); }
export function dur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}
export function bytes(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }

// ---- icons: Material Symbols Outlined (the UI template's icon set), self-hosted subset
const IC = {
  home: 'dashboard', compass: 'explore', plus: 'add', chat: 'chat', bell: 'notifications', user: 'person', gear: 'settings',
  shield: 'shield', crown: 'workspace_premium', mic: 'mic', micoff: 'mic_off', cam: 'videocam', camoff: 'videocam_off',
  screen: 'present_to_all', hand: 'back_hand', smile: 'add_reaction', board: 'draw', rec: 'radio_button_checked',
  leave: 'call_end', people: 'group', file: 'description', poll: 'bar_chart', more: 'more_horiz', search: 'search',
  lock: 'lock', globe: 'public', send: 'send', attach: 'attach_file', x: 'close', check: 'check', phone: 'call',
  link: 'link', chart: 'analytics', flag: 'flag', download: 'download', pause: 'pause', play: 'play_arrow', stop: 'stop',
  sun: 'light_mode', moon: 'dark_mode', wifi: 'wifi', menu: 'menu', back: 'arrow_back', logout: 'logout',
  copy: 'content_copy', trash: 'delete', star: 'star', image: 'image', pdf: 'picture_as_pdf', folder: 'folder_open',
  videocall: 'video_call', pin: 'push_pin', flip: 'cameraswitch', apps: 'apps', sound: 'volume_up', upload: 'upload', invite: 'person_add', groups: 'groups', school: 'school', live: 'live_tv',
};
export function ic(name, cls = '') { return `<span class="ic material-symbols-outlined ${cls}" aria-hidden="true">${IC[name] || name}</span>`; }

// ---- toast / modal
export function toast(msg, kind = '', ms = 4000, action) {
  const box = $('#toasts'); if (!box) return;
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button class="btn sm">${esc(action.label)}</button>` : '') + `<button class="x" aria-label="Dismiss">${ic('x')}</button>`;
  box.appendChild(t);
  const close = () => { t.classList.add('out'); setTimeout(() => t.remove(), 250); };
  t.querySelector('.x').onclick = close;
  if (action) t.querySelector('.btn').onclick = () => { action.run(); close(); };
  setTimeout(close, ms);
}
export function modal(html, { onMount, wide, dismiss = true } = {}) {
  const root = $('#modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-bg';
  wrap.innerHTML = `<div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  root.appendChild(wrap);
  const close = () => { wrap.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape' && dismiss) close(); };
  document.addEventListener('keydown', key);
  wrap.addEventListener('click', (e) => { if (e.target === wrap && dismiss) close(); if (e.target.closest('[data-close]')) close(); });
  const el = wrap.firstElementChild;
  if (onMount) onMount(el, close);
  setTimeout(() => { const f = el.querySelector('[autofocus], input, textarea, select, button.primary'); if (f) f.focus(); }, 30);
  return close;
}
export function confirmBox(title, text, okLabel = 'OK', danger) {
  return new Promise((res) => {
    modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row end"><button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button></div>`, {
      onMount: (el, close) => {
        el.querySelector('[data-ok]').onclick = () => { close(); res(true); };
        el.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => res(false)));
      },
    });
  });
}
export function promptBox(title, label, { value = '', type = 'text', okLabel = 'OK', placeholder = '' } = {}) {
  return new Promise((res) => {
    modal(`<h2>${esc(title)}</h2><label class="fld"><span>${esc(label)}</span><input type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" autofocus></label><div class="row end"><button class="btn" data-close>Cancel</button><button class="btn primary" data-ok>${esc(okLabel)}</button></div>`, {
      onMount: (el, close) => {
        const inp = el.querySelector('input');
        const ok = () => { close(); res(inp.value); };
        el.querySelector('[data-ok]').onclick = ok;
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
        el.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => res(null)));
      },
    });
  });
}

// ---- notifications (in-app centre + desktop) and sounds
let actx;
export function beep(kind = 'msg') {
  if (!store.settings().sounds) return;
  try {
    actx = actx || new AudioContext();
    const seq = { msg: [[880, 0.06]], join: [[660, 0.08], [990, 0.1]], leave: [[700, 0.08], [440, 0.1]], ring: [[740, 0.25], [0, 0.1], [740, 0.25]], alert: [[520, 0.12], [520, 0.12]], hand: [[1046, 0.1]] }[kind] || [[880, 0.06]];
    let t = actx.currentTime;
    for (const [f, d] of seq) {
      if (f) {
        const o = actx.createOscillator(), g = actx.createGain();
        o.frequency.value = f; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
      }
      t += d + 0.03;
    }
  } catch (e) {}
}
export function notify(title, body, { kind = 'info', link = '', sound = 'msg', desktop = true, save = true } = {}) {
  if (save) {
    store.push('notifs', { id: Math.random().toString(36).slice(2), title, body, kind, link, ts: Date.now(), read: false }, 150);
    window.dispatchEvent(new Event('vsr-notifs'));
  }
  if (sound) beep(sound);
  const s = store.settings();
  if (desktop && s.notifyDesktop && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const n = new Notification(title, { body, icon: '/assets/icon-192.png', tag: kind + title });
      n.onclick = () => { window.focus(); if (link) location.hash = link; n.close(); };
    } catch (e) {}
  }
  if (window.vinDesktop && window.vinDesktop.attention && document.hidden) window.vinDesktop.attention();
}
export function downloadText(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
// Resize a picked image to a small square JPEG data URL (for profile photos).
export function shrinkImage(file, size = 96) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = cv.height = size;
      const c = cv.getContext('2d');
      const s = Math.min(img.width, img.height);
      c.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      res(cv.toDataURL('image/jpeg', 0.8));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}
