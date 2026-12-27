// A chat is one request and every call that continues it (call-backs, "try again", follow-ups),
// linked by parent_call_id. Same rules as the website (web/js/app.js, "the chat").
import type { Bundle, Call } from './api';
import { pendingQuestion, phaseOf } from './format';

export function chainOf(calls: Call[], id: string): string[] {
  const by: Record<string, Call> = {};
  calls.forEach((c) => { by[c.id] = c; });
  let root = id, n = 0;
  while (by[root] && by[root].parent_call_id && by[by[root].parent_call_id!] && n++ < 50) root = by[root].parent_call_id!;
  const ids = [root];
  for (let i = 0; i < ids.length; i++) calls.forEach((c) => { if (c.parent_call_id === ids[i] && !ids.includes(c.id)) ids.push(c.id); });
  if (!ids.includes(id)) ids.push(id);
  const at = (x: string) => (by[x] ? by[x].created_at : '~');
  return ids.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
}
export function isRoot(calls: Call[], c: Call) { return !c.parent_call_id || !calls.some((x) => x.id === c.parent_call_id); }
export function lastOf(calls: Call[], c: Call): Call {
  const ids = chainOf(calls, c.id);
  return calls.find((x) => x.id === ids[ids.length - 1]) || c;
}

// What you wrote for this call: the request, a follow-up, your pick on a call-back, or "Try again".
export function userSaid(c: Call): { main: string; answers?: string } {
  const n = (c.agent_notes || {}) as any;
  const raw: string = n.user_said || (c.parent_call_id && (/Call back: ([\s\S]*)$/.exec(c.goal || '') || [])[1]) || c.request_text || '';
  const m = /^([\s\S]*?)\s*(?:^|\n)Answers: ([\s\S]*)$/.exec(raw);
  if (!m) return { main: raw };
  if (!m[1].trim()) return { main: m[2].split('; ').map((x) => x.replace(/^[\s\S]*?→\s*/, '')).join(' · ') };
  return { main: m[1], answers: m[2].split('; ').map((x) => x.replace(/^[\s\S]*?→\s*/, '')).join(' · ') };
}

export type BoxMode = { k: 'wait' | 'clarify' | 'redraft' | 'hint' | 'answer' | 'later' | 'choice' | 'follow'; ph: string };
// What the box at the bottom of a chat does, from where the newest call is.
export function chatMode(b: Bundle | undefined, extra: Record<string, any>): BoxMode {
  if (!b) return { k: 'wait', ph: 'Message' };
  const c = b.call, ph = phaseOf(c);
  if (ph === 'draft') return ((c.agent_notes?.clarify || []).length && !(extra[c.id] && extra[c.id].skipClarify))
    ? { k: 'clarify', ph: 'Type your answer' } : { k: 'redraft', ph: 'Change something or tap Call' };
  if (ph === 'calling') return { k: 'hint', ph: 'Add a note for the AI' };
  if (ph === 'live') return c.status === 'waiting_for_user' ? { k: 'answer', ph: 'Type your answer' } : { k: 'hint', ph: 'Tell the AI something' };
  if (ph === 'writing') return { k: 'wait', ph: 'Writing up the call…' };
  if (ph === 'result' && pendingQuestion(b)) return { k: 'later', ph: 'Your answer' };
  if (ph === 'result' && b.result?.outcome === 'needs_ok') return { k: 'choice', ph: 'Or tell me what to say' };
  return { k: 'follow', ph: 'Reply or ask for more' };
}

// A calm, varied first word for the AI, the same every time for one call.
export function lead(id: string, list: string[]) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return list[Math.abs(h) % list.length];
}
