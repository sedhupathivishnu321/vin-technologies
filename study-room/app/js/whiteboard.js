// Shared whiteboard with pages and pasted images. Strokes use a fixed logical canvas
// (1600 x 1000) so every screen shows the same drawing; strokes stream to peers while drawn.
// Images (paste with Ctrl+V, drag a file in, or the Image button) are shrunk to fit the
// peer-to-peer channels and can be moved / resized with the Select tool.
import { randId } from './crypto.js';

const W = 1600, H = 1000;
const COLORS = ['#111827', '#dc2626', '#2563eb', '#16a34a', '#d97706', '#9333ea', '#ffffff'];
const MAX_IMG_CHARS = 200000; // data-URL length that still fits one data-channel / broker message
const imgCache = new Map();

const TOOLS = [
  ['select', 'Select, move and resize images', 'arrow_selector_tool'],
  ['pen', 'Pen', 'edit'], ['hl', 'Highlighter', 'ink_highlighter'], ['eraser', 'Eraser', 'ink_eraser'],
  ['line', 'Line', 'horizontal_rule'], ['arrow', 'Arrow', 'arrow_outward'], ['rect', 'Rectangle', 'rectangle'],
  ['ellipse', 'Ellipse', 'circle'], ['text', 'Text', 'title'],
];
const svg = (name) => `<span class="material-symbols-outlined" aria-hidden="true">${name}</span>`;

