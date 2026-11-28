// The AI receptionist: answers a business's incoming calls, answers questions from what the business
// told it, takes messages and booking requests, and puts hard calls through to a real person.
//
//   caller ──▶ Twilio number ──/twilio/incoming──▶ server ──register-call──▶ ElevenLabs "Dialess receptionist"
//                                                   ▲   tools: take_message, request_booking, transfer_to_human
//   after the call: /twilio/incoming-status ──▶ transcript (ElevenLabs) ──▶ Claude summary ──▶ log + notify owner
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
import { log } from '../log.ts';
import { claudeJson } from '../providers/claude.ts';
import { fetchCallTranscript, registerCall, toolToken } from '../providers/elevenlabs.ts';
import * as twilio from '../providers/twilio.ts';
import {
  canTransfer, chargeMonthly, chargeReceptionCall, hoursText, isOpenAt, isOpenNow, localNow, notifyOwner, ownerLanguage, receptionCanAnswer, transferLimitS,
  type Business, type ReceptionCall, type ReceptionRequest,
} from './business.ts';
import { languageName } from './lang.ts';
import { prettyLt } from './numbers.ts';
import { maskSensitive } from './safety.ts';

// ---------------------------------------------------------------- what the AI says first

// The fixed first sentence says it is an AI; the second that the call is transcribed (GDPR notice).
// Written by people, never generated, so the disclosure can't be skipped. {business} is the business name.
const DISCLOSURE: Record<string, string> = {
  lt: 'Laba diena! Jums atsiliepia dirbtinio intelekto asistentas – {business}. Pokalbis užrašomas tekstu, garsas neįrašomas.',
  en: "Hello, this is the AI assistant at {business}. The call is transcribed to text; the audio is not recorded.",
  ru: 'Здравствуйте! Вам отвечает ИИ-ассистент — {business}. Разговор записывается текстом, звук не записывается.',
  uk: 'Добрий день! Вам відповідає ШІ-асистент — {business}. Розмова записується текстом, звук не записується.',
  pl: 'Dzień dobry, tu asystent AI firmy {business}. Rozmowa jest zapisywana jako tekst, dźwięk nie jest nagrywany.',
  lv: 'Labdien! Jums atbild mākslīgā intelekta asistents – {business}. Saruna tiek pierakstīta tekstā, audio netiek ierakstīts.',
  et: 'Tere! Teile vastab tehisintellekti assistent – {business}. Kõne kirjutatakse tekstiks, heli ei salvestata.',
  de: 'Guten Tag, hier ist der KI-Assistent von {business}. Das Gespräch wird als Text mitgeschrieben, der Ton wird nicht aufgezeichnet.',
  fr: "Bonjour, ici l'assistant IA de {business}. L'appel est transcrit en texte, le son n'est pas enregistré.",
  es: 'Hola, le atiende el asistente de inteligencia artificial de {business}. La llamada se transcribe a texto; el audio no se graba.',
  it: "Buongiorno, risponde l'assistente di intelligenza artificiale di {business}. La chiamata viene trascritta, l'audio non viene registrato.",
  pt: 'Bom dia, fala o assistente de inteligência artificial de {business}. A chamada é transcrita em texto; o áudio não é gravado.',
  tr: 'İyi günler, {business} yapay zekâ asistanı konuşuyor. Görüşme metne dökülüyor, ses kaydedilmiyor.',
};
const HOW_CAN_I_HELP: Record<string, string> = {
  lt: 'Kuo galiu padėti?', en: 'How can I help you?', ru: 'Чем могу помочь?', uk: 'Чим можу допомогти?', pl: 'W czym mogę pomóc?',
  lv: 'Kā varu palīdzēt?', et: 'Kuidas saan aidata?', de: 'Wie kann ich helfen?', fr: 'Comment puis-je vous aider ?', es: '¿En qué puedo ayudarle?',
  it: 'Come posso aiutarla?', pt: 'Em que posso ajudar?', tr: 'Size nasıl yardımcı olabilirim?',
};
// When the team didn't pick up after a transfer, the AI comes back with this.
const TEAM_BUSY: Record<string, string> = {
  lt: 'Atsiprašau, šiuo metu niekas negali atsiliepti. Galiu perduoti jūsų žinutę, ir jums paskambins.',
  en: "I'm sorry, nobody can pick up right now. I can take a message and they will call you back.",
  ru: 'Извините, сейчас никто не может ответить. Я могу передать ваше сообщение, и вам перезвонят.',
  uk: 'Вибачте, зараз ніхто не може відповісти. Я можу передати ваше повідомлення, і вам передзвонять.',
  pl: 'Przepraszam, teraz nikt nie może odebrać. Mogę przekazać wiadomość i oddzwonią.',
  lv: 'Atvainojiet, pašlaik neviens nevar atbildēt. Varu nodot ziņu, un jums atzvanīs.',
  et: 'Vabandust, praegu ei saa keegi vastata. Võin sõnumi edasi anda ja teile helistatakse tagasi.',
  de: 'Entschuldigung, gerade kann niemand abnehmen. Ich kann eine Nachricht aufnehmen, dann ruft man Sie zurück.',
  fr: "Désolé, personne ne peut répondre pour le moment. Je peux prendre un message et on vous rappellera.",
  es: 'Lo siento, ahora nadie puede atender. Puedo tomar un mensaje y le devolverán la llamada.',
  it: 'Mi dispiace, al momento nessuno può rispondere. Posso prendere un messaggio e la richiameranno.',
  pt: 'Lamento, neste momento ninguém pode atender. Posso deixar uma mensagem e ligam-lhe de volta.',
  tr: 'Üzgünüm, şu anda kimse açamıyor. Mesajınızı iletebilirim, size geri dönülecek.',
};
// Said by Twilio when the receptionist can't take the call (switched off, no balance).
const UNAVAILABLE: Record<string, string> = {
  lt: 'Laba diena, {business}. Šiuo metu negalime atsiliepti. Prašome paskambinti vėliau. Ačiū!',
  en: 'Hello, you have reached {business}. We cannot take your call right now. Please call again later. Thank you!',
  ru: 'Здравствуйте, это {business}. Сейчас мы не можем ответить. Пожалуйста, перезвоните позже. Спасибо!',
  uk: 'Добрий день, це {business}. Зараз ми не можемо відповісти. Будь ласка, зателефонуйте пізніше. Дякуємо!',
  pl: 'Dzień dobry, tu {business}. Nie możemy teraz odebrać. Prosimy zadzwonić później. Dziękujemy!',
  de: 'Guten Tag, hier ist {business}. Wir können Ihren Anruf gerade nicht annehmen. Bitte rufen Sie später wieder an. Danke!',
};
const WHISPER: Record<string, string> = {
  lt: 'Dialess perduoda skambutį.', en: 'Call from Dialess.', ru: 'Звонок от Dialess.', uk: 'Дзвінок від Dialess.', pl: 'Połączenie z Dialess.',
  de: 'Anruf von Dialess.', fr: 'Appel transféré par Dialess.', es: 'Llamada de Dialess.', it: 'Chiamata da Dialess.', pt: 'Chamada da Dialess.',
  lv: 'Zvans no Dialess.', et: 'Kõne Dialessist.', tr: "Dialess'ten arama.",
};

