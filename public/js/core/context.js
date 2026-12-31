// Turns raw season data into lookups and calculated tables (via rules.js).
import { loadSeason, currentSeason, settings, loadCompetitions, currentCompetitions } from "./api.js";
import { buildBracket, winnerSide, compScoreText, roundName, entryPlayers } from "./bracket.js";
import { leagueTable, playerRankings, matchScore, isCounted, isProvisional, isNotUpdated, markPulledOut, pulledOut, isOut, shieldHolder, isShieldMatch, splitsHeadToHead } from "./rules.js";
import { ukDay } from "./dom.js";

/** The Monday (YYYY-MM-DD, UK) of the week an ISO date and time falls in. */
function weekStart(iso) {
  const [y, m, d] = ukDay(iso).split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}
const byId = (rows) => new Map(rows.map((r) => [r.id, r]));
function groupBy(rows, key) {
  const m = new Map();
  for (const r of rows) (m.get(r[key]) ?? m.set(r[key], []).get(r[key])).push(r);
  return m;
}

/**
 * `suppose` (round 136): work it all out as if these teams were different — a list of changed team rows. It is how the
 * admin shows the table "after" before anything is saved.
 */
export async function seasonContext(seasonId, { suppose = [] } = {}) {
  const id = seasonId || (await currentSeason())?.id;
  let raw = await loadSeason(id);
  if (suppose.length) raw = { ...raw, teams: raw.teams.map((t) => suppose.find((s) => s.id === t.id) ?? t) };
  const framesByFixture = groupBy(raw.frames, "fixture_id");

  // Round 136 (league rule 10): a team that has pulled out. Its played matches ("void") and the ones it still had to play
  // ("cancelled") leave the fixtures, the breaks and the bye weeks here, in one place, so nothing further on can count them.
  // They are kept in `outFixtures`, for the pages that show them with a label. Nobody has pulled out: nothing changes.
  const teamById = byId(raw.teams);
  const everyFixture = raw.fixtures;
  const out = raw.teams.map((t) => ({ id: t.id, team: t, ...(pulledOut(t, id) ?? {}) })).filter((x) => x.at);
  const isGone = new Set(out.map((x) => x.id));
  let outFixtures = [];
  if (out.length) {
    const all = raw.fixtures.map((f) => markPulledOut(f, teamById, framesByFixture.has(f.id)));
    outFixtures = all.filter(isOut);
    const fixtures = all.filter((f) => !isOut(f)), outIds = new Set(outFixtures.map((f) => f.id));
    // Each cancelled match is a bye week for the opponents — unless they have another match that day.
    const busy = new Set(fixtures.flatMap((f) => [f.home_team_id, f.away_team_id].map((t) => `${t}|${ukDay(f.starts_at)}`)));
    const byes = (raw.byes ?? []).filter((b) => !isGone.has(b.team_id));
    for (const f of outFixtures) {
      if (f.status !== "cancelled") continue;
      const team_id = [f.home_team_id, f.away_team_id].find((t) => !isGone.has(t)), bye_on = ukDay(f.starts_at);
      if (!team_id || busy.has(`${team_id}|${bye_on}`)) continue;
      busy.add(`${team_id}|${bye_on}`);
      byes.push({ id: `out-${f.id}`, season_id: f.season_id, league_id: f.league_id, team_id, bye_on, out: f.out });
    }
    raw = { ...raw, fixtures, breaks: raw.breaks.filter((b) => !outIds.has(b.fixture_id)), byes: byes.sort((a, b) => a.bye_on.localeCompare(b.bye_on)) };
  }
  const headToHead = splitsHeadToHead(raw.season);
  const memo = new Map();
  const once = (key, fn) => (memo.has(key) ? memo.get(key) : memo.set(key, fn()).get(key));

  const ctx = {
    ...raw,
    team: teamById, league: byId(raw.leagues), venue: byId(raw.venues),
    player: byId(raw.players), fixture: byId([...raw.fixtures, ...outFixtures]),
    framesByFixture,
    framesOf: (fixtureId) => (framesByFixture.get(fixtureId) ?? []).slice().sort((a, b) => a.frame_no - b.frame_no),
    breaksOf: (fixtureId) => raw.breaks.filter((b) => b.fixture_id === fixtureId),
    scoreOf: (fx) => ({ ...matchScore(framesByFixture.get(fx.id)), counted: isCounted(fx) }),
    hasResult: (fx) => ["in_progress", "submitted", "approved"].includes(fx.status) && (framesByFixture.get(fx.id)?.length ?? 0) > 0,
    // Played, but its result isn't on the website yet ("Not updated yet").
    notUpdated: (fx) => isNotUpdated(fx, (framesByFixture.get(fx.id)?.length ?? 0) > 0),

    // A league's teams for THIS season: the ones with fixtures in it, plus (in the
    // current season) every active team placed in the league. Past seasons keep
    // their own line-up, even when teams have since folded or changed league.
    teamsIn: (leagueId) => once(`tm:${leagueId}`, () => {
      const played = new Set(everyFixture.filter((f) => f.league_id === leagueId).flatMap((f) => [f.home_team_id, f.away_team_id]));
      const isPast = raw.season && !raw.season.is_current && played.size > 0;
      return raw.teams.filter((t) => played.has(t.id) || (!isPast && t.league_id === leagueId && t.active !== false));
    }),
    fixturesIn: (leagueId) => raw.fixtures.filter((f) => f.league_id === leagueId),
    fixturesFor: (teamId) => raw.fixtures.filter((f) => f.home_team_id === teamId || f.away_team_id === teamId),
    // Round 136: the teams of a league that have pulled out this season, [{ id, team, at }], and their matches —
    // all of them, or the ones to show in one team's list (its own cancelled ones; an opponent has a bye week instead).
    outOf: (leagueId) => out.filter((x) => x.team.league_id === leagueId || outFixtures.some((f) => f.league_id === leagueId && f.out.team_id === x.id)),
    outFixtures,
    outFixturesFor: (teamId) => outFixtures.filter((f) => [f.home_team_id, f.away_team_id].includes(teamId) && (f.status === "void" || isGone.has(teamId))),
    // The weekly shield: who holds it, since when, and its story (see shieldHolder in rules.js).
    shield: (league) => once(`sh:${league.id}`, () => shieldHolder(league, everyFixture, framesByFixture, out)),
    shieldMatch: (league, fixture) => (league?.shield_team_id ? isShieldMatch(ctx.shield(league), fixture) : { holderId: null, isShield: false }),
    // The weeks a team sits out (a league with an odd number of teams). Not matches: they count for nothing.
    byesFor: (teamId) => (raw.byes ?? []).filter((b) => b.team_id === teamId),
    playersIn: (leagueId) => { const t = new Set(ctx.teamsIn(leagueId).map((x) => x.id)); return raw.players.filter((p) => t.has(p.team_id)); },
    // A team's squad today: not those who have stopped playing or are no longer with us (their results still count above).
    playersOf: (teamId) => raw.players.filter((p) => p.team_id === teamId && !["not_playing", "deceased"].includes(p.status)),

    // The teams in the table: a team that has pulled out leaves it.
    tableTeams: (leagueId) => ctx.teamsIn(leagueId).filter((t) => !isGone.has(t.id)),
    standings: (leagueId) => once(`st:${leagueId}`, () =>
      leagueTable(ctx.tableTeams(leagueId), ctx.fixturesIn(leagueId), framesByFixture, { headToHead })),
    // The table as it stood before the latest week that has a result: what the "moved since last week"
    // arrows are measured against. A week runs Monday to Sunday (UK). Null in the first week of results.
    fixturesBeforeLastWeek: (leagueId) => once(`fb:${leagueId}`, () => {
      const fx = ctx.fixturesIn(leagueId), counted = fx.filter(isCounted);
      if (!counted.length) return null;
      const monday = weekStart(counted.reduce((latest, f) => (f.starts_at > latest ? f.starts_at : latest), ""));
      const before = fx.filter((f) => ukDay(f.starts_at) < monday);
      return before.some(isCounted) ? before : null;
    }),
    previousStandings: (leagueId) => once(`pv:${leagueId}`, () => {
      const before = ctx.fixturesBeforeLastWeek(leagueId);
      return before ? leagueTable(ctx.tableTeams(leagueId), before, framesByFixture, { headToHead }) : null;
    }),
    // Round 131: the player rankings as they stood then, for the same arrows.
    previousRankings: (leagueId) => once(`pr:${leagueId}`, () => {
      const before = ctx.fixturesBeforeLastWeek(leagueId);
      return before ? playerRankings(ctx.playersIn(leagueId), before, framesByFixture, raw.breaks) : null;
    }),
    rankings: (leagueId) => once(`rk:${leagueId}`, () =>
      playerRankings(ctx.playersIn(leagueId), ctx.fixturesIn(leagueId), framesByFixture, raw.breaks)),
    // Does this league's table include any result that isn't approved yet? (Rich, round 23: the note under the tables.)
    provisionalIn: (leagueId) => ctx.fixturesIn(leagueId).some((f) => isProvisional(f) && (framesByFixture.get(f.id)?.length ?? 0) > 0),
    breaksIn: (leagueId) => once(`br:${leagueId}`, () => {
      const fx = new Set(ctx.fixturesIn(leagueId).filter(isCounted).map((f) => f.id));
      return raw.breaks.filter((b) => fx.has(b.fixture_id))
        .map((b) => ({ ...b, player: ctx.player.get(b.player_id), fixture: ctx.fixture.get(b.fixture_id) }))
        .sort((a, b) => b.value - a.value);
    }),
  };
  return ctx;
}

