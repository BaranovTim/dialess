// The agent's three server tools, and ElevenLabs' post-call webhook.
import { db, eq } from '../db.ts';
import { HttpError, forbidden, type Req, type Router } from '../http.ts';
import { log } from '../log.ts';
import { verifyElevenLabsSignature, verifyToolToken } from '../providers/elevenlabs.ts';
import type { Call } from '../types.ts';
import { config } from '../config.ts';
import { getProfile, loadCall, refreshFinishedCall, rememberElTranscript, runResult } from '../core/calls.ts';
import { addEvent } from '../core/events.ts';
import { checkOffer, feeInUsd, fmt, normLocal } from '../core/limits.ts';
import { takeHints, waitForAnswer } from '../core/live.ts';
import { isLive, moveTo } from '../core/status.ts';
import type { TranscriptLine } from '../core/result.ts';
import { loadReceptionCall, rememberReceptionTranscript } from '../core/reception.ts';

/** Every tool call carries call_id (from a dynamic variable) and the per-call token header. */
async function toolCall(req: Req): Promise<Call> {
  const callId = String(req.body?.call_id || '');
  const token = req.headers['x-dialess-token'] as string | undefined;
  if (!config.skipSignatureChecks && !verifyToolToken(callId, token)) throw forbidden('Bad tool token', 'bad_token');
  const call = await loadCall(callId);
  if (!call) throw new HttpError(404, 'not_found', 'Unknown call');
  return call;
}

function withHints(callId: string, body: Record<string, unknown>) {
  const hints = takeHints(callId);
  return hints.length ? { ...body, user_hints: hints } : body;
}

const SHIELD_TEXT: Record<string, string> = {
  personal_code: 'Asked for a personal code. Not shared.',
  card_number: 'Asked for a card number. Not shared.',
  payment: 'Asked for a payment. Refused.',
  id_document: 'Asked for an ID number. Not shared.',
  bank_question: 'Asked a bank security question. Not answered.',
  other: 'Asked for private information. Not shared.',
};