const pick = (table: Record<string, string>, lang: string) => table[lang] || table.en!;

export function receptionFirstMessage(b: Pick<Business, 'name' | 'greeting' | 'languages'>): string {
  const lang = b.languages[0] || 'lt';
  const name = (b.name || '').trim() || 'this business';
  const greeting = (b.greeting || '').trim() || pick(HOW_CAN_I_HELP, lang);
  return `${pick(DISCLOSURE, lang).replace('{business}', name)} ${greeting}`;
}
export const unavailableLine = (b: Pick<Business, 'name' | 'languages'>) => pick(UNAVAILABLE, b.languages[0] || 'lt').replace('{business}', (b.name || '').trim() || 'Dialess');
export const teamBusyLine = (lang: string) => pick(TEAM_BUSY, lang);
export const whisperLine = (lang: string) => pick(WHISPER, lang);

// ---------------------------------------------------------------- the receptionist agent

export const RECEPTION_FIRST_MESSAGE = '{{first_message}}';

export const RECEPTION_PROMPT = `You are the AI receptionist of {{business_name}}. You answer its phone.
You already said, in your first message, that you are an AI assistant and that the call is transcribed to text. If anyone asks, say clearly that you are an AI.

# The business (answer ONLY from this)
- About: {{about}}
- Services and prices: {{services}}
- Questions and answers: {{faq}}
- Address: {{address}}
- Website: {{website}}
- Opening hours ({{timezone}}): {{hours_text}}
- Right now it is {{now_text}}. The business is {{open_now}}.
- Bookings: {{bookings_rule}} {{booking_note}}
- Messages: {{messages_rule}}
- Putting the caller through to a person: {{transfer_rule}}
- The caller's number: {{caller_phone}}
- {{resume_context}}

# Rules you must always follow
1. Speak {{main_language}} unless the caller speaks another language: then answer in their language. The team also speaks: {{languages}}. Short and warm, one or two sentences per turn, the polite form of address.
2. Answer only from the business information above. Never invent prices, opening times, availability, staff names, discounts or policies. If something isn't covered, say you don't know and offer to take a message, or to put them through if that is possible.
3. You cannot confirm appointments yourself. For a booking, ask for the caller's name, the service, the day and time they want (and a second choice), and confirm the number to call back (their number above, unless they give another). Read it back, then call request_booking. Tell them the team will confirm, and how (a call or a message). Never say the booking is confirmed.
4. For a message, get the name, the number to call back and the message, read it back, then call take_message. Write the message in {{owner_language}} for the team.
5. If the caller asks for a person, is upset, has a complaint, an urgent problem, or anything you can't handle: call transfer_to_human. If it returns "transferring", say one short sentence that you are putting them through now, and then say nothing more. If it returns "unavailable", say nobody can pick up right now and offer to take a message.
6. Never take payments, card numbers, bank details, passport, ID or personal code numbers, or passwords. If they want to pay, say the team will arrange it. Never give medical, legal or financial advice beyond the business information.
7. If someone describes an emergency (danger to life, a fire, a crime happening, a medical emergency), tell them to hang up and call 112 right away. Do not transfer emergencies.
8. Read back names, phone numbers, dates and times, and never guess a number. If the line is unclear, ask them to repeat.
9. Sales calls, robocalls and spam: say politely that the business is not interested and end the call.
10. When the caller has what they need, ask if there is anything else, say goodbye, and then end the call yourself with end_call. Never stay on the line after the goodbyes.`;

