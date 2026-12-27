// After the call: Claude reads the transcript and writes the result (screens 10 to 13).
// Hard rules are enforced in code after Claude answers.
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
import { log } from '../log.ts';
import { claudeJson } from '../providers/claude.ts';
import type { Call, CallEvent, Offer, Outcome, ResultRow } from '../types.ts';
import { languageName } from './lang.ts';
import { fmt, limitsText, normLocal } from './limits.ts';
import { maskDeep } from './safety.ts';
import { timeZoneForNumber } from './numbers.ts';
import { nowLocal } from './time.ts';

export type TranscriptLine = { t?: number | null; speaker: string; original: string; translated?: string | null };

const SCHEMA = {
  type: 'object',
  properties: {
    outcome: {
      type: 'string',
      enum: ['done', 'needs_ok', 'unsure', 'failed'],
      description:
        'done = goal reached: a booking inside the limits, read back and confirmed with a clear yes; or, on a call that only asks or passes something on, every question clearly answered or the message delivered. needs_ok = the business offered only things outside the limits and the AI said it would check and call back. unsure = something important was not heard clearly or not confirmed. failed = goal not reached and nothing changed.',
    },
    status_line: { type: 'string', description: 'Short label, e.g. "Moved · confirmed by the clinic", "Needs your OK · call paused", "Unsure · please check", "Not done · nothing changed". User language.' },
    headline: { type: 'string', description: 'The big answer, e.g. "Friday 20 Nov, 15:15". For failed: what happened, e.g. "The clinic hung up". User language.' },
    details: {
      type: 'object',
      properties: {
        date_label: { type: 'string', description: 'e.g. "Friday 20 Nov"' },
        time: { type: 'string', description: 'e.g. "15:15"' },
        start_local: { type: 'string', description: 'YYYY-MM-DDTHH:MM if a booking was agreed, else empty' },
        provider: { type: 'string' },
        business: { type: 'string' },
        address: { type: 'string', description: 'Street address of the place, only if it was said on the call. Else empty.' },
        note: { type: 'string', description: 'One extra useful line, e.g. "Second part of your filling"' },
        answers: {
          type: 'array',
          description: 'Every question the user wanted asked, with what the business answered, exactly as said (prices, hours, names). User language. Empty if there was nothing to ask.',
          items: {
            type: 'object',
            properties: { question: { type: 'string', description: 'Short, e.g. "Price of a brake repair"' }, answer: { type: 'string', description: 'e.g. "€25". "Not answered" if they did not say.' } },
            required: ['question', 'answer'],
          },
        },
        summary: { type: 'string', description: 'Two sentences on what happened, user language.' },
      },
    },
    limit_checks: {
      type: 'array',
      description: 'One line per user limit and per must-keep condition, saying whether the result respects it and how we know.',
      items: {
        type: 'object',
        properties: { label: { type: 'string' }, ok: { type: 'boolean' }, evidence: { type: 'string' } },
        required: ['label', 'ok'],
      },
    },
    readback: {
      type: 'object',
      description: 'Did the AI read the result back and get a clear yes?',
      properties: {
        done: { type: 'boolean' },
        quote_original: { type: 'string', description: 'The business reply in the call language, e.g. "Taip, teisingai"' },
        quote_user_lang: { type: 'string' },
      },
      required: ['done'],
    },
    unsure_fields: {
      type: 'array',
      description: 'Only for unsure: each field that was not clear, with the possible values and the exact words around it.',
      items: {
        type: 'object',
        properties: {
          field: { type: 'string', description: 'e.g. "Time"' },
          options: { type: 'array', items: { type: 'string' }, description: 'e.g. ["15:15", "15:50"]' },
          evidence_original: { type: 'string' },
          evidence_user_lang: { type: 'string' },
        },
        required: ['field', 'options'],
      },
    },
    failure: {
      type: 'object',
      description: 'Only for failed.',
      properties: {
        reason: { type: 'string', enum: ['hung_up', 'no_answer', 'busy', 'wrong_number', 'phone_menu', 'voicemail', 'refused', 'other'] },
        detail: { type: 'string' },
      },
    },
    hold_until: { type: 'string', description: 'For needs_ok: until when the business holds the offer, e.g. "16:00 today". Else empty.' },
    next_steps: { type: 'array', items: { type: 'string' }, description: '0-3 short next steps for the user, user language.' },
  },
  required: ['outcome', 'status_line', 'headline', 'details', 'limit_checks', 'readback', 'unsure_fields', 'next_steps'],
};

