// Local time helpers. The default zone is TIMEZONE (Vilnius); calls use the zone of the business being called.
import { config } from '../config.ts';

function parts(d: Date, tz = config.timezone) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'long',
    hour12: false,
  });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return { y: o.year!, m: o.month!, d: o.day!, hh: o.hour === '24' ? '00' : o.hour!, mm: o.minute!, weekday: o.weekday! };
}

const LT_WEEKDAYS: Record<string, string> = {
  Monday: 'pirmadienis',
  Tuesday: 'antradienis',
  Wednesday: 'trečiadienis',
  Thursday: 'ketvirtadienis',
  Friday: 'penktadienis',
  Saturday: 'šeštadienis',
  Sunday: 'sekmadienis',
};

/** e.g. { date: '2026-11-13', local: '2026-11-13T11:40', weekday: 'Friday', text: 'Friday 2026-11-13 11:40 (Vilnius time)' } */
export function nowLocal(d = new Date(), tz = config.timezone) {
  const p = parts(d, tz);
  const date = `${p.y}-${p.m}-${p.d}`;
  const local = `${date}T${p.hh}:${p.mm}`;
  return {
    date,
    local,
    weekday: p.weekday,
    weekdayLt: LT_WEEKDAYS[p.weekday] || p.weekday,
    text: `${p.weekday} ${date} ${p.hh}:${p.mm} (${tz.split('/').pop()!.replace(/_/g, ' ')} time)`,
  };
}

/** True for a time zone name this server knows, e.g. "America/Los_Angeles". */
export function isTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** ISO timestamp of local midnight today (for "calls today" limits). */
export function startOfLocalDayIso(d = new Date()): string {
  const p = parts(d);
  // Find the UTC instant whose local date is today and local time is 00:00 by testing offsets.
  for (let off = -14; off <= 14; off++) {
    const guess = new Date(Date.UTC(+p.y, +p.m - 1, +p.d, 0, 0) - off * 3600_000);
    const g = parts(guess);
    if (g.y === p.y && g.m === p.m && g.d === p.d && g.hh === '00' && g.mm === '00') return guess.toISOString();
  }
  return new Date(Date.UTC(+p.y, +p.m - 1, +p.d)).toISOString();
}

export function secondsBetween(fromIso: string | null, to = new Date()): number | null {
  if (!fromIso) return null;
  return Math.max(0, Math.round((to.getTime() - new Date(fromIso).getTime()) / 1000));
}

/** ISO timestamp of local midnight on the 1st of this month (for the monthly spending budget). */
export function startOfLocalMonthIso(d = new Date()): string {
  const p = parts(d);
  return startOfLocalDayIso(new Date(Date.UTC(+p.y, +p.m - 1, 1, 12, 0)));
}
