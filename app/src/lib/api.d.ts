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
  account_type?: 'personal' | 'business';
  business_name?: string | null;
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
  price_from_cents?: number; billing_step_seconds?: number; prices?: { prefix: string; label: string; cents: number }[];
  welcome_needs_phone?: boolean; welcome_needs_id?: boolean; welcome_credit_cents?: number; unlimited?: boolean;
  packs_cents: number[]; ledger: LedgerEntry[]; min_topup_cents?: number; max_topup_cents?: number;
}
/** Dialess for business: the AI receptionist. */
export type Hours = Record<string, [string, string][]>;
export interface Business {
  user_id?: string; name: string; receptionist_on: boolean; phone_e164: string | null;
  greeting: string; about: string; services: string; faq: string; address: string; website: string;
  languages: string[]; hours: Hours; timezone: string;
  transfer_phone: string | null; transfer_when: 'open' | 'always' | 'never';
  take_messages: boolean; take_bookings: boolean; booking_note: string;
  notify_push: boolean; notify_sms: boolean; notify_phone: string | null;
}
export interface BusinessView {
  business: Business; gaps: string[]; live: boolean; agent_ready: boolean; open_now: boolean; can_transfer_now: boolean;
  first_message: string; number_pretty: string | null; numbers_available: boolean;
  pricing: { currency: string; per_minute_cents: number; transfer_per_minute_cents: number; monthly_cents: number; text: string };
  counts: { new_requests: number; calls_today: number; calls_week: number };
  balance_cents: number; balance_text: string;
}
export interface ReceptionLine { t: number; speaker: 'ai' | 'caller' | 'staff'; original: string; translated: string | null }
export interface ReceptionCall {
  id: string; from_e164: string | null; caller_name: string | null;
  status: 'in_call' | 'transferring' | 'transferred' | 'ended' | 'finished';
  outcome: 'answered' | 'message' | 'booking' | 'transferred' | 'missed' | 'short' | 'spam' | null;
  topic: string | null; summary: string | null; started_at: string; duration_s: number | null; cost_cents?: number; language?: string;
  transcript: ReceptionLine[];
}
export interface ReceptionRequest {
  id: string; call_id: string | null; kind: 'message' | 'booking'; caller_name: string | null; caller_phone: string | null;
  text: string; service?: string | null; wanted_local?: string | null; wanted_text?: string | null; urgent: boolean;
  status: 'new' | 'done' | 'confirmed' | 'declined'; created_at: string; handled_at: string | null;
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
  draft(text: string, to: string, business?: string, replaces?: string, callLanguage?: string, opts?: { hold?: boolean; followUpOf?: string; intent?: 'call'; said?: string }): Promise<DraftResponse>;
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
  retry(id: string, inMinutes?: number, fromDialess?: boolean): Promise<Call>;
  callback(id: string, body: { offer_id?: string; choice?: string; answer?: string; release?: boolean }): Promise<Call>;
  again(id: string, opts?: { inMinutes?: number; fromDialess?: boolean }): Promise<Call>;
  deleteHistory(): Promise<{ deleted: number }>;
  deleteAccount(): Promise<void>;
  deleteCall(id: string): Promise<{ deleted: number }>;
  callerIds(): Promise<(CallerId & { twilio_caller_id_sid?: string | null })[]>;
  billing(): Promise<Billing>;
  callPrice(id: string): Promise<{ price_per_minute_cents: number; billing_step_seconds: number; min_start_cents: number }>;
  topup(cents: number, returnTo?: string): Promise<{ id: string | null; url: string | null; demo?: boolean }>;
  syncTopup(id: string): Promise<{ paid: boolean; added: boolean; billing: Billing }>;
  identity(): Promise<Identity>;
  startIdentity(returnTo?: string): Promise<{ id: string | null; url: string | null }>;
  syncIdentity(): Promise<Identity>;
  setAccountType(type: 'personal' | 'business', name?: string): Promise<{ profile: Profile; business: Business | null }>;
  business(): Promise<BusinessView>;
  saveBusiness(patch: Partial<Business>): Promise<BusinessView>;
  bizNumber(): Promise<BusinessView>;
  bizCalls(n?: number): Promise<ReceptionCall[]>;
  bizCall(id: string): Promise<{ call: ReceptionCall; requests: ReceptionRequest[] }>;
  deleteBizCall(id: string): Promise<{ deleted: number }>;
  bizRequests(status?: 'open' | 'all'): Promise<ReceptionRequest[]>;
  setRequest(id: string, status: ReceptionRequest['status']): Promise<{ request: ReceptionRequest }>;
  bizSimulate(): Promise<{ call: ReceptionCall }>;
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
  /** Greeting, "Can you repeat that more slowly?" and goodbye, in the call language. */
  phrases(lang: string): string[];
  disclosure(lang: string, name: string): string;
};
export function ApiError(message: string, code?: string, status?: number): ApiErrorT;
