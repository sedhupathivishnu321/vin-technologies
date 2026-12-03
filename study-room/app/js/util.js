import * as store from './store.js';

export const $ = (s, r = document) => r.querySelector(s);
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

// ---- icons (inline SVG, stroke style)
const IC = {
  home: 'M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z',
  compass: 'M12 21a9 9 0 100-18 9 9 0 000 18zM15.5 8.5l-2 5-5 2 2-5z',
  plus: 'M12 5v14M5 12h14',
  chat: 'M4 5h16v11H8l-4 4z',
  bell: 'M6 16V11a6 6 0 1112 0v5l2 2H4zM10 20a2 2 0 004 0',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.6 1.6 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.6 1.6 0 00-2.7 1.1V21a2 2 0 11-4 0v-.1a1.6 1.6 0 00-2.7-1.1l-.1.1a2 2 0 11-2.8-2.8l.1-.1A1.6 1.6 0 004.6 15H4.5a2 2 0 110-4h.1a1.6 1.6 0 001.1-2.7l-.1-.1a2 2 0 112.8-2.8l.1.1A1.6 1.6 0 0011 4.6V4.5a2 2 0 114 0v.1a1.6 1.6 0 002.7 1.1l.1-.1a2 2 0 112.8 2.8l-.1.1A1.6 1.6 0 0019.4 9h.1a2 2 0 110 4h-.1z',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  crown: 'M3 8l4 4 5-7 5 7 4-4-2 11H5z',
  mic: 'M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3',
  micoff: 'M3 3l18 18M9 9v3a3 3 0 005.1 2.1M15 9.3V6a3 3 0 00-5.9-.8M17 16.9A7 7 0 015 11M19 11a7 7 0 01-.6 2.9M12 18v3',
  cam: 'M3 7h12v10H3zM15 10l6-3v10l-6-3',
  camoff: 'M3 3l18 18M15 11V7H7M3 7v10h12v-2M15 10l6-3v10l-6-3',
  screen: 'M3 4h18v12H3zM8 20h8M12 16v4',
  hand: 'M8 13V5.5a1.5 1.5 0 013 0V12M11 11V4.5a1.5 1.5 0 013 0V11M14 11V5.5a1.5 1.5 0 013 0V14a7 7 0 01-7 7 6 6 0 01-5-3l-2.5-4.5a1.5 1.5 0 012.6-1.5L8 15',
  smile: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
  board: 'M3 4h18v13H3zM8 21l4-4 4 4',
  rec: 'M12 17a5 5 0 100-10 5 5 0 000 10z',
  leave: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  people: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M16 3a4 4 0 010 8M22 21a7 7 0 00-5-6.7',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  poll: 'M5 20V10M12 20V4M19 20v-7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18',
  send: 'M4 12l16-8-6 16-2-7z',
  attach: 'M20 11l-8.5 8.5a5 5 0 01-7-7L13 4a3.5 3.5 0 015 5l-8.5 8.5a2 2 0 01-3-3L14 7',
  x: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12l5 5 9-10',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  download: 'M12 4v12M7 11l5 5 5-5M5 20h14',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l13 8-13 8z',
  stop: 'M6 6h12v12H6z',
  sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 13A9 9 0 1111 3a7 7 0 0010 10z',
  wifi: 'M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M12 20h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',
  back: 'M15 18l-6-6 6-6',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
};
export function ic(name, cls = '') { return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[name] || ''}"/></svg>`; }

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
