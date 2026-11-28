-- Free welcome credit: once per person. Paste into Supabase → SQL editor → Run (safe to run twice).
-- Same as the welcome_claims part of schema.sql, for databases created before it.
--
-- One row per phone number and per verified ID that has had the welcome credit. The key is a keyed
-- hash (no phone number or name is stored), and there is no link to auth.users on purpose:
-- deleting the account keeps the row, so signing up again does not give the credit twice.
create table if not exists public.welcome_claims (
  key         text primary key,
  created_at  timestamptz not null default now()
);
alter table public.welcome_claims enable row level security;
-- No policies: only the server (service key) reads or writes it.
-- Accounts that had the credit before this table existed are claimed by the server when they are deleted.
