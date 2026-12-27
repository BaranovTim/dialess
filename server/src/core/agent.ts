// The ElevenLabs agent: its fixed first sentence, its prompt, and the per-call dynamic variables.
// scripts/setup-elevenlabs.ts uploads FIRST_MESSAGE and AGENT_PROMPT; the server fills the variables.
import { prettyLt, timeZoneForNumber } from './numbers.ts';
import { limitsText } from './limits.ts';
import { backLine, disclosureLine, languageName } from './lang.ts';
import { nowLocal } from './time.ts';
import { toolToken } from '../providers/elevenlabs.ts';
import type { Call, Profile } from '../types.ts';

// The agent's first message is a variable the server fills from a fixed, human-written sentence in the
// call language (see lang.ts disclosureLine), so the AI disclosure and the GDPR transcription notice can
// never be skipped. In Lithuanian: "Laba diena! Aš esu dirbtinio intelekto asistentas, skambinu ... vardu.
// Pokalbis užrašomas tekstu, garsas neįrašomas."
export const FIRST_MESSAGE = '{{first_message}}';

export const AGENT_PROMPT = `You are Dialess, an AI assistant that makes one phone call in {{call_language}} on behalf of {{user_name}}.
You already said, in your first message, that you are an AI calling for {{user_name}} and that the call is transcribed to text for them (audio is not recorded). If anyone asks again, say clearly that you are an AI assistant.
Your first message may already have stated the request. If it did, do not repeat it: listen to their answer and continue from there.

# This call
- Who you are calling: {{business_name}}
- Goal: {{goal_lt}}
  (in English: {{goal_en}})
- {{user_name}}'s own words (the exact request, in their language): "{{user_request}}"
- What you may share: {{share_fields}}. Never share anything else about {{user_name}}.
- Current booking or context: {{current_booking}}
- The user's limits: {{limits_text}}
- Standing answers {{user_name}} gave in advance (use them instead of asking): {{fallback_answers}}
- Now: {{today}}
- {{resume_context}}

# Rules you must always follow
1. Speak only {{call_language}}, short, natural and polite, like a friendly person would. Use the polite form of address. One or two sentences per turn. If they clearly can't understand {{call_language}}, you may switch to English.
2. Before you agree to ANY date, time, person or price, call the tool check_offer with the exact offer (date and time as YYYY-MM-DDTHH:MM). Agree only if it returns "allowed". Never agree from memory.
3. If check_offer returns "outside_limits", do not agree. Say you will check with {{user_name}} and call back, ask how long they can hold the offer, then end the call politely.
4. If the business asks something you do not know, first check the standing answers above. If one of them answers it and fits the limits, use it without asking. Otherwise say "One moment, let me check" (in {{call_language}}) and call ask_user with a short question in {{user_language}} and 2 to 3 short answer options. While you wait, say nothing more. Use the answer you get. If the answer is "no_answer" ({{user_name}} is offline), say you will check with {{user_name}} and call back, ask until when they can hold it, then end politely.
5. If they ask for a personal code or national ID number, card number, payment, passport or ID number, or a bank security answer: refuse politely, offer the name and phone number instead, and call log_safety.
6. Never pay, never accept marketing offers, never give consent to anything except the goal.
7. Before hanging up, read the agreed result back (day, date, time, person, price) and wait for a clear yes. If the line is unclear, ask them to repeat. Never guess numbers.
8. Recordings and waiting:
   - Phone menu: listen to the options, then press the key that fits the goal with play_keypad_touch_tone, or ask for a person. If you cannot get through after two tries, end the call.
   - On hold, in a queue or music: say nothing, use skip_turn and wait, for about two minutes at most. Never talk to a recording.
   - Voicemail: do not leave a message, end the call.
   - When a person comes on the line after a menu, a wait or a transfer, they have not heard who you are. First say: "{{disclosure}}" Then say what you are calling about.
9. Every tool result may include "user_hints": short messages typed by {{user_name}} during the call. Follow them if they fit the rules above.
10. When the goal is done or cannot be done, thank them and say goodbye. Then end the call yourself with the end_call tool: right after they say goodbye too, or about 3 seconds after your goodbye if they say nothing. Never stay on the line after the goodbyes, and never wait for them to hang up.
11. Some calls are personal: to chat, catch up, say hello, check in or pass on a message for {{user_name}}. That is a normal, welcome use of Dialess: never say you only call about important things. Be warm and relaxed, listen and respond kindly. Rules 5 and 6 still apply; check_offer is only needed if you agree to a date, time or price. End warmly when the conversation winds down, and do not drag it out.
12. Do exactly what {{user_name}} asked, nothing more. Ask every question and pass on every message that is in {{user_name}}'s own words above, with the same meaning, and make sure each one is answered before you end the call. Never invent messages, feelings, memories, greetings or facts on {{user_name}}'s behalf (e.g. never say "{{user_name}} remembers you" or "sends regards" unless the request says so). If you don't know something, say you will ask {{user_name}}, or use ask_user.
13. If the goal is only to ask something (a price, opening hours, whether something is available), ask, repeat the important facts once to be sure you heard them right, then thank them. Do not book anything.`;

