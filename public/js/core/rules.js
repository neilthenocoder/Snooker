// ─────────────────────────────────────────────────────────────
//  LEAGUE RULES — every scoring calculation lives in this one file.
//  Change a number here and the whole site (tables, rankings,
//  scorecards, live pages) follows automatically.
// ─────────────────────────────────────────────────────────────

export const RULES = {
  framesPerMatch: 5,          // default number of frame rows on a scorecard
  frameWinPoints: 5,          // ranking points a player earns per frame won
  breakMinimum: 30,           // breaks below this earn no ranking points
  maxBreakPoints: 14,         // 140–147 = 14 points
  // A frame played as the team's extra (Ext) player counts for the team's score, but not towards
  // that player's own ranking points, frames played or break points (as on the league's old website).
  // Set to true if the league decides extra frames should count for the player too.
  extCountsForRanking: false,
  // Which fixture statuses count towards tables and rankings.
  // Rich, round 23: tables, rankings and breaks move live during the evening, as frames are saved
  // ("in_progress"), with a note that they are not official until the result is approved.
  countedStatuses: ["in_progress", "submitted", "approved"],
};
/** Counted, but not official yet: the scorecard is still being filled in, or waits for approval. */
export const isProvisional = (fixture) => ["in_progress", "submitted"].includes(fixture?.status);
export const PROVISIONAL_NOTE = "Includes scores from matches still being played or waiting for approval — not official until the result is approved.";

/**
 * "Not updated yet" (real data, round 27): a match whose night has gone by with no result on the website yet —
 * still "scheduled", nothing on the card, and more than five hours after the start. The league adds it later.
 */
export const NOT_UPDATED = "Not updated yet";
export const isNotUpdated = (fixture, hasFrames) => fixture?.status === "scheduled" && !hasFrames
  && Date.parse(fixture.starts_at) < Date.now() - 5 * 36e5;

/** Every status a fixture can have, in match-night order. */
export const STATUSES = ["scheduled", "in_progress", "submitted", "approved", "postponed"];

/** 30–39 = 3, 40–49 = 4 … 140–147 = 14. */
export function breakPoints(value) {
  const v = Number(value) || 0;
  if (v < RULES.breakMinimum) return 0;
  return Math.min(Math.floor(v / 10), RULES.maxBreakPoints);
}

/** Team league points for one match. Current rule: 1 point per frame won
 *  (matches the existing site: a 3-2 win = 3 pts, a 2-3 loss = 2 pts). */
export function teamMatchPoints({ framesFor }) {
  return framesFor;
}

/** Plain-English summary shown on the standings page — update it if you change the rules. */
export const RULES_TEXT = `Team points: 1 per frame won. Player ranking: ${RULES.frameWinPoints} points per frame won, ` +
  `plus break points (${RULES.breakMinimum}–39 = 3, 40–49 = 4 … up to ${RULES.maxBreakPoints} for 140+). ` +
  `${RULES.extCountsForRanking ? "" : "A frame played as the extra (Ext) player counts for the team, not for the player's ranking. "}` +
  `Scores count as soon as they are saved on match night; they are official once the result is approved.`;

/** "home" | "away" | null (frame not finished / not entered). */
export function frameWinner(frame) {
  const h = Number(frame.home_points), a = Number(frame.away_points);
  if (!Number.isFinite(h) || !Number.isFinite(a) || h === a) return null;
  return h > a ? "home" : "away";
}

/** Frames won by each side, from a fixture's frames. */
export function matchScore(frames = []) {
  const score = { home: 0, away: 0, framesPlayed: 0 };
  for (const f of frames) {
    const w = frameWinner(f);
    if (w) { score[w]++; score.framesPlayed++; }
  }
  return score;
}

export const isCounted = (fixture) => RULES.countedStatuses.includes(fixture.status);

// Sort helpers shared by the tables ------------------------------------------------
const tableOrder = (a, b) =>
  b.pts - a.pts || b.w - a.w || (b.f - b.a) - (a.f - a.a) || a.name.localeCompare(b.name);
const sameTableRank = (a, b) => a.pts === b.pts && a.w === b.w && a.f - a.a === b.f - b.a;

