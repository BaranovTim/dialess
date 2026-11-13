// Runs one whole Dialess call from the terminal, exactly like the app would:
// sign in → verify caller ID → draft the card → Confirm → live transcript → answer questions → result.
//
//   npm run try -- "Move my dentist visit on Wednesday to Friday afternoon. No extra fees." +37061234567
//   CALL_LANGUAGE=en npm run try -- "..." +370...   (the language the AI speaks on the call; default: from the number)
//
// Needs in .env: SUPABASE_URL, SUPABASE_ANON_KEY, TEST_EMAIL, TEST_PASSWORD, TEST_NAME, TEST_CALLER (your mobile),
// and API_URL (default http://localhost:8080).
import readline from 'node:readline/promises';

const env = (k: string, d = '') => (process.env[k] || d).trim();
const SUPA = env('SUPABASE_URL').replace(/\/+$/, '');
const ANON = env('SUPABASE_ANON_KEY');
const API = env('API_URL', `http://localhost:${env('PORT', '8080')}`).replace(/\/+$/, '');
const [request, to] = process.argv.slice(2);

if (!SUPA || !ANON) throw new Error('Set SUPABASE_URL and SUPABASE_ANON_KEY in .env');
if (!request || !to) {
  console.log('Usage: npm run try -- "<what you need>" <number to call>');
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- sign in (creates the test user on first run) ---
async function signIn(): Promise<string> {
  const body = JSON.stringify({ email: env('TEST_EMAIL'), password: env('TEST_PASSWORD') });
  const h = { apikey: ANON, 'content-type': 'application/json' };
  let r = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: 'POST', headers: h, body });
  if (!r.ok) {
    await fetch(`${SUPA}/auth/v1/signup`, { method: 'POST', headers: h, body });
    r = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, { method: 'POST', headers: h, body });
  }
  if (!r.ok) throw new Error(`Sign-in failed: ${await r.text()} (turn off "Confirm email" in Supabase Auth for the test user)`);
  return ((await r.json()) as any).access_token;
}

const token = await signIn();
const userHeaders = { apikey: ANON, authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function api(method: string, path: string, body?: unknown) {
  const r = await fetch(`${API}${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${j.error}: ${j.message}`);
  return j;
}
async function rest(path: string) {
  const r = await fetch(`${SUPA}/rest/v1/${path}`, { headers: userHeaders });
  return (await r.json()) as any[];
}

// --- profile name ---
const me = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()).sub;
await fetch(`${SUPA}/rest/v1/profiles?id=eq.${me}`, { method: 'PATCH', headers: userHeaders, body: JSON.stringify({ display_name: env('TEST_NAME', 'Amara Okafor') }) });

// --- caller ID ---
const v = await api('POST', '/caller-ids', { phone: env('TEST_CALLER') });
if (!v.already_verified) {
  console.log(`\n📞 Answer the call on ${env('TEST_CALLER')} and type this code: ${v.validation_code}\n`);
  for (let i = 0; i < 60; i++) {
    await sleep(2000);
    const s = await api('GET', `/caller-ids/${v.caller_id.id}`);
    if (s.caller_id.status === 'verified') break;
    if (s.caller_id.status === 'failed') throw new Error('Caller ID verification failed');
  }
}
console.log('✓ your number is verified as caller ID');

// --- draft ---
const d = await api('POST', '/calls/draft', { request_text: request, to, ...(env('CALL_LANGUAGE') ? { call_language: env('CALL_LANGUAGE') } : {}) });
if (d.blocked) {
  console.log(`\n⛔ Blocked: ${d.reason}\nInstead I can: ${d.alternatives.join(' / ')}`);
  process.exit(0);
}
const c = d.call;
console.log(`\nCall card\n  Who:    ${c.business_name} (${d.to_pretty})\n  Goal:   ${c.goal}\n  Share:  ${c.share_fields.map((f: any) => `${f.label}: ${f.value}`).join('; ')}`);
console.log(`  Limits: ${JSON.stringify(c.limits)}\n  Says:   ${c.agent_notes?.opening_lt || c.goal_lt}`);
if ((await rl.question('\nConfirm and call? (y/n) ')).trim().toLowerCase() !== 'y') process.exit(0);

await api('POST', `/calls/${c.id}/confirm`);
console.log('\n— live —');

// --- follow the call ---
let lastSeq = 0;
const answered = new Set<string>();
for (;;) {
  const events = await rest(`call_events?call_id=eq.${c.id}&seq=gt.${lastSeq}&order=seq.asc`);
  for (const e of events) {
    lastSeq = Math.max(lastSeq, e.seq);
    const who = e.kind === 'turn' ? (e.speaker === 'business' ? 'Clinic' : e.speaker === 'user' ? 'You' : 'Dialess') : e.kind;
    console.log(`[${who}] ${e.text_user_lang ?? '…'}${e.text_original && e.text_original !== e.text_user_lang ? `\n         ${e.text_original}` : ''}`);
    if (e.kind === 'question' && !answered.has(e.id)) {
      answered.add(e.id);
      const opts: string[] = e.meta?.options || [];
      const a = await rl.question(`  ? ${opts.map((o, i) => `${i + 1}) ${o}`).join('  ')}  → `);
      const pick = opts[Number(a) - 1] || a;
      await api('POST', `/calls/${c.id}/answer`, { answer: pick });
    }
  }
  const [call] = await rest(`calls?id=eq.${c.id}&select=status,outcome`);
  if (call?.status === 'finished') break;
  await sleep(1000);
}
const [res] = await rest(`results?call_id=eq.${c.id}`);
console.log(`\n=== ${res.status_line} ===\n${res.headline}\n${JSON.stringify(res.details, null, 2)}`);
for (const l of res.limit_checks || []) console.log(`${l.ok ? '✓' : '!'} ${l.label}`);
rl.close();