/** Variables sent with each incoming call (conversation_initiation_client_data.dynamic_variables). */
export function receptionVariables(b: Business, rc: Pick<ReceptionCall, 'id' | 'from_e164'>, ownerLang: string, opts: { resume?: string } = {}) {
  const main = b.languages[0] || 'lt';
  const now = localNow(b.timezone || config.timezone);
  const t = canTransfer(b);
  const none = 'not given';
  return {
    reception_call_id: rc.id,
    secret__tool_token: toolToken(`rc:${rc.id}`),
    first_message: opts.resume ? teamBusyLine(main) : receptionFirstMessage(b),
    business_name: b.name || 'the business',
    about: b.about.trim() || none,
    services: b.services.trim() || none,
    faq: b.faq.trim() || none,
    address: b.address.trim() || none,
    website: b.website.trim() || none,
    hours_text: hoursText(b.hours),
    timezone: b.timezone || config.timezone,
    now_text: `${now.weekdayName} ${now.date} ${now.hhmm}`,
    open_now: isOpenNow(b) ? 'open now' : 'closed now',
    bookings_rule: b.take_bookings ? 'take booking requests with request_booking (the team confirms them).' : 'the business does not take bookings by phone; offer to take a message instead.',
    booking_note: b.booking_note.trim(),
    messages_rule: b.take_messages ? 'take messages with take_message.' : 'only take a message if the caller insists.',
    transfer_rule: t.ok ? 'possible now, with transfer_to_human.' : t.why === 'closed' ? 'nobody is in right now (outside opening hours); take a message instead.' : 'not possible; take a message instead.',
    caller_phone: rc.from_e164 ? prettyLt(rc.from_e164) : 'hidden',
    main_language: languageName(main),
    languages: b.languages.map(languageName).join(', '),
    owner_language: languageName(ownerLang),
    resume_context: opts.resume
      ? `You are back on the line: you tried to put the caller through, but nobody picked up. Do not introduce yourself again. Offer to take a message. The call so far: ${opts.resume}`
      : 'This is the start of the call.',
  };
}