// ── A team pulls out (round 136) ─────────────────────────────────
// `out` below is this league's list of teams that have pulled out (the team_withdrawals table):
// { team_id, withdrawn_on, results: "void" | "keep", points_each, keep_players, shield_to, missed: { teamId: n } }.
/** A match that no longer counts for anybody, because one of the two teams pulled out and their results were wiped. */
export const isVoid = (fixture, out = []) => out.some((w) => w.results === "void" && [fixture.home_team_id, fixture.away_team_id].includes(w.team_id));
/** The matches they had left on the day: not played, nothing on the card. (withdraw_team() in schema.sql has the same rule.) */
export const matchesLeft = (teamId, on, fixtures, framesByFixture, dayOf) => fixtures.filter((f) => [f.home_team_id, f.away_team_id].includes(teamId)
  && (f.status === "postponed" || (f.status === "scheduled" && dayOf(f.starts_at) >= on)) && !framesByFixture.get(f.id)?.length);

/** League table: [{team, name, p, w, d, l, f, a, pts, pos}] — tied teams share a position. */
export function leagueTable(teams, fixtures, framesByFixture, out = []) {
  const wiped = new Set(out.filter((w) => w.results === "void").map((w) => w.team_id));
  const rows = new Map(teams.filter((t) => !wiped.has(t.id)).map((t) => [t.id, { team: t, name: t.name, p: 0, w: 0, d: 0, l: 0, f: 0, a: 0, pts: 0 }]));
  for (const fx of fixtures) {
    if (!isCounted(fx) || isVoid(fx, out)) continue;
    const s = matchScore(framesByFixture.get(fx.id));
    const sides = [[fx.home_team_id, s.home, s.away], [fx.away_team_id, s.away, s.home]];
    for (const [teamId, forF, againstF] of sides) {
      const r = rows.get(teamId);
      if (!r) continue;
      r.p++; r.f += forF; r.a += againstF;
      if (forF > againstF) r.w++; else if (forF < againstF) r.l++; else r.d++;
      r.pts += teamMatchPoints({ framesFor: forF, framesAgainst: againstF });
    }
  }
  for (const w of out) {
    if (w.results === "void") continue;
    if (rows.has(w.team_id)) rows.get(w.team_id).out = w;
    // Points for the matches the other teams never got to play, if the league gives any.
    if (w.points_each) for (const [id, n] of Object.entries(w.missed ?? {})) if (rows.has(id) && !out.some((o) => o.team_id === id)) rows.get(id).pts += n * w.points_each;
  }
  return assignPositions([...rows.values()].sort(tableOrder), sameTableRank);
}

/** Player rankings: frameWinPoints per frame won + break points. */
export function playerRankings(players, fixtures, framesByFixture, breaks) {
  const counted = new Set(fixtures.filter(isCounted).map((f) => f.id));
  const rows = new Map(players.map((p) => [p.id, { player: p, name: p.full_name, played: 0, won: 0, lost: 0, breakPts: 0, pts: 0 }]));
  // Frames played as the extra player: left out of the player's own figures (see RULES.extCountsForRanking).
  const asExtra = new Set();
  for (const [fixtureId, frames] of framesByFixture) {
    if (!counted.has(fixtureId)) continue;
    for (const fr of frames) {
      const w = frameWinner(fr);
      for (const side of ["home", "away"]) {
        const pid = fr[`${side}_player_id`];
        if (fr[`${side}_ext`] && !RULES.extCountsForRanking) { asExtra.add(`${fixtureId}|${fr.frame_no}|${pid}`); continue; }
        const r = rows.get(pid);
        if (!r || !w) continue;
        r.played++;
        side === w ? r.won++ : r.lost++;
      }
    }
  }
  for (const b of breaks) {
    const r = rows.get(b.player_id);
    if (r && counted.has(b.fixture_id) && !asExtra.has(`${b.fixture_id}|${b.frame_no}|${b.player_id}`)) r.breakPts += breakPoints(b.value);
  }
  for (const r of rows.values()) r.pts = r.won * RULES.frameWinPoints + r.breakPts;
  return [...rows.values()]
    .filter((r) => r.played > 0)
    .sort((a, b) => b.pts - a.pts || b.won - a.won || a.name.localeCompare(b.name))
    .map((r, i) => ({ ...r, pos: i + 1 }));
}

