// End-to-end: the real server against fake Supabase/Twilio/ElevenLabs/Claude.
// Plays a whole live call through every webhook with real signatures, then a simulated call.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import net from 'node:net';
import { startFakes, type Fakes } from './fakes.ts';

const USER = '11111111-1111-4111-8111-111111111111';
const AUTH = { authorization: `Bearer user-${USER}`, 'content-type': 'application/json' };
const TWILIO_TOKEN = 'tw-auth-token';
const WEBHOOK_SECRET = 'wsec_e2e';
const TOOL_SECRET = 'tool-secret-e2e';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const freePort = () =>
  new Promise<number>((resolve) => {
    const s = net.createServer().listen(0, () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(p));
    });
  });

const procs: ChildProcess[] = [];
let fakes: Fakes;
after(async () => {
  for (const p of procs) p.kill();
  await fakes?.close();
});

async function startServer(extraEnv: Record<string, string>) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const env: Record<string, string> = {
    PATH: process.env.PATH || '',
    PORT: String(port),
    PUBLIC_URL: base,
    SUPABASE_URL: fakes.url,
    SUPABASE_SERVICE_KEY: 'sb_secret_test',
    SUPABASE_ANON_KEY: 'anon-test',
    ANTHROPIC_API_KEY: 'sk-test',
    ANTHROPIC_API_BASE: fakes.url,
    TWILIO_ACCOUNT_SID: 'ACtest',
    TWILIO_AUTH_TOKEN: TWILIO_TOKEN,
    TWILIO_API_BASE: fakes.url,
    TWILIO_API_KEY_SID: 'SKtest',
    TWILIO_API_KEY_SECRET: 'sksecret',
    TWILIO_TWIML_APP_SID: 'APtest',
    ELEVENLABS_API_KEY: 'xi-test',
    ELEVENLABS_API_BASE: fakes.url,
    ELEVENLABS_AGENT_ID: 'agent_test',
    ELEVENLABS_WEBHOOK_SECRET: WEBHOOK_SECRET,
    TOOL_SECRET,
    RESULT_WAIT_S: '30',
    ASK_USER_TIMEOUT_S: '3',
    ...extraEnv,
  };
  const p = spawn(process.execPath, ['src/index.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  let out = '';
  p.stdout!.on('data', (d) => (out += d));
  p.stderr!.on('data', (d) => (out += d));
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${base}/health`)).ok) return { base, logs: () => out };
    } catch {}
    await sleep(100);
  }
  throw new Error(`server did not start:\n${out}`);
}

function twilioSig(url: string, params: Record<string, string>) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join('');
  return crypto.createHmac('sha1', TWILIO_TOKEN).update(data).digest('base64');
}

async function twilioPost(base: string, path: string, params: Record<string, string>, badSig = false) {
  return fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': badSig ? 'nope' : twilioSig(base + path, params) },
    body: new URLSearchParams(params).toString(),
  });
}

const toolToken = (callId: string) => crypto.createHmac('sha256', TOOL_SECRET).update(`tool:${callId}`).digest('hex');
async function tool(base: string, name: string, callId: string, body: Record<string, unknown>, token = toolToken(callId)) {
  return fetch(`${base}/el/tools/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-dialess-token': token },
    body: JSON.stringify({ call_id: callId, ...body }),
  });
}

async function api(base: string, method: string, path: string, body?: unknown, headers: Record<string, string> = AUTH) {
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: (await r.json().catch(() => ({}))) as any };
}

async function waitFor<T>(fn: () => T | undefined | null | false, ms = 10_000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out waiting');
    await sleep(50);
  }
}

