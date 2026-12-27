// Twilio REST API over fetch, plus webhook signature checks and Voice SDK access tokens.
import crypto from 'node:crypto';
import { config } from '../config.ts';
import { HttpError, xmlEscape } from '../http.ts';


function auth(): string {
  return 'Basic ' + Buffer.from(`${config.twilio.accountSid}:${config.twilio.authToken}`).toString('base64');
}

async function twilio<T = any>(method: 'GET' | 'POST', path: string, params?: [string, string][]): Promise<T> {
  const url = `${config.twilio.apiBase}/2010-04-01/Accounts/${config.twilio.accountSid}${path}`;
  const body = params ? new URLSearchParams(params).toString() : undefined;
  const res = await fetch(method === 'GET' && body ? `${url}?${body}` : url, {
    method,
    headers: { authorization: auth(), 'content-type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? body : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 300);
    try {
      const j = JSON.parse(text);
      msg = `${j.message} (Twilio code ${j.code})`;
    } catch {}
    throw new HttpError(502, 'twilio_error', `Twilio: ${msg}`);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

// ---------- Verified Caller ID (screen 02) ----------

/** Starts verification: Twilio calls the number and the user types the returned code on the keypad. */
export async function startCallerIdValidation(phoneE164: string, friendlyName: string, statusCallback: string) {
  const r = await twilio<{ validation_code: string; call_sid: string; phone_number: string }>('POST', '/OutgoingCallerIds.json', [
    ['PhoneNumber', phoneE164],
    ['FriendlyName', friendlyName.slice(0, 64)],
    ['StatusCallback', statusCallback],
    ['StatusCallbackMethod', 'POST'],
  ]);
  return { validationCode: String(r.validation_code), callSid: r.call_sid };
}

/** Returns the OutgoingCallerId SID if the number is verified on this Twilio account. */
export async function findVerifiedCallerId(phoneE164: string): Promise<string | null> {
  const r = await twilio<{ outgoing_caller_ids: { sid: string; phone_number: string }[] }>('GET', '/OutgoingCallerIds.json', [
    ['PhoneNumber', phoneE164],
  ]);
  const verified = r.outgoing_caller_ids?.find((c) => c.phone_number === phoneE164)?.sid;
  if (verified) return verified;
  // A number bought or imported on this Twilio account can be used as caller ID without a validation call.
  const own = await twilio<{ incoming_phone_numbers: { sid: string; phone_number: string }[] }>('GET', '/IncomingPhoneNumbers.json', [
    ['PhoneNumber', phoneE164],
  ]);
  return own.incoming_phone_numbers?.find((c) => c.phone_number === phoneE164)?.sid ?? null;
}

/** Status of a call Twilio made (e.g. the caller ID validation call): queued, ringing, completed, failed, busy, no-answer… */
export async function getCallStatus(callSid: string): Promise<string | null> {
  const r = await twilio<{ status: string }>('GET', `/Calls/${callSid}.json`);
  return r.status ?? null;
}

/** The first phone number owned on this Twilio account: the shared "Dialess number". */
export async function firstOwnedNumber(): Promise<string | null> {
  const r = await twilio<{ incoming_phone_numbers: { phone_number: string }[] }>('GET', '/IncomingPhoneNumbers.json', [['PageSize', '1']]);
  return r.incoming_phone_numbers?.[0]?.phone_number ?? null;
}

// ---------- Business numbers (the AI receptionist) ----------

/** The SID (PN...) of a number owned on this account, or null. */
export async function findOwnedNumber(phoneE164: string): Promise<string | null> {
  const r = await twilio<{ incoming_phone_numbers: { sid: string; phone_number: string }[] }>('GET', '/IncomingPhoneNumbers.json', [['PhoneNumber', phoneE164]]);
  return r.incoming_phone_numbers?.find((c) => c.phone_number === phoneE164)?.sid ?? null;
}

/** Points an owned number's incoming calls at our webhooks. */
export async function configureIncomingNumber(sid: string, voiceUrl: string, statusCallback: string) {
  await twilio('POST', `/IncomingPhoneNumbers/${sid}.json`, [
    ['VoiceUrl', voiceUrl],
    ['VoiceMethod', 'POST'],
    ['StatusCallback', statusCallback],
    ['StatusCallbackMethod', 'POST'],
  ]);
}

/** Buys the first available number in a country and points it at our webhooks. */
export async function buyNumber(opts: {
  country: string;
  type: string;
  friendlyName: string;
  voiceUrl: string;
  statusCallback: string;
  addressSid?: string;
  bundleSid?: string;
}): Promise<{ phone: string; sid: string }> {
  const type = ['Local', 'Mobile', 'TollFree'].includes(opts.type) ? opts.type : 'Local';
  const avail = await twilio<{ available_phone_numbers: { phone_number: string }[] }>('GET', `/AvailablePhoneNumbers/${encodeURIComponent(opts.country)}/${type}.json`, [
    ['VoiceEnabled', 'true'],
    ['PageSize', '5'],
  ]);
  const pick = avail.available_phone_numbers?.[0]?.phone_number;
  if (!pick) throw new HttpError(503, 'no_numbers', `Twilio has no ${type.toLowerCase()} numbers in ${opts.country} right now.`);
  const r = await twilio<{ sid: string; phone_number: string }>('POST', '/IncomingPhoneNumbers.json', [
    ['PhoneNumber', pick],
    ['FriendlyName', opts.friendlyName],
    ['VoiceUrl', opts.voiceUrl],
    ['VoiceMethod', 'POST'],
    ['StatusCallback', opts.statusCallback],
    ['StatusCallbackMethod', 'POST'],
    ...(opts.addressSid ? ([['AddressSid', opts.addressSid]] as [string, string][]) : []),
    ...(opts.bundleSid ? ([['BundleSid', opts.bundleSid]] as [string, string][]) : []),
  ]);
  return { phone: r.phone_number, sid: r.sid };
}

/** A text message (owner notifications). */
export async function sendSms(to: string, from: string, body: string) {
  await twilio('POST', '/Messages.json', [
    ['To', to],
    ['From', from],
    ['Body', body],
  ]);
}

/**
 * Puts an incoming call through to a person. The person first hears a short whisper (who is calling
 * and why), and if they don't pick up, Twilio asks `action` what to do next (the AI comes back).
 */
export function twimlTransfer(opts: { to: string; callerId: string; action: string; whisperUrl: string; ringS: number; timeLimitS: number; sayFirst?: { text: string; lang: string } }): string {
  const say = opts.sayFirst ? `<Say ${sayAttrs(opts.sayFirst.lang)}>${xmlEscape(opts.sayFirst.text)}</Say>` : '';
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response>${say}` +
    `<Dial callerId="${xmlEscape(opts.callerId)}" timeout="${Math.round(opts.ringS)}" timeLimit="${Math.round(opts.timeLimitS)}" action="${xmlEscape(opts.action)}" method="POST" record="do-not-record">` +
    `<Number url="${xmlEscape(opts.whisperUrl)}" method="POST">${xmlEscape(opts.to)}</Number></Dial></Response>`
  );
}

/** Says something and keeps going (no hang-up). */
export function twimlSay(text: string, lang: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Say ${sayAttrs(lang)}>${xmlEscape(text)}</Say></Response>`;
}

// ---------- Calls ----------

export async function createCall(opts: {
  to: string;
  from: string;
  url: string;
  statusCallback: string;
  timeLimitS: number;
  byoc?: string; // BYOC trunk SID: the call goes out through another carrier
}): Promise<{ sid: string; status: string }> {
  const r = await twilio<{ sid: string; status: string }>('POST', '/Calls.json', [
    ...(opts.byoc ? ([['Byoc', opts.byoc]] as [string, string][]) : []),
    ['To', opts.to],
    ['From', opts.from],
    ['Url', opts.url],
    ['Method', 'POST'],
    ['StatusCallback', opts.statusCallback],
    ['StatusCallbackMethod', 'POST'],
    ['StatusCallbackEvent', 'initiated'],
    ['StatusCallbackEvent', 'ringing'],
    ['StatusCallbackEvent', 'answered'],
    ['StatusCallbackEvent', 'completed'],
    ['TimeLimit', String(opts.timeLimitS)],
    ['Timeout', '30'], // ring for 30 s before no-answer
    ['Record', 'false'],
  ]);
  return { sid: r.sid, status: r.status };
}

/** Replaces what is happening on a live call with new TwiML. */
export function updateCallTwiml(callSid: string, twiml: string) {
  return twilio('POST', `/Calls/${callSid}.json`, [['Twiml', twiml]]);
}

/** Points a live call at a new TwiML URL (Twilio fetches it right away). */
export function redirectCall(callSid: string, url: string) {
  return twilio('POST', `/Calls/${callSid}.json`, [
    ['Url', url],
    ['Method', 'POST'],
  ]);
}

export function hangUp(callSid: string) {
  return twilio('POST', `/Calls/${callSid}.json`, [['Status', 'completed']]);
}

// ---------- TwiML builders ----------

/** Twilio's text to speech language for a call language. */
export function sayAttrs(lang: string): string {
  const locale = sttLocale(lang === 'lt' ? 'lt' : lang) || 'en-GB';
  const loc = lang === 'lt' ? 'lt-LT' : lang === 'zh' ? 'cmn-CN' : locale;
  return `language="${xmlEscape(loc)}"`; // Twilio picks its default voice for the language, as the hang-up line does
}

/** Says one line in the call language, then hangs up. */
export function twimlSayHangup(text: string, lang: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Say ${sayAttrs(lang)}>${xmlEscape(text)}</Say><Pause length="1"/><Hangup/></Response>`;
}

export function twimlHangup(sayText?: string, lang = 'lt'): string {
  const say = sayText ? `<Say ${sayAttrs(lang)}>${xmlEscape(sayText)}</Say>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${say}<Hangup/></Response>`;
}

const STT_LOCALE: Record<string, string> = {
  en: 'en-GB', lv: 'lv-LV', et: 'et-EE', pl: 'pl-PL', uk: 'uk-UA', ru: 'ru-RU', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', it: 'it-IT',
  pt: 'pt-PT', tr: 'tr-TR', ar: 'ar-SA', hi: 'hi-IN', zh: 'cmn-Hans-CN', ja: 'ja-JP', ko: 'ko-KR', vi: 'vi-VN',
};
export function sttLocale(lang: string): string {
  return STT_LOCALE[lang] || 'en-GB';
}

export type SttSettings = { languageCode: string; engine: string; model: string };

/**
 * Which speech-to-text engine, model and locale to use for a call language.
 * TWILIO_STT_LANGUAGE / TWILIO_STT_MODEL apply to Lithuanian calls only. Google's default
 * "telephony" model rejects many locales (e.g. ru-RU: "Configuration Rejected by Provider"),
 * so other languages use "telephony" only for English and Google's broader "long" model otherwise.
 */
export function sttSettings(callLanguage = 'lt'): SttSettings {
  const engine = config.twilio.sttEngine || 'google';
  if (callLanguage === 'lt') return { languageCode: config.twilio.sttLanguage, engine, model: config.twilio.sttModel };
  const languageCode = sttLocale(callLanguage);
  if (engine !== 'google') return { languageCode, engine, model: '' };
  return { languageCode, engine, model: callLanguage === 'en' ? 'telephony' : 'long' };
}

/** The next setting to try after the provider rejected one mid-call (null = nothing left to try). */
export function sttFallback(callLanguage: string, attempt: number): SttSettings | null {
  const languageCode = callLanguage === 'lt' ? config.twilio.sttLanguage : sttLocale(callLanguage);
  const chain: SttSettings[] = [
    { languageCode, engine: 'google', model: 'long' },
    { languageCode, engine: 'google', model: 'chirp_2' },
    { languageCode: languageCode.split('-')[0]!, engine: 'deepgram', model: 'nova-3' },
  ];
  const first = sttSettings(callLanguage);
  const rest = chain.filter((c) => !(c.engine === first.engine && c.model === first.model));
  return rest[attempt - 1] ?? null;
}

function transcriptionAttrs(callId: string, statusCallbackUrl: string, s: SttSettings, attempt = 0): Record<string, string> {
  const attrs: Record<string, string> = {
    name: attempt ? `dialess-${callId}-${attempt}` : `dialess-${callId}`,
    statusCallbackUrl,
    languageCode: s.languageCode,
    track: 'both_tracks',
    inboundTrackLabel: 'business',
    outboundTrackLabel: 'dialess',
    transcriptionEngine: s.engine,
    partialResults: 'false',
    enableAutomaticPunctuation: 'true',
  };
  if (s.model) attrs.speechModel = s.model;
  return attrs;
}

/** Live transcription of both sides of the call. Results POST to statusCallbackUrl. */
export function transcriptionStart(callId: string, statusCallbackUrl: string, callLanguage = 'lt'): string {
  const a = Object.entries(transcriptionAttrs(callId, statusCallbackUrl, sttSettings(callLanguage)))
    .map(([k, v]) => `${k}="${xmlEscape(v)}"`)
    .join(' ');
  return `<Start><Transcription ${a}/></Start>`;
}

/** Starts (again) live transcription on a call that is already running, e.g. with another model after an error. */
export async function startTranscriptionRest(callSid: string, callId: string, statusCallbackUrl: string, s: SttSettings, attempt: number) {
  const a = transcriptionAttrs(callId, statusCallbackUrl, s, attempt);
  const params: [string, string][] = Object.entries(a).map(([k, v]) => [k[0]!.toUpperCase() + k.slice(1), v]);
  return twilio('POST', `/Calls/${callSid}/Transcriptions.json`, params);
}

/** Puts the TwiML for live transcription in front of the TwiML ElevenLabs returned. */
export function injectAfterResponseOpen(twiml: string, inject: string): string {
  const m = twiml.match(/<Response[^>]*>/);
  if (!m || m.index === undefined) return twiml;
  const at = m.index + m[0].length;
  return twiml.slice(0, at) + inject + twiml.slice(at);
}

export function conferenceName(callId: string) {
  return `dialess-${callId}`;
}

/** The business leg waits in a conference room so the user can join by voice. */
export function twimlBusinessToConference(callId: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response><Dial>` +
    `<Conference beep="false" startConferenceOnEnter="true" endConferenceOnExit="true" waitUrl="" record="do-not-record">` +
    `${xmlEscape(conferenceName(callId))}</Conference></Dial></Response>`
  );
}

/** The user's app leg (Twilio Voice SDK) joins the same room. */
export function twimlUserToConference(callId: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response><Dial>` +
    `<Conference beep="false" startConferenceOnEnter="true" endConferenceOnExit="false" record="do-not-record">` +
    `${xmlEscape(conferenceName(callId))}</Conference></Dial></Response>`
  );
}

// ---------- Webhook signature (X-Twilio-Signature) ----------

/** https://www.twilio.com/docs/usage/webhooks/webhooks-security */
export function twilioSignature(fullUrl: string, params: Record<string, string>): string {
  const data =
    fullUrl +
    Object.keys(params)
      .sort()
      .map((k) => k + params[k])
      .join('');
  return crypto.createHmac('sha1', config.twilio.authToken).update(Buffer.from(data, 'utf8')).digest('base64');
}

export function verifyTwilio(pathWithQuery: string, params: Record<string, string>, header: string | undefined): boolean {
  if (config.skipSignatureChecks) return true;
  if (!header || !config.twilio.authToken) return false;
  const expected = twilioSignature(config.publicUrl + pathWithQuery, params);
  const a = Buffer.from(expected);
  const b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- Voice SDK access token (take over by voice) ----------

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** A Twilio Access Token with a Voice grant, signed with the API key secret (HS256). */
export function voiceAccessToken(identity: string, ttlS = 600): string {
  const { apiKeySid, apiKeySecret, accountSid, twimlAppSid } = config.twilio;
  if (!apiKeySid || !apiKeySecret || !twimlAppSid) {
    throw new HttpError(503, 'takeover_not_configured', 'Take-over needs TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET and TWILIO_TWIML_APP_SID.');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = { typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' };
  const payload = {
    jti: `${apiKeySid}-${now}`,
    iss: apiKeySid,
    sub: accountSid,
    iat: now,
    nbf: now,
    exp: now + ttlS,
    grants: {
      identity,
      voice: { incoming: { allow: false }, outgoing: { application_sid: twimlAppSid } },
    },
  };
  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = crypto.createHmac('sha256', apiKeySecret).update(unsigned).digest();
  return `${unsigned}.${b64url(sig)}`;
}
