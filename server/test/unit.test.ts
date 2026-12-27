// Unit tests for the pure safety logic. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.TWILIO_AUTH_TOKEN = '12345';
process.env.TWILIO_ACCOUNT_SID = 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
process.env.TWILIO_API_KEY_SID = 'SKxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
process.env.TWILIO_API_KEY_SECRET = 'secret';
process.env.TWILIO_TWIML_APP_SID = 'APxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
process.env.ELEVENLABS_WEBHOOK_SECRET = 'wsec_test';
process.env.TOOL_SECRET = 'tool-secret';
process.env.PUBLIC_URL = 'https://mycompany.com';

const { toE164, checkCallee, prettyLt, callingCode, pickLocalNumber } = await import('../src/core/numbers.ts');
const { maskSensitive, maskDeep } = await import('../src/core/safety.ts');
const { checkOffer, cleanLimits, fmt, sameProvider, normLocal } = await import('../src/core/limits.ts');
const { twilioSignature, injectAfterResponseOpen, transcriptionStart, voiceAccessToken } = await import('../src/providers/twilio.ts');
const { verifyElevenLabsSignature, toolToken, verifyToolToken } = await import('../src/providers/elevenlabs.ts');
const { enforceRules } = await import('../src/core/result.ts');
const { canMove } = await import('../src/core/status.ts');
const { Router, readStatic } = await import('../src/http.ts');
const { config } = await import('../src/config.ts');
const { toolDefinitions, dynamicVariables, FIRST_MESSAGE, AGENT_PROMPT } = await import('../src/core/agent.ts');

const opts = { allowedCountryCodes: ['+370'], allowlist: [] as string[] };

test('phone numbers normalize to E.164', () => {
  assert.equal(toE164('+370 612 34 567'), '+37061234567');
  assert.equal(toE164('8 612 34567'), '+37061234567');
  assert.equal(toE164('861234567'), '+37061234567');
  assert.equal(toE164('(5) 212 3456'), '+37052123456');
  assert.equal(toE164('0037052123456'), '+37052123456');
  assert.equal(toE164('hello'), null);
  assert.equal(toE164('1 608 555 1234'), '+16085551234');
  assert.equal(toE164('4930123456'), '+4930123456');
  assert.equal(prettyLt('+37061234567'), '+370 612 34 567');
  assert.equal(prettyLt('+37052123456'), '+370 5 212 3456');
});

test('Moldovan numbers (+373) can be called when the country code is allowed', () => {
  const md = { allowedCountryCodes: ['+370', '+373'], allowlist: [] as string[] };
  assert.equal(toE164('+373 69 123 456'), '+37369123456');
  assert.equal(toE164('373 22 123 456'), '+37322123456');
  assert.deepEqual(checkCallee('+373 69 123 456', md), { ok: true, e164: '+37369123456' });
  assert.equal((checkCallee('+373 69 123 456', opts) as any).code, 'country_not_allowed');
  assert.equal((checkCallee('+373 900 12345', md) as any).code, 'premium_number');
});

test('emergency, short, foreign and premium numbers are refused', () => {
  for (const n of ['112', '101', '102', '103', '+370 112']) {
    const r = checkCallee(n, opts);
    assert.equal(r.ok, false, n);
    assert.equal((r as any).code, 'emergency', n);
  }
  assert.equal((checkCallee('1234', opts) as any).ok, false);
  assert.equal((checkCallee('+4930123456', opts) as any).code, 'country_not_allowed');
  assert.equal((checkCallee('+37090012345', opts) as any).code, 'premium_number');
  assert.deepEqual(checkCallee('+370 5 212 3456', opts), { ok: true, e164: '+37052123456' });
});

test('allowlist limits who can be called', () => {
  const allow = { allowedCountryCodes: ['+370'], allowlist: ['+37061234567'] };
  assert.equal(checkCallee('+37061234567', allow).ok, true);
  assert.equal((checkCallee('+37061234568', allow) as any).code, 'not_on_allowlist');
});