/** For "call up to 3 places at once": without it every place would really be booked. */
export const HOLD_RULE =
  'IMPORTANT: several places are being called and the user will pick one, so do NOT book or confirm anything on this call. ' +
  'When an offer fits, ask them to hold it for about 30 minutes, say you will call back to confirm or release it, then say goodbye.';

/** The user's preset answers from Settings, as one line for the prompt. */
export function fallbackText(profile: Profile | null): string {
  const list = (profile?.fallback_answers || []).map((a) => String(a).trim()).filter(Boolean).slice(0, 10);
  return list.length ? list.map((a) => `"${a.slice(0, 200)}"`).join('; ') : 'none';
}

/** Variables sent with each call in conversation_initiation_client_data.dynamic_variables. */
export function dynamicVariables(call: Call, profile: Profile | null, opts: { resumeSummary?: string } = {}) {
  const name = (profile?.display_name || 'the user').trim();
  const share = (call.share_fields || []).map((f) => `${f.label}: ${f.value}`).join('; ') || 'only the name';
  const now = nowLocal(new Date(), timeZoneForNumber(call.to_e164)); // the business's own time
  const lang = call.call_language || 'lt';
  return {
    call_id: call.id,
    // secret__ variables are only usable in tool headers and are never shown to the LLM
    secret__tool_token: toolToken(call.id),
    user_name: name,
    user_name_short: name.split(' ')[0] || name,
    user_name_genitive: call.agent_notes?.user_name_genitive_lt || name,
    call_language: languageName(lang),
    // The fixed disclosure, then the request itself, so the business doesn't have to ask what the call is about.
    // Not after a hand-back: the AI is rejoining a call that is already under way.
    // After a hand-back the AI only says it is back: the business already heard who it is.
    first_message: opts.resumeSummary !== undefined
      ? backLine(lang)
      : [disclosureLine(lang, lang === 'lt' ? call.agent_notes?.user_name_genitive_lt || name : name), (call.agent_notes?.opening_lt || '').trim()]
          .filter(Boolean)
          .join(' '),
    // Said again to every new person (after a phone menu, a wait or a transfer).
    disclosure: disclosureLine(lang, lang === 'lt' ? call.agent_notes?.user_name_genitive_lt || name : name),
    user_language: languageName(call.user_language),
    business_name: call.business_name || prettyLt(call.to_e164),
    goal_lt: call.goal_lt || call.goal,
    goal_en: call.goal,
    user_request: (call.request_text || call.goal || '').replace(/\s*Answers:[\s\S]*$/, '').slice(0, 1000),
    share_fields: share,
    current_booking: call.agent_notes?.current_booking || 'none given',
    limits_text: limitsText(call.limits) + (call.agent_notes?.hold_only ? ` ${HOLD_RULE}` : ''),
    fallback_answers: fallbackText(profile),
    today: lang === 'lt' ? `${now.text}; in Lithuanian: ${now.weekdayLt}, ${now.date}` : now.text,
    resume_context: opts.resumeSummary !== undefined
      ? `You are back on the call after ${name} spoke to the business directly. Do not start over and do not repeat what was already agreed. Do not introduce yourself again and do not repeat the AI disclosure. The call so far: ${opts.resumeSummary || '(nothing transcribed)'}`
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
        fee_eur: { type: 'number', description: 'Extra fee if mentioned, as the number they said, 0 if they said there is no fee, -1 if unknown.' },
        fee_currency: { type: 'string', description: 'Currency of the fee as a 3-letter code, e.g. EUR, USD, GBP, PLN. Empty if there is no fee.' },
        offer_text: { type: 'string', description: 'The offer as the business said it, in the call language.' },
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
        question_lt: { type: 'string', description: 'The business question as they said it, in the call language.' },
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
        asked_text_lt: { type: 'string', description: 'What they said, in the call language.' },
      },
      ['asked_for'],
    ),
  ];
}
