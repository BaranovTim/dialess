// Minimal Supabase (PostgREST) client over fetch, using the service key.
// The service key bypasses row-level security, so every query here must filter by owner itself.
import { config } from './config.ts';
import { HttpError } from './http.ts';

type Query = Record<string, string | number | boolean | undefined>;

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const key = config.supabase.serviceKey;
  const h: Record<string, string> = { apikey: key, 'content-type': 'application/json', ...extra };
  // Legacy service_role keys are JWTs and go in Authorization too; new sb_secret_ keys go in apikey only.
  if (key.startsWith('eyJ')) h.authorization = `Bearer ${key}`;
  return h;
}

function qs(q: Query): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined) p.append(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

async function call<T>(method: string, path: string, q: Query, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const url = `${config.supabase.url}/rest/v1/${path}${qs(q)}`;
  const res = await fetch(url, {
    method,
    headers: headers(extra),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new HttpError(502, 'db_error', `Database ${method} ${path} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  if (!text) return [] as unknown as T;
  return JSON.parse(text) as T;
}

/** Filter helpers: eq('abc') → 'eq.abc' */
export const eq = (v: string | number | boolean) => `eq.${v}`;
export const inList = (vals: string[]) => `in.(${vals.map((v) => `"${v.replace(/"/g, '')}"`).join(',')})`;

export const db = {
  select<T = any>(table: string, q: Query = {}): Promise<T[]> {
    return call<T[]>('GET', table, { select: '*', ...q });
  },
  async one<T = any>(table: string, q: Query): Promise<T | null> {
    const rows = await call<T[]>('GET', table, { select: '*', limit: 1, ...q });
    return rows[0] ?? null;
  },
  insert<T = any>(table: string, rows: object | object[], q: Query = {}): Promise<T[]> {
    return call<T[]>('POST', table, q, rows, { prefer: 'return=representation' });
  },
  upsert<T = any>(table: string, rows: object | object[], onConflict: string): Promise<T[]> {
    return call<T[]>('POST', table, { on_conflict: onConflict }, rows, {
      prefer: 'return=representation,resolution=merge-duplicates',
    });
  },
  /** Inserts rows, silently skipping any that clash on `onConflict`. Returns only the rows that were new. */
  insertIgnore<T = any>(table: string, rows: object | object[], onConflict: string): Promise<T[]> {
    return call<T[]>('POST', table, { on_conflict: onConflict }, rows, {
      prefer: 'return=representation,resolution=ignore-duplicates',
    });
  },
  /** Updates rows matching the filter and returns them. An empty array means nothing matched. */
  update<T = any>(table: string, filter: Query, patch: object): Promise<T[]> {
    return call<T[]>('PATCH', table, filter, patch, { prefer: 'return=representation' });
  },
  delete(table: string, filter: Query): Promise<unknown> {
    return call('DELETE', table, filter, undefined, { prefer: 'return=minimal' });
  },
  async count(table: string, filter: Query): Promise<number> {
    const url = `${config.supabase.url}/rest/v1/${table}${qs({ select: 'id', ...filter, limit: 1 })}`;
    const res = await fetch(url, { method: 'GET', headers: headers({ prefer: 'count=exact' }) });
    if (!res.ok) throw new HttpError(502, 'db_error', `Database count ${table} failed (${res.status})`);
    const range = res.headers.get('content-range') || '';
    const total = Number(range.split('/')[1]);
    return Number.isFinite(total) ? total : 0;
  },
};

export type AuthUser = { id: string; phone?: string; email?: string; phoneConfirmed: boolean };

/** Checks a user's Supabase access token and returns the user. Cached for 60 s. */
const tokenCache = new Map<string, { user: AuthUser; until: number }>();

export async function userFromToken(token: string): Promise<AuthUser | null> {
  const hit = tokenCache.get(token);
  if (hit && hit.until > Date.now()) return hit.user;
  const res = await fetch(`${config.supabase.url}/auth/v1/user`, {
    headers: { apikey: config.supabase.serviceKey, authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const u = (await res.json()) as { id?: string; phone?: string; email?: string; phone_confirmed_at?: string | null };
  if (!u.id) return null;
  const phone = u.phone ? (u.phone.startsWith('+') ? u.phone : `+${u.phone}`) : undefined;
  const user: AuthUser = { id: u.id, phone, email: u.email, phoneConfirmed: !!(u.phone && u.phone_confirmed_at) };
  tokenCache.set(token, { user, until: Date.now() + 60_000 });
  if (tokenCache.size > 5000) tokenCache.clear();
  return user;
}

/** A user's confirmed phone number, looked up with the service key (for work without a signed-in request). */
export async function authUserPhone(userId: string): Promise<string | null> {
  const res = await fetch(`${config.supabase.url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, { headers: headers() });
  if (!res.ok) return null;
  const u = (await res.json()) as { phone?: string; phone_confirmed_at?: string | null };
  return u.phone && u.phone_confirmed_at ? (u.phone.startsWith('+') ? u.phone : `+${u.phone}`) : null;
}

/** Forgets cached sign-ins of a user (after the account is deleted). */
export function forgetUser(userId: string) {
  for (const [k, v] of tokenCache) if (v.user.id === userId) tokenCache.delete(k);
}

/** Deletes the user from Supabase Auth. Their rows in every table go with it (on delete cascade). */
export async function deleteAuthUser(userId: string): Promise<void> {
  const res = await fetch(`${config.supabase.url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: headers(),
  });
  if (!res.ok && res.status !== 404) {
    throw new HttpError(502, 'auth_error', `Could not delete the account (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
  forgetUser(userId);
}