function assignPositions(sorted, same) {
  return sorted.map((row, i) => ({
    ...row,
    pos: i > 0 && same(row, sorted[i - 1]) ? null : i + 1,
  })).map((row, i, arr) => {
    if (row.pos === null) { let j = i; while (arr[j].pos === null) j--; row.pos = arr[j].pos; }
    return row;
  });
}

// ── Weekly shield ────────────────────────────────────────────────
/**
 * Who holds each league's shield. The holder at the start of the season is
 * set in Admin → Leagues. Every counted match the holder plays is a shield
 * match: if they lose, the winners take the shield.
 * Returns { holderId, since (fixture or null), history: [{ fixture, from, to }] }.
 */
export function shieldHolder(league, fixtures, framesByFixture) {
  let holderId = league.shield_team_id ?? null;
  let since = null;
  const history = [];
  // Round 136: a holder that pulls out hands the shield on (league.shieldMoves is set in core/context.js).
  const moves = [...(league.shieldMoves ?? [])];
  const handOn = (day) => { for (let i = moves.findIndex((m) => m.from === holderId && m.on <= day); i >= 0; i = moves.findIndex((m) => m.from === holderId && m.on <= day)) holderId = moves.splice(i, 1)[0].to; };
  if (!holderId) return { holderId: null, since, history };
  const played = fixtures.filter((f) => f.league_id === league.id && isCounted(f))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  for (const fx of played) {
    handOn(fx.starts_at.slice(0, 10));
    if (![fx.home_team_id, fx.away_team_id].includes(holderId)) continue;
    const s = matchScore(framesByFixture.get(fx.id));
    const holderIsHome = fx.home_team_id === holderId;
    const challengerWon = holderIsHome ? s.away > s.home : s.home > s.away;
    const to = challengerWon ? (holderIsHome ? fx.away_team_id : fx.home_team_id) : holderId;
    history.push({ fixture: fx, from: holderId, to, defended: !challengerWon });
    if (challengerWon) { holderId = to; since = fx; }
  }
  handOn("9999");
  return { holderId, since, history };
}

/**
 * How each team has done in a season's shield matches, from shieldHolder()'s history.
 * Returns [{ teamId, won (times they took the shield), defended, wins (won + defended),
 * lost (times they lost it), tried (challenges that failed) }], most shield wins first.
 */
export function shieldTable(history) {
  const rows = new Map();
  const row = (id) => rows.get(id) ?? rows.set(id, { teamId: id, won: 0, defended: 0, wins: 0, lost: 0, tried: 0 }).get(id);
  for (const h of history) {
    const challenger = [h.fixture.home_team_id, h.fixture.away_team_id].find((id) => id !== h.from);
    if (h.defended) { row(h.from).defended++; row(challenger).tried++; }
    else { row(h.to).won++; row(h.from).lost++; }
  }
  for (const r of rows.values()) r.wins = r.won + r.defended;
  return [...rows.values()].sort((a, b) => b.wins - a.wins || b.won - a.won || a.lost - b.lost);
}

/** True when this fixture is a shield match (the holder at that moment is playing). */
export function isShieldMatch(league, fixture, fixtures, framesByFixture) {
  const before = fixtures.filter((f) => f.starts_at < fixture.starts_at || (f.starts_at === fixture.starts_at && f.id < fixture.id));
  const { holderId } = shieldHolder(league, before, framesByFixture);
  return holderId ? { holderId, isShield: [fixture.home_team_id, fixture.away_team_id].includes(holderId) } : { holderId: null, isShield: false };
}

// ── Extra (Ext) players ──────────────────────────────────────────
/** Each player may play as the extra player once a season. */
export const EXT_PER_SEASON = 1;
/** Round 112 (Rich): a player from another team (e.g. a Rees League player in a Victory League match) can be drafted in
 *  this many times a season. The scorecard lists them under "Drafted in" and won't save a 4th. */
export const DRAFT_PER_SEASON = 3;
/** How many matches each player has been drafted into this season: frames played for a team that isn't their own. */
export function draftCounts(frames, fixtureById, playerById) {
  const seen = new Map();          // player → Set of fixtures
  for (const f of frames) {
    const fx = fixtureById.get(f.fixture_id); if (!fx) continue;
    for (const [side, team] of [["home", fx.home_team_id], ["away", fx.away_team_id]]) {
      const p = playerById.get(f[`${side}_player_id`]);
      if (p && p.team_id && p.team_id !== team) (seen.get(p.id) ?? seen.set(p.id, new Set()).get(p.id)).add(fx.id);
    }
  }
  return new Map([...seen].map(([id, s]) => [id, s.size]));
}

