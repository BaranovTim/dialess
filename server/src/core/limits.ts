// check_offer: plain code that compares an offer with the user's limits. No AI involved.
// Pure functions, unit tested.
import type { Limits, TimeWindow } from '../types.ts';

export type OfferInput = {
  start?: string | null; // local time, 'YYYY-MM-DDTHH:MM'
  end?: string | null;
  provider?: string | null;
  fee_eur?: number | null;
};

// The user's fee limit is in US dollars (like the balance), but a business names its fee in its own currency.
// Rounded rates are enough here: they only decide whether an extra fee is above the limit.
const USD_PER: Record<string, number> = {
  USD: 1, EUR: 1.17, GBP: 1.34, CHF: 1.25, PLN: 0.275, CZK: 0.048, HUF: 0.003, RON: 0.23, SEK: 0.106, NOK: 0.1, DKK: 0.157,
  UAH: 0.024, MDL: 0.06, CAD: 0.73, AUD: 0.66, NZD: 0.58, TRY: 0.024, JPY: 0.0067, INR: 0.0115,
};

/** A fee in US dollars, or null when the currency is not known (then it counts as above any limit). */
export function feeInUsd(amount: number, currency: string): number | null {
  if (amount === 0) return 0;
  const rate = USD_PER[currency.trim().toUpperCase()];
  return rate ? Math.round(amount * rate * 100) / 100 : null;
}

export type OfferVerdict = {
  verdict: 'allowed' | 'outside_limits';
  reasons: string[]; // why it is outside, in plain English
  confirm_on_call: string[]; // things the agent must still confirm before agreeing
};

/** Accepts '2026-11-20T14:30', '2026-11-20 14:30', '2026-11-20T14:30:00', '2026-11-20T14:30:00+02:00'. */
export function normLocal(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})/);
  if (!m) return null;
  return `${m[1]}T${m[2]!.padStart(2, '0')}:${m[3]}`;
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(dr|gyd|dr\.|gyd\.)\b\.?/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sameProvider(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  // compare surnames: last word, ignoring Lithuanian endings (Petrauskas/Petrausko/Petrauską)
  const stem = (w: string) => w.split(' ').pop()!.replace(/(as|o|a|ui|e|ienė|iene|is|io|iui|ys|aite|yte|ute)$/, '');
  return stem(x).length >= 4 && stem(x) === stem(y);
}

export function inWindow(start: string, end: string | null, w: TimeWindow): boolean {
  const from = normLocal(w.from);
  const to = normLocal(w.to);
  if (!from || !to) return false;
  const e = end ?? start;
  return start >= from && e <= to;
}

export function checkOffer(offer: OfferInput, limits: Limits): OfferVerdict {
  const reasons: string[] = [];
  const confirm: string[] = [];

  const start = normLocal(offer.start ?? null);
  const end = normLocal(offer.end ?? null);
  const windows = Array.isArray(limits.time_windows) ? limits.time_windows : [];

  if (windows.length) {
    if (!start) {
      reasons.push('No exact date and time was given. Ask for the exact date and time first.');
    } else if (!windows.some((w) => inWindow(start, end, w))) {
      reasons.push(`${fmt(start)} is outside the allowed times (${windows.map(fmtWindow).join('; ')}).`);
    }
  }

  const maxFee = Number.isFinite(Number(limits.max_extra_fee_eur)) ? Number(limits.max_extra_fee_eur) : 0;
  if (offer.fee_eur !== undefined && offer.fee_eur !== null && Number.isFinite(Number(offer.fee_eur))) {
    const fee = Number(offer.fee_eur);
    if (fee > maxFee) reasons.push(`The extra fee $${fee} is above the limit of $${maxFee}.`);
  } else {
    confirm.push(maxFee === 0 ? 'Confirm there is no extra fee.' : `Confirm any extra fee is at most $${maxFee}.`);
  }

  if (offer.provider && limits.other_provider_ok === false) {
    const current = limits.current_provider || '';
    if (current && !sameProvider(offer.provider, current)) {
      reasons.push(`Only ${current} is allowed, not ${offer.provider}.`);
    }
  }

  return { verdict: reasons.length ? 'outside_limits' : 'allowed', reasons, confirm_on_call: confirm };
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-11-20T15:15' → 'Fri 20 Nov, 15:15' */
export function fmt(local: string): string {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/);
  if (!m) return local;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return `${DAYS[d.getUTCDay()]} ${+m[3]!} ${MONTHS[+m[2]! - 1]}, ${m[4]}`;
}

export function fmtWindow(w: TimeWindow): string {
  const from = normLocal(w.from);
  const to = normLocal(w.to);
  if (!from || !to) return `${w.from} – ${w.to}`;
  if (from.slice(0, 10) === to.slice(0, 10)) return `${fmt(from)} – ${to.slice(11)}`;
  return `${fmt(from)} – ${fmt(to)}`;
}

/** A plain-text version of the limits, used in the agent prompt. */
export function limitsText(l: Limits): string {
  const parts: string[] = [];
  if (l.time_windows?.length) parts.push(`Allowed times: ${l.time_windows.map(fmtWindow).join('; ')}.`);
  parts.push(`Maximum extra fee: $${Number(l.max_extra_fee_eur) || 0}.`);
  parts.push(
    l.other_provider_ok
      ? 'Another doctor or provider is fine.'
      : `Only ${l.current_provider || 'the current provider'} is fine.`,
  );
  for (const k of l.must_keep || []) parts.push(`Must keep: ${k}.`);
  return parts.join(' ');
}

/** Validates and cleans a limits object coming from the app or from Claude. */
export function cleanLimits(input: any, fallbackMaxFee = 0): Limits {
  const windows: TimeWindow[] = Array.isArray(input?.time_windows)
    ? input.time_windows
        .map((w: any) => ({ from: normLocal(w?.from), to: normLocal(w?.to) }))
        .filter((w: any) => w.from && w.to && w.from <= w.to)
        .slice(0, 6)
    : [];
  const fee = Number(input?.max_extra_fee_eur);
  return {
    time_windows: windows as TimeWindow[],
    max_extra_fee_eur: Number.isFinite(fee) && fee >= 0 ? Math.min(fee, 10000) : fallbackMaxFee,
    other_provider_ok: input?.other_provider_ok !== false,
    current_provider: typeof input?.current_provider === 'string' && input.current_provider.trim() ? input.current_provider.trim().slice(0, 120) : null,
    must_keep: Array.isArray(input?.must_keep)
      ? input.must_keep.filter((s: unknown) => typeof s === 'string' && s.trim()).map((s: string) => s.trim().slice(0, 300)).slice(0, 5)
      : [],
  };
}
