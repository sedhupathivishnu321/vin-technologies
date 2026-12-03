// Identity, signatures and encryption with WebCrypto only.
const S = crypto.subtle;
const te = new TextEncoder();
const td = new TextDecoder();

export function b64u(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s); const o = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i);
  return o;
}
export function randId(n = 12) {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return b64u(a).replace(/[-_]/g, 'x').slice(0, Math.ceil(n * 4 / 3));
}
const B32 = 'abcdefghijkmnpqrstuvwxyz23456789';
function b32(bytes, len) {
  let bits = 0, val = 0, out = '';
  for (const b of bytes) {
    val = (val << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; if (out.length >= len) return out; }
  }
  return out;
}
export async function sha256(data) {
  return new Uint8Array(await S.digest('SHA-256', typeof data === 'string' ? te.encode(data) : data));
}
export function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort()
      .map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}

const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };

export async function uidFromPub(signPubB64) {
  return b32(await sha256(unb64u(signPubB64)), 16);
}

export async function newIdentity() {
  const sk = await S.generateKey(ECDSA, true, ['sign', 'verify']);
  const ek = await S.generateKey(ECDH, true, ['deriveKey', 'deriveBits']);
  const signPub = b64u(await S.exportKey('raw', sk.publicKey));
  const ecdhPub = b64u(await S.exportKey('raw', ek.publicKey));
  return {
    v: 1,
    uid: await uidFromPub(signPub),
    signPub, ecdhPub,
    signPriv: await S.exportKey('jwk', sk.privateKey),
    ecdhPriv: await S.exportKey('jwk', ek.privateKey),
  };
}

const keyCache = new Map();
async function cached(k, fn) {
  if (!keyCache.has(k)) keyCache.set(k, fn());
  return keyCache.get(k);
}
function privSign(id) { return cached('ss' + id.uid, () => S.importKey('jwk', id.signPriv, ECDSA, false, ['sign'])); }
function privEcdh(jwk, tag) { return cached('se' + tag, () => S.importKey('jwk', jwk, ECDH, false, ['deriveKey', 'deriveBits'])); }
function pubSign(b) { return cached('ps' + b, () => S.importKey('raw', unb64u(b), ECDSA, false, ['verify'])); }
function pubEcdh(b) { return cached('pe' + b, () => S.importKey('raw', unb64u(b), ECDH, false, [])); }

export async function sign(id, obj) {
  const sig = await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, await privSign(id), te.encode(canon(obj)));
  return b64u(sig);
}
export async function verify(signPub, obj, sig) {
  try {
    return await S.verify({ name: 'ECDSA', hash: 'SHA-256' }, await pubSign(signPub), unb64u(sig), te.encode(canon(obj)));
  } catch (e) { return false; }
}
// Signed envelope: {body, from:{uid,signPub,ecdhPub}, sig}. The uid must hash from signPub.
export async function seal(id, body) {
  const from = { uid: id.uid, signPub: id.signPub, ecdhPub: id.ecdhPub };
  return { body, from, sig: await sign(id, { body, from }) };
}
export async function open(env) {
  if (!env || !env.from || !env.sig) return null;
  if ((await uidFromPub(env.from.signPub)) !== env.from.uid) return null;
  if (!(await verify(env.from.signPub, { body: env.body, from: env.from }, env.sig))) return null;
  return env;
}

// ---- symmetric
async function aesFromBits(bits) { return S.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']); }
export async function encrypt(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await S.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj)));
  return { iv: b64u(iv), ct: b64u(ct) };
}
export async function decrypt(key, box) {
  try {
    const pt = await S.decrypt({ name: 'AES-GCM', iv: unb64u(box.iv) }, key, unb64u(box.ct));
    return JSON.parse(td.decode(pt));
  } catch (e) { return null; }
}

// Room key: PBKDF2(password, roomId). The broker topic and a password verifier are derived
// from the key, so the broker never learns the password and wrong passwords fail locally.
export async function roomKey(roomId, password) {
  const base = await S.importKey('raw', te.encode('vinsr:' + (password || '')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await S.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: te.encode('vinsr-room:' + roomId), iterations: password ? 150000 : 1000 }, base, 256));
  const topicId = b32(await sha256(concatBytes(bits, te.encode('topic'))), 20);
  const verifier = b32(await sha256(concatBytes(bits, te.encode('verify'))), 12);
  return { key: await aesFromBits(bits), topicId, verifier };
}
function concatBytes(a, b) { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }

// Pairwise key between two identities (ECDH P-256 -> AES-256-GCM).
export async function pairKey(id, theirEcdhPub) {
  return cached('pk' + id.uid + theirEcdhPub, async () => {
    const bits = await S.deriveBits({ name: 'ECDH', public: await pubEcdh(theirEcdhPub) }, await privEcdh(id.ecdhPriv, id.uid), 256);
    return aesFromBits(await sha256(concatBytes(new Uint8Array(bits), te.encode('vinsr-pair'))));
  });
}
// Anonymous sealed box to a public key (used for reports to the super admin).
export async function sealTo(ecdhPub, obj) {
  const ek = await S.generateKey(ECDH, true, ['deriveBits']);
  const bits = await S.deriveBits({ name: 'ECDH', public: await pubEcdh(ecdhPub) }, ek.privateKey, 256);
  const key = await aesFromBits(await sha256(concatBytes(new Uint8Array(bits), te.encode('vinsr-pair'))));
  return { epk: b64u(await S.exportKey('raw', ek.publicKey)), ...(await encrypt(key, obj)) };
}
export async function openSealed(ecdhPrivJwk, box) {
  try {
    const priv = await S.importKey('jwk', ecdhPrivJwk, ECDH, false, ['deriveBits']);
    const bits = await S.deriveBits({ name: 'ECDH', public: await pubEcdh(box.epk) }, priv, 256);
    const key = await aesFromBits(await sha256(concatBytes(new Uint8Array(bits), te.encode('vinsr-pair'))));
    return decrypt(key, box);
  } catch (e) { return null; }
}

// Password-protected identity file / local vault.
export async function lockWithPassword(obj, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const base = await S.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200000 }, base, 256);
  return { kdf: 'pbkdf2-200k', salt: b64u(salt), ...(await encrypt(await aesFromBits(bits), obj)) };
}
export async function unlockWithPassword(box, password) {
  const base = await S.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await S.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64u(box.salt), iterations: 200000 }, base, 256);
  return decrypt(await aesFromBits(bits), box);
}

export async function newAdminKeys() {
  const sk = await S.generateKey(ECDSA, true, ['sign', 'verify']);
  const ek = await S.generateKey(ECDH, true, ['deriveBits']);
  const signPub = b64u(await S.exportKey('raw', sk.publicKey));
  return {
    kind: 'vin-study-room-admin', uid: await uidFromPub(signPub),
    signPub, ecdhPub: b64u(await S.exportKey('raw', ek.publicKey)),
    signPriv: await S.exportKey('jwk', sk.privateKey), ecdhPriv: await S.exportKey('jwk', ek.privateKey),
  };
}
