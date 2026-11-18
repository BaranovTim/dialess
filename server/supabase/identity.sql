-- ID check at sign-up (Stripe Identity). Paste into Supabase → SQL editor → Run (safe to run twice).
-- Same as the identity part of schema.sql, for databases created before it.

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
