// Types for api.js (the data layer shared with the website).
export type Json = any;

export interface Limits {
  time_windows: { from: string; to: string }[];
  max_extra_fee_eur: number;
  other_provider_ok: boolean;
  current_provider: string | null;
  must_keep: string[];
}
export interface Call {
  id: string;
  parent_call_id: string | null;
  caller_id_id?: string | null;
  request_text: string;
  business_name: string;
  to_e164: string;
  goal: string;
  goal_lt?: string;
  share_fields: { label: string; value: string }[];
  limits: Limits;
  agent_notes: Json;
  call_language?: string;
  user_language?: string;
  status: 'draft' | 'blocked' | 'confirmed' | 'ringing' | 'in_call' | 'waiting_for_user' | 'ended' | 'finished';
  outcome: 'done' | 'needs_ok' | 'unsure' | 'failed' | 'blocked' | null;
  blocked_reason: string | null;
  speaking: 'ai' | 'user';
  scheduled_for: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration_s: number | null;
  created_at: string;
  headline?: string | null;
}
export interface CallEvent {
  id: string;
  call_id: string;
  seq: number;
  at: string;
  t_offset_s: number | null;
  kind: 'turn' | 'system' | 'shield' | 'question' | 'answer' | 'hint' | 'takeover';
  speaker: 'ai' | 'business' | 'user' | null;
  text_user_lang: string | null;
  text_original: string | null;
  meta: Json;
}
export interface Offer {
  offer_id: string;
  label: string;
  start?: string;
  provider?: string;
  fee_eur?: number | null;
  within_limits: boolean;
  tag?: string;
}
export interface Result {
  call_id: string;
  outcome: 'done' | 'needs_ok' | 'unsure' | 'failed';
  status_line: string;
  headline: string;
  details: Json;
  limit_checks: { label: string; ok: boolean }[];
  readback: Json;
  offers: Offer[];
  unsure_fields: { field: string; options?: string[]; evidence_original?: string; evidence_user_lang?: string }[];
  failure: { reason: string; detail: string } | null;
  next_steps: string[];
  hold_until: string | null;
}
export interface Bundle { call: Call; events: CallEvent[]; result: Result | null; offers: Json[] }
export interface Profile {
  id: string;
  display_name?: string;
  app_language?: string;
  call_language?: string;
  theme?: string;
  show_original?: boolean;
  default_max_fee_eur?: number;
  fallback_answers?: string[];
  caller_id_mode?: 'own' | 'local';
  /** The name came from a verified ID: the app cannot change it. */
  name_verified?: boolean;
  id_check_required?: boolean;
}
/** ID check at sign-up (Stripe Identity). */
export interface Identity {
  enabled: boolean;
  required: boolean; // this account must verify before calling
  verified: boolean;
  status: 'none' | 'requires_input' | 'processing' | 'verified' | 'canceled' | 'duplicate';
  name: string | null;
  error: string | null;
}
export interface CallerId { id: string; phone_e164: string; status: string }
export interface DraftResponse {
  call: Call;
  blocked: boolean;
  category?: string;
  reason?: string;
  alternatives?: string[];
  missing_info?: string[];
  clarify?: { question: string; options?: string[] }[];
}

export interface LedgerEntry { id: string; kind: 'welcome' | 'topup' | 'call' | 'refund' | 'adjust'; amount_cents: number; note: string | null; call_id?: string | null; at: string }
export interface Billing {
  enabled: boolean; payments: boolean; test_mode: boolean; demo?: boolean; currency: string;
  balance_cents: number; price_per_minute_cents: number; min_start_cents: number; minutes_left: number; can_call: boolean;
  packs_cents: number[]; ledger: LedgerEntry[]; min_topup_cents?: number; max_topup_cents?: number;
}
export interface Api {
  mode: 'live' | 'demo';
  simulate: boolean;
  config: Json;
  getSession(): Json;
  /** Live backend only: the server address and a fresh access token, for the live call audio socket. */
  serverUrl?(): string;
  accessToken?(): Promise<string>;
  signIn(email: string, password: string): Promise<void>;
  signUp(name: string, email?: string, password?: string): Promise<void>;
  signOut(): Promise<void>;
  accountPhone(): Promise<{ phone: string | null; confirmed: boolean }>;
  addPhone(phone: string): Promise<{ phone: string; demoCode?: string }>;
  confirmPhone(phone: string, code: string): Promise<{ phone: string }>;
  sendCode(phone: string): Promise<{ phone: string; demoCode?: string }>;
  verifyCode(phone: string, code: string): Promise<{ isNew: boolean }>;
  getProfile(): Promise<Profile | null>;
  updateProfile(patch: Partial<Profile>): Promise<Profile | null>;
  getCallerId(): Promise<CallerId | null>;
  startVerify(phone: string): Promise<{ id: string; code: string; verified: boolean }>;
  checkVerify(id: string): Promise<string>;
  draft(text: string, to: string, business?: string, replaces?: string, callLanguage?: string): Promise<DraftResponse>;
  schedule(id: string, at: string): Promise<Call>;
  unschedule(id: string): Promise<Call>;
  patchCall(id: string, patch: Json): Promise<Call>;
  confirm(id: string): Promise<{ call: Call }>;
  answer(id: string, text: string): Promise<{ delivered: boolean }>;
  hint(id: string, text: string): Promise<Json>;
  takeover(id: string): Promise<{ token: string | null; simulated?: boolean; via_phone?: boolean; connect_params?: Json }>;
  handback(id: string): Promise<Json>;
  end(id: string): Promise<Json>;
  markDone(id: string): Promise<Call>;
  retry(id: string): Promise<Call>;
  callback(id: string, body: { offer_id?: string; choice?: string; answer?: string }): Promise<Call>;
  deleteHistory(): Promise<{ deleted: number }>;
  deleteAccount(): Promise<void>;
  deleteCall(id: string): Promise<{ deleted: number }>;
  callerIds(): Promise<(CallerId & { twilio_caller_id_sid?: string | null })[]>;
  billing(): Promise<Billing>;
  topup(cents: number, returnTo?: string): Promise<{ id: string | null; url: string | null; demo?: boolean }>;
  syncTopup(id: string): Promise<{ paid: boolean; added: boolean; billing: Billing }>;
  identity(): Promise<Identity>;
  startIdentity(returnTo?: string): Promise<{ id: string | null; url: string | null }>;
  syncIdentity(): Promise<Identity>;
  load(id: string): Promise<Bundle>;
  listCalls(): Promise<Call[]>;
}

export interface ApiErrorT extends Error { code: string; status: number; suggestion?: string | null }

export function init(opts: { serverUrl?: string; demo?: boolean; askTimeout?: number }): Promise<Api>;
export const store: { get<T = any>(k: string): T | null; set(k: string, v: unknown): void; del(k: string): void };
export const Lang: {
  CALL_LANGS: string[];
  forNumber(e164: string): string | null;
  pick(choice: string | undefined, e164: string): string;
  disclosure(lang: string, name: string): string;
};
export function ApiError(message: string, code?: string, status?: number): ApiErrorT;
