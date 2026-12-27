// Prepaid balance. Every change is one row in balance_ledger with a unique `ref`,
// so the same top-up or the same call can never be counted twice.
// The balance is the sum of the user's ledger rows.
import { config } from '../config.ts';
import { authUserPhone, db, eq, inList } from '../db.ts';
import { HttpError } from '../http.ts';
import { log } from '../log.ts';
import type { Call } from '../types.ts';
import crypto from 'node:crypto';
import { welcomeIdentityKey } from './identity.ts';
import { chargeCents, lowestPriceCents, pricePerMinuteCents, secondsCovered } from './pricing.ts';

export type LedgerKind = 'welcome' | 'topup' | 'call' | 'refund' | 'adjust';
export type LedgerRow = {
  id: string;
  user_id: string;
  ref: string;
  kind: LedgerKind;
  amount_cents: number;
  call_id: string | null;
  note: string | null;
  created_at: string;
};

const B = () => config.billing;

/** The least a balance must hold before a call can start: one minute of that call (or MIN_START_CENTS). */
export function minStartCents(perMinuteCents = lowestPriceCents()): number {
  return Math.max(B().minStartCents, perMinuteCents);
}

/** What a call of `seconds` costs at `perMinuteCents` (rounded up to the billing step). */
export function costForSeconds(seconds: number, perMinuteCents = B().pricePerMinuteCents): number {
  return chargeCents(seconds, perMinuteCents);
}

/** How many seconds of calling `cents` pays for. */
export function secondsFor(cents: number, perMinuteCents = lowestPriceCents()): number {
  return secondsCovered(cents, perMinuteCents);
}

/** The price per minute of this call: by the number called and the number it shows. */
export async function callPriceCents(call: Pick<Call, 'to_e164' | 'caller_id_id'>, fromPhone?: string | null): Promise<number> {
  let from = fromPhone ?? null;
  if (from === null && call.caller_id_id) {
    const c = await db.one<{ phone_e164: string }>('caller_ids', { id: eq(call.caller_id_id), select: 'phone_e164' }).catch(() => null);
    from = c?.phone_e164 ?? null;
  }
  return pricePerMinuteCents(call.to_e164 || '', from);
}

/** Adds one ledger row. Returns false when a row with this ref already exists (nothing changes). */
export async function addLedger(row: { user_id: string; ref: string; kind: LedgerKind; amount_cents: number; call_id?: string | null; note?: string }): Promise<boolean> {
  const out = await db.insertIgnore<LedgerRow>('balance_ledger', { call_id: null, note: null, ...row }, 'ref');
  return out.length > 0;
}

export type BillingUser = { id: string; phone?: string; phoneConfirmed?: boolean };

// Unlimited accounts (UNLIMITED_PHONES): never charged and never stopped by the balance.
const unlimitedCache = new Map<string, { yes: boolean; until: number }>();
export async function isUnlimited(who: string | BillingUser): Promise<boolean> {
  const list = B().unlimitedPhones;
  if (!list.length) return false;
  const user: BillingUser = typeof who === 'string' ? { id: who } : who;
  if (user.phone && user.phoneConfirmed) return list.includes(user.phone);
  const hit = unlimitedCache.get(user.id);
  if (hit && hit.until > Date.now()) return hit.yes;
  const phone = await authUserPhone(user.id).catch(() => null);
  const yes = !!phone && list.includes(phone);
  unlimitedCache.set(user.id, { yes, until: Date.now() + 10 * 60_000 });
  return yes;
}

const claimKey = (kind: string, value: string) =>
  `${kind}:` + crypto.createHmac('sha256', config.toolSecret || config.supabase.serviceKey || 'dialess').update(`welcome:${kind}:${value}`).digest('hex');

/**
 * Gives the free welcome credit once per person: once per phone number confirmed by SMS and,
 * when ID checks are on, once per verified ID. The claims live in welcome_claims, which has no
 * link to the account, so deleting the account and signing up again does not give it twice.
 * Returns 'needs_phone' when the user could get it by confirming a phone number, and 'needs_id'
 * while the account still has to verify its ID.
 */