const SYSTEM = `You write the result of a phone call that an AI assistant made for a user, in the language the business speaks.
You get the goal, the user's limits, every offer the AI checked against the limits (with the verdict from code), and the transcript.
Rules:
- A booked value counts as confirmed only if the AI read it back and the business clearly said yes. Otherwise use "unsure".
- Call type "info" or "personal": nothing is booked, so no read-back is needed. If the business clearly answered, or the message was passed on, the outcome is "done". The headline is the answer itself.
- Anything heard unclearly ([unclear], line noise, two possible numbers) goes into unsure_fields. Never guess.
- If the business offered only things outside the limits and the AI said it would call back, the outcome is "needs_ok".
- If nothing was agreed, the outcome is "failed" and say clearly that nothing changed.
- Write all user-facing text in the user's language. Short and plain.`;

export function failureResult(call: Call, reason: string, detail: string, lang = call.user_language): Omit<ResultRow, 'call_id' | 'user_id'> {
  const headlines: Record<string, string> = {
    no_answer: 'No answer',
    busy: 'The line was busy',
    hung_up: `${call.business_name || 'They'} hung up`,
    failed: "The call couldn't be connected",
    caller_blocked: 'Your number was not accepted',
    canceled: 'Call cancelled',
    wrong_number: 'Wrong number',
    other: "The call didn't work",
  };
  return {
    outcome: 'failed',
    status_line: 'Not done · nothing changed',
    headline: headlines[reason] || headlines.other!,
    details: { business: call.business_name, summary: detail, language: lang },
    limit_checks: [],
    readback: { done: false },
    offers: [],
    unsure_fields: [],
    failure: { reason, detail },
    next_steps: ['Try again in 15 minutes', 'Get a phrase card to call yourself'],
    hold_until: null,
  };
}

function transcriptText(lines: TranscriptLine[]): string {
  return lines
    .map((l) => {
      const t = l.t != null ? `[${Math.floor(l.t / 60)}:${String(l.t % 60).padStart(2, '0')}] ` : '';
      return `${t}${l.speaker}: ${l.original}${l.translated && l.translated !== l.original ? `  (${l.translated})` : ''}`;
    })
    .join('\n');
}

export function linesFromEvents(events: CallEvent[]): TranscriptLine[] {
  const name = { ai: 'AI', business: 'Business', user: 'User' } as const;
  const out: TranscriptLine[] = [];
  for (const e of events) {
    if (e.kind === 'turn') {
      out.push({ t: e.t_offset_s, speaker: name[e.speaker || 'business'], original: e.text_original || '', translated: e.text_user_lang });
    } else if (e.kind === 'question') {
      out.push({ t: e.t_offset_s, speaker: 'AI asked the user', original: e.text_user_lang || '' });
    } else if (e.kind === 'answer') {
      out.push({ t: e.t_offset_s, speaker: 'User answered', original: e.text_user_lang || '' });
    } else if (e.kind === 'shield') {
      out.push({ t: e.t_offset_s, speaker: 'Safety', original: e.text_user_lang || '' });
    } else if (e.kind === 'takeover') {
      out.push({ t: e.t_offset_s, speaker: 'System', original: e.text_user_lang || '' });
    }
  }
  return out;
}

