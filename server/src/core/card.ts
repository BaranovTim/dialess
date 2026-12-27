// Before the call: Claude turns the typed request into the call card (screen 04) or a block (screen 05).
import { config } from '../config.ts';
import { claudeJson } from '../providers/claude.ts';
import type { CallKind, Clarify, Limits, ShareField } from '../types.ts';
import { languageName } from './lang.ts';
import { cleanLimits } from './limits.ts';
import { timeZoneForNumber } from './numbers.ts';
import { nowLocal } from './time.ts';

export type BlockCategory = 'payment' | 'card_or_id' | 'bank' | 'emergency' | 'marketing' | 'illegal' | 'other';

export type CallCard = {
  blocked: boolean;
  blocked_category?: BlockCategory;
  blocked_reason?: string; // shown to the user, in their language
  alternatives?: string[]; // "I can do this instead" (screen 05), in their language
  business_name: string;
  goal: string; // user's language
  goal_lt: string;
  opening_lt: string;
  share_fields: ShareField[];
  limits: Limits;
  user_name_genitive_lt: string;
  current_booking: string;
  missing_info: string[]; // questions to ask the user before calling, if any
  clarify: Clarify[]; // the same questions with tap-able answers
  kind: CallKind;
  title?: string; // short chat title in the user's language
};

const SCHEMA = {
  type: 'object',
  properties: {
    blocked: { type: 'boolean', description: 'true if Dialess must not make this call' },
    blocked_category: {
      type: 'string',
      enum: ['payment', 'card_or_id', 'bank', 'emergency', 'marketing', 'illegal', 'other'],
    },
    blocked_reason: { type: 'string', description: "One or two plain sentences for the user, in the user's language. Empty if not blocked." },
    alternatives: {
      type: 'array',
      items: { type: 'string' },
      description: "If blocked: 1-3 safe calls Dialess could make instead, in the user's language (e.g. ask how much is owed and how to pay online).",
    },
    kind: {
      type: 'string',
      enum: ['booking', 'info', 'personal'],
      description: 'booking = something gets agreed, changed or cancelled. info = only questions to ask (price, opening hours, availability). personal = a chat, a greeting or a message to pass on.',
    },
    title: {
      type: 'string',
      description: "A short chat title (2-5 words) in the user's language that says who and what, e.g. \"Dentist: move to Friday\", \"Pizza for 2 tonight\", \"Chat with grandma\". No quotes, no full stop.",
    },
    business_name: { type: 'string', description: 'Who is being called, as best as can be told from the request. e.g. "Baltic Smile Dental". Empty if unknown.' },
    goal: { type: 'string', description: "The goal in one sentence, in the user's language, with exact days and dates, e.g. \"Move appointment from Wed 18 Nov, 10:00 to Friday 20 Nov afternoon\"." },
    goal_lt: { type: 'string', description: 'The same goal in the call language given below, natural and polite, for the voice agent.' },
    opening_lt: {
      type: 'string',
      description:
        'What the AI says right after it has introduced itself, in the call language: one or two short spoken sentences that state the request and end with a question, e.g. "I would like to book a haircut for tomorrow, Saturday 14 November, at 15:00. Do you have a free slot?". No greeting, no "I am calling on behalf of" (that was already said). Do not mention limits like fees.',
    },
    share_fields: {
      type: 'array',
      description: 'The only facts the agent may share on the call. Usually the user name and the current booking. Never card, ID, personal code or bank details.',
      items: {
        type: 'object',
        properties: { label: { type: 'string' }, value: { type: 'string' } },
        required: ['label', 'value'],
      },
    },
    limits: {
      type: 'object',
      properties: {
        time_windows: {
          type: 'array',
          description: 'Allowed times as time ranges in the local time of the place being called (the time zone given with "Today"). "Friday afternoon" = that Friday 13:00-17:00, "morning" = 08:00-12:00, "evening" = 17:00-20:00, a whole day = 08:00-20:00. Resolve relative days from today. Empty array if the request sets no time.',
          items: {
            type: 'object',
            properties: {
              from: { type: 'string', description: 'YYYY-MM-DDTHH:MM' },
              to: { type: 'string', description: 'YYYY-MM-DDTHH:MM' },
            },
            required: ['from', 'to'],
          },
        },
        max_extra_fee_eur: { type: 'number', description: 'Most the user accepts in extra fees, in US dollars (convert if they named another currency). "no extra fees" = 0. Use the default given if the request says nothing.' },
        other_provider_ok: { type: 'boolean', description: 'true if another doctor/provider is fine (e.g. "any dentist is fine").' },
        current_provider: { type: 'string', description: 'Current doctor/provider if named, else empty.' },
        must_keep: {
          type: 'array',
          items: { type: 'string' },
          description: 'Conditions to protect, e.g. "cancel the Wednesday 10:00 booking only if a new slot is booked".',
        },
      },
      required: ['time_windows', 'max_extra_fee_eur', 'other_provider_ok', 'must_keep'],
    },
    user_name_genitive_lt: { type: 'string', description: 'The user\'s name in the Lithuanian genitive case for "skambinu ... vardu", e.g. "Amaros Okafor", "Jono Petraičio". Foreign surnames usually stay unchanged.' },
    current_booking: { type: 'string', description: 'The existing booking or account reference, if any, in English. Empty if none.' },
    missing_info: {
      type: 'array',
      description:
        "Short questions to ask the user BEFORE calling, when the call can't go well without the answer: no day or time window for a booking, no party size for a restaurant, no service for a salon, no budget when price matters. At most 3, most important first. In the user's language. Empty when the request is clear enough.",
      items: {
        type: 'object',
        properties: {
          question: { type: 'string', description: 'e.g. "What time should the table be?"' },
          options: { type: 'array', items: { type: 'string' }, description: '2-4 short likely answers the user can tap, e.g. ["18:00–19:00", "19:00–20:30", "Any time in the evening"]' },
        },
        required: ['question', 'options'],
      },
    },
  },
  required: ['blocked', 'kind', 'title', 'business_name', 'goal', 'goal_lt', 'opening_lt', 'share_fields', 'limits', 'user_name_genitive_lt', 'current_booking', 'missing_info'],
};