export class Whiteboard {
  constructor(host, room, { esc }) {
    this.room = room; this.host = host; this.esc = esc;
    this.tool = 'pen'; this.color = COLORS[0]; this.size = 4;
    this.pg = (room.wbPages[0] || { id: 'p1' }).id;
    host.innerHTML = `
      <div class="wb-bar" role="toolbar" aria-label="Whiteboard tools">
        ${TOOLS.map(([t, l, d]) => `<button class="wb-t${t === 'pen' ? ' on' : ''}" data-tool="${t}" title="${l}" aria-label="${l}">${svg(d)}</button>`).join('')}
        <label class="wb-t" title="Insert image (or paste with Ctrl+V / drop a file)" aria-label="Insert image">${svg('add_photo_alternate')}<input type="file" accept="image/*" hidden class="wb-file"></label>
        <span class="wb-sep"></span>
        ${COLORS.map((c, i) => `<button class="wb-c${i === 0 ? ' on' : ''}" data-color="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}
        <input class="wb-size" type="range" min="1" max="24" value="4" aria-label="Stroke width">
        <span class="wb-sep"></span>
        <button class="wb-a" data-act="undo" title="Undo my last stroke on this page">Undo</button>
        <button class="wb-a" data-act="clear" title="Clear this page">Clear</button>
        <button class="wb-a" data-act="png" title="Download this page as PNG">Save PNG</button>
        <span class="wb-lock"></span><button class="wb-a wb-take" data-act="take" title="Draw on the board yourself" hidden>Take over drawing</button>
      </div>
      <div class="wb-stage"><canvas></canvas><div class="wb-hint" hidden>Paste an image with <b>Ctrl+V</b> or drop it here</div></div>
      <div class="wb-pages" role="navigation" aria-label="Whiteboard pages">
        <button class="wb-a" data-act="prev" aria-label="Previous page">${svg('chevron_left')}</button>
        <span class="wb-pl"></span>
        <button class="wb-a" data-act="next" aria-label="Next page">${svg('chevron_right')}</button>
        <button class="wb-a" data-act="add" title="Add a page">+ Page</button>
        <button class="wb-a" data-act="delpage" title="Delete this page">Delete page</button>
        <span class="wb-tabs"></span>
      </div>`;
    this.stage = host.querySelector('.wb-stage');
    this.cv = host.querySelector('canvas');
    this.ctx = this.cv.getContext('2d');
    this.lockEl = host.querySelector('.wb-lock');
    this.hint = host.querySelector('.wb-hint');
    host.querySelector('.wb-bar').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tool) { this.setTool(b.dataset.tool); }
      if (b.dataset.color) { this.color = b.dataset.color; host.querySelectorAll('.wb-c').forEach((x) => x.classList.toggle('on', x === b)); }
      if (b.dataset.act === 'undo') room.wbUndo(this.pg);
      if (b.dataset.act === 'clear' && room.canDraw() && confirm('Clear this page for everyone?')) room.wbClear(this.pg);
      if (b.dataset.act === 'take') room.setPresenter(room.me);
      if (b.dataset.act === 'png') this.download();
    });
    host.querySelector('.wb-pages').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act],[data-pg]'); if (!b) return;
      const ids = room.wbPages.map((p) => p.id), i = ids.indexOf(this.pg);
      if (b.dataset.pg) this.setPage(b.dataset.pg);
      else if (b.dataset.act === 'prev' && i > 0) this.setPage(ids[i - 1]);
      else if (b.dataset.act === 'next' && i < ids.length - 1) this.setPage(ids[i + 1]);
      else if (b.dataset.act === 'add') { const id = room.wbAddPage(); if (id) this.setPage(id); else if (room.canDraw()) alert('Up to 30 pages.'); }
      else if (b.dataset.act === 'delpage') {
        if (!room.canDraw()) return;
        if (room.wbPages.length <= 1) { alert('The board needs at least one page.'); return; }
        if (confirm('Delete this page and everything on it, for everyone?')) room.wbDeletePage(this.pg);
      }
    });
    host.querySelector('.wb-size').addEventListener('input', (e) => { this.size = +e.target.value; });
    host.querySelector('.wb-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) this.insertImage(f); e.target.value = ''; });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.stage);
    this.bind();
    this.onFull = () => this.redraw(); this.onOne = (e) => { if (!e.detail || (e.detail.pg || 'p1') === this.pg) this.schedule(); };
    this.onPages = () => { if (!room.wbPages.find((p) => p.id === this.pg)) this.pg = room.wbPages[0].id; this.drawPages(); this.redraw(); };
    this.onGoto = (e) => { if (room.wbPages.find((p) => p.id === e.detail)) this.setPage(e.detail); };
    this.onUpd = () => this.updLock();
    room.addEventListener('wb-full', this.onFull); room.addEventListener('wb', this.onOne);
    room.addEventListener('wb-pages', this.onPages); room.addEventListener('wb-goto', this.onGoto);
    room.addEventListener('update', this.onUpd);
    // paste images while the board is visible
    this.onPaste = (e) => {
      if (!this.visible() || /^(INPUT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) return;
      const item = [...(e.clipboardData ? e.clipboardData.items : [])].find((x) => x.type.startsWith('image/'));
      if (!item) return;
      e.preventDefault();
      this.insertImage(item.getAsFile());
    };
    document.addEventListener('paste', this.onPaste);
    this.stage.addEventListener('dragover', (e) => { e.preventDefault(); this.hint.hidden = false; });
    this.stage.addEventListener('dragleave', () => { this.hint.hidden = true; });
    this.stage.addEventListener('drop', (e) => {
      e.preventDefault(); this.hint.hidden = true;
      const f = [...(e.dataTransfer ? e.dataTransfer.files : [])].find((x) => x.type.startsWith('image/'));
      if (f) this.insertImage(f, this.pt(e));
    });
    if (room.wbShow.pg && room.wbPages.find((p) => p.id === room.wbShow.pg)) this.pg = room.wbShow.pg;
    this.resize(); this.updLock(); this.drawPages();
  }
  visible() { return this.host.offsetParent !== null && !this.host.hidden; }
  setTool(t) {
    this.tool = t;
    this.host.querySelectorAll('.wb-t[data-tool]').forEach((x) => x.classList.toggle('on', x.dataset.tool === t));
    this.updLock();
  }
  setPage(id) { this.pg = id; if (this.room.canDraw()) this.room.wbGotoAll(id); // everyone follows the presenter
    this.sel = null; this.drawPages(); this.redraw(); }
  drawPages() {
    const pages = this.room.wbPages, i = pages.findIndex((p) => p.id === this.pg);
    this.host.querySelector('.wb-pl').textContent = `Page ${i + 1} of ${pages.length}`;
    this.host.querySelector('[data-act="prev"]').disabled = i <= 0;
    this.host.querySelector('[data-act="next"]').disabled = i >= pages.length - 1;
    this.host.querySelector('[data-act="delpage"]').hidden = pages.length <= 1;
    const counts = {};
    for (const s of this.room.wb) counts[s.pg || 'p1'] = (counts[s.pg || 'p1'] || 0) + 1;
    this.host.querySelector('.wb-tabs').innerHTML = pages.length > 1 ? pages.map((p, k) => `<button class="wb-tab${p.id === this.pg ? ' on' : ''}" data-pg="${this.esc(p.id)}" title="${this.esc(p.name)} (${counts[p.id] || 0} items)">${k + 1}</button>`).join('') : '';
  }
  updLock() {
    const can = this.room.canDraw();
    const p = this.room.members.get(this.room.presenterUid());
    this.host.classList.toggle('view', !can);
    this.lockEl.textContent = can ? '' : 'View only. ' + (p ? p.prof.name : 'The host') + ' is presenting.';
    this.lockEl.title = this.lockEl.textContent;
    this.host.querySelector('.wb-take').hidden = can || !this.room.canModerate();
    if (!can) { this.sel = null; this.drag = null; this.cur = null; const t = this.stage.querySelector('.wb-text'); if (t) t.remove(); }
    this.cv.style.cursor = !can ? 'not-allowed' : this.tool === 'select' ? 'default' : 'crosshair';
    if (this.host.querySelector('.wb-pages')) this.drawPages();
  }
  destroy() {
    this.ro.disconnect();
    document.removeEventListener('paste', this.onPaste);
    const r = this.room;
    r.removeEventListener('wb-full', this.onFull); r.removeEventListener('wb', this.onOne);
    r.removeEventListener('wb-pages', this.onPages); r.removeEventListener('wb-goto', this.onGoto);
    r.removeEventListener('update', this.onUpd);
  }
  resize() {
    const r = this.stage.getBoundingClientRect();
    const scale = Math.min(r.width / W, r.height / H) || 0.5;
    const dpr = window.devicePixelRatio || 1;
    this.cv.style.width = W * scale + 'px'; this.cv.style.height = H * scale + 'px';
    this.cv.width = Math.round(W * scale * dpr); this.cv.height = Math.round(H * scale * dpr);
    this.k = scale * dpr;
    this.redraw();
  }
  schedule() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.redraw(); }); }
  pageStrokes() { return this.room.wb.filter((s) => (s.pg || 'p1') === this.pg); }
  redraw() {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(this.k, 0, 0, this.k, 0, 0);
    for (const s of this.pageStrokes()) drawStroke(c, s, () => this.schedule());
    if (this.cur) drawStroke(c, this.cur);
    const sel = this.sel && this.room.wb.find((s) => s.id === this.sel);
    if (sel) {
      const [x1, y1, x2, y2] = sel.pts;
      c.save(); c.strokeStyle = '#2563eb'; c.lineWidth = 2; c.setLineDash([8, 6]);
      c.strokeRect(x1, y1, x2 - x1, y2 - y1); c.setLineDash([]);
      c.fillStyle = '#2563eb'; c.fillRect(x2 - 9, y2 - 9, 18, 18); c.restore();
    }
    if (this.host.querySelector('.wb-tabs')) this.drawPagesSoon();
  }
  drawPagesSoon() { clearTimeout(this.dpT); this.dpT = setTimeout(() => this.drawPages(), 300); }
  pt(e) {
    const r = this.cv.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)];
  }
  imageAt(x, y) {
    const list = this.pageStrokes().filter((s) => s.tool === 'img');
    for (let i = list.length - 1; i >= 0; i--) {
      const [x1, y1, x2, y2] = list[i].pts;
      if (x >= x1 && x <= x2 && y >= y1 && y <= y2) return list[i];
    }
    return null;
  }
  bind() {
    let last = 0;
    this.cv.addEventListener('pointerdown', (e) => {
      if (!this.room.canDraw()) return;
      const [x, y] = this.pt(e);
      if (this.tool === 'select') {
        const img = this.imageAt(x, y);
        this.sel = img ? img.id : null;
        if (img) {
          const [x1, y1, x2, y2] = img.pts;
          const resize = Math.abs(x - x2) < 28 && Math.abs(y - y2) < 28;
          this.drag = { id: img.id, mode: resize ? 'resize' : 'move', sx: x, sy: y, pts: img.pts.slice(), ar: (x2 - x1) / Math.max(1, y2 - y1) };
          this.cv.setPointerCapture(e.pointerId);
        }
        this.redraw();
        return;
      }
      if (this.tool === 'text') { this.textAt(x, y, e); return; }
      this.cv.setPointerCapture(e.pointerId);
      this.cur = { id: randId(), pg: this.pg, tool: this.tool, color: this.color, w: this.tool === 'hl' ? this.size * 4 : this.tool === 'eraser' ? this.size * 5 : this.size, pts: [x, y, x, y] };
    });
    this.cv.addEventListener('pointermove', (e) => {
      const [x, y] = this.pt(e);
      if (this.drag) {
        const d = this.drag, s = this.room.wb.find((q) => q.id === d.id); if (!s) return;
        const [x1, y1, x2, y2] = d.pts;
        if (d.mode === 'move') { const dx = x - d.sx, dy = y - d.sy; s.pts = [x1 + dx, y1 + dy, x2 + dx, y2 + dy]; }
        else { const w = Math.max(40, x - x1); s.pts = [x1, y1, x1 + w, y1 + w / d.ar]; }
        this.schedule();
        if (Date.now() - last > 120) { last = Date.now(); this.room.wbMove(s.id, s.pts.map(Math.round)); }
        return;
      }
      if (this.tool === 'select') { const img = this.imageAt(x, y); this.cv.style.cursor = img ? (Math.abs(x - img.pts[2]) < 28 && Math.abs(y - img.pts[3]) < 28 ? 'nwse-resize' : 'move') : 'default'; return; }
      if (!this.cur) return;
      if (['line', 'arrow', 'rect', 'ellipse'].includes(this.cur.tool)) { this.cur.pts = [this.cur.pts[0], this.cur.pts[1], x, y]; }
      else this.cur.pts.push(x, y);
      this.schedule();
      if (Date.now() - last > (this.room.large ? 150 : 60)) { last = Date.now(); this.room.wbStroke({ ...this.cur, pts: this.cur.pts.slice(), live: true }); }
    });
    const end = () => {
      if (this.drag) {
        const s = this.room.wb.find((q) => q.id === this.drag.id);
        if (s) this.room.wbMove(s.id, s.pts.map(Math.round));
        this.drag = null; return;
      }
      if (!this.cur) return;
      const s = this.cur; this.cur = null;
      this.room.wbStroke({ ...s, live: false });
      this.redraw();
    };
    this.cv.addEventListener('pointerup', end); this.cv.addEventListener('pointercancel', end);
    this.cv.addEventListener('keydown', (e) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel) {
        const s = this.room.wb.find((q) => q.id === this.sel);
        if (s && this.room.canDraw()) {
          this.room.wb = this.room.wb.filter((q) => q.id !== s.id);
          this.room.bcast({ t: 'wb-undo', id: s.id }); this.sel = null; this.redraw();
        }
      }
    });
    this.cv.tabIndex = 0;
  }
  textAt(x, y, e) {
    const inp = document.createElement('input');
    inp.className = 'wb-text'; inp.placeholder = 'Type, then Enter';
    const r = this.stage.getBoundingClientRect();
    inp.style.left = (e.clientX - r.left) + 'px'; inp.style.top = (e.clientY - r.top - 14) + 'px';
    this.stage.appendChild(inp); setTimeout(() => inp.focus());
    let over = false; // removing the box fires blur, which used to add the text a second time
    const done = (ok) => {
      if (over) return; over = true;
      if (ok && inp.value.trim()) this.room.wbStroke({ id: randId(), pg: this.pg, tool: 'text', color: this.color, w: Math.max(14, this.size * 5), pts: [x, y], text: inp.value.slice(0, 300) });
      inp.remove(); this.redraw();
    };
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  }
  // Shrink an image until its data URL fits one message, then place it on the current page.
  async insertImage(file, at) {
    if (!this.room.canDraw()) return;
    if (!file || !file.type.startsWith('image/')) return;
    let src, iw, ih;
    try { ({ src, iw, ih } = await shrinkToFit(file)); } catch (e) { alert('That image could not be read.'); return; }
    if (!src) { alert('That image is too detailed to share. Try a smaller screenshot.'); return; }
    // fit within 60% of the board, centred (or at the drop point)
    const s = Math.min((W * 0.6) / iw, (H * 0.6) / ih, 1.5);
    const w = Math.round(iw * s), h = Math.round(ih * s);
    const cx = at ? at[0] : W / 2, cy = at ? at[1] : H / 2;
    const x1 = Math.max(0, Math.min(W - w, Math.round(cx - w / 2))), y1 = Math.max(0, Math.min(H - h, Math.round(cy - h / 2)));
    const stroke = { id: randId(), pg: this.pg, tool: 'img', src, pts: [x1, y1, x1 + w, y1 + h] };
    this.room.wbStroke(stroke);
    this.room.emit('wb', stroke);
    this.setTool('select'); this.sel = stroke.id; this.redraw();
  }
  download() {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
    const lc = layer.getContext('2d');
    for (const s of this.pageStrokes()) drawStroke(lc, s);
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.drawImage(layer, 0, 0);
    const n = this.room.wbPages.findIndex((p) => p.id === this.pg) + 1;
    const a = document.createElement('a');
    a.download = 'whiteboard-page' + n + '-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.png';
    a.href = cv.toDataURL('image/png'); a.click();
  }
}

// Long text continues on the next line instead of running off the board.
function wrapText(c, text, max) {
  const out = []; let line = '';
  for (let w of text.split(/\s+/)) {
    if (line && c.measureText(line + ' ' + w).width > max) { out.push(line); line = ''; }
    while (c.measureText(w).width > max && w.length > 1) { let n = w.length; while (n > 1 && c.measureText(w.slice(0, n)).width > max) n--; out.push(w.slice(0, n)); w = w.slice(n); }
    line = line ? line + ' ' + w : w;
  }
  if (line) out.push(line);
  return out;
}
async function shrinkToFit(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  URL.revokeObjectURL(url);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  for (const max of [1280, 1024, 800, 640, 480]) {
    const k = Math.min(1, max / Math.max(iw, ih));
    const cv = document.createElement('canvas'); cv.width = Math.round(iw * k); cv.height = Math.round(ih * k);
    const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, 0, 0, cv.width, cv.height);
    for (const q of [0.82, 0.7, 0.55]) {
      const src = cv.toDataURL('image/jpeg', q);
      if (src.length <= MAX_IMG_CHARS) return { src, iw: cv.width, ih: cv.height };
    }
  }
  return { src: null, iw, ih };
}

export function drawStroke(c, s, onLoad) {
  const p = s.pts || [];
  if (s.tool === 'img') {
    let im = imgCache.get(s.id);
    if (!im || im.src !== s.src) {
      im = new Image(); im.src = s.src; imgCache.set(s.id, im);
      if (onLoad) im.onload = onLoad;
    }
    if (im.complete && im.naturalWidth) c.drawImage(im, p[0], p[1], p[2] - p[0], p[3] - p[1]);
    else if (onLoad && !im.onload) im.onload = onLoad;
    return;
  }
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = s.color; c.fillStyle = s.color; c.lineWidth = s.w;
  if (s.tool === 'hl') c.globalAlpha = 0.3;
  if (s.tool === 'eraser') c.globalCompositeOperation = 'destination-out';
  if (s.tool === 'text') {
    c.font = `600 ${s.w}px "Instrument Sans", system-ui, sans-serif`; c.textBaseline = 'middle';
    wrapText(c, s.text || '', Math.max(160, W - p[0] - 20)).forEach((l, i) => c.fillText(l, p[0], p[1] + i * s.w * 1.25));
  } else if (s.tool === 'rect') {
    c.strokeRect(Math.min(p[0], p[2]), Math.min(p[1], p[3]), Math.abs(p[2] - p[0]), Math.abs(p[3] - p[1]));
  } else if (s.tool === 'ellipse') {
    c.beginPath();
    c.ellipse((p[0] + p[2]) / 2, (p[1] + p[3]) / 2, Math.abs(p[2] - p[0]) / 2, Math.abs(p[3] - p[1]) / 2, 0, 0, Math.PI * 2);
    c.stroke();
  } else if (s.tool === 'line' || s.tool === 'arrow') {
    c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[2], p[3]); c.stroke();
    if (s.tool === 'arrow') {
      const a = Math.atan2(p[3] - p[1], p[2] - p[0]), L = 14 + s.w * 2;
      c.beginPath(); c.moveTo(p[2], p[3]);
      c.lineTo(p[2] - L * Math.cos(a - 0.45), p[3] - L * Math.sin(a - 0.45));
      c.lineTo(p[2] - L * Math.cos(a + 0.45), p[3] - L * Math.sin(a + 0.45));
      c.closePath(); c.fill();
    }
  } else if (p.length >= 2) {
    c.beginPath(); c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2;
      c.quadraticCurveTo(p[i], p[i + 1], mx, my);
    }
    c.lineTo(p[p.length - 2], p[p.length - 1]);
    c.stroke();
  }
  c.restore();
}
