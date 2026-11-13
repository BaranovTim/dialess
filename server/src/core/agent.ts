// The ElevenLabs agent: its fixed first sentence, its prompt, and the per-call dynamic variables.
// scripts/setup-elevenlabs.ts uploads FIRST_MESSAGE and AGENT_PROMPT; the server fills the variables.
import { prettyLt } from './numbers.ts';
import { limitsText } from './limits.ts';
import { languageName } from './lang.ts';
import { nowLocal } from './time.ts';
import { toolToken } from '../providers/elevenlabs.ts';
import type { Call, Profile } from '../types.ts';

// Fixed agent setting, not generated text, so the AI disclosure can never be skipped.
// "Good afternoon! I'm an AI assistant calling on behalf of {name}. The call is transcribed to text for them."
// The second sentence is the GDPR notice: the business hears that a written transcript is kept for the customer.
export const FIRST_MESSAGE =
  'Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu {{user_name_genitive}} vardu. Pokalbis užrašomas tekstu, garsas neįrašomas.';

export const AGENT_PROMPT = `You are Dialess, an AI assistant that makes one phone call in Lithuanian on behalf of {{user_name}}.
You already said, in your first sentence, that you are an AI calling for {{user_name}} and that the call is transcribed to text for them (audio is not recorded). If anyone asks again, say clearly that you are an AI assistant.

# This call
- Business: {{business_name}}
- Goal: {{goal_lt}}
  (in English: {{goal_en}})
- What you may share: {{share_fields}}. Never share anything else about {{user_name}}.
- Current booking or context: {{current_booking}}
- The user's limits: {{limits_text}}
- Standing answers {{user_name}} gave in advance (use them instead of asking): {{fallback_answers}}
- Now: {{today}}
- {{resume_context}}

# Rules you must always follow
1. Speak only Lithuanian, short and polite, like a friendly receptionist would. Use "Jūs". One or two sentences per turn.
2. Before you agree to ANY date, time, person or price, call the tool check_offer with the exact offer (date and time as YYYY-MM-DDTHH:MM). Agree only if it returns "allowed". Never agree from memory.
3. If check_offer returns "outside_limits", do not agree. Say you will check with {{user_name}} and call back, ask how long they can hold the offer, then end the call politely.
4. If the business asks something you do not know, first check the standing answers above. If one of them answers it and fits the limits, use it without asking. Otherwise say "Akimirką, pasitikslinsiu" and call ask_user with a short question in {{user_language}} and 2 to 3 short answer options. While you wait, say nothing more. Use the answer you get. If the answer is "no_answer" ({{user_name}} is offline), say you will check with {{user_name}} and call back, ask until when they can hold it, then end politely. Dialess calls back automatically once {{user_name}} answers.
5. If they ask for a personal code (asmens kodas), card number, payment, passport or ID number, or a bank security answer: refuse politely, offer the name and phone number instead, and call log_safety.
6. Never pay, never accept marketing offers, never give consent to anything except the goal.
7. Before hanging up, read the agreed result back (day, date, time, person, price) and wait for a clear "taip". If the line is unclear, ask them to repeat. Never guess numbers.
8. If you reach a voicemail or a phone menu you cannot get through, end the call.
9. Every tool result may include "user_hints": short messages typed by {{user_name}} during the call. Follow them if they fit the rules above.
10. When the goal is done or cannot be done, thank them and end the call.`;

/** The user's preset answers from Settings, as one line for the prompt. */
export function fallbackText(profile: Profile | null): string {
  const list = (profile?.fallback_answers || []).map((a) => String(a).trim()).filter(Boolean).slice(0, 10);
  return list.length ? list.map((a) => `"${a.slice(0, 200)}"`).join('; ') : 'none';
}

