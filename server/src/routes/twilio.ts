// Webhooks Twilio calls. Every request is checked against X-Twilio-Signature.
import { techErrorLine } from '../core/lang.ts';
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
import { forbidden, type Req, type Router } from '../http.ts';
import { log } from '../log.ts';
import { registerCall } from '../providers/elevenlabs.ts';
import * as twilio from '../providers/twilio.ts';
import type { Call, CallerId } from '../types.ts';
import { dynamicVariables } from '../core/agent.ts';
import { endAsFailed, failureReasonForTwilio, getProfile, loadCall, retryFromDialess, ownNumberBlocked, OWN_NUMBER_BLOCKED, scheduleResult } from '../core/calls.ts';
import { addEvent, addTurn, listEvents } from '../core/events.ts';
import { isLive, moveTo } from '../core/status.ts';
import { streamStart } from '../core/listen.ts';
import { setUserLeg, userLeg } from '../core/live.ts';
import { chargeLeg } from '../core/billing.ts';
import { pricePerMinuteCents } from '../core/pricing.ts';

function checkSig(req: Req) {
  const ok = twilio.verifyTwilio(req.url, req.form, req.headers['x-twilio-signature'] as string | undefined);
  if (!ok) {
    log.warn(`bad Twilio signature on ${req.path}`);
    throw forbidden('Bad signature', 'bad_signature');
  }
}

const xml = (s: string) => ({ xml: s });

// The speech-to-text provider can reject a language/model pair once the call is running
// (e.g. Google "telephony" + ru-RU). Then start transcription again with the next model.
const sttAttempts = new Map<string, { attempt: number; at: number }>();
async function restartTranscription(callId: string, callSidFromForm?: string) {
  const call = await loadCall(callId);
  if (!call || !isLive(call.status)) return;
  const callSid = callSidFromForm || call.twilio_call_sid;
  if (!callSid) return;
  const prev = sttAttempts.get(call.id);
  if (prev && Date.now() - prev.at < 4000) return; // one error can arrive for each track: restart once
  const attempt = (prev?.attempt ?? 0) + 1;
  const next = twilio.sttFallback(call.call_language || 'lt', attempt);
  if (!next) return;
  sttAttempts.set(call.id, { attempt, at: Date.now() });
  setTimeout(() => sttAttempts.delete(call.id), 30 * 60_000).unref?.();
  log.info(`restarting live transcription with ${next.engine}/${next.model || 'default'} ${next.languageCode}`);
  await twilio.startTranscriptionRest(callSid, call.id, `${config.publicUrl}/twilio/transcription/${call.id}`, next, attempt);
}

