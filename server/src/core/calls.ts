// The call service: drafts, Confirm (the only path that dials), endings and results.
import { config } from '../config.ts';
import { db, deleteAuthUser, eq, inList } from '../db.ts';
import { HttpError, conflict, forbidden, notFound } from '../http.ts';
import { log } from '../log.ts';
import { deleteConversation, fetchCallTranscript } from '../providers/elevenlabs.ts';
import * as twilio from '../providers/twilio.ts';
import type { Call, CallerId, Profile } from '../types.ts';
import { callAllowance, callPriceCents, rememberWelcome, callsStartedSince, recordCallStart, type BillingUser } from './billing.ts';
import { addEvent, addTurn, listEvents } from './events.ts';
import { clearLive } from './live.ts';
import { prettyLt, checkCallee, pickLocalNumber } from './numbers.ts';
import { failureResult, linesFromEvents, writeResult, type TranscriptLine } from './result.ts';
import { moveTo } from './status.ts';
import { notifyUser } from './push.ts';
import { startOfLocalDayIso, startOfLocalMonthIso } from './time.ts';
import { redactIdentity, requireIdentity } from './identity.ts';

export async function getProfile(userId: string): Promise<Profile | null> {
  return db.one<Profile>('profiles', { id: eq(userId) });
}

export async function loadCall(id: string): Promise<Call | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return db.one<Call>('calls', { id: eq(id) });
}

export async function loadOwnCall(id: string, userId: string): Promise<Call> {
  const call = await loadCall(id);
  if (!call || call.user_id !== userId) throw notFound('Call not found');
  return call;
}

export async function verifiedCallerId(userId: string, preferredId?: string | null, to?: string): Promise<CallerId | null> {
  if (preferredId) {
    const c = await db.one<CallerId>('caller_ids', { id: eq(preferredId), user_id: eq(userId), status: eq('verified') });
    // "The Dialess number" means the best Dialess number for this call: the local one for the country, if any.
    if (c) return c.twilio_caller_id_sid === 'dialess' ? (await dialessCallerId(userId, to)) ?? c : c;
  }
  // Your own verified number first; the Dialess number only when you have none.
  const own = await db.one<CallerId>('caller_ids', {
    user_id: eq(userId), status: eq('verified'), or: '(twilio_caller_id_sid.is.null,twilio_caller_id_sid.neq.dialess)', order: 'verified_at.desc',
  });
  return own ?? dialessCallerId(userId, to);
}

/** Every number this user can call from: their own verified numbers, then the Dialess number. */
export async function callerIdChoices(userId: string): Promise<CallerId[]> {
  const own = await db.select<CallerId>('caller_ids', {
    user_id: eq(userId), status: eq('verified'), or: '(twilio_caller_id_sid.is.null,twilio_caller_id_sid.neq.dialess)', order: 'verified_at.desc', limit: 5,
  });
  const dialess = await dialessCallerId(userId);
  return dialess ? [...own, dialess] : own;
}

// No verified number of their own (or abroad, or no phone at all): calls come from a Dialess number.
// That is the local number for the country being called (LOCAL_NUMBERS) when there is one, otherwise
// the default Dialess number (DIALESS_NUMBER, or the first number owned on the Twilio account).
let dialessNumber: string | null | undefined;
async function defaultDialessNumber(): Promise<string | null> {
  if (dialessNumber === undefined) {
    dialessNumber = process.env.DIALESS_NUMBER || (await twilio.firstOwnedNumber().catch(() => null)) || null;
  }
  return dialessNumber;
}

export async function dialessCallerId(userId: string, to?: string | null): Promise<CallerId | null> {
  const local = to ? pickLocalNumber(to, config.twilio.localNumbers) : null;
  const number = local || (await defaultDialessNumber());
  if (!number) return null;
  return dialessRow(userId, number);
}

/** The default (non-local) Dialess number: the fallback when a call from a local number fails. */
async function defaultDialessCallerId(userId: string): Promise<CallerId | null> {
  const number = await defaultDialessNumber();
  return number ? dialessRow(userId, number) : null;
}

async function dialessRow(userId: string, number: string): Promise<CallerId | null> {
  const existing = await db.one<CallerId>('caller_ids', { user_id: eq(userId), phone_e164: eq(number) });
  if (existing && existing.status === 'verified') return existing;
  const [row] = await db.insert<CallerId>('caller_ids', {
    user_id: userId, phone_e164: number, status: 'verified', verified_at: new Date().toISOString(), twilio_caller_id_sid: 'dialess',
  });
  return row ?? null;
}

