// Row shapes as stored in Supabase.

export type CallStatus =
  | 'draft'
  | 'blocked'
  | 'confirmed'
  | 'ringing'
  | 'in_call'
  | 'waiting_for_user'
  | 'ended'
  | 'finished';

export type Outcome = 'done' | 'needs_ok' | 'unsure' | 'failed' | 'blocked';

export type TimeWindow = { from: string; to: string }; // local time 'YYYY-MM-DDTHH:MM'

export type Limits = {
  time_windows: TimeWindow[];
  max_extra_fee_eur: number;
  other_provider_ok: boolean;
  current_provider?: string | null;
  must_keep: string[];
};

export type ShareField = { label: string; value: string };

export type AgentNotes = {
  user_name_genitive_lt?: string;
  current_booking?: string;
  /** What the AI says right after its introduction, in the call language. */
  opening_lt?: string;
  missing_info?: string[];
  clarify?: Clarify[];
  /** Short chat title in the user's language, e.g. "Dentist: move to Friday". */
  title?: string;
  /** Set when the AI looked the place up on the web because the user gave no number. */
  address?: string;
  found_by_ai?: boolean;
  /** What kind of call this is: only a booking needs an agreed, read-back result to count as done. */
  kind?: CallKind;
  /** One of several places called at once: ask to hold, never book. */
  hold_only?: boolean;
  /** "Try again" reuses the call: which attempt this is (from 2), and the talk time of the earlier ones. */
  attempt?: number;
  earlier_s?: number;
  /** Why a scheduled call did not happen, shown on its card. */
  schedule_problem?: string;
  /** What the user wrote in the chat for this call, when it continues an earlier one (a follow-up, a call-back, "try again"). */
  user_said?: string;
};

export type CallKind = 'booking' | 'info' | 'personal';

/** A short question asked BEFORE the call card, when the request misses something the call needs. */
export type Clarify = { question: string; options: string[] };

export type Profile = {
  id: string;
  display_name: string | null;
  app_language: string;
  call_language: string;
  theme: string;
  show_original: boolean;
  default_max_fee_eur: number;
  /** Answers the AI may use without asking, e.g. "any weekday after 15:00". */
  fallback_answers?: string[] | null;
  /** 'own' = the user's verified number; 'local' = a local Lithuanian number (for users abroad). */
  caller_id_mode?: 'own' | 'local' | null;
};

export type CallerId = {
  id: string;
  user_id: string;
  phone_e164: string;
  twilio_caller_id_sid: string | null;
  validation_call_sid: string | null;
  status: 'pending' | 'verified' | 'failed';
  verified_at: string | null;
};

export type Call = {
  id: string;
  user_id: string;
  caller_id_id: string | null;
  parent_call_id: string | null;
  request_text: string;
  business_name: string;
  to_e164: string;
  goal: string;
  goal_lt: string;
  share_fields: ShareField[];
  limits: Limits;
  agent_notes: AgentNotes;
  call_language: string;
  user_language: string;
  status: CallStatus;
  outcome: Outcome | null;
  blocked_reason: string | null;
  speaking: 'ai' | 'user';
  twilio_call_sid: string | null;
  twilio_status: string | null;
  el_conversation_ids: string[];
  scheduled_for?: string | null;
  confirmed_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration_s: number | null;
  created_at: string;
};

export type EventKind = 'turn' | 'system' | 'shield' | 'question' | 'answer' | 'hint' | 'takeover';
export type Speaker = 'ai' | 'business' | 'user';

export type CallEvent = {
  id: string;
  call_id: string;
  user_id: string;
  seq: number;
  at: string;
  t_offset_s: number | null;
  kind: EventKind;
  speaker: Speaker | null;
  text_user_lang: string | null;
  text_original: string | null;
  meta: Record<string, any>;
};

export type Offer = {
  id: string;
  call_id: string;
  start_at: string | null;
  end_at: string | null;
  provider: string | null;
  fee_eur: number | null;
  verdict: 'allowed' | 'outside_limits';
  reasons: string[];
  label: string | null;
  created_at: string;
};

export type ResultRow = {
  call_id: string;
  user_id: string;
  outcome: Outcome;
  status_line: string;
  headline: string;
  details: Record<string, any>;
  limit_checks: { label: string; ok: boolean; evidence?: string }[];
  readback: { done: boolean; quote_original?: string; quote_user_lang?: string };
  offers: { label: string; start?: string | null; provider?: string | null; fee_eur?: number | null; within_limits: boolean; offer_id?: string | null }[];
  unsure_fields: { field: string; options: string[]; evidence_original?: string; evidence_user_lang?: string }[];
  failure: { reason: string; detail: string } | null;
  next_steps: string[];
  hold_until: string | null;
};
