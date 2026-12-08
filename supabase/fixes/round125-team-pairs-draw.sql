-- Round 125 — Team Pairs 2026-27 as on Rich's draw sheet (games played Tuesday 24 November).
-- Round 1: Bethel B v Bethel D, Bethel A v Luxulyan B, St Neot v St Blazey B, Bugle v Bethel C, St Blazey A v Tregonissey A
-- (results already in); byes Luxulyan A, Mevagissey A, Pelynt. The three bye places had St Neot, St Blazey A and
-- Luxulyan B in them, so those teams showed twice and the quarter-finals were wrong.
-- The quarter-finals are cleared and the competition becomes "a fresh draw every round": draw them under
-- Draws & results ("Draw quarter-finals") or set them from the paper draw.
do $$
declare comp uuid := 'b6163d65-b06c-48e1-b768-a6e49069f62d';
begin
  if exists (select 1 from competition_matches where competition_id = comp and round > 1
              and (score_a is not null or score_b is not null or walkover is not null or status = 'completed')) then
    raise exception 'A quarter-final already has a result - nothing changed.';
  end if;
  update competition_matches m set entry_a = e.id, entry_b = null, score_a = null, score_b = null, status = 'scheduled',
         walkover = null, from_a = null, from_b = null, bye_a = false, bye_b = false
    from (values (0, 'Luxulyan A'), (4, 'Mevagissey A'), (6, 'Pelynt')) v(slot, name)
    join competition_entries e on e.competition_id = comp and e.name = v.name
   where m.competition_id = comp and m.round = 1 and m.slot = v.slot;
  update competition_matches set starts_at = '2026-11-24 19:30 Europe/London'
   where competition_id = comp and round = 1 and starts_at is null and entry_b is not null;
  update competition_matches set entry_a = null, entry_b = null, from_a = null, from_b = null, bye_a = false, bye_b = false
   where competition_id = comp and round > 1;
  update competitions set draw_mode = 'redraw' where id = comp;
end $$;
select m.round, m.slot, a.name as home, m.score_a, m.score_b, b.name as away, m.status
  from competition_matches m left join competition_entries a on a.id = m.entry_a left join competition_entries b on b.id = m.entry_b
 where m.competition_id = 'b6163d65-b06c-48e1-b768-a6e49069f62d' order by m.round, m.slot;