test('card numbers, IBANs and personal codes are masked', () => {
  const r = maskSensitive('pay with 4921 1234 5678 0384 please, my code 38703181234, IBAN LT12 1000 0111 0100 1000');
  // 4921123456780384 may not pass Luhn; use a real test card too
  const v = maskSensitive('card 4111 1111 1111 1111');
  assert.equal(v.text, 'card 4111 •••• •••• 1111');
  assert.ok(v.found.includes('card'));
  assert.ok(r.text.includes('•••••••••••'), r.text);
  assert.ok(r.found.includes('personal_code'));
  assert.ok(r.found.includes('iban'));
  // phone numbers and times are left alone
  assert.equal(maskSensitive('call +37061234567 at 14:30').text, 'call +37061234567 at 14:30');
  assert.deepEqual(maskDeep({ a: ['card 4111111111111111'] }), { a: ['card 4111 •••• •••• 1111'] });
});

const limits = cleanLimits({
  time_windows: [{ from: '2026-11-20T13:00', to: '2026-11-20T17:00' }],
  max_extra_fee_eur: 0,
  other_provider_ok: true,
  must_keep: ['Cancel Wednesday only if a new slot is booked'],
});

test('check_offer allows offers inside the limits', () => {
  const v = checkOffer({ start: '2026-11-20T14:30', provider: 'Dr Kazlauskienė' }, limits);
  assert.equal(v.verdict, 'allowed');
  assert.deepEqual(v.confirm_on_call, ['Confirm there is no extra fee.']);
  assert.equal(checkOffer({ start: '2026-11-20 15:15', fee_eur: 0 }, limits).verdict, 'allowed');
  assert.equal(checkOffer({ start: '2026-11-20T13:00' }, limits).verdict, 'allowed');
  assert.equal(checkOffer({ start: '2026-11-20T16:45', end: '2026-11-20T17:00' }, limits).verdict, 'allowed');
});

test('check_offer refuses offers outside the limits', () => {
  assert.equal(checkOffer({ start: '2026-11-20T17:30' }, limits).verdict, 'outside_limits');
  assert.equal(checkOffer({ start: '2026-11-23T14:00' }, limits).verdict, 'outside_limits');
  assert.equal(checkOffer({ start: '2026-11-20T16:45', end: '2026-11-20T17:15' }, limits).verdict, 'outside_limits');
  const fee = checkOffer({ start: '2026-11-20T14:30', fee_eur: 10 }, limits);
  assert.equal(fee.verdict, 'outside_limits');
  assert.match(fee.reasons[0]!, /\$10/);
  assert.equal(checkOffer({}, limits).verdict, 'outside_limits'); // no time given
  const onlyPetrauskas = cleanLimits({ ...limits, other_provider_ok: false, current_provider: 'Dr Petrauskas' });
  assert.equal(checkOffer({ start: '2026-11-20T15:15', provider: 'gyd. Petrauską' }, onlyPetrauskas).verdict, 'allowed');
  assert.equal(checkOffer({ start: '2026-11-20T14:30', provider: 'Kazlauskienė' }, onlyPetrauskas).verdict, 'outside_limits');
});

test('limit helpers', () => {
  assert.equal(fmt('2026-11-20T15:15'), 'Fri 20 Nov, 15:15');
  assert.equal(normLocal('2026-11-20T9:05:00+02:00'), '2026-11-20T09:05');
  assert.ok(sameProvider('Dr Petrauskas', 'gyd. Petrausko'));
  assert.ok(!sameProvider('Dr Petrauskas', 'Dr Kazlauskienė'));
  const bad = cleanLimits({ time_windows: [{ from: 'x', to: 'y' }, { from: '2026-11-20T17:00', to: '2026-11-20T13:00' }], max_extra_fee_eur: -5 }, 3);
  assert.deepEqual(bad.time_windows, []);
  assert.equal(bad.max_extra_fee_eur, 3);
});