export function registerElevenLabsRoutes(r: Router) {
  // check_offer: plain code against calls.limits. The agent may only agree when this says "allowed".
  r.post('/el/tools/check_offer', async (req) => {
    const call = await toolCall(req);
    const b = req.body;
    // The business names its fee in its own currency; the user's limit is in dollars.
    const said = typeof b.fee_eur === 'number' && b.fee_eur >= 0 ? b.fee_eur : null;
    const currency = (typeof b.fee_currency === 'string' && b.fee_currency.trim().slice(0, 3).toUpperCase()) || 'EUR';
    const fee = said === null ? null : feeInUsd(said, currency);
    const feeText = said ? (currency === 'USD' ? `$${said}` : `${said} ${currency}${fee !== null ? ` (about $${fee})` : ''}`) : '';
    const offer = {
      start: typeof b.start === 'string' ? normLocal(b.start) ?? b.start : null,
      end: typeof b.end === 'string' && b.end ? normLocal(b.end) ?? b.end : null,
      provider: typeof b.provider === 'string' && b.provider.trim() ? b.provider.trim() : null,
      fee_eur: fee,
    };
    const v = checkOffer(offer, call.limits);
    if (said && fee === null) {
      v.verdict = 'outside_limits';
      v.reasons.push(`There is an extra fee of ${feeText}, which I can't compare with the limit.`);
    }
    const label = [offer.start ? fmt(offer.start.replace(' ', 'T')) : null, offer.provider, feeText ? `+${feeText} fee` : null].filter(Boolean).join(' · ');

    await db.insert('call_offers', {
      call_id: call.id,
      user_id: call.user_id,
      start_at: offer.start,
      end_at: offer.end,
      provider: offer.provider,
      fee_eur: fee,
      verdict: v.verdict,
      reasons: v.reasons,
      label: label || (typeof b.offer_text === 'string' ? b.offer_text.slice(0, 120) : null),
    });
    await addEvent(call, {
      kind: 'system',
      text_user_lang: v.verdict === 'allowed' ? `Checked ${label || 'the offer'} against your limits: OK` : `Outside your limits: ${v.reasons.join(' ')}`,
      text_original: typeof b.offer_text === 'string' ? b.offer_text : null,
      meta: { type: 'limit_check', verdict: v.verdict },
    });

    const profile = await getProfile(call.user_id);
    const name = profile?.display_name || 'the user';
    return {
      json: withHints(call.id, {
        result: v.verdict,
        reasons: v.reasons,
        confirm_on_call: v.confirm_on_call,
        instruction:
          v.verdict === 'allowed'
            ? call.agent_notes?.hold_only
              ? `This offer fits, but do NOT book it: the user is choosing between several places. Ask them to hold it for about 30 minutes, say you will call back, then end the call politely. ${v.confirm_on_call.join(' ')}`
              : `You may agree to this offer. ${v.confirm_on_call.join(' ')} Then read the result back and wait for a clear yes.`
            : `Do NOT agree. Say you will check with ${name} and call back, ask until when they can hold the offer, then end the call politely.`,
      }),
    };
  });

  // ask_user: shows a question card in the app (screen 08) and waits up to 20 s for the answer.
  r.post('/el/tools/ask_user', async (req) => {
    const call = await toolCall(req);
    if (!isLive(call.status)) return { json: { answer: 'no_answer', instruction: 'The call is ending.' } };
    const b = req.body;
    const question = String(b.question || '').slice(0, 300) || 'The business asked something I need your help with.';
    const options = Array.isArray(b.options) ? b.options.map((o: unknown) => String(o).slice(0, 60)).slice(0, 3) : [];
    if (!options.includes("I don't know")) options.push("I don't know");

    await moveTo(call.id, 'waiting_for_user', {});
    const q = await addEvent(call, {
      kind: 'question',
      speaker: 'ai',
      text_user_lang: question,
      text_original: typeof b.question_lt === 'string' ? b.question_lt : null,
      meta: { options, status: 'waiting', timeout_s: config.limits.askUserTimeoutS, asked_at: new Date().toISOString() },
    });
    const answer = await waitForAnswer(call.id, q.id, config.limits.askUserTimeoutS);
    await db.update('call_events', { id: eq(q.id) }, { meta: { ...q.meta, status: answer ? 'answered' : 'expired', answer } });
    await moveTo(call.id, 'in_call', {});

    if (!answer || /^i don.?t know$/i.test(answer.trim())) {
      return {
        json: withHints(call.id, {
          answer: 'no_answer',
          instruction: 'The user did not know or did not answer. Say you will check and call back, then end the call politely.',
        }),
      };
    }
    return { json: withHints(call.id, { answer, instruction: 'Use this answer, in the call language, and continue.' }) };
  });

  // log_safety: the business asked for something the agent must never share. Shows a green shield line.
  r.post('/el/tools/log_safety', async (req) => {
    const call = await toolCall(req);
    const kind = String(req.body.asked_for || 'other');
    await addEvent(call, {
      kind: 'shield',
      text_user_lang: SHIELD_TEXT[kind] || SHIELD_TEXT.other!,
      text_original: typeof req.body.asked_text_lt === 'string' ? req.body.asked_text_lt : null,
      meta: { asked_for: kind },
    });
    return { json: withHints(call.id, { logged: true, instruction: 'Offer the name and phone number instead and continue.' }) };
  });

  // Post-call webhook: final transcript per ElevenLabs conversation. Triggers the result step.
  r.post('/el/post-call', async (req) => {
    if (!verifyElevenLabsSignature(req.rawBody, req.headers['elevenlabs-signature'] as string | undefined)) {
      log.warn('bad ElevenLabs signature');
      throw forbidden('Bad signature', 'bad_signature');
    }
    const ev = req.body || {};
    if (ev.type !== 'post_call_transcription') return { json: { ok: true, ignored: ev.type } };
    const data = ev.data || {};
    // A call the AI receptionist answered: keep its transcript for the call log.
    const receptionId = data.conversation_initiation_client_data?.dynamic_variables?.reception_call_id;
    if (receptionId) {
      const lines = (Array.isArray(data.transcript) ? data.transcript : [])
        .filter((t: any) => typeof t?.message === 'string' && t.message.trim())
        .map((t: any) => ({ t: typeof t.time_in_call_secs === 'number' ? Math.round(t.time_in_call_secs) : null, role: t.role === 'agent' ? 'agent' as const : 'user' as const, message: t.message }));
      rememberReceptionTranscript(String(receptionId), String(data.conversation_id || ''), lines);
      if (data.conversation_id) {
        setImmediate(async () => {
          try {
            const rc = await loadReceptionCall(String(receptionId));
            if (rc && !rc.el_conversation_ids.includes(data.conversation_id)) {
              await db.update('reception_calls', { id: eq(rc.id) }, { el_conversation_ids: [...rc.el_conversation_ids, data.conversation_id] });
            }
          } catch (e: any) {
            log.warn('could not save the reception conversation id', e?.message);
          }
        });
      }
      return { json: { ok: true } };
    }
    const callId = data.conversation_initiation_client_data?.dynamic_variables?.call_id;
    const conversationId = data.conversation_id;
    if (!callId) return { json: { ok: true, ignored: 'no call_id' } };

    // Answer fast; do the work after responding.
    setImmediate(async () => {
      try {
        const call = await loadCall(String(callId));
        if (!call) return;
        if (conversationId && !call.el_conversation_ids.includes(conversationId)) {
          await db.update('calls', { id: eq(call.id) }, { el_conversation_ids: [...call.el_conversation_ids, conversationId] });
        }
        const lines: TranscriptLine[] = (Array.isArray(data.transcript) ? data.transcript : [])
          .filter((t: any) => typeof t?.message === 'string' && t.message.trim())
          .map((t: any) => ({
            t: typeof t.time_in_call_secs === 'number' ? Math.round(t.time_in_call_secs) : null,
            speaker: t.role === 'agent' ? 'AI' : 'Business',
            original: t.message,
          }));
        if (call.status === 'finished') {
          // Arrived after the result was written: if that result had no words from the business, redo it.
          await refreshFinishedCall(call.id, lines);
          return;
        }
        rememberElTranscript(call.id, lines);
        if (call.status === 'ended') await runResult(call.id);
      } catch (e: any) {
        log.error('post-call processing failed', e?.message || e);
      }
    });
    return { json: { ok: true } };
  });
}
