// When a business can be called. Calls are only placed inside usual Lithuanian business hours,
// so a scheduled call never rings a clinic at 22:00 or on a Sunday.
import { config } from '../config.ts';
import { nowLocal } from './time.ts';

/** Opening hours per weekday (0 = Sunday), as [from, to] in local HH:MM, or null when closed. */
export const BUSINESS_HOURS: Array<[string, string] | null> = [
  null, // Sunday
  ['08:00', '18:00'],
  ['08:00', '18:00'],
  ['08:00', '18:00'],
  ['08:00', '18:00'],
  ['08:00', '18:00'],
  ['10:00', '14:00'], // Saturday
];

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, '0');

function weekdayOf(local: string): number {
  const m = LOCAL_RE.exec(local)!;
  return new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)).getUTCDay();
}
function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y!, m! - 1, d! + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function isOpen(local: string): boolean {
  if (!LOCAL_RE.test(local)) return false;
  const h = BUSINESS_HOURS[weekdayOf(local)];
  const hhmm = local.slice(11, 16);
  return !!h && hhmm >= h[0] && hhmm < h[1];
}

/** The first local time at or after `local` when businesses are open. */
export function nextOpen(local: string): string {
  let date = local.slice(0, 10);
  let hhmm = local.slice(11, 16);
  for (let i = 0; i < 8; i++) {
    const h = BUSINESS_HOURS[weekdayOf(`${date}T00:00`)];
    if (h && hhmm < h[1]) return `${date}T${hhmm < h[0] ? h[0] : hhmm}`;
    date = addDays(date, 1);
    hhmm = '00:00';
  }
  return local;
}

/** Converts a local time ('YYYY-MM-DDTHH:MM', Vilnius by default) to an ISO UTC instant. */
export function localToIso(local: string, tz = config.timezone): string {
  const m = LOCAL_RE.exec(local);
  if (!m) throw new Error('bad local time');
  const target = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  for (let off = -14 * 60; off <= 14 * 60; off += 15) {
    const guess = new Date(target - off * 60_000);
    if (nowLocal(guess).local === local && tz === config.timezone) return guess.toISOString();
  }
  return new Date(target).toISOString();
}

export type ScheduleCheck = { ok: true; at: string } | { ok: false; code: string; reason: string; suggestion?: string };

/** Checks a requested call time: well-formed, in the future, within 30 days, inside business hours. */
export function checkScheduleTime(local: string, now = new Date()): ScheduleCheck {
  if (!LOCAL_RE.test(local)) return { ok: false, code: 'bad_time', reason: 'Pick a date and a time.' };
  const nowL = nowLocal(now).local;
  if (local <= nowL) return { ok: false, code: 'in_past', reason: 'Pick a time in the future.' };
  if (local > nowLocal(new Date(now.getTime() + 30 * 864e5)).local) return { ok: false, code: 'too_far', reason: 'Calls can be scheduled up to 30 days ahead.' };
  if (!isOpen(local)) {
    const suggestion = nextOpen(local);
    return { ok: false, code: 'closed', reason: 'Businesses are usually closed then (Mon–Fri 8:00–18:00, Sat 10:00–14:00).', suggestion };
  }
  return { ok: true, at: localToIso(local) };
}
