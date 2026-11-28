-- Dialess for business: account type, the AI receptionist, its incoming calls and the messages and
-- booking requests it takes. Paste into Supabase → SQL editor → Run (safe to run twice).
-- Also part of schema.sql for new databases.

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
