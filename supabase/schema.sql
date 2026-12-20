-- Daily Accountability Tracker — Supabase schema
-- Run this once in Supabase dashboard -> SQL Editor -> New query -> Run.
--
-- Security model: the frontend ships the public anon key. That is safe ONLY
-- because row-level security (RLS) is enabled below and every policy limits
-- rows to auth.uid() = the row owner. Never expose the service_role key in
-- frontend code: it bypasses RLS entirely.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
-- One row per user: coach contact + goals. Defaults are blank/generic;
-- no personal data is seeded.
create table if not exists public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  coach_whatsapp text not null default '',
  coach_email    text not null default '',
  goals          jsonb not null default '{
    "stepsGoal": 5000,
    "hotWaterGoal": 2,
    "breaksGoal": 10,
    "targetWeightKg": null,
    "reference": "male"
  }'::jsonb,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ------------------------------------------------------------ daily entries
-- One row per user per day. The checklist payload lives in `data` (jsonb) so
-- the app can evolve without migrations; completion fields are denormalised
-- for quick streak/summary queries (e.g. from Muse via the REST API).
create table if not exists public.daily_entries (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  entry_date         date not null,
  data               jsonb not null default '{}'::jsonb,
  completion_percent numeric(5,2) not null default 0
                     check (completion_percent >= 0 and completion_percent <= 100),
  items_done         integer not null default 0 check (items_done >= 0),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, entry_date)
);

create index if not exists daily_entries_user_date_idx
  on public.daily_entries (user_id, entry_date desc);

-- ------------------------------------------------------------- updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists daily_entries_set_updated_at on public.daily_entries;
create trigger daily_entries_set_updated_at
  before update on public.daily_entries
  for each row execute function public.set_updated_at();

-- ------------------------------------------------- auto-create profile row
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------- row-level security
alter table public.profiles enable row level security;
alter table public.daily_entries enable row level security;

-- profiles: a user can only see and change their own row.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own" on public.profiles
  for delete to authenticated using (auth.uid() = id);

-- daily_entries: a user can only see and change their own entries.
drop policy if exists "daily_entries_select_own" on public.daily_entries;
create policy "daily_entries_select_own" on public.daily_entries
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "daily_entries_insert_own" on public.daily_entries;
create policy "daily_entries_insert_own" on public.daily_entries
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "daily_entries_update_own" on public.daily_entries;
create policy "daily_entries_update_own" on public.daily_entries
  for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "daily_entries_delete_own" on public.daily_entries;
create policy "daily_entries_delete_own" on public.daily_entries
  for delete to authenticated using (auth.uid() = user_id);

-- Note: no policies are granted to the `anon` role, so unauthenticated
-- requests with only the anon key can read/write nothing.