test('Twilio signature matches the documented example', () => {
  const sig = twilioSignature('https://mycompany.com/myapp.php?foo=1&bar=2', {
    CallSid: 'CA1234567890ABCDE',
    Caller: '+12349013030',
    Digits: '1234',
    From: '+12349013030',
    To: '+18005551212',
  });
  assert.equal(sig, '0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
});

test('TwiML: transcription goes in front of the ElevenLabs stream', () => {
  const el = '<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://x"/></Connect></Response>';
  const out = injectAfterResponseOpen(el, transcriptionStart('abc', 'https://s/t/abc'));
  assert.ok(out.indexOf('<Start><Transcription') < out.indexOf('<Connect>'));
  assert.match(out, /languageCode="lt-LT"/);
  assert.match(out, /track="both_tracks"/);
});

test('ElevenLabs webhook signature: t=…,v0=… over "t.body", 30 min window', () => {
  const body = '{"type":"post_call_transcription"}';
  const t = 1_800_000_000;
  const v0 = crypto.createHmac('sha256', 'wsec_test').update(`${t}.${body}`).digest('hex');
  assert.equal(verifyElevenLabsSignature(body, `t=${t},v0=${v0}`, t + 10), true);
  assert.equal(verifyElevenLabsSignature(body + ' ', `t=${t},v0=${v0}`, t + 10), false);
  assert.equal(verifyElevenLabsSignature(body, `t=${t},v0=${v0}`, t + 3600), false);
  assert.equal(verifyElevenLabsSignature(body, undefined, t), false);
});

test('per-call tool tokens', () => {
  const tok = toolToken('call-1');
  assert.equal(verifyToolToken('call-1', tok), true);
  assert.equal(verifyToolToken('call-2', tok), false);
  assert.equal(verifyToolToken('call-1', undefined), false);
});

test('Voice SDK token is a valid HS256 JWT with a voice grant', () => {
  const jwt = voiceAccessToken('user-1');
  const [h, p, s] = jwt.split('.');
  const header = JSON.parse(Buffer.from(h!, 'base64url').toString());
  const payload = JSON.parse(Buffer.from(p!, 'base64url').toString());
  assert.equal(header.cty, 'twilio-fpa;v=1');
  assert.equal(payload.grants.identity, 'user-1');
  assert.equal(payload.grants.voice.outgoing.application_sid, 'APxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx');
  const expect = crypto.createHmac('sha256', 'secret').update(`${h}.${p}`).digest('base64url');
  assert.equal(s, expect);
});

test('status only moves forward', () => {
  assert.ok(canMove('draft', 'confirmed'));
  assert.ok(!canMove('confirmed', 'confirmed')); // no double dial
  assert.ok(!canMove('finished', 'in_call'));
  assert.ok(!canMove('blocked', 'confirmed'));
  assert.ok(canMove('in_call', 'waiting_for_user') && canMove('waiting_for_user', 'in_call'));
  assert.ok(!canMove('ended', 'in_call'));
});

test('result rules: no "done" without an allowed check and a read-back', () => {
  const base = {
    outcome: 'done' as const, status_line: 'Moved', headline: 'Fri 20 Nov, 15:15', details: { start_local: '2026-11-20T15:15' },
    limit_checks: [], readback: { done: true }, offers: [], unsure_fields: [], failure: null, next_steps: [], hold_until: null,
  };
  const call = { limits };
  assert.equal(enforceRules(call, base, []).outcome, 'unsure');
  assert.equal(enforceRules(call, base, [{ verdict: 'outside_limits', start_at: '2026-11-20T15:15' }]).outcome, 'unsure');
  assert.equal(enforceRules(call, base, [{ verdict: 'allowed', start_at: '2026-11-20T14:30' }]).outcome, 'unsure'); // different time
  assert.equal(enforceRules(call, base, [{ verdict: 'allowed', start_at: '2026-11-20T15:15' }]).outcome, 'done');
  assert.equal(enforceRules(call, { ...base, readback: { done: false } }, [{ verdict: 'allowed', start_at: '2026-11-20T15:15' }]).outcome, 'unsure');
});

test('router matches params', () => {
  const r = new Router();
  r.post('/calls/:id/confirm', () => ({ json: 1 }));
  assert.deepEqual(r.match('POST', '/calls/abc/confirm')?.params, { id: 'abc' });
  assert.equal(r.match('GET', '/calls/abc/confirm'), null);
});

test('agent: fixed AI disclosure, tools take call_id from a variable', () => {
  assert.equal(FIRST_MESSAGE, '{{first_message}}');
  const tools = toolDefinitions('https://srv');
  assert.deepEqual(tools.map((t) => t.tool_config.name), ['check_offer', 'ask_user', 'log_safety']);
  for (const t of tools) {
    assert.equal((t.tool_config.api_schema.request_body_schema.properties as any).call_id.dynamic_variable, 'call_id');
    assert.equal((t.tool_config.api_schema.request_headers as any)['x-dialess-token'].variable_name, 'secret__tool_token');
  }
  const vars = dynamicVariables(
    { id: 'c1', limits, share_fields: [{ label: 'Name', value: 'Amara' }], agent_notes: { user_name_genitive_lt: 'Amaros Okafor' }, user_language: 'en', goal: 'Move', goal_lt: 'Perkelti', business_name: 'BS', to_e164: '+37052123456' } as any,
    { display_name: 'Amara Okafor' } as any,
  );
  assert.equal(vars.user_name_genitive, 'Amaros Okafor');
  // The fixed first sentence says it is an AI and that the call is transcribed (GDPR), in the call language.
  assert.match(vars.first_message, /dirbtinio intelekto asistentas, skambinu Amaros Okafor vardu/);
  assert.match(vars.first_message, /užrašomas tekstu/);
  assert.equal(vars.call_language, 'Lithuanian');
  const de = dynamicVariables({ id: 'c3', limits, agent_notes: {}, user_language: 'en', call_language: 'de', goal: 'g', to_e164: '+4930123456' } as any, { display_name: 'Amara Okafor' } as any);
  assert.match(de.first_message, /KI-Assistent.*Amara Okafor.*als Text/);
  assert.equal(de.call_language, 'German');
  assert.equal(vars.fallback_answers, 'none');
  const withPresets = dynamicVariables({ id: 'c2', limits, agent_notes: {}, user_language: 'en', goal: 'g', to_e164: '+37052123456' } as any,
    { display_name: 'Amara', fallback_answers: ['Any weekday after 15:00', ' '] } as any);
  assert.equal(withPresets.fallback_answers, '"Any weekday after 15:00"');
  assert.equal(vars.secret__tool_token, toolToken('c1'));
  // every {{variable}} used by the agent is provided (ElevenLabs rejects calls with missing ones)
  const used = [...(FIRST_MESSAGE + AGENT_PROMPT).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]!);
  for (const v of used) assert.ok(v in vars, `missing dynamic variable ${v}`);
});

