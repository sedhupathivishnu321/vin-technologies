// YouTube channel sign-in and the few YouTube Data API calls needed to go live. The page talks to Google
// directly. The access token stays in memory only (about one hour) and is never stored or shared.
import * as store from './store.js';
import { YT_CLIENT_ID } from './config.js';

const API = 'https://www.googleapis.com/youtube/v3/';
const SCOPE = 'https://www.googleapis.com/auth/youtube';
let lastWin = null, token = '', expires = 0, channel = null;

export const validClientId = (s) => /^[\w-]{10,120}\.apps\.googleusercontent\.com$/.test(s || '');
// from the site itself, else from the signed site policy, else tried out in this browser only
export const siteClientId = () => { const p = store.get('policy', {}).ytClientId; return YT_CLIENT_ID || (validClientId(p) ? p : ''); };
export const clientId = () => siteClientId() || store.get('ytClientId', '');
export const setClientId = (s) => store.set('ytClientId', s);
export const signedIn = () => (token && Date.now() < expires ? channel : null);
// The desktop app has its own client (a different type at Google) built in.
export async function canSignIn() { return window.vinDesktop && window.vinDesktop.ytSignIn ? !!(await window.vinDesktop.ytReady()) : validClientId(clientId()); }

export async function signIn(id = clientId()) {
  const r = window.vinDesktop && window.vinDesktop.ytSignIn ? await window.vinDesktop.ytSignIn() : await popup(id);
  token = r.token; expires = Date.now() + (r.expires || 3600) * 1000 - 60000;
  const c = await api('GET', 'channels', { part: 'snippet', mine: 'true' });
  const ch = c.items && c.items[0];
  if (!ch) { token = ''; throw new Error('This Google account has no YouTube channel. Create one on youtube.com first.'); }
  channel = { id: ch.id, name: ch.snippet.title };
  return channel;
}
export function signOut() {
  if (token) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(token), { method: 'POST', mode: 'no-cors' }).catch(() => {});
  token = ''; channel = null;
}
function popup(id) {
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const q = new URLSearchParams({
    client_id: id, redirect_uri: new URL('yt-auth.html', location.href.split('#')[0].split('?')[0]).href,
    response_type: 'token', scope: SCOPE, state, include_granted_scopes: 'false', prompt: 'select_account',
  });
  const bc = new BroadcastChannel('vsr-yt-auth');
  // a new window per attempt: the previous one may be just about to close itself
  try { if (lastWin) lastWin.close(); } catch (e) {}
  const w = lastWin = window.open('https://accounts.google.com/o/oauth2/v2/auth?' + q, 'vsr-yt-' + state.slice(0, 8), 'width=520,height=680');
  if (!w) { bc.close(); return Promise.reject(new Error('The sign-in window was blocked. Allow pop-ups for this site and try again.')); }
  return new Promise((res, rej) => {
    const end = (f, x) => { clearTimeout(tm); bc.close(); f(x); };
    const tm = setTimeout(() => end(rej, new Error('Sign-in took too long. Try again.')), 180000);
    bc.onmessage = (e) => {
      const d = e.data || {};
      if (d.state !== state) return; // not the answer to this request
      if (!d.token) end(rej, new Error(d.error === 'access_denied' ? 'YouTube access was not allowed.' : 'Google sign-in failed (' + (d.error || 'no answer') + ').'));
      else if (d.scope && !d.scope.split(' ').includes(SCOPE)) end(rej, new Error('Tick the box that lets Study Room manage your YouTube account, otherwise it cannot start a broadcast.'));
      else end(res, d);
    };
  });
}

const WHY = {
  liveStreamingNotEnabled: 'Live streaming is not enabled on this channel. Turn it on at youtube.com/features (YouTube can take up to 24 hours the first time).',
  livePermissionBlocked: 'YouTube has blocked live streaming on this channel.',
  quotaExceeded: 'The daily YouTube limit of this app is used up. Use a stream key today.',
  userRequestsExceedRateLimit: 'YouTube asks to slow down. Wait a minute and try again.',
  accessNotConfigured: 'The YouTube Data API is not enabled in the Google Cloud project of this app.',
};
async function api(method, path, params, body) {
  const r = await fetch(API + path + '?' + new URLSearchParams(params), {
    method, headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (r.ok) return j;
  if (r.status === 401) { token = ''; throw new Error('The YouTube sign-in has expired. Sign in again.'); }
  const e = j.error || {}, reason = e.errors && e.errors[0] && e.errors[0].reason;
  const err = new Error(WHY[reason] || 'YouTube: ' + (e.message || 'error ' + r.status).replace(/<[^>]+>/g, ''));
  err.reason = reason; throw err;
}

// Creates the broadcast and its ingest point. protocol: 'hls' (website) or 'rtmp' (desktop app).
export async function createBroadcast({ title, privacy, protocol }) {
  const clean = (s) => s.replace(/[<>]/g, '').trim().slice(0, 100) || 'Study session';
  const b = await api('POST', 'liveBroadcasts', { part: 'snippet,status,contentDetails' }, {
    snippet: { title: clean(title), scheduledStartTime: new Date().toISOString() },
    status: { privacyStatus: privacy, selfDeclaredMadeForKids: false },
    contentDetails: { enableAutoStart: true, enableAutoStop: true, monitorStream: { enableMonitorStream: false } },
  });
  try {
    const name = 'VIN Study Room (' + protocol + ')';
    const mine = await api('GET', 'liveStreams', { part: 'id,snippet,cdn,status', mine: 'true', maxResults: '50' });
    let s = (mine.items || []).find((x) => x.snippet.title === name && x.cdn.ingestionType === protocol && x.status.streamStatus !== 'active');
    if (!s) s = await api('POST', 'liveStreams', { part: 'snippet,cdn,contentDetails,status' }, { snippet: { title: name }, cdn: { ingestionType: protocol, resolution: 'variable', frameRate: 'variable' }, contentDetails: { isReusable: true } });
    await api('POST', 'liveBroadcasts/bind', { id: b.id, part: 'id,contentDetails', streamId: s.id });
    const i = s.cdn.ingestionInfo;
    return { id: b.id, streamId: s.id, key: i.streamName, watch: 'https://www.youtube.com/watch?v=' + b.id };
  } catch (e) { api('DELETE', 'liveBroadcasts', { id: b.id }).catch(() => {}); throw e; }
}
// What YouTube itself reports about the broadcast.
export async function broadcastStatus(y) {
  if (!signedIn()) return null;
  const [b, s] = await Promise.all([api('GET', 'liveBroadcasts', { part: 'status', id: y.id }), api('GET', 'liveStreams', { part: 'status', id: y.streamId })]);
  const st = s.items && s.items[0] && s.items[0].status;
  return { life: b.items && b.items[0] ? b.items[0].status.lifeCycleStatus : '', stream: st ? st.streamStatus : '', health: st && st.healthStatus ? st.healthStatus.status : '' };
}
export async function endBroadcast(y) {
  if (!signedIn()) return;
  try { await api('POST', 'liveBroadcasts/transition', { broadcastStatus: 'complete', id: y.id, part: 'id' }); } catch (e) { /* auto-stop ends it */ }
}