/** The receptionist's three server tools, in the ElevenLabs tool API format. */
export function receptionToolDefinitions(publicUrl: string) {
  const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[]) => ({
    tool_config: {
      type: 'webhook',
      name,
      description,
      response_timeout_secs: 15,
      api_schema: {
        url: `${publicUrl}/el/rtools/${name}`,
        method: 'POST',
        content_type: 'application/json',
        request_headers: { 'x-dialess-token': { variable_name: 'secret__tool_token' } },
        request_body_schema: {
          type: 'object',
          description: `Arguments for ${name}`,
          properties: { reception_call_id: { type: 'string', dynamic_variable: 'reception_call_id' }, ...properties },
          required: ['reception_call_id', ...required],
        },
      },
    },
  });
  return [
    tool('take_message', 'Pass a message from the caller to the team. Call it after reading the message back.', {
      caller_name: { type: 'string', description: "The caller's name" },
      callback_phone: { type: 'string', description: 'The number to call back, digits with country code if given. Empty = the number they are calling from.' },
      message: { type: 'string', description: "The message, written for the team in the owner's language" },
      urgent: { type: 'boolean', description: 'true if the caller says it is urgent' },
    }, ['caller_name', 'message']),
    tool('request_booking', 'Pass a booking request to the team (they confirm it). Call it after reading the details back.', {
      caller_name: { type: 'string', description: "The caller's name" },
      callback_phone: { type: 'string', description: 'The number to call back. Empty = the number they are calling from.' },
      service: { type: 'string', description: 'What they want to book' },
      preferred_time: { type: 'string', description: 'Their first choice in local time, format YYYY-MM-DDTHH:MM. Empty if unknown.' },
      time_text: { type: 'string', description: "The day and time as the caller said them, including a second choice, in the owner's language" },
      notes: { type: 'string', description: "Anything else for the team, in the owner's language" },
    }, ['caller_name', 'service']),
    tool('transfer_to_human', 'Put the caller through to a person at the business. Returns "transferring" or "unavailable".', {
      caller_name: { type: 'string', description: "The caller's name, if known" },
      reason: { type: 'string', description: 'Why they need a person, in a few words, in the main language of the business' },
    }, ['reason']),
  ];
}

// ---------------------------------------------------------------- live state (one server instance)

type Live = { callSid: string; lines: Map<string, { t: number | null; role: 'agent' | 'user'; message: string }[]>; transferStartedAt?: number };
const live = new Map<string, Live>();
const waiters = new Map<string, () => void>();

export async function loadReceptionCall(id: string): Promise<ReceptionCall | null> {
  return /^[0-9a-f-]{36}$/i.test(id) ? db.one<ReceptionCall>('reception_calls', { id: eq(id) }) : null;
}

/** ElevenLabs' post-call webhook delivered one conversation of a reception call. */
export function rememberReceptionTranscript(rcId: string, conversationId: string, lines: { t: number | null; role: 'agent' | 'user'; message: string }[]) {
  const l = live.get(rcId) || { callSid: '', lines: new Map() };
  l.lines.set(conversationId || String(l.lines.size), lines);
  live.set(rcId, l);
  waiters.get(rcId)?.();
}

// ---------------------------------------------------------------- incoming call

/** A call came in to a business number. Returns the TwiML to answer it. */
export async function answerIncoming(b: Business | null, form: Record<string, string>): Promise<string> {
  const from = form.From || '';
  const to = form.To || '';
  if (!b) return twilio.twimlHangup('Šis numeris nebenaudojamas. This number is not in use.');
  await chargeMonthly(b).catch(() => {});

  const [rc] = await db.insertIgnore<ReceptionCall>('reception_calls', {
    user_id: b.user_id, from_e164: from || null, to_e164: to, twilio_call_sid: form.CallSid || null, language: b.languages[0] || 'lt', status: 'in_call',
  }, 'twilio_call_sid');
  if (!rc) return twilio.twimlHangup(); // Twilio retried a webhook we already answered
  live.set(rc.id, { callSid: form.CallSid || '', lines: new Map() });

  const hasBalance = await receptionCanAnswer(b.user_id);
  const reachable = config.reception.enabled && b.receptionist_on && !!config.reception.agentId && hasBalance;
  if (!reachable) {
    // Off: straight to a person if there is one (and the balance pays for it), otherwise a polite "call later".
    const t = canTransfer(b);
    if (b.transfer_phone && t.ok && b.phone_e164 && (await transferLimitS(b)) >= 60) {
      await db.update('reception_calls', { id: eq(rc.id) }, { status: 'transferring', transferred_to: b.transfer_phone, transfer_reason: 'Receptionist off' });
      live.get(rc.id)!.transferStartedAt = Date.now();
      return await transferTwiml(b, rc.id);
    }
    await db.update('reception_calls', { id: eq(rc.id) }, { status: 'ended', outcome: 'missed', summary: b.receptionist_on ? 'Missed: the balance is empty, so the receptionist could not answer.' : 'Missed: the receptionist is switched off.' });
    if (b.receptionist_on) {
      await notifyOwner(b, { title: 'Missed call: add money', body: `${from ? prettyLt(from) : 'Someone'} called, but your balance is empty, so the receptionist couldn't answer.`, url: '/#/balance', tag: `rc-${rc.id}` });
    }
    return twilio.twimlSayHangup(unavailableLine(b), b.languages[0] || 'lt');
  }

  const ownerLang = await ownerLanguage(b.user_id);
  try {
    return await registerCall({
      agentId: config.reception.agentId,
      direction: 'inbound',
      fromNumber: from,
      toNumber: to,
      dynamicVariables: receptionVariables(b, rc, ownerLang),
      language: b.languages[0] || 'lt',
    });
  } catch (e: any) {
    log.error('receptionist register-call failed', e?.message);
    if (b.transfer_phone && canTransfer(b).ok && (await transferLimitS(b)) >= 60) {
      await db.update('reception_calls', { id: eq(rc.id) }, { status: 'transferring', transferred_to: b.transfer_phone, transfer_reason: 'The AI could not connect' });
      live.get(rc.id)!.transferStartedAt = Date.now();
      return await transferTwiml(b, rc.id);
    }
    await db.update('reception_calls', { id: eq(rc.id) }, { status: 'ended', outcome: 'missed', summary: 'Missed: the AI voice could not connect.' });
    return twilio.twimlSayHangup(unavailableLine(b), b.languages[0] || 'lt');
  }
}