test('website files are served, nothing outside the web folder is', async () => {
  const index = await readStatic(config.webDir, '/');
  assert.ok(index && index.type.startsWith('text/html') && index.data.includes('Dialess'));
  assert.equal((await readStatic(config.webDir, '/js/app.js'))?.type, 'text/javascript; charset=utf-8');
  for (const p of ['/../server/package.json', '/..%2f..%2fserver%2f.env.example', '/%2e%2e/server/.env.example', '/js/../../server/src/index.ts', '/.env', '/missing.html']) {
    assert.equal(await readStatic(config.webDir, p), null, p);
  }
});

test('business hours and scheduling checks', async () => {
  const { isOpen, nextOpen, checkScheduleTime, localToIso } = await import('../src/core/hours.ts');
  assert.ok(isOpen('2026-11-16T09:00')); // Monday
  assert.ok(!isOpen('2026-11-16T18:00'));
  assert.ok(isOpen('2026-11-21T11:00')); // Saturday
  assert.ok(!isOpen('2026-11-21T15:00'));
  assert.ok(!isOpen('2026-11-22T11:00')); // Sunday
  assert.equal(nextOpen('2026-11-21T15:00'), '2026-11-23T08:00');
  assert.equal(nextOpen('2026-11-16T06:30'), '2026-11-16T08:00');
  assert.equal(localToIso('2026-11-16T09:00'), '2026-11-16T07:00:00.000Z'); // Vilnius is UTC+2 in winter
  const now = new Date('2026-11-13T10:00:00Z');
  assert.deepEqual(checkScheduleTime('2026-11-16T09:00', now), { ok: true, at: '2026-11-16T07:00:00.000Z' });
  assert.equal(checkScheduleTime('2026-11-22T23:30', now).ok, true); // any hour, even Sunday night
  assert.equal((checkScheduleTime('2026-11-12T11:00', now) as any).code, 'in_past');
  assert.equal((checkScheduleTime('2027-02-01T11:00', now) as any).code, 'too_far');
});

test('clarifying questions accept objects or plain strings', async () => {
  const { clarifyFrom } = await import('../src/core/card.ts');
  const out = clarifyFrom([{ question: 'What time?', options: ['18:00', 7, ''] }, 'How many people?', { question: '' }, null]);
  assert.deepEqual(out.clarify, [{ question: 'What time?', options: ['18:00'] }, { question: 'How many people?', options: [] }]);
  assert.deepEqual(out.missing_info, ['What time?', 'How many people?']);
});