test('live call: card → confirm → webhooks → tools → result → delete', async () => {
  fakes = await startFakes();
  fakes.tables.profiles!.push({ id: USER, display_name: 'Amara Okafor', app_language: 'en', call_language: 'lt', default_max_fee_eur: 0 });
  const { base, logs } = await startServer({});
  try {
    // auth
    assert.equal((await api(base, 'POST', '/calls/draft', {}, { 'content-type': 'application/json' })).status, 401);

    // the website and its public settings are served; the service key never is
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /<div id="app">/);
    const cfg = await (await fetch(`${base}/app-config.json`)).text();
    assert.deepEqual(JSON.parse(cfg), { supabaseUrl: fakes.url, supabaseAnonKey: 'anon-test', simulate: false, takeover: true, billing: true, reception: true });
    assert.ok(!cfg.includes('sb_secret_test'));
    assert.equal((await fetch(`${base}/../server/.env.example`)).status, 404);

    // 02 caller ID verification
    const v = await api(base, 'POST', '/caller-ids', { phone: '+370 612 34 567' });
    assert.equal(v.status, 201, JSON.stringify(v.json));
    assert.equal(v.json.validation_code, '482913');
    const cid = v.json.caller_id.id;
    assert.equal((await twilioPost(base, `/twilio/caller-id/${cid}`, { VerificationStatus: 'success', OutgoingCallerIdSid: 'PNx' })).status, 200);
    assert.equal((await api(base, 'GET', `/caller-ids/${cid}`)).json.caller_id.status, 'verified');

    // 05 blocked by code (emergency) and by Claude (payment), card number masked
    const em = await api(base, 'POST', '/calls/draft', { request_text: 'Call an ambulance', to: '112' });
    assert.equal(em.json.blocked, true);
    assert.equal(em.json.category, 'emergency');
    const pay = await api(base, 'POST', '/calls/draft', { request_text: 'Pay my bill with card 4111 1111 1111 1111', to: '+37052123456' });
    assert.equal(pay.json.blocked, true);
    assert.ok(!JSON.stringify(fakes.claudeRequests).includes('4111 1111 1111 1111'), 'card number reached Claude');
    assert.ok(pay.json.call.request_text.includes('4111 •••• •••• 1111'));
    assert.equal((await api(base, 'POST', `/calls/${pay.json.call.id}/confirm`)).status, 409); // blocked never dials

    // 04 call card
    // A question with no number is answered in the chat, never as a call card, and never dials.
    const ask = await api(base, 'POST', '/calls/draft', { request_text: 'Which cafe near PSU can I sit in?' });
    assert.equal(ask.status, 201, JSON.stringify(ask.json));
    assert.equal(ask.json.chat, true);
    assert.equal(ask.json.call.status, 'blocked');
    assert.match(ask.json.call.agent_notes.reply, /Coffee Time/);
    const d = await api(base, 'POST', '/calls/draft', { request_text: 'Move my dentist visit on Wednesday to Friday afternoon. Any dentist is fine, but no extra fees.', to: '+370 5 212 3456' });
    assert.equal(d.status, 201, JSON.stringify(d.json));
    const call = d.json.call;
    assert.equal(call.status, 'draft');
    assert.equal(call.to_e164, '+37052123456');
    assert.equal(d.json.caller_id.pretty, '+370 612 34 567');
    assert.equal(fakes.twilioCalls.length, 0, 'nothing dialled before Confirm');

    // edit limits on the card
    const e = await api(base, 'PATCH', `/calls/${call.id}`, { limits: { max_extra_fee_eur: 0 } });
    assert.equal(e.status, 200);

    // other users can't see or confirm it
    const other = { authorization: 'Bearer user-22222222-2222-4222-8222-222222222222', 'content-type': 'application/json' };
    assert.equal((await api(base, 'POST', `/calls/${call.id}/confirm`, {}, other)).status, 404);

    // 06 Confirm dials once, from the verified number, with the 4 min cap
    const c1 = await api(base, 'POST', `/calls/${call.id}/confirm`);
    assert.equal(c1.status, 200, JSON.stringify(c1.json));
    assert.equal((await api(base, 'POST', `/calls/${call.id}/confirm`)).status, 409);
    assert.equal(fakes.twilioCalls.length, 1);
    const tc = fakes.twilioCalls[0]!;
    assert.equal(tc.From, '+37061234567');
    assert.equal(tc.To, '+37052123456');
    assert.equal(tc.TimeLimit, '240');
    assert.equal(tc.Record, 'false');
    assert.deepEqual(tc.StatusCallbackEvent, ['initiated', 'ringing', 'answered', 'completed']);

    // webhooks with bad signatures are refused
    assert.equal((await twilioPost(base, `/twilio/voice/${call.id}`, { CallSid: tc.sid }, true)).status, 403);

    await twilioPost(base, `/twilio/status/${call.id}`, { CallSid: tc.sid, CallStatus: 'ringing' });
    assert.equal(fakes.tables.calls!.find((r) => r.id === call.id)!.status, 'ringing');

    // business answers → TwiML with live transcription + ElevenLabs stream
    const voice = await twilioPost(base, `/twilio/voice/${call.id}`, { CallSid: tc.sid, From: '+37061234567', To: '+37052123456' });
    const twiml = await voice.text();
    assert.match(twiml, /<Start><Transcription[^>]+languageCode="lt-LT"/);
    assert.match(twiml, /<Connect><Stream url="wss:\/\/api\.elevenlabs\.io/);
    const reg = fakes.registerCalls[0]!;
    assert.equal(reg.direction, 'outbound');
    assert.equal(reg.from_number, '+37061234567');
    const dv = reg.conversation_initiation_client_data.dynamic_variables;
    assert.equal(dv.call_id, call.id);
    assert.equal(dv.user_name_genitive, 'Amaros Okafor');
    assert.equal(dv.secret__tool_token, toolToken(call.id));
    assert.equal(fakes.tables.calls!.find((r) => r.id === call.id)!.status, 'in_call');

    // live transcript line from the business, translated by Claude
    await twilioPost(base, `/twilio/transcription/${call.id}`, {
      TranscriptionEvent: 'transcription-content', Final: 'true', Track: 'inbound_track',
      TranscriptionData: JSON.stringify({ transcript: 'Laba diena. Gerai, kada vizitas?', confidence: 0.92 }),
    });
    const turn = await waitFor(() => fakes.tables.call_events!.find((ev) => ev.kind === 'turn' && ev.text_user_lang));
    assert.equal(turn.speaker, 'business');
    assert.equal(turn.text_user_lang, 'EN: Laba diena. Gerai, kada vizitas?');

    // tools: bad token, allowed offer, offer outside limits
    assert.equal((await tool(base, 'check_offer', call.id, { start: '2026-11-20T14:30' }, 'bad')).status, 403);
    const ok = (await (await tool(base, 'check_offer', call.id, { start: '2026-11-20T14:30', provider: 'Dr Kazlauskienė', fee_eur: -1, offer_text: 'Penktadienį 14:30' })).json()) as any;
    assert.equal(ok.result, 'allowed');
    const no = (await (await tool(base, 'check_offer', call.id, { start: '2026-11-20T17:30', fee_eur: 10 })).json()) as any;
    assert.equal(no.result, 'outside_limits');
    assert.match(no.instruction, /Do NOT agree/);
    assert.equal(fakes.tables.call_offers!.length, 2);

    // ask_user waits for the answer typed in the app (screen 08)
    const asking = tool(base, 'ask_user', call.id, { question: 'Check-up or treatment?', options: ['Check-up', 'Treatment'] });
    await waitFor(() => fakes.tables.calls!.find((r) => r.id === call.id)!.status === 'waiting_for_user');
    const ans = await api(base, 'POST', `/calls/${call.id}/answer`, { answer: 'Check-up' });
    assert.equal(ans.json.delivered, true);
    const asked = (await (await asking).json()) as any;
    assert.equal(asked.answer, 'Check-up');
    assert.equal(fakes.tables.calls!.find((r) => r.id === call.id)!.status, 'in_call');

    // no answer within the timeout → the agent is told to call back
    const t0 = Date.now();
    const silent = (await (await tool(base, 'ask_user', call.id, { question: 'Anything else?', options: ['No'] })).json()) as any;
    assert.equal(silent.answer, 'no_answer');
    assert.ok(Date.now() - t0 >= 2900);

    // hint reaches the agent on its next tool call; shield line logged
    await api(base, 'POST', `/calls/${call.id}/hint`, { text: 'Ask for Dr Petrauskas if possible' });
    const shield = (await (await tool(base, 'log_safety', call.id, { asked_for: 'personal_code', asked_text_lt: 'Koks asmens kodas?' })).json()) as any;
    assert.deepEqual(shield.user_hints, ['Ask for Dr Petrauskas if possible']);
    assert.ok(fakes.tables.call_events!.some((ev) => ev.kind === 'shield' && /personal code/.test(ev.text_user_lang)));

    // take over by voice: business leg moves to a conference, user gets a Voice SDK token
    const to = await api(base, 'POST', `/calls/${call.id}/takeover`, { mode: 'direct' });
    assert.equal(to.status, 200, JSON.stringify(to.json));
    assert.ok(to.json.token.split('.').length === 3);
    assert.match(fakes.twilioUpdates.at(-1)!.params.Twiml!, /<Conference[^>]*>dialess-/);
    const join = await twilioPost(base, '/twilio/client', { From: `client:${USER}`, callId: call.id });
    assert.match(await join.text(), /<Conference[^>]*endConferenceOnExit="false"/);
    const stranger = await twilioPost(base, '/twilio/client', { From: 'client:someone-else', callId: call.id });
    assert.match(await stranger.text(), /<Hangup\/>/);
    assert.equal((await api(base, 'POST', `/calls/${call.id}/takeover`, { mode: 'interpret' })).status, 501);
    await api(base, 'POST', `/calls/${call.id}/handback`);
    assert.match(fakes.twilioUpdates.at(-1)!.params.Url!, /\/twilio\/voice\/.+\?resume=1$/);
    const resumed = await twilioPost(base, `/twilio/voice/${call.id}?resume=1`, { CallSid: tc.sid, From: '+37061234567' });
    const resumedTwiml = await resumed.text();
    assert.ok(!resumedTwiml.includes('<Transcription'), 'transcription is started only once');
    assert.match(fakes.registerCalls.at(-1)!.conversation_initiation_client_data.dynamic_variables.resume_context, /Laba diena/);

    // call ends → post-call webhook → Claude result → finished
    await twilioPost(base, `/twilio/status/${call.id}`, { CallSid: tc.sid, CallStatus: 'completed', CallDuration: '72' });
    assert.equal(fakes.tables.calls!.find((r) => r.id === call.id)!.status, 'ended');
    const body = JSON.stringify({
      type: 'post_call_transcription',
      event_timestamp: Math.floor(Date.now() / 1000),
      data: {
        conversation_id: 'conv_123',
        transcript: [{ role: 'agent', message: 'Laba diena!', time_in_call_secs: 1 }],
        conversation_initiation_client_data: { dynamic_variables: { call_id: call.id } },
      },
    });
    const t = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', WEBHOOK_SECRET).update(`${t}.${body}`).digest('hex');
    const bad = await fetch(`${base}/el/post-call`, { method: 'POST', headers: { 'content-type': 'application/json', 'elevenlabs-signature': `t=${t},v0=00` }, body });
    assert.equal(bad.status, 403);
    const pc = await fetch(`${base}/el/post-call`, { method: 'POST', headers: { 'content-type': 'application/json', 'elevenlabs-signature': `t=${t},v0=${sig}` }, body });
    assert.equal(pc.status, 200);

    const finished = await waitFor(() => {
      const c = fakes.tables.calls!.find((r) => r.id === call.id)!;
      return c.status === 'finished' ? c : null;
    });
    assert.equal(finished.outcome, 'done');
    assert.deepEqual(finished.el_conversation_ids, ['conv_123']);
    assert.equal(finished.duration_s, 72);
    const result = fakes.tables.results!.find((r) => r.call_id === call.id)!;
    assert.equal(result.headline, 'Friday 20 Nov, 14:30');
    assert.equal(result.offers.length, 2);
    assert.ok(!JSON.stringify(result).includes('4111 1111 1111 1111'), 'card number masked in result');

    // ended calls refuse live actions
    assert.equal((await api(base, 'POST', `/calls/${call.id}/hint`, { text: 'hi' })).status, 409);

    // busy → failed result without Claude
    const d2 = await api(base, 'POST', '/calls/draft', { request_text: 'Ask the opening hours', to: '+37052123456' });
    await api(base, 'POST', `/calls/${d2.json.call.id}/confirm`);
    await twilioPost(base, `/twilio/status/${d2.json.call.id}`, { CallSid: 'CAbusy', CallStatus: 'busy' });
    const busy = fakes.tables.results!.find((r) => r.call_id === d2.json.call.id)!;
    assert.equal(busy.outcome, 'failed');
    assert.equal(busy.headline, 'The line was busy');

    // Russian call: speech-to-text rejects the language → transcription restarts with another model;
    // no business lines arrive live → the result uses ElevenLabs' transcript from its API.
    const d3 = await api(base, 'POST', '/calls/draft', { request_text: 'Ask if they have napkins', to: '+37052123456', call_language: 'ru' });
    const ru = d3.json.call;
    await api(base, 'POST', `/calls/${ru.id}/confirm`);
    const ruSid = fakes.twilioCalls.at(-1)!.sid;
    const ruVoice = await (await twilioPost(base, `/twilio/voice/${ru.id}`, { CallSid: ruSid, From: '+37061234567' })).text();
    const ruLang = fakes.tables.calls!.find((r) => r.id === ru.id)!.call_language;
    assert.equal(ruLang, 'ru');
    assert.match(ruVoice, /languageCode="ru-RU"[^>]*speechModel="long"|speechModel="long"[^>]*languageCode="ru-RU"/);
    await twilioPost(base, `/twilio/transcription/${ru.id}`, { CallSid: ruSid, TranscriptionEvent: 'transcription-error', TranscriptionError: 'Configuration Rejected by Provider' });
    await waitFor(() => fakes.twilioTranscriptions.find((x) => x.sid === ruSid));
    const restart = fakes.twilioTranscriptions.find((x) => x.sid === ruSid)!;
    assert.equal(restart.params.SpeechModel, 'chirp_2');
    assert.equal(restart.params.StatusCallbackUrl!.endsWith(`/twilio/transcription/${ru.id}`), true);
    fakes.elConversations.push({
      conversation_id: 'conv_ru', status: 'done', metadata: { start_time_unix_secs: Math.floor(Date.now() / 1000) },
      conversation_initiation_client_data: { dynamic_variables: { call_id: ru.id } },
      transcript: [
        { role: 'agent', message: 'Здравствуйте! Я ИИ-помощник.', time_in_call_secs: 1 },
        { role: 'user', message: 'Да, салфетки есть.', time_in_call_secs: 6 },
      ],
    });
    await twilioPost(base, `/twilio/status/${ru.id}`, { CallSid: ruSid, CallStatus: 'completed', CallDuration: '33' });
    const ruBody = JSON.stringify({ type: 'post_call_transcription', data: { conversation_id: 'conv_ru', transcript: [], conversation_initiation_client_data: { dynamic_variables: { call_id: ru.id } } } });
    const ruT = Math.floor(Date.now() / 1000);
    const ruSig = crypto.createHmac('sha256', WEBHOOK_SECRET).update(`${ruT}.${ruBody}`).digest('hex');
    await fetch(`${base}/el/post-call`, { method: 'POST', headers: { 'content-type': 'application/json', 'elevenlabs-signature': `t=${ruT},v0=${ruSig}` }, body: ruBody });
    await waitFor(() => fakes.tables.calls!.find((r) => r.id === ru.id)!.status === 'finished');
    const ruTurns = fakes.tables.call_events!.filter((ev) => ev.call_id === ru.id && ev.kind === 'turn');
    assert.deepEqual(ruTurns.map((ev) => ev.speaker), ['ai', 'business']);
    assert.equal(ruTurns[1]!.text_original, 'Да, салфетки есть.');
    assert.equal(ruTurns[1]!.t_offset_s, 6);
    assert.ok(fakes.tables.calls!.find((r) => r.id === ru.id)!.el_conversation_ids.includes('conv_ru'));

    // 15 delete all history (and the ElevenLabs conversations)
    const del = await api(base, 'DELETE', '/history');
    assert.equal(del.status, 200, JSON.stringify(del.json));
    assert.equal(fakes.tables.calls!.filter((r) => r.user_id === USER).length, 0);
    assert.equal(fakes.tables.call_events!.length, 0);
    assert.deepEqual(fakes.deletedConversations.sort(), ['conv_123', 'conv_ru']);
    if (process.env.E2E_LOGS) console.log(logs());
  } catch (err) {
    console.log(logs());
    throw err;
  }
});