/** True for any Dialess number (the default one and the local ones), never a user's own number. */
export async function isDialessNumber(phone: string): Promise<boolean> {
  return config.twilio.localNumbers.includes(phone) || phone === (await defaultDialessNumber());
}

/** Calls shown from a local number go out through the BYOC trunk (the carrier that owns those numbers). */
export function byocFor(from: string): string | undefined {
  return config.twilio.byocTrunkSid && config.twilio.localNumbers.includes(from) ? config.twilio.byocTrunkSid : undefined;
}

// ---------- spending guards ----------

export async function checkSpendGuards(userId: string) {
  // Counted from the balance ledger, which "Delete history" does not touch; the calls table is the fallback.
  const since = startOfLocalDayIso();
  const today = (await callsStartedSince(userId, since)) ?? (await db.count('calls', { user_id: eq(userId), confirmed_at: `gte.${since}` }));
  if (today >= config.limits.maxCallsPerUserPerDay) {
    throw new HttpError(429, 'daily_limit', `You can make ${config.limits.maxCallsPerUserPerDay} calls a day. Try again tomorrow.`);
  }
  // Safety switch on what Dialess itself spends on calls (Twilio + voice), per calendar month, all users together.
  const rows = await db.select<{ duration_s: number | null; status: string; earlier_s?: number | null }>('calls', {
    select: 'duration_s,status,earlier_s:agent_notes->earlier_s', // earlier_s: talk time before "Try again" reused the call
    status: inList(['confirmed', 'ringing', 'in_call', 'waiting_for_user', 'ended', 'finished']),
    confirmed_at: `gte.${startOfLocalMonthIso()}`,
    limit: 100000,
  });
  const live = rows.filter((r) => r.duration_s == null).length;
  const minutes = rows.reduce((s, r) => s + (r.duration_s ?? 0) + (Number(r.earlier_s) || 0), 0) / 60 + live * (config.limits.maxCallSeconds / 60);
  const spent = minutes * config.limits.costPerMinuteUsd;
  if (spent >= config.limits.budgetUsd) {
    log.error(`Monthly call budget reached: estimated $${spent.toFixed(2)} of $${config.limits.budgetUsd}. New calls are refused until BUDGET_USD is raised or the month ends.`);
    throw new HttpError(503, 'budget_reached', 'Dialess is not taking new calls right now. Please try again later.');
  }
  if (spent >= config.limits.budgetUsd * 0.8) log.warn(`Call spending at ${Math.round((spent / config.limits.budgetUsd) * 100)}% of the monthly budget ($${spent.toFixed(2)} of $${config.limits.budgetUsd})`);
}

// ---------- Confirm: the only code path that dials ----------

