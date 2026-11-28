// Dialess for business: the receptionist's settings, opening hours, the business's own number,
// what incoming calls cost, and notifications to the owner.
import { config } from '../config.ts';
import { authUserPhone, db, eq } from '../db.ts';
import { bad, conflict, HttpError } from '../http.ts';
import { log } from '../log.ts';
import * as twilio from '../providers/twilio.ts';
import { addLedger, balanceOf, isUnlimited, money } from './billing.ts';
import { CALL_LANGUAGES, languageName } from './lang.ts';
import { checkCallee, prettyLt, toE164 } from './numbers.ts';
import { chargeCents, pricePerMinuteCents, secondsCovered } from './pricing.ts';
import { notifyUser } from './push.ts';

export type Hours = Record<string, [string, string][]>; // "0" = Sunday … "6" = Saturday
export type Business = {
  user_id: string;
  name: string;
  receptionist_on: boolean;
  phone_e164: string | null;
  phone_sid: string | null;
  number_since: string | null;
  greeting: string;
  about: string;
  services: string;
  faq: string;
  address: string;
  website: string;
  languages: string[];
  hours: Hours;
  timezone: string;
  transfer_phone: string | null;
  transfer_when: 'open' | 'always' | 'never';
  take_messages: boolean;
  take_bookings: boolean;
  booking_note: string;
  notify_push: boolean;
  notify_sms: boolean;
  notify_phone: string | null;
  created_at?: string;
  updated_at?: string;
};

export type ReceptionCall = {
  id: string;
  user_id: string;
  from_e164: string | null;
  to_e164: string | null;
  caller_name: string | null;
  status: 'in_call' | 'transferring' | 'transferred' | 'ended' | 'finished';
  outcome: 'answered' | 'message' | 'booking' | 'transferred' | 'missed' | 'short' | 'spam' | null;
  topic: string | null;
  summary: string | null;
  language: string | null;
  transcript: { t?: number | null; speaker: string; original: string; translated?: string | null }[];
  twilio_call_sid: string | null;
  el_conversation_ids: string[];
  transferred_to: string | null;
  transfer_reason: string | null;
  started_at: string;
  ended_at: string | null;
  duration_s: number | null;
  ai_seconds: number | null;
  transfer_seconds: number | null;
  cost_cents: number | null;
};

export type ReceptionRequest = {
  id: string;
  user_id: string;
  call_id: string | null;
  kind: 'message' | 'booking';
  caller_name: string | null;
  caller_phone: string | null;
  text: string;
  service: string | null;
  wanted_local: string | null;
  wanted_text: string | null;
  urgent: boolean;
  status: 'new' | 'done' | 'confirmed' | 'declined';
  created_at: string;
  handled_at: string | null;
};

export const DEFAULT_HOURS: Hours = {
  '0': [], '1': [['09:00', '18:00']], '2': [['09:00', '18:00']], '3': [['09:00', '18:00']], '4': [['09:00', '18:00']], '5': [['09:00', '18:00']], '6': [],
};

export function defaultBusiness(userId: string, name = ''): Business {
  return {
    user_id: userId, name, receptionist_on: false, phone_e164: null, phone_sid: null, number_since: null,
    greeting: '', about: '', services: '', faq: '', address: '', website: '', languages: ['lt', 'en'],
    hours: DEFAULT_HOURS, timezone: config.timezone, transfer_phone: null, transfer_when: 'open',
    take_messages: true, take_bookings: true, booking_note: '', notify_push: true, notify_sms: false, notify_phone: null,
  };
}

// ---------------------------------------------------------------- settings

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const txt = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r/g, '').trim().slice(0, max) : undefined);

