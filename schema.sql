-- Alliance Command — Supabase schema (synced with live DB)
-- Mirrors the live Postgres schema on project ltpapowuiglswfgvrkjr.
-- Run once in Supabase: Dashboard > SQL Editor > New query > paste all > Run.

create extension if not exists pgcrypto;

-- Single-row settings table (alliance name, leader, thresholds, custom rank labels)
create table if not exists settings (
  id int primary key default 1,
  alliance_name text default '',
  leader_name text default '',
  inactivity_days int default 10,
  leaver_retention_days int default 90,
  rank_labels jsonb default '{}'::jsonb,
  discord_webhooks jsonb not null default '[]'::jsonb,
  wos_api_config jsonb not null default '{}'::jsonb,
  constraint settings_singleton check (id = 1)
);
insert into settings (id) values (1) on conflict (id) do nothing;

-- Alliance roster (active, inactive, and former members)
create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  game_id text default '',
  rank text default 'R1',
  status text not null default 'active' check (status in ('active', 'inactive', 'left')),
  custom_role text default '',
  aliases text[] not null default '{}'::text[],
  join_date date,
  left_date date,
  notes text default '',
  created_at timestamptz default now()
);

-- One row per member, upserted in place (mirrors the app's "player profile" model)
create table if not exists growth (
  member_id uuid primary key references members(id) on delete cascade,
  power numeric,
  previous_power numeric,
  furnace_level text default '',
  classes jsonb default '{}'::jsonb,
  labyrinth_score int,
  labyrinth_pos int,
  updated_date date
);

-- Logged alliance and state events (optionally linked to a Canyon or Foundry battle plan)
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  date date not null,
  type text not null,
  name text not null,
  session text default '',
  mode text default 'score',
  linked_type text,
  linked_id uuid
);

-- Member sign-ups, attendance, duration, roles, and scores per event
create table if not exists participation (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references events(id) on delete cascade,
  member_id uuid references members(id) on delete cascade,
  signed_up boolean default false,
  attended boolean default false,
  partial boolean default false, -- legacy column retained for backward compatibility
  duration_status text default 'full',
  role text default 'joiner',
  score numeric,
  strategy text default '',
  note text default '',
  created_at timestamptz not null default now(),
  unique (event_id, member_id)
);
create index if not exists idx_participation_member_id on participation (member_id);

-- Tactical battle lineups: Canyon Clash
create table if not exists canyon_assignments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  date date,
  seats jsonb not null default '{}'::jsonb,
  created_at timestamptz default now()
);

-- Tactical battle lineups: Foundry Battle (LG1 / LG2)
create table if not exists foundry_assignments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  date date,
  legion text not null default 'LG1',
  seats jsonb not null default '{}'::jsonb,
  created_at timestamptz default now()
);

-- Tactical battle lineups: Custom Events
create table if not exists custom_assignments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  date date,
  teams jsonb not null default '[]'::jsonb,
  created_at timestamptz default now()
);

-- Bear Map Generator: saved hive layouts (1-4+ traps, fixed world, banners, HQ, cities)
create table if not exists bear_maps (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  date date,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Shared per-member Bear Hunt trap-time preferences & rally scores
create table if not exists bear_profiles (
  member_id uuid primary key references members(id) on delete cascade,
  primary_trap text not null default '',
  secondary_trap text not null default '',
  rally_score numeric,
  updated_date date
);

-- Lazy-loaded combat power breakdown, Arena heroes, hero gear & chief gear (overwritten in place)
create table if not exists member_combat_stats (
  member_id uuid primary key references members(id) on delete cascade,
  chief_id text default '',
  map_x int,
  map_y int,
  kills bigint,
  vip int,
  shield_endtime bigint,
  burn_endtime bigint,
  power_stats jsonb not null default '{}'::jsonb,
  heroes jsonb not null default '[]'::jsonb,
  chief_gear jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now()
);

grant select, insert, update, delete on public.bear_maps to authenticated, service_role;
grant select, insert, update, delete on public.bear_profiles to authenticated, service_role;
grant select, insert, update, delete on public.member_combat_stats to authenticated, service_role;

-- Heartbeat table pinged by .github/workflows/keep-alive.yml to prevent free-tier pausing
create table if not exists ping (
  id int primary key default 1,
  created_at timestamptz default now()
);
insert into ping (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------
-- Row Level Security: only non-anonymous signed-in officers
-- (created manually in Authentication > Users) can read or write
-- alliance data. Uses initPlan-cached (SELECT auth.uid()) checks.
-- Only `ping` is publicly readable for the GitHub Actions keep-alive.
-- ---------------------------------------------------------------
alter table settings enable row level security;
alter table members enable row level security;
alter table growth enable row level security;
alter table events enable row level security;
alter table participation enable row level security;
alter table canyon_assignments enable row level security;
alter table foundry_assignments enable row level security;
alter table custom_assignments enable row level security;
alter table bear_maps enable row level security;
alter table bear_profiles enable row level security;
alter table member_combat_stats enable row level security;
alter table ping enable row level security;

create policy "officers full access" on settings for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on members for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on growth for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on events for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on participation for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on canyon_assignments for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on foundry_assignments for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on custom_assignments for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on bear_maps for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on bear_profiles for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "officers full access" on member_combat_stats for all to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);
create policy "public read ping" on ping for select
  using (true);