export async function confirmCall(call: Call, who: string | BillingUser): Promise<Call> {
  const userId = typeof who === 'string' ? who : who.id;
  if (call.user_id !== userId) throw forbidden();
  if (call.status !== 'draft') {
    const msg = call.status === 'finished' || call.status === 'ended'
      ? 'This call has already ended. Open it to see what happened, or start a new one.'
      : 'This call has already started.';
    throw conflict(msg, 'not_draft');
  }
  if (!call.goal.trim()) throw conflict('The call card has no goal yet.', 'no_goal');
  await requireIdentity(userId);

  const caller = await verifiedCallerId(userId, call.caller_id_id, call.to_e164);
  if (!caller) throw conflict('Verify your phone number first, so calls show your own number.', 'caller_id_not_verified');

  const check = checkCallee(call.to_e164, { allowedCountryCodes: config.allowedCountryCodes, allowlist: config.callAllowlist });
  if (!check.ok) throw conflict(check.reason, check.code);

  await checkSpendGuards(userId);
  // Prepaid balance: refuses the call when the balance is empty, and caps its length to what the balance covers.
  // The price follows the real cost: the number called and the number shown (core/pricing.ts).
  const allowance = await callAllowance(who, await callPriceCents(call, caller.phone_e164));

  // Atomic draft → confirmed. A double tap cannot dial twice.
  const { schedule_problem, ...notes } = call.agent_notes || {};
  const confirmed = await moveTo(call.id, 'confirmed', {
    confirmed_at: new Date().toISOString(), caller_id_id: caller.id, scheduled_for: null,
    ...(schedule_problem ? { agent_notes: notes } : {}),
  });
  if (!confirmed) throw conflict('This call was already confirmed.', 'not_draft');
  await recordCallStart(userId, confirmed.id, confirmed.agent_notes?.attempt);

  await addEvent(confirmed, {
    kind: 'system',
    text_user_lang: `Calling ${confirmed.business_name || prettyLt(confirmed.to_e164)} from ${caller.twilio_caller_id_sid === 'dialess' ? 'the Dialess number' : 'your number'} ${prettyLt(caller.phone_e164)}`,
    meta: { type: 'dialing' },
  });

  if (config.simulateCalls) {
    const { simulateCall } = await import('./simulator.ts');
    simulateCall(confirmed).catch((e) => log.error('simulator failed', e));
    return confirmed;
  }

  const dial = (from: string) => twilio.createCall({
    to: confirmed.to_e164,
    from,
    url: `${config.publicUrl}/twilio/voice/${confirmed.id}`,
    statusCallback: `${config.publicUrl}/twilio/status/${confirmed.id}`,
    timeLimitS: allowance.maxSeconds,
    byoc: byocFor(from),
  });
  try {
    let tw: { sid: string; status: string };
    try {
      tw = await dial(caller.phone_e164);
    } catch (e: any) {
      // The user's own number is never swapped for the Dialess number behind their back: the call fails,
      // says why, and offers the Dialess number. Only a local Dialess number falls back by itself.
      const dialess = caller.twilio_caller_id_sid === 'dialess' && config.twilio.localNumbers.includes(caller.phone_e164)
        ? await defaultDialessCallerId(userId) : null;
      if (!dialess || dialess.phone_e164 === caller.phone_e164) throw e;
      log.warn('createCall from the local number failed, retrying from the default Dialess number', e?.message);
      tw = await dial(dialess.phone_e164);
      await db.update('calls', { id: eq(confirmed.id) }, { caller_id_id: dialess.id });
    }
    const [updated] = await db.update<Call>('calls', { id: eq(confirmed.id) }, { twilio_call_sid: tw.sid, twilio_status: tw.status });
    return updated ?? confirmed;
  } catch (e: any) {
    log.error('Twilio createCall failed', e?.message);
    // 21210 / 21212: Twilio itself does not accept the number shown.
    if (caller.twilio_caller_id_sid !== 'dialess' && /2121[02]|not (yet )?verified/.test(`${e?.code} ${e?.message}`)) await endAsFailed(confirmed, 'caller_blocked', OWN_NUMBER_BLOCKED);
    else await endAsFailed(confirmed, 'failed', `The call could not be started: ${e?.message || 'unknown error'}`);
    throw e;
  }
}

/**
 * Networks in some countries (Moldova, Romania, …) block calls from abroad that show a local number.
 * The user chose their own number, so the call is not repeated from another one: they decide.
 */
export async function ownNumberBlocked(call: Call): Promise<boolean> {
  if (call.started_at || !call.caller_id_id) return false;
  const used = await db.one<CallerId>('caller_ids', { id: eq(call.caller_id_id) });
  return !!used && used.twilio_caller_id_sid !== 'dialess';
}
export const OWN_NUMBER_BLOCKED = "The call didn't get through while showing your number. Some phone networks block calls from abroad that show a local number. Nothing changed.";

// A call from a local Dialess number that is rejected before it rings is tried once more from the
// default Dialess number.
export async function retryFromDialess(call: Call): Promise<boolean> {
  if (call.started_at || (call.agent_notes as any)?.retried_from_dialess) return false;
  const used = call.caller_id_id ? await db.one<CallerId>('caller_ids', { id: eq(call.caller_id_id) }) : null;
  if (!used) return false;
  const dialess = used.twilio_caller_id_sid === 'dialess' && config.twilio.localNumbers.includes(used.phone_e164)
    ? await defaultDialessCallerId(call.user_id) : null;
  if (!dialess || dialess.phone_e164 === used.phone_e164) return false;
  const allowance = await callAllowance(call.user_id, await callPriceCents(call, dialess.phone_e164));
  const notes = { ...(call.agent_notes || {}), retried_from_dialess: true };
  await db.update('calls', { id: eq(call.id) }, { caller_id_id: dialess.id, agent_notes: notes });
  await addEvent(call, { kind: 'system', text_user_lang: `The local number couldn't get through, so I'm calling from the Dialess number ${prettyLt(dialess.phone_e164)} instead`, meta: { type: 'dialing' } });
  const tw = await twilio.createCall({
    to: call.to_e164,
    from: dialess.phone_e164,
    url: `${config.publicUrl}/twilio/voice/${call.id}`,
    statusCallback: `${config.publicUrl}/twilio/status/${call.id}`,
    timeLimitS: allowance.maxSeconds,
    byoc: byocFor(dialess.phone_e164),
  });
  await db.update('calls', { id: eq(call.id) }, { twilio_call_sid: tw.sid, twilio_status: tw.status });
  log.info('retried a failed call from the Dialess number');
  return true;
}

