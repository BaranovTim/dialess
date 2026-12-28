// Fake Supabase (PostgREST + auth), Twilio, ElevenLabs and Claude APIs on one local HTTP server,
// so the end-to-end test can run the real server without network or accounts.
import http from 'node:http';
import crypto from 'node:crypto';

type Row = Record<string, any>;
export type Fakes = {
  url: string;
  tables: Record<string, Row[]>;
  twilioCalls: Row[];
  twilioUpdates: { sid: string; params: Record<string, string> }[];
  registerCalls: Row[];
  deletedConversations: string[];
  claudeRequests: Row[];
  stripeSessions: Row[];
  idSessions: Row[];
  elConversations: Row[];
  twilioTranscriptions: { sid: string; params: Record<string, string> }[];
  ownedNumbers: { sid: string; phone: string }[];
  numberConfigs: { sid: string; params: Record<string, string> }[];
  sms: Record<string, string>[];
  close: () => Promise<void>;
};

const DEFAULTS: Record<string, () => Row> = {
  profiles: () => ({ app_language: 'en', call_language: 'lt', theme: 'light', show_original: true, default_max_fee_eur: 0 }),
  caller_ids: () => ({ status: 'pending', twilio_caller_id_sid: null, validation_call_sid: null, verified_at: null }),
  calls: () => ({
    caller_id_id: null, parent_call_id: null, business_name: '', to_e164: '', goal: '', goal_lt: '', share_fields: [], limits: {},
    agent_notes: {}, call_language: 'lt', user_language: 'en', status: 'draft', outcome: null, blocked_reason: null, speaking: 'ai',
    twilio_call_sid: null, twilio_status: null, el_conversation_ids: [], confirmed_at: null, started_at: null, ended_at: null, duration_s: null,
  }),
  call_events: () => ({ meta: {}, speaker: null, text_user_lang: null, text_original: null, t_offset_s: null }),
  call_offers: () => ({ reasons: [], end_at: null, fee_eur: null, provider: null, label: null }),
  results: () => ({ details: {}, limit_checks: [], readback: {}, offers: [], unsure_fields: [], failure: null, next_steps: [], hold_until: null }),
  reception_calls: () => ({ caller_name: null, status: 'in_call', outcome: null, topic: null, summary: null, transcript: [], el_conversation_ids: [], transferred_to: null, transfer_reason: null, started_at: new Date().toISOString(), ended_at: null, duration_s: null, ai_seconds: null, transfer_seconds: null, cost_cents: null }),
  reception_requests: () => ({ status: 'new', urgent: false, handled_at: null }),
};

let seq = 0;

function parseIn(v: string): string[] {
  return v.slice(1, -1).split(',').map((s) => s.replace(/^"|"$/g, ''));
}

