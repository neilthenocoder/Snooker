-- Round 139: Geoff's answers, 1 January 2027. Safe to run again.
-- 1. Who started the season with the runabout shields.
update leagues l set shield_team_id = t.id from teams t
where l.shield_team_id is null and ((l.slug = 'victory-league' and t.name = 'Bethel A') or (l.slug = 'rees-memorial-league' and t.name = 'Tregonissey C'));
-- 2. Lerryn v Mevagissey C, 27 October 2026, frame 4: Graham Hoskin was not the extra player (it was his first game). The score stays.
update frames set home_ext = false where id = '35c53146-1ccc-44c9-bc77-bff2561b1efd' and home_ext;
-- 3. No extra 5 points for the away pair in the Handicap Doubles (the setting is already 0): competition rule 6 said otherwise.
update pages set body = replace(body, '6. In the Seniors, Bill Toms, Willie Thomas, Doubles Handicap competitions, all away players', '6. In the Seniors, Bill Toms and Willie Thomas competitions, all away players') where slug = 'rules';
