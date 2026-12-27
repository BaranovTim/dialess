-- Dialess database schema for Supabase (Postgres).
-- Run once in the Supabase SQL editor (Dashboard → SQL → New query → paste → Run).
--
-- Rules:
--   * Row-level security on every table: a user can only read their own rows.
--   * Only the server (service key, bypasses RLS) writes calls, call_events,
--     call_offers and results. The app writes nothing except its own profile settings.
--   * No audio anywhere: only text.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- profiles: one per user, filled at first launch (screens 01 and 15)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  display_name        text,
  app_language        text not null default 'en',      -- language the user types and reads
  call_language       text not null default 'auto',    -- language the AI speaks on calls; 'auto' = the number's country
  theme               text not null default 'light' check (theme in ('light', 'dark', 'system')),
  show_original       boolean not null default true,   -- show the Lithuanian line under each translation
  default_max_fee_eur numeric(8, 2) not null default 0 check (default_max_fee_eur >= 0),
  fallback_answers    text[] not null default '{}',     -- answers the AI may use without asking
  caller_id_mode      text not null default 'own' check (caller_id_mode in ('own', 'local')),
  created_at          timestamptz not null default now()
);
-- for databases created before these columns existed
alter table public.profiles add column if not exists fallback_answers text[] not null default '{}';
alter table public.profiles add column if not exists caller_id_mode text not null default 'own';