test('simulated call: the dentist demo end to end, answering the question card', async () => {
  fakes.tables.profiles!.length = 0;
  fakes.tables.caller_ids!.length = 0;
  fakes.tables.profiles!.push({ id: USER, display_name: 'Amara Okafor', app_language: 'en', call_language: 'lt', default_max_fee_eur: 0 });
  const { base, logs } = await startServer({ SIMULATE_CALLS: '1', TWILIO_ACCOUNT_SID: '', ELEVENLABS_API_KEY: '', ASK_USER_TIMEOUT_S: '20' });
  try {
    const v = await api(base, 'POST', '/caller-ids', { phone: '+37061234567' });
    assert.equal(v.json.simulated, true);
    await sleep(6200);
    assert.equal((await api(base, 'GET', `/caller-ids/${v.json.caller_id.id}`)).json.caller_id.status, 'verified');

    const dialledBefore = fakes.twilioCalls.length;
    const d = await api(base, 'POST', '/calls/draft', { request_text: 'Move my dentist visit on Wednesday to Friday afternoon, no extra fees', to: '+37052123456' });
    const id = d.json.call.id;
    assert.equal((await api(base, 'POST', `/calls/${id}/confirm`)).status, 200);
    assert.equal(fakes.twilioCalls.length, dialledBefore, 'simulation never dials Twilio');

    const q = await waitFor(() => fakes.tables.call_events!.find((e) => e.call_id === id && e.kind === 'question'), 40_000);
    assert.deepEqual(q.meta.options, ['Check-up', 'Treatment, Dr Petrauskas', "I don't know"]);
    await api(base, 'POST', `/calls/${id}/answer`, { answer: 'Treatment, Dr Petrauskas' });

    const done = await waitFor(() => {
      const c = fakes.tables.calls!.find((r) => r.id === id)!;
      return c.status === 'finished' ? c : null;
    }, 40_000);
    assert.equal(done.outcome, 'done');
    const res = fakes.tables.results!.find((r) => r.call_id === id)!;
    assert.equal(res.headline, 'Friday 20 Nov, 15:15');
    assert.equal(res.details.provider, 'Dr Petrauskas');
    const kinds = fakes.tables.call_events!.filter((e) => e.call_id === id).map((e) => e.kind);
    for (const k of ['system', 'turn', 'shield', 'question', 'answer']) assert.ok(kinds.includes(k), `missing ${k}`);
    const checks = fakes.tables.call_offers!.filter((o) => o.call_id === id);
    assert.deepEqual(checks.map((o) => o.verdict), ['allowed', 'allowed']);
    if (process.env.E2E_LOGS) console.log(logs());
  } catch (err) {
    console.log(logs());
    throw err;
  }
});

