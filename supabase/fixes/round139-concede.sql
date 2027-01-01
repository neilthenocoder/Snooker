-- Round 139: the same as the end of supabase/schema.sql, on its own. Safe to run more than once. Nothing is deleted.
-- ── Round 139 (Geoff): a team concedes a league match ───────────────────────────
-- It goes down as 5–0 (home_score / away_score, like a result with no scorecard) and the opponents named each get the
-- ranking points of a frame won: conceded = { "by": "<team id>", "players": ["<player id>", …], "at", "was", "was_off" }.
-- `was` is the match's status before, so taking it back (by_team = null) puts it as it was. No frame is added or removed.
alter table fixtures add column if not exists conceded jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fixtures_conceded_check') then
    alter table fixtures add constraint fixtures_conceded_check check (conceded is null or jsonb_typeof(conceded) = 'object');
  end if;
end $$;
create or replace function public.concede_fixture(fid uuid, by_team uuid, p_players uuid[] default '{}') returns void
language plpgsql security definer set search_path = public as $$
declare f fixtures; winner uuid; list uuid[];
begin
  if not coalesce(public.can_manage('matchnights'), false) then raise exception 'Only a league officer can do this'; end if;
  select * into f from fixtures where id = fid for update;
  if not found then raise exception 'That match is not on the website'; end if;
  if by_team is null then
    if f.conceded is null then raise exception 'This match was not conceded'; end if;
    update fixtures set status = coalesce(f.conceded->>'was', 'scheduled'), postponed_at = (f.conceded->>'was_off')::timestamptz,
      home_score = null, away_score = null, conceded = null where id = fid;
    return;
  end if;
  if by_team not in (f.home_team_id, f.away_team_id) then raise exception 'That team is not playing in this match'; end if;
  if f.status not in ('scheduled', 'in_progress', 'postponed') then raise exception 'This match already has a result'; end if;
  if exists (select 1 from frames where fixture_id = fid) then
    raise exception 'There are players on this scorecard. Clear the draw, or take them off the card, first';
  end if;
  winner := case when by_team = f.home_team_id then f.away_team_id else f.home_team_id end;
  select coalesce(array_agg(distinct x), '{}') into list from unnest(p_players) x;
  if cardinality(list) > 5 or exists (select 1 from unnest(list) x where not exists (select 1 from players p where p.id = x and p.team_id = winner)) then
    raise exception 'Choose up to 5 players of the other team';
  end if;
  update fixtures set status = 'approved', postponed_at = null,
    home_score = case when winner = home_team_id then 5 else 0 end, away_score = case when winner = away_team_id then 5 else 0 end,
    conceded = jsonb_build_object('by', by_team, 'players', to_jsonb(list), 'at', now(), 'was', f.status, 'was_off', f.postponed_at)
  where id = fid;
end $$;
revoke all on function public.concede_fixture(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.concede_fixture(uuid, uuid, uuid[]) to authenticated;

create or replace function public.schema_version() returns int language sql immutable as $$ select 50 $$;
notify pgrst, 'reload schema';
