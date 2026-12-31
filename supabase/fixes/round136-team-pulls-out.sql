-- Round 136: Admin → League → Team pulls out. Run once in Supabase → SQL Editor (or re-run schema.sql, which holds the same).
-- It only adds: no result, fixture or table changes until an officer uses the page. Safe to run again.
-- ── A team pulls out (round 136, Rich: "if a team pulls out we need to have a way of automatically adjusting the points") ──
-- Admin → League → Team pulls out. Nothing is deleted: the matches they had left are marked cancelled and hidden from
-- everyone, their opponents get a bye week instead, and what happens to the results already played is chosen there
-- (results = 'void': they count for nobody; 'keep': they still count). The tables are worked out in js/core/rules.js.
-- reinstate_team() puts everything back exactly as it was.
alter table fixtures add column if not exists cancelled boolean not null default false;
create table if not exists team_withdrawals (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons on delete cascade,
  league_id uuid not null references leagues on delete cascade,
  team_id uuid not null references teams on delete cascade,
  withdrawn_on date not null,
  results text not null default 'void' check (results in ('void', 'keep')),
  points_each int not null default 0 check (points_each between 0 and 20),   -- to each opponent, for every match that couldn't be played
  keep_players boolean not null default true,                                -- frames and breaks still count in the player rankings
  shield_to uuid references teams on delete set null,                        -- who takes the shield, if they held it
  missed jsonb not null default '{}',                                        -- { opponent's id: matches cancelled }
  created_at timestamptz not null default now(),
  unique (season_id, team_id)
);
alter table byes add column if not exists withdrawal_id uuid references team_withdrawals on delete cascade;
alter table team_withdrawals enable row level security;
drop policy if exists "public read" on team_withdrawals;
create policy "public read" on team_withdrawals for select using (true);
-- Written only by the two functions below.
revoke insert, update, delete, truncate on team_withdrawals from anon, authenticated;
-- A cancelled match can't be seen or changed by anyone, officers included, until the team is put back.
drop policy if exists "hide cancelled" on fixtures;
create policy "hide cancelled" on fixtures as restrictive for all using (not cancelled) with check (not cancelled);

create or replace function public.withdraw_team(p_season uuid, p_team uuid, p_on date, p_results text, p_points int default 0,
  p_keep_players boolean default true, p_shield_to uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare w team_withdrawals; lg uuid; ids uuid[];
begin
  if not public.can_manage('league') then raise exception 'Only a league officer can do this'; end if;
  if p_results not in ('void', 'keep') then raise exception 'Choose what happens to their results'; end if;
  if p_results = 'void' and p_points <> 0 then raise exception 'Points can only be given when their results are kept'; end if;
  if exists (select 1 from team_withdrawals where season_id = p_season and team_id = p_team) then raise exception 'This team has already pulled out'; end if;
  select league_id into lg from fixtures where season_id = p_season and p_team in (home_team_id, away_team_id) limit 1;
  if lg is null then raise exception 'This team has no matches this season'; end if;
  if p_shield_to is not null and (p_shield_to = p_team or not exists (select 1 from fixtures where season_id = p_season and league_id = lg and p_shield_to in (home_team_id, away_team_id))) then
    raise exception 'The shield can only go to another team in the same league'; end if;
  if exists (select 1 from fixtures where season_id = p_season and p_team in (home_team_id, away_team_id) and status = 'in_progress' and not cancelled) then
    raise exception 'They have a match being played. Finish its scorecard first'; end if;
  -- What they had left: not played, nothing on the card, on or after the day they pulled out. A postponed match is always left.
  select coalesce(array_agg(f.id), '{}') into ids from fixtures f
   where f.season_id = p_season and p_team in (f.home_team_id, f.away_team_id) and not f.cancelled
     and (f.status = 'postponed' or (f.status = 'scheduled' and (f.starts_at at time zone 'Europe/London')::date >= p_on))
     and not exists (select 1 from frames x where x.fixture_id = f.id);
  insert into team_withdrawals (season_id, league_id, team_id, withdrawn_on, results, points_each, keep_players, shield_to, missed)
  values (p_season, lg, p_team, p_on, p_results, p_points, p_keep_players, p_shield_to,
    coalesce((select jsonb_object_agg(o.opp, o.n) from (select case when home_team_id = p_team then away_team_id else home_team_id end as opp, count(*) as n
      from fixtures where id = any (ids) group by 1) o), '{}'))
  returning * into w;
  update fixtures set cancelled = true where id = any (ids);
  -- The other teams have a free week on those dates (unless they play someone else that night).
  insert into byes (season_id, league_id, team_id, bye_on, withdrawal_id)
  select distinct on (o.opp, o.day) p_season, lg, o.opp, o.day, w.id from (
    select case when home_team_id = p_team then away_team_id else home_team_id end as opp, (starts_at at time zone 'Europe/London')::date as day
      from fixtures where id = any (ids) and status = 'scheduled') o
   where not exists (select 1 from fixtures x where x.season_id = p_season and not x.cancelled and o.opp in (x.home_team_id, x.away_team_id) and (x.starts_at at time zone 'Europe/London')::date = o.day)
     and not exists (select 1 from team_withdrawals g where g.season_id = p_season and g.team_id = o.opp)
  on conflict (season_id, team_id, bye_on) do nothing;
  insert into audit_log (actor_id, actor, action, table_name, row_id, label)
  select auth.uid(), public.audit_actor(), 'changed', 'teams', p_team::text, (select name from teams where id = p_team) || ' pulled out: ' || cardinality(ids) || ' matches cancelled';
  return cardinality(ids);
end $$;

create or replace function public.reinstate_team(p_season uuid, p_team uuid) returns int
language plpgsql security definer set search_path = public as $$
declare w team_withdrawals; n int;
begin
  if not public.can_manage('league') then raise exception 'Only a league officer can do this'; end if;
  select * into w from team_withdrawals where season_id = p_season and team_id = p_team for update;
  if w.id is null then raise exception 'This team has not pulled out'; end if;
  -- Matches against another team that has also pulled out stay cancelled.
  update fixtures f set cancelled = false where f.season_id = p_season and f.cancelled and p_team in (f.home_team_id, f.away_team_id)
    and not exists (select 1 from team_withdrawals o where o.season_id = p_season and o.team_id <> p_team and o.team_id in (f.home_team_id, f.away_team_id));
  get diagnostics n = row_count;
  delete from team_withdrawals where id = w.id;   -- its bye weeks go with it
  insert into audit_log (actor_id, actor, action, table_name, row_id, label)
  select auth.uid(), public.audit_actor(), 'changed', 'teams', p_team::text, (select name from teams where id = p_team) || ' put back in: ' || n || ' matches restored';
  return n;
end $$;
revoke all on function public.withdraw_team(uuid, uuid, date, text, int, boolean, uuid), public.reinstate_team(uuid, uuid) from public, anon;
grant execute on function public.withdraw_team(uuid, uuid, date, text, int, boolean, uuid), public.reinstate_team(uuid, uuid) to authenticated;

create or replace function public.schema_version() returns int language sql immutable as $$ select 48 $$;
grant execute on function public.schema_version() to anon, authenticated;
notify pgrst, 'reload schema';
