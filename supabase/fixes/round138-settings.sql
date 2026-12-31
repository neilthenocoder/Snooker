-- Round 138: two settings that go with the rules (run after round138-rules.sql). Safe to run again.
-- 1. Seniors: the away player gets 5 points, from 31 December 2026. Matches finished before then keep their scores.
update competitions set away_start = 5, away_start_from = '2026-12-31'
where name = 'Seniors' and handicap and away_start = 0 and season_id = (select id from seasons where is_current);

-- 2. The Rules page: the three rules the 2026 AGM (and the four-a-side Team Pairs) changed. Only while the text is exactly
--    as round 137 put it there, so changes made in the dashboard are never overwritten.
update pages set body = replace(replace(replace(body,
$a$11. Should two or more clubs be equal after all their matches they shall compete at a neutral venue as arranged by the committee; should prizes be involved.$a$,
$b$11. If 2 teams are level for relegation from the Victory league or promotion from the Rees league, the team with the most wins stays in, or is promoted to, the Victory league. If still level, the season’s head to head results will be taken into account. If still level, a play-off match will take place.
  - Should two or more clubs be equal after all their matches they shall compete at a neutral venue as arranged by the committee; should prizes be involved.$b$),
$a$  - A team can only do this a maximum of 3 times a season.
  - No player can play the extra game more than once.$a$,
$b$  - A team can only do this a maximum of 5 times a season.
  - No player can play the extra game more than once a season.
  - The extra player will be drawn out last on the scorecard when playing the extra game.$b$),
$a$For Team Pairs 1, 2 and 3 in any order and 4, 5 and 6 must be played in order.$a$,
$b$For Team Pairs, 4 frames are played. The away team alter the order of their players after the first 2 frames, so that nobody plays each other twice.$b$)
where slug = 'rules' and md5(body) = '8e7f7d8404317eb4d2823fce8781716e'
returning length(body);
