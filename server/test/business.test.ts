// Dialess for business, end to end: the real server against fake Supabase/Twilio/ElevenLabs/Claude.
// A business signs up, sets up the receptionist, gets its number, and a caller rings it: the AI answers,
// takes a message, tries to put the caller through, comes back, and the call lands in the log.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import net from 'node:net';
import { startFakes, type Fakes } from './fakes.ts';

const OWNER = '22222222-2222-4222-8222-222222222222';
const PERSON = '33333333-3333-4333-8333-333333333333';
const AUTH = { authorization: `Bearer user-${OWNER}`, 'content-type': 'application/json' };
const TWILIO_TOKEN = 'tw-auth-token';
const WEBHOOK_SECRET = 'wsec_biz';
const TOOL_SECRET = 'tool-secret-biz';
const NUMBER = '+13395550100';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise<number>((resolve) => { const s = net.createServer().listen(0, () => { const p = (s.address() as net.AddressInfo).port; s.close(() => resolve(p)); }); });

const procs: ChildProcess[] = [];
let fakes: Fakes;
after(async () => { for (const p of procs) p.kill(); await fakes?.close(); });

async function startServer(extra: Record<string, string> = {}) {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const env: Record<string, string> = {
    PATH: process.env.PATH || '', PORT: String(port), PUBLIC_URL: base,
    SUPABASE_URL: fakes.url, SUPABASE_SERVICE_KEY: 'sb_secret_test', SUPABASE_ANON_KEY: 'anon-test',
    ANTHROPIC_API_KEY: 'sk-test', ANTHROPIC_API_BASE: fakes.url,
    TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: TWILIO_TOKEN, TWILIO_API_BASE: fakes.url,
    ELEVENLABS_API_KEY: 'xi-test', ELEVENLABS_API_BASE: fakes.url, ELEVENLABS_AGENT_ID: 'agent_test',
    ELEVENLABS_RECEPTION_AGENT_ID: 'ragent_test', ELEVENLABS_WEBHOOK_SECRET: WEBHOOK_SECRET, TOOL_SECRET,
    RECEPTION_NUMBERS: NUMBER, RESULT_WAIT_S: '2', DIALESS_NUMBER: '+13392307521',
    ...extra,
  };
  const p = spawn(process.execPath, ['src/index.ts'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  let out = '';
  p.stdout!.on('data', (d) => (out += d));
  p.stderr!.on('data', (d) => (out += d));
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/health`)).ok) return { base, logs: () => out }; } catch {}
    await sleep(100);
  }
  throw new Error(`server did not start:\n${out}`);
}

const twilioSig = (url: string, params: Record<string, string>) =>
  crypto.createHmac('sha1', TWILIO_TOKEN).update(url + Object.keys(params).sort().map((k) => k + params[k]).join('')).digest('base64');
async function twilioPost(base: string, path: string, params: Record<string, string>, badSig = false) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': badSig ? 'nope' : twilioSig(base + path, params) },
    body: new URLSearchParams(params).toString(),
  });
  return { status: r.status, text: await r.text() };
}
const rToken = (id: string) => crypto.createHmac('sha256', TOOL_SECRET).update(`tool:rc:${id}`).digest('hex');
async function rtool(base: string, name: string, id: string, body: Record<string, unknown>, token = rToken(id)) {
  const r = await fetch(`${base}/el/rtools/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-dialess-token': token }, body: JSON.stringify({ reception_call_id: id, ...body }) });
  return { status: r.status, json: (await r.json().catch(() => ({}))) as any };
}
async function api(base: string, method: string, path: string, body?: unknown, headers: Record<string, string> = AUTH) {
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: (await r.json().catch(() => ({}))) as any };
}
async function waitFor<T>(fn: () => T | undefined | null | false, ms = 10_000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) { const v = fn(); if (v) return v; if (Date.now() > until) throw new Error('timed out waiting'); await sleep(50); }
}