-- ---------------------------------------------------------------------------
-- caller_ids: the user's own number, verified with Twilio (screen 02)
-- ---------------------------------------------------------------------------
create table if not exists public.caller_ids (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  phone_e164           text not null,
  twilio_caller_id_sid text,
  validation_call_sid  text,
  status               text not null default 'pending' check (status in ('pending', 'verified', 'failed')),
  verified_at          timestamptz,
  created_at           timestamptz not null default now()
);
create index if not exists caller_ids_user_idx on public.caller_ids (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- calls: the call card (screen 04) is this row before Confirm.
--
-- status moves only forward:
--   draft → confirmed → ringing → in_call ⇄ waiting_for_user → ended → finished
--   draft → blocked (never dials)
-- outcome is set when status becomes finished: done | needs_ok | unsure | failed
-- ---------------------------------------------------------------------------
create table if not exists public.calls (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  caller_id_id     uuid references public.caller_ids (id) on delete set null,
  parent_call_id   uuid references public.calls (id) on delete set null,

  request_text     text not null,                 -- what the user typed (card numbers masked)
  business_name    text not null default '',
  to_e164          text not null default '',
  goal             text not null default '',      -- in the user's language
  goal_lt          text not null default '',      -- the same goal in Lithuanian, for the agent
  share_fields     jsonb not null default '[]',   -- [{label, value}]
  limits           jsonb not null default '{}',   -- {time_windows, max_extra_fee_eur, other_provider_ok, current_provider, must_keep}
  agent_notes      jsonb not null default '{}',   -- {user_name_genitive_lt, current_booking, missing_info}
  call_language    text not null default 'lt',
  user_language    text not null default 'en',

  status           text not null default 'draft' check (status in (
                     'draft', 'blocked', 'confirmed', 'ringing', 'in_call',
                     'waiting_for_user', 'ended', 'finished')),
  outcome          text check (outcome in ('done', 'needs_ok', 'unsure', 'failed', 'blocked')),
  blocked_reason   text,
  speaking         text not null default 'ai' check (speaking in ('ai', 'user')),

  twilio_call_sid      text,
  twilio_status        text,
  el_conversation_ids  text[] not null default '{}',

  scheduled_for    timestamptz,                   -- a draft the user scheduled: dialled automatically at this time
  confirmed_at     timestamptz,
  started_at       timestamptz,
  ended_at         timestamptz,
  duration_s       integer,
  created_at       timestamptz not null default now()
);
create index if not exists calls_user_idx on public.calls (user_id, created_at desc);
alter table public.calls add column if not exists scheduled_for timestamptz;
create index if not exists calls_scheduled_idx on public.calls (scheduled_for) where status = 'draft' and scheduled_for is not null;
create index if not exists calls_twilio_idx on public.calls (twilio_call_sid);

-- ---------------------------------------------------------------------------
-- call_events: the live transcript. The app subscribes with Supabase Realtime
-- (filter call_id=eq.<id>) and renders lines ordered by seq.
--   kind:    turn | system | shield | question | answer | hint | takeover
--   speaker: ai | business | user  (null for system lines)
-- A turn is inserted first with text_original, then updated with
-- text_user_lang when the translation arrives (listen for INSERT and UPDATE).
-- ---------------------------------------------------------------------------
create table if not exists public.call_events (
  id              uuid primary key default gen_random_uuid(),
  call_id         uuid not null references public.calls (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  seq             bigint generated always as identity,
  at              timestamptz not null default now(),
  t_offset_s      integer,                         -- seconds since the call was answered
  kind            text not null check (kind in ('turn', 'system', 'shield', 'question', 'answer', 'hint', 'takeover')),
  speaker         text check (speaker in ('ai', 'business', 'user')),
  text_user_lang  text,
  text_original   text,
  meta            jsonb not null default '{}'
);
create index if not exists call_events_call_idx on public.call_events (call_id, seq);

-- ---------------------------------------------------------------------------
-- call_offers: every offer the agent checked with check_offer (screen 11 lists them)
-- ---------------------------------------------------------------------------
create table if not exists public.call_offers (
  id          uuid primary key default gen_random_uuid(),
  call_id     uuid not null references public.calls (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  start_at    text,              -- local Vilnius time, 'YYYY-MM-DDTHH:MM'
  end_at      text,
  provider    text,
  fee_eur     numeric(8, 2),
  verdict     text not null check (verdict in ('allowed', 'outside_limits')),
  reasons     jsonb not null default '[]',
  label       text,
  created_at  timestamptz not null default now()
);
create index if not exists call_offers_call_idx on public.call_offers (call_id, created_at);

-- ---------------------------------------------------------------------------
-- results: written once by the server after the call (screens 10 to 13)
-- ---------------------------------------------------------------------------
create table if not exists public.results (
  call_id        uuid primary key references public.calls (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  outcome        text not null check (outcome in ('done', 'needs_ok', 'unsure', 'failed', 'blocked')),
  status_line    text not null default '',
  headline       text not null default '',
  details        jsonb not null default '{}',
  limit_checks   jsonb not null default '[]',
  readback       jsonb not null default '{}',
  offers         jsonb not null default '[]',
  unsure_fields  jsonb not null default '[]',
  failure        jsonb,
  next_steps     jsonb not null default '[]',
  hold_until     text,
  created_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.profiles    enable row level security;
alter table public.caller_ids  enable row level security;
alter table public.calls       enable row level security;
alter table public.call_events enable row level security;
alter table public.call_offers enable row level security;
alter table public.results     enable row level security;

drop policy if exists "own profile read"   on public.profiles;
drop policy if exists "own profile update" on public.profiles;
create policy "own profile read"   on public.profiles for select using (id = auth.uid());
create policy "own profile update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own caller ids" on public.caller_ids;
create policy "own caller ids" on public.caller_ids for select using (user_id = auth.uid());

drop policy if exists "own calls" on public.calls;
create policy "own calls" on public.calls for select using (user_id = auth.uid());

drop policy if exists "own events" on public.call_events;
create policy "own events" on public.call_events for select using (user_id = auth.uid());

drop policy if exists "own offers" on public.call_offers;
create policy "own offers" on public.call_offers for select using (user_id = auth.uid());

drop policy if exists "own results" on public.results;
create policy "own results" on public.results for select using (user_id = auth.uid());

-- The app may only change these profile columns itself.
revoke update on public.profiles from authenticated;
grant update (display_name, app_language, call_language, theme, show_original, default_max_fee_eur)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- A profile row for every new user
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'name'))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Prepaid balance. One row per change; the balance is the sum of amount_cents.
-- ref is unique, so a top-up or a call is never counted twice.
-- ---------------------------------------------------------------------------
create table if not exists public.balance_ledger (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  ref           text not null unique,                -- 'welcome:<user>', 'stripe:<session>', 'call:<call>'
  kind          text not null check (kind in ('welcome', 'topup', 'call', 'refund', 'adjust')),
  amount_cents  integer not null,                    -- + money in, - money spent
  call_id       uuid references public.calls (id) on delete set null,
  note          text,
  created_at    timestamptz not null default now()
);
create index if not exists balance_ledger_user on public.balance_ledger (user_id, created_at desc);

-- Free welcome credit: one row per phone number / verified ID that had it (keyed hash, no link
-- to the account, so deleting the account does not free it). Only the server reads it.
create table if not exists public.welcome_claims (
  key         text primary key,
  created_at  timestamptz not null default now()
);
alter table public.welcome_claims enable row level security;

-- Stripe Checkout sessions the user opened. Paid ones are credited to balance_ledger.
create table if not exists public.topups (
  stripe_session_id text primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  amount_cents      integer not null check (amount_cents > 0),
  currency          text not null default 'eur',
  status            text not null default 'pending' check (status in ('pending', 'paid', 'expired')),
  created_at        timestamptz not null default now(),
  paid_at           timestamptz
);
create index if not exists topups_user on public.topups (user_id, status);

alter table public.balance_ledger enable row level security;
alter table public.topups         enable row level security;
drop policy if exists "own ledger" on public.balance_ledger;
create policy "own ledger" on public.balance_ledger for select using (user_id = auth.uid());
drop policy if exists "own topups" on public.topups;
create policy "own topups" on public.topups for select using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Realtime: push changes on these tables to the app
-- ---------------------------------------------------------------------------
do $$
begin
  begin alter publication supabase_realtime add table public.calls;       exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.call_events; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.results;     exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.call_offers; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.balance_ledger; exception when duplicate_object then null; end;
end $$;

-- ---------------------------------------------------------------------------
-- ID check at sign-up (Stripe Identity)
-- ---------------------------------------------------------------------------
-- id_check_required: accounts created from now on must verify an ID before their first call.
-- Existing accounts get false (they can still verify from Settings).
alter table public.profiles add column if not exists id_check_required boolean not null default false;
alter table public.profiles alter column id_check_required set default true;
-- name_verified: display_name came from the ID. Only the server sets it.
alter table public.profiles add column if not exists name_verified boolean not null default false;

-- One row per user: their latest Stripe Identity session. No ID images or numbers are stored here:
-- Stripe keeps those. document_hash is a keyed hash, so one document verifies one account.
create table if not exists public.identity_checks (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  stripe_session_id  text,
  status             text not null default 'requires_input'
                       check (status in ('requires_input', 'processing', 'verified', 'canceled', 'duplicate')),
  first_name         text,
  last_name          text,
  document_hash      text unique,
  last_error         text,
  verified_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
alter table public.identity_checks enable row level security;
drop policy if exists "own identity" on public.identity_checks;
create policy "own identity" on public.identity_checks for select using (user_id = auth.uid());

-- Once the name comes from an ID, the app cannot change it (only the server's service key can).
create or replace function public.lock_verified_name()
returns trigger language plpgsql as $$
begin
  if old.name_verified and current_user in ('authenticated', 'anon') then
    new.display_name := old.display_name;
    new.name_verified := old.name_verified;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_lock_verified_name on public.profiles;
create trigger profiles_lock_verified_name
  before update on public.profiles
  for each row execute function public.lock_verified_name();

-- ===========================================================================
-- Dialess for business (same as supabase/business.sql)
-- ===========================================================================

-- Personal or business account, picked at sign-up (changeable in Settings).
alter table public.profiles add column if not exists account_type text not null default 'personal';
alter table public.profiles add column if not exists business_name text;
do $$ begin
  alter table public.profiles add constraint profiles_account_type check (account_type in ('personal', 'business'));
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- businesses: the receptionist's settings, one per business account
-- ---------------------------------------------------------------------------
create table if not exists public.businesses (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  name            text not null default '',
  receptionist_on boolean not null default false,
  phone_e164      text unique,                         -- the Dialess number callers ring (or forward to)
  phone_sid       text,                                -- Twilio IncomingPhoneNumber SID (PN...)
  number_since    timestamptz,                         -- when the number was given (monthly fee periods)
  greeting        text not null default '',            -- said right after the AI disclosure
  about           text not null default '',            -- what the business is and does
  services        text not null default '',            -- services and prices, one per line
  faq             text not null default '',            -- questions and answers
  address         text not null default '',
  website         text not null default '',
  languages       text[] not null default '{lt,en}',   -- first one = the language it answers in
  hours           jsonb not null default '{"0":[],"1":[["09:00","18:00"]],"2":[["09:00","18:00"]],"3":[["09:00","18:00"]],"4":[["09:00","18:00"]],"5":[["09:00","18:00"]],"6":[]}',
  timezone        text not null default 'Europe/Vilnius',
  transfer_phone  text,                                -- a real person, for calls the AI can't handle
  transfer_when   text not null default 'open' check (transfer_when in ('open', 'always', 'never')),
  take_messages   boolean not null default true,
  take_bookings   boolean not null default true,
  booking_note    text not null default '',            -- e.g. "Appointments are 30 minutes. Ask for the car model."
  notify_push     boolean not null default true,
  notify_sms      boolean not null default false,
  notify_phone    text,                                -- SMS summaries go here
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- reception_calls: every call the receptionist answered (or missed)
-- ---------------------------------------------------------------------------
create table if not exists public.reception_calls (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id) on delete cascade,
  from_e164           text,
  to_e164             text,
  caller_name         text,
  status              text not null default 'in_call' check (status in ('in_call', 'transferring', 'transferred', 'ended', 'finished')),
  outcome             text check (outcome in ('answered', 'message', 'booking', 'transferred', 'missed', 'short', 'spam')),
  topic               text,                            -- a few words, in the owner's language
  summary             text,                            -- one or two sentences, in the owner's language
  language            text,
  transcript          jsonb not null default '[]',     -- [{t, speaker: 'ai'|'caller'|'staff', original, translated}]
  twilio_call_sid     text unique,
  el_conversation_ids text[] not null default '{}',
  transferred_to      text,
  transfer_reason     text,
  started_at          timestamptz not null default now(),
  ended_at            timestamptz,
  duration_s          integer,
  ai_seconds          integer,
  transfer_seconds    integer,
  cost_cents          integer,
  created_at          timestamptz not null default now()
);
create index if not exists reception_calls_user on public.reception_calls (user_id, started_at desc);

-- ---------------------------------------------------------------------------
-- reception_requests: messages and booking requests taken on those calls
-- ---------------------------------------------------------------------------
create table if not exists public.reception_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  call_id       uuid references public.reception_calls (id) on delete set null,
  kind          text not null check (kind in ('message', 'booking')),
  caller_name   text,
  caller_phone  text,
  text          text not null default '',              -- the message or booking details, in the owner's language
  service       text,
  wanted_local  text,                                  -- 'YYYY-MM-DDTHH:MM' in the business's time zone, if known
  wanted_text   text,                                  -- the time as the caller said it
  urgent        boolean not null default false,
  status        text not null default 'new' check (status in ('new', 'done', 'confirmed', 'declined')),
  created_at    timestamptz not null default now(),
  handled_at    timestamptz
);
create index if not exists reception_requests_user on public.reception_requests (user_id, status, created_at desc);

alter table public.businesses         enable row level security;
alter table public.reception_calls    enable row level security;
alter table public.reception_requests enable row level security;
drop policy if exists "own business" on public.businesses;
create policy "own business" on public.businesses for select using (user_id = auth.uid());
drop policy if exists "own reception calls" on public.reception_calls;
create policy "own reception calls" on public.reception_calls for select using (user_id = auth.uid());
drop policy if exists "own reception requests" on public.reception_requests;
create policy "own reception requests" on public.reception_requests for select using (user_id = auth.uid());

-- ---------- notifications: one row per browser that turned them on (also in push.sql)
create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  keys        jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
-- No policies: only the server (service key) reads or writes it.
