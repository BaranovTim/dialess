// Private stats page for the owner: GET /admin (the page) and GET /admin/stats (the numbers).
// Only accounts in ADMIN_PHONES / ADMIN_EMAILS may read the numbers (UNLIMITED_PHONES when both are empty).
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.ts';
import { db, type AuthUser } from '../db.ts';
import { forbidden, type Req, type Router } from '../http.ts';
import { log } from '../log.ts';
import { requireUser } from './app.ts';

type AuthRow = { id: string; phone?: string; email?: string; created_at?: string; last_sign_in_at?: string | null; phone_confirmed_at?: string | null };
type CallRow = {
  id: string; user_id: string; business_name: string; to_e164: string; call_language: string; user_language: string;
  status: string; outcome: string | null; duration_s: number | null; created_at: string; confirmed_at: string | null;
};
type LedgerRow = { user_id: string; kind: string; amount_cents: number; created_at: string };
type TopupRow = { user_id: string; amount_cents: number; currency: string; status: string; created_at: string; paid_at: string | null };

export function isAdmin(user: AuthUser): boolean {
  const { phones, emails } = config.admin;
  const phoneList = phones.length || emails.length ? phones : config.billing.unlimitedPhones;
  if (user.phone && user.phoneConfirmed && phoneList.includes(user.phone)) return true;
  if (user.email && emails.includes(user.email.toLowerCase())) return true;
  return false;
}

async function requireAdmin(req: Req): Promise<AuthUser> {
  const user = await requireUser(req);
  if (!isAdmin(user)) throw forbidden('This page is only for the Dialess owner.', 'not_admin');
  return user;
}

/** Every sign-in account, from Supabase Auth (admin API). Null when it can't be read. */
async function authUsers(): Promise<AuthRow[] | null> {
  const key = config.supabase.serviceKey;
  const headers: Record<string, string> = { apikey: key };
  if (key.startsWith('eyJ')) headers.authorization = `Bearer ${key}`;
  const out: AuthRow[] = [];
  for (let page = 1; page <= 50; page++) {
    const res = await fetch(`${config.supabase.url}/auth/v1/admin/users?page=${page}&per_page=1000`, { headers }).catch(() => null);
    if (!res || !res.ok) return page === 1 ? null : out;
    const j = (await res.json().catch(() => null)) as { users?: AuthRow[] } | AuthRow[] | null;
    const users = Array.isArray(j) ? j : j?.users || [];
    out.push(...users);
    if (users.length < 1000) break;
  }
  return out;
}

