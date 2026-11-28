// What a call minute costs Dialess, and what the user pays for it. Pure functions, unit tested.
//
// Twilio's rate depends on the number called (mobile or landline, which country) and on the
// number shown: calls into the EEA that show an EEA number get much cheaper rates. On top of that
// come the voice agent, transcription, audio streams and Claude (OTHER_COST_PER_MINUTE_USD).
// The user's price is that cost times PRICE_MARKUP, rounded up to 5 cents, never below
// PRICE_PER_MINUTE_CENTS. Twilio bills each call per started minute, so by default so do we
// (BILLING_STEP_SECONDS=60): then no call, however short, can cost more than it brings in.
import { config, parseCostRates, type CostRate } from '../config.ts';

export { parseCostRates, type CostRate };

// Twilio list prices per minute, checked 18 Nov 2026. foreign = shown from a non-EEA number
// (the US Dialess number), local = shown from an EEA number (a +370 number, or the user's own).
export const DEFAULT_COST_RATES: CostRate[] = [
  { prefix: '+3706', foreignUsd: 0.592, localUsd: 0.355, label: 'Lithuanian mobile' },
  { prefix: '+370', foreignUsd: 0.254, localUsd: 0.092, label: 'Lithuanian landline' },
];
// Any destination not in the table: priced as if it were the dearest one we know.
export const UNKNOWN_COST_USD = 0.6;

// EEA country codes (EU + Iceland, Liechtenstein, Norway). Longest match wins in practice
// because no code here is a prefix of another code in a different country.
const EEA = ['+30', '+31', '+32', '+33', '+34', '+351', '+352', '+353', '+354', '+356', '+357', '+358', '+359', '+36', '+370', '+371', '+372', '+385', '+386', '+39', '+40', '+420', '+421', '+423', '+43', '+45', '+46', '+47', '+48', '+49'];
export const isEea = (e164: string | null | undefined) => !!e164 && EEA.some((cc) => e164.startsWith(cc));

function rates(): CostRate[] {
  return config.billing.costRates.length ? config.billing.costRates : DEFAULT_COST_RATES;
}

export function rateFor(to: string): CostRate | null {
  let best: CostRate | null = null;
  for (const r of rates()) if (to.startsWith(r.prefix) && (!best || r.prefix.length > best.prefix.length)) best = r;
  return best;
}

/** Twilio's price per minute for a call to `to` that shows `from`. */
export function telecomCostUsd(to: string, from?: string | null): number {
  const r = rateFor(to);
  if (!r) return UNKNOWN_COST_USD;
  // Origin-based rates only matter for EEA destinations; elsewhere both columns are the same.
  return isEea(to) && isEea(from) ? r.localUsd : r.foreignUsd;
}

/** All costs of one connected minute (telecom + voice agent + transcription + Claude), in USD. */
export function costPerMinuteUsd(to: string, from?: string | null): number {
  return telecomCostUsd(to, from) + config.billing.otherCostPerMinuteUsd;
}

const up5 = (cents: number) => Math.ceil(cents / 5 - 1e-9) * 5;

/** The user's price per minute in cents for a call to `to` shown from `from`. */
export function pricePerMinuteCents(to: string, from?: string | null): number {
  const b = config.billing;
  if (!(b.priceMarkup > 0)) return b.pricePerMinuteCents; // PRICE_MARKUP=0: one flat price
  return Math.max(b.pricePerMinuteCents, up5(costPerMinuteUsd(to, from) * 100 * b.priceMarkup));
}

/** The cheapest price per minute anyone pays (shown as "from $x a minute"). */
export function lowestPriceCents(): number {
  const b = config.billing;
  if (!(b.priceMarkup > 0)) return b.pricePerMinuteCents;
  const all = rates().flatMap((r) => [r.localUsd, r.foreignUsd]);
  const min = all.length ? Math.min(...all) : UNKNOWN_COST_USD;
  return Math.max(b.pricePerMinuteCents, up5((min + b.otherCostPerMinuteUsd) * 100 * b.priceMarkup));
}

/** Seconds that are billed for `seconds` of talk: rounded up to the billing step (default: whole minutes). */
export function billedSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  const step = Math.max(1, Math.round(config.billing.stepSeconds || 1));
  return Math.ceil(seconds / step) * step;
}

/** What `seconds` of talk costs the user at `perMinuteCents`. */
export function chargeCents(seconds: number, perMinuteCents: number): number {
  const s = billedSeconds(seconds);
  return s > 0 ? Math.ceil((s * perMinuteCents) / 60) : 0;
}

/** The longest talk time `cents` pays for, in whole billing steps. */
export function secondsCovered(cents: number, perMinuteCents: number): number {
  if (cents <= 0 || perMinuteCents <= 0) return 0;
  const step = Math.max(1, Math.round(config.billing.stepSeconds || 1));
  return Math.floor(Math.floor((cents * 60) / perMinuteCents) / step) * step;
}