// ---------- endings ----------

const TWILIO_FAIL: Record<string, string> = { busy: 'busy', 'no-answer': 'no_answer', failed: 'failed', canceled: 'canceled' };

export function failureReasonForTwilio(status: string): string | null {
  return TWILIO_FAIL[status] ?? null;
}

/** Ends a call that never got going (busy, no answer, failed) and writes a fixed failure result. */
export async function endAsFailed(call: Call, reason: string, detail: string) {
  await moveTo(call.id, 'ended', { ended_at: new Date().toISOString() });
  clearLive(call.id);
  const r = failureResult(call, reason, detail);
  await db.upsert('results', { ...r, call_id: call.id, user_id: call.user_id }, 'call_id');
  await moveTo(call.id, 'finished', { outcome: 'failed' });
  await addEvent(call, { kind: 'system', text_user_lang: r.headline, meta: { type: 'ended', reason } });
}

// ElevenLabs transcripts that arrived by post-call webhook, kept in memory until the result is written.
const elTranscripts = new Map<string, TranscriptLine[]>();
const resultTimers = new Map<string, NodeJS.Timeout>();
const resultRunning = new Set<string>();

export function rememberElTranscript(callId: string, lines: TranscriptLine[]) {
  const prev = elTranscripts.get(callId) ?? [];
  elTranscripts.set(callId, [...prev, ...lines]);
}

/** ElevenLabs' transcript of this call from its API (tries a few times: it can still be processing). */
export async function pullElTranscript(call: Call, tries = 3, gapMs = 5000): Promise<TranscriptLine[]> {
  for (let i = 0; i < tries; i++) {
    try {
      const { conversationIds, lines } = await fetchCallTranscript(call.id, call.started_at, call.el_conversation_ids || []);
      if (conversationIds.length) {
        const ids = [...new Set([...(call.el_conversation_ids || []), ...conversationIds])];
        if (ids.length !== (call.el_conversation_ids || []).length) await db.update('calls', { id: eq(call.id) }, { el_conversation_ids: ids });
      }
      if (lines.some((l) => l.role === 'user')) {
        return lines.map((l) => ({ t: l.t, speaker: l.role === 'agent' ? 'AI' : 'Business', original: l.message }));
      }
    } catch (e: any) {
      log.warn('ElevenLabs transcript fetch failed', e?.message || e);
    }
    if (i < tries - 1) await new Promise((r) => setTimeout(r, gapMs));
  }
  return [];
}

/** Swaps the live (speech-to-text) turns for a better transcript, so lines are not shown twice. */
export async function replaceTurnsWith(call: Call, lines: TranscriptLine[]) {
  await db.delete('call_events', { call_id: eq(call.id), kind: eq('turn') });
  for (const l of lines) {
    await addTurn(call, l.speaker === 'AI' ? 'ai' : 'business', l.original, { source: 'elevenlabs', t: l.t }, undefined, l.t);
  }
}

/** A finished call whose transcript had nothing from the business gets the late transcript and a new result. */
export async function refreshFinishedCall(callId: string, lines: TranscriptLine[]) {
  if (!lines.some((l) => l.speaker === 'Business')) return;
  const call = await loadCall(callId);
  if (!call || call.status !== 'finished') return;
  const events = await listEvents(callId);
  if (events.some((e) => e.kind === 'turn' && e.speaker === 'business')) return;
  await replaceTurnsWith(call, lines);
  const result = await writeResult(call, linesFromEvents(await listEvents(callId)));
  await db.update('calls', { id: eq(callId) }, { outcome: result.outcome });
  await addEvent(call, { kind: 'system', text_user_lang: `Transcript added · ${result.status_line || result.outcome}`, meta: { type: 'ended', outcome: result.outcome } });
}

/** Called when Twilio reports the call completed. Waits briefly for ElevenLabs' post-call webhook. */
export function scheduleResult(callId: string, waitS = config.limits.resultWaitS) {
  if (resultTimers.has(callId)) return;
  const t = setTimeout(() => {
    resultTimers.delete(callId);
    runResult(callId).catch((e) => log.error('result failed', e));
  }, waitS * 1000);
  resultTimers.set(callId, t);
}