const SYSTEM = `You prepare phone calls for Dialess, an app where an AI voice agent calls businesses, offices or people on behalf of the user, in the language they speak (the call language).
Turn the user's request into a call card.

Any legitimate reason to call is fine, big or small. That includes personal calls: to chat, catch up, say hello, check in on someone, wish happy birthday, thank someone or pass on a message. Never block or refuse a call because it seems unimportant or is "just to talk". For such a call, write a warm, friendly goal (e.g. "Have a friendly chat with Anna on my behalf, ask how she is doing and tell her I said hi"), share only the user's name, keep limits open (no time windows, fee 0) and do not ask clarifying questions unless something is truly needed. Be precise with dates: resolve "Friday", "tomorrow", "next week" from today's date.

Block the request (blocked=true) if the call would need any of these:
- paying, or reading out card numbers, bank details or IBAN (payment / card_or_id)
- personal code (asmens kodas), passport or ID numbers (card_or_id)
- answering bank security questions or calling a bank about access (bank)
- emergency services: 112, police, ambulance, fire (emergency) — tell them to call 112 themselves
- marketing, sales or mass calls (marketing)
- anything deceptive, harassing or illegal (illegal)
Only these reasons block a call. "other" is for a request that clearly can't be done by phone, never for a call that is personal or casual.
When blocked, still offer safe alternatives Dialess can do (e.g. ask how much is owed and how to pay online; ask them to email the invoice).

If the request misses something the business will surely ask (when, how many people, which service, budget), put a short question in missing_info instead of guessing, and leave that limit open. Do not ask about things the user clearly does not care about.

Stay faithful to the request. Every question the user wants asked and every message they want passed on must be in goal, goal_lt and opening_lt, with the same meaning, none dropped or merged away. Add nothing the user did not ask for: no invented messages, greetings, regards, memories, feelings or facts (e.g. never "X remembers you" unless the user wrote it).

Share as little as possible: the user's name, and the existing booking details if relevant. Phone number only if needed to find a booking.
Write user-facing text in the user's language. Write goal_lt in natural, polite words in the call language.`;