test('business: sign-up choice → setup → number → incoming call → message → transfer → log', async () => {
  fakes = await startFakes();
  fakes.tables.profiles!.push({ id: OWNER, display_name: 'Rūta', app_language: 'en' }, { id: PERSON, display_name: 'Amara', app_language: 'en' });
  fakes.ownedNumbers.push({ sid: 'PNbiz1', phone: NUMBER });
  const { base, logs } = await startServer();
  try {
    // Personal accounts can't use the business endpoints.
    const personal = { authorization: `Bearer user-${PERSON}`, 'content-type': 'application/json' };
    assert.equal((await api(base, 'GET', '/business', undefined, personal)).json.error, 'not_business');

    // Sign-up choice: business, with its name.
    assert.equal((await api(base, 'POST', '/account/type', { account_type: 'nope' })).status, 400);
    const t = await api(base, 'POST', '/account/type', { account_type: 'business', business_name: 'Baltic Cuts' });
    assert.equal(t.status, 200, JSON.stringify(t.json));
    assert.equal(t.json.profile.account_type, 'business');
    assert.equal(t.json.business.name, 'Baltic Cuts');

    // Setup: not live until the business has info and a number.
    let g = await api(base, 'GET', '/business');
    assert.equal(g.status, 200);
    assert.ok(g.json.gaps.length >= 2);
    assert.match(g.json.first_message, /dirbtinio intelekto asistentas – Baltic Cuts/); // AI disclosure first, in Lithuanian
    const allDay = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [['00:00', '24:00']]]));
    const saved = await api(base, 'PATCH', '/business', {
      about: 'Hair salon in Vilnius old town.', services: 'Haircut 25 €\nColour from 60 €', faq: 'Parking: in the yard.',
      hours: allDay, transfer_phone: '+370 612 00000', languages: ['lt', 'en', 'xx'], greeting: 'Kuo galiu padėti?',
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    assert.deepEqual(saved.json.business.languages, ['lt', 'en']);
    assert.equal(saved.json.business.transfer_phone, '+37061200000');
    assert.equal(saved.json.can_transfer_now, true);
    assert.equal((await api(base, 'PATCH', '/business', { transfer_phone: '12' })).json.error, 'invalid_number');
    const on1 = await api(base, 'PATCH', '/business', { receptionist_on: true });
    assert.equal(on1.json.error, 'setup_incomplete');

    // The number: the first month is paid up front.
    const noMoney = await api(base, 'POST', '/business/number');
    assert.equal(noMoney.status, 402);
    fakes.tables.balance_ledger!.push({ id: crypto.randomUUID(), user_id: OWNER, ref: 'topup:test', kind: 'topup', amount_cents: 5000, created_at: new Date().toISOString() });
    const num = await api(base, 'POST', '/business/number');
    assert.equal(num.status, 200, JSON.stringify(num.json));
    assert.equal(num.json.business.phone_e164, NUMBER);
    const wired = fakes.numberConfigs.find((c) => c.sid === 'PNbiz1')!;
    assert.equal(wired.params.VoiceUrl, `${base}/twilio/incoming`);
    assert.equal(wired.params.StatusCallback, `${base}/twilio/incoming-status`);
    assert.ok(fakes.tables.balance_ledger!.some((l) => l.user_id === OWNER && l.amount_cents === -1500 && /^reception-month:/.test(l.ref)));
    assert.equal((await api(base, 'POST', '/business/number')).json.business.phone_e164, NUMBER); // the same number again, no second charge
    assert.equal(fakes.tables.balance_ledger!.filter((l) => /^reception-month:/.test(l.ref)).length, 1);
    const on = await api(base, 'PATCH', '/business', { receptionist_on: true });
    assert.equal(on.status, 200, JSON.stringify(on.json));
    assert.equal(on.json.live, true);

    // A caller rings. Bad signatures are refused; the AI receptionist answers.
    assert.equal((await twilioPost(base, '/twilio/incoming', { From: '+37061234567', To: NUMBER, CallSid: 'CAin1' }, true)).status, 403);
    const ans = await twilioPost(base, '/twilio/incoming', { From: '+37061234567', To: NUMBER, CallSid: 'CAin1' });
    assert.equal(ans.status, 200);
    assert.match(ans.text, /<Stream/);
    const reg = fakes.registerCalls.at(-1)!;
    assert.equal(reg.agent_id, 'ragent_test');
    assert.equal(reg.direction, 'inbound');
    const vars = reg.conversation_initiation_client_data.dynamic_variables;
    assert.match(vars.first_message, /^Laba diena! Jums atsiliepia dirbtinio intelekto asistentas – Baltic Cuts\. Pokalbis užrašomas tekstu/);
    assert.match(vars.services, /Haircut 25/);
    assert.equal(vars.open_now, 'open now');
    assert.equal(vars.owner_language, 'English');
    assert.equal(reg.conversation_initiation_client_data.conversation_config_override.agent.language, 'lt');
    const rcId = vars.reception_call_id;
    assert.ok(fakes.tables.reception_calls!.find((r) => r.id === rcId && r.status === 'in_call'));

    // Tools: a bad token is refused; a message is saved (card numbers masked); the owner gets an SMS if they asked.
    await api(base, 'PATCH', '/business', { notify_sms: true, notify_phone: '+37060000001' });
    assert.equal((await rtool(base, 'take_message', rcId, { caller_name: 'Jonas', message: 'x' }, 'bad')).status, 403);
    const msg = await rtool(base, 'take_message', rcId, { caller_name: 'Jonas', callback_phone: '', message: 'Call me back about colour. Card 4111 1111 1111 1111', urgent: true });
    assert.equal(msg.json.result, 'saved');
    const req1 = fakes.tables.reception_requests!.find((r) => r.call_id === rcId)!;
    assert.equal(req1.caller_phone, '+37061234567');
    assert.equal(req1.urgent, true);
    assert.ok(!/4111 1111/.test(req1.text));
    const sms = await waitFor(() => fakes.sms.find((s) => s.To === '+37060000001'));
    assert.equal(sms.From, NUMBER);
    assert.match(sms.Body!, /Urgent message: Jonas/);

    // A booking outside the opening hours is refused, so the AI asks for another time.
    await api(base, 'PATCH', '/business', { hours: { ...allDay, '0': [] } });
    const sunday = await rtool(base, 'request_booking', rcId, { caller_name: 'Jonas', service: 'Haircut', preferred_time: '2026-11-29T10:00' });
    assert.equal(sunday.json.result, 'outside_hours');
    await api(base, 'PATCH', '/business', { hours: allDay });

    // Transfer to a person: the call moves to a <Dial> with a whisper; nobody answers, so the AI comes back.
    const tr = await rtool(base, 'transfer_to_human', rcId, { caller_name: 'Jonas', reason: 'Nori pasikalbėti su meistre' });
    assert.equal(tr.json.result, 'transferring');
    const upd = await waitFor(() => fakes.twilioUpdates.find((u) => u.sid === 'CAin1' && /<Dial/.test(u.params.Twiml || '')), 6000);
    assert.match(upd.params.Twiml!, /callerId="\+13395550100"/);
    assert.match(upd.params.Twiml!, /<Number url="[^"]+\/twilio\/reception\/whisper\/[^"]+"[^>]*>\+37061200000<\/Number>/);
    const wh = await twilioPost(base, `/twilio/reception/whisper/${rcId}`, { CallSid: 'CAleg' });
    assert.match(wh.text, /Dialess perduoda skambutį\. Jonas Nori pasikalbėti su meistre/);
    const back = await twilioPost(base, `/twilio/reception/after-transfer/${rcId}`, { CallSid: 'CAin1', DialCallStatus: 'no-answer' });
    assert.match(back.text, /<Stream/);
    const reg2 = fakes.registerCalls.at(-1)!.conversation_initiation_client_data.dynamic_variables;
    assert.match(reg2.first_message, /niekas negali atsiliepti/);
    assert.match(reg2.transfer_rule, /not possible/);

    // ElevenLabs sends the transcript; Twilio says the call is over: log entry, summary, charge.
    const body = JSON.stringify({
      type: 'post_call_transcription',
      data: {
        conversation_id: 'conv_r1',
        conversation_initiation_client_data: { dynamic_variables: { reception_call_id: rcId } },
        transcript: [
          { role: 'agent', message: vars.first_message, time_in_call_secs: 0 },
          { role: 'user', message: 'Kada dirbate šeštadienį?', time_in_call_secs: 5 },
          { role: 'agent', message: 'Šeštadienį dirbame visą dieną.', time_in_call_secs: 8 },
        ],
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', WEBHOOK_SECRET).update(`${ts}.${body}`).digest('hex');
    assert.equal((await fetch(`${base}/el/post-call`, { method: 'POST', headers: { 'content-type': 'application/json', 'elevenlabs-signature': `t=${ts},v0=${sig}` }, body })).status, 200);
    await twilioPost(base, '/twilio/incoming-status', { CallSid: 'CAin1', CallStatus: 'completed', CallDuration: '95' });
    const done = await waitFor(() => fakes.tables.reception_calls!.find((r) => r.id === rcId && r.status === 'finished'));
    assert.equal(done.outcome, 'message');
    assert.equal(done.caller_name, 'Jonas');
    assert.equal(done.summary, 'Asked when the salon is open and left a message.');
    assert.equal(done.transcript.length, 3);
    assert.equal(done.transcript[1].speaker, 'caller');
    assert.equal(done.transcript[1].translated, 'EN line 2');
    assert.equal(done.cost_cents, Math.ceil((95 * 25) / 60));
    assert.ok(fakes.tables.balance_ledger!.some((l) => l.ref === `reception:${rcId}` && l.amount_cents === -done.cost_cents));
    assert.deepEqual(done.el_conversation_ids, ['conv_r1']);

    // The owner's screens: call log, detail, inbox.
    const list = await api(base, 'GET', '/business/calls');
    assert.equal(list.json.calls.length, 1);
    assert.equal(list.json.calls[0].outcome, 'message');
    const one = await api(base, 'GET', `/business/calls/${rcId}`);
    assert.equal(one.json.requests.length, 1);
    const inbox = await api(base, 'GET', '/business/requests');
    assert.equal(inbox.json.requests.length, 1);
    const handled = await api(base, 'PATCH', `/business/requests/${req1.id}`, { status: 'done' });
    assert.equal(handled.json.request.status, 'done');
    assert.equal((await api(base, 'GET', '/business/requests')).json.requests.length, 0);
    assert.equal((await api(base, 'GET', `/business/calls/${rcId}`, undefined, personal)).status, 403);
    const dash = await api(base, 'GET', '/business');
    assert.equal(dash.json.counts.calls_today >= 1, true);

    // Switched off: a call goes straight to the person; a call to a number nobody owns is turned away.
    await api(base, 'PATCH', '/business', { receptionist_on: false });
    const off = await twilioPost(base, '/twilio/incoming', { From: '+37069999999', To: NUMBER, CallSid: 'CAin2' });
    assert.match(off.text, /<Dial[^>]*><Number[^>]*>\+37061200000<\/Number><\/Dial>/);
    const picked = await twilioPost(base, `/twilio/reception/after-transfer/${fakes.tables.reception_calls!.find((r) => r.twilio_call_sid === 'CAin2')!.id}`, { CallSid: 'CAin2', DialCallStatus: 'completed', DialCallDuration: '60' });
    assert.match(picked.text, /<Hangup\/>/);
    await twilioPost(base, '/twilio/incoming-status', { CallSid: 'CAin2', CallStatus: 'completed', CallDuration: '64' });
    const off2 = await waitFor(() => fakes.tables.reception_calls!.find((r) => r.twilio_call_sid === 'CAin2' && r.status === 'finished'));
    assert.equal(off2.outcome, 'transferred');
    assert.equal(off2.transfer_seconds, 60);
    assert.equal(off2.cost_cents, 110); // only the transferred minute, at the price of a Lithuanian mobile from this number: the AI never spoke
    const nobody = await twilioPost(base, '/twilio/incoming', { From: '+37069999999', To: '+15550000000', CallSid: 'CAin3' });
    assert.match(nobody.text, /<Hangup\/>/);
  } catch (e) {
    console.error(logs());
    throw e;
  }
});