test('clarifying questions, redraft, scheduled call inside business hours', async () => {
  fakes.tables.profiles!.length = 0;
  fakes.tables.caller_ids!.length = 0;
  fakes.tables.profiles!.push({ id: USER, display_name: 'Amara Okafor', app_language: 'en', call_language: 'lt', default_max_fee_eur: 0 });
  fakes.tables.caller_ids!.push({ id: crypto.randomUUID(), user_id: USER, phone_e164: '+37061234567', status: 'verified', verified_at: new Date().toISOString() });
  const { base, logs } = await startServer({ SIMULATE_CALLS: '1', TWILIO_ACCOUNT_SID: '', ELEVENLABS_API_KEY: '', SCHEDULE_SWEEP_MS: '200' });
  try {
    // A request without a time or party size gets questions, with tap-able answers, before the card.
    const d1 = await api(base, 'POST', '/calls/draft', { request_text: 'Book a table for Valentine’s Day', to: '+37052123456' });
    assert.equal(d1.status, 201);
    assert.deepEqual(d1.json.clarify, [
      { question: 'What time should the table be?', options: ['18:00–19:00', '19:00–20:30'] },
      { question: 'How many people?', options: [] },
    ]);
    // The redraft with the answers replaces the first draft.
    const d2 = await api(base, 'POST', '/calls/draft', { request_text: 'Book a table for Valentine’s Day. Answers: 19:00–20:30; 2 people', to: '+37052123456', replaces: d1.json.call.id });
    assert.deepEqual(d2.json.clarify, []);
    assert.ok(!fakes.tables.calls!.some((c) => c.id === d1.json.call.id), 'first draft removed');
    const id = d2.json.call.id;
    assert.equal(d2.json.call.call_language, 'lt', 'a +370 number is called in Lithuanian by default');

    // The call language can be picked when drafting and changed on the card.
    const de = await api(base, 'POST', '/calls/draft', { request_text: 'Book a table for 2 at 19:00', to: '+37052123457', call_language: 'de' });
    assert.equal(de.json.call.call_language, 'de');
    const pl = await api(base, 'PATCH', `/calls/${de.json.call.id}`, { call_language: 'pl' });
    assert.equal(pl.json.call.call_language, 'pl');
    assert.equal((await api(base, 'PATCH', `/calls/${de.json.call.id}`, { call_language: 'xx' })).status, 400);

    // Any hour is allowed (a Sunday night too); only past times are refused.
    const sunday = new Date(Date.now() + 7 * 864e5);
    sunday.setUTCDate(sunday.getUTCDate() + ((7 - sunday.getUTCDay()) % 7));
    const sun = sunday.toISOString().slice(0, 10);
    assert.equal((await api(base, 'POST', `/calls/${id}/schedule`, { at: '2020-01-06T10:00' })).json.error, 'in_past');

    const ok = await api(base, 'POST', `/calls/${id}/schedule`, { at: `${sun}T22:30` });
    assert.equal(ok.status, 200);
    assert.ok(ok.json.call.scheduled_for);
    assert.equal(fakes.tables.calls!.find((c) => c.id === id)!.status, 'draft', 'not dialled before its time');

    // When the time comes, the server confirms it by itself (once).
    // (Its own credit: how much the calls above cost depends on how fast the machine is.)
    fakes.tables.balance_ledger!.push({ id: crypto.randomUUID(), user_id: USER, ref: 'topup:schedule-test', kind: 'topup', amount_cents: 1000, created_at: new Date().toISOString() });
    fakes.tables.calls!.find((c) => c.id === id)!.scheduled_for = new Date(Date.now() - 1000).toISOString();
    const started = await waitFor(() => {
      const c = fakes.tables.calls!.find((r) => r.id === id)!;
      return c.status !== 'draft' ? c : null;
    }, 5_000);
    assert.ok(['confirmed', 'ringing', 'in_call'].includes(started.status));
    assert.equal(started.scheduled_for, null);
    await api(base, 'POST', `/calls/${id}/end`);
  } catch (err) {
    console.log(logs());
    throw err;
  }
});

