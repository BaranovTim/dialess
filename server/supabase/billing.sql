-- Balance and top-ups. Paste into Supabase → SQL editor → Run (safe to run twice).
-- Same as the billing part of schema.sql, for databases created before it.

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

do $$
begin
  begin alter publication supabase_realtime add table public.balance_ledger; exception when duplicate_object then null; end;
end $$;