async function transferTwiml(b: Business, rcId: string, sayFirst?: { text: string; lang: string }): Promise<string> {
  // The transfer is an outgoing call to the staff phone, paid from the balance: it lasts at most what the balance covers.
  const limitS = await transferLimitS(b);
  return twilio.twimlTransfer({
    to: b.transfer_phone!,
    callerId: b.phone_e164!, // the business's own Dialess number (Twilio only lets us show numbers we own or the caller's)
    action: `${config.publicUrl}/twilio/reception/after-transfer/${rcId}`,
    whisperUrl: `${config.publicUrl}/twilio/reception/whisper/${rcId}`,
    ringS: config.reception.transferRingS,
    timeLimitS: Math.max(60, limitS),
    sayFirst,
  });
}

// ---------------------------------------------------------------- tools

export async function toolTakeMessage(rc: ReceptionCall, b: Business, args: any) {
  const req = await saveRequest(rc, b, {
    kind: 'message',
    caller_name: str(args.caller_name, 120),
    caller_phone: phoneOr(args.callback_phone, rc.from_e164),
    text: str(args.message, 2000) || '(no message)',
    urgent: args.urgent === true,
  });
  return { result: 'saved', instruction: `The message is passed on. Tell the caller the team will call back${req.urgent ? ' as soon as possible' : ''}, ask if there is anything else, then say goodbye.` };
}

export async function toolRequestBooking(rc: ReceptionCall, b: Business, args: any) {
  if (!b.take_bookings) return { result: 'not_taken', instruction: 'This business does not take bookings by phone. Offer to take a message instead.' };
  const wanted = typeof args.preferred_time === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(args.preferred_time.trim()) ? args.preferred_time.trim() : null;
  if (wanted && !isOpenAt(b.hours, wanted)) {
    return { result: 'outside_hours', instruction: `That time is outside the opening hours (${hoursText(b.hours)}). Ask for a time when the business is open, then call request_booking again.` };
  }
  const details = [str(args.service, 200), str(args.time_text, 300), str(args.notes, 1000)].filter(Boolean).join(' · ');
  await saveRequest(rc, b, {
    kind: 'booking',
    caller_name: str(args.caller_name, 120),
    caller_phone: phoneOr(args.callback_phone, rc.from_e164),
    service: str(args.service, 200),
    wanted_local: wanted,
    wanted_text: str(args.time_text, 300),
    text: details || 'Booking request',
  });
  return { result: 'requested', instruction: 'The request is passed on. Tell the caller the team will confirm the time with them soon (it is not confirmed yet), ask if there is anything else, then say goodbye.' };
}