/** Map of playerId → number of frames played as Ext in the given frames. */
export function extCounts(frames) {
  const counts = new Map();
  for (const f of frames) {
    for (const side of ["home", "away"]) {
      const pid = f[`${side}_player_id`];
      if (pid && f[`${side}_ext`]) counts.set(pid, (counts.get(pid) ?? 0) + 1);
    }
  }
  return counts;
}

/** The highest possible break: 147, or 155 when the frame starts with a free ball. */
export const MAX_BREAK = 155;

/** Parse "34, 41 52" → [34, 41, 52]; returns null if anything isn't a valid break. */
export function parseBreaks(text) {
  const parts = String(text ?? "").split(/[\s,;]+/).filter(Boolean);
  const values = parts.map(Number);
  return values.every((v) => Number.isInteger(v) && v >= 1 && v <= MAX_BREAK) ? values : null;
}

// ── LIVE button ──────────────────────────────────────────────────
export const LIVE_SOON_MINUTES = 60;

/**
 * "live"  – a match is in progress, or tonight's matches have started (until midnight)
 * "soon"  – the first match tonight starts within the next hour
 * "idle"  – nothing on today
 * `matches` are fixtures / competition matches with starts_at and status;
 * `ukDay(iso)` gives the UK calendar day (passed in to keep this file DOM-free).
 */
/**
 * Round 99 (Neil: "a match that ended still shows live"): a match counts as live only while it can really be on.
 * Captains sometimes leave a scorecard "in progress" and never press Submit, so the status alone isn't enough:
 * it stops being live once every frame has a result, or LIVE_WINDOW_HOURS after it started.
 * framesPlayed / framesTotal are optional (cup matches and scoreboards don't pass them).
 */
export const LIVE_WINDOW_HOURS = 5;
export function isLiveNow(m, now = Date.now(), framesPlayed = null, framesTotal = RULES.framesPerMatch) {
  if (m?.status !== "in_progress") return false;
  if (framesPlayed !== null && framesTotal && framesPlayed >= framesTotal) return false;
  // Round 112: a match from last week being scored tonight is live — live_at is when its scorecard was last worked on.
  const start = Math.max(Date.parse(m.started_at ?? m.starts_at ?? "") || 0, Date.parse(m.live_at ?? "") || 0) || NaN;
  return !Number.isFinite(start) || now - start < LIVE_WINDOW_HOURS * 3600e3;
}
/** In progress but no longer live: the night is over and the captain hasn't submitted the scorecard yet. */
export const isAwaitingResult = (m, now = Date.now(), framesPlayed = null, framesTotal = RULES.framesPerMatch) =>
  m?.status === "in_progress" && !isLiveNow(m, now, framesPlayed, framesTotal);

export function liveState(matches, now, ukDay) {
  if (matches.some((m) => isLiveNow(m, now))) return "live";      // being played now (a stale "in progress" doesn't count)
  const active = matches.filter((m) => !["postponed", "in_progress", "submitted", "approved", "completed"].includes(m.status) && m.starts_at);
  const today = ukDay(new Date(now).toISOString());
  const tonight = active.filter((m) => ukDay(m.starts_at) === today);
  if (tonight.some((m) => now >= Date.parse(m.starts_at) && now - Date.parse(m.starts_at) < LIVE_WINDOW_HOURS * 3600e3)) return "live";
  if (tonight.some((m) => Date.parse(m.starts_at) - now <= LIVE_SOON_MINUTES * 60e3)) return "soon";
  return "idle";
}

/** One match starting within the next hour that hasn't started yet (Rich, round 30: the orange "Live soon"). */
export const isLiveSoon = (m, now = Date.now()) => !!m?.starts_at && ["scheduled", undefined, null, "setup"].includes(m.status)
  && Date.parse(m.starts_at) > now && Date.parse(m.starts_at) - now <= LIVE_SOON_MINUTES * 60e3;