export async function ensureWelcome(user: BillingUser): Promise<'given' | 'had' | 'needs_phone' | 'needs_id' | 'off'> {
  if (B().welcomeCreditCents <= 0) return 'off';
  const had = await db.one<LedgerRow>('balance_ledger', { user_id: eq(user.id), kind: eq('welcome'), select: 'id' });
  if (had) return 'had';
  if (!user.phoneConfirmed || !user.phone) return 'needs_phone';
  const idKey = await welcomeIdentityKey(user.id).catch(() => null);
  if (idKey === 'wait') return 'needs_id';
  const keys = [claimKey('phone', user.phone), ...(idKey ? [claimKey('id', idKey)] : [])];
  let claimed: { key: string }[];
  try {
    claimed = await db.select<{ key: string }>('welcome_claims', { key: inList(keys), select: 'key' });
  } catch (e: any) {
    // supabase/pricing.sql not run yet: no free credit rather than free credit for every new account.
    log.error('welcome_claims table missing: no welcome credit until supabase/pricing.sql is run', e?.message || e);
    return 'had';
  }
  if (claimed.length) return 'had';
  // The phone claim is the lock: of two accounts racing with the same phone, only one inserts it.
  const won = await db.insertIgnore('welcome_claims', { key: keys[0] }, 'key');
  if (!won.length) return 'had';
  if (keys[1]) {
    const idWon = await db.insertIgnore('welcome_claims', { key: keys[1] }, 'key');
    if (!idWon.length) return 'had';
  }
  const added = await addLedger({ user_id: user.id, ref: `welcome:phone:${user.phone}`, kind: 'welcome', amount_cents: B().welcomeCreditCents, note: 'Welcome credit' });
  return added ? 'given' : 'had';
}

/** "Try again" dials the same call row again, so each attempt needs its own ledger ref or it would be free. */
const attemptRef = (callId: string, attempt?: number) => (attempt && attempt > 1 ? `${callId}:${attempt}` : callId);

/** A zero-amount ledger row per started call. Ledger rows outlive "Delete history", so the daily limit can't be reset. */
export async function recordCallStart(userId: string, callId: string, attempt = 1) {
  try {
    await addLedger({ user_id: userId, ref: `start:${attemptRef(callId, attempt)}`, kind: 'adjust', amount_cents: 0, call_id: callId, note: 'Call started' });
  } catch (e: any) {
    log.warn('could not record call start', e?.message || e);
  }
}

/** Calls this user started since `sinceIso`, or null when the ledger is not available. */
export async function callsStartedSince(userId: string, sinceIso: string): Promise<number | null> {
  try {
    return await db.count('balance_ledger', { user_id: eq(userId), ref: 'like.start:*', created_at: `gte.${sinceIso}` });
  } catch {
    return null;
  }
}

export async function balanceOf(userId: string): Promise<number> {
  const rows = await db.select<Pick<LedgerRow, 'amount_cents'>>('balance_ledger', { user_id: eq(userId), select: 'amount_cents', limit: 100000 });
  return rows.reduce((s, r) => s + Number(r.amount_cents || 0), 0);
}

export async function recentLedger(userId: string, limit = 30): Promise<LedgerRow[]> {
  const rows = await db.select<LedgerRow>('balance_ledger', { user_id: eq(userId), order: 'created_at.desc', limit: limit * 3 });
  return rows.filter((r) => Number(r.amount_cents) !== 0).slice(0, limit);
}

export function money(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const v = (Math.abs(cents) / 100).toFixed(2);
  const sym: Record<string, string> = { usd: '$', eur: '€', gbp: '£' };
  return sym[B().currency] ? `${sign}${sym[B().currency]}${v}` : `${sign}${v} ${B().currency.toUpperCase()}`;
}

/**
 * Checked on Confirm. Throws 402 when the balance is too low to start a call.
 * Returns how many seconds the call may last, so it can never cost more than the balance.
 */