export function cleanHours(input: unknown): Hours {
  const out: Hours = {};
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  for (let d = 0; d < 7; d++) {
    const raw = Array.isArray(src[String(d)]) ? (src[String(d)] as unknown[]) : [];
    out[String(d)] = raw
      .filter((r): r is [string, string] => Array.isArray(r) && HHMM.test(String(r[0])) && HHMM.test(String(r[1])) && String(r[0]) < String(r[1]))
      .slice(0, 3)
      .map((r) => [String(r[0]), String(r[1])] as [string, string])
      .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  return out;
}

function validTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); return true; } catch { return false; }
}

/** Takes the settings the owner sent and returns only the clean, allowed fields. */
export function cleanSettings(body: any): Partial<Business> {
  const p: Partial<Business> = {};
  const set = <K extends keyof Business>(k: K, v: Business[K] | undefined) => { if (v !== undefined) p[k] = v; };
  set('name', txt(body.name, 120));
  set('greeting', txt(body.greeting, 300));
  set('about', txt(body.about, 3000));
  set('services', txt(body.services, 6000));
  set('faq', txt(body.faq, 8000));
  set('address', txt(body.address, 300));
  set('website', txt(body.website, 200));
  set('booking_note', txt(body.booking_note, 1000));
  if (typeof body.receptionist_on === 'boolean') p.receptionist_on = body.receptionist_on;
  if (typeof body.take_messages === 'boolean') p.take_messages = body.take_messages;
  if (typeof body.take_bookings === 'boolean') p.take_bookings = body.take_bookings;
  if (typeof body.notify_push === 'boolean') p.notify_push = body.notify_push;
  if (typeof body.notify_sms === 'boolean') p.notify_sms = body.notify_sms;
  if (Array.isArray(body.languages)) {
    const langs = [...new Set(body.languages.map(String).filter((l: string) => CALL_LANGUAGES.includes(l)))].slice(0, 6) as string[];
    if (!langs.length) throw bad('Pick at least one language.', 'no_language');
    p.languages = langs;
  }
  if (body.hours !== undefined) p.hours = cleanHours(body.hours);
  if (typeof body.timezone === 'string') {
    if (!validTimeZone(body.timezone)) throw bad('Unknown time zone.', 'bad_timezone');
    p.timezone = body.timezone;
  }
  if (['open', 'always', 'never'].includes(body.transfer_when)) p.transfer_when = body.transfer_when;
  for (const k of ['transfer_phone', 'notify_phone'] as const) {
    if (body[k] === undefined) continue;
    const raw = String(body[k] || '').trim();
    if (!raw) { p[k] = null; continue; }
    const e164 = toE164(raw);
    if (!e164 || !/^\+\d{7,15}$/.test(e164)) throw bad('Enter the full phone number, with the country code.', 'invalid_number');
    if (/^\+?(112|911|999|000)$/.test(e164.replace('+', ''))) throw bad('Emergency numbers cannot be used.', 'invalid_number');
    // Calls are put through to the transfer phone at our cost: only numbers Dialess may call
    // (callable countries, no premium-rate or service lines).
    if (k === 'transfer_phone') {
      const chk = checkCallee(e164, { allowedCountryCodes: config.allowedCountryCodes, allowlist: [] });
      if (!chk.ok) throw bad(chk.reason, chk.code);
    }
    p[k] = e164;
  }
  return p;
}

export async function getBusiness(userId: string): Promise<Business | null> {
  return db.one<Business>('businesses', { user_id: eq(userId) });
}

export async function businessByNumber(e164: string): Promise<Business | null> {
  return e164 ? db.one<Business>('businesses', { phone_e164: eq(e164) }) : null;
}

/** The owner's business row, created on first use. */
export async function ensureBusiness(userId: string, name = ''): Promise<Business> {
  const have = await getBusiness(userId);
  if (have) return have;
  const [row] = await db.insertIgnore<Business>('businesses', defaultBusiness(userId, name), 'user_id');
  return row ?? (await getBusiness(userId)) ?? defaultBusiness(userId, name);
}

