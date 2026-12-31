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

/** League table: [{team, name, p, w, d, l, f, a, pts, pos}] — tied teams share a position. */
export function leagueTable(teams, fixtures, framesByFixture) {
  const rows = new Map(teams.map((t) => [t.id, { team: t, name: t.name, p: 0, w: 0, d: 0, l: 0, f: 0, a: 0, pts: 0 }]));
  for (const fx of fixtures) {
    if (!isCounted(fx)) continue;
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

// ── A team pulls out of the league (round 136, league rule 10) ───
/**
 * Rich's rules: every match that team played stops counting for both sides, its remaining matches are cancelled and
 * their opponents get a bye week. Nothing is deleted or changed: the ONLY thing written down is a note on the team,
 *   teams.pulled_out = { "<season id>": { at: "2026-12-31T19:00:00Z", shield_to: "<team id>" or null } }
 * and everything else (tables, rankings, breaks, byes, the shield) is worked out from it each time. So "Undo" is taking
 * the note away again. It is per season: a team that comes back another year starts afresh.
 */
export const pulledOut = (team, seasonId) => team?.pulled_out?.[seasonId] ?? null;

/**
 * A fixture as the website should treat it. Unchanged when both teams are still in the league; otherwise a copy with
 *   status "void"      — it was played: the result is kept, but it doesn't count;
 *   status "cancelled" — it was still to be played;
 * and `out`: which team pulled out and when. `teamById` is a Map; `hasFrames` = is there anything on its scorecard.
 */
export function markPulledOut(fixture, teamById, hasFrames) {
  for (const id of [fixture.home_team_id, fixture.away_team_id]) {
    const team = teamById.get(id), note = pulledOut(team, fixture.season_id);
    if (!note) continue;
    const played = ["submitted", "approved"].includes(fixture.status) || (fixture.status === "in_progress" && hasFrames);
    return { ...fixture, status: played ? "void" : "cancelled", out: { team_id: id, name: team.name, at: note.at } };
  }
  return fixture;
}
/** Does this fixture no longer count (either way)? */
export const isOut = (fixture) => ["void", "cancelled"].includes(fixture?.status);

// ── Weekly shield ────────────────────────────────────────────────
/**
 * Who holds each league's shield. The holder at the start of the season is
 * set in Admin → Leagues. Every counted match the holder plays is a shield
 * match: if they lose, the winners take the shield.
 *
 * `out` (round 136): the teams that have pulled out this season, [{ id, at, shield_to }]. `fixtures` must be ALL the
 * league's matches as they were played, theirs included. For each team, in the order they pulled out:
 *  - they don't hold the shield (never did, or have lost it): whoever holds it keeps it;
 *  - they hold it and took it from someone: it goes back to that team, and the matches since are played through again
 *    without the team that pulled out — so if someone has beaten that team since, it passes to them, and so on;
 *  - they have held it since the start of the season: nobody to give it back to, so it goes to the team the officer
 *    chose (shield_to) from that moment on. Until one is chosen, `needsChoice` is that team's id.
 *
 * Returns { holderId, since (fixture or null), given (when an officer gave it to them, or null), defences, needsChoice,
 * startId, gone (Set of team ids), moves (what each team pulling out did to the shield: [{ id, how: "kept" | "returned" |
 * "chosen", to }]), history: [{ fixture, from, to, defended }] } — an officer's choice is in the
 * history too, as { given: when, from, to } with no fixture.
 */
export function shieldHolder(league, fixtures, framesByFixture, out = []) {
  const startId = league.shield_team_id ?? null, gone = new Set(), moves = [];
  const first = { holderId: startId, since: null, given: null };
  const played = !startId ? [] : fixtures.filter((f) => f.league_id === league.id && isCounted(f))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const plays = (fx, id) => fx.home_team_id === id || fx.away_team_id === id;
  // Play the matches through from a holder: one line for each shield match, with who holds it afterwards.
  const walk = (now, matches) => matches.flatMap((fx) => {
    if (!now.holderId || !plays(fx, now.holderId)) return [];
    const s = matchScore(framesByFixture.get(fx.id)), from = now.holderId, isHome = fx.home_team_id === from;
    const lost = isHome ? s.away > s.home : s.home > s.away;
    if (lost) now = { holderId: isHome ? fx.away_team_id : fx.home_team_id, since: fx, given: null };
    return [{ fixture: fx, from, to: now.holderId, defended: !lost, after: now }];
  });
  let trail = walk(first, played);
  const holding = () => trail.at(-1)?.after ?? first;
  const stillIn = (fx) => !gone.has(fx.home_team_id) && !gone.has(fx.away_team_id);

  for (const team of startId ? [...out].sort((a, b) => String(a.at).localeCompare(String(b.at))) : []) {
    gone.add(team.id);
    if (holding().holderId !== team.id) { moves.push({ id: team.id, how: "kept", to: holding().holderId }); continue; }   // the current holder keeps it
    // Back to the last holder who is still in the league.
    let i = trail.length - 1;
    while (i >= 0 && gone.has(trail[i].after.holderId)) i--;
    const back = i >= 0 ? trail[i].after : first;
    if (!gone.has(back.holderId)) {
      moves.push({ id: team.id, how: "returned", to: back.holderId });
      const taken = trail[i + 1];                               // the match in which the shield was taken from them
      trail = [...trail.slice(0, i + 1), ...walk(back, played.slice(played.indexOf(taken.fixture) + 1).filter(stillIn))];
    } else {
      const to = team.shield_to && !gone.has(team.shield_to) ? team.shield_to : null;
      moves.push({ id: team.id, how: "chosen", to });
      const chosen = { given: team.at, from: team.id, to, defended: false, after: { holderId: to, since: null, given: team.at } };
      trail = [...trail, chosen, ...walk(chosen.after, played.filter((fx) => fx.starts_at > team.at && stillIn(fx)))];
    }
  }
  const now = holding();
  // A defence against (or by) a team that has pulled out no longer counts. A match in which the shield changed hands stays
  // in the story, because the holder after it kept the shield.
  const history = trail.filter((h) => !h.fixture || !h.defended || stillIn(h.fixture)).map(({ after, ...h }) => h);
  const from = now.since?.starts_at ?? now.given ?? "";
  const defences = history.filter((h) => h.fixture && h.defended && h.to === now.holderId && h.fixture.starts_at > from).length;
  return { ...now, defences, needsChoice: startId && !now.holderId ? trail.at(-1).from : null, startId, gone, moves, history };
}

/**
 * How each team has done in a season's shield matches, from what shieldHolder() returns.
 * Returns [{ teamId, won (times they took the shield), defended, wins (won + defended),
 * lost (times they lost it), tried (challenges that failed) }], most shield wins first.
 */
export function shieldTable({ history, gone = new Set() }) {
  const rows = new Map();
  const row = (id) => rows.get(id) ?? rows.set(id, { teamId: id, won: 0, defended: 0, wins: 0, lost: 0, tried: 0 }).get(id);
  for (const h of history) {
    if (!h.fixture) continue;                                   // given to them by an officer: not a win
    const challenger = [h.fixture.home_team_id, h.fixture.away_team_id].find((id) => id !== h.from);
    if (h.defended) { row(h.from).defended++; row(challenger).tried++; }
    else { row(h.to).won++; row(h.from).lost++; }
  }
  for (const r of rows.values()) r.wins = r.won + r.defended;
  return [...rows.values()].filter((r) => !gone.has(r.teamId)).sort((a, b) => b.wins - a.wins || b.won - a.won || a.lost - b.lost);
}

/** Is this fixture a shield match (the holder at that moment is playing)? `shield` is what shieldHolder() returned. */
export function isShieldMatch(shield, fixture) {
  if (!shield.startId || isOut(fixture)) return { holderId: null, isShield: false };
  const own = shield.history.find((h) => h.fixture?.id === fixture.id);
  const before = shield.history.filter((h) => (h.fixture?.starts_at ?? h.given) < fixture.starts_at).at(-1);
  const holderId = own ? own.from : before ? before.to : shield.startId;
  return { holderId, isShield: !!holderId && [fixture.home_team_id, fixture.away_team_id].includes(holderId) };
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
