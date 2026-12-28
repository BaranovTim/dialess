// Endpoints the Dialess app calls. Every request carries the user's Supabase access token:
//   Authorization: Bearer <session.access_token>
// History, results and settings are read straight from Supabase (row-level security), so they need no endpoint.
import * as push from '../core/push.ts';
import { config } from '../config.ts';
import { authUserPhone, db, eq, userFromToken, type AuthUser } from '../db.ts';
import { chatOrCall, findPlace } from '../providers/claude.ts';
import { limit } from '../core/ratelimit.ts';
import { isTimeZone, startOfLocalDayIso } from '../core/time.ts';
import { bad, conflict, HttpError, notFound, optString, reqString, unauthorized, type Req, type Router } from '../http.ts';
import { log } from '../log.ts';
import * as twilio from '../providers/twilio.ts';
import type { AgentNotes, Call, CallerId, Offer, ShareField } from '../types.ts';
import { draftCard } from '../core/card.ts';
import { checkScheduleTime } from '../core/hours.ts';
import { CALL_LANGUAGES, pickCallLanguage } from '../core/lang.ts';
import {
  confirmCall,
  deleteAccount,
  deleteHistory,
  deleteOneCall,
  callerIdChoices,
  endAsFailed,
  getProfile,
  loadOwnCall,
  verifiedCallerId,
  dialessCallerId,
  byocFor,
  isDialessNumber,
  rememberPlanned,
} from '../core/calls.ts';
import { addEvent, translateLine } from '../core/events.ts';
import { cleanLimits, fmt } from '../core/limits.ts';
import { deliverAnswer, pendingQuestion, pushHint, setUserLeg, userLeg } from '../core/live.ts';
import { userEndedLine } from '../core/lang.ts';
import { checkCallee, prettyLt, toE164 } from '../core/numbers.ts';
import { maskSensitive } from '../core/safety.ts';
import { isLive } from '../core/status.ts';
import { requireIdentity } from '../core/identity.ts';
import { balanceOf, callPriceCents, costForSeconds, isUnlimited, money } from '../core/billing.ts';
import { pricePerMinuteCents, secondsCovered } from '../core/pricing.ts';

export async function requireUser(req: Req): Promise<AuthUser> {
  const h = String(req.headers.authorization || '');
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!token) throw unauthorized();
  const user = await userFromToken(token);
  if (!user) throw unauthorized('Your session expired. Sign in again.');
  return user;
}

/** Simulation mode: caller IDs verify themselves a few seconds after the code is shown. */
const simulatedVerifications = new Map<string, number>();