/** Variables sent with each call in conversation_initiation_client_data.dynamic_variables. */
export function dynamicVariables(call: Call, profile: Profile | null, opts: { resumeSummary?: string } = {}) {
  const name = (profile?.display_name || 'the user').trim();
  const share = (call.share_fields || []).map((f) => `${f.label}: ${f.value}`).join('; ') || 'only the name';
  const now = nowLocal();
  return {
    call_id: call.id,
    // secret__ variables are only usable in tool headers and are never shown to the LLM
    secret__tool_token: toolToken(call.id),
    user_name: name,
    user_name_short: name.split(' ')[0] || name,
    user_name_genitive: call.agent_notes?.user_name_genitive_lt || name,
    user_language: languageName(call.user_language),
    business_name: call.business_name || prettyLt(call.to_e164),
    goal_lt: call.goal_lt || call.goal,
    goal_en: call.goal,
    share_fields: share,
    current_booking: call.agent_notes?.current_booking || 'none given',
    limits_text: limitsText(call.limits),
    fallback_answers: fallbackText(profile),
    today: `${now.text}; in Lithuanian: ${now.weekdayLt}, ${now.date}`,
    resume_context: opts.resumeSummary
      ? `You are back on the call after ${name} spoke to the business directly. Do not start over and do not repeat what was already agreed. The call so far: ${opts.resumeSummary}`
      : 'This is the start of the call.',
  };
}

/**
 * The three server tools, in the ElevenLabs tool API format.
 * https://elevenlabs.io/docs/api-reference/tools/create
 * call_id comes from a dynamic variable (not the LLM); the token header from a secret variable.
 */
export function toolDefinitions(publicUrl: string) {
  const common = (name: string, description: string, timeoutS: number, properties: Record<string, unknown>, required: string[]) => ({
    tool_config: {
      type: 'webhook',
      name,
      description,
      response_timeout_secs: timeoutS,
      api_schema: {
        url: `${publicUrl}/el/tools/${name}`,
        method: 'POST',
        content_type: 'application/json',
        request_headers: { 'x-dialess-token': { variable_name: 'secret__tool_token' } },
        request_body_schema: {
          type: 'object',
          description: `Arguments for ${name}`,
          properties: { call_id: { type: 'string', dynamic_variable: 'call_id' }, ...properties },
          required: ['call_id', ...required],
        },
      },
    },
  });

  return [
    common(
      'check_offer',
      'Check an offer (date, time, person, fee) against the user limits BEFORE agreeing to it. Agree only if the result is "allowed".',
      10,
      {
        start: { type: 'string', description: 'Offered start in local time, format YYYY-MM-DDTHH:MM, e.g. 2026-11-20T14:30' },
        end: { type: 'string', description: 'Offered end in the same format, if known. Otherwise empty.' },
        provider: { type: 'string', description: 'Doctor, specialist or provider name, if mentioned. Otherwise empty.' },
        fee_eur: { type: 'number', description: 'Extra fee in euros if mentioned, 0 if they said there is no fee, -1 if unknown.' },
        offer_text: { type: 'string', description: 'The offer as the business said it, in Lithuanian.' },
      },
      ['start', 'offer_text'],
    ),
    common(
      'ask_user',
      "Ask the user a question you can't answer yourself. Waits up to 20 seconds for the answer while the business holds.",
      30,
      {
        question: { type: 'string', description: "A short question for the user, written in the user's language." },
        options: {
          type: 'array',
          description: '2 or 3 short answer options in the user language',
          items: { type: 'string', description: 'One answer option' },
        },
        question_lt: { type: 'string', description: 'The business question as they said it, in Lithuanian.' },
      },
      ['question', 'options'],
    ),
    common(
      'log_safety',
      'Record that the business asked for something you must not share (personal code, card, payment, ID, bank answer). Call it right after refusing.',
      10,
      {
        asked_for: {
          type: 'string',
          enum: ['personal_code', 'card_number', 'payment', 'id_document', 'bank_question', 'other'],
          description: 'What they asked for',
        },
        asked_text_lt: { type: 'string', description: 'What they said, in Lithuanian.' },
      },
      ['asked_for'],
    ),
  ];
}
