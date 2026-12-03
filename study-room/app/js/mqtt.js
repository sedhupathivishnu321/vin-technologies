// Minimal MQTT 3.1.1 client over WebSocket (QoS 0, retain, last-will, auto-reconnect).
// Written in-house so the site loads no third-party script.
const te = new TextEncoder();
const td = new TextDecoder();

function encLen(n) {
  const out = [];
  do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; out.push(b); } while (n > 0);
  return out;
}
function str(s) { const b = te.encode(s); return [b.length >> 8, b.length & 255, ...b]; }
function packet(type, flags, body) {
  const head = [(type << 4) | flags, ...encLen(body.length)];
  const p = new Uint8Array(head.length + body.length);
  p.set(head, 0); p.set(body, head.length);
  return p;
}
function concat(parts) {
  let n = 0; for (const p of parts) n += p.length;
  const o = new Uint8Array(n); let i = 0;
  for (const p of parts) { o.set(p, i); i += p.length; }
  return o;
}
function toBytes(x) {
  if (x == null) return new Uint8Array(0);
  if (x instanceof Uint8Array) return x;
  return te.encode(typeof x === 'string' ? x : JSON.stringify(x));
}

export class MqttClient {
  constructor(url, { clientId, will, keepalive = 30, onMessage, onConnect, onStatus } = {}) {
    this.url = url;
    this.clientId = clientId || 'vsr' + Math.random().toString(36).slice(2, 12);
    this.will = will; this.keepalive = keepalive;
    this.onMessage = onMessage || (() => {});
    this.onConnect = onConnect || (() => {});
    this.onStatus = onStatus || (() => {});
    this.subs = new Set();
    this.pid = 1; this.buf = new Uint8Array(0);
    this.connected = false; this.closed = false; this.backoff = 1000;
    this.queue = [];
    this._open();
  }
  _open() {
    if (this.closed) return;
    let ws;
    try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { this._retry(); return; }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.onStatus('connecting');
    ws.onopen = () => {
      const flagsWill = this.will ? (0x04 | (this.will.retain ? 0x20 : 0)) : 0;
      let body = [...str('MQTT'), 4, 0x02 | flagsWill, this.keepalive >> 8, this.keepalive & 255, ...str(this.clientId)];
      if (this.will) {
        const p = toBytes(this.will.payload);
        body = body.concat(str(this.will.topic), [p.length >> 8, p.length & 255], ...p);
      }
      ws.send(packet(1, 0, Uint8Array.from(body)));
    };
    ws.onmessage = (ev) => { this.buf = concat([this.buf, new Uint8Array(ev.data)]); this._parse(); };
    ws.onclose = () => {
      const was = this.connected;
      this.connected = false; clearInterval(this.ping);
      if (was) this.onStatus('offline');
      this._retry();
    };
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
  }
  _retry() {
    if (this.closed) return;
    clearTimeout(this.rt);
    this.rt = setTimeout(() => this._open(), this.backoff);
    this.backoff = Math.min(this.backoff * 1.7, 15000);
  }
  _parse() {
    for (;;) {
      const b = this.buf; if (b.length < 2) return;
      let mul = 1, len = 0, i = 1, byte;
      do { if (i >= b.length) return; byte = b[i++]; len += (byte & 127) * mul; mul *= 128; } while (byte & 128);
      if (b.length < i + len) return;
      const type = b[0] >> 4, flags = b[0] & 15, body = b.subarray(i, i + len);
      this.buf = b.slice(i + len);
      this._handle(type, flags, body);
    }
  }
  _handle(type, flags, body) {
    if (type === 2) { // CONNACK
      if (body[1] !== 0) { this.ws.close(); return; }
      this.connected = true; this.backoff = 1000;
      this.onStatus('online');
      this.ping = setInterval(() => this._send(packet(12, 0, new Uint8Array(0))), this.keepalive * 1000 * 0.8);
      if (this.subs.size) this._subscribe([...this.subs]);
      const q = this.queue; this.queue = [];
      q.forEach((p) => this._send(p));
      this.onConnect();
    } else if (type === 3) { // PUBLISH
      const tl = (body[0] << 8) | body[1];
      const topic = td.decode(body.subarray(2, 2 + tl));
      let off = 2 + tl;
      const qos = (flags >> 1) & 3;
      if (qos > 0) {
        const id = (body[off] << 8) | body[off + 1]; off += 2;
        if (qos === 1) this._send(packet(4, 0, Uint8Array.from([id >> 8, id & 255])));
      }
      const payload = body.subarray(off);
      try { this.onMessage(topic, payload, !!(flags & 1)); } catch (e) { console.error(e); }
    }
  }
  _send(p) {
    if (this.connected && this.ws && this.ws.readyState === 1) { this.ws.send(p); return true; }
    return false;
  }
  _subscribe(topics) {
    let body = [this.pid >> 8, this.pid & 255];
    this.pid = (this.pid % 65000) + 1;
    for (const t of topics) body = body.concat(str(t), [0]);
    this._send(packet(8, 2, Uint8Array.from(body)));
  }
  subscribe(topic) {
    if (this.subs.has(topic)) return;
    this.subs.add(topic);
    if (this.connected) this._subscribe([topic]);
  }
  unsubscribe(topic) {
    if (!this.subs.delete(topic)) return;
    const body = [this.pid >> 8, this.pid & 255, ...str(topic)];
    this.pid = (this.pid % 65000) + 1;
    this._send(packet(10, 2, Uint8Array.from(body)));
  }
  publish(topic, payload, { retain = false } = {}) {
    const p = toBytes(payload);
    const pk = packet(3, retain ? 1 : 0, concat([Uint8Array.from(str(topic)), p]));
    if (!this._send(pk)) {
      if (this.queue.length < 200) this.queue.push(pk);
    }
  }
  end(gracefulWill = false) {
    this.closed = true; clearTimeout(this.rt); clearInterval(this.ping);
    if (this.ws) {
      // DISCONNECT suppresses the last-will; dropping the socket fires it.
      if (!gracefulWill) this._send(packet(14, 0, new Uint8Array(0)));
      try { this.ws.close(); } catch (e) {}
    }
  }
}