function matches(row: Row, q: URLSearchParams): boolean {
  for (const [k, v] of q) {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
    const dot = v.indexOf('.');
    const op = v.slice(0, dot);
    const val = v.slice(dot + 1);
    const cell = row[k];
    const s = cell == null ? null : String(cell);
    if (op === 'eq' && s !== val) return false;
    if (op === 'neq' && s === val) return false;
    if (op === 'not' && val === 'is.null' && s === null) return false;
    if (op === 'like' && !(s !== null && new RegExp('^' + val.split('*').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(s))) return false;
    if (op === 'in' && !parseIn(val).includes(s as string)) return false;
    if (op === 'gte' && !(s !== null && (typeof cell === 'number' ? cell >= Number(val) : s >= val))) return false;
    if (op === 'gt' && !(s !== null && (typeof cell === 'number' ? cell > Number(val) : s > val))) return false;
    if (op === 'lte' && !(s !== null && (typeof cell === 'number' ? cell <= Number(val) : s <= val))) return false;
    if (op === 'lt' && !(s !== null && (typeof cell === 'number' ? cell < Number(val) : s < val))) return false;
  }
  return true;
}

function project(row: Row, select: string | null): Row {
  if (!select || select === '*') return { ...row };
  const out: Row = {};
  for (const c of select.split(',')) out[c] = row[c];
  return out;
}

function claudeAnswer(body: any): any {
  const tool = body.tools?.[0]?.name;
  const userText = String(body.messages?.[0]?.content ?? '');
  const toolUse = (input: any) => ({ content: [{ type: 'tool_use', name: tool, input }] });
  // The chat's first look at a message (web search + reply): a question gets an answer, anything else is a call.
  if ((body.tools || []).some((t: any) => t.name === 'reply')) {
    const q = /\?\s*$/.test(userText) && !/call the place/i.test(userText);
    return { content: [{ type: 'tool_use', name: 'reply', input: q
      ? { intent: 'chat', answer: 'Coffee Time, 25 Oktyabrya 104, is about 200 m away.\nShould I call them?', offer: 'Call Coffee Time', call_request: 'Call Coffee Time and ask for a free table', title: 'Coffee near PSU' }
      : { intent: 'call', answer: '', offer: '', call_request: '', title: '' } }] };
  }
  if (tool === 'call_card') {
    if (/pay|card/i.test(userText)) {
      return toolUse({
        blocked: true, blocked_category: 'payment', blocked_reason: 'Paying over the phone needs card details, and I never share those.',
        alternatives: ['Ask how much you owe'], business_name: 'Baltic Smile Dental', goal: '', goal_lt: '', share_fields: [],
        limits: { time_windows: [], max_extra_fee_eur: 0, other_provider_ok: true, must_keep: [] }, user_name_genitive_lt: 'Amaros Okafor', current_booking: '', missing_info: [],
      });
    }
    return toolUse({
      blocked: false, business_name: 'Baltic Smile Dental', goal: 'Move appointment from Wed 18 Nov, 10:00 to Friday 20 Nov afternoon',
      goal_lt: 'Perkelti vizitą į penktadienį po pietų', share_fields: [{ label: 'Name', value: 'Amara Okafor' }],
      limits: { time_windows: [{ from: '2026-11-20T13:00', to: '2026-11-20T17:00' }], max_extra_fee_eur: 0, other_provider_ok: true, must_keep: [] },
      user_name_genitive_lt: 'Amaros Okafor', current_booking: 'Wed 18 Nov, 10:00',
      missing_info: /table/i.test(userText) && !/answers:/i.test(userText)
        ? [{ question: 'What time should the table be?', options: ['18:00–19:00', '19:00–20:30'] }, 'How many people?']
        : [],
    });
  }
  if (tool === 'call_log') {
    const n = (userText.match(/\n/g) || []).length + 1;
    return toolUse({ caller_name: 'Jonas', topic: 'Opening hours', summary: 'Asked when the salon is open and left a message.', outcome: 'answered', translated: Array.from({ length: n }, (_, i) => `EN line ${i + 1}`) });
  }
  if (tool === 'call_result') {
    return toolUse({
      outcome: 'done', status_line: 'Moved · confirmed by the clinic', headline: 'Friday 20 Nov, 14:30',
      details: { date_label: 'Friday 20 Nov', time: '14:30', start_local: '2026-11-20T14:30', provider: 'Dr Kazlauskienė' },
      limit_checks: [{ label: 'Friday between 13:00 and 17:00', ok: true }], readback: { done: true, quote_original: 'Taip, teisingai' },
      unsure_fields: [], next_steps: [], card_echo: 'card 4111 1111 1111 1111',
    });
  }
  return { content: [{ type: 'text', text: `EN: ${userText}` }] };
}

export async function startFakes(): Promise<Fakes> {
  const tables: Record<string, Row[]> = { profiles: [], caller_ids: [], calls: [], call_events: [], call_offers: [], results: [], balance_ledger: [], welcome_claims: [], topups: [], identity_checks: [], businesses: [], reception_calls: [], reception_requests: [] };
  const users: { id: string; email: string; password: string }[] = [];
  const f: Omit<Fakes, 'url' | 'close'> = { tables, twilioCalls: [], twilioUpdates: [], registerCalls: [], deletedConversations: [], claudeRequests: [], stripeSessions: [], idSessions: [], elConversations: [], twilioTranscriptions: [], ownedNumbers: [], numberConfigs: [], sms: [] };

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks).toString('utf8');
    const u = new URL(req.url || '/', 'http://x');
    // Browsers call Supabase from another origin, so the fake allows it like the real one.
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...cors, ...headers });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }

    // ---- Supabase auth for the website: email + password
    if (u.pathname === '/auth/v1/signup' || u.pathname === '/auth/v1/token') {
      const body = raw ? JSON.parse(raw) : {};
      let user = users.find((x) => x.email === body.email);
      if (u.pathname === '/auth/v1/signup') {
        if (user) return json(422, { msg: 'User already registered' });
        user = { id: crypto.randomUUID(), email: body.email, password: body.password };
        users.push(user);
        tables.profiles!.push({ ...DEFAULTS.profiles!(), id: user.id, display_name: body.data?.display_name ?? null });
      } else if (u.searchParams.get('grant_type') === 'refresh_token') {
        user = users.find((x) => `refresh-${x.id}` === body.refresh_token);
        if (!user) return json(400, { msg: 'Invalid refresh token' });
      } else if (!user || user.password !== body.password) {
        return json(400, { msg: 'Invalid login credentials' });
      }
      return json(200, { access_token: `user-${user.id}`, refresh_token: `refresh-${user.id}`, expires_in: 3600, user: { id: user.id, email: user.email } });
    }
    if (u.pathname === '/auth/v1/logout') return json(204, {});

    // ---- Supabase auth: token "user-<id>" belongs to user <id>
    if (u.pathname === '/auth/v1/user') {
      const tok = String(req.headers.authorization || '').replace('Bearer ', '');
      // Every fake user has a phone number confirmed by SMS (one per user), unless the token says "-nophone".
      if (!tok.startsWith('user-')) return json(401, { msg: 'bad jwt' });
      const id = tok.slice(5).replace(/-nophone$/, '');
      if (tok.endsWith('-nophone')) return json(200, { id, phone: '', phone_confirmed_at: null });
      const digits = String(parseInt(crypto.createHash('sha256').update(id).digest('hex').slice(0, 7), 16)).padStart(8, '0').slice(0, 8);
      return json(200, { id, phone: '3706' + digits.slice(1), phone_confirmed_at: '2026-11-01T00:00:00Z' });
    }
    // ---- Supabase auth admin: delete a user (rows cascade)
    const adminDel = u.pathname.match(/^\/auth\/v1\/admin\/users\/([\w-]+)$/);
    if (adminDel && req.method === 'DELETE') {
      const id = adminDel[1]!;
      for (const t of Object.keys(tables)) tables[t] = tables[t]!.filter((r) => r.user_id !== id && !(t === 'profiles' && r.id === id));
      return json(200, {});
    }
    // ---- PostgREST
    const rest = u.pathname.match(/^\/rest\/v1\/(\w+)$/);
    if (rest) {
      if (!req.headers.apikey) return json(401, { message: 'no apikey' });
      const t = rest[1]!;
      const list = (tables[t] ??= []);
      const q = u.searchParams;
      if (req.method === 'GET') {
        let rows = list.filter((r) => matches(r, q));
        const order = q.get('order');
        if (order) {
          const [col, dir] = order.split('.');
          rows = [...rows].sort((a, b) => (a[col!] > b[col!] ? 1 : a[col!] < b[col!] ? -1 : 0) * (dir === 'desc' ? -1 : 1));
        }
        const total = rows.length;
        if (q.get('limit')) rows = rows.slice(0, Number(q.get('limit')));
        return json(200, rows.map((r) => project(r, q.get('select'))), { 'content-range': `0-${rows.length - 1}/${total}` });
      }
      if (req.method === 'POST') {
        const input = JSON.parse(raw);
        const out: Row[] = [];
        for (const r of Array.isArray(input) ? input : [input]) {
          const conflictCol = q.get('on_conflict');
          const existing = conflictCol ? list.find((x) => x[conflictCol] === r[conflictCol]) : undefined;
          if (existing) {
            if (String(req.headers.prefer || '').includes('ignore-duplicates')) continue;
            Object.assign(existing, r);
            out.push({ ...existing });
            continue;
          }
          const row: Row = {
            ...(DEFAULTS[t]?.() ?? {}),
            id: crypto.randomUUID(),
            created_at: new Date().toISOString(),
            ...(t === 'call_events' ? { seq: ++seq, at: new Date().toISOString() } : {}),
            ...r,
          };
          list.push(row);
          out.push({ ...row });
        }
        return json(201, out);
      }
      if (req.method === 'PATCH') {
        const patch = JSON.parse(raw);
        const rows = list.filter((r) => matches(r, q));
        for (const r of rows) Object.assign(r, patch);
        return json(200, rows.map((r) => ({ ...r })));
      }
      if (req.method === 'DELETE') {
        const gone = list.filter((r) => matches(r, q));
        tables[t] = list.filter((r) => !gone.includes(r));
        if (t === 'calls') {
          const ids = new Set(gone.map((r) => r.id));
          for (const child of ['call_events', 'call_offers', 'results']) tables[child] = tables[child]!.filter((r) => !ids.has(r.call_id));
        }
        res.writeHead(204, cors);
        return res.end();
      }
    }
    // ---- Twilio
    const tw = u.pathname.match(/^\/2010-04-01\/Accounts\/\w+\/(.+)$/);
    if (tw) {
      const params = Object.fromEntries(new URLSearchParams(raw));
      const all = new URLSearchParams(raw);
      if (tw[1] === 'OutgoingCallerIds.json' && req.method === 'POST') return json(201, { validation_code: '482913', call_sid: 'CAvalidation', phone_number: params.PhoneNumber });
      if (tw[1] === 'OutgoingCallerIds.json') return json(200, { outgoing_caller_ids: [] });
      if (tw[1] === 'IncomingPhoneNumbers.json' && req.method === 'GET') {
        const want = u.searchParams.get('PhoneNumber');
        return json(200, { incoming_phone_numbers: want ? f.ownedNumbers.filter((n) => n.phone === want).map((n) => ({ sid: n.sid, phone_number: n.phone })) : [] });
      }
      const pn = tw[1]!.match(/^IncomingPhoneNumbers\/(PN\w+)\.json$/);
      if (pn) {
        f.numberConfigs.push({ sid: pn[1]!, params });
        return json(200, { sid: pn[1] });
      }
      if (tw[1] === 'Messages.json') {
        f.sms.push(params);
        return json(201, { sid: 'SM' + crypto.randomBytes(8).toString('hex') });
      }
      if (tw[1] === 'Calls.json') {
        const sid = 'CA' + crypto.randomBytes(16).toString('hex');
        f.twilioCalls.push({ sid, ...params, StatusCallbackEvent: all.getAll('StatusCallbackEvent') });
        return json(201, { sid, status: 'queued' });
      }
      const trs = tw[1]!.match(/^Calls\/(\w+)\/Transcriptions\.json$/);
      if (trs) {
        f.twilioTranscriptions.push({ sid: trs[1]!, params });
        return json(201, { sid: 'GT' + crypto.randomBytes(8).toString('hex'), status: 'in-progress' });
      }
      const upd = tw[1]!.match(/^Calls\/(\w+)\.json$/);
      if (upd) {
        f.twilioUpdates.push({ sid: upd[1]!, params });
        return json(200, { sid: upd[1], status: params.Status || 'in-progress' });
      }
    }
    // ---- ElevenLabs
    if (u.pathname === '/v1/convai/twilio/register-call') {
      f.registerCalls.push(JSON.parse(raw));
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end('<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="wss://api.elevenlabs.io/v1/convai/conversation/twilio"/></Connect></Response>');
    }
    if (u.pathname === '/v1/convai/conversations' && req.method === 'GET') {
      return json(200, { conversations: f.elConversations.map((c) => ({ conversation_id: c.conversation_id, agent_id: 'agent_test', start_time_unix_secs: c.metadata?.start_time_unix_secs })), has_more: false });
    }
    const getConv = u.pathname.match(/^\/v1\/convai\/conversations\/(.+)$/);
    if (getConv && req.method === 'GET') {
      const c = f.elConversations.find((x) => x.conversation_id === getConv[1]);
      return c ? json(200, c) : json(404, { detail: 'not found' });
    }
    const del = u.pathname.match(/^\/v1\/convai\/conversations\/(.+)$/);
    if (del && req.method === 'DELETE') {
      f.deletedConversations.push(del[1]!);
      return json(200, {});
    }
    // ---- Stripe Checkout
    if (u.pathname === '/v1/checkout/sessions' && req.method === 'POST') {
      const params = Object.fromEntries(new URLSearchParams(raw));
      const id = 'cs_test_' + crypto.randomBytes(8).toString('hex');
      const sess = { id, params, payment_status: 'unpaid', status: 'open' };
      f.stripeSessions.push(sess);
      return json(200, { id, url: `https://checkout.stripe.test/${id}`, status: 'open', payment_status: 'unpaid', amount_total: Number(params['line_items[0][price_data][unit_amount]']), client_reference_id: params.client_reference_id, metadata: {} });
    }
    if (u.pathname === '/v1/checkout/sessions' && req.method === 'GET') {
      const pi = u.searchParams.get('payment_intent');
      const sess = f.stripeSessions.find((x) => x.payment_intent && x.payment_intent === pi);
      return json(200, { data: sess ? [{ id: sess.id, client_reference_id: sess.params.client_reference_id, metadata: {}, payment_status: sess.payment_status }] : [] });
    }
    const cs = u.pathname.match(/^\/v1\/checkout\/sessions\/(cs_\w+)$/);
    if (cs) {
      const sess = f.stripeSessions.find((x) => x.id === cs[1]);
      if (!sess) return json(404, { error: { message: 'No such checkout.session' } });
      return json(200, { id: sess.id, url: null, status: sess.status, payment_status: sess.payment_status, amount_total: Number(sess.params['line_items[0][price_data][unit_amount]']), client_reference_id: sess.params.client_reference_id, metadata: {} });
    }
    // ---- Stripe Identity
    if (u.pathname === '/v1/identity/verification_sessions' && req.method === 'POST') {
      const p = new URLSearchParams(raw);
      const id = 'vs_test_' + crypto.randomBytes(8).toString('hex');
      const sess: Row = { id, params: Object.fromEntries(p), types: p.getAll('options[document][allowed_types][]'), status: 'requires_input', url: `https://verify.stripe.test/${id}`, metadata: { user_id: p.get('metadata[user_id]') }, client_reference_id: p.get('client_reference_id'), last_error: null, last_verification_report: null, verified_outputs: null };
      f.idSessions.push(sess);
      return json(200, sess);
    }
    const vs = u.pathname.match(/^\/v1\/identity\/verification_sessions\/(vs_\w+)(\/\w+)?$/);
    if (vs) {
      const sess = f.idSessions.find((x) => x.id === vs[1]);
      if (!sess) return json(404, { error: { message: 'No such verification session' } });
      if (vs[2] === '/cancel') sess.status = 'canceled';
      if (vs[2] === '/redact') sess.redacted = true;
      const { params, types, redacted, ...out } = sess;
      return json(200, { ...out, url: sess.status === 'requires_input' ? sess.url : null, verified_outputs: u.searchParams.get('expand[]') === 'verified_outputs' ? sess.verified_outputs : undefined });
    }
    // ---- Claude
    if (u.pathname === '/v1/messages') {
      const body = JSON.parse(raw);
      f.claudeRequests.push(body);
      return json(200, claudeAnswer(body));
    }
    json(404, { error: `fake: no route ${req.method} ${u.pathname}` });
  });

  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;
  return { ...f, url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) };
}
