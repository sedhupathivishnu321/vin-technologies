// Shared whiteboard. Strokes use a fixed logical canvas (1600 x 1000) so every screen size
// shows the same drawing; strokes stream to peers while being drawn.
import { randId } from './crypto.js';

const W = 1600, H = 1000;
const COLORS = ['#111827', '#dc2626', '#2563eb', '#16a34a', '#d97706', '#9333ea', '#ffffff'];

export class Whiteboard {
  constructor(host, room, { esc }) {
    this.room = room; this.tool = 'pen'; this.color = COLORS[0]; this.size = 4;
    host.innerHTML = `
      <div class="wb-bar" role="toolbar" aria-label="Whiteboard tools">
        ${[['pen', 'Pen', 'M3 21l3-1 11-11-2-2L4 18z'], ['hl', 'Highlighter', 'M4 20h6M14 4l6 6-9 9H5v-6z'], ['eraser', 'Eraser', 'M7 21h10M5 15l8-8 6 6-6 6H9z'],
          ['line', 'Line', 'M4 20L20 4'], ['arrow', 'Arrow', 'M4 20L20 4M12 4h8v8'], ['rect', 'Rectangle', 'M4 6h16v12H4z'], ['ellipse', 'Ellipse', 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z'], ['text', 'Text', 'M5 5h14M12 5v14']]
          .map(([t, l, d]) => `<button class="wb-t${t === 'pen' ? ' on' : ''}" data-tool="${t}" title="${l}" aria-label="${l}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg></button>`).join('')}
        <span class="wb-sep"></span>
        ${COLORS.map((c, i) => `<button class="wb-c${i === 0 ? ' on' : ''}" data-color="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}
        <input class="wb-size" type="range" min="1" max="24" value="4" aria-label="Stroke width">
        <span class="wb-sep"></span>
        <button class="wb-a" data-act="undo" title="Undo my last stroke">Undo</button>
        <button class="wb-a" data-act="clear" title="Clear board (host/moderator)">Clear</button>
        <button class="wb-a" data-act="png" title="Download as PNG">Save PNG</button>
        <span class="wb-lock"></span>
      </div>
      <div class="wb-stage"><canvas></canvas></div>`;
    this.esc = esc;
    this.stage = host.querySelector('.wb-stage');
    this.cv = host.querySelector('canvas');
    this.ctx = this.cv.getContext('2d');
    this.lockEl = host.querySelector('.wb-lock');
    host.querySelector('.wb-bar').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tool) { this.tool = b.dataset.tool; host.querySelectorAll('.wb-t').forEach((x) => x.classList.toggle('on', x === b)); }
      if (b.dataset.color) { this.color = b.dataset.color; host.querySelectorAll('.wb-c').forEach((x) => x.classList.toggle('on', x === b)); }
      if (b.dataset.act === 'undo') room.wbUndo();
      if (b.dataset.act === 'clear') { if (room.canModerate()) { if (confirm('Clear the whole whiteboard for everyone?')) room.wbClear(); } else alert('Only the host or a moderator can clear the board.'); }
      if (b.dataset.act === 'png') this.download();
    });
    host.querySelector('.wb-size').addEventListener('input', (e) => { this.size = +e.target.value; });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.stage);
    this.bind();
    this.onFull = () => this.redraw(); this.onOne = () => this.schedule();
    room.addEventListener('wb-full', this.onFull); room.addEventListener('wb', this.onOne);
    this.onUpd = () => this.updLock(); room.addEventListener('update', this.onUpd);
    this.resize(); this.updLock();
  }
  updLock() {
    const can = this.room.canDraw();
    this.lockEl.textContent = can ? '' : 'View only: the host has limited drawing to hosts and moderators';
    this.cv.style.cursor = can ? 'crosshair' : 'not-allowed';
  }
  destroy() {
    this.ro.disconnect();
    this.room.removeEventListener('wb-full', this.onFull); this.room.removeEventListener('wb', this.onOne);
    this.room.removeEventListener('update', this.onUpd);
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
  redraw() {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.setTransform(this.k, 0, 0, this.k, 0, 0);
    for (const s of this.room.wb) drawStroke(c, s);
    if (this.cur) drawStroke(c, this.cur);
  }
  pt(e) {
    const r = this.cv.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)];
  }
  bind() {
    let last = 0;
    this.cv.addEventListener('pointerdown', (e) => {
      if (!this.room.canDraw()) return;
      const [x, y] = this.pt(e);
      if (this.tool === 'text') { this.textAt(x, y, e); return; }
      this.cv.setPointerCapture(e.pointerId);
      this.cur = { id: randId(), tool: this.tool, color: this.color, w: this.tool === 'hl' ? this.size * 4 : this.tool === 'eraser' ? this.size * 5 : this.size, pts: [x, y, x, y] };
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (!this.cur) return;
      const [x, y] = this.pt(e);
      if (['line', 'arrow', 'rect', 'ellipse'].includes(this.cur.tool)) { this.cur.pts = [this.cur.pts[0], this.cur.pts[1], x, y]; }
      else this.cur.pts.push(x, y);
      this.schedule();
      if (Date.now() - last > 60) { last = Date.now(); this.room.wbStroke({ ...this.cur, pts: this.cur.pts.slice(), live: true }); }
    });
    const end = () => {
      if (!this.cur) return;
      const s = this.cur; this.cur = null;
      this.room.wbStroke({ ...s, live: false });
      this.redraw();
    };
    this.cv.addEventListener('pointerup', end); this.cv.addEventListener('pointercancel', end);
  }
  textAt(x, y, e) {
    const inp = document.createElement('input');
    inp.className = 'wb-text'; inp.placeholder = 'Type, then Enter';
    const r = this.stage.getBoundingClientRect();
    inp.style.left = (e.clientX - r.left) + 'px'; inp.style.top = (e.clientY - r.top - 14) + 'px';
    this.stage.appendChild(inp); inp.focus();
    const done = (ok) => {
      if (ok && inp.value.trim()) this.room.wbStroke({ id: randId(), tool: 'text', color: this.color, w: Math.max(14, this.size * 5), pts: [x, y], text: inp.value.slice(0, 300) });
      inp.remove(); this.redraw();
    };
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  }
  download() {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const layer = document.createElement('canvas'); layer.width = W; layer.height = H;
    const lc = layer.getContext('2d');
    for (const s of this.room.wb) drawStroke(lc, s);
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.drawImage(layer, 0, 0);
    const a = document.createElement('a');
    a.download = 'whiteboard-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.png';
    a.href = cv.toDataURL('image/png'); a.click();
  }
}

export function drawStroke(c, s) {
  const p = s.pts || [];
  c.save();
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = s.color; c.fillStyle = s.color; c.lineWidth = s.w;
  if (s.tool === 'hl') c.globalAlpha = 0.3;
  if (s.tool === 'eraser') c.globalCompositeOperation = 'destination-out';
  if (s.tool === 'text') {
    c.font = `600 ${s.w}px Inter, system-ui, sans-serif`; c.textBaseline = 'middle';
    c.fillText(s.text || '', p[0], p[1]);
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
