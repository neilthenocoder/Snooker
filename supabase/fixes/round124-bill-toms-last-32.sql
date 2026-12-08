-- ─────────────────────────────────────────────────────────────
--  Round 124 — Bill Toms 2026-27: the Last 32 as Rich drew it on paper (the site calls it "Round 1", after the
--  pre-qualifiers). It replaces the old pairings that were in that round (pre-qualifier losers, half-empty matches).
--  Home player (named first) to contact by 30 November; games to be played by 30 December 2026; the away player
--  receives 5 extra points (already set on the competition).
--  Run once: Supabase → SQL Editor → paste → Run. Only touches Bill Toms (slug "bill-toms"). It stops if a name isn't
--  entered, or if a Last 32 match already has a result. Safe to run twice.
-- ─────────────────────────────────────────────────────────────
do $$
declare
  comp uuid;
  missing text;
begin
  select id into comp from competitions where slug = 'bill-toms';
  if comp is null then raise exception 'Bill Toms (slug "bill-toms") was not found.'; end if;

  create temp table bt_last32 (slot int, a text, b text) on commit drop;
  insert into bt_last32 values
    (0,'Kevin Harris','Andrew Gooch'),
    (1,'Charlie Prynn','Paul Baron'),
    (2,'Bob Stephens','Paul Roberts'),
    (3,'Ryan Bilson','Mark Ashton'),
    (4,'Ben Prynn','Matthew Chesterfield'),
    (5,'Steve Courts','Gavin Dyche'),
    (6,'Kyle Bennetts','Matt Green'),
    (7,'Ian Millward','Jason Pascoe'),
    (8,'Andy Peers','Clive Stuthridge'),
    (9,'Mark Poulson','Nathan Shaw'),
    (10,'Keith Moore','Keiran Pearce'),
    (11,'Andrew Best','Darren Biggen'),
    (12,'Justin Oxenham','Garry Stephens'),
    (13,'Jamie Daniell','Paul Sturtridge'),
    (14,'Harrison Burdon','Gary Spencer'),
    (15,'Craig Nicholls','Darran Lock');

  select string_agg(x.nm, ', ') into missing
    from (select a as nm from bt_last32 union select b from bt_last32) x
   where not exists (select 1 from competition_entries e where e.competition_id = comp and e.name = x.nm);
  if missing is not null then raise exception 'Not entered in Bill Toms: %', missing; end if;

  if exists (select 1 from competition_matches where competition_id = comp and round = 2
              and (score_a is not null or score_b is not null or walkover is not null or status in ('in_progress', 'completed'))) then
    raise exception 'A Last 32 match already has a result - nothing changed.';
  end if;

  insert into competition_matches (competition_id, round, slot, entry_a, entry_b, status)
  select comp, 2, r.slot,
         (select id from competition_entries where competition_id = comp and name = r.a),
         (select id from competition_entries where competition_id = comp and name = r.b), 'scheduled'
    from bt_last32 r
  on conflict (competition_id, round, slot) do update set
    entry_a = excluded.entry_a, entry_b = excluded.entry_b, score_a = null, score_b = null, status = 'scheduled',
    walkover = null, from_a = null, from_b = null, bye_a = false, bye_b = false, points_a = null, points_b = null,
    home_switched = false;

  -- The deadlines for this round (shown beside it, and as warnings in each player's own area).
  update competitions set
    round_deadlines = coalesce(round_deadlines, '{}'::jsonb) || '{"2": "2026-12-30"}'::jsonb,
    round_contact   = coalesce(round_contact,   '{}'::jsonb) || '{"2": "2026-11-30"}'::jsonb
  where id = comp;
end $$;
