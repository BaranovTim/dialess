// In-memory request limits (one server instance). A restart resets them; the limits that matter
// for money (verification calls, calls per day) are also checked against the database.
import { HttpError } from '../http.ts';

const hits = new Map<string, number[]>();

/** Records one hit for `key`. Returns false when there were already `max` hits within `windowMs`. */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const list = (hits.get(key) || []).filter((t) => t > now - windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 50_000) sweep(now);
  return true;
}

/** Throws 429 when the limit for `key` is used up. */
export function limit(key: string, max: number, windowMs: number, message = 'Too many requests. Please wait a moment and try again.') {
  if (!allow(key, max, windowMs)) throw new HttpError(429, 'rate_limited', message);
}

function sweep(now: number) {
  for (const [k, v] of hits) if (!v.some((t) => t > now - 24 * 3600_000)) hits.delete(k);
}

export function resetLimits() {
  hits.clear();
}

/** The caller's IP: the first X-Forwarded-For entry (Railway's proxy), else the socket address. */
export function clientIp(headers: Record<string, string | string[] | undefined>, socketIp?: string): string {
  const xff = headers['x-forwarded-for'];
  const first = String((Array.isArray(xff) ? xff[0] : xff) || '').split(',')[0]!.trim();
  return first || socketIp || 'unknown';
}