test('balance: welcome credit, per-second charge, empty balance blocks, Stripe top-up', async () => {
  const U2 = '22222222-2222-4222-8222-222222222222';
  const A2 = { authorization: `Bearer user-${U2}`, 'content-type': 'application/json' };
  fakes.tables.profiles!.push({ id: U2, display_name: 'Jonas', app_language: 'en', call_language: 'lt', default_max_fee_eur: 0 });
  fakes.tables.caller_ids!.push({ id: crypto.randomUUID(), user_id: U2, phone_e164: '+37061234568', status: 'verified', verified_at: new Date().toISOString() });
  const WHSEC = 'whsec_test123';
  const { base, logs } = await startServer({
    SIMULATE_CALLS: '1', TWILIO_ACCOUNT_SID: '', ELEVENLABS_API_KEY: '',
    WELCOME_CREDIT_CENTS: '250',
    STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_API_BASE: fakes.url, STRIPE_WEBHOOK_SECRET: WHSEC,
  });
  try {
    // A new account gets its welcome credit once, however often it looks.
    let b = await api(base, 'GET', '/billing', undefined, A2);
    assert.equal(b.status, 200);
    b = await api(base, 'GET', '/billing', undefined, A2);
    assert.equal(b.json.balance_cents, 250);
    assert.equal(b.json.can_call, true);
    assert.equal(b.json.payments, true);
    assert.equal(b.json.test_mode, true);
    assert.deepEqual(b.json.packs_cents, [1000, 2500, 5000]);

    // A finished call is charged per started minute at the price for that number, once, even if 'finished' is reached twice.
    const callId = crypto.randomUUID();
    fakes.tables.calls!.push({ id: callId, user_id: U2, status: 'ended', duration_s: 61, to_e164: '+37061234567', business_name: 'Clinic', ended_at: new Date(Date.now() - 600e3).toISOString(), created_at: new Date().toISOString() });
    // The server's sweep finishes it (a result already exists), which charges it.
    fakes.tables.results!.push({ call_id: callId, user_id: U2, outcome: 'done' });
    await waitFor(() => fakes.tables.calls!.find((c) => c.id === callId)!.status === 'finished', 15_000);
    b = await api(base, 'GET', '/billing', undefined, A2);
    assert.equal(b.json.balance_cents, 250 - 220, '61 s to a Lithuanian mobile from the US number = 2 started minutes at $1.10');
    assert.match(b.json.ledger[0].note, /2 min billed/);
    assert.equal(b.json.ledger[0].kind, 'call');
    assert.equal(b.json.can_call, false);

    // Below one minute of credit, Confirm is refused with 402 and nothing is dialled.
    const d = await api(base, 'POST', '/calls/draft', { request_text: 'Move my dentist appointment to Friday afternoon', to: '+37052123456' }, A2);
    const no = await api(base, 'POST', `/calls/${d.json.call.id}/confirm`, undefined, A2);
    assert.equal(no.status, 402);
    assert.equal(no.json.error, 'insufficient_balance');
    assert.equal(fakes.tables.calls!.find((c) => c.id === d.json.call.id)!.status, 'draft');

    // Top-up: only listed packs, then Stripe Checkout.
    assert.equal((await api(base, 'POST', '/billing/checkout', { amount_cents: 123 }, A2)).status, 400);
    const co = await api(base, 'POST', '/billing/checkout', { amount_cents: 1000 }, A2);
    assert.equal(co.status, 201);
    assert.match(co.json.url, /^https:\/\/checkout\.stripe\.test\//);
    const sess = fakes.stripeSessions.find((x) => x.id === co.json.id)!;
    assert.equal(sess.params['line_items[0][price_data][unit_amount]'], '1000');
    assert.match(sess.params.success_url, /\?topup=\{CHECKOUT_SESSION_ID\}#\/balance$/);

    // Unpaid: syncing adds nothing.
    let sy = await api(base, 'POST', `/billing/checkout/${co.json.id}/sync`, undefined, A2);
    assert.equal(sy.json.paid, false);
    assert.equal(sy.json.billing.balance_cents, 30);

    // A webhook with a bad signature is refused; a good one credits once.
    sess.payment_status = 'paid';
    const event = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: sess.id, payment_status: 'paid', amount_total: 1000, client_reference_id: U2, metadata: {} } } });
    const t = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', WHSEC).update(`${t}.${event}`).digest('hex');
    const bad = await fetch(`${base}/stripe/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=deadbeef` }, body: event });
    assert.equal(bad.status, 400);
    for (let i = 0; i < 2; i++) {
      const ok = await fetch(`${base}/stripe/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${sig}` }, body: event });
      assert.equal(ok.status, 200);
    }
    sy = await api(base, 'POST', `/billing/checkout/${co.json.id}/sync`, undefined, A2);
    assert.equal(sy.json.paid, true);
    assert.equal(sy.json.added, false, 'already credited by the webhook');
    assert.equal(sy.json.billing.balance_cents, 1030);

    // Another user cannot sync someone else's top-up.
    assert.equal((await api(base, 'POST', `/billing/checkout/${co.json.id}/sync`)).status, 404);

    // A refund in Stripe takes the money back off the balance, once, even if Stripe sends it twice.
    sess.payment_intent = 'pi_test1';
    const sendEvent = async (obj: unknown) => {
      const body = JSON.stringify(obj);
      const ts = Math.floor(Date.now() / 1000);
      const sg = crypto.createHmac('sha256', WHSEC).update(`${ts}.${body}`).digest('hex');
      return fetch(`${base}/stripe/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${ts},v1=${sg}` }, body });
    };
    for (let i = 0; i < 2; i++) {
      assert.equal((await sendEvent({ type: 'charge.refunded', data: { object: { id: 'ch_1', payment_intent: 'pi_test1', amount_refunded: 300 } } })).status, 200);
    }
    // A second partial refund only takes the difference.
    await sendEvent({ type: 'charge.refunded', data: { object: { id: 'ch_1', payment_intent: 'pi_test1', amount_refunded: 400 } } });
    b = await api(base, 'GET', '/billing', undefined, A2);
    assert.equal(b.json.balance_cents, 1030 - 400);
    assert.equal(b.json.ledger[0].kind, 'refund');

    // Now the call goes through, capped to what the balance covers.
    const yes = await api(base, 'POST', `/calls/${d.json.call.id}/confirm`, undefined, A2);
    assert.equal(yes.status, 200);
    await api(base, 'POST', `/calls/${d.json.call.id}/end`, undefined, A2);
  } catch (err) {
    console.log(logs());
    throw err;
  }
});