/** Twilio's own total spend this month (USD), or null. */
async function twilioThisMonth(): Promise<{ usd: number; currency: string } | null> {
  if (!config.twilio.accountSid || !config.twilio.authToken || config.simulateCalls) return null;
  const url = `${config.twilio.apiBase}/2010-04-01/Accounts/${config.twilio.accountSid}/Usage/Records/ThisMonth.json?Category=totalprice`;
  try {
    const res = await fetch(url, {
      headers: { authorization: 'Basic ' + Buffer.from(`${config.twilio.accountSid}:${config.twilio.authToken}`).toString('base64') },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { usage_records?: { price?: string; price_unit?: string }[] };
    const r = j.usage_records?.[0];
    return r ? { usd: Number(r.price) || 0, currency: (r.price_unit || 'usd').toUpperCase() } : null;
  } catch {
    return null;
  }
}

const twilioGet = async <T>(pathAndQuery: string): Promise<T | null> => {
  if (!config.twilio.accountSid || !config.twilio.authToken || config.simulateCalls) return null;
  try {
    const res = await fetch(`${config.twilio.apiBase}/2010-04-01/Accounts/${config.twilio.accountSid}/${pathAndQuery}`, {
      headers: { authorization: 'Basic ' + Buffer.from(`${config.twilio.accountSid}:${config.twilio.authToken}`).toString('base64') },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      log.warn(`admin stats: Twilio ${pathAndQuery.split('?')[0]} -> ${res.status}`);
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  }
};

/** What is left on the Twilio account right now (can be negative), or null. */
async function twilioBalance(): Promise<{ amount: number; currency: string } | null> {
  const j = await twilioGet<{ balance?: string; currency?: string }>('Balance.json');
  if (!j || j.balance == null) return null;
  return { amount: Number(j.balance) || 0, currency: (j.currency || 'USD').toUpperCase() };
}

/** Twilio's total spend per day (UTC days, as Twilio counts them), day -> amount. Null when it can't be read. */
async function twilioDaily(startDay: string, endDay: string): Promise<Map<string, number> | null> {
  const j = await twilioGet<{ usage_records?: { start_date?: string; price?: string }[] }>(
    `Usage/Records/Daily.json?Category=totalprice&StartDate=${startDay}&EndDate=${endDay}&PageSize=1000`,
  );
  if (!j) return null;
  const m = new Map<string, number>();
  for (const r of j.usage_records || []) if (r.start_date) m.set(r.start_date, (m.get(r.start_date) || 0) + (Number(r.price) || 0));
  return m;
}

function maskPhone(p?: string): string {
  if (!p) return '';
  const d = p.startsWith('+') ? p : `+${p}`;
  return d.length > 8 ? `${d.slice(0, 4)} ••• ${d.slice(-3)}` : d;
}
function maskEmail(e?: string): string {
  if (!e) return '';
  const [name, dom] = e.split('@');
  return `${(name || '').slice(0, 2)}•••@${dom || ''}`;
}

const dayFmt = () => new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
const OUTCOMES = ['done', 'needs_ok', 'unsure', 'failed'] as const;

export async function buildStats(days: number) {
  const warnings: string[] = [];
  const safe = async <T>(name: string, p: Promise<T[]>): Promise<T[]> => {
    try {
      return await p;
    } catch (e) {
      warnings.push(`Could not read ${name}`);
      log.warn(`admin stats: ${name}: ${(e as Error).message}`);
      return [];
    }
  };

  // Twilio balance + spend per day for the last 365 days (one request each, fetched alongside the rest).
  const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const twilioDailyP = twilioDaily(utcDay(Date.now() - 365 * 86400e3), utcDay(Date.now()));
  const twilioBalanceP = twilioBalance();

  const [auth, profiles, calls, ledger, topups, idChecks, twilio] = await Promise.all([
    authUsers(),
    safe<{ id: string; created_at: string; app_language: string; name_verified?: boolean }>('profiles', db.select('profiles', { select: 'id,created_at,app_language,name_verified', limit: 100000 })),
    safe<CallRow>('calls', db.select('calls', {
      select: 'id,user_id,business_name,to_e164,call_language,user_language,status,outcome,duration_s,created_at,confirmed_at',
      status: 'neq.draft', order: 'created_at.desc', limit: 100000,
    })),
    safe<LedgerRow>('balance_ledger', db.select('balance_ledger', { select: 'user_id,kind,amount_cents,created_at', limit: 200000 })),
    safe<TopupRow>('topups', db.select('topups', { select: 'user_id,amount_cents,currency,status,created_at,paid_at', status: 'eq.paid', limit: 100000 })),
    safe<{ user_id: string; status: string }>('identity_checks', db.select('identity_checks', { select: 'user_id,status', limit: 100000 })),
    twilioThisMonth(),
  ]);

  // Accounts: Supabase Auth when readable, else the profiles table.
  if (!auth) warnings.push('Supabase Auth user list not readable; sign-ups come from profiles');
  const accounts: AuthRow[] = auth ?? profiles.map((p) => ({ id: p.id, created_at: p.created_at }));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const profileById = new Map(profiles.map((p) => [p.id, p]));

  const now = Date.now();
  const sinceMs = days > 0 ? now - days * 86400e3 : 0;
  const inPeriod = (iso?: string | null) => !!iso && Date.parse(iso) >= sinceMs;

  // Calls that actually dialled (or tried to): not drafts, not blocked by the safety checks.
  const placed = calls.filter((c) => c.status !== 'blocked' && c.status !== 'draft');
  const placedP = placed.filter((c) => inPeriod(c.confirmed_at || c.created_at));
  const blockedP = calls.filter((c) => c.status === 'blocked' && inPeriod(c.created_at)).length;

  const outcomes: Record<string, number> = { done: 0, needs_ok: 0, unsure: 0, failed: 0, in_progress: 0 };
  for (const c of placedP) {
    if (c.outcome && c.outcome in outcomes) outcomes[c.outcome]!++;
    else if (c.status !== 'finished') outcomes.in_progress!++;
  }
  const finished = OUTCOMES.reduce((s, k) => s + outcomes[k]!, 0);
  const seconds = (list: CallRow[]) => list.reduce((s, c) => s + (Number(c.duration_s) || 0), 0);
  const secP = seconds(placedP);
  const answered = placedP.filter((c) => (Number(c.duration_s) || 0) > 0);

  const activeUsers = new Set(placedP.map((c) => c.user_id));
  const sum = (rows: { amount_cents: number }[]) => rows.reduce((s, r) => s + Number(r.amount_cents || 0), 0);
  const topupsP = topups.filter((t) => inPeriod(t.paid_at || t.created_at));
  const ledgerP = ledger.filter((l) => inPeriod(l.created_at));
  const balances = new Map<string, number>();
  for (const l of ledger) balances.set(l.user_id, (balances.get(l.user_id) || 0) + Number(l.amount_cents || 0));
  const payers = new Set(topups.map((t) => t.user_id));

  // Daily series (Vilnius days), oldest first. "All" starts at the first account or call, at most 365 days.
  const fmt = dayFmt();
  let firstMs = now;
  for (const iso of [...accounts.map((a) => a.created_at), ...calls.map((c) => c.created_at)]) {
    const t = Date.parse(iso || '');
    if (t < firstMs) firstMs = t;
  }
  const startMs = days > 0 ? sinceMs : Math.max(firstMs, now - 365 * 86400e3);
  const nDays = Math.max(1, Math.min(366, Math.ceil((now - startMs) / 86400e3) + 1));
  const series: { day: string; calls: number; done: number; failed: number; other: number; signups: number; minutes: number; revenue_cents: number }[] = [];
  const idx = new Map<string, number>();
  for (let i = nDays - 1; i >= 0; i--) {
    const day = fmt.format(new Date(now - i * 86400e3));
    if (idx.has(day)) continue;
    idx.set(day, series.length);
    series.push({ day, calls: 0, done: 0, failed: 0, other: 0, signups: 0, minutes: 0, revenue_cents: 0 });
  }
  const bucket = (iso?: string | null) => (iso ? series[idx.get(fmt.format(new Date(iso))) ?? -1] : undefined);
  for (const c of placed) {
    const b = bucket(c.confirmed_at || c.created_at);
    if (!b) continue;
    b.calls++;
    b.minutes += (Number(c.duration_s) || 0) / 60;
    if (c.outcome === 'done') b.done++;
    else if (c.outcome === 'failed') b.failed++;
    else b.other++;
  }
  for (const a of accounts) {
    const b = bucket(a.created_at);
    if (b) b.signups++;
  }
  for (const t of topups) {
    const b = bucket(t.paid_at || t.created_at);
    if (b) b.revenue_cents += Number(t.amount_cents) || 0;
  }
  for (const s of series) s.minutes = Math.round(s.minutes * 10) / 10;

  // Twilio, day to day: spend per day (Twilio's UTC days) and what is left on the account now.
  const [twDaily, twBalance] = await Promise.all([twilioDailyP, twilioBalanceP]);
  const twilioSeries = series.map((s) => ({ day: s.day, usd: twDaily ? Math.round((twDaily.get(s.day) || 0) * 100) / 100 : 0 }));
  const twSpend = (n: number) => {
    if (!twDaily) return null;
    let t = 0;
    for (let i = 1; i <= n; i++) t += twDaily.get(utcDay(now - i * 86400e3)) || 0; // full days only, not today
    return Math.round(t * 100) / 100;
  };
  const last7 = twSpend(7);
  const perDay7 = last7 == null ? null : Math.round((last7 / 7) * 100) / 100;
  const twilioInfo = {
    balance: twBalance,
    today_usd: twDaily ? Math.round((twDaily.get(utcDay(now)) || 0) * 100) / 100 : null,
    yesterday_usd: twSpend(1),
    last_7_days_usd: last7,
    last_30_days_usd: twSpend(30),
    avg_per_day_7_usd: perDay7,
    days_left: twBalance && perDay7 ? (twBalance.amount <= 0 ? 0 : Math.floor(twBalance.amount / perDay7)) : null,
    period_usd: twDaily ? Math.round(twilioSeries.reduce((t, x) => t + x.usd, 0) * 100) / 100 : null,
    series: twDaily ? twilioSeries : null,
  };
  if (!twBalance && !config.simulateCalls) warnings.push('Twilio balance not readable');

  const count = <T>(list: T[], key: (x: T) => string | undefined | null) => {
    const m = new Map<string, number>();
    for (const x of list) {
      const k = key(x) || 'unknown';
      m.set(k, (m.get(k) || 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ key: k, count: n }));
  };
  const countryOf = (e164: string) => {
    const m = /^\+(1|7|2\d|3[0-69]|4[0-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]|\d{3})/.exec(e164 || '');
    return m ? `+${m[1]}` : 'unknown';
  };

  const userLabel = (id: string) => {
    const a = byId.get(id);
    return maskPhone(a?.phone) || maskEmail(a?.email) || id.slice(0, 8);
  };
  const callsByUser = new Map<string, number>();
  for (const c of placed) callsByUser.set(c.user_id, (callsByUser.get(c.user_id) || 0) + 1);
  const idVerified = new Set(idChecks.filter((i) => i.status === 'verified').map((i) => i.user_id));

  const pricePerMinCents = config.billing.pricePerMinuteCents;

  return {
    generated_at: new Date().toISOString(),
    days,
    timezone: config.timezone,
    currency: config.billing.currency.toUpperCase(),
    mode: config.simulateCalls ? 'simulate' : 'live',
    warnings,
    users: {
      total: accounts.length,
      new: accounts.filter((a) => inPeriod(a.created_at)).length,
      active: activeUsers.size,
      phone_confirmed: auth ? accounts.filter((a) => a.phone && a.phone_confirmed_at).length : null,
      id_verified: idVerified.size,
      paying: payers.size,
      signed_in_period: auth ? accounts.filter((a) => inPeriod(a.last_sign_in_at)).length : null,
    },
    calls: {
      total_all_time: placed.length,
      placed: placedP.length,
      blocked: blockedP,
      answered: answered.length,
      outcomes,
      finished,
      success_rate: finished ? outcomes.done! / finished : null,
      minutes: Math.round((secP / 60) * 10) / 10,
      minutes_all_time: Math.round((seconds(placed) / 60) * 10) / 10,
      avg_seconds: answered.length ? Math.round(seconds(answered) / answered.length) : null,
      calls_per_active_user: activeUsers.size ? Math.round((placedP.length / activeUsers.size) * 10) / 10 : null,
    },
    money: {
      revenue_cents: sum(topupsP),
      revenue_all_time_cents: sum(topups),
      topups: topupsP.length,
      charged_cents: -sum(ledgerP.filter((l) => l.kind === 'call')),
      welcome_cents: sum(ledgerP.filter((l) => l.kind === 'welcome')),
      refunds_cents: -sum(ledgerP.filter((l) => l.kind === 'refund' || l.kind === 'adjust')),
      balances_cents: [...balances.values()].reduce((s, v) => s + Math.max(0, v), 0),
      price_per_minute_cents: pricePerMinCents,
      est_cost_usd: Math.round((secP / 60) * config.limits.costPerMinuteUsd * 100) / 100,
      cost_per_minute_usd: config.limits.costPerMinuteUsd,
      twilio_this_month: twilio,
    },
    series,
    twilio: twilioInfo,
    breakdown: {
      call_languages: count(placedP, (c) => c.call_language).slice(0, 8),
      app_languages: count(profiles, (p) => p.app_language).slice(0, 8),
      countries_called: count(placedP, (c) => countryOf(c.to_e164)).slice(0, 8),
      top_businesses: count(placedP, (c) => c.business_name?.trim()).filter((b) => b.key !== 'unknown').slice(0, 8),
    },
    recent_calls: placedP.slice(0, 25).map((c) => ({
      at: c.confirmed_at || c.created_at,
      user: userLabel(c.user_id),
      business: c.business_name || '',
      to: maskPhone(c.to_e164),
      language: c.call_language,
      status: c.status,
      outcome: c.outcome,
      duration_s: c.duration_s,
    })),
    recent_users: [...accounts]
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
      .slice(0, 15)
      .map((a) => ({
        joined: a.created_at || null,
        last_sign_in: a.last_sign_in_at || null,
        who: maskPhone(a.phone) || maskEmail(a.email) || a.id.slice(0, 8),
        language: profileById.get(a.id)?.app_language || null,
        id_verified: idVerified.has(a.id),
        calls: callsByUser.get(a.id) || 0,
        balance_cents: balances.get(a.id) ?? null,
        paid: payers.has(a.id),
      })),
  };
}

// ---------- Twilio balance by SMS every morning
// One text a day to the owner's phone (TWILIO_REPORT_TO, else ADMIN_PHONES, else UNLIMITED_PHONES),
// sent from DIALESS_NUMBER at TWILIO_REPORT_HOUR (default 9) in TIMEZONE. TWILIO_REPORT=off stops it.

function reportRecipients(): string[] {
  const own = (process.env.TWILIO_REPORT_TO || '').split(',').map((p) => '+' + p.replace(/\D/g, '')).filter((p) => p.length > 6);
  if (own.length) return own;
  return config.admin.phones.length ? config.admin.phones : config.billing.unlimitedPhones;
}

export async function twilioReportText(): Promise<string | null> {
  const now = Date.now();
  const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const [bal, daily] = await Promise.all([twilioBalance(), twilioDaily(utcDay(now - 8 * 86400e3), utcDay(now))]);
  if (!bal) return null;
  const money = (v: number) => (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2);
  const lines = [`Dialess · Twilio balance ${money(bal.amount)}${bal.currency !== 'USD' ? ' ' + bal.currency : ''}`];
  if (daily) {
    const day = (i: number) => daily.get(utcDay(now - i * 86400e3)) || 0;
    const y = day(1);
    let week = 0;
    for (let i = 1; i <= 7; i++) week += day(i);
    lines.push(`Yesterday ${money(y)}, last 7 days ${money(week)} (${money(week / 7)}/day)`);
    if (bal.amount <= 0) lines.push('Balance is at or below zero: top up now, or Twilio may suspend calls.');
    else if (week > 0) {
      const left = Math.floor(bal.amount / (week / 7));
      lines.push(left < 7 ? `Only about ${left} days left at this pace. Top up soon.` : `About ${left} days left at this pace.`);
    }
  }
  return lines.join('\n');
}

export async function sendTwilioReport(): Promise<{ sent: number; text: string | null; error?: string }> {
  const text = await twilioReportText();
  const to = reportRecipients();
  if (!text) return { sent: 0, text, error: 'Twilio balance not readable' };
  const { sendSms, firstOwnedNumber } = await import('../providers/twilio.ts');
  const from = process.env.DIALESS_NUMBER || (await firstOwnedNumber().catch(() => null)) || '';
  if (!from || !to.length) return { sent: 0, text, error: !from ? 'no Twilio number to send from' : 'owner phone not set (TWILIO_REPORT_TO)' };
  let sent = 0;
  let error: string | undefined;
  for (const p of to) {
    try {
      await sendSms(p, from, text);
      sent++;
    } catch (e) {
      error = (e as Error).message;
      log.warn('Twilio daily report SMS failed', error);
    }
  }
  return { sent, text, error };
}

let lastReportDay = '';
export function startTwilioDailyReport() {
  if (config.simulateCalls || /^(0|off|false|no)$/i.test(process.env.TWILIO_REPORT || '')) return;
  const hour = Number(process.env.TWILIO_REPORT_HOUR ?? 9);
  const tick = async () => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const day = `${get('year')}-${get('month')}-${get('day')}`;
    if (Number(get('hour')) !== hour || lastReportDay === day) return;
    lastReportDay = day;
    const r = await sendTwilioReport().catch((e) => ({ sent: 0, error: (e as Error).message }));
    log.info(`Twilio daily report: sent ${r.sent}${r.error ? ` (${r.error})` : ''}`);
  };
  setInterval(() => void tick(), 5 * 60_000).unref();
  setTimeout(() => void tick(), 30_000).unref();
}

const PERIODS = [7, 30, 90, 365, 0];

export function registerAdminRoutes(r: Router) {
  const page = async () => {
    const html = await fs.readFile(path.join(config.webDir, 'admin.html'), 'utf8');
    return { text: html, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-robots-tag': 'noindex' } };
  };
  r.get('/admin', page);
  r.get('/stats', page);

  r.get('/admin/me', async (req) => {
    const user = await requireUser(req);
    return { json: { admin: isAdmin(user) }, headers: { 'cache-control': 'no-store' } };
  });

  // "Text me now" on the stats page: sends today's Twilio balance SMS straight away.
  r.post('/admin/twilio-report', async (req) => {
    await requireAdmin(req);
    return { json: await sendTwilioReport(), headers: { 'cache-control': 'no-store' } };
  });

  r.get('/admin/stats', async (req) => {
    await requireAdmin(req);
    const d = Number(req.query.get('days') ?? 30);
    const days = PERIODS.includes(d) ? d : 30;
    return { json: await buildStats(days), headers: { 'cache-control': 'no-store' } };
  });
}
