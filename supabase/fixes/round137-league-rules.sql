-- ─────────────────────────────────────────────────────────────
--  Round 137: the league and competition rules, on the Rules page (/rules).
--  Fills in the info page called "Rules". It does nothing if that page no longer holds the placeholder text it
--  came with, so it is safe to run again: later changes made in Admin → Info pages & rules are never overwritten.
--  (The full Rules of Snooker are part of the website itself: public/js/core/snooker-rules.js.)
-- ─────────────────────────────────────────────────────────────
update pages set
  title = 'League & Competition Rules',
  summary = 'How the league and its competitions are run.',
  show_in_rules = true,
  body = $rules$# League Rules
1. The league committee shall consist of the president, chairman, vice-chairman, secretary and treasurer; along with any other nominees, elected at the AGM.
2. Any committee member that fails to attend two consecutive meetings without valid reason will be removed from the committee with immediate effect.
3. The entry fees to be reviewed annually at the AGM for the following season.
4. Each team shall consist of FIVE players. Each player plays one frame and the one point is awarded to the winner of each frame.
5. League matches shall be played on Tuesdays unless stated otherwise. Games commence at 19:30.
6. All results must be submitted on the League Website by midnight on the following Wednesday, failure to do so will result in a £5 fine. Responsibility lies with the home captain.
7. In an event of a player wishing to transfer from one club to another, both clubs involved must obtain permission from the secretary beforehand. Players may only transfer between clubs once per season.
8. No player will be permitted to transfer after having played three games for any team of the club.
9. The home team are to provide a competent referee/marker.
10. Should any club withdraw from the league, all points shall be cancelled and entry fees forfeited.
11. Should two or more clubs be equal after all their matches they shall compete at a neutral venue as arranged by the committee; should prizes be involved.
  - Any resolutions proposed at the AGM to be subject to one vote per club.
12. Any rearranged games must be played within 28 days. The team cancelling game will be given 3 dates by opponents to play and must play with a minimum of 3 players or concede the game and be fined £20. Very late cancellations may result in a fine at the discretion of the committee. Committee meetings for such purposes may require the attendance of both captains.
13. If the cancelling team is holding the runabout shield it then passes to their opponents.
14. Very late cancellations may result in a fine at the discretion of the committee. Committee meetings for such purposes may require the attendance of both captains.
15. If any club is unable to fulfil a fixture due to weather and therefore no prior notification possible, it is up to the club cancelling the fixture to re-arrange a new date within 28 days. This is the only exception to Rule 12.
16. Winning clubs to be responsible through their respective captains for the safe custody of trophies whilst in their possession.
17. Entries to the league to be automatic from the previous season with option of withdrawing up to the date of the AGM.
18. A 15 minute wait is permitted after the fourth game for a player to appear before forfeiting the point for the game involved. However, the 15 minutes shall not start before 21:15.
19. No Victory league player can play in the Rees league. However, a Rees league player can play a maximum of 3 games a season for another team from their club in the Victory league.
20. When a team fails to provide five players, the result card must clearly state ‘Walkover’ where applicable. If false entries or fictitious scores are entered, both clubs are liable to a fine of £10 each.
21. If a team only has 4 players 1 player is drawn twice for a valid game.
  - A team can only do this a maximum of 3 times a season.
  - No player can play the extra game more than once.
22. Prize winners of individual and doubles competitions must attend the annual presentation function to receive their trophies; otherwise the trophies will be forfeited.
23. Any questions arising and not provided for in these rules shall be decided by the league committee, as nominated in Rule 1.
24. All players participating in the St Blazey and District Snooker League MUST be full and valid members of the clubs they represent. Failure to comply may result in disciplinary action being taken on the team involved; and/or potential points deducted/fine. (As decided by the SB&DSL committee).
25. All tables to be brushed and ironed before the start of the match 19:15 / 19:30 hours, failure to do so will result in a £10 fine.

# Competition Rules
1. All entry fees must be paid before Teams and/or Players participate in any competitions, no pay no play.
2. Home Teams and Players must contact opponents by the stated time, proposing 3 different dates. If no contact is made by the stated date, then the match switches to the opponents’ venue and they may give 1 date only for the match to be played.
3. In competitions where players receive 5 points for being drawn away, they will receive 10 points and a home draw if their opponent has not made contact by the date stated.
4. The Top 16 Players in the Rankings of both divisions are eligible to play in the Boynton Trophy. The Competition Secretary will endeavour to fulfil vacancies.
  - No player will be eligible to play unless they have played over 50% of league games.
5. Team Handicap matches can play frames 1, 2 and 3 in any order. Frames 4 and 5 must be played in order. For Team Pairs 1, 2 and 3 in any order and 4, 5 and 6 must be played in order.
6. In the Seniors, Bill Toms, Willie Thomas, Doubles Handicap competitions, all away players will receive 5 extra points on their handicap.$rules$
where slug = 'rules' and body ilike '%placeholder content%';
