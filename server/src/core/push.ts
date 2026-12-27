// Web Push: "the business asked you a question" and "your call is done" reach the user even when the
// website is closed (browsers and phones that allow it). Plain node:crypto, no library: VAPID (ES256
// JWT) for the push service, and the aes128gcm payload encryption from RFC 8291.
//
// The VAPID key pair is derived from TOOL_SECRET, so it stays the same across deploys with no new
// setting. Subscriptions are saved in the push_subscriptions table (supabase/push.sql), so a scheduled
// call can still notify after a deploy. Without that table they live in memory only: the website
// re-sends its subscription each time it opens, so a restart drops notifications until the next visit.
import crypto from 'node:crypto';
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
import { log } from '../log.ts';

export interface PushSub { endpoint: string; keys: { p256dh: string; auth: string } }

const b64u = (b: Buffer) => b.toString('base64url');
const fromB64u = (s: string) => Buffer.from(s, 'base64url');

let vapid: { publicKey: string; privateKey: crypto.KeyObject } | null = null;
function keys() {
  if (vapid) return vapid;
  const seed = crypto.createHmac('sha256', config.toolSecret || 'dialess-dev').update('dialess-vapid-v1').digest();
  // A valid P-256 private scalar: reduce into [1, n-1].
  const n = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
  const d = (BigInt('0x' + seed.toString('hex')) % (n - 1n)) + 1n;
  const dBuf = Buffer.from(d.toString(16).padStart(64, '0'), 'hex');
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.setPrivateKey(dBuf);
  const pub = ecdh.getPublicKey(); // 65 bytes, uncompressed
  const privateKey = crypto.createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d: b64u(dBuf), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
    format: 'jwk',
  });
  vapid = { publicKey: b64u(pub), privateKey };
  return vapid;
}
export function publicKey(): string { return keys().publicKey; }

function vapidHeader(endpoint: string): string {
  const { privateKey, publicKey: pk } = keys();
  const aud = new URL(endpoint).origin;
  const head = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(Buffer.from(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: config.publicUrl || 'https://www.dialess.live' })));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${pk}`;
}

const hkdf = (salt: Buffer, ikm: Buffer, info: Buffer, len: number) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));

export function encrypt(sub: PushSub, payload: string): Buffer {
  const uaPublic = fromB64u(sub.keys.p256dh);
  const authSecret = fromB64u(sub.keys.auth);
  const as = crypto.createECDH('prime256v1');
  const asPublic = as.generateKeys();
  const shared = as.computeSecret(uaPublic);
  const ikm = hkdf(authSecret, shared, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32);
  const salt = crypto.randomBytes(16);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, ct]);
}

const subs = new Map<string, PushSub[]>();
const loaded = new Set<string>(); // users whose saved subscriptions were read since the server started

/** Database work here is a bonus on top of the in-memory list: it never fails a request. */
const quietly = (p: Promise<unknown>) => void p.catch((e: any) => log.warn('push_subscriptions not available (run supabase/push.sql)', e?.message));

async function loadSaved(userId: string) {
  if (loaded.has(userId)) return;
  loaded.add(userId);
  try {
    const rows = await db.select<{ endpoint: string; keys: PushSub['keys'] }>('push_subscriptions', { user_id: eq(userId), select: 'endpoint,keys', order: 'created_at.desc', limit: 5 });
    const now = subs.get(userId) || [];
    subs.set(userId, [...rows.filter((r) => !now.some((s) => s.endpoint === r.endpoint)), ...now].slice(-5));
  } catch (e: any) {
    log.warn('push_subscriptions not available (run supabase/push.sql)', e?.message);
  }
}

export function subscribe(userId: string, sub: PushSub) {
  if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error('bad subscription');
  const list = (subs.get(userId) || []).filter((s) => s.endpoint !== sub.endpoint);
  list.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
  subs.set(userId, list.slice(-5));
  quietly(db.upsert('push_subscriptions', { endpoint: sub.endpoint, user_id: userId, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, 'endpoint'));
}
export function unsubscribeAll(userId: string) {
  subs.delete(userId); // the saved rows go with the account (cascade)
}
export function unsubscribe(userId: string, endpoint: string) {
  subs.set(userId, (subs.get(userId) || []).filter((s) => s.endpoint !== endpoint));
  quietly(db.delete('push_subscriptions', { user_id: eq(userId), endpoint: eq(endpoint) }));
}

/** Sends a notification to every browser/phone the user turned notifications on in. Never throws. */
export async function notifyUser(userId: string, msg: { title: string; body: string; url: string; tag?: string }) {
  if (config.simulateCalls) return;
  await loadSaved(userId);
  const list = subs.get(userId) || [];
  if (!list.length) return;
  const payload = JSON.stringify(msg);
  await Promise.all(list.map(async (s) => {
    try {
      const r = await fetch(s.endpoint, {
        method: 'POST',
        headers: { authorization: vapidHeader(s.endpoint), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '600', urgency: 'high' },
        body: encrypt(s, payload),
      });
      if (r.status === 404 || r.status === 410) unsubscribe(userId, s.endpoint); // the browser dropped it
      else if (!r.ok) log.warn('push failed', r.status, (await r.text()).slice(0, 200));
    } catch (e: any) {
      log.warn('push failed', e?.message);
    }
  }));
}