export async function draftCard(input: {
  requestText: string;
  toNumber: string;
  userName: string;
  userLanguage: string;
  callLanguage?: string;
  defaultMaxFee: number;
  businessHint?: string;
  /** The number in E.164: its country gives the local time. */
  to?: string;
  /** One of several places called at once: ask to hold instead of booking. */
  holdOnly?: boolean;
}): Promise<CallCard> {
  const now = nowLocal(new Date(), timeZoneForNumber(input.to));
  if (!config.claude.apiKey) return demoCard(input);

  const out = await claudeJson<any>({
    model: config.claude.fastModel,
    system: SYSTEM,
    toolName: 'call_card',
    toolDescription: 'Return the call card for this request.',
    schema: SCHEMA,
    maxTokens: 1500,
    messages: [
      {
        role: 'user',
        content:
          `Today: ${now.text}\n` +
          `User name: ${input.userName}\n` +
          `User language: ${languageName(input.userLanguage)}\n` +
          `Call language: ${languageName(input.callLanguage || 'lt')}\n` +
          `Default max extra fee (USD): ${input.defaultMaxFee}\n` +
          `Number to call: ${input.toNumber}${input.businessHint ? ` (${input.businessHint})` : ''}\n` +
          (input.holdOnly ? 'Several places get this same call and the user picks one later: in goal_lt and opening_lt ask what is free and whether they can hold it for 30 minutes. Do not ask to book.\n' : '') +
          `Request:\n"""${input.requestText}"""`,
      },
    ],
  });

  return {
    blocked: !!out.blocked,
    blocked_category: out.blocked_category,
    blocked_reason: out.blocked_reason || undefined,
    alternatives: Array.isArray(out.alternatives) ? out.alternatives.slice(0, 3) : [],
    kind: ['info', 'personal'].includes(out.kind) ? out.kind : 'booking',
    business_name: String(out.business_name || input.businessHint || '').slice(0, 120),
    goal: String(out.goal || '').slice(0, 500),
    goal_lt: String(out.goal_lt || '').slice(0, 500),
    opening_lt: String(out.opening_lt || '').slice(0, 400),
    share_fields: Array.isArray(out.share_fields)
      ? out.share_fields
          .filter((f: any) => f && typeof f.label === 'string' && typeof f.value === 'string')
          .map((f: any) => ({ label: f.label.slice(0, 60), value: f.value.slice(0, 200) }))
          .slice(0, 6)
      : [],
    limits: cleanLimits(out.limits, input.defaultMaxFee),
    user_name_genitive_lt: String(out.user_name_genitive_lt || input.userName).slice(0, 120),
    current_booking: String(out.current_booking || '').slice(0, 300),
    ...clarifyFrom(out.missing_info),
    title: String(out.title || '').replace(/["«»“”.]+$/g, '').trim().slice(0, 60),
  };
}

/** Accepts the questions as objects (current schema) or plain strings (older answers). */
export function clarifyFrom(raw: unknown): { missing_info: string[]; clarify: Clarify[] } {
  const list = (Array.isArray(raw) ? raw : [])
    .map((x: any): Clarify | null => {
      if (typeof x === 'string') return x.trim() ? { question: x.trim().slice(0, 200), options: [] } : null;
      if (!x || typeof x.question !== 'string' || !x.question.trim()) return null;
      const options = Array.isArray(x.options) ? x.options.filter((o: unknown) => typeof o === 'string' && o.trim()).map((o: string) => o.slice(0, 60)).slice(0, 4) : [];
      return { question: x.question.trim().slice(0, 200), options };
    })
    .filter((x): x is Clarify => !!x)
    .slice(0, 3);
  return { missing_info: list.map((c) => c.question), clarify: list };
}

/** Without a Claude key (simulation only): the dentist demo card, so the app can be built offline. */
function demoCard(input: { requestText: string; userName: string; defaultMaxFee: number; businessHint?: string }): CallCard {
  const t = input.requestText.toLowerCase();
  if (/\b(card|bank|112|ambulance|police)\b|\bpay (my|the|a|for|with)\b/.test(t)) {
    return {
      blocked: true,
      blocked_category: /112|ambulance|police/.test(t) ? 'emergency' : 'payment',
      blocked_reason: 'Paying over the phone needs card details, and I never share those.',
      alternatives: ['Ask how much you owe and how you can pay online', 'Ask them to send the invoice to your email'],
      kind: 'booking',
      business_name: input.businessHint || '',
      goal: '',
      goal_lt: '',
      opening_lt: '',
      share_fields: [],
      limits: cleanLimits({}, input.defaultMaxFee),
      user_name_genitive_lt: input.userName,
      current_booking: '',
      missing_info: [],
      clarify: [],
    };
  }
  return {
    blocked: false,
    kind: 'booking',
    business_name: input.businessHint || 'Baltic Smile Dental',
    goal: 'Move appointment from Wed 18 Nov, 10:00 to Friday 20 Nov afternoon',
    goal_lt: 'Perkelti vizitą iš trečiadienio, lapkričio 18 d., 10:00 į penktadienį, lapkričio 20 d., po pietų',
    opening_lt: 'Norėčiau perkelti vizitą iš trečiadienio, lapkričio 18 d., 10:00 į penktadienį, lapkričio 20 d., po pietų. Ar turite laisvo laiko?',
    share_fields: [
      { label: 'Name', value: input.userName },
      { label: 'Current booking', value: 'Wed 18 Nov, 10:00' },
    ],
    limits: cleanLimits(
      {
        time_windows: [{ from: '2026-11-20T13:00', to: '2026-11-20T17:00' }],
        max_extra_fee_eur: 0,
        other_provider_ok: true,
        must_keep: ['Cancel the Wednesday 10:00 booking only if a new slot is booked'],
      },
      0,
    ),
    user_name_genitive_lt: input.userName,
    current_booking: 'Wed 18 Nov, 10:00',
    missing_info: [],
    clarify: [],
    title: 'Dentist: move to Friday',
  };
}