// Fan-out over several brokers with message de-duplication. Payloads published through the
// bus must be JSON objects carrying a unique `mid`.
export class MultiBus {
  constructor(brokers, { will, onMessage, onStatus, onConnect } = {}) {
    this.seen = new Map();
    this.onMessage = onMessage || (() => {});
    this.status = {};
    this.clients = brokers.map((b) => new MqttClient(b.url, {
      will,
      onMessage: (t, p, r) => this._in(t, p, r),
      onStatus: (s) => { this.status[b.id] = s; onStatus && onStatus(this.status); },
      onConnect: () => onConnect && onConnect(b.id),
    }));
  }
  _in(topic, payload, retained) {
    if (payload.length === 0) { this.onMessage(topic, null, retained); return; }
    let msg;
    try { msg = JSON.parse(td.decode(payload)); } catch (e) { return; }
    const key = topic + '|' + (msg.mid || '');
    if (msg.mid) {
      if (this.seen.has(key)) return;
      this.seen.set(key, Date.now());
      if (this.seen.size > 4000) {
        const cut = Date.now() - 120000;
        for (const [k, t] of this.seen) if (t < cut) this.seen.delete(k);
      }
    }
    this.onMessage(topic, msg, retained);
  }
  online() { return this.clients.some((c) => c.connected); }
  subscribe(t) { this.clients.forEach((c) => c.subscribe(t)); }
  unsubscribe(t) { this.clients.forEach((c) => c.unsubscribe(t)); }
  publish(t, msg, opts) { this.clients.forEach((c) => c.publish(t, msg, opts)); }
  clear(t) { this.clients.forEach((c) => c.publish(t, new Uint8Array(0), { retain: true })); }
  end(gracefulWill) { this.clients.forEach((c) => c.end(gracefulWill)); }
}