test('call language: explicit choice, else the number\'s country, else Lithuanian', async () => {
  const { pickCallLanguage, languageForNumber, disclosureLine } = await import('../src/core/lang.ts');
  assert.equal(pickCallLanguage('de', '+37052123456'), 'de');
  assert.equal(pickCallLanguage('auto', '+48221234567'), 'pl');
  assert.equal(pickCallLanguage(null, '+12125551234'), 'en');
  assert.equal(pickCallLanguage('auto', '+3725123456'), 'et'); // +372 beats nothing shorter
  assert.equal(pickCallLanguage('xx', '+999123'), 'lt');
  assert.equal(languageForNumber('+371 2'), 'lv');
  assert.match(disclosureLine('xx', 'Amara'), /^Hello! I'm an AI assistant calling on behalf of Amara\. The call is transcribed/);
});

test('rate limit: allows up to max hits per window, then refuses until the window passes', async () => {
  const { allow, clientIp } = await import('../src/core/ratelimit.ts');
  const t0 = 1_000_000;
  assert.equal(allow('k', 2, 1000, t0), true);
  assert.equal(allow('k', 2, 1000, t0 + 1), true);
  assert.equal(allow('k', 2, 1000, t0 + 2), false);
  assert.equal(allow('k', 2, 1000, t0 + 1001), true);
  assert.equal(clientIp({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }), '1.2.3.4');
  assert.equal(clientIp({}, '5.6.7.8'), '5.6.7.8');
});

test('time: start of the local month', async () => {
  const { startOfLocalMonthIso } = await import('../src/core/time.ts');
  // 16 Nov 2026 in Vilnius (UTC+2) → 1 Nov 00:00 local = 31 Oct 22:00 UTC
  assert.equal(startOfLocalMonthIso(new Date('2026-11-16T10:00:00Z')), '2026-10-31T22:00:00.000Z');
});

test('tidyName: capitals from a passport become a normal name; mixed case is kept', async () => {
  const { tidyName } = await import('../src/core/identity.ts');
  assert.equal(tidyName('JONAS'), 'Jonas');
  assert.equal(tidyName('  ANNA-MARIA  O\'NEIL '), "Anna-Maria O'Neil");
  assert.equal(tidyName('ŽYDRŪNAS'), 'Žydrūnas');
  assert.equal(tidyName('McDonald'), 'McDonald');
  assert.equal(tidyName(null), '');
});

test('each call picks the local caller number for the country it calls', () => {
  assert.equal(callingCode('+37061234567'), '370');
  assert.equal(callingCode('+12025550123'), '1');
  assert.equal(callingCode('+447700900123'), '44');
  assert.equal(callingCode('+3725123456'), '372');
  assert.equal(callingCode('112'), null);
  const local = ['+37052000000', '+37060000000', '+48221234567'];
  assert.equal(pickLocalNumber('+37061234567', local), '+37060000000'); // mobile → the mobile number
  assert.equal(pickLocalNumber('+37052123456', local), '+37052000000'); // Vilnius landline → the landline number
  assert.equal(pickLocalNumber('+48601234567', local), '+48221234567');
  assert.equal(pickLocalNumber('+4930123456', local), null); // no German number: the default number is used
  assert.equal(pickLocalNumber('+37061234567', []), null);
});

test('business hours, transfers, prices and the receptionist greeting', async () => {
  const { cleanHours, isOpenAt, hoursText, canTransfer, receptionCost, cleanSettings, defaultBusiness } = await import('../src/core/business.ts');
  const { receptionFirstMessage } = await import('../src/core/reception.ts');
  const h = cleanHours({ '1': [['09:00', '18:00'], ['bad', '10:00'], ['19:00', '18:00']], '6': [['10:00', '14:00']], '9': [['00:00', '24:00']] });
  assert.deepEqual(h['1'], [['09:00', '18:00']]);
  assert.deepEqual(h['0'], []);
  assert.equal(isOpenAt(h, '2026-11-30T09:00'), true); // Monday
  assert.equal(isOpenAt(h, '2026-11-30T18:00'), false);
  assert.equal(isOpenAt(h, '2026-11-29T12:00'), false); // Sunday
  assert.equal(hoursText({ ...h, '2': h['1']!, '3': h['1']!, '4': h['1']!, '5': h['1']! }), 'Monday–Friday 09:00–18:00; Saturday 10:00–14:00; Sunday closed');
  const b = { ...defaultBusiness('u', 'Baltic Cuts'), hours: h };
  assert.deepEqual(canTransfer(b), { ok: false, why: 'no_number' });
  assert.deepEqual(canTransfer({ ...b, transfer_phone: '+37061200000', transfer_when: 'never' }), { ok: false, why: 'off' });
  assert.deepEqual(canTransfer({ ...b, transfer_phone: '+37061200000', transfer_when: 'always' }), { ok: true });
  assert.equal(receptionCost(60, 0), 25);
  assert.equal(receptionCost(30, 60, 80), 13 + 80);
  assert.equal(receptionCost(0, 61, 80), 160, 'transferred time is billed per started minute');
  assert.throws(() => cleanSettings({ transfer_phone: '+5355512345' }), /can be called/);
  assert.equal(receptionCost(0, 0), 0);
  assert.throws(() => cleanSettings({ languages: ['xx'] }), /at least one language/);
  assert.throws(() => cleanSettings({ transfer_phone: '112' }), /full phone number|Emergency/);
  assert.equal(cleanSettings({ transfer_phone: '' }).transfer_phone, null);
  assert.equal(receptionFirstMessage({ name: 'Baltic Cuts', greeting: '', languages: ['en'] }), 'Hello, this is the AI assistant at Baltic Cuts. The call is transcribed to text; the audio is not recorded. How can I help you?');
  assert.match(receptionFirstMessage({ name: 'X', greeting: 'Sveiki!', languages: ['lt'] }), /^Laba diena! Jums atsiliepia dirbtinio intelekto asistentas – X\. .* Sveiki!$/);
});

test('pricing: price follows the real cost of each number, billed per started minute', async () => {
  const p = await import('../src/core/pricing.ts');
  // Lithuanian mobile from the US number: ($0.592 + $0.17) x 1.4 = $1.07 -> $1.10
  assert.equal(p.pricePerMinuteCents('+37061234567', '+13392307521'), 110);
  // ... from a +370 number (EEA rate): ($0.355 + $0.17) x 1.4 = $0.735 -> $0.75
  assert.equal(p.pricePerMinuteCents('+37061234567', '+37060000000'), 75);
  // Lithuanian landline: $0.60 from the US number, $0.40 from a +370 number
  assert.equal(p.pricePerMinuteCents('+37052123456', null), 60);
  assert.equal(p.pricePerMinuteCents('+37052123456', '+37060000000'), 40);
  // Unknown destination: priced like the dearest known one
  assert.equal(p.pricePerMinuteCents('+37369123456', null), 110);
  assert.equal(p.lowestPriceCents(), 40);
  // Per started minute
  assert.equal(p.billedSeconds(1), 60);
  assert.equal(p.billedSeconds(60), 60);
  assert.equal(p.billedSeconds(61), 120);
  assert.equal(p.chargeCents(0, 110), 0);
  assert.equal(p.chargeCents(61, 110), 220);
  assert.equal(p.secondsCovered(250, 110), 120);
  assert.equal(p.secondsCovered(100, 110), 0);
  // Every call brings in more than it costs, at any length, in the worst case (US number, mobile, +6c fixed Claude cost)
  for (let s = 1; s <= 600; s++) {
    const cost = Math.ceil(s / 60) * 0.592 + (s / 60) * 0.17 + 0.06;
    assert.ok(p.chargeCents(s, 110) / 100 > cost, `call of ${s} s loses money`);
  }
  assert.deepEqual(p.parseCostRates('+3706:0.5/0.3, bad, 1:0.01'), [
    { prefix: '+3706', foreignUsd: 0.5, localUsd: 0.3, label: '+3706' },
    { prefix: '+1', foreignUsd: 0.01, localUsd: 0.01, label: '+1' },
  ]);
});

test('time zones: the zone of the number called, and schedules on the user\'s own clock', async () => {
  const { timeZoneForNumber } = await import('../src/core/numbers.ts');
  const { checkScheduleTime, localToIso } = await import('../src/core/hours.ts');
  const { nowLocal, isTimeZone } = await import('../src/core/time.ts');
  assert.equal(timeZoneForNumber('+37052123456'), 'Europe/Vilnius');
  assert.equal(timeZoneForNumber('+14155550100'), 'America/Los_Angeles');
  assert.equal(timeZoneForNumber('+13125550100'), 'America/Chicago');
  assert.equal(timeZoneForNumber('+16025550100'), 'America/Phoenix');
  assert.equal(timeZoneForNumber('+12125550100'), 'America/New_York');
  assert.match(nowLocal(new Date('2026-11-13T10:00:00Z'), 'America/Los_Angeles').text, /Friday 2026-11-13 02:00 \(Los Angeles time\)/);
  assert.equal(localToIso('2026-11-16T09:00', 'Asia/Tokyo'), '2026-11-16T00:00:00.000Z');
  assert.equal(localToIso('2026-07-16T09:00', 'America/New_York'), '2026-07-16T13:00:00.000Z'); // summer time
  assert.equal(localToIso('2026-03-29T04:30'), '2026-03-29T01:30:00.000Z'); // an hour after Vilnius moves its clocks
  const now = new Date('2026-11-13T10:00:00Z');
  assert.equal((checkScheduleTime('2026-11-13T09:00', now) as any).code, 'in_past');
  assert.deepEqual(checkScheduleTime('2026-11-13T09:00', now, 'America/Los_Angeles'), { ok: true, at: '2026-11-13T17:00:00.000Z' });
  assert.ok(isTimeZone('Europe/London'));
  assert.ok(!isTimeZone('Mars/Base') && !isTimeZone('') && !isTimeZone(5));
});

test('fees: the business\'s currency is compared with a limit in dollars', async () => {
  const { feeInUsd } = await import('../src/core/limits.ts');
  assert.equal(feeInUsd(10, 'USD'), 10);
  assert.ok(feeInUsd(10, 'eur')! > 10);
  assert.ok(feeInUsd(30, 'PLN')! < 10);
  assert.equal(feeInUsd(0, 'XYZ'), 0);
  assert.equal(feeInUsd(10, 'XYZ'), null);
});

test('result rules: questions need no read-back, places called together are only held', () => {
  const base = {
    outcome: 'done' as const, status_line: 'Answered', headline: '€25', details: {}, limit_checks: [], readback: { done: false },
    offers: [], unsure_fields: [], failure: null, next_steps: [], hold_until: null,
  };
  const free = { ...limits, time_windows: [] };
  assert.equal(enforceRules({ limits: free, agent_notes: { kind: 'info' } }, base, []).outcome, 'done');
  assert.equal(enforceRules({ limits: free, agent_notes: { kind: 'personal' } }, base, []).outcome, 'done');
  assert.equal(enforceRules({ limits: free, agent_notes: { kind: 'booking' } }, base, []).outcome, 'unsure');
  assert.equal(enforceRules({ limits: free }, base, []).outcome, 'unsure'); // cards made before "kind" existed
  // An "info" call that still agreed a time gets the full check.
  assert.equal(enforceRules({ limits: free, agent_notes: { kind: 'info' } }, { ...base, details: { start_local: '2026-11-20T15:15' } }, []).outcome, 'unsure');
  assert.equal(enforceRules({ limits: free, agent_notes: { kind: 'booking', hold_only: true } }, { ...base, readback: { done: true } }, []).outcome, 'needs_ok');
});

test('agent: every prompt variable is filled, and several places are only asked to hold', () => {
  const call: any = { id: '33333333-3333-4333-8333-333333333333', call_language: 'en', to_e164: '+14155550100', business_name: 'Bistro', goal: 'Book a table', goal_lt: 'Book a table', user_language: 'en', share_fields: [], limits, agent_notes: { hold_only: true } };
  const vars: Record<string, unknown> = dynamicVariables(call, { display_name: 'Amara Okafor' } as any);
  for (const m of AGENT_PROMPT.matchAll(/\{\{(\w+)\}\}/g)) assert.ok(vars[m[1]!] !== undefined, `missing variable ${m[1]}`);
  assert.match(String(vars.limits_text), /do NOT book/);
  assert.match(String(vars.disclosure), /AI assistant calling on behalf of Amara Okafor/);
  assert.match(String(vars.today), /Los Angeles time/);
  assert.doesNotMatch(String(dynamicVariables({ ...call, agent_notes: {} }, null).limits_text), /do NOT book/);
});
