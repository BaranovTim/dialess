// Writes transcript lines and status lines into call_events. Supabase Realtime pushes them to the app.
import { notifyUser } from './push.ts';
import { config } from '../config.ts';
import { db, eq } from '../db.ts';
import { log } from '../log.ts';
import { claudeText } from '../providers/claude.ts';
import type { Call, CallEvent, EventKind, Speaker } from '../types.ts';
import { languageName } from './lang.ts';
import { maskSensitive } from './safety.ts';
import { secondsBetween } from './time.ts';

type NewEvent = {
  kind: EventKind;
  speaker?: Speaker | null;
  text_user_lang?: string | null;
  text_original?: string | null;
  meta?: Record<string, unknown>;
  /** Seconds into the call; default: now. */
  t_offset_s?: number | null;
};

export async function addEvent(call: Pick<Call, 'id' | 'user_id' | 'started_at'>, e: NewEvent): Promise<CallEvent> {
  const [row] = await db.insert<CallEvent>('call_events', {
    call_id: call.id,
    user_id: call.user_id,
    t_offset_s: e.t_offset_s != null ? e.t_offset_s : secondsBetween(call.started_at),
    kind: e.kind,
    speaker: e.speaker ?? null,
    text_user_lang: e.text_user_lang == null ? null : maskSensitive(e.text_user_lang).text,
    text_original: e.text_original == null ? null : maskSensitive(e.text_original).text,
    meta: e.meta ?? {},
  });
  // A question from the business: tell the user even if Dialess is closed.
  if (e.kind === 'question' && e.text_user_lang) {
    void notifyUser(call.user_id, { title: 'They asked you a question', body: maskSensitive(e.text_user_lang).text, url: `/#/call/${call.id}`, tag: 'q-' + call.id });
  }
  return row!;
}

export async function updateEvent(id: string, patch: Partial<Pick<CallEvent, 'text_user_lang' | 'text_original' | 'meta'>>) {
  const p: Record<string, unknown> = { ...patch };
  if (typeof patch.text_user_lang === 'string') p.text_user_lang = maskSensitive(patch.text_user_lang).text;
  if (typeof patch.text_original === 'string') p.text_original = maskSensitive(patch.text_original).text;
  await db.update('call_events', { id: eq(id) }, p);
}

export function listEvents(callId: string): Promise<CallEvent[]> {
  return db.select<CallEvent>('call_events', { call_id: eq(callId), order: 'seq.asc', limit: 1000 });
}

/** Translates one spoken line from the call language into the user's language (or the reverse with from/to). */
export async function translateLine(text: string, toLang: string, fromLang = 'lt'): Promise<string> {
  if (!text.trim() || toLang === fromLang) return text;
  return claudeText({
    model: config.claude.fastModel,
    maxTokens: 300,
    effort: 'low',
    system:
      `You translate single lines from a live phone call between an AI assistant and a business. ` +
      `Translate from ${languageName(fromLang)} into ${languageName(toLang)}. ` +
      `Keep names, times, dates and prices exact. If a part is unclear, keep it and mark it with [unclear]. ` +
      `Output only the translation, nothing else.`,
    user: text,
  });
}

/**
 * Inserts a spoken line right away (original text), then fills in the translation.
 * The app shows the original first and swaps in the translation when the UPDATE arrives.
 */
export async function addTurn(
  call: Pick<Call, 'id' | 'user_id' | 'started_at' | 'user_language'> & { call_language?: string },
  speaker: Speaker,
  original: string,
  meta: Record<string, unknown> = {},
  knownTranslation?: string,
  tOffsetS?: number | null,
): Promise<CallEvent> {
  const row = await addEvent(call, {
    t_offset_s: tOffsetS,
    kind: 'turn',
    speaker,
    text_original: original,
    text_user_lang: knownTranslation ?? (call.user_language === (call.call_language || 'lt') ? original : null),
    meta,
  });
  if (!knownTranslation && call.user_language !== (call.call_language || 'lt')) {
    translateLine(original, call.user_language, call.call_language || 'lt')
      .then((t) => updateEvent(row.id, { text_user_lang: t }))
      .catch((e) => log.warn('translation failed', e?.message || e));
  }
  return row;
}