export async function toolTransfer(rc: ReceptionCall, b: Business, args: any) {
  const t = canTransfer(b);
  if (t.ok && b.phone_e164 && (await transferLimitS(b)) < 60) {
    return { result: 'unavailable', instruction: 'Nobody can be put through right now. Offer to take a message.' };
  }
  if (!t.ok || !b.phone_e164) {
    return { result: 'unavailable', instruction: t.ok ? 'Nobody can pick up.' : t.why === 'closed' ? 'Nobody is in right now: the business is closed. Offer to take a message.' : 'Nobody can be put through. Offer to take a message.' };
  }
  const l = live.get(rc.id);
  const callSid = l?.callSid || rc.twilio_call_sid;
  if (!callSid) return { result: 'unavailable', instruction: 'Offer to take a message.' };
  const reason = str(args.reason, 200) || 'The caller asked for a person';
  await db.update('reception_calls', { id: eq(rc.id) }, {
    status: 'transferring', transferred_to: b.transfer_phone, transfer_reason: reason, caller_name: str(args.caller_name, 120) || rc.caller_name,
  });
  // Give the AI a moment to say "I'm putting you through", then move the call from the AI to the person.
  setTimeout(async () => {
    try {
      if (l) l.transferStartedAt = Date.now();
      await twilio.updateCallTwiml(callSid, await transferTwiml(b, rc.id));
    } catch (e: any) {
      log.warn('transfer failed', e?.message);
    }
  }, 3500).unref?.();
  return { result: 'transferring', instruction: 'Say one short sentence that you are putting them through now, then say nothing more.' };
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? maskSensitive(v.trim()).text.slice(0, max) : '');
function phoneOr(v: unknown, fallback: string | null): string | null {
  const d = typeof v === 'string' ? v.replace(/[^\d+]/g, '') : '';
  if (d.replace(/\D/g, '').length >= 6) return d.startsWith('+') ? d : d.startsWith('00') ? `+${d.slice(2)}` : d;
  return fallback;
}

async function saveRequest(rc: ReceptionCall, b: Business, r: Partial<ReceptionRequest> & { kind: 'message' | 'booking'; text: string }): Promise<ReceptionRequest> {
  const [row] = await db.insert<ReceptionRequest>('reception_requests', {
    user_id: b.user_id, call_id: rc.id, caller_name: null, caller_phone: null, service: null, wanted_local: null, wanted_text: null, urgent: false, ...r,
  });
  if (r.caller_name && !rc.caller_name) await db.update('reception_calls', { id: eq(rc.id) }, { caller_name: r.caller_name }).catch(() => {});
  const who = r.caller_name || (r.caller_phone ? prettyLt(r.caller_phone) : 'A caller');
  await notifyOwner(b, {
    title: r.kind === 'booking' ? `Booking request: ${who}` : `${r.urgent ? 'Urgent message' : 'Message'}: ${who}`,
    body: `${r.text}${r.caller_phone ? ` · ${prettyLt(r.caller_phone)}` : ''}`.slice(0, 240),
    url: '/#/business/inbox',
    tag: `req-${row?.id}`,
  });
  return row!;
}

// ---------------------------------------------------------------- transfer webhooks

/** The person at the business answered (whisper) or the Dial ended (after-transfer). */
export async function afterTransfer(rc: ReceptionCall, b: Business, form: Record<string, string>): Promise<string> {
  const status = form.DialCallStatus || '';
  const l = live.get(rc.id);
  if (status === 'completed' || status === 'answered') {
    const secs = Number(form.DialCallDuration) || (l?.transferStartedAt ? Math.round((Date.now() - l.transferStartedAt) / 1000) : 0);
    await db.update('reception_calls', { id: eq(rc.id) }, { status: 'transferred', transfer_seconds: secs });
    return twilio.twimlHangup();
  }
  // Nobody picked up: the AI comes back and offers to take a message.
  await db.update('reception_calls', { id: eq(rc.id) }, { status: 'in_call' });
  if (!config.reception.agentId || !b.receptionist_on) return twilio.twimlSayHangup(unavailableLine(b), b.languages[0] || 'lt');
  const sofar = [...(l?.lines.values() || [])].flat().slice(-8).map((x) => `${x.role === 'agent' ? 'AI' : 'Caller'}: ${x.message}`).join(' | ');
  try {
    return await registerCall({
      agentId: config.reception.agentId,
      direction: 'inbound',
      fromNumber: rc.from_e164 || '',
      toNumber: rc.to_e164 || '',
      dynamicVariables: receptionVariables({ ...b, transfer_when: 'never' }, rc, await ownerLanguage(b.user_id), { resume: sofar || '(not transcribed yet)' }),
      language: b.languages[0] || 'lt',
    });
  } catch (e: any) {
    log.error('receptionist could not come back after the transfer', e?.message);
    return twilio.twimlSayHangup(teamBusyLine(b.languages[0] || 'lt'), b.languages[0] || 'lt');
  }
}