/** Every finished competition match, newest first: { when, title, home, away, score, href, won }. */
export async function cupResults() {
  const data = await currentCompetitions();
  return data.competitions.flatMap((c) => {
    const b = buildBracket(data.entries.filter((e) => e.competition_id === c.id), data.matches.filter((m) => m.competition_id === c.id));
    const name = (id) => b.entryById.get(id)?.name ?? "?";
    const roundOf = new Map(b.rounds.flatMap((r, i) => r.map((m) => [m, i])));
    return b.rounds.flat().filter((m) => m.played && !m.isBye).map((m) => ({
      // Round 78: what the short summary under a competition result needs.
      id: m.row.id, round: roundName(roundOf.get(m) ?? 0, b.rounds.length, b), winner: winnerSide(m.row) === "a" ? name(m.a) : name(m.b),
      handicap: c.handicap === true, starts_at: m.row.starts_at ?? null,
      when: m.row.starts_at ?? m.row.result_at, title: c.name, season_id: c.season_id, home: name(m.a), away: name(m.b), score: compScoreText(m.row, " – "),
      href: `/cup-match/${m.row.no ?? m.row.id}`, won: winnerSide(m.row) === "a" ? "h" : "a",
      // Round 54: the two sides' scores and teams, for the scoreboard look of the Latest Results box.
      hs: m.row.score_a, as: m.row.score_b, aTeam: b.entryById.get(m.a)?.team_id ?? null, bTeam: b.entryById.get(m.b)?.team_id ?? null,
      // Round 83: singles and doubles show the players' pictures (or Rich's generic cartoons) instead of initials.
      aPlayers: entryPlayers(b.entryById.get(m.a)), bPlayers: entryPlayers(b.entryById.get(m.b)),
      // Round 38: when the result went in — a result typed in late still counts as one of the latest.
      entered: [m.row.starts_at, m.row.result_at].filter(Boolean).sort().at(-1) ?? null,
    }));
  }).sort((x, y) => String(y.when ?? "").localeCompare(String(x.when ?? "")));
}

/** What the side column's top box needs (see sideBox() in components.js). */
export async function sideBoxData() {
  const site = await settings();
  const cups = site.side_box_mode !== "league" && site.side_box_mode !== "news" && site.side_box_mode !== "off" ? await cupResults().catch(() => []) : [];
  return { site, cups };
}
