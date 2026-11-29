-- ─────────────────────────────────────────────────────────────
--  Round 122 (Rich: "who plays who on the Tuesday match evenings is done on the night using name cards — can we
--  automate this by clicking a button? A random draw that fills the 2 teams in"). THE MATCH-NIGHT DRAW.
--  A captain or vice captain of either team ticks tonight's players for both sides and presses Draw. The shuffle is
--  done here, in the database (order by random()), so nobody's phone decides it. The result fills the scorecard's
--  frames and is kept in frame_draws: one draw per match, with who made it and when. Captains can't redraw or change
--  the drawn players on the card; a league officer (Match nights) can clear the draw.
--  Run this once in Supabase → SQL Editor (it is also part of schema.sql). Safe to run again.
-- ─────────────────────────────────────────────────────────────
create table if not exists frame_draws (
  fixture_id uuid primary key references fixtures on delete cascade,
  home jsonb not null,                      -- [{ "player_id": …, "ext": false }, …] in frame order
  away jsonb not null,
  drawn_by text,
  drawn_at timestamptz not null default now()
);
alter table frame_draws enable row level security;
drop policy if exists "public read" on frame_draws;
create policy "public read" on frame_draws for select using (true);
-- Nothing is written to it except through the two functions below.

create or replace function public.draw_frames(fid uuid, p_home jsonb, p_away jsonb) returns frame_draws
language plpgsql security definer set search_path = public as $$
declare f fixtures; d frame_draws; h jsonb; a jsonb; n int; i int; side jsonb;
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
  -- The shuffle: each team's names in a random order. Frame 1 is the first of each, and so on. Someone in the draw
  -- twice plays their first frame as themselves and their second as the extra (Ext) player, whichever way they fell.
  select jsonb_agg(jsonb_build_object('player_id', pid, 'ext', rn > 1) order by ord) into h from (
    select pid, ord, row_number() over (partition by pid order by ord) as rn from (
      select x->>'player_id' as pid, row_number() over (order by random()) as ord from jsonb_array_elements(p_home) x) s) t;
  select jsonb_agg(jsonb_build_object('player_id', pid, 'ext', rn > 1) order by ord) into a from (
    select pid, ord, row_number() over (partition by pid order by ord) as rn from (
      select x->>'player_id' as pid, row_number() over (order by random()) as ord from jsonb_array_elements(p_away) x) s) t;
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
revoke all on function public.draw_frames(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.draw_frames(uuid, jsonb, jsonb) to authenticated;

-- Only a league officer can clear a draw (a mistake in who was ticked, say). Frames already scored are kept.
create or replace function public.clear_frame_draw(fid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage('matchnights') then raise exception 'Only a league officer can clear the draw'; end if;
  delete from frame_draws where fixture_id = fid;
  delete from frames where fixture_id = fid and home_points is null and away_points is null;
end $$;
revoke all on function public.clear_frame_draw(uuid) from public, anon;
grant execute on function public.clear_frame_draw(uuid) to authenticated;

-- The drawn players stay on the card: a captain saving the scorecard can't put other names in a drawn frame.
create or replace function public.keep_drawn_players() returns trigger
language plpgsql security definer set search_path = public as $$
declare d frame_draws; h jsonb; a jsonb;
begin
  if public.can_manage('matchnights') then return new; end if;
  select * into d from frame_draws where fixture_id = new.fixture_id;
  if not found then return new; end if;
  h := d.home -> (new.frame_no - 1); a := d.away -> (new.frame_no - 1);
  if h is null or a is null then return new; end if;   -- an extra frame beyond the draw
  if new.home_player_id::text is distinct from h->>'player_id' or new.away_player_id::text is distinct from a->>'player_id' then
    raise exception 'The players for frame % were drawn on the night, so they can''t be changed. Ask a league officer if the draw needs clearing.', new.frame_no;
  end if;
  return new;
end $$;
drop trigger if exists frames_keep_draw on frames;
create trigger frames_keep_draw before insert or update on frames for each row execute function public.keep_drawn_players();

-- Live updates: the other captain's phone sees the draw the moment it is made.
do $$ begin
  alter publication supabase_realtime add table frame_draws;
exception when duplicate_object then null; when undefined_object then null;
end $$;

create or replace function public.schema_version() returns int language sql immutable as $$ select 47 $$;
grant execute on function public.schema_version() to anon, authenticated;
notify pgrst, 'reload schema';
