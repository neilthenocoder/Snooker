-- ─────────────────────────────────────────────────────────────
--  Round 136: a team pulls out of the league (league rule 10).
--  Run this once in Supabase → SQL Editor (it is also part of schema.sql). Safe to run again.
--  It only adds one empty column to the teams. Nothing on the website changes until an officer presses
--  "Team has pulled out" on a team's page in the dashboard.
-- ─────────────────────────────────────────────────────────────
-- One note on the team, by season: { "<season id>": { "at": "<when>", "shield_to": "<team id, or null>" } }.
-- The website works everything else out from it. No fixture, scorecard, frame or break is changed or deleted, so taking
-- the note away (Admin → Teams → the team → Undo) puts everything back exactly as it was.
-- Who may write it: whoever may already change teams (the "league" part of the dashboard). It goes in the activity log.
alter table teams add column if not exists pulled_out jsonb not null default '{}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'teams_pulled_out_check') then
    alter table teams add constraint teams_pulled_out_check check (jsonb_typeof(pulled_out) = 'object');
  end if;
end $$;

create or replace function public.schema_version() returns int language sql immutable as $$ select 48 $$;
grant execute on function public.schema_version() to anon, authenticated;
notify pgrst, 'reload schema';
