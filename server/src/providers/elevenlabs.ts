// ElevenLabs Agents API over fetch: register a Twilio call, delete conversations,
// verify post-call webhook signatures, and sign per-call tool tokens.
import crypto from 'node:crypto';
import { config } from '../config.ts';
import { HttpError } from '../http.ts';

async function el(method: string, path: string, body?: unknown): Promise<Response> {
  const res = await fetch(`${config.elevenlabs.apiBase}${path}`, {
    method,
    headers: { 'xi-api-key': config.elevenlabs.apiKey, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res;
}

/**
 * Registers an outbound Twilio call with our agent and returns the TwiML that streams
 * the call audio to ElevenLabs. Dynamic variables fill the agent's prompt for this call.
 * https://elevenlabs.io/docs/eleven-agents/phone-numbers/twilio-integration/register-call
 */
export async function registerCall(opts: {
  fromNumber: string;
  toNumber: string;
  dynamicVariables: Record<string, string | number | boolean>;
  /** The call language; the agent allows this override (see scripts/setup-elevenlabs.ts). */
  language?: string;
  /** Another agent than the caller (the receptionist), and the call's direction. */
  agentId?: string;
  direction?: 'outbound' | 'inbound';
}): Promise<string> {
  const res = await el('POST', '/v1/convai/twilio/register-call', {
    agent_id: opts.agentId || config.elevenlabs.agentId,
    from_number: opts.fromNumber,
    to_number: opts.toNumber,
    direction: opts.direction || 'outbound',
    conversation_initiation_client_data: {
      dynamic_variables: opts.dynamicVariables,
      ...(opts.language ? { conversation_config_override: { agent: { language: opts.language } } } : {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new HttpError(502, 'elevenlabs_error', `ElevenLabs register-call failed (${res.status}): ${text.slice(0, 300)}`);
  // The endpoint returns TwiML; some SDK versions wrap it as a JSON string.
  if (text.trim().startsWith('"')) {
    try {
      return JSON.parse(text) as string;
    } catch {}
  }
  return text;
}

export async function deleteConversation(conversationId: string): Promise<void> {
  if (!config.elevenlabs.apiKey) return;
  const res = await el('DELETE', `/v1/convai/conversations/${encodeURIComponent(conversationId)}`);
  if (!res.ok && res.status !== 404) {
    throw new HttpError(502, 'elevenlabs_error', `ElevenLabs delete conversation failed (${res.status})`);
  }
}

/**
 * ElevenLabs-Signature: "t=<unix>,v0=<hex hmac-sha256 of `${t}.${rawBody}`>"
 * Accepts deliveries up to 30 minutes old.
 */
export function verifyElevenLabsSignature(rawBody: string, header: string | undefined, nowS = Math.floor(Date.now() / 1000)): boolean {
  if (config.skipSignatureChecks) return true;
  const secret = config.elevenlabs.webhookSecret;
  if (!secret || !header) return false;
  const parts = header.split(',').map((p) => p.trim());
  const t = parts.find((p) => p.startsWith('t='))?.slice(2);
  const sigs = parts.filter((p) => p.startsWith('v0=')).map((p) => p.slice(3));
  if (!t || !sigs.length) return false;
  const ts = Number(t);
  if (!Number.isFinite(ts) || Math.abs(nowS - ts) > 30 * 60) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

/** Per-call token the agent sends back in the x-dialess-token header on each tool call. */
export function toolToken(callId: string): string {
  return crypto.createHmac('sha256', config.toolSecret || 'dev-only').update(`tool:${callId}`).digest('hex');
}

export function verifyToolToken(callId: string, token: string | undefined): boolean {
  if (!token || !callId) return false;
  const expected = toolToken(callId);
  return token.length === expected.length && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

export type ElTranscriptLine = { t: number | null; role: 'agent' | 'user'; message: string };

/**
 * Finds this call's conversation(s) on ElevenLabs and returns their transcript, without needing
 * the post-call webhook: lists the agent's recent conversations and matches the call_id
 * dynamic variable. Returns [] when nothing matches yet (e.g. still processing).
 */
export async function fetchCallTranscript(
  callId: string,
  startedAtIso: string | null,
  known: string[] = [],
  opts: { agentId?: string; idVariable?: string } = {},
): Promise<{ conversationIds: string[]; lines: ElTranscriptLine[] }> {
  const agentId = opts.agentId || config.elevenlabs.agentId;
  const idVariable = opts.idVariable || 'call_id';
  if (!config.elevenlabs.apiKey || !agentId) return { conversationIds: [], lines: [] };
  const after = Math.floor((startedAtIso ? new Date(startedAtIso).getTime() : Date.now() - 3600_000) / 1000) - 120;
  const q = new URLSearchParams({ agent_id: agentId, call_start_after_unix: String(after), page_size: '30' });
  const res = await el('GET', `/v1/convai/conversations?${q}`);
  if (!res.ok) throw new HttpError(502, 'elevenlabs_error', `ElevenLabs list conversations failed (${res.status})`);
  const list = ((await res.json()) as any)?.conversations ?? [];
  const ids: string[] = list.map((c: any) => String(c.conversation_id)).filter(Boolean);
  const ordered = [...known.filter((k) => ids.includes(k)), ...ids.filter((i) => !known.includes(i))].slice(0, 12);

  const found: { id: string; start: number; lines: ElTranscriptLine[] }[] = [];
  for (const id of ordered) {
    const r = await el('GET', `/v1/convai/conversations/${encodeURIComponent(id)}`);
    if (!r.ok) continue;
    const c: any = await r.json();
    const vars = c?.conversation_initiation_client_data?.dynamic_variables ?? {};
    if (String(vars[idVariable] || '') !== callId) continue;
    const lines: ElTranscriptLine[] = (Array.isArray(c.transcript) ? c.transcript : [])
      .filter((t: any) => typeof t?.message === 'string' && t.message.trim())
      .map((t: any) => ({ t: typeof t.time_in_call_secs === 'number' ? Math.round(t.time_in_call_secs) : null, role: t.role === 'agent' ? 'agent' : 'user', message: t.message }));
    found.push({ id, start: Number(c?.metadata?.start_time_unix_secs) || 0, lines });
  }
  found.sort((a, b) => a.start - b.start);
  return { conversationIds: found.map((f) => f.id), lines: found.flatMap((f) => f.lines) };
}