export function registerAppRoutes(r: Router) {
  // ---------------------------------------------------------------- 02 verify number
  r.post('/caller-ids', async (req) => {
    const user = await requireUser(req);
    const phone = toE164(reqString(req.body.phone, 'phone', 80));
    if (!phone || !phone.startsWith('+')) throw bad('Enter your full mobile number, for example +370 612 34 567.', 'invalid_number');

    const already = await db.one<CallerId>('caller_ids', { user_id: eq(user.id), phone_e164: eq(phone), status: eq('verified') });
    if (already) return { json: { caller_id: already, validation_code: null, already_verified: true } };

    // Each check makes Twilio phone the number, so it is strictly limited: per user, per number and per IP,
    // in memory and (so a restart doesn't reset it) in the database.
    const tooMany = 'Too many number checks today. Try again tomorrow, or call from the Dialess number.';
    limit(`cid-ip:${req.ip}`, 5, 24 * 3600_000, tooMany);
    limit(`cid-user:${user.id}`, 3, 24 * 3600_000, tooMany);
    limit(`cid-phone:${phone}`, 3, 24 * 3600_000, tooMany);
    const since = startOfLocalDayIso();
    const [byUser, byPhone] = await Promise.all([
      db.count('caller_ids', { user_id: eq(user.id), created_at: `gte.${since}`, validation_call_sid: 'not.is.null' }),
      db.count('caller_ids', { phone_e164: eq(phone), created_at: `gte.${since}`, validation_call_sid: 'not.is.null' }),
    ]);
    if (byUser >= 3 || byPhone >= 3) throw new HttpError(429, 'rate_limited', tooMany);

    const [row] = await db.insert<CallerId>('caller_ids', { user_id: user.id, phone_e164: phone, status: 'pending' });

    if (config.simulateCalls) {
      simulatedVerifications.set(row!.id, Date.now() + 6000);
      return { status: 201, json: { caller_id: row, validation_code: '482913', simulated: true } };
    }
    try {
      // Twilio may already know the number (verified earlier on this account).
      const existing = await twilio.findVerifiedCallerId(phone);
      if (existing) {
        const [v] = await db.update<CallerId>('caller_ids', { id: eq(row!.id) }, { status: 'verified', twilio_caller_id_sid: existing, verified_at: new Date().toISOString() });
        return { json: { caller_id: v, validation_code: null, already_verified: true } };
      }
      const profile = await getProfile(user.id);
      const v = await twilio.startCallerIdValidation(
        phone,
        `Dialess ${profile?.display_name || user.id.slice(0, 8)}`,
        `${config.publicUrl}/twilio/caller-id/${row!.id}`,
      );
      await db.update('caller_ids', { id: eq(row!.id) }, { validation_call_sid: v.callSid });
      return { status: 201, json: { caller_id: { ...row, validation_call_sid: v.callSid }, validation_code: v.validationCode } };
    } catch (e) {
      await db.update('caller_ids', { id: eq(row!.id) }, { status: 'failed' });
      throw e;
    }
  });

  // Numbers this user can call from (their own verified numbers + the Dialess number), for the call card.
  r.get('/caller-ids', async (req) => {
    const user = await requireUser(req);
    return { json: { caller_ids: await callerIdChoices(user.id) } };
  });

  r.get('/caller-ids/:id', async (req) => {
    const user = await requireUser(req);
    let row = await db.one<CallerId>('caller_ids', { id: eq(req.params.id!), user_id: eq(user.id) });
    if (!row) throw notFound('Caller ID not found');
    if (row.status === 'pending') {
      if (config.simulateCalls) {
        const at = simulatedVerifications.get(row.id);
        if (at && Date.now() >= at) {
          simulatedVerifications.delete(row.id);
          row = (await db.update<CallerId>('caller_ids', { id: eq(row.id) }, { status: 'verified', verified_at: new Date().toISOString() }))[0] ?? row;
        }
      } else {
        const sid = await twilio.findVerifiedCallerId(row.phone_e164).catch(() => null);
        if (sid) {
          row = (await db.update<CallerId>('caller_ids', { id: eq(row.id) }, { status: 'verified', twilio_caller_id_sid: sid, verified_at: new Date().toISOString() }))[0] ?? row;
        }
        else if (row.validation_call_sid) {
          // The validation call itself failed (for example Twilio can't call this country): say so now.
          const st = await twilio.getCallStatus(row.validation_call_sid).catch(() => null);
          if (st && ['failed', 'busy', 'no-answer', 'canceled'].includes(st)) {
            row = (await db.update<CallerId>('caller_ids', { id: eq(row.id) }, { status: 'failed' }))[0] ?? row;
            return { json: { caller_id: row, reason: st === 'failed' ? 'call_failed' : st } };
          }
        }
      }
    }
    return { json: { caller_id: row } };
  });

  // ---------------------------------------------------------------- 03 → 04 / 05 draft the call card
  r.post('/calls/draft', async (req) => {
    const user = await requireUser(req);
    await requireIdentity(user.id);
    limit(`draft:${user.id}`, 30, 3600_000, 'Too many call cards in the last hour. Please wait a bit.');
    const rawText = reqString(req.body.request_text, 'request_text', 1000);
    let toRaw = optString(req.body.to, 'to (phone number)', 80) || '';
    let businessHint = optString(req.body.business_name, 'business_name', 120);
    let placeAddress = '';
    // A redraft after the user answered the clarifying questions replaces the earlier draft.
    const replaces = optString(req.body.replaces, 'replaces', 64);
    if (replaces) await db.delete('calls', { id: eq(replaces), user_id: eq(user.id), status: eq('draft') }).catch(() => {});
    // The chat goes on after a call: a new message there continues the earlier call. It calls the same place
    // unless the message names another number, and the AI writes the card knowing what happened before.
    const typedNumber = !!toRaw.replace(/[^0-9]/g, '');
    const followId = optString(req.body.follow_up_of, 'follow_up_of', 64);
    const earlier = followId ? await loadOwnCall(followId, user.id) : null;
    // A new message under a plan that was planned for later: that earlier plan must not dial by itself any more.
    if (earlier && earlier.status === 'draft' && earlier.scheduled_for) {
      await db.update('calls', { id: eq(earlier.id), status: eq('draft') }, { scheduled_for: null }).catch(() => {});
    }
    if (earlier && !toRaw.replace(/[^0-9]/g, '')) {
      toRaw = earlier.to_e164;
      businessHint = businessHint || earlier.business_name;
    }

    const masked = maskSensitive(rawText);
    const said = masked.text;
    if (earlier) {
      const res = await db.one<{ headline: string | null; details: any }>('results', { call_id: eq(earlier.id), select: 'headline,details' }).catch(() => null);
      const before = [`Earlier request: ${earlier.request_text}`, (earlier.agent_notes as any)?.reply && `You answered: ${(earlier.agent_notes as any).reply}`, earlier.goal && `Earlier goal: ${earlier.goal}`,
        res?.headline && `Earlier result: ${res.headline}`, res?.details?.summary && `What happened: ${res.details.summary}`].filter(Boolean).join('\n');
      masked.text = `${before}\nNow the user says: ${said}`.slice(0, 2000);
    }
    const profile = await getProfile(user.id);
    const userName = profile?.display_name || 'the user';
    const userLanguage = profile?.app_language || 'en';
    const caller = await verifiedCallerId(user.id);

    // A question gets a normal answer, not a call card: only a message that asks for a call (or changes or
    // accepts one) goes on to the card. A number typed in the number field, or intent=call (the "make a call
    // card" button), always means a call. The answer is kept as a call row that never dials (status blocked, notes.chat).
    if (req.body.intent !== 'call' && !typedNumber && config.claude.apiKey) {
      const phone0 = caller?.phone_e164 || (await authUserPhone(user.id).catch(() => null)) || '';
      const turn = await chatOrCall({ text: masked.text, country: countryOf(phone0), language: userLanguage }).catch((e) => {
        log.warn(`chatOrCall failed: ${String(e?.message || e)}`);
        return null;
      });
      if (turn && turn.intent === 'chat' && turn.answer) {
        const [call] = await db.insert<Call>('calls', {
          user_id: user.id,
          request_text: earlier ? said : masked.text,
          parent_call_id: earlier?.id ?? null,
          caller_id_id: caller?.id ?? null,
          user_language: userLanguage,
          business_name: '',
          to_e164: '',
          status: 'blocked',
          outcome: 'blocked',
          blocked_reason: null,
          agent_notes: { chat: true, reply: turn.answer, offer: turn.offer, call_request: turn.call_request, title: turn.title || undefined, ...(earlier ? { user_said: said } : {}) } as any,
        });
        return { status: 201, json: { call, chat: true, reply: turn.answer, offer: turn.offer, call_request: turn.call_request } };
      }
      if (turn && turn.intent === 'call' && turn.call_request) masked.text = earlier ? `${masked.text}\nThe call to make: ${turn.call_request}` : masked.text;
    }

    // No number given: the AI looks up the place on the web (e.g. "order a pizza") and finds its number.
    if (!toRaw.replace(/[^0-9]/g, '')) {
      limit(`find:${user.id}`, 15, 3600_000, 'Too many look-ups in the last hour. Please add the number yourself.');
      const phone = caller?.phone_e164 || (await authUserPhone(user.id).catch(() => null)) || '';
      const place = await findPlace({ request: masked.text, country: countryOf(phone), language: userLanguage }).catch((e) => {
        log.warn(`findPlace failed: ${String(e?.message || e)}`);
        return null;
      });
      if (!place?.found) throw bad("I couldn't find a phone number for this. Add the number, or say which place and city.", 'number_not_found');
      toRaw = place.phone;
      businessHint = businessHint || place.business_name;
      placeAddress = place.address;
    }

    const numberCheck = checkCallee(toRaw, { allowedCountryCodes: config.allowedCountryCodes, allowlist: [] });
    const base = {
      user_id: user.id,
      request_text: earlier ? said : masked.text,
      parent_call_id: earlier?.id ?? null,
      caller_id_id: caller?.id ?? null,
      user_language: userLanguage,
      call_language: 'lt',
    };

    // Emergency numbers are refused by code, before any AI is involved.
    if (!numberCheck.ok && numberCheck.code === 'emergency') {
      const [call] = await db.insert<Call>('calls', {
        ...base,
        business_name: businessHint || '',
        to_e164: toRaw.replace(/\s/g, ''),
        status: 'blocked',
        outcome: 'blocked',
        blocked_reason: numberCheck.reason,
      });
      return {
        status: 201,
        json: { call, blocked: true, category: 'emergency', reason: numberCheck.reason, alternatives: [], masked: masked.found },
      };
    }
    if (!numberCheck.ok) throw bad(numberCheck.reason, numberCheck.code);

    // The language the AI speaks: chosen on the card, else the user's default, else the number's country.
    const callLanguage = pickCallLanguage(optString(req.body.call_language, 'call_language', 8) || profile?.call_language, numberCheck.e164);
    base.call_language = callLanguage;
    const holdOnly = req.body.hold_only === true; // one of several places called at once
    const card = await draftCard({
      callLanguage,
      requestText: masked.text,
      toNumber: prettyLt(numberCheck.e164),
      userName,
      userLanguage,
      defaultMaxFee: Number(profile?.default_max_fee_eur ?? 0),
      businessHint,
      to: numberCheck.e164,
      holdOnly,
    });

    if (card.blocked) {
      const [call] = await db.insert<Call>('calls', {
        ...base,
        business_name: card.business_name,
        to_e164: numberCheck.e164,
        status: 'blocked',
        outcome: 'blocked',
        blocked_reason: card.blocked_reason || 'Dialess cannot make this call.',
      });
      return {
        status: 201,
        json: {
          call,
          blocked: true,
          category: card.blocked_category || 'other',
          reason: call!.blocked_reason,
          alternatives: card.alternatives || [],
          masked: masked.found,
        },
      };
    }

    const [call] = await db.insert<Call>('calls', {
      ...base,
      business_name: card.business_name,
      to_e164: numberCheck.e164,
      goal: card.goal,
      goal_lt: card.goal_lt,
      share_fields: card.share_fields,
      limits: card.limits,
      agent_notes: {
        user_name_genitive_lt: card.user_name_genitive_lt,
        current_booking: card.current_booking,
        opening_lt: card.opening_lt,
        missing_info: card.missing_info,
        clarify: card.clarify,
        title: card.title,
        kind: card.kind,
        ...(holdOnly && card.kind === 'booking' ? { hold_only: true } : {}),
        ...(placeAddress ? { address: placeAddress, found_by_ai: true } : {}),
        ...(earlier ? { user_said: optString(req.body.said, 'said', 200) || said } : {}),
      },
      status: 'draft',
    });

    return {
      status: 201,
      json: {
        call,
        blocked: false,
        missing_info: card.missing_info,
        clarify: card.clarify,
        masked: masked.found,
        caller_id: caller ? { id: caller.id, phone: caller.phone_e164, pretty: prettyLt(caller.phone_e164), verified: true } : null,
        to_pretty: prettyLt(numberCheck.e164),
      },
    };
  });

  // ---------------------------------------------------------------- 04 edit the card
  r.patch('/calls/:id', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    if (call.status !== 'draft') throw conflict('Only a call that has not started can be edited.', 'not_draft');

    const patch: Partial<Call> = {};
    const b = req.body || {};
    if (b.business_name !== undefined) patch.business_name = optString(b.business_name, 'business_name', 120) || '';
    if (b.to !== undefined) {
      const chk = checkCallee(reqString(b.to, 'to', 80), { allowedCountryCodes: config.allowedCountryCodes, allowlist: [] });
      if (!chk.ok) throw bad(chk.reason, chk.code);
      patch.to_e164 = chk.e164;
    }
    if (b.goal !== undefined) {
      patch.goal = maskSensitive(reqString(b.goal, 'goal', 500)).text;
      patch.goal_lt = config.claude.apiKey ? await translateLine(patch.goal, call.call_language || 'lt', call.user_language) : patch.goal;
    }
    if (b.call_language !== undefined) {
      const lang = String(b.call_language);
      if (!CALL_LANGUAGES.includes(lang)) throw bad('That call language is not available.', 'bad_language');
      patch.call_language = lang;
      if (lang !== call.call_language) {
        const goal = patch.goal ?? call.goal;
        patch.goal_lt = config.claude.apiKey ? await translateLine(goal, lang, call.user_language).catch(() => goal) : goal;
      }
    }
    if (patch.goal_lt !== undefined) patch.agent_notes = { ...call.agent_notes, opening_lt: '' };
    if (b.share_fields !== undefined) {
      if (!Array.isArray(b.share_fields)) throw bad('share_fields must be a list');
      const fields: ShareField[] = b.share_fields
        .filter((f: any) => f && typeof f.label === 'string' && typeof f.value === 'string')
        .map((f: any) => ({ label: f.label.slice(0, 60), value: maskSensitive(f.value.slice(0, 200)).text }))
        .slice(0, 6);
      patch.share_fields = fields;
    }
    if (b.limits !== undefined) patch.limits = cleanLimits({ ...call.limits, ...b.limits }, call.limits.max_extra_fee_eur);
    if (b.caller_id_id !== undefined) {
      const c = await verifiedCallerId(user.id, String(b.caller_id_id));
      if (!c || c.id !== b.caller_id_id) throw bad('That caller ID is not verified.', 'caller_id_not_verified');
      patch.caller_id_id = c.id;
    }
    if (!Object.keys(patch).length) throw bad('Nothing to change.');

    const [updated] = await db.update<Call>('calls', { id: eq(call.id), status: eq('draft') }, patch);
    if (!updated) throw conflict('The call already started.', 'not_draft');
    return { json: { call: updated } };
  });

  // ---------------------------------------------------------------- 04 schedule the call for later
  // Scheduling is the user's confirmation, given in advance: at that time the server confirms the draft.
  r.post('/calls/:id/schedule', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    if (call.status !== 'draft') throw conflict('Only a call that has not started can be scheduled.', 'not_draft');
    if (!call.goal.trim()) throw conflict('The call card has no goal yet.', 'no_goal');
    const at = reqString(req.body.at, 'at (YYYY-MM-DDTHH:MM)', 16);
    // The time is on the user's own clock: the app sends its time zone.
    const check = checkScheduleTime(at, new Date(), isTimeZone(req.body.tz) ? req.body.tz : undefined);
    if (!check.ok) return { status: 400, json: { error: check.code, message: check.reason, suggestion: check.suggestion || null } };
    if (!(await verifiedCallerId(user.id, call.caller_id_id))) throw conflict('Verify your phone number first, so calls show your own number.', 'caller_id_not_verified');
    const [updated] = await db.update<Call>('calls', { id: eq(call.id), status: eq('draft') }, { scheduled_for: check.at, agent_notes: withoutProblem(call.agent_notes) });
    if (!updated) throw conflict('The call already started.', 'not_draft');
    rememberPlanned(updated.id);
    await addEvent(updated, { kind: 'system', text_user_lang: `Scheduled for ${at.replace('T', ' ')}`, meta: { type: 'scheduled', at } });
    return { json: { call: updated } };
  });
  r.delete('/calls/:id/schedule', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    const [updated] = await db.update<Call>('calls', { id: eq(call.id), status: eq('draft') }, { scheduled_for: null });
    if (!updated) throw conflict('The call already started.', 'not_draft');
    return { json: { call: updated } };
  });

  // ---------------------------------------------------------------- 04 → 06 Confirm: the only path that dials
  r.post('/calls/:id/confirm', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    const started = await confirmCall(call, user);
    return { json: { call: started } };
  });

  // ---------------------------------------------------------------- 08 answer the AI's question
  r.post('/calls/:id/answer', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    if (!isLive(call.status)) throw conflict('The call has ended.', 'call_not_live');
    const answer = maskSensitive(reqString(req.body.answer, 'answer', 300)).text;
    const waiting = pendingQuestion(call.id);
    await addEvent(call, { kind: 'answer', speaker: 'user', text_user_lang: answer, meta: { question_event_id: waiting } });
    const delivered = deliverAnswer(call.id, answer);
    if (!delivered) pushHint(call.id, `Answer from the user: ${answer}`); // late answer: hand it over as a hint
    return { json: { delivered: !!delivered } };
  });

  // ---------------------------------------------------------------- 07 type a hint
  r.post('/calls/:id/hint', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    if (!isLive(call.status)) throw conflict('The call has ended.', 'call_not_live');
    const text = maskSensitive(reqString(req.body.text, 'text', 300)).text;
    const ev = await addEvent(call, { kind: 'hint', speaker: 'user', text_user_lang: text });
    pushHint(call.id, text);
    return { json: { event: ev } };
  });

  // ---------------------------------------------------------------- 09 take over by voice
  r.post('/calls/:id/takeover', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    if (!['in_call', 'waiting_for_user'].includes(call.status)) throw conflict('You can take over once the call is connected.', 'call_not_connected');
    const mode = req.body.mode === 'interpret' ? 'interpret' : 'direct';
    if (mode === 'interpret') {
      throw new HttpError(501, 'interpreter_preview', '"AI interprets for me" is coming soon. Speak to them yourself for now.');
    }

    if (config.simulateCalls) {
      await db.update('calls', { id: eq(call.id) }, { speaking: 'user' });
      await addEvent(call, { kind: 'takeover', speaker: 'user', text_user_lang: 'You took over · you speak to them directly', meta: { mode, direction: 'takeover', simulated: true } });
      return { json: { mode, simulated: true, token: null } };
    }
    if (!call.twilio_call_sid) throw conflict('The call is not connected yet.', 'call_not_connected');

    // By phone (the iPhone app, or when the browser voice library isn't set up): Dialess rings the user's own
    // phone. The AI keeps talking until they answer; then the business and the user are put on one line.
    const sdkReady = !!(config.twilio.apiKeySid && config.twilio.apiKeySecret && config.twilio.twimlAppSid);
    if (req.body.mode === 'phone' || !sdkReady) {
      if (userLeg(call.id)) return { json: { mode: 'phone', token: null, via_phone: true, already: true } };
      const own = user.phoneConfirmed && user.phone ? user.phone : (await verifiedCallerId(user.id))?.phone_e164;
      const mine = own && !(await isDialessNumber(own)) ? own : null;
      if (!mine) throw conflict('Add and confirm your phone number in Settings first, so I can put you on the line.', 'no_phone');
      const from = (await dialessCallerId(user.id, mine))?.phone_e164;
      if (!from) throw new HttpError(503, 'no_dialess_number', 'Taking over is not available right now.');
      // Ringing the user's phone is a second paid call: only to callable countries, and only for as
      // long as the balance pays for both lines at once.
      const ownChk = checkCallee(mine, { allowedCountryCodes: config.allowedCountryCodes, allowlist: [] });
      if (!ownChk.ok) throw conflict(`I can't ring your number (${ownChk.reason}). Take over in the browser instead.`, 'takeover_number_not_allowed');
      let legLimitS = config.limits.maxCallSeconds;
      if (config.billing.enabled && !(await isUnlimited(user).catch(() => false))) {
        const legPrice = pricePerMinuteCents(mine, from);
        const mainPrice = await callPriceCents(call);
        const balance = await balanceOf(user.id).catch(() => null);
        if (balance !== null) {
          const soFar = call.started_at ? (Date.now() - new Date(call.started_at).getTime()) / 1000 : 0;
          legLimitS = Math.min(legLimitS, secondsCovered(balance - costForSeconds(soFar, mainPrice), legPrice + mainPrice));
          if (legLimitS < 60) {
            throw new HttpError(402, 'insufficient_balance', `Your balance doesn't cover ringing your phone too (${money(legPrice)} a minute on top of this call). Add money, or take over in the browser.`);
          }
        }
      }
      const tw = await twilio.createCall({
        to: mine,
        from,
        url: `${config.publicUrl}/twilio/join/${call.id}`,
        statusCallback: `${config.publicUrl}/twilio/join-status/${call.id}`,
        timeLimitS: legLimitS,
        byoc: byocFor(from),
      });
      setUserLeg(call.id, tw.sid);
      await addEvent(call, { kind: 'system', text_user_lang: `Calling your phone ${prettyLt(mine)}. Answer it to talk to them yourself. The AI keeps going until you do.`, meta: { type: 'takeover_ringing' } });
      return { json: { mode: 'phone', token: null, via_phone: true } };
    }

    const token = twilio.voiceAccessToken(user.id);
    await db.update('calls', { id: eq(call.id) }, { speaking: 'user' });
    await twilio.updateCallTwiml(call.twilio_call_sid, twilio.twimlBusinessToConference(call.id));
    await addEvent(call, { kind: 'takeover', speaker: 'user', text_user_lang: 'You took over · you speak to them directly', meta: { mode, direction: 'takeover' } });
    // The app now runs: device = new Device(token); device.connect({ params: { callId } })
    return { json: { mode, token, identity: user.id, connect_params: { callId: call.id } } };
  });

  r.post('/calls/:id/handback', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    if (!isLive(call.status)) throw conflict('The call has ended.', 'call_not_live');
    const leg = userLeg(call.id);
    setUserLeg(call.id, null);
    if (leg && !config.simulateCalls) await twilio.hangUp(leg).catch(() => {}); // the user's phone leaves the line
    if (call.speaking !== 'user') return { json: { ok: true, already: true } };
    await db.update('calls', { id: eq(call.id) }, { speaking: 'ai' });
    if (!config.simulateCalls && call.twilio_call_sid) {
      await twilio.redirectCall(call.twilio_call_sid, `${config.publicUrl}/twilio/voice/${call.id}?resume=1`);
    }
    await addEvent(call, { kind: 'takeover', speaker: 'ai', text_user_lang: 'The AI is back on the call', meta: { direction: 'handback' } });
    return { json: { ok: true } };
  });

  // ---------------------------------------------------------------- 13 failed → try again on the same call
  // With in_minutes the user picked "Try again in 15 minutes": that tap confirms the call, and it is dialled then.
  // "Try again" reuses the failed call (same card, same place in history) instead of making a new one.
  // It goes back to a draft, so nothing is dialled until the user confirms again.
  r.post('/calls/:id/retry', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    if (call.status !== 'finished' || call.outcome !== 'failed') throw conflict('Only a call that failed can be tried again.', 'not_failed');
    const later = Number(req.body?.in_minutes) || 0;
    if (later && (later < 5 || later > 24 * 60)) throw bad('Pick a time between 5 minutes and a day from now.', 'bad_time');
    const { retried_from_dialess, clarify, schedule_problem, ...notes } = (call.agent_notes || {}) as any; // the questions were already answered
    // The same row is dialled again, so remember that this is another attempt (it is charged and counted
    // separately) and how long the earlier ones talked (the monthly budget counts it).
    // Their own number was not accepted: the card comes back set to the Dialess number, to confirm.
    const dialess = req.body?.from_dialess === true ? await dialessCallerId(user.id, call.to_e164) : null;
    notes.attempt = (Number(notes.attempt) || 1) + 1;
    notes.earlier_s = (Number(notes.earlier_s) || 0) + (call.duration_s ?? 0);
    const [updated] = await db.update<Call>('calls', { id: eq(call.id), status: eq('finished'), outcome: eq('failed') }, {
      status: 'draft', outcome: null, confirmed_at: null, started_at: null, ended_at: null, duration_s: null,
      twilio_call_sid: null, twilio_status: null, scheduled_for: later ? new Date(Date.now() + later * 60_000).toISOString() : null, speaking: 'ai', el_conversation_ids: [], agent_notes: notes,
      ...(dialess ? { caller_id_id: dialess.id } : {}),
    });
    if (!updated) throw conflict('This call changed meanwhile. Open it again.', 'not_failed');
    if (later) rememberPlanned(updated.id);
    await Promise.all([
      db.delete('call_events', { call_id: eq(call.id) }),
      db.delete('results', { call_id: eq(call.id) }),
      db.delete('call_offers', { call_id: eq(call.id) }),
    ]).catch(() => {});
    return { json: { call: updated } };
  });

  // ---------------------------------------------------------------- chat: call the same place again, as a new call in the same chat
  // The earlier call (and its transcript) stays in the chat; the new one has the same card.
  // Tapping "Try again" is the user's Confirm for it. With in_minutes it is planned for then instead.
  r.post('/calls/:id/again', async (req) => {
    const user = await requireUser(req);
    const parent = await loadOwnCall(req.params.id!, user.id);
    if (parent.status !== 'finished') throw conflict('Only a finished call can be made again.', 'not_finished');
    const kids = await db.select<Pick<Call, 'id' | 'status'>>('calls', { parent_call_id: eq(parent.id), select: 'id,status', limit: 20 });
    if (kids.some((k) => isLive(k.status) || (k.status === 'draft'))) throw conflict('There is already a newer call for this. Scroll down in the chat.', 'already_again');
    const later = Number(req.body?.in_minutes) || 0;
    if (later && (later < 5 || later > 24 * 60)) throw bad('Pick a time between 5 minutes and a day from now.', 'bad_time');
    const dialess = req.body?.from_dialess === true ? await dialessCallerId(user.id, parent.to_e164) : null;
    const { clarify, schedule_problem, attempt, earlier_s, retried_from_dialess, user_said, ...notes } = (parent.agent_notes || {}) as any;
    const said = optString(req.body?.said, 'said', 120) || (later ? `Try again in ${later} minutes` : dialess ? 'Call from the Dialess number' : 'Try again');
    const [child] = await db.insert<Call>('calls', {
      user_id: user.id,
      parent_call_id: parent.id,
      caller_id_id: dialess ? dialess.id : parent.caller_id_id,
      request_text: parent.request_text,
      business_name: parent.business_name,
      to_e164: parent.to_e164,
      goal: parent.goal,
      goal_lt: parent.goal_lt,
      share_fields: parent.share_fields,
      limits: parent.limits,
      agent_notes: { ...notes, user_said: said },
      call_language: parent.call_language,
      user_language: parent.user_language,
      status: 'draft',
      scheduled_for: later ? new Date(Date.now() + later * 60_000).toISOString() : null,
    });
    if (later) { rememberPlanned(child!.id); return { status: 201, json: { call: child } }; }
    let started: Call;
    try {
      started = await confirmCall(child!, user);
    } catch (e) {
      await db.delete('calls', { id: eq(child!.id), status: eq('draft') }).catch(() => {});
      throw e;
    }
    return { status: 201, json: { call: started } };
  });

  // ---------------------------------------------------------------- 12 unsure → the user checked it: all good
  r.post('/calls/:id/mark-done', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    if (call.status !== 'finished' || call.outcome !== 'unsure') throw conflict('Only an unsure result can be marked as all good.', 'not_unsure');
    const [updated] = await db.update<Call>('calls', { id: eq(call.id), outcome: eq('unsure') }, { outcome: 'done' });
    await db.update('results', { call_id: eq(call.id) }, { outcome: 'done', status_line: 'Done · you checked it' });
    return { json: { call: updated ?? { ...call, outcome: 'done' } } };
  });

  // ---------------------------------------------------------------- 06–09 end / cancel
  r.post('/calls/:id/end', async (req) => {
    const user = await requireUser(req);
    const call = await loadOwnCall(req.params.id!, user.id);
    if (!isLive(call.status)) return { json: { ok: true, already_ended: true } };
    await addEvent(call, { kind: 'system', text_user_lang: 'You ended the call', meta: { type: 'user_end' } });
    if (config.simulateCalls) {
      const { stopSimulatedCall } = await import('../core/simulator.ts');
      stopSimulatedCall(call.id);
    } else if (call.twilio_call_sid) {
      const leg = userLeg(call.id);
      setUserLeg(call.id, null);
      if (leg) await twilio.hangUp(leg).catch(() => {});
      if (call.started_at && ['in_call', 'waiting_for_user'].includes(call.status)) {
        // Connected: the business hears that the user ended the call, then the line closes.
        const profile = await getProfile(user.id);
        const name = (profile?.display_name || '').trim().split(' ')[0] || 'The caller';
        const lang = call.call_language || 'lt';
        await twilio.updateCallTwiml(call.twilio_call_sid, twilio.twimlSayHangup(userEndedLine(lang, name), lang))
          .catch(() => twilio.hangUp(call.twilio_call_sid!));
      } else {
        await twilio.hangUp(call.twilio_call_sid); // still ringing: just stop
      }
      // the status webhook writes the ending
    } else {
      await endAsFailed(call, 'canceled', 'You cancelled the call before it connected.');
    }
    return { json: { ok: true } };
  });

  // ---------------------------------------------------------------- 11 / 12 call back with the user's choice
  r.post('/calls/:id/callback', async (req) => {
    const user = await requireUser(req);
    const parent = await loadOwnCall(req.params.id!, user.id);
    if (parent.status !== 'finished' || !['needs_ok', 'unsure'].includes(parent.outcome || '')) {
      throw conflict('Only a call that needs your OK or is unsure can be called back.', 'cannot_call_back');
    }
    // One call-back per call: a second tap (or an old screen) must not place another real call.
    const kids = await db.select<Pick<Call, 'id' | 'status' | 'outcome'>>('calls', { parent_call_id: eq(parent.id), select: 'id,status,outcome', limit: 20 });
    if (kids.some((k) => !(k.status === 'finished' && k.outcome === 'failed') && k.status !== 'draft')) {
      throw conflict('I already called them back about this. Open the newer call in your history.', 'already_called_back');
    }
    const offerId = optString(req.body.offer_id, 'offer_id', 64);
    const choice = optString(req.body.choice, 'choice', 300);
    if (!offerId && !choice) throw bad('Pick an offer or write what to say.');

    const limits = { ...parent.limits };
    let choiceText = choice ? maskSensitive(choice).text : '';
    if (offerId) {
      const offer = await db.one<Offer>('call_offers', { id: eq(offerId), call_id: eq(parent.id) });
      if (!offer) throw notFound('Offer not found');
      choiceText = `Book ${offer.label || [offer.start_at && fmt(offer.start_at), offer.provider].filter(Boolean).join(' with ')}`;
      // The user explicitly picked this offer, so it becomes the only allowed slot.
      if (offer.start_at) limits.time_windows = [{ from: offer.start_at, to: offer.end_at || offer.start_at }];
      if (offer.fee_eur != null && Number(offer.fee_eur) > limits.max_extra_fee_eur) limits.max_extra_fee_eur = Number(offer.fee_eur);
      if (offer.provider) {
        limits.current_provider = offer.provider;
        limits.other_provider_ok = false;
      }
    }

    const goal = `${parent.goal}. Call back: ${choiceText}`;
    // In the call's own language (it used to always add Lithuanian words).
    const tail = `Call back: ${choiceText}`;
    const tailLt = config.claude.apiKey ? await translateLine(tail, parent.call_language || 'lt', parent.user_language).catch(() => tail) : tail;
    const goalLt = `${parent.goal_lt}. ${tailLt}`;

    // What belonged to the first call only does not carry over: this one books what the user picked, from the start.
    const { hold_only, attempt, earlier_s, schedule_problem, clarify, retried_from_dialess, ...parentNotes } = (parent.agent_notes || {}) as any;
    // Letting go of a hold is only a message to pass on: nothing is booked, so nothing has to be read back.
    const release = req.body.release === true;
    if (release) limits.time_windows = [];
    const [child] = await db.insert<Call>('calls', {
      user_id: user.id,
      parent_call_id: parent.id,
      caller_id_id: parent.caller_id_id,
      request_text: parent.request_text,
      business_name: parent.business_name,
      to_e164: parent.to_e164,
      goal: goal.slice(0, 500),
      goal_lt: goalLt.slice(0, 600),
      share_fields: parent.share_fields,
      limits: cleanLimits(limits, parent.limits.max_extra_fee_eur),
      agent_notes: { ...parentNotes, ...(release ? { kind: 'personal' } : {}), user_said: (optString(req.body.answer, 'answer', 300) || choiceText).slice(0, 300), opening_lt: '', current_booking: `${parentNotes.current_booking || ''} (called earlier; the user now says: ${choiceText})`.trim() },
      call_language: parent.call_language,
      user_language: parent.user_language,
      status: 'draft',
    });
    // Tapping "Call back and book …" on screen 11 is the user's Confirm for this new call.
    let started: Call;
    try {
      started = await confirmCall(child!, user);
    } catch (e) {
      // Nothing was dialled (balance, daily limit): don't leave a stray draft in the history.
      await db.delete('calls', { id: eq(child!.id), status: eq('draft') }).catch(() => {});
      throw e;
    }
    return { status: 201, json: { call: started } };
  });

  // ---------------------------------------------------------------- push notifications (website)
  r.get('/push/key', async () => ({ json: { key: push.publicKey() } }));
  r.post('/push/subscribe', async (req) => {
    const user = await requireUser(req);
    try { push.subscribe(user.id, req.body?.subscription); } catch { throw bad('That notification subscription is not valid.'); }
    return { json: { ok: true } };
  });
  r.post('/push/unsubscribe', async (req) => {
    const user = await requireUser(req);
    push.unsubscribe(user.id, String(req.body?.endpoint || ''));
    return { json: { ok: true } };
  });

  // ---------------------------------------------------------------- delete one call from the history
  r.delete('/calls/:id', async (req) => {
    const user = await requireUser(req);
    return { json: await deleteOneCall(user.id, req.params.id!) };
  });

  // ---------------------------------------------------------------- 15 delete the account
  r.delete('/account', async (req) => {
    const user = await requireUser(req);
    push.unsubscribeAll(user.id);
    await deleteAccount(user.id);
    log.info('deleted an account');
    return { json: { ok: true } };
  });

  // ---------------------------------------------------------------- 15 delete all call history
  r.delete('/history', async (req) => {
    const user = await requireUser(req);
    const out = await deleteHistory(user.id);
    log.info(`deleted ${out.deleted} calls for a user`);
    return { json: out };
  });
}

/** The card's notes without the reason an earlier schedule did not work. */
function withoutProblem(notes: AgentNotes): AgentNotes {
  const { schedule_problem, ...rest } = notes || {};
  return rest;
}

/** Rough country of the user from their phone number, used when the AI looks up a place for them. */
function countryOf(phone: string): string {
  const map: [string, string][] = [
    ['+370', 'Lithuania (Vilnius unless the request says otherwise)'],
    ['+371', 'Latvia'], ['+372', 'Estonia'], ['+375', 'Belarus'], ['+380', 'Ukraine'],
    ['+48', 'Poland'], ['+49', 'Germany'], ['+44', 'United Kingdom'], ['+33', 'France'],
    ['+7', 'Russia or Kazakhstan'], ['+1', 'the United States or Canada'],
  ];
  const hit = map.find(([p]) => phone.startsWith(p));
  return hit ? hit[1] : 'Lithuania (Vilnius unless the request says otherwise)';
}