/** Runs the result step now (e.g. the post-call webhook arrived). Safe to call more than once. */
export async function runResult(callId: string) {
  const timer = resultTimers.get(callId);
  if (timer) {
    clearTimeout(timer);
    resultTimers.delete(callId);
  }
  if (resultRunning.has(callId)) return;
  resultRunning.add(callId);
  try {
    const call = await loadCall(callId);
    if (!call || call.status !== 'ended') return;
    if (await db.one('results', { call_id: eq(callId), select: 'call_id' })) {
      await moveTo(callId, 'finished', {});
      return;
    }
    clearLive(callId);

    let events = await listEvents(callId);
    let lines = linesFromEvents(events);
    const el = elTranscripts.get(callId) ?? [];
    elTranscripts.delete(callId);

    // Plan B for the transcript: live speech-to-text gave no lines from the business (it failed or
    // rejected the language), so use ElevenLabs' own transcript: from the post-call webhook if it
    // arrived, else fetched from the ElevenLabs API.
    if (!events.some((e) => e.kind === 'turn' && e.speaker === 'business')) {
      const elLines = el.some((l) => l.speaker === 'Business') ? el : await pullElTranscript(call);
      if (elLines.some((l) => l.speaker === 'Business')) {
        await replaceTurnsWith(call, elLines);
        events = await listEvents(callId);
        lines = linesFromEvents(events);
      }
    }

    const businessSpoke = lines.some((l) => l.speaker === 'Business' && l.original.trim());
    let result;
    if (!businessSpoke && (call.duration_s ?? 0) < 20) {
      const r = failureResult(call, 'hung_up', 'The call ended before the business said anything. Nothing changed.');
      result = { ...r, call_id: call.id, user_id: call.user_id };
      await db.upsert('results', result, 'call_id');
    } else {
      result = await writeResult(call, lines);
    }
    await moveTo(callId, 'finished', { outcome: result.outcome });
    await addEvent(call, { kind: 'system', t_offset_s: call.duration_s ?? null, text_user_lang: `Call ended · ${result.status_line || result.outcome}`, meta: { type: 'ended', outcome: result.outcome } });
  } catch (e: any) {
    log.error(`result step failed for ${callId}:`, e?.message || e);
    // Never leave the user without an answer: write an honest "unsure" result.
    const call = await loadCall(callId);
    if (call && call.status === 'ended') {
      await db.upsert(
        'results',
        {
          call_id: call.id,
          user_id: call.user_id,
          outcome: 'unsure',
          status_line: 'Unsure · please check',
          headline: "I couldn't write the result",
          details: { summary: 'The call ended, but the summary failed. Check the transcript.' },
          next_steps: ['Open the transcript', 'Call again to confirm'],
        },
        'call_id',
      );
      await moveTo(callId, 'finished', { outcome: 'unsure' });
    }
  } finally {
    resultRunning.delete(callId);
  }
}

/** On startup and every minute: finish calls whose result step was lost (e.g. a restart). */
export async function sweepStuckCalls() {
  try {
    const cutoff = new Date(Date.now() - (config.limits.resultWaitS + 30) * 1000).toISOString();
    const stuck = await db.select<Call>('calls', { status: eq('ended'), ended_at: `lt.${cutoff}`, limit: 20 });
    for (const c of stuck) await runResult(c.id);
    // Live calls that Twilio never reported back on are ended: after 10 minutes, or 5 minutes past the longest call.
    const stale = new Date(Date.now() - Math.max(10 * 60, config.limits.maxCallSeconds + 5 * 60) * 1000).toISOString();
    const lost = await db.select<Call>('calls', { status: inList(['confirmed', 'ringing', 'in_call', 'waiting_for_user']), confirmed_at: `lt.${stale}`, limit: 20 });
    for (const c of lost) await endAsFailed(c, 'other', 'The call lost contact with the server.');
  } catch (e: any) {
    log.warn('sweep failed', e?.message || e);
  }
}

// ---------- scheduled calls ----------

// The user agreed to a call at a certain time. If the server was down then, dialling hours or days later
// (perhaps at night) is not what they asked for: after this long the call goes back to a draft instead.
const SCHEDULE_GRACE_MS = 60 * 60_000;

// Simulate mode on a laptop often shares the live database. It may only start calls planned through this very
// server: otherwise it would take a real user's scheduled call and fake it.
const plannedHere = new Set<string>();
export function rememberPlanned(id: string) {
  if (config.simulateCalls) plannedHere.add(id);
}

