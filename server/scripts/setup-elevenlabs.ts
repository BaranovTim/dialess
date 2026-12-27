// Creates (or updates) the Dialess ElevenLabs agent and its three server tools.
//   npm run setup:agent
// Needs ELEVENLABS_API_KEY and PUBLIC_URL in .env. Prints the ELEVENLABS_AGENT_ID to put back in .env.
import { AGENT_PROMPT, FIRST_MESSAGE, toolDefinitions } from '../src/core/agent.ts';
import { RECEPTION_FIRST_MESSAGE, RECEPTION_PROMPT, receptionToolDefinitions } from '../src/core/reception.ts';
import { config } from '../src/config.ts';

const API = config.elevenlabs.apiBase;
const KEY = config.elevenlabs.apiKey;

async function el(method: string, path: string, body?: unknown) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'xi-api-key': KEY, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  return { ok: res.ok, status: res.status, json, text };
}

function fail(msg: string): never {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
}

if (!KEY) fail('Set ELEVENLABS_API_KEY in .env first.');
if (!config.publicUrl.startsWith('https://')) fail('Set PUBLIC_URL in .env to your server\'s public https URL first (the tools call it).');

console.log(`Server URL for tools: ${config.publicUrl}\n`);

// 1. Tools (create, or update the ones listed in ELEVENLABS_TOOL_IDS)
const existingIds = (process.env.ELEVENLABS_TOOL_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
const toolIds: string[] = [];
const defs = toolDefinitions(config.publicUrl);
for (let i = 0; i < defs.length; i++) {
  const def = defs[i]!;
  const name = def.tool_config.name;
  const existing = existingIds[i];
  const r = existing ? await el('PATCH', `/v1/convai/tools/${existing}`, def) : await el('POST', '/v1/convai/tools', def);
  if (!r.ok) fail(`Tool ${name}: ${r.status} ${r.text.slice(0, 600)}`);
  const id = r.json?.id || existing;
  toolIds.push(id);
  console.log(`✓ tool ${name}: ${id}`);
}

// 2. Agent
const conversationConfig: any = {
  agent: {
    first_message: FIRST_MESSAGE,
    language: 'lt',
    prompt: {
      prompt: AGENT_PROMPT,
      tool_ids: toolIds,
      temperature: 0.3,
    },
  },
  // Twilio streams 8 kHz μ-law audio.
  tts: {
    agent_output_audio_format: 'ulaw_8000',
    ...(process.env.ELEVENLABS_VOICE_ID ? { voice_id: process.env.ELEVENLABS_VOICE_ID } : {}),
    ...(process.env.ELEVENLABS_TTS_MODEL ? { model_id: process.env.ELEVENLABS_TTS_MODEL } : {}),
  },
  asr: { user_input_audio_format: 'ulaw_8000' },
  conversation: { max_duration_seconds: config.limits.maxCallSeconds },
};
const platformSettings = {
  privacy: { record_voice: false },
  // Each call sets its own language (the user picks the call language), so allow that override.
  overrides: { conversation_config_override: { agent: { language: true } } },
};

const builtIns = {
  end_call: {
    type: 'system',
    name: 'end_call',
    description: 'Hang up. Use it as soon as the goodbyes are said (theirs, or about 3 seconds after yours), and for voicemail or a menu you cannot get through.',
    params: { system_tool_type: 'end_call' },
  },
  play_keypad_touch_tone: {
    type: 'system',
    name: 'play_keypad_touch_tone',
    description: 'Press keys on a phone menu, e.g. "press 2 for registration".',
    params: { system_tool_type: 'play_keypad_touch_tone' },
  },
  skip_turn: {
    type: 'system',
    name: 'skip_turn',
    description: 'Stay silent and keep listening: on hold, in a queue, during music or a recording, or when they ask you to wait.',
    params: { system_tool_type: 'skip_turn' },
  },
};

async function saveAgent(tools: Partial<typeof builtIns> | null) {
  const cc = JSON.parse(JSON.stringify(conversationConfig));
  if (tools) cc.agent.prompt.built_in_tools = tools;
  const body = { name: 'Dialess caller', conversation_config: cc, platform_settings: platformSettings };
  return config.elevenlabs.agentId
    ? el('PATCH', `/v1/convai/agents/${config.elevenlabs.agentId}`, body)
    : el('POST', '/v1/convai/agents/create', body);
}

let r = await saveAgent(builtIns);
let builtInsOk = true;
if (!r.ok && r.status === 422) {
  // Hanging up matters most: keep the first two tools even if only the newest one is refused.
  builtInsOk = false;
  const { skip_turn, ...rest } = builtIns;
  r = await saveAgent(rest);
  if (!r.ok && r.status === 422) r = await saveAgent(null);
}
if (!r.ok) fail(`Agent: ${r.status} ${r.text.slice(0, 800)}`);
const agentId = r.json?.agent_id || config.elevenlabs.agentId;

console.log(`✓ agent: ${agentId}\n`);

// 3. The AI receptionist (Dialess for business): its own three tools and its own agent.
const rExisting = (process.env.ELEVENLABS_RECEPTION_TOOL_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
const rToolIds: string[] = [];
const rDefs = receptionToolDefinitions(config.publicUrl);
for (let i = 0; i < rDefs.length; i++) {
  const def = rDefs[i]!;
  const existing = rExisting[i];
  const t = existing ? await el('PATCH', `/v1/convai/tools/${existing}`, def) : await el('POST', '/v1/convai/tools', def);
  if (!t.ok) fail(`Receptionist tool ${def.tool_config.name}: ${t.status} ${t.text.slice(0, 600)}`);
  rToolIds.push(t.json?.id || existing);
  console.log(`✓ receptionist tool ${def.tool_config.name}: ${rToolIds[i]}`);
}
// Callers may speak another language than the business's main one: let the agent switch.
const SWITCH_LANGS = ['lt', 'en', 'ru', 'uk', 'pl', 'lv', 'et', 'de', 'fr', 'es', 'it', 'pt', 'tr'];
async function saveReceptionist(extras: boolean) {
  const cc: any = JSON.parse(JSON.stringify(conversationConfig));
  cc.agent.first_message = RECEPTION_FIRST_MESSAGE;
  cc.agent.prompt.prompt = RECEPTION_PROMPT;
  cc.agent.prompt.tool_ids = rToolIds;
  cc.conversation = { max_duration_seconds: config.reception.maxCallSeconds };
  if (extras) {
    cc.agent.prompt.built_in_tools = {
      end_call: builtIns.end_call,
      language_detection: { type: 'system', name: 'language_detection', description: 'Switch language when the caller speaks another language.', params: { system_tool_type: 'language_detection' } },
    };
    cc.language_presets = Object.fromEntries(SWITCH_LANGS.map((l) => [l, { overrides: { agent: { language: l } } }]));
  }
  const body = { name: 'Dialess receptionist', conversation_config: cc, platform_settings: platformSettings };
  return config.reception.agentId
    ? el('PATCH', `/v1/convai/agents/${config.reception.agentId}`, body)
    : el('POST', '/v1/convai/agents/create', body);
}
let rr = await saveReceptionist(true);
let rExtrasOk = true;
if (!rr.ok && rr.status === 422) {
  rExtrasOk = false;
  rr = await saveReceptionist(false);
}
if (!rr.ok) fail(`Receptionist agent: ${rr.status} ${rr.text.slice(0, 800)}`);
const receptionAgentId = rr.json?.agent_id || config.reception.agentId;
console.log(`✓ receptionist agent: ${receptionAgentId}${rExtrasOk ? '' : ' (turn on "End call" and "Language detection" under Tools → System tools)'}\n`);
console.log('Put these in .env:');
console.log(`  ELEVENLABS_AGENT_ID=${agentId}`);
console.log(`  ELEVENLABS_TOOL_IDS=${toolIds.join(',')}`);
console.log(`  ELEVENLABS_RECEPTION_AGENT_ID=${receptionAgentId}`);
console.log(`  ELEVENLABS_RECEPTION_TOOL_IDS=${rToolIds.join(',')}\n`);
console.log('Then, in the ElevenLabs dashboard (Agents → Dialess caller):');
console.log('  1. Voice: pick a Lithuanian voice / the Eleven Realtime model and test it in the widget.');
console.log('  2. Check Advanced → audio formats are μ-law 8000 Hz (input and output).');
if (!builtInsOk) console.log('  3. Tools → System tools: turn on "End call", "Play keypad touch tone" and "Skip turn".');
console.log(`  ${builtInsOk ? 3 : 4}. Settings → Webhooks: add ${config.publicUrl}/el/post-call (HMAC), copy the secret to ELEVENLABS_WEBHOOK_SECRET,`);
console.log('     and pick that webhook as the agent\'s post-call webhook (transcript only, no audio).');
console.log(`  ${builtInsOk ? 4 : 5}. Privacy: keep "Store call audio" off.\n`);
