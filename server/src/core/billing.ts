// Prepaid balance. Every change is one row in balance_ledger with a unique `ref`,
// so the same top-up or the same call can never be counted twice.
// The balance is the sum of the user's ledger rows.
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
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

/** Gives a new account its free welcome credit once. */
export async function ensureWelcome(userId: string) {
  if (B().welcomeCreditCents <= 0) return;
  await addLedger({ user_id: userId, ref: `welcome:${userId}`, kind: 'welcome', amount_cents: B().welcomeCreditCents, note: 'Welcome credit' });
}

export async function balanceOf(userId: string): Promise<number> {
  const rows = await db.select<Pick<LedgerRow, 'amount_cents'>>('balance_ledger', { user_id: eq(userId), select: 'amount_cents', limit: 100000 });
  return rows.reduce((s, r) => s + Number(r.amount_cents || 0), 0);
}

export async function recentLedger(userId: string, limit = 30): Promise<LedgerRow[]> {
  return db.select<LedgerRow>('balance_ledger', { user_id: eq(userId), order: 'created_at.desc', limit });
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
export async function callAllowance(userId: string): Promise<{ balanceCents: number; maxSeconds: number }> {
  if (!B().enabled) return { balanceCents: 0, maxSeconds: config.limits.maxCallSeconds };
  let balanceCents: number;
  try {
    await ensureWelcome(userId);
    balanceCents = await balanceOf(userId);
  } catch (e: any) {
    // The balance tables are missing (supabase/billing.sql not run yet): let the call through rather than break calling.
    log.warn('balance unavailable, call allowed:', e?.message || e);
    return { balanceCents: 0, maxSeconds: config.limits.maxCallSeconds };
  }
  const need = minStartCents();
  if (balanceCents < need) {
    throw new HttpError(402, 'insufficient_balance', `Your balance is ${money(balanceCents)}. Add money to make a call (calls cost ${money(B().pricePerMinuteCents)} a minute).`, {
      balance_cents: balanceCents,
      needed_cents: need,
    });
  }
  return { balanceCents, maxSeconds: Math.max(60, Math.min(config.limits.maxCallSeconds, secondsFor(balanceCents))) };
}

/** Charges a finished call for its talk time. Safe to call more than once. Unanswered calls cost nothing. */
export async function chargeForCall(call: Pick<Call, 'id' | 'user_id' | 'duration_s' | 'business_name'>) {
  if (!B().enabled) return;
  const cents = costForSeconds(call.duration_s ?? 0);
  if (cents <= 0) return;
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
