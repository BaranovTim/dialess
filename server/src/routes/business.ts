// Dialess for business: the owner's endpoints (receptionist settings, number, call log, inbox),
// Twilio's webhooks for incoming calls, and the receptionist agent's tools.
import { config } from '../config.ts';
import { db, eq, type AuthUser } from '../db.ts';
import { bad, conflict, forbidden, HttpError, notFound, type Req, type Router } from '../http.ts';
import { log } from '../log.ts';
import { verifyToolToken } from '../providers/elevenlabs.ts';
import * as twilio from '../providers/twilio.ts';
import {
  assignNumber, businessByNumber, canTransfer, chargeMonthly, cleanSettings, ensureBusiness, getBusiness, hoursText, isOpenNow, pricing,
  saveBusiness, setupGaps, type Business, type ReceptionCall, type ReceptionRequest,
} from '../core/business.ts';
import {
  afterTransfer, answerIncoming, finishReceptionCall, incomingEnded, loadReceptionCall, receptionFirstMessage, rememberReceptionTranscript, toolRequestBooking,
  toolTakeMessage, toolTransfer, whisperTwiml,
} from '../core/reception.ts';
import { allow } from '../core/ratelimit.ts';
import { balanceOf, ensureWelcome, money } from '../core/billing.ts';
import { prettyLt } from '../core/numbers.ts';
import { startOfLocalDayIso } from '../core/time.ts';
import { requireUser } from './app.ts';

const xml = (s: string) => ({ xml: s });

function checkSig(req: Req) {
  if (!twilio.verifyTwilio(req.url, req.form, req.headers['x-twilio-signature'] as string | undefined)) {
    log.warn(`bad Twilio signature on ${req.path}`);
    throw forbidden('Bad signature', 'bad_signature');
  }
}

async function profileOf(userId: string) {
  return db.one<{ id: string; account_type?: string; business_name?: string | null; display_name?: string | null }>('profiles', { id: eq(userId) });
}

/** The signed-in owner and their business. Personal accounts get 403 not_business. */
async function owner(req: Req): Promise<{ userId: string; b: Business; user: AuthUser }> {
  const user = await requireUser(req);
  const p = await profileOf(user.id);
  if (p?.account_type !== 'business') throw new HttpError(403, 'not_business', 'Switch to a business account in Settings first.');
  return { userId: user.id, user, b: await ensureBusiness(user.id, p.business_name || '') };
}

function view(b: Business) {
  const t = canTransfer(b);
  return {
    business: b,
    gaps: setupGaps(b),
    live: b.receptionist_on && !!b.phone_e164 && !!config.reception.agentId,
    agent_ready: !!config.reception.agentId || config.simulateCalls,
    open_now: isOpenNow(b),
    hours_text: hoursText(b.hours),
    can_transfer_now: t.ok,
    first_message: receptionFirstMessage(b),
    number_pretty: b.phone_e164 ? prettyLt(b.phone_e164) : null,
    pricing: pricing(b),
    numbers_available: config.simulateCalls || config.reception.numbers.length > 0 || !!config.reception.buyCountry,
  };
}

/** A reception tool call from the agent: reception_call_id plus the per-call token. */
async function toolCall(req: Req): Promise<{ rc: ReceptionCall; b: Business }> {
  const id = String(req.body?.reception_call_id || '');
  const token = req.headers['x-dialess-token'] as string | undefined;
  if (!config.skipSignatureChecks && !verifyToolToken(`rc:${id}`, token)) throw forbidden('Bad tool token', 'bad_token');
  const rc = await loadReceptionCall(id);
  if (!rc) throw notFound('Unknown call');
  const b = await getBusiness(rc.user_id);
  if (!b) throw notFound('Unknown business');
  return { rc, b };
}