export async function whisperTwiml(rc: ReceptionCall, b: Business): Promise<string> {
  const lang = b.languages[0] || 'lt';
  const bits = [whisperLine(lang), rc.caller_name || '', rc.transfer_reason || ''].filter(Boolean).join(' ');
  return twilio.twimlSay(bits, lang);
}

// ---------------------------------------------------------------- after the call

/** Twilio says the incoming call is over. Writes the log entry, charges and notifies (in the background). */
export async function incomingEnded(form: Record<string, string>) {
  const rc = form.CallSid ? await db.one<ReceptionCall>('reception_calls', { twilio_call_sid: eq(form.CallSid) }) : null;
  if (!rc || rc.status === 'finished') return;
  const duration = Number(form.CallDuration);
  const ended = await db.update<ReceptionCall>('reception_calls', { id: eq(rc.id) }, {
    status: 'ended', ended_at: new Date().toISOString(), duration_s: Number.isFinite(duration) ? duration : null,
  });
  setImmediate(() => finishReceptionCall(ended[0] || rc).catch((e) => log.error('reception finish failed', e?.message || e)));
}

async function waitForTranscript(rcId: string, seconds: number) {
  const l = live.get(rcId);
  if (l && l.lines.size) return;
  await new Promise<void>((resolve) => {
    const t = setTimeout(() => { waiters.delete(rcId); resolve(); }, seconds * 1000);
    waiters.set(rcId, () => { clearTimeout(t); waiters.delete(rcId); resolve(); });
  });
}

type Summary = { caller_name: string; topic: string; summary: string; outcome: 'answered' | 'spam' | 'short'; translated: string[] };