// ── Postponed matches ────────────────────────────────────────────
/** A postponed match must be rearranged within this many weeks. */
export const POSTPONE_WEEKS = 3;

/** The date a postponed fixture must be rearranged by (ISO), or null. */
export function rearrangeBy(fixture) {
  const from = fixture.postponed_at || fixture.starts_at;
  return from ? new Date(Date.parse(from) + POSTPONE_WEEKS * 7 * 864e5).toISOString() : null;
}

// ── Old results without a scorecard ──────────────────────────────
/**
 * Results imported from the old website may only have a final score
 * (fixtures.home_score / away_score) and no frames. This turns that score
 * into stand-in frames (no players, 1–0 each) so tables, the shield and the
 * fixture lists count them exactly like any other result.
 */
export function legacyFrames(fixture) {
  const h = Number(fixture.home_score), a = Number(fixture.away_score);
  if (fixture.home_score == null || fixture.away_score == null || !Number.isFinite(h) || !Number.isFinite(a)) return [];
  const frame = (n, homeWon) => ({
    id: `legacy-${fixture.id}-${n}`, fixture_id: fixture.id, frame_no: n, legacy: true,
    home_player_id: null, away_player_id: null, home_points: homeWon ? 1 : 0, away_points: homeWon ? 0 : 1,
  });
  return [...Array.from({ length: h }, (_, i) => frame(i + 1, true)), ...Array.from({ length: a }, (_, i) => frame(h + i + 1, false))];
}

/** Frames for these fixtures, with stand-ins added for score-only results. */
export function withLegacyFrames(fixtures, frames) {
  const have = new Set(frames.map((f) => f.fixture_id));
  return [...frames, ...fixtures.filter((f) => !have.has(f.id)).flatMap(legacyFrames)];
}

// ── Handicap competitions ────────────────────────────────────────
/**
 * The head start in a handicap frame. Each side's handicap is the total of
 * its players' handicaps (one player in singles, two in doubles); the side
 * with the higher total starts the frame with the difference on the board.
 * e.g. 16 against -14 → the first side starts on 30.
 * Returns { side: "a" | "b" | null, points }.
 */
export function handicapStart(handicapsA, handicapsB) {
  const sum = (list) => list.reduce((n, h) => n + (Number(h) || 0), 0);
  const diff = sum(handicapsA) - sum(handicapsB);
  return { side: diff > 0 ? "a" : diff < 0 ? "b" : null, points: Math.abs(diff) };
}

/**
 * What each side has on the board when a handicap frame starts: { a, b }.
 *   "difference" (singles and team matches) — the higher handicap starts on the difference, the other on 0.
 *   "pairs" (doubles, Rich round 72) — each pair's two handicaps are added together, and the pair with the higher
 *   total starts on the difference between the totals; the other pair starts on 0.
 *   e.g. (+30 and +28 = +58) v (-14 and -5 = -19): +58 − (−19) = 77 start for the first pair, 0 for the second.
 *   "each" (the old doubles rule, before round 72) — each pair started on its own total.
 */
export function handicapStarts(handicapsA, handicapsB, mode = "difference") {
  const sum = (list) => list.reduce((n, h) => n + (Number(h) || 0), 0);
  if (mode === "each") return { a: sum(handicapsA), b: sum(handicapsB) };
  const s = handicapStart(handicapsA, handicapsB);
  return { a: s.side === "a" ? s.points : 0, b: s.side === "b" ? s.points : 0 };
}
/**
 * The sum behind a doubles handicap start, as Rich asked for it to be shown (round 72):
 * { a: +58, b: -19, text: "+58 − (−19) = 77" }. Totals are the pairs' handicaps added together.
 */
export function pairsEquation(handicapsA, handicapsB) {
  const sum = (list) => list.reduce((n, h) => n + (Number(h) || 0), 0);
  const sign = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
  const a = sum(handicapsA), b = sum(handicapsB);
  const big = Math.max(a, b), small = Math.min(a, b);
  return { a, b, text: `${sign(big)} − ${small < 0 ? `(${sign(small)})` : sign(small)} = ${big - small}`, sign };
}
/** Which way a competition's handicaps work (see handicapStarts). */
export const handicapMode = (competition) => (competition?.kind === "Doubles" ? "pairs" : "difference");