export async function saveBusiness(userId: string, patch: Partial<Business>): Promise<Business> {
  await ensureBusiness(userId);
  const [row] = await db.update<Business>('businesses', { user_id: eq(userId) }, { ...patch, updated_at: new Date().toISOString() });
  if (!row) throw new HttpError(500, 'save_failed', 'Could not save the settings.');
  return row;
}

/** What is still missing before the receptionist can go live, in the owner's words. */
export function setupGaps(b: Business): string[] {
  const gaps: string[] = [];
  if (!b.name.trim()) gaps.push('Add the business name.');
  if (!b.about.trim() && !b.services.trim() && !b.faq.trim()) gaps.push('Tell the receptionist about the business: what you do, services and prices, or common questions.');
  if (!b.phone_e164) gaps.push('Get your Dialess number.');
  return gaps;
}

// ---------------------------------------------------------------- opening hours

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Local date, time and weekday in a time zone. */
export function localNow(tz: string, d = new Date()) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'long', hour12: false });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  const hh = o.hour === '24' ? '00' : o.hour!;
  const date = `${o.year}-${o.month}-${o.day}`;
  return { date, hhmm: `${hh}:${o.minute}`, local: `${date}T${hh}:${o.minute}`, weekday: WEEKDAYS.indexOf(o.weekday!), weekdayName: o.weekday! };
}

function weekdayOfDate(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
}

/** True when `local` ('YYYY-MM-DDTHH:MM') is inside the opening hours. */
export function isOpenAt(hours: Hours, local: string): boolean {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(local);
  if (!m) return false;
  const day = hours[String(weekdayOfDate(m[1]!))] || [];
  return day.some(([from, to]) => m[2]! >= from && m[2]! < to);
}

export function isOpenNow(b: Pick<Business, 'hours' | 'timezone'>, d = new Date()): boolean {
  return isOpenAt(b.hours, localNow(b.timezone || config.timezone, d).local);
}

/** "Monday–Friday 09:00–18:00; Saturday 10:00–14:00; Sunday closed" */
export function hoursText(hours: Hours): string {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const label = (d: number) => (hours[String(d)] || []).map(([a, b]) => `${a}–${b}`).join(', ') || 'closed';
  const groups: { from: number; to: number; text: string }[] = [];
  for (const d of order) {
    const t = label(d);
    const last = groups[groups.length - 1];
    if (last && last.text === t) last.to = d;
    else groups.push({ from: d, to: d, text: t });
  }
  return groups.map((g) => `${g.from === g.to ? WEEKDAYS[g.from] : `${WEEKDAYS[g.from]}–${WEEKDAYS[g.to]}`} ${g.text}`).join('; ');
}

/** Can a call be put through to a person right now? */
export function canTransfer(b: Business, d = new Date()): { ok: true } | { ok: false; why: 'no_number' | 'off' | 'closed' } {
  if (!b.transfer_phone) return { ok: false, why: 'no_number' };
  if (b.transfer_when === 'never') return { ok: false, why: 'off' };
  if (b.transfer_when === 'open' && !isOpenNow(b, d)) return { ok: false, why: 'closed' };
  return { ok: true };
}

// ---------------------------------------------------------------- billing

/**
 * Price a minute of transferred time: RECEPTION_TRANSFER_PRICE_PER_MINUTE_CENTS when set, else the
 * normal call price for the staff phone's number shown from the business number (core/pricing.ts).
 */
export function transferPriceCents(staffPhone: string | null | undefined, businessNumber: string | null | undefined): number {
  if (config.reception.transferPricePerMinuteCents > 0) return config.reception.transferPricePerMinuteCents;
  return pricePerMinuteCents(staffPhone || '', businessNumber || null);
}

/**
 * What an incoming call costs: AI time per second at the receptionist price; transferred time at
 * the call price for the staff phone, rounded up like any outgoing call (it is one, to the staff phone).
 */