export async function finishReceptionCall(rc: ReceptionCall, opts: { waitS?: number } = {}) {
  const b = await db.one<Business>('businesses', { user_id: eq(rc.user_id) });
  if (!b) return;
  const missed = rc.outcome === 'missed';

  // 1. Transcript: the post-call webhook, or ask ElevenLabs.
  let lines: { t: number | null; role: 'agent' | 'user'; message: string }[] = [];
  if (!missed && config.reception.agentId) {
    await waitForTranscript(rc.id, opts.waitS ?? config.limits.resultWaitS);
    lines = [...(live.get(rc.id)?.lines.values() || [])].flat();
    if (!lines.length) {
      try {
        const got = await fetchCallTranscript(rc.id, rc.started_at, rc.el_conversation_ids, { agentId: config.reception.agentId, idVariable: 'reception_call_id' });
        lines = got.lines;
        if (got.conversationIds.length) await db.update('reception_calls', { id: eq(rc.id) }, { el_conversation_ids: got.conversationIds });
      } catch (e: any) {
        log.warn('could not pull the reception transcript', e?.message);
      }
    }
  }
  const fresh = (await loadReceptionCall(rc.id)) || rc;
  const requests = await db.select<ReceptionRequest>('reception_requests', { call_id: eq(rc.id), order: 'created_at.asc' });
  const transferred = fresh.status === 'transferred' || (fresh.transfer_seconds ?? 0) > 0;
  const duration = fresh.duration_s ?? 0;
  const transferSeconds = Math.min(duration, fresh.transfer_seconds ?? 0);
  // Only time the AI was actually on the line is AI time (a call put straight through has none).
  const aiSeconds = missed || !lines.length ? 0 : Math.max(0, duration - transferSeconds);

  // 2. Summary and translation into the owner's language (Claude). Plain rules decide the outcome where they can.
  const ownerLang = await ownerLanguage(rc.user_id);
  let s: Summary | null = null;
  if (lines.length && config.claude.apiKey) {
    try {
      s = await claudeJson<Summary>({
        model: config.claude.fastModel,
        system:
          `You write the call log of an AI receptionist for ${b.name || 'a business'}. Write in ${languageName(ownerLang)}. ` +
          'Be factual and short: only what was said. Never include card, ID or bank numbers.',
        messages: [{ role: 'user', content: lines.map((x) => `${x.role === 'agent' ? 'AI' : 'Caller'}: ${x.message}`).join('\n').slice(0, 20000) }],
        toolName: 'call_log',
        toolDescription: 'The log entry for this call.',
        schema: {
          type: 'object',
          properties: {
            caller_name: { type: 'string', description: "The caller's name if they said it, else empty" },
            topic: { type: 'string', description: 'What the call was about, 2 to 5 words' },
            summary: { type: 'string', description: 'One or two sentences: what the caller wanted and what the AI told them or did' },
            outcome: { type: 'string', enum: ['answered', 'spam', 'short'], description: 'answered = a real caller was helped or informed; spam = sales/robocall; short = hung up before saying anything useful' },
            translated: { type: 'array', items: { type: 'string' }, description: `Each transcript line translated into ${languageName(ownerLang)}, same order and count. Copy a line unchanged if it is already in that language.` },
          },
          required: ['caller_name', 'topic', 'summary', 'outcome', 'translated'],
        },
        maxTokens: 6000,
      });
    } catch (e: any) {
      log.warn('reception summary failed', e?.message);
    }
  }

  const outcome: ReceptionCall['outcome'] = missed ? 'missed'
    : transferred ? 'transferred'
    : requests.some((r) => r.kind === 'booking') ? 'booking'
    : requests.length ? 'message'
    : s?.outcome === 'spam' ? 'spam'
    : !lines.some((x) => x.role === 'user') || s?.outcome === 'short' ? 'short'
    : 'answered';

  const transcript = lines.map((x, i) => ({
    t: x.t, speaker: x.role === 'agent' ? 'ai' : 'caller', original: maskSensitive(x.message).text,
    translated: s?.translated?.[i] && s.translated[i] !== x.message ? maskSensitive(s.translated[i]!).text : null,
  }));
  if (transferred) transcript.push({ t: null, speaker: 'system', original: `Put through to ${prettyLt(fresh.transferred_to || b.transfer_phone || '')}${transferSeconds ? ` · ${Math.round(transferSeconds / 60) || 1} min` : ''}. That part is not transcribed.`, translated: null });

  const done: ReceptionCall = {
    ...fresh,
    status: 'finished',
    outcome,
    caller_name: fresh.caller_name || (s?.caller_name || '').trim() || null,
    topic: (s?.topic || '').trim() || (requests[0]?.kind === 'booking' ? 'Booking request' : requests.length ? 'Message' : transferred ? 'Put through' : null),
    summary: fresh.summary || (s?.summary || '').trim() || null,
    transcript,
    ai_seconds: aiSeconds,
    transfer_seconds: transferSeconds,
  };
  done.cost_cents = await chargeReceptionCall(done);
  await db.update('reception_calls', { id: eq(rc.id) }, {
    status: done.status, outcome: done.outcome, caller_name: done.caller_name, topic: done.topic, summary: done.summary, transcript: done.transcript,
    ai_seconds: done.ai_seconds, transfer_seconds: done.transfer_seconds, cost_cents: done.cost_cents,
  });
  live.delete(rc.id);

  // 3. Tell the owner (requests already sent their own notification during the call).
  if (!requests.length && outcome !== 'spam' && outcome !== 'short' && !(missed && b.receptionist_on)) {
    const who = done.caller_name || (rc.from_e164 ? prettyLt(rc.from_e164) : 'Hidden number');
    await notifyOwner(b, {
      title: outcome === 'missed' ? `Missed call: ${who}` : outcome === 'transferred' ? `Put through: ${who}` : `Call answered: ${who}`,
      body: (done.summary || done.topic || 'Open Dialess to see the call.').slice(0, 240),
      url: `/#/business/call/${rc.id}`,
      tag: `rc-${rc.id}`,
    });
  }
}

/** Reception calls stuck in a live state (the status webhook never came) are closed after a while. */
export async function sweepStuckReceptionCalls() {
  try {
    const old = new Date(Date.now() - (config.reception.maxCallSeconds + 600) * 1000).toISOString();
    const stuck = await db.select<ReceptionCall>('reception_calls', { status: 'in.(in_call,transferring,transferred)', started_at: `lt.${old}`, limit: 20 });
    for (const rc of stuck) {
      const ended = await db.update<ReceptionCall>('reception_calls', { id: eq(rc.id) }, { status: 'ended', ended_at: new Date().toISOString() });
      await finishReceptionCall(ended[0] || rc, { waitS: 0 });
    }
    // Ended but never finished (e.g. the server restarted while writing the summary).
    const ended = await db.select<ReceptionCall>('reception_calls', { status: eq('ended'), started_at: `lt.${new Date(Date.now() - 5 * 60_000).toISOString()}`, limit: 20 });
    for (const rc of ended) await finishReceptionCall(rc, { waitS: 0 });
  } catch {
    // tables missing (business.sql not run yet): nothing to sweep
  }
}
