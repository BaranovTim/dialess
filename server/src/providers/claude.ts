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
export async function claudeText(opts: { model: string; system: string; user: string; maxTokens?: number }): Promise<string> {
  const r = await messages({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 300,
    system: opts.system,
    messages: [{ role: 'user', content: opts.user }],
  });
  return (r.content || [])
    .filter((b: any) => b.type === 'text')
    .map((b: any) => b.text)
    .join('')
    .trim();
}