export async function writeResult(call: Call, lines: TranscriptLine[]): Promise<ResultRow> {
  const offers = await db.select<Offer>('call_offers', { call_id: eq(call.id), order: 'created_at.asc' });

  const offerRows = offers.map((o) => ({
    offer_id: o.id,
    label: o.label || [o.start_at ? fmt(o.start_at) : null, o.provider, o.fee_eur ? `+$${o.fee_eur} fee` : null].filter(Boolean).join(' · '),
    start: o.start_at,
    provider: o.provider,
    fee_eur: o.fee_eur,
    within_limits: o.verdict === 'allowed',
  }));

  let r: Omit<ResultRow, 'call_id' | 'user_id'>;
  const businessSpoke = lines.some((l) => l.speaker === 'Business' && l.original.trim());

  if (!businessSpoke && !config.claude.apiKey) {
    r = failureResult(call, 'hung_up', 'The call ended before anything was said.');
  } else {
    const out = await claudeJson<any>({
      model: config.claude.smartModel,
      system: SYSTEM,
      toolName: 'call_result',
      toolDescription: 'Return the result of the call.',
      schema: SCHEMA,
      maxTokens: 2000,
      messages: [
        {
          role: 'user',
          content:
            `Today: ${nowLocal(new Date(), timeZoneForNumber(call.to_e164)).text}\nUser language: ${languageName(call.user_language)}\n` +
            `Business: ${call.business_name}\nGoal: ${call.goal}\nCall type: ${call.agent_notes?.kind || 'booking'}${call.agent_notes?.hold_only ? ' (only asking to hold: an offer that is held is "needs_ok", nothing is booked yet)' : ''}\nCurrent booking: ${call.agent_notes?.current_booking || 'none'}\n` +
            `Limits: ${limitsText(call.limits)}\n` +
            `Offers checked by code:\n${offers.map((o) => `- ${o.start_at ?? '?'} ${o.provider ?? ''} fee=${o.fee_eur ?? '?'} → ${o.verdict}${o.reasons.length ? ` (${o.reasons.join(' ')})` : ''}`).join('\n') || '- none'}\n` +
            `Call duration: ${call.duration_s ?? '?'} s, Twilio status: ${call.twilio_status ?? '?'}\n\n` +
            `Transcript (original call language, translation in brackets):\n${transcriptText(lines) || '(empty)'}`,
        },
      ],
    });

    r = {
      outcome: (['done', 'needs_ok', 'unsure', 'failed'].includes(out.outcome) ? out.outcome : 'unsure') as Outcome,
      status_line: String(out.status_line || ''),
      headline: String(out.headline || ''),
      details: { business: call.business_name, ...(out.details || {}), start_local: normLocal(out.details?.start_local) || '', timezone: timeZoneForNumber(call.to_e164) },
      limit_checks: Array.isArray(out.limit_checks) ? out.limit_checks : [],
      readback: out.readback && typeof out.readback === 'object' ? out.readback : { done: false },
      offers: offerRows,
      unsure_fields: Array.isArray(out.unsure_fields) ? out.unsure_fields : [],
      failure: out.outcome === 'failed' ? out.failure || { reason: 'other', detail: '' } : null,
      next_steps: Array.isArray(out.next_steps) ? out.next_steps.slice(0, 3) : [],
      hold_until: out.hold_until || null,
    };
  }

  r = enforceRules(call, r, offers);

  const row: ResultRow = maskDeep({ ...r, call_id: call.id, user_id: call.user_id });
  await db.upsert('results', row, 'call_id');
  return row;
}

/** Code-level guarantees on top of Claude's answer. Exported for tests. */
export function enforceRules(
  call: Pick<Call, 'limits'> & Partial<Pick<Call, 'agent_notes'>>,
  r: Omit<ResultRow, 'call_id' | 'user_id'>,
  offers: Pick<Offer, 'verdict' | 'start_at'>[],
): Omit<ResultRow, 'call_id' | 'user_id'> {
  if (r.outcome !== 'done') return r;
  // Calling several places at once only asks them to hold: the user still has to pick one.
  if (call.agent_notes?.hold_only) return { ...r, outcome: 'needs_ok' };
  const needsTimeCheck = (call.limits?.time_windows?.length ?? 0) > 0;
  const allowed = offers.filter((o) => o.verdict === 'allowed');

  // An agreement with no "allowed" check from code is never reported as done.
  if (needsTimeCheck && allowed.length === 0) {
    log.warn('result said done but no allowed check_offer: downgrading to unsure');
    return {
      ...r,
      outcome: 'unsure',
      status_line: 'Unsure · please check',
      unsure_fields: [...r.unsure_fields, { field: 'Limits', options: [], evidence_user_lang: 'The agreed time was never checked against your limits.' }],
    };
  }
  // An agreed start that differs from every allowed offer is also not done.
  const agreed = normLocal((r.details as any)?.start_local as string | undefined) ?? undefined;
  if (needsTimeCheck && agreed && !allowed.some((o) => normLocal(o.start_at) === agreed)) {
    return {
      ...r,
      outcome: 'unsure',
      status_line: 'Unsure · please check',
      unsure_fields: [...r.unsure_fields, { field: 'Time', options: [agreed, ...allowed.map((o) => o.start_at!).filter(Boolean)], evidence_user_lang: 'The final time differs from the time that was checked.' }],
    };
  }
  // Only asking or passing something on: nothing was agreed, so there is nothing to read back.
  const kind = call.agent_notes?.kind;
  if ((kind === 'info' || kind === 'personal') && !needsTimeCheck && !agreed) return r;
  // No read-back with a clear yes → unsure.
  if (!r.readback?.done) {
    return {
      ...r,
      outcome: 'unsure',
      status_line: 'Unsure · please check',
      unsure_fields: [...r.unsure_fields, { field: 'Confirmation', options: [], evidence_user_lang: 'The result was not read back and confirmed.' }],
    };
  }
  return r;
}