/** The scheduled call did not happen: it stays a draft, says why on its card, and the user is told. */
async function scheduleMissed(call: Call, why: string) {
  const [draft] = await db.update<Call>('calls', { id: eq(call.id), status: eq('draft') }, { agent_notes: { ...call.agent_notes, schedule_problem: why.slice(0, 300) } });
  if (!draft) return; // it did start and then failed: its result says so
  await addEvent(draft, { kind: 'system', text_user_lang: `The scheduled call could not start: ${why}`, meta: { type: 'schedule_failed' } });
  void notifyUser(draft.user_id, {
    title: `Not called: ${draft.business_name || prettyLt(draft.to_e164)}`,
    body: 'The scheduled call did not start. Tap to see why.',
    url: `/#/call/${draft.id}`,
    tag: 's-' + draft.id,
  });
}

/** Every 30 s: dials drafts whose scheduled time has come. Scheduling was the user's confirmation. */
export async function runScheduledCalls(now = new Date()) {
  try {
    const due = await db.select<Call>('calls', { status: eq('draft'), scheduled_for: `lte.${now.toISOString()}`, limit: 20 });
    for (const c of due) {
      if (config.simulateCalls && !plannedHere.has(c.id)) continue;
      // Claim it first, so two sweeps can never dial the same call twice.
      const [claimed] = await db.update<Call>('calls', { id: eq(c.id), status: eq('draft'), scheduled_for: eq(c.scheduled_for!) }, { scheduled_for: null });
      if (!claimed) continue;
      if (now.getTime() - new Date(c.scheduled_for!).getTime() > SCHEDULE_GRACE_MS) {
        log.warn(`scheduled call ${c.id} is overdue, not dialling it`);
        await scheduleMissed(claimed, 'Dialess was not available at that time. Call now, or pick a new time.');
        continue;
      }
      try {
        await confirmCall(claimed, claimed.user_id);
        void notifyUser(claimed.user_id, {
          title: `Calling ${claimed.business_name || prettyLt(claimed.to_e164)} now`,
          body: 'Your scheduled call has started. Tap to follow it.',
          url: `/#/call/${claimed.id}`,
          tag: 's-' + claimed.id,
        });
      } catch (e: any) {
        log.warn(`scheduled call ${c.id} could not start`, e?.message || e);
        await scheduleMissed(claimed, e?.message || 'Something went wrong.');
      }
    }
  } catch (e: any) {
    log.warn('scheduled sweep failed', e?.message || e);
  }
}

// ---------- history ----------

// Delete one finished call (and its transcript and result) from the history.
export async function deleteOneCall(userId: string, id: string): Promise<{ deleted: number }> {
  const call = await loadOwnCall(id, userId);
  if (['confirmed', 'ringing', 'in_call', 'waiting_for_user'].includes(call.status)) throw conflict('End the call first.', 'call_in_progress');
  for (const conv of (call as any).el_conversation_ids || []) {
    await deleteConversation(conv).catch((e) => log.warn('delete conversation failed', e?.message));
  }
  await db.delete('calls', { id: eq(call.id), user_id: eq(userId) });
  return { deleted: 1 };
}

export async function deleteHistory(userId: string): Promise<{ deleted: number }> {
  const calls = await db.select<Pick<Call, 'id' | 'el_conversation_ids' | 'status'>>('calls', {
    user_id: eq(userId),
    select: 'id,el_conversation_ids,status',
    limit: 10000,
  });
  const live = calls.filter((c) => ['confirmed', 'ringing', 'in_call', 'waiting_for_user'].includes(c.status));
  if (live.length) throw conflict('End the call in progress first.', 'call_in_progress');
  for (const c of calls) {
    for (const conv of c.el_conversation_ids || []) {
      await deleteConversation(conv).catch((e) => log.warn('delete conversation failed', e?.message));
    }
  }
  await db.delete('calls', { user_id: eq(userId) }); // events, offers and results cascade
  return { deleted: calls.length };
}

/** Deletes the account: history (and ElevenLabs conversations) first, then the sign-in; every other row cascades. */
export async function deleteAccount(userId: string): Promise<void> {
  await deleteHistory(userId); // refuses while a call is live
  await redactIdentity(userId); // Stripe deletes the ID images and data
  await rememberWelcome(userId); // the free credit stays used for this phone number
  await deleteAuthUser(userId);
}
