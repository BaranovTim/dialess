// Claude Messages API over fetch. Structured output by forcing a single tool call.
import { config } from '../config.ts';
import { HttpError } from '../http.ts';
import { log } from '../log.ts';

type Msg = { role: 'user' | 'assistant'; content: string };

async function messages(body: Record<string, unknown>, attempt = 1): Promise<any> {
  if (!config.claude.apiKey) throw new HttpError(503, 'claude_not_configured', 'ANTHROPIC_API_KEY is not set.');
  const res = await fetch(`${config.claude.apiBase}/v1/messages`, {
    method: 'POST',
    headers: {
      'x-api-key': config.claude.apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if ((res.status === 429 || res.status === 529 || res.status >= 500) && attempt < 3) {
    await new Promise((r) => setTimeout(r, 600 * attempt));
    return messages(body, attempt + 1);
  }
  const text = await res.text();
  if (!res.ok) throw new HttpError(502, 'claude_error', `Claude API ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

/** Calls Claude and forces it to answer by calling `toolName` with JSON matching `schema`. */
export async function claudeJson<T>(opts: {
  model: string;
  system: string;
  messages: Msg[];
  toolName: string;
  toolDescription: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<T> {
  const started = Date.now();
  // Newer models reject a forced tool_choice ("tool"/"any"), so ask for the tool in the prompt and retry once.
  const ask = () =>
    messages({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 2000,
      system: `${opts.system}\n\nAlways answer by calling the ${opts.toolName} tool, and nothing else.`,
      messages: opts.messages,
      tools: [{ name: opts.toolName, description: opts.toolDescription, input_schema: opts.schema }],
      tool_choice: { type: 'auto' },
    });
  const find = (r: any) => (r.content || []).find((b: any) => b.type === 'tool_use' && b.name === opts.toolName);
  let block = find(await ask());
  if (!block) block = find(await ask());
  if (!block) throw new HttpError(502, 'claude_error', 'Claude did not return the expected structure.');
  log.info(`claude ${opts.toolName} ${opts.model} ${Date.now() - started}ms`);
  return block.input as T;
}

/** Plain text answer (used for short line-by-line translation during the call). */
export async function claudeText(opts: { model: string; system: string; user: string; maxTokens?: number; effort?: 'low' | 'medium' | 'high' }): Promise<string> {
  const r = await messages({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 300,
    system: opts.system,
    messages: [{ role: 'user', content: opts.user }],
    // Low effort skips long thinking: cheaper and faster for one-line jobs like translating a spoken line.
    ...(opts.effort ? { output_config: { effort: opts.effort } } : {}),
  });
  return (r.content || [])
    .filter((b: any) => b.type === 'text')
    .map((b: any) => b.text)
    .join('')
    .trim();
}

export type FoundPlace = { found: boolean; business_name: string; phone: string; address: string };

/**
 * Finds the business the user wants to call (e.g. "order a pizza") and its phone number,
 * using Claude's web search server tool. Returns found=false when nothing reliable turned up.
 */
export async function findPlace(opts: { request: string; country: string; city?: string; language: string }): Promise<FoundPlace> {
  const started = Date.now();
  const tools = [
    { type: 'web_search_20260209', name: 'web_search', max_uses: 5 },
    {
      name: 'place',
      description: 'Report the place to call and its phone number.',
      input_schema: {
        type: 'object',
        properties: {
          found: { type: 'boolean', description: 'true only if a real phone number was found on the web.' },
          business_name: { type: 'string' },
          phone: { type: 'string', description: 'Phone number in international format, e.g. +370 5 123 4567. Empty if not found.' },
          address: { type: 'string' },
        },
        required: ['found', 'business_name', 'phone', 'address'],
      },
    },
  ];
  const system =
    `You find the phone number of the business or place a user wants to call. The user is in ${opts.country}${opts.city ? ` (${opts.city})` : ''}. ` +
    'Search the web, pick one well-rated, currently open business that matches the request and is near the user, and report it with the place tool. ' +
    'Use only a phone number you actually saw on the web. Never invent one. Never return emergency numbers. ' +
    'If the request names a specific place, find that place. If nothing fits, call place with found=false. ' +
    'Always finish by calling the place tool.';
  const msgs: any[] = [{ role: 'user', content: opts.request }];
  for (let i = 0; i < 4; i++) {
    const r = await messages({
      model: config.claude.fastModel,
      max_tokens: 3000,
      system,
      messages: msgs,
      tools,
      tool_choice: { type: 'auto' },
    });
    const block = (r.content || []).find((b: any) => b.type === 'tool_use' && b.name === 'place');
    if (block) {
      log.info(`claude findPlace ${Date.now() - started}ms found=${block.input?.found}`);
      const p = block.input || {};
      return { found: !!p.found && !!p.phone, business_name: String(p.business_name || ''), phone: String(p.phone || ''), address: String(p.address || '') };
    }
    msgs.push({ role: 'assistant', content: r.content });
    if (r.stop_reason !== 'pause_turn') msgs.push({ role: 'user', content: 'Now call the place tool with what you found.' });
  }
  return { found: false, business_name: '', phone: '', address: '' };
}