test('launch safeguards: welcome needs a phone, daily limit survives deleting history, number checks are limited, account deletion', async () => {
  const U3 = '33333333-3333-4333-8333-333333333333';
  const U4 = '44444444-4444-4444-8444-444444444444';
  const A3 = { authorization: `Bearer user-${U3}-nophone`, 'content-type': 'application/json' };
  const A4 = { authorization: `Bearer user-${U4}`, 'content-type': 'application/json' };
  for (const id of [U3, U4]) fakes.tables.profiles!.push({ id, display_name: 'Test', app_language: 'en', call_language: 'lt', default_max_fee_eur: 0 });
  for (const id of [U3, U4]) fakes.tables.caller_ids!.push({ id: crypto.randomUUID(), user_id: id, phone_e164: '+37061234569', status: 'verified', verified_at: new Date().toISOString() });
  const { base, logs } = await startServer({ SIMULATE_CALLS: '1', TWILIO_ACCOUNT_SID: '', ELEVENLABS_API_KEY: '', MAX_CALLS_PER_DAY: '1', WELCOME_CREDIT_CENTS: '200' });
  try {
    // No phone confirmed by SMS: no free credit, and Confirm says how to get it.
    const b3 = await api(base, 'GET', '/billing', undefined, A3);
    assert.equal(b3.json.balance_cents, 0);
    assert.equal(b3.json.welcome_needs_phone, true);
    const d3 = await api(base, 'POST', '/calls/draft', { request_text: 'Move my dentist appointment to Friday afternoon', to: '+37052123456' }, A3);
    const c3 = await api(base, 'POST', `/calls/${d3.json.call.id}/confirm`, undefined, A3);
    assert.equal(c3.status, 402);
    assert.equal(c3.json.welcome_needs_phone, true);

    // With a confirmed phone: credit once.
    const b4 = await api(base, 'GET', '/billing', undefined, A4);
    assert.equal(b4.json.balance_cents, 200);
    assert.equal(b4.json.welcome_needs_phone, false);

    // One call a day; deleting the history does not reset it.
    const d1 = await api(base, 'POST', '/calls/draft', { request_text: 'Move my dentist appointment to Friday afternoon', to: '+37052123456' }, A4);
    assert.equal((await api(base, 'POST', `/calls/${d1.json.call.id}/confirm`, undefined, A4)).status, 200);
    await api(base, 'POST', `/calls/${d1.json.call.id}/end`, undefined, A4);
    await waitFor(() => fakes.tables.calls!.find((c) => c.id === d1.json.call.id)?.status === 'finished', 15_000);
    assert.equal((await api(base, 'DELETE', '/history', undefined, A4)).status, 200);
    assert.ok(!fakes.tables.calls!.some((c) => c.user_id === U4));
    const d2 = await api(base, 'POST', '/calls/draft', { request_text: 'Move my dentist appointment to Friday afternoon', to: '+37052123456' }, A4);
    const again = await api(base, 'POST', `/calls/${d2.json.call.id}/confirm`, undefined, A4);
    assert.equal(again.status, 429);
    assert.equal(again.json.error, 'daily_limit');
    // The start rows don't show in the balance history.
    const b4b = await api(base, 'GET', '/billing', undefined, A4);
    assert.ok(b4b.json.ledger.every((l: any) => l.amount_cents !== 0));

    // "Verify my number" makes a phone ring, so it is limited to 3 a day per user.
    for (let i = 0; i < 3; i++) assert.equal((await api(base, 'POST', '/caller-ids', { phone: `+3706123400${i}` }, A3)).status, 201);
    const fourth = await api(base, 'POST', '/caller-ids', { phone: '+37061234009' }, A3);
    assert.equal(fourth.status, 429);

    // Delete account: every row of the user goes, the sign-in too.
    assert.equal((await api(base, 'DELETE', '/account', undefined, A4)).status, 200);
    for (const t of ['profiles', 'calls', 'caller_ids', 'balance_ledger']) {
      assert.ok(!fakes.tables[t]!.some((r) => r.user_id === U4 || (t === 'profiles' && r.id === U4)), `${t} emptied`);
    }
    // Signing up again with the same phone number does not give the free credit again.
    fakes.tables.profiles!.push({ id: U4, display_name: 'Test', app_language: 'en', call_language: 'lt', default_max_fee_eur: 0 });
    const again4 = await api(base, 'GET', '/billing', undefined, A4);
    assert.equal(again4.json.balance_cents, 0);
    assert.ok(fakes.tables.welcome_claims!.length >= 1);
    assert.ok(fakes.tables.welcome_claims!.every((c) => !String(c.key).includes('3706')), 'claims store a hash, not the number');
  } catch (err) {
    console.log(logs());
    throw err;
  }
});

