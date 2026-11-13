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
}): Promise<string> {
  const res = await el('POST', '/v1/convai/twilio/register-call', {
    agent_id: config.elevenlabs.agentId,
    from_number: opts.fromNumber,
    to_number: opts.toNumber,
    direction: 'outbound',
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
