// Prepaid balance. Every change is one row in balance_ledger with a unique `ref`,
// so the same top-up or the same call can never be counted twice.
// The balance is the sum of the user's ledger rows.
import { config } from '../config.ts';
import { authUserPhone, db, eq } from '../db.ts';
import { HttpError } from '../http.ts';
import { log } from '../log.ts';
import type { Call } from '../types.ts';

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

/** Price of one minute, and the least a balance must hold before a call can start. */
export function minStartCents(): number {
  return B().minStartCents > 0 ? B().minStartCents : B().pricePerMinuteCents;
}

/** What a call of `seconds` costs: per second, rounded up to the cent. */
export function costForSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.ceil((seconds * B().pricePerMinuteCents) / 60);
}

/** How many seconds of calling `cents` pays for. */
export function secondsFor(cents: number): number {
  if (cents <= 0 || B().pricePerMinuteCents <= 0) return 0;
  return Math.floor((cents * 60) / B().pricePerMinuteCents);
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

/**
 * Gives the free welcome credit once per phone number confirmed by SMS (not per account),
 * so making new email accounts does not give more free calls.
 * Returns 'needs_phone' when the user could get it by confirming a phone number.
 */
export async function ensureWelcome(user: BillingUser): Promise<'given' | 'had' | 'needs_phone' | 'off'> {
  if (B().welcomeCreditCents <= 0) return 'off';
  const had = await db.one<LedgerRow>('balance_ledger', { user_id: eq(user.id), kind: eq('welcome'), select: 'id' });
  if (had) return 'had';
  if (!user.phoneConfirmed || !user.phone) return 'needs_phone';
  const added = await addLedger({ user_id: user.id, ref: `welcome:phone:${user.phone}`, kind: 'welcome', amount_cents: B().welcomeCreditCents, note: 'Welcome credit' });
  return added ? 'given' : 'had';
}

/** A zero-amount ledger row per started call. Ledger rows outlive "Delete history", so the daily limit can't be reset. */
export async function recordCallStart(userId: string, callId: string) {
  try {
    await addLedger({ user_id: userId, ref: `start:${callId}`, kind: 'adjust', amount_cents: 0, call_id: callId, note: 'Call started' });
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
export async function callAllowance(who: string | BillingUser): Promise<{ balanceCents: number; maxSeconds: number }> {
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
  const need = minStartCents();
  if (balanceCents < need) {
    const msg = welcome === 'needs_phone'
      ? `Confirm your phone number in Settings to get ${money(B().welcomeCreditCents)} of free calls, or add money (calls cost ${money(B().pricePerMinuteCents)} a minute).`
      : `Your balance is ${money(balanceCents)}. Add money to make a call (calls cost ${money(B().pricePerMinuteCents)} a minute).`;
    throw new HttpError(402, 'insufficient_balance', msg, {
      balance_cents: balanceCents,
      needed_cents: need,
      welcome_needs_phone: welcome === 'needs_phone',
    });
  }
  return { balanceCents, maxSeconds: Math.max(60, Math.min(config.limits.maxCallSeconds, secondsFor(balanceCents))) };
}

/** Charges a finished call for its talk time. Safe to call more than once. Unanswered calls cost nothing. */
export async function chargeForCall(call: Pick<Call, 'id' | 'user_id' | 'duration_s' | 'business_name'>) {
  if (!B().enabled) return;
  const cents = costForSeconds(call.duration_s ?? 0);
  if (cents <= 0) return;
  if (await isUnlimited(call.user_id).catch(() => false)) return;
  try {
    await addLedger({
      user_id: call.user_id,
      ref: `call:${call.id}`,
      kind: 'call',
      amount_cents: -cents,
      call_id: call.id,
      note: `Call${call.business_name ? ` to ${call.business_name}` : ''} · ${Math.round(call.duration_s ?? 0)} s`,
    });
  } catch (e: any) {
    log.error(`could not charge call ${call.id}:`, e?.message || e);
  }
}
