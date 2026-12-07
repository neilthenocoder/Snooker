-- ─────────────────────────────────────────────────────────────
--  Round 124 — the 2026-27 Shoot Out, set out as it was played (Rich: "Prelim is 4 matches, those 4 go into the pot
--  with 12 others and that makes 16 players").
--  The draw had been made as a 32-place bracket with 12 empty places, so the four pre-qualifier winners and the
--  twelve players who went straight through had nowhere to meet: Round 2 showed only 5 of the 8 Last 16 matches.
--  This puts every place right, as on Rich's sheet and the old website:
--    Pre-qualifier (4 matches) → Round 1 / Last 16 (8) → Quarter-finals → Semi-finals → Final (Mark Ashton 48–32 Paul Baron).
--  Run once: Supabase → SQL Editor → paste → Run. It only touches the Shoot Out (slug "shootout"); it refuses to run
--  if any of the 20 players isn't entered in it. Safe to run twice.
-- ─────────────────────────────────────────────────────────────
do $$
declare
  comp uuid;
  missing text;
  played timestamptz := '2026-09-16 19:30 Europe/London';
begin
  select id into comp from competitions where slug = 'shootout';
  if comp is null then raise exception 'The Shoot Out (slug "shootout") was not found.'; end if;

  create temp table shootout_rows (round int, slot int, a text, b text, sa int, sb int) on commit drop;
  insert into shootout_rows values
    (1,0,'Matthew Chesterfield',null,null,null),
    (1,1,'Darren Roberts','Harrison Burdon',51,41),
    (1,2,'Ben Prynn',null,null,null),
    (1,3,'Jamie Daniell',null,null,null),
    (1,4,'Kevin Harris',null,null,null),
    (1,5,'Mark Ashton',null,null,null),
    (1,6,'Ryan Orchard',null,null,null),
    (1,7,'Andrew Gooch','Justin Oxenham',54,18),
    (1,8,'Martin Richards',null,null,null),
    (1,9,'Joshua Bristow',null,null,null),
    (1,10,'Matt Green',null,null,null),
    (1,11,'Kyle Masters','Geoff Merriman',66,23),
    (1,12,'Paul Baron',null,null,null),
    (1,13,'Darran Lock',null,null,null),
    (1,14,'Keith Moore',null,null,null),
    (1,15,'Charlie Prynn','Clive Stuthridge',26,34),
    (2,0,'Matthew Chesterfield','Darren Roberts',19,28),
    (2,1,'Ben Prynn','Jamie Daniell',23,53),
    (2,2,'Kevin Harris','Mark Ashton',14,48),
    (2,3,'Ryan Orchard','Andrew Gooch',38,41),
    (2,4,'Martin Richards','Joshua Bristow',26,69),
    (2,5,'Matt Green','Kyle Masters',35,63),
    (2,6,'Paul Baron','Darran Lock',32,27),
    (2,7,'Keith Moore','Clive Stuthridge',23,37),
    (3,0,'Darren Roberts','Jamie Daniell',24,19),
    (3,1,'Mark Ashton','Andrew Gooch',43,34),
    (3,2,'Joshua Bristow','Kyle Masters',57,38),
    (3,3,'Paul Baron','Clive Stuthridge',44,19),
    (4,0,'Darren Roberts','Mark Ashton',21,33),
    (4,1,'Joshua Bristow','Paul Baron',25,75),
    (5,0,'Mark Ashton','Paul Baron',48,32);

  select string_agg(distinct x.nm, ', ') into missing
    from (select a as nm from shootout_rows union select b from shootout_rows) x
   where x.nm is not null and not exists (select 1 from competition_entries e where e.competition_id = comp and e.name = x.nm);
  if missing is not null then raise exception 'Not entered in the Shoot Out: %', missing; end if;

  -- Every place, round by round (a missing row is added).
  insert into competition_matches (competition_id, round, slot, entry_a, entry_b, score_a, score_b, status, starts_at,
                                   walkover, from_a, from_b, bye_a, bye_b, points_a, points_b)
  select comp, r.round, r.slot,
         (select id from competition_entries where competition_id = comp and name = r.a),
         (select id from competition_entries where competition_id = comp and name = r.b),
         r.sa, r.sb,
         case when r.sa is not null then 'completed' else 'scheduled' end,
         case when r.sa is not null then played end,
         null, null, null, false, false, null, null
    from shootout_rows r
  on conflict (competition_id, round, slot) do update set
    entry_a = excluded.entry_a, entry_b = excluded.entry_b, score_a = excluded.score_a, score_b = excluded.score_b,
    status = excluded.status, starts_at = coalesce(excluded.starts_at, competition_matches.starts_at),
    walkover = null, from_a = null, from_b = null, bye_a = false, bye_b = false, points_a = null, points_b = null;

  -- Anything beyond the five rounds goes.
  delete from competition_matches m where m.competition_id = comp
     and not exists (select 1 from shootout_rows r where r.round = m.round and r.slot = m.slot);

  -- The results were played on 16 September: date them then, so they don't pop up as new results on the home page.
  update competition_matches set result_at = played where competition_id = comp and status = 'completed';
  update competition_matches set result_at = null where competition_id = comp and status <> 'completed';
end $$;