export function registerBusinessRoutes(r: Router) {
  // ---------------------------------------------------------------- account type (sign-up and Settings)
  r.post('/account/type', async (req) => {
    const user = await requireUser(req);
    const type = req.body.account_type;
    if (type !== 'personal' && type !== 'business') throw bad('Pick personal or business.', 'bad_type');
    const name = typeof req.body.business_name === 'string' ? req.body.business_name.trim().slice(0, 120) : undefined;
    if (type === 'business' && name !== undefined && !name) throw bad('Add the business name.', 'no_name');
    const patch: Record<string, unknown> = { account_type: type };
    if (name) patch.business_name = name;
    let [profile] = await db.update('profiles', { id: eq(user.id) }, patch);
    if (!profile) [profile] = await db.insert('profiles', { id: user.id, ...patch });
    let business: Business | null = null;
    // A personal account has no receptionist: it stops answering (settings and calls are kept).
    if (type === 'personal') await db.update('businesses', { user_id: eq(user.id) }, { receptionist_on: false }).catch(() => {});
    if (type === 'business') {
      business = await ensureBusiness(user.id, name || '');
      if (name && !business.name) business = await saveBusiness(user.id, { name });
    }
    return { json: { profile, business } };
  });

  // ---------------------------------------------------------------- receptionist settings
  r.get('/business', async (req) => {
    const { userId, b, user } = await owner(req);
    await ensureWelcome(user).catch(() => {});
    await chargeMonthly(b).catch(() => {});
    const since = startOfLocalDayIso();
    const week = new Date(Date.now() - 7 * 864e5).toISOString();
    const [newRequests, today, thisWeek, balance] = await Promise.all([
      db.count('reception_requests', { user_id: eq(userId), status: eq('new') }).catch(() => 0),
      db.count('reception_calls', { user_id: eq(userId), started_at: `gte.${since}` }).catch(() => 0),
      db.count('reception_calls', { user_id: eq(userId), started_at: `gte.${week}` }).catch(() => 0),
      balanceOf(userId).catch(() => null),
    ]);
    return { json: { ...view(b), counts: { new_requests: newRequests, calls_today: today, calls_week: thisWeek }, balance_cents: balance, balance_text: balance === null ? null : money(balance) } };
  });

  r.patch('/business', async (req) => {
    const { userId, b } = await owner(req);
    const patch = cleanSettings(req.body || {});
    const next = { ...b, ...patch };
    if (patch.receptionist_on === true) {
      const gaps = setupGaps(next);
      if (gaps.length) throw conflict(gaps.join(' '), 'setup_incomplete', { gaps });
      if (!config.reception.agentId && !config.simulateCalls) throw new HttpError(503, 'agent_missing', 'The receptionist voice is not set up on the server yet.');
    }
    const saved = await saveBusiness(userId, patch);
    if (patch.name) await db.update('profiles', { id: eq(userId) }, { business_name: patch.name }).catch(() => {});
    return { json: view(saved) };
  });

  r.post('/business/number', async (req) => {
    const { userId } = await owner(req);
    const b = await assignNumber(userId);
    log.info('gave a business its number');
    return { json: view(b) };
  });

  // ---------------------------------------------------------------- call log
  r.get('/business/calls', async (req) => {
    const { userId } = await owner(req);
    const limit = Math.min(100, Math.max(1, Number(req.query.get('limit')) || 50));
    const q: Record<string, string | number> = {
      user_id: eq(userId), order: 'started_at.desc', limit,
      select: 'id,from_e164,caller_name,status,outcome,topic,summary,started_at,duration_s,cost_cents,transferred_to,language',
    };
    const before = req.query.get('before');
    if (before) q.started_at = `lt.${before}`;
    const calls = await db.select<ReceptionCall>('reception_calls', q);
    return { json: { calls } };
  });

  r.get('/business/calls/:id', async (req) => {
    const { userId } = await owner(req);
    const call = await db.one<ReceptionCall>('reception_calls', { id: eq(req.params.id!), user_id: eq(userId) });
    if (!call) throw notFound('Call not found');
    const requests = await db.select<ReceptionRequest>('reception_requests', { call_id: eq(call.id), order: 'created_at.asc' });
    return { json: { call, requests } };
  });

  r.delete('/business/calls/:id', async (req) => {
    const { userId } = await owner(req);
    const call = await db.one<ReceptionCall>('reception_calls', { id: eq(req.params.id!), user_id: eq(userId) });
    if (!call) throw notFound('Call not found');
    if (call.status !== 'finished') throw conflict('Wait until the call is over.', 'call_in_progress');
    await db.delete('reception_calls', { id: eq(call.id), user_id: eq(userId) });
    return { json: { deleted: 1 } };
  });

  // ---------------------------------------------------------------- inbox: messages and booking requests
  r.get('/business/requests', async (req) => {
    const { userId } = await owner(req);
    const status = req.query.get('status') || 'open';
    const q: Record<string, string | number> = { user_id: eq(userId), order: 'created_at.desc', limit: 100 };
    if (status === 'open') q.status = eq('new');
    else if (['done', 'confirmed', 'declined'].includes(status)) q.status = eq(status);
    const requests = await db.select<ReceptionRequest>('reception_requests', q);
    return { json: { requests } };
  });

  r.patch('/business/requests/:id', async (req) => {
    const { userId } = await owner(req);
    const status = req.body.status;
    if (!['new', 'done', 'confirmed', 'declined'].includes(status)) throw bad('Unknown status.', 'bad_status');
    const [row] = await db.update<ReceptionRequest>('reception_requests', { id: eq(req.params.id!), user_id: eq(userId) }, {
      status, handled_at: status === 'new' ? null : new Date().toISOString(),
    });
    if (!row) throw notFound('Request not found');
    return { json: { request: row } };
  });

  // Simulation mode only: a made-up incoming call, so the screens can be tried without a phone.
  r.post('/business/simulate', async (req) => {
    const { userId, b } = await owner(req);
    if (!config.simulateCalls) throw forbidden('Only in simulation mode.', 'not_simulation');
    const [rc] = await db.insert<ReceptionCall>('reception_calls', {
      user_id: userId, from_e164: '+37061234567', to_e164: b.phone_e164, status: 'ended', duration_s: 74, language: b.languages[0] || 'lt',
      ended_at: new Date().toISOString(), twilio_call_sid: `CAsim${Date.now()}`,
    });
    await db.insert('reception_requests', {
      user_id: userId, call_id: rc!.id, kind: 'booking', caller_name: 'Jonas Petraitis', caller_phone: '+37061234567',
      service: 'Haircut', wanted_text: 'Friday after 15:00, or Saturday morning', text: 'Haircut · Friday after 15:00, or Saturday morning',
    });
    rememberReceptionTranscript(rc!.id, 'sim', [
      { t: 0, role: 'agent', message: receptionFirstMessage(b) },
      { t: 6, role: 'user', message: 'Laba diena, norėčiau užsiregistruoti kirpimui penktadienį po trečios.' },
      { t: 12, role: 'agent', message: 'Žinoma. Koks jūsų vardas? Ar galima jums paskambinti šiuo numeriu?' },
      { t: 18, role: 'user', message: 'Jonas Petraitis, taip, šiuo numeriu. Jei penktadienį negalima, tinka šeštadienio rytas.' },
      { t: 28, role: 'agent', message: 'Ačiū, Jonai. Perduosiu prašymą, komanda patvirtins laiką. Ar dar kuo nors galiu padėti?' },
      { t: 34, role: 'user', message: 'Ne, ačiū. Viso gero.' },
    ]);
    setImmediate(() => finishReceptionCall(rc!, { waitS: 0 }).catch((e) => log.error(e?.message)));
    return { json: { call: rc } };
  });

  // ---------------------------------------------------------------- Twilio: incoming calls
  r.post('/twilio/incoming', async (req) => {
    checkSig(req);
    const f = req.form;
    // A number calling over and over (a robot, a prank) is cut off.
    if (f.From && !allow(`rc-from:${f.From}`, 8, 3600_000)) return xml(twilio.twimlHangup());
    let b: Business | null = null;
    try {
      b = await businessByNumber(f.To || '');
    } catch (e: any) {
      log.error('incoming call: business lookup failed', e?.message);
    }
    return xml(await answerIncoming(b, f));
  });

  r.post('/twilio/incoming-status', async (req) => {
    checkSig(req);
    const s = req.form.CallStatus || '';
    if (['completed', 'busy', 'no-answer', 'failed', 'canceled'].includes(s)) await incomingEnded(req.form);
    return xml('<Response/>');
  });

  r.post('/twilio/reception/after-transfer/:id', async (req) => {
    checkSig(req);
    const rc = await loadReceptionCall(req.params.id!);
    const b = rc ? await getBusiness(rc.user_id) : null;
    if (!rc || !b) return xml(twilio.twimlHangup());
    return xml(await afterTransfer(rc, b, req.form));
  });

  r.post('/twilio/reception/whisper/:id', async (req) => {
    checkSig(req);
    const rc = await loadReceptionCall(req.params.id!);
    const b = rc ? await getBusiness(rc.user_id) : null;
    if (!rc || !b) return xml('<Response/>');
    return xml(await whisperTwiml(rc, b));
  });

  // ---------------------------------------------------------------- the receptionist agent's tools
  r.post('/el/rtools/take_message', async (req) => {
    const { rc, b } = await toolCall(req);
    return { json: await toolTakeMessage(rc, b, req.body) };
  });
  r.post('/el/rtools/request_booking', async (req) => {
    const { rc, b } = await toolCall(req);
    return { json: await toolRequestBooking(rc, b, req.body) };
  });
  r.post('/el/rtools/transfer_to_human', async (req) => {
    const { rc, b } = await toolCall(req);
    return { json: await toolTransfer(rc, b, req.body) };
  });
}
