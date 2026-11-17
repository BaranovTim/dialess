// Live call audio: Twilio forks both sides of the call to us (Media Streams, 8 kHz mu-law, 20 ms frames)
// and we pass every frame straight on to the user's open app screens. Nothing is stored or recorded.
//
//   Twilio  --wss /twilio/media/:callId/:token-->  server  --wss /calls/:id/listen-->  website / iPhone app
//
// To listeners each frame is one text message: "0" (the business) or "1" (Dialess, the AI) + base64 mu-law.
import crypto from 'node:crypto';
import type http from 'node:http';
import type { Duplex } from 'node:stream';
import { config } from '../config.ts';
import { userFromToken } from '../db.ts';
import { log } from '../log.ts';
import { xmlEscape } from '../http.ts';
import type { Call } from '../types.ts';
import { loadCall } from './calls.ts';
import { isLive } from './status.ts';
import { acceptWebSocket, rejectUpgrade, type WSocket } from './wsock.ts';

const listeners = new Map<string, Set<WSocket>>(); // callId → open app screens
const MAX_LISTENERS_PER_CALL = 4;
const MAX_BACKLOG = 64 * 1024; // ~4 s of audio: a slower listener skips frames instead of falling behind

export function mediaToken(callId: string): string {
  return crypto.createHmac('sha256', config.toolSecret || 'dev-only').update(`media:${callId}`).digest('hex').slice(0, 40);
}

function tokenOk(callId: string, token: string): boolean {
  const expected = mediaToken(callId);
  return token.length === expected.length && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

/** TwiML that forks both sides of the call audio to this server (Twilio does not allow a query string here). */
export function streamStart(callId: string): string {
  if (!config.twilio.liveAudio || !config.publicUrl) return '';
  const url = `${config.publicUrl.replace(/^http/, 'ws')}/twilio/media/${encodeURIComponent(callId)}/${mediaToken(callId)}`;
  return `<Start><Stream name="dialess-listen" url="${xmlEscape(url)}" track="both_tracks"/></Start>`;
}

function broadcast(callId: string, msg: string) {
  const set = listeners.get(callId);
  if (!set) return;
  for (const ws of set) if (ws.isOpen && ws.backlog < MAX_BACKLOG) ws.send(msg);
}

/** Twilio's side: one socket per call, JSON messages (connected, start, media, stop). */
function twilioStream(ws: WSocket, callId: string) {
  let frames = 0;
  ws.onMessage = (data) => {
    if (typeof data !== 'string') return;
    let m: any;
    try { m = JSON.parse(data); } catch { return; }
    if (m.event === 'media') {
      frames++;
      if (!listeners.get(callId)?.size) return;
      const track = m.media?.track === 'inbound' ? '0' : '1';
      const payload = m.media?.payload;
      if (typeof payload === 'string' && payload) broadcast(callId, track + payload);
    } else if (m.event === 'start') {
      log.info(`live audio stream started for call ${callId}`);
    } else if (m.event === 'stop') {
      ws.close();
      endListeners(callId); // the call is over
    }
  };
  ws.onClose = () => log.info(`live audio stream closed for call ${callId} (${frames} frames)`);
}

/** The app's side: it opens the socket, then sends {"token": "<Supabase access token>"} as its first message. */
function appListener(ws: WSocket, callId: string) {
  let call: Call | null = null;
  const timer = setTimeout(() => { if (!call) ws.close(4401); }, 8000);
  ws.onMessage = async (data) => {
    if (call || typeof data !== 'string') return;
    let token = '';
    try { token = String(JSON.parse(data).token || ''); } catch {}
    const user = token ? await userFromToken(token).catch(() => null) : null;
    const c = user ? await loadCall(callId).catch(() => null) : null;
    clearTimeout(timer);
    if (!user || !c || c.user_id !== user.id) return ws.close(4403);
    if (!isLive(c.status)) return ws.close(4410);
    const set = listeners.get(callId) ?? new Set<WSocket>();
    if (set.size >= MAX_LISTENERS_PER_CALL) return ws.close(4429);
    call = c;
    set.add(ws);
    listeners.set(callId, set);
    ws.send(JSON.stringify({ type: 'ready' }));
  };
  ws.onClose = () => {
    clearTimeout(timer);
    const set = listeners.get(callId);
    if (!set) return;
    set.delete(ws);
    if (!set.size) listeners.delete(callId);
  };
}

/** Closes the app sockets of a call that has ended. */
export function endListeners(callId: string) {
  const set = listeners.get(callId);
  if (!set) return;
  for (const ws of set) ws.close(1000);
  listeners.delete(callId);
}

/** node:http "upgrade" handler for the two WebSocket paths. */
export function handleUpgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer) {
  const u = new URL(req.url || '/', 'http://localhost');
  const parts = u.pathname.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return ''; } });
  if (parts.length === 4 && parts[0] === 'twilio' && parts[1] === 'media') {
    if (!parts[2] || !tokenOk(parts[2], parts[3] || '')) return rejectUpgrade(socket, 403, 'Forbidden');
    const ws = acceptWebSocket(req, socket, head);
    if (ws) twilioStream(ws, parts[2]);
    return;
  }
  if (parts.length === 3 && parts[0] === 'calls' && parts[2] === 'listen' && parts[1]) {
    const ws = acceptWebSocket(req, socket, head);
    if (ws) appListener(ws, parts[1]);
    return;
  }
  rejectUpgrade(socket);
}
