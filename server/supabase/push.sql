-- Notifications that survive a server restart. Paste into Supabase → SQL editor → Run (safe to run twice).
-- Same as the push_subscriptions part of schema.sql, for databases created before it.
--
-- One row per browser that turned notifications on. Without this table notifications still work, but
-- each deploy forgets them until the person opens the website again.
create table if not exists public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  keys        jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
-- No policies: only the server (service key) reads or writes it.
