-- Round 138: the same as the end of supabase/schema.sql, on its own. Safe to run more than once. Nothing is deleted.
-- ── Round 138 (the rule sheet and the 2026 AGM) ─────────────────────────────────
-- Who called a league match off, and when: [{ "by": "<team id>", "at": "<when>" }]. Kept after the match gets its new date,
-- because the runabout shield passes on at that moment if the holders called it off (league rule 13; shieldHolder() in rules.js).
alter table fixtures add column if not exists called_off jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fixtures_called_off_check') then
    alter table fixtures add constraint fixtures_called_off_check check (jsonb_typeof(called_off) = 'array');
  end if;
end $$;
-- The away player's extra points were brought in part way through: matches finished before this day were played without them.
alter table competitions add column if not exists away_start_from date;

-- Postpone a match and note who called it off (null = the weather, or nobody). A captain can only answer for their own team.
-- On a match that is already off, only the league can change it.
create or replace function public.call_off_fixture(fid uuid, by_team uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare f fixtures; officer boolean := coalesce(public.can_manage('matchnights'), false);
begin
  select * into f from fixtures where id = fid for update;
  if not found then raise exception 'That match is not on the website'; end if;
  if not coalesce(public.can_edit_fixture(fid), false) then raise exception 'You are not allowed to change this fixture'; end if;
  if by_team is not null and by_team not in (f.home_team_id, f.away_team_id) then raise exception 'That team is not playing in this match'; end if;
  if by_team is not null and not officer and not coalesce(public.is_captain_of(by_team), false) then raise exception 'You can only answer for your own team'; end if;
  if f.status <> 'postponed' then perform public.set_fixture_status(fid, 'postponed');
  elsif not officer then raise exception 'This match is already off'; end if;
  update fixtures set called_off =
    coalesce((select jsonb_agg(c order by c->>'at') from jsonb_array_elements(called_off) c where (c->>'at')::timestamptz <> postponed_at), '[]'::jsonb)
    || case when by_team is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('by', by_team, 'at', postponed_at)) end
  where id = fid;
end $$;
revoke all on function public.call_off_fixture(uuid, uuid) from public, anon;
grant execute on function public.call_off_fixture(uuid, uuid) to authenticated;

-- The match night draw: the four-player limit, and the extra player last.
create or replace function public.draw_frames(fid uuid, p_home jsonb, p_away jsonb) returns frame_draws
language plpgsql security definer set search_path = public as $$
declare f fixtures; d frame_draws; h jsonb; a jsonb; n int; i int; side jsonb; t uuid;
begin
  select * into f from fixtures where id = fid for update;
  if not found then raise exception 'That match is not on the website'; end if;
  if not coalesce(public.can_manage('matchnights') or public.is_captain_of(f.home_team_id) or public.is_captain_of(f.away_team_id), false) then
    raise exception 'Only the captains and vice captains of these two teams can make the draw';
  end if;
  if f.status not in ('scheduled', 'in_progress') then raise exception 'This match has already been played'; end if;
  if exists (select 1 from frame_draws where fixture_id = fid) then raise exception 'The draw for this match has already been made'; end if;
  if exists (select 1 from frames where fixture_id = fid and (home_points is not null or away_points is not null)) then
    raise exception 'Frames have already been scored, so the draw can no longer be made';
  end if;
  if jsonb_typeof(coalesce(p_home, 'null'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_away, 'null'::jsonb)) <> 'array' then raise exception 'Invalid request'; end if;
  n := jsonb_array_length(p_home);
  if n < 1 or n > 10 or n <> jsonb_array_length(p_away) then raise exception 'Both teams need the same number of players'; end if;
  foreach side in array array[p_home, p_away] loop
    if exists (select 1 from jsonb_array_elements(side) x where not exists (select 1 from players p where p.id::text = x->>'player_id')) then
      raise exception 'A player in the draw is not on the website';
    end if;
    -- A player can be in the draw twice only once as the extra (Ext) player.
    if exists (select 1 from jsonb_array_elements(side) x group by x->>'player_id'
               having count(*) filter (where coalesce(x->>'ext', '') <> 'true') > 1 or count(*) filter (where coalesce(x->>'ext', '') = 'true') > 1) then
      raise exception 'A player can only be in the draw twice as the extra (Ext) player';
    end if;
  end loop;
  -- Round 138 (the 2026 AGM): a team may play with four players (someone in the draw twice) five times a season.
  foreach t in array array[f.home_team_id, f.away_team_id] loop
    side := case when t = f.home_team_id then p_home else p_away end;
    if (select count(distinct x->>'player_id') from jsonb_array_elements(side) x) < n and (
      select count(distinct o.id) from fixtures o join frames r on r.fixture_id = o.id
      where o.season_id = f.season_id and o.id <> fid and o.status in ('in_progress', 'submitted', 'approved')
        and ((o.home_team_id = t and r.home_ext) or (o.away_team_id = t and r.away_ext))) >= 5 then
      raise exception '% have already played with four players 5 times this season', (select name from teams where id = t);
    end if;
  end loop;
  -- The shuffle: each team's names in a random order. Frame 1 is the first of each, and so on. Someone in the draw
  -- twice plays their first frame as themselves; their second, as the extra (Ext) player, is always the last on the card.
  select jsonb_agg(jsonb_build_object('player_id', pid, 'ext', rn > 1) order by rn > 1, ord) into h from (
    select pid, ord, row_number() over (partition by pid order by ord) as rn from (
      select x->>'player_id' as pid, row_number() over (order by random()) as ord from jsonb_array_elements(p_home) x) s) t1;
  select jsonb_agg(jsonb_build_object('player_id', pid, 'ext', rn > 1) order by rn > 1, ord) into a from (
    select pid, ord, row_number() over (partition by pid order by ord) as rn from (
      select x->>'player_id' as pid, row_number() over (order by random()) as ord from jsonb_array_elements(p_away) x) s) t1;
  insert into frame_draws (fixture_id, home, away, drawn_by)
  values (fid, h, a, (select coalesce(nullif(full_name, ''), email) from profiles where id = auth.uid()))
  returning * into d;
  -- Onto the scorecard: the drawn players, frame by frame (nothing has been scored yet).
  delete from frames where fixture_id = fid;
  for i in 0 .. n - 1 loop
    insert into frames (fixture_id, frame_no, home_player_id, away_player_id, home_ext, away_ext)
    values (fid, i + 1, (h->i->>'player_id')::uuid, (a->i->>'player_id')::uuid, (h->i->>'ext')::boolean, (a->i->>'ext')::boolean);
  end loop;
  return d;
end $$;

create or replace function public.schema_version() returns int language sql immutable as $$ select 49 $$;
notify pgrst, 'reload schema';