export function registerTwilioRoutes(r: Router) {
  // The business answered: connect the call to the ElevenLabs agent and start the live transcript.
  // Also used with ?resume=1 when the user hands the call back to the AI.
  r.post('/twilio/voice/:callId', async (req) => {
    checkSig(req);
    const call = await loadCall(req.params.callId!);
    if (!call || !isLive(call.status)) return xml(twilio.twimlHangup());
    const resume = req.query.get('resume') === '1';

    const [profile, caller] = await Promise.all([
      getProfile(call.user_id),
      call.caller_id_id ? db.one<CallerId>('caller_ids', { id: eq(call.caller_id_id) }) : null,
    ]);

    let resumeSummary: string | undefined;
    if (resume) {
      const events = await listEvents(call.id);
      resumeSummary = events
        .filter((e) => e.kind === 'turn' || e.kind === 'answer')
        .slice(-10)
        .map((e) => `${e.speaker === 'business' ? 'Business' : e.speaker === 'user' ? 'User' : 'AI'}: ${e.text_original || e.text_user_lang}`)
        .join(' | ');
    }

    let twiml: string;
    try {
      twiml = await registerCall({
        fromNumber: caller?.phone_e164 || req.form.From || '',
        toNumber: call.to_e164,
        dynamicVariables: dynamicVariables(call, profile, { resumeSummary }),
        language: call.call_language || 'lt',
      });
    } catch (e: any) {
      log.error('register-call failed', e?.message);
      await addEvent(call, { kind: 'system', text_user_lang: "The AI voice couldn't connect. The call was ended.", meta: { type: 'error' } });
      const lang = call.call_language || 'lt';
      return xml(twilio.twimlHangup(techErrorLine(lang), lang));
    }

    if (!resume) {
      // Both are <Start> forks: they keep running through take-over and hand-back, so they start once.
      const listen = streamStart(call.id);
      if (listen) twiml = twilio.injectAfterResponseOpen(twiml, listen);
      if (config.twilio.liveTranscript) {
        twiml = twilio.injectAfterResponseOpen(twiml, twilio.transcriptionStart(call.id, `${config.publicUrl}/twilio/transcription/${call.id}`, call.call_language || 'lt'));
      }
      const startedAt = new Date().toISOString();
      const moved = await moveTo(call.id, 'in_call', { started_at: startedAt, twilio_status: 'in-progress' });
      await addEvent(moved ?? { ...call, started_at: startedAt }, {
        kind: 'system',
        text_user_lang: 'Call started · audio is not recorded',
        meta: { type: 'started' },
      });
    }
    return xml(twiml);
  });

  // Call progress: ringing, answered, completed, busy, no-answer, failed.
  r.post('/twilio/status/:callId', async (req) => {
    checkSig(req);
    const call = await loadCall(req.params.callId!);
    if (!call) return xml('<Response/>');
    const status = req.form.CallStatus || '';
    // After a retry from the Dialess number, late updates about the first attempt are ignored.
    if ((call.agent_notes as any)?.retried_from_dialess && call.twilio_call_sid && req.form.CallSid && req.form.CallSid !== call.twilio_call_sid) return xml('<Response/>');
    await db.update('calls', { id: eq(call.id) }, { twilio_status: status, twilio_call_sid: call.twilio_call_sid || req.form.CallSid || null });

    if (status === 'ringing') {
      await moveTo(call.id, 'ringing', {});
    } else if (status === 'in-progress') {
      await moveTo(call.id, 'in_call', call.started_at ? {} : { started_at: new Date().toISOString() });
    } else if (status === 'completed') {
      // Never rang and never answered: carriers often drop calls from abroad that show a local number.
      if (!call.started_at && call.status !== 'ringing' && (await retryFromDialess(call).catch(() => false))) return xml('<Response/>');
      if (call.status !== 'ringing' && (await ownNumberBlocked(call))) {
        await endAsFailed(call, 'caller_blocked', OWN_NUMBER_BLOCKED);
      } else if (!call.started_at) {
        await endAsFailed(call, 'no_answer', 'Nobody answered. Nothing changed.');
      } else {
        const duration = Number(req.form.CallDuration);
        await moveTo(call.id, 'ended', {
          ended_at: new Date().toISOString(),
          duration_s: Number.isFinite(duration) ? duration : null,
        });
        scheduleResult(call.id);
      }
    } else {
      const reason = failureReasonForTwilio(status);
      // A call that failed, or was refused before it ever rang: a local Dialess number is retried from the
      // default one, the user's own number is reported to them.
      const neverRang = call.status !== 'ringing' && !call.started_at;
      if (reason && (reason === 'failed' || neverRang) && (await retryFromDialess(call).catch((e) => { log.warn('retry from the Dialess number failed', e?.message); return false; }))) {
        return xml('<Response/>');
      }
      if (reason && (reason === 'failed' || (neverRang && reason === 'no_answer')) && (await ownNumberBlocked(call))) {
        await endAsFailed(call, 'caller_blocked', OWN_NUMBER_BLOCKED);
      } else if (reason) {
        const detail =
          reason === 'busy' ? 'The line was busy. Nothing changed.' : reason === 'no_answer' ? 'Nobody answered. Nothing changed.' : 'The call could not be connected. Nothing changed.';
        await endAsFailed(call, reason, detail);
      }
    }
    return xml('<Response/>');
  });

  // Live transcript: one final utterance per request, from either side of the call.
  r.post('/twilio/transcription/:callId', async (req) => {
    checkSig(req);
    const f = req.form;
    if (f.TranscriptionEvent === 'transcription-error') {
      log.warn('Twilio transcription error', f.TranscriptionError || f.ErrorMessage || '');
      await restartTranscription(req.params.callId!, f.CallSid).catch((e) => log.warn('could not restart transcription', e?.message || e));
      return xml('<Response/>');
    }
    if (f.TranscriptionEvent !== 'transcription-content' || f.Final === 'false') return xml('<Response/>');

    const call = await loadCall(req.params.callId!);
    if (!call) return xml('<Response/>');
    let text = '';
    let confidence: number | null = null;
    try {
      const d = JSON.parse(f.TranscriptionData || '{}');
      text = String(d.transcript || '').trim();
      confidence = typeof d.confidence === 'number' ? d.confidence : null;
    } catch {}
    if (!text) return xml('<Response/>');

    const track = (f.Track || '').toLowerCase();
    const fromBusiness = track.includes('inbound') || track === 'business';
    const speaker = fromBusiness ? 'business' : call.speaking === 'user' ? 'user' : 'ai';
    await addTurn(call, speaker, text, {
      source: 'twilio_rt',
      confidence,
      low_confidence: confidence !== null && confidence < 0.6,
      seq: f.SequenceId,
    });
    return xml('<Response/>');
  });

  // Caller ID verification finished (screen 02).
  r.post('/twilio/caller-id/:id', async (req) => {
    checkSig(req);
    const ok = req.form.VerificationStatus === 'success';
    await db.update(
      'caller_ids',
      { id: eq(req.params.id!), status: eq('pending') },
      ok
        ? { status: 'verified', twilio_caller_id_sid: req.form.OutgoingCallerIdSid || null, verified_at: new Date().toISOString() }
        : { status: 'failed' },
    );
    return xml('<Response/>');
  });

  // Take over by phone: the user answered the call Dialess placed to their own phone.
  // Now the business leaves the AI and joins a room with the user.
  r.post('/twilio/join/:callId', async (req) => {
    checkSig(req);
    const call = await loadCall(req.params.callId!);
    if (!call || !isLive(call.status) || !call.twilio_call_sid || userLeg(call.id) !== req.form.CallSid) return xml(twilio.twimlHangup());
    await twilio.updateCallTwiml(call.twilio_call_sid, twilio.twimlBusinessToConference(call.id));
    await db.update('calls', { id: eq(call.id) }, { speaking: 'user' });
    await addEvent(call, { kind: 'takeover', speaker: 'user', text_user_lang: 'You took over · you speak to them directly on your phone', meta: { mode: 'phone', direction: 'takeover' } });
    return xml(twilio.twimlUserToConference(call.id));
  });

  // The user's phone leg ended (or never answered): the AI carries on.
  r.post('/twilio/join-status/:callId', async (req) => {
    checkSig(req);
    const status = req.form.CallStatus || '';
    if (!['completed', 'busy', 'no-answer', 'failed', 'canceled'].includes(status)) return xml('<Response/>');
    const call = await loadCall(req.params.callId!);
    // The user's phone leg is a paid call of its own: charge its talk time (once per leg).
    const legSeconds = Number(req.form.CallDuration);
    if (call && status === 'completed' && legSeconds > 0 && req.form.CallSid) {
      await chargeLeg(call.user_id, req.form.CallSid, legSeconds, pricePerMinuteCents(req.form.To || '', req.form.From || null), 'Your phone during the call', call.id);
    }
    if (!call || userLeg(call.id) !== req.form.CallSid) return xml('<Response/>'); // already handed back or ended
    setUserLeg(call.id, null);
    if (!isLive(call.status) || !call.twilio_call_sid) return xml('<Response/>');
    if (call.speaking === 'user') {
      // They hung up their phone: hand the call back to the AI.
      await db.update('calls', { id: eq(call.id) }, { speaking: 'ai' });
      await twilio.redirectCall(call.twilio_call_sid, `${config.publicUrl}/twilio/voice/${call.id}?resume=1`).catch((e) => log.warn('hand back failed', e?.message));
      await addEvent(call, { kind: 'takeover', speaker: 'ai', text_user_lang: 'The AI is back on the call', meta: { direction: 'handback' } });
    } else {
      await addEvent(call, { kind: 'system', text_user_lang: "You didn't pick up, so the AI carries on.", meta: { type: 'takeover_missed' } });
    }
    return xml('<Response/>');
  });

  // TwiML App voice URL: the user's phone joins the call after "Take over" (Twilio Voice SDK).
  r.post('/twilio/client', async (req) => {
    checkSig(req);
    const identity = (req.form.From || '').replace(/^client:/, '');
    const call: Call | null = await loadCall(req.form.callId || '');
    if (!call || call.user_id !== identity || call.speaking !== 'user' || !isLive(call.status)) {
      return xml(twilio.twimlHangup());
    }
    return xml(twilio.twimlUserToConference(call.id));
  });
}