export async function callAllowance(who: string | BillingUser, perMinuteCents = lowestPriceCents()): Promise<{ balanceCents: number; maxSeconds: number }> {
  if (!B().enabled || (await isUnlimited(who))) return { balanceCents: 0, maxSeconds: config.limits.maxCallSeconds };
  const user: BillingUser = typeof who === 'string' ? { id: who } : who;
  let balanceCents: number;
  let welcome: Awaited<ReturnType<typeof ensureWelcome>> = 'off';
  try {
    // Only a signed-in request knows the user's phone; scheduled calls and retries skip the welcome check.
    if (typeof who !== 'string') welcome = await ensureWelcome(user);
    balanceCents = await balanceOf(user.id);
  } catch (e: any) {
    // The balance tables are missing (supabase/billing.sql not run yet): let the call through rather than break calling.
    log.warn('balance unavailable, call allowed:', e?.message || e);
    return { balanceCents: 0, maxSeconds: config.limits.maxCallSeconds };
  }
  const need = minStartCents(perMinuteCents);
  if (balanceCents < need) {
    const msg = welcome === 'needs_phone'
      ? `Confirm your phone number in Settings to get ${money(B().welcomeCreditCents)} of free calls, or add money (this call costs ${money(perMinuteCents)} a minute).`
      : `Your balance is ${money(balanceCents)}. Add money to make this call (it costs ${money(perMinuteCents)} a minute).`;
    throw new HttpError(402, 'insufficient_balance', msg, {
      balance_cents: balanceCents,
      needed_cents: need,
      welcome_needs_phone: welcome === 'needs_phone',
    });
  }
  return { balanceCents, maxSeconds: Math.max(60, Math.min(config.limits.maxCallSeconds, secondsFor(balanceCents, perMinuteCents))) };
}

/** Charges a finished call for its talk time. Safe to call more than once. Unanswered calls cost nothing. */
export async function chargeForCall(call: Pick<Call, 'id' | 'user_id' | 'duration_s' | 'business_name' | 'to_e164' | 'caller_id_id'> & Partial<Pick<Call, 'agent_notes'>>) {
  if (!B().enabled) return;
  if (!((call.duration_s ?? 0) > 0)) return;
  if (await isUnlimited(call.user_id).catch(() => false)) return;
  try {
    const perMinute = await callPriceCents(call);
    const cents = costForSeconds(call.duration_s ?? 0, perMinute);
    if (cents <= 0) return;
    await addLedger({
      user_id: call.user_id,
      ref: `call:${attemptRef(call.id, call.agent_notes?.attempt)}`,
      kind: 'call',
      amount_cents: -cents,
      call_id: call.id,
      note: `Call${call.business_name ? ` to ${call.business_name}` : ''} · ${durationText(call.duration_s ?? 0)} · ${money(perMinute)}/min`,
    });
  } catch (e: any) {
    log.error(`could not charge call ${call.id}:`, e?.message || e);
  }
}

/** "45 s" or "2 min 10 s", with the billed minutes when billing is per minute. */
export function durationText(seconds: number): string {
  const s = Math.round(seconds);
  const talk = s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
  return B().stepSeconds === 60 ? `${talk} (${Math.ceil(s / 60)} min billed)` : talk;
}

/**
 * Charges an extra phone leg of a call (the user's own phone after "Take over", or a business's
 * transfer to its staff phone). Safe to call more than once for the same leg.
 */
export async function chargeLeg(userId: string, legSid: string, seconds: number, perMinuteCents: number, note: string, callId?: string | null) {
  if (!B().enabled || !legSid) return;
  const cents = costForSeconds(seconds, perMinuteCents);
  if (cents <= 0) return;
  if (await isUnlimited(userId).catch(() => false)) return;
  try {
    await addLedger({ user_id: userId, ref: `leg:${legSid}`, kind: 'call', amount_cents: -cents, call_id: callId ?? null, note: `${note} · ${durationText(seconds)}` });
  } catch (e: any) {
    log.error(`could not charge call leg ${legSid}:`, e?.message || e);
  }
}

/**
 * Before an account is deleted: remember that its phone number had the welcome credit, so a new
 * account with the same number does not get it again (for credits given before welcome_claims existed).
 */
export async function rememberWelcome(userId: string): Promise<void> {
  try {
    const rows = await db.select<{ ref: string }>('balance_ledger', { user_id: eq(userId), kind: eq('welcome'), select: 'ref' });
    for (const r of rows) {
      const phone = r.ref.startsWith('welcome:phone:') ? r.ref.slice('welcome:phone:'.length) : '';
      if (phone) await db.insertIgnore('welcome_claims', { key: claimKey('phone', phone) }, 'key');
    }
  } catch (e: any) {
    log.warn('could not remember the welcome credit before deleting the account', e?.message || e);
  }
}