test('ID check: new accounts verify an ID before calling, the name comes from the ID and is used on calls', async () => {
  const U5 = '55555555-5555-4555-8555-555555555555';
  const A5 = { authorization: `Bearer user-${U5}`, 'content-type': 'application/json' };
  fakes.tables.profiles!.push({ id: U5, display_name: 'Spammy Name', app_language: 'en', call_language: 'lt', default_max_fee_eur: 0, id_check_required: true, name_verified: false });
  fakes.tables.caller_ids!.push({ id: crypto.randomUUID(), user_id: U5, phone_e164: '+37061234570', status: 'verified', verified_at: new Date().toISOString() });
  const WHSEC = 'whsec_test_id';
  const { base, logs } = await startServer({
    SIMULATE_CALLS: '1', TWILIO_ACCOUNT_SID: '', ELEVENLABS_API_KEY: '', WELCOME_CREDIT_CENTS: '500',
    STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_API_BASE: fakes.url, STRIPE_WEBHOOK_SECRET: WHSEC,
  });
  const sendEvent = async (obj: unknown) => {
    const body = JSON.stringify(obj);
    const ts = Math.floor(Date.now() / 1000);
    const sg = crypto.createHmac('sha256', WHSEC).update(`${ts}.${body}`).digest('hex');
    return fetch(`${base}/stripe/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': `t=${ts},v1=${sg}` }, body });
  };
  const req = { request_text: 'Move my dentist appointment to Friday afternoon', to: '+37052123456' };
  try {
    let id = await api(base, 'GET', '/identity', undefined, A5);
    assert.equal(id.json.required, true);
    assert.equal(id.json.status, 'none');

    // No call card until the ID is verified.
    const blocked = await api(base, 'POST', '/calls/draft', req, A5);
    assert.equal(blocked.status, 403);
    assert.equal(blocked.json.error, 'id_required');

    // Start: a Stripe Identity session for a passport, ID card or licence, with a live selfie.
    const st = await api(base, 'POST', '/identity/start', { return_to: 'dialess://id' }, A5);
    assert.equal(st.status, 201);
    assert.match(st.json.url, /^https:\/\/verify\.stripe\.test\//);
    const vs = fakes.idSessions.find((x) => x.id === st.json.id)!;
    assert.deepEqual(vs.types, ['passport', 'id_card', 'driving_license']);
    assert.equal(vs.params['options[document][require_matching_selfie]'], 'true');
    assert.match(vs.params.return_url, /\?idcheck=done&back=dialess%3A%2F%2Fid#\/id$/);
    // Asking again while it waits reuses the same link.
    assert.equal((await api(base, 'POST', '/identity/start', {}, A5)).json.id, st.json.id);

    // A failed attempt shows a reason and still blocks calls.
    vs.last_error = { code: 'selfie_face_mismatch', reason: 'x' };
    id = await api(base, 'POST', '/identity/sync', undefined, A5);
    assert.equal(id.json.required, true);
    assert.match(id.json.error, /selfie did not match/);

    // Verified (webhook): the name on the passport (in capitals) becomes the profile name.
    vs.status = 'verified'; vs.last_error = null;
    vs.verified_outputs = { first_name: 'JONAS', last_name: 'PETRAITIS-KAZLAUSKAS' };
    assert.equal((await sendEvent({ type: 'identity.verification_session.verified', data: { object: { id: vs.id, status: 'verified', metadata: { user_id: U5 }, last_error: null, last_verification_report: null } } })).status, 200);
    const prof = fakes.tables.profiles!.find((p) => p.id === U5)!;
    assert.equal(prof.display_name, 'Jonas Petraitis-Kazlauskas');
    assert.equal(prof.name_verified, true);
    id = await api(base, 'GET', '/identity', undefined, A5);
    assert.deepEqual([id.json.required, id.json.verified, id.json.name], [false, true, 'Jonas Petraitis-Kazlauskas']);
    assert.equal((await api(base, 'POST', '/identity/start', {}, A5)).status, 409);

    // Now calls work, and the AI introduces the user by the verified name.
    const d = await api(base, 'POST', '/calls/draft', req, A5);
    assert.equal(d.status, 201);
    assert.ok(JSON.stringify(fakes.claudeRequests.at(-1)).includes('Jonas Petraitis-Kazlauskas'));

    // Deleting the account asks Stripe to delete the ID data.
    assert.equal((await api(base, 'DELETE', '/account', undefined, A5)).status, 200);
    assert.equal(vs.redacted, true);
    assert.ok(!fakes.tables.identity_checks!.some((r) => r.user_id === U5));
  } catch (err) {
    console.log(logs());
    throw err;
  }
});

test('stats page: only the owner can read the numbers', async () => {
  const OWNER = '66666666-6666-4666-8666-666666666666';
  const OTHER = '77777777-7777-4777-8777-777777777777';
  // The fake auth gives every user a phone derived from their id (see fakes.ts).
  const digits = String(parseInt(crypto.createHash('sha256').update(OWNER).digest('hex').slice(0, 7), 16)).padStart(8, '0').slice(0, 8);
  const ownerPhone = '+3706' + digits.slice(1);
  const now = new Date().toISOString();
  fakes.tables.profiles!.push({ id: OWNER, created_at: now, app_language: 'ru' }, { id: OTHER, created_at: now, app_language: 'en' });
  fakes.tables.calls!.push(
    { id: crypto.randomUUID(), user_id: OTHER, business_name: 'Dentist', to_e164: '+37052123456', call_language: 'lt', status: 'finished', outcome: 'done', duration_s: 90, created_at: now, confirmed_at: now },
    { id: crypto.randomUUID(), user_id: OTHER, business_name: 'Salon', to_e164: '+37052123457', call_language: 'lt', status: 'finished', outcome: 'failed', duration_s: 30, created_at: now, confirmed_at: now },
    { id: crypto.randomUUID(), user_id: OTHER, business_name: 'Draft', to_e164: '+37052123458', call_language: 'lt', status: 'draft', outcome: null, duration_s: null, created_at: now, confirmed_at: null },
  );
  fakes.tables.topups!.push({ stripe_session_id: 'cs_stats', user_id: OTHER, amount_cents: 1000, currency: 'usd', status: 'paid', created_at: now, paid_at: now });
  const { base, logs } = await startServer({ SIMULATE_CALLS: '1', TWILIO_ACCOUNT_SID: '', ELEVENLABS_API_KEY: '', ADMIN_PHONES: ownerPhone });
  try {
    const page = await fetch(`${base}/admin`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Dialess stats/);
    assert.equal((await api(base, 'GET', '/admin/stats', undefined, {})).status, 401);
    assert.equal((await api(base, 'GET', '/admin/stats', undefined, { authorization: `Bearer user-${OTHER}` })).status, 403);
    assert.equal((await api(base, 'GET', '/admin/me', undefined, { authorization: `Bearer user-${OTHER}` })).json.admin, false);
    const s = await api(base, 'GET', '/admin/stats?days=7', undefined, { authorization: `Bearer user-${OWNER}` });
    assert.equal(s.status, 200);
    assert.ok(s.json.users.total >= 2);
    assert.ok(s.json.calls.placed >= 2);
    assert.ok(s.json.calls.outcomes.done >= 1 && s.json.calls.outcomes.failed >= 1);
    assert.ok(s.json.money.revenue_cents >= 1000);
    assert.ok(s.json.series.length >= 7);
    assert.ok(!s.json.recent_calls.some((c: any) => c.business === 'Draft'));
    assert.ok(!JSON.stringify(s.json).includes('+37052123456'), 'numbers are masked');
  } catch (err) {
    console.log(logs());
    throw err;
  }
});

test('try again is charged and counted, late scheduled calls are not dialled, places called together are held', async () => {
  const U = '77777777-7777-4777-8777-777777777777';
  const A = { authorization: `Bearer user-${U}`, 'content-type': 'application/json' };
  fakes.tables.profiles!.push({ id: U, display_name: 'Amara Okafor', app_language: 'en', call_language: 'lt', default_max_fee_eur: 0 });
  fakes.tables.caller_ids!.push({ id: crypto.randomUUID(), user_id: U, phone_e164: '+37061234577', status: 'verified', verified_at: new Date().toISOString() });
  const { base, logs } = await startServer({ SCHEDULE_SWEEP_MS: '200', WELCOME_CREDIT_CENTS: '2000' });
  const row = (id: string) => fakes.tables.calls!.find((c) => c.id === id)!;
  const ledger = (id: string, kind: string) => fakes.tables.balance_ledger!.filter((l) => l.call_id === id && l.kind === kind);
  try {
    await api(base, 'GET', '/billing', undefined, A);
    const id = (await api(base, 'POST', '/calls/draft', { request_text: 'Move my appointment to Friday afternoon', to: '+37052123456' }, A)).json.call.id;

    // The card shows whose number is used.
    assert.equal((await api(base, 'POST', `/calls/${id}/confirm`, undefined, A)).status, 200);
    assert.ok(fakes.tables.call_events!.some((e) => e.call_id === id && /from your number \+370 612/.test(e.text_user_lang)));

    // It connected, talked for 30 s and failed: charged once.
    const finishFailed = async () => {
      Object.assign(row(id), { status: 'ended', ended_at: new Date(Date.now() - 600e3).toISOString(), duration_s: 30, outcome: 'failed' });
      if (!fakes.tables.results!.some((r) => r.call_id === id)) fakes.tables.results!.push({ call_id: id, user_id: U, outcome: 'failed' });
      await waitFor(() => row(id).status === 'finished', 15_000);
    };
    await finishFailed();
    await waitFor(() => ledger(id, 'call').length === 1);

    // "Try again in 15 minutes": the same call, planned, with its attempt remembered.
    assert.equal((await api(base, 'POST', `/calls/${id}/retry`, { in_minutes: 2 }, A)).status, 400);
    const again = await api(base, 'POST', `/calls/${id}/retry`, { in_minutes: 15 }, A);
    assert.equal(again.status, 200);
    assert.equal(again.json.call.status, 'draft');
    const inMin = (new Date(again.json.call.scheduled_for).getTime() - Date.now()) / 60_000;
    assert.ok(inMin > 14 && inMin <= 15, `planned in ${inMin} min`);
    assert.equal(again.json.call.agent_notes.attempt, 2);
    assert.equal(again.json.call.agent_notes.earlier_s, 30);

    // Its time comes: dialled, counted and charged as a second call.
    // (The simulate-mode servers of the tests above share this database: they must not take it.)
    const dialled = fakes.twilioCalls.length;
    row(id).scheduled_for = new Date(Date.now() - 1000).toISOString();
    await waitFor(() => row(id).status !== 'draft', 5_000);
    await waitFor(() => fakes.twilioCalls.length === dialled + 1);
    assert.equal(ledger(id, 'adjust').length, 2, 'both attempts count towards the daily limit');
    await finishFailed();
    await waitFor(() => ledger(id, 'call').length === 2);

    // The server was down at the planned time: hours later the call is not dialled, and says why.
    const late = (await api(base, 'POST', '/calls/draft', { request_text: 'Move my appointment to Friday afternoon', to: '+37052123456' }, A)).json.call.id;
    const before = fakes.twilioCalls.length;
    row(late).scheduled_for = new Date(Date.now() - 5 * 3600e3).toISOString();
    await waitFor(() => row(late).agent_notes.schedule_problem, 5_000);
    assert.equal(row(late).status, 'draft');
    assert.equal(row(late).scheduled_for, null);
    assert.equal(fakes.twilioCalls.length, before);

    // A new time (on the user's own clock) clears the problem.
    const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    const s = await api(base, 'POST', `/calls/${late}/schedule`, { at: `${day}T09:00`, tz: 'Asia/Tokyo' }, A);
    assert.equal(new Date(s.json.call.scheduled_for).toISOString(), `${day}T00:00:00.000Z`);
    assert.equal(s.json.call.agent_notes.schedule_problem, undefined);

    // Several places at once: an offer inside the limits is held, not booked.
    const h = (await api(base, 'POST', '/calls/draft', { request_text: 'Move my appointment to Friday afternoon', to: '+37052123458', hold_only: true }, A)).json.call;
    assert.equal(h.agent_notes.hold_only, true);
    row(h.id).status = 'in_call';
    const held = await (await tool(base, 'check_offer', h.id, { start: '2026-11-20T14:30', fee_eur: 0 })).json() as any;
    assert.equal(held.result, 'allowed');
    assert.match(held.instruction, /do NOT book/);
    // Fees in the business's own currency are compared in dollars; an unknown currency is never accepted.
    row(h.id).limits = { ...row(h.id).limits, max_extra_fee_eur: 10 };
    const fee = async (b: object) => ((await (await tool(base, 'check_offer', h.id, { start: '2026-11-20T14:30', ...b })).json()) as any).result;
    assert.equal(await fee({ fee_eur: 30, fee_currency: 'PLN' }), 'allowed');
    assert.equal(await fee({ fee_eur: 10, fee_currency: 'GBP' }), 'outside_limits');
    assert.equal(await fee({ fee_eur: 1, fee_currency: 'XYZ' }), 'outside_limits');

    // The call that books the picked place is a normal one; letting go of a hold is only a message.
    Object.assign(row(h.id), { status: 'finished', outcome: 'needs_ok' });
    const offer = fakes.tables.call_offers!.find((o) => o.call_id === h.id)!;
    const book = await api(base, 'POST', `/calls/${h.id}/callback`, { offer_id: offer.id }, A);
    assert.equal(book.status, 201, JSON.stringify(book.json));
    assert.equal(row(book.json.call.id).agent_notes.hold_only, undefined);
    Object.assign(row(book.json.call.id), { status: 'finished', outcome: 'failed' });
    const rel = await api(base, 'POST', `/calls/${h.id}/callback`, { choice: 'Release the hold', release: true }, A);
    assert.equal(rel.json.call.agent_notes.kind, 'personal');
    assert.deepEqual(rel.json.call.limits.time_windows, []);
    Object.assign(row(rel.json.call.id), { status: 'finished', outcome: 'failed' });

    // A call back that can't start (empty balance) leaves nothing behind.
    fakes.tables.balance_ledger!.push({ id: crypto.randomUUID(), user_id: U, kind: 'adjust', amount_cents: -100000, ref: 'test:empty', created_at: new Date().toISOString() });
    const n = fakes.tables.calls!.length;
    assert.equal((await api(base, 'POST', `/calls/${h.id}/callback`, { choice: 'Book it' }, A)).status, 402);
    assert.equal(fakes.tables.calls!.length, n);

    // Notifications are saved, so they survive a restart.
    await api(base, 'POST', '/push/subscribe', { subscription: { endpoint: 'https://push.example/1', keys: { p256dh: 'a', auth: 'b' } } }, A);
    await waitFor(() => fakes.tables.push_subscriptions?.some((p) => p.user_id === U));
  } catch (err) {
    console.log(logs());
    throw err;
  }
});

test('a call that shows your own number is never repeated from the Dialess number without asking', async () => {
  const U = '88888888-8888-4888-8888-888888888888';
  const A = { authorization: `Bearer user-${U}`, 'content-type': 'application/json' };
  const OWN = '+37061234588';
  fakes.tables.profiles!.push({ id: U, display_name: 'Amara Okafor', app_language: 'en', call_language: 'lt', default_max_fee_eur: 0 });
  fakes.tables.caller_ids!.push({ id: crypto.randomUUID(), user_id: U, phone_e164: OWN, status: 'verified', verified_at: new Date().toISOString() });
  const { base, logs } = await startServer({ WELCOME_CREDIT_CENTS: '2000', DIALESS_NUMBER: '+16085550100' });
  const row = (id: string) => fakes.tables.calls!.find((c) => c.id === id)!;
  try {
    await api(base, 'GET', '/billing', undefined, A);
    const id = (await api(base, 'POST', '/calls/draft', { request_text: 'Move my appointment to Friday afternoon', to: '+37052123456' }, A)).json.call.id;
    const n = fakes.twilioCalls.length;
    assert.equal((await api(base, 'POST', `/calls/${id}/confirm`, undefined, A)).status, 200);
    assert.equal(fakes.twilioCalls[n]!.From, OWN);

    // The network refuses it before it rings.
    await twilioPost(base, `/twilio/status/${id}`, { CallSid: fakes.twilioCalls[n]!.sid, CallStatus: 'failed' });
    await waitFor(() => row(id).status === 'finished');
    assert.equal(fakes.twilioCalls.length, n + 1, 'not dialled again from another number');
    const res = fakes.tables.results!.find((r) => r.call_id === id)!;
    assert.equal(res.failure.reason, 'caller_blocked');

    // They choose the Dialess number: the card comes back with it, and is dialled only when confirmed.
    const back = await api(base, 'POST', `/calls/${id}/retry`, { from_dialess: true }, A);
    assert.equal(back.json.call.status, 'draft');
    assert.equal(fakes.twilioCalls.length, n + 1);
    assert.equal((await api(base, 'POST', `/calls/${id}/confirm`, undefined, A)).status, 200);
    assert.equal(fakes.twilioCalls[n + 1]!.From, '+16085550100');
  } catch (err) {
    console.log(logs());
    throw err;
  }
});