export function receptionCost(aiSeconds: number, transferSeconds: number, transferPerMinuteCents = transferPriceCents(null, null)): number {
  const ai = Math.max(0, aiSeconds || 0);
  const tr = Math.max(0, transferSeconds || 0);
  if (!ai && !tr) return 0;
  return Math.ceil((ai * config.reception.pricePerMinuteCents) / 60) + chargeCents(tr, transferPerMinuteCents);
}

/** How long a transfer to the staff phone may last: what the balance pays for (0 = not even a minute). */
export async function transferLimitS(b: Pick<Business, 'user_id' | 'transfer_phone' | 'phone_e164'>): Promise<number> {
  const max = Math.max(60, config.reception.maxCallSeconds);
  if (!config.billing.enabled || (await isUnlimited(b.user_id).catch(() => false))) return max;
  const balance = await balanceOf(b.user_id).catch(() => null);
  if (balance === null) return max; // billing tables missing: fail open, like outgoing calls
  return Math.min(max, secondsCovered(balance, transferPriceCents(b.transfer_phone, b.phone_e164)));
}

/** The number's monthly fee, once per 30-day period since the number was given. Safe to call often. */
export async function chargeMonthly(b: Business, now = new Date()): Promise<void> {
  if (!config.billing.enabled || !b.phone_e164 || !b.number_since || config.reception.monthlyCents <= 0) return;
  if (await isUnlimited(b.user_id).catch(() => false)) return;
  const since = new Date(b.number_since).getTime();
  if (!Number.isFinite(since)) return;
  const period = Math.max(0, Math.floor((now.getTime() - since) / (30 * 864e5)));
  try {
    await addLedger({
      user_id: b.user_id, ref: `reception-month:${b.user_id}:${b.phone_e164}:${period}`, kind: 'adjust',
      amount_cents: -config.reception.monthlyCents, note: `Business number ${prettyLt(b.phone_e164)} · month ${period + 1}`,
    });
  } catch (e: any) {
    log.warn('could not charge the monthly number fee', e?.message || e);
  }
}

/** Can the receptionist take a call now? False when the balance is empty. Fails open if billing is down. */
export async function receptionCanAnswer(userId: string): Promise<boolean> {
  if (!config.billing.enabled || (await isUnlimited(userId).catch(() => false))) return true;
  try {
    return (await balanceOf(userId)) >= Math.max(1, Math.ceil(config.reception.pricePerMinuteCents / 2));
  } catch {
    return true;
  }
}

export async function chargeReceptionCall(rc: ReceptionCall): Promise<number> {
  const cents = receptionCost(rc.ai_seconds ?? 0, rc.transfer_seconds ?? 0, transferPriceCents(rc.transferred_to, rc.to_e164));
  if (!config.billing.enabled || cents <= 0) return 0;
  if (await isUnlimited(rc.user_id).catch(() => false)) return 0;
  try {
    await addLedger({
      user_id: rc.user_id, ref: `reception:${rc.id}`, kind: 'call', amount_cents: -cents,
      note: `Incoming call${rc.caller_name ? ` from ${rc.caller_name}` : rc.from_e164 ? ` from ${prettyLt(rc.from_e164)}` : ''} · ${Math.round(rc.duration_s ?? 0)} s`,
    });
  } catch (e: any) {
    log.error(`could not charge reception call ${rc.id}:`, e?.message || e);
  }
  return cents;
}

export function pricing(b?: Pick<Business, 'transfer_phone' | 'phone_e164'> | null) {
  // Without a staff phone yet, quote a Lithuanian mobile (the usual case).
  const transfer = transferPriceCents(b?.transfer_phone || '+37061234567', b?.phone_e164 || null);
  return {
    currency: config.billing.currency,
    per_minute_cents: config.reception.pricePerMinuteCents,
    transfer_per_minute_cents: transfer,
    monthly_cents: config.reception.monthlyCents,
    text: `${money(config.reception.pricePerMinuteCents)} a minute while the AI talks, ${money(transfer)} a minute after a transfer to your phone (each started minute), and ${money(config.reception.monthlyCents)} a month for your number.`,
  };
}

