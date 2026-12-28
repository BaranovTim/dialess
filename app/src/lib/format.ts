// Formatting and call-state helpers (same rules as the website, web/js/app.js).
import type { Bundle, Call, CallEvent } from './api';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtLocal(local?: string | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(local || '');
  if (!m) return local || '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return DAYS[d.getUTCDay()] + ' ' + +m[3] + ' ' + MONTHS[+m[2] - 1] + ', ' + m[4];
}
// Returns [plain part, bold part]
export function fmtWindow(w?: { from: string; to: string } | null): [string, string] {
  if (!w || !w.from || !w.to) return ['', ''];
  if (w.from === w.to) { const s = fmtLocal(w.from); return [s.replace(/\d\d:\d\d$/, ''), s.slice(-5)]; }
  if (w.from.slice(0, 10) === w.to.slice(0, 10)) { const s = fmtLocal(w.from); return [s.replace(/\d\d:\d\d$/, ''), s.slice(-5) + ' – ' + w.to.slice(11, 16)]; }
  return [fmtLocal(w.from) + ' – ' + fmtLocal(w.to), ''];
}
export function pretty(e164?: string | null) {
  const s = String(e164 || '');
  if (s.indexOf('+370') !== 0 || s.length !== 12) return s;
  const r = s.slice(4);
  if (r[0] === '6') return '+370 ' + r.slice(0, 3) + ' ' + r.slice(3, 5) + ' ' + r.slice(5);
  if (r[0] === '5') return '+370 5 ' + r.slice(1, 4) + ' ' + r.slice(4);
  return '+370 ' + r.slice(0, 2) + ' ' + r.slice(2, 5) + ' ' + r.slice(5);
}
export function initials(name?: string | null) {
  const w = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return (((w[0] || '?')[0] || '?') + (w[1] ? w[1][0] : '')).toUpperCase();
}
export function mmss(s: number) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
export function durText(s: number) { s = Math.round(s || 0); return s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60) + ' s' : s + ' s'; }
export function whenText(isoStr?: string | null) {
  if (!isoStr) return '';
  const d = new Date(isoStr), now = new Date();
  const t = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  if (d.toDateString() === now.toDateString()) return 'today ' + t;
  return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ', ' + t;
}
export function localInput(d: Date) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + 'T' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
export function schedText(isoStr: string) { return fmtLocal(localInput(new Date(isoStr))); }
export function isToday(isoStr: string) { return new Date(isoStr).toDateString() === new Date().toDateString(); }

export const LANGS: [string, string, string][] = [['en', 'English', 'English'], ['lt', 'Lietuvių', 'Lithuanian'], ['uk', 'Українська', 'Ukrainian'], ['ru', 'Русский', 'Russian'], ['pl', 'Polski', 'Polish'],
  ['be', 'Беларуская', 'Belarusian'], ['de', 'Deutsch', 'German'], ['fr', 'Français', 'French'], ['es', 'Español', 'Spanish'], ['it', 'Italiano', 'Italian'],
  ['pt', 'Português', 'Portuguese'], ['tr', 'Türkçe', 'Turkish'], ['ar', 'العربية', 'Arabic'], ['hi', 'हिन्दी', 'Hindi'], ['ur', 'اردو', 'Urdu'], ['bn', 'বাংলা', 'Bengali'],
  ['zh', '中文', 'Chinese'], ['ja', '日本語', 'Japanese'], ['ko', '한국어', 'Korean'], ['vi', 'Tiếng Việt', 'Vietnamese'], ['fil', 'Filipino', 'Filipino'], ['uz', 'Oʻzbekcha', 'Uzbek'],
  ['kk', 'Қазақша', 'Kazakh'], ['ka', 'ქართული', 'Georgian'], ['az', 'Azərbaycanca', 'Azerbaijani'], ['lv', 'Latviešu', 'Latvian'], ['et', 'Eesti', 'Estonian'],
  ['yo', 'Yorùbá', 'Yoruba'], ['ig', 'Igbo', 'Igbo'], ['ha', 'Hausa', 'Hausa']];
export function nativeName(code?: string) { const l = LANGS.find((x) => x[0] === code); return l ? l[1] : code || ''; }
export function langName(code?: string) { const l = LANGS.find((x) => x[0] === code); return l ? l[2] : 'English'; }
export function callLang(c?: Call | null) { return (c && c.call_language) || 'lt'; }

export type Tone = 'ok' | 'warn' | 'bad' | 'info';
export const STATUS: Record<string, [Tone, string]> = {
  done: ['ok', 'Done'], needs_ok: ['warn', 'Needs OK'], unsure: ['warn', 'Unsure'], failed: ['bad', 'Failed'], blocked: ['bad', 'Blocked'],
  chat: ['info', 'Answered'], draft: ['info', 'Draft'], scheduled: ['info', 'Scheduled'], live: ['bad', 'Live'], writing: ['info', 'Finishing'],
};
export type Phase = 'draft' | 'blocked' | 'calling' | 'live' | 'writing' | 'result';
export function phaseOf(c: Call): Phase {
  if (c.status === 'draft') return 'draft';
  if (c.status === 'blocked') return 'blocked';
  if (c.status === 'confirmed' || c.status === 'ringing') return 'calling';
  if (c.status === 'in_call' || c.status === 'waiting_for_user') return 'live';
  if (c.status === 'ended') return 'writing';
  return 'result';
}
export function statusKey(c: Call) {
  if (c.agent_notes?.chat) return 'chat';
  const p = phaseOf(c);
  if (p === 'draft' && c.scheduled_for) return 'scheduled';
  return p === 'result' ? c.outcome || 'failed' : p === 'calling' || p === 'live' ? 'live' : p;
}
// The question the business asked that you did not answer during the call, if any.
export function pendingQuestion(b?: Bundle | null): CallEvent | null {
  if (!b || !b.result || b.result.outcome !== 'needs_ok') return null;
  return b.events.filter((e) => e.kind === 'question' && e.meta && (e.meta.status === 'expired' || /don.?t know|call (them )?back|not now/i.test(e.meta.answer || ''))).pop() || null;
}