// ---------------------------------------------------------------- the business's own number

/** Points a Twilio number at the receptionist webhooks. */
export async function wireNumber(sid: string) {
  await twilio.configureIncomingNumber(sid, `${config.publicUrl}/twilio/incoming`, `${config.publicUrl}/twilio/incoming-status`);
}

/**
 * Gives the business its own Dialess number: the first free one from RECEPTION_NUMBERS, or a newly bought
 * one in RECEPTION_BUY_COUNTRY. Throws 503 when neither is possible.
 */
export async function assignNumber(userId: string): Promise<Business> {
  const b = await ensureBusiness(userId);
  if (b.phone_e164) return b;
  // The first month is paid up front, so numbers are never bought for accounts that can't pay for them.
  if (config.billing.enabled && config.reception.monthlyCents > 0 && !(await isUnlimited(userId).catch(() => false))) {
    const have = await balanceOf(userId).catch(() => null);
    if (have !== null && have < config.reception.monthlyCents) {
      throw new HttpError(402, 'insufficient_balance', `Your number costs ${money(config.reception.monthlyCents)} a month, paid from your balance. Your balance is ${money(have)}: add money first.`, { balance_cents: have, needed_cents: config.reception.monthlyCents });
    }
  }
  let number: string | null = null;
  let sid: string | null = null;

  if (config.simulateCalls) {
    number = `+1555${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
  } else {
    for (const n of config.reception.numbers) {
      if (await businessByNumber(n)) continue;
      const found = await twilio.findOwnedNumber(n).catch(() => null);
      if (!found) { log.warn(`RECEPTION_NUMBERS has ${n}, but it is not on the Twilio account`); continue; }
      number = n; sid = found;
      break;
    }
    if (!number && config.reception.buyCountry) {
      const bought = await twilio.buyNumber({
        country: config.reception.buyCountry, type: config.reception.buyType, friendlyName: `Dialess · ${b.name || userId}`.slice(0, 64),
        voiceUrl: `${config.publicUrl}/twilio/incoming`, statusCallback: `${config.publicUrl}/twilio/incoming-status`,
        addressSid: config.reception.buyAddressSid || undefined, bundleSid: config.reception.buyBundleSid || undefined,
      });
      number = bought.phone; sid = bought.sid;
    }
    if (!number) throw new HttpError(503, 'no_numbers', 'No business numbers are free right now. We have been told and will set one up for you soon.');
    if (sid) await wireNumber(sid);
  }
  const [row] = await db.update<Business>('businesses', { user_id: eq(userId), phone_e164: 'is.null' }, { phone_e164: number, phone_sid: sid, number_since: new Date().toISOString() });
  if (!row) throw conflict('Someone else just took that number. Try again.', 'number_taken');
  await chargeMonthly(row);
  return row;
}

// ---------------------------------------------------------------- notifications

export async function ownerLanguage(userId: string): Promise<string> {
  const p = await db.one<{ app_language: string }>('profiles', { id: eq(userId), select: 'app_language' }).catch(() => null);
  return p?.app_language || 'en';
}

/** Tells the owner about a call or a request: push to their browsers, and an SMS if they turned it on. */
export async function notifyOwner(b: Business, msg: { title: string; body: string; url: string; tag?: string }) {
  if (b.notify_push !== false) await notifyUser(b.user_id, msg).catch(() => {});
  if (b.notify_sms && !config.simulateCalls) {
    const to = b.notify_phone || (await authUserPhone(b.user_id).catch(() => null));
    const from = b.phone_e164 || process.env.DIALESS_NUMBER || '';
    if (to && from) {
      await twilio.sendSms(to, from, `Dialess · ${msg.title}\n${msg.body}`.slice(0, 600)).catch((e) => log.warn('owner SMS failed', e?.message));
    }
  }
}

export const langList = (b: Business) => b.languages.map(languageName).join(', ');
