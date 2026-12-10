// ─────────────────────────────────────────────────────────────
//  KNOCKOUT BRACKETS — pure functions, no database or HTML.
//  Only round-1 pairings and each match's score are stored; who
//  plays in later rounds is worked out here from the winners.
// ─────────────────────────────────────────────────────────────

export const EMPTY = "empty";     // a bye: nobody in this slot
export const PENDING = "pending"; // not decided yet

/** Number of rounds needed for n entrants (2 → 1, 3–4 → 2, 5–8 → 3 …). */
/** The players of an entry: one for singles, both for a doubles pair (round 56: player_id and partner_id). */
export const entryPlayers = (e) => (e ? [e.player_id, e.partner_id].filter(Boolean) : []);
/** Is this player in this entry (on their own or as half of a pair)? */
export const inEntry = (e, playerId) => !!playerId && entryPlayers(e).includes(playerId);
export const roundsFor = (n) => Math.max(1, Math.ceil(Math.log2(Math.max(2, n))));

/**
 * Is this round a pre-qualifier? Rich, round 44: a round that is mostly byes (only a few sides have to play to get
 * through, like this season's Team Handicap round 2). Round 72: the first round of a draw made with pre-qualifiers.
 */
export function isPrelimRound(bracket, round) {
  const list = bracket?.rounds?.[round - 1];
  if (!list?.length || round >= (bracket.totalRounds ?? 0)) return false;   // never the final
  // Only places with someone in them count (a slot that is empty on both sides is nobody's bye).
  const byes = list.filter((m) => m.isBye && m.winner !== EMPTY).length, real = list.filter((m) => !m.isBye).length;
  return real > 0 && byes >= real;
}

export function roundName(round, totalRounds, bracket = null) {
  const fromEnd = totalRounds - round;
  if (isPrelimRound(bracket, round)) return "Pre-qualifier";
  const named = ["Final", "Semi-finals", "Quarter-finals"][fromEnd];
  if (named) return named;
  // Round 72 (Rich): after the pre-qualifier the numbering starts again — Pre-qualifier, Round 1, Round 2, Quarter-finals…
  let n = 0;
  for (let r = 1; r <= round; r++) if (!isPrelimRound(bracket, r)) n++;
  return `Round ${n}`;
}

/**
 * Round 72 (Rich: "choose the amount of pre-qualifiers… some way of knowing this based on entrants"):
 * how many pre-qualifier matches a field needs so that what is left is 2, 4, 8, 16 or 32 —
 * 18 entrants → 2 pre-qualifiers (4 players), 14 straight through, 16 in Round 1. A power of two needs none.
 */
export function autoPrelims(n) {
  if (n < 3) return 0;
  const below = 2 ** Math.floor(Math.log2(n));
  return below === n ? 0 : n - below;
}

/** The most pre-qualifier matches a field can have (everyone plays one). */
export const maxPrelims = (n) => Math.floor(n / 2);

/**
 * The shape of a draw in words, round by round, for n entrants with `prelims` pre-qualifier matches:
 * [{ name: "Pre-qualifier", matches: 2, players: 4, byes: 14 }, { name: "Round 1", matches: 8, players: 16 }, …]
 */
export function drawShape(n, prelims = autoPrelims(n)) {
  if (n < 2) return [];
  const rows = makeDraw(Array.from({ length: n }, (_, i) => `e${i}`), { prelims });
  const fake = buildBracket(Array.from({ length: n }, (_, i) => ({ id: `e${i}`, name: "" })), rows);
  return fake.rounds.map((list, i) => {
    const real = list.filter((m) => !m.isBye);
    return { name: roundName(i + 1, fake.totalRounds, fake), matches: real.length, players: real.length * 2, byes: list.filter((m) => m.isBye && m.winner !== EMPTY).length };
  }).filter((r) => r.matches);
}

/** Standard tournament seeding positions: 8 → [1,8,4,5,2,7,3,6], so seeds 1 and 2 can only meet in the final. */
function seedOrder(size) {
  let order = [1];
  while (order.length < size) { const n = order.length * 2; order = order.flatMap((s) => [s, n + 1 - s]); }
  return order;
}

/**
 * Build the match rows for a fresh draw. Entries are treated as seeds in the
 * order given (shuffle first for a random draw). When the field isn't a power
 * of two, the top seeds get the byes and are kept apart until later rounds.
 *
 * Round 72: `prelims` — how many pre-qualifier matches (left out: worked out from the number of entrants,
 * see autoPrelims). The last 2 × prelims entrants in the order play them; everyone else goes straight
 * into Round 1. If what is left isn't 2, 4, 8, 16 or 32, the top seeds get byes in Round 1 too.
 */
export function makeDraw(entryIds, { prelims = null } = {}) {
  const n = entryIds.length;
  const P = prelims == null ? autoPrelims(n) : Math.max(0, Math.min(maxPrelims(n), Math.round(Number(prelims) || 0)));
  const main = n - P;                                   // sides in Round 1 (after the pre-qualifiers)
  const mainRounds = roundsFor(main);
  const M = 2 ** mainRounds;                            // Round 1's size
  const rounds = P ? mainRounds + 1 : roundsFor(n);
  const size = 2 ** rounds;
  const rows = [];
  if (!P) {
    const order = seedOrder(size);
    for (let slot = 0; slot < size / 2; slot++)
      rows.push({ round: 1, slot, entry_a: entryIds[order[slot * 2] - 1] ?? null, entry_b: entryIds[order[slot * 2 + 1] - 1] ?? null });
  } else {
    // Round 1 (the main draw) by seed; its places are filled from the pre-qualifier round, one match per place.
    const order = seedOrder(M), direct = n - 2 * P;
    for (let slot = 0; slot < M; slot++) {
      const seed = order[slot];
      if (seed <= direct) rows.push({ round: 1, slot, entry_a: entryIds[seed - 1] ?? null, entry_b: null });
      else if (seed <= main) { const j = seed - direct; rows.push({ round: 1, slot, entry_a: entryIds[direct + j - 1] ?? null, entry_b: entryIds[n - j] ?? null }); }
      else rows.push({ round: 1, slot, entry_a: null, entry_b: null });
    }
  }
  for (let round = 2; round <= rounds; round++)
    for (let slot = 0; slot < size / 2 ** round; slot++) rows.push({ round, slot, entry_a: null, entry_b: null });
  // Entrants with a bye are written straight into the next round, so the database
  // always knows who is in each match (captains' permissions rely on it). A match with nobody
  // in it (an empty place) gives the side it would have met a bye in the round after.
  const at = (r, s) => rows.find((x) => x.round === r && x.slot === s);
  const empty = new Set();   // "round:slot" with nobody in it at all
  for (let round = 1; round < rounds; round++) {
    for (const r of rows.filter((x) => x.round === round)) {
      const sideEmpty = (sd) => (round === 1 ? !r[`entry_${sd}`] : empty.has(`${round - 1}:${r.slot * 2 + (sd === "b" ? 1 : 0)}`));
      const aE = sideEmpty("a"), bE = sideEmpty("b");
      if (aE && bE) { empty.add(`${round}:${r.slot}`); continue; }
      const through = aE && r.entry_b ? r.entry_b : bE && r.entry_a ? r.entry_a : null;
      if (!through) continue;
      at(round + 1, Math.floor(r.slot / 2))[r.slot % 2 ? "entry_b" : "entry_a"] = through;
    }
  }
  return rows;
}

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/**
 * Work out the whole bracket.
 * Returns { rounds: [[match…]…], totalRounds, champion, entryById }
 * Each match: { round, slot, row, a, b, winner, loser, isBye, played }
 * where a / b / winner are an entry id, EMPTY or PENDING.
 */
export function buildBracket(entries, matchRows) {
  const entryById = new Map(entries.map((e) => [e.id, e]));
  const rowAt = new Map(matchRows.map((m) => [`${m.round}:${m.slot}`, m]));
  const totalRounds = matchRows.reduce((n, m) => Math.max(n, m.round), 0);
  const rounds = [];

  const byRowId = new Map();   // match id → the worked-out match (for "Winner of …" places)
  for (let round = 1; round <= totalRounds; round++) {
    const count = 2 ** (totalRounds - round);
    const list = [];
    for (let slot = 0; slot < count; slot++) {
      const row = rowAt.get(`${round}:${slot}`) ?? { round, slot };
      let a, b;
      const pick = (id) => (id && entryById.has(id) ? id : null);
      // Round 41: a place set by hand to a bye, or to "the winner of that match" (a draw made on paper).
      const set = (side) => {
        if (row[`bye_${side}`]) return EMPTY;
        const from = row[`from_${side}`];
        if (from) { const src = byRowId.get(from); return pick(row[`entry_${side}`]) ?? (src && isEntry(src.winner) ? src.winner : PENDING); }
        return null;
      };
      if (round === 1) {
        a = set("a") ?? pick(row.entry_a) ?? EMPTY;
        b = set("b") ?? pick(row.entry_b) ?? EMPTY;
      } else {
        // Later rounds follow the bracket, unless the admin set the pairing
        // (a manual change, a fresh random draw for this round, a bye or "Winner of …").
        a = set("a") ?? pick(row.entry_a) ?? rounds[round - 2][slot * 2].winner;
        b = set("b") ?? pick(row.entry_b) ?? rounds[round - 2][slot * 2 + 1].winner;
      }
      const m = { round, slot, row, a, b, ...decide(a, b, row) };
      list.push(m);
      if (row.id) byRowId.set(row.id, m);
    }
    rounds.push(list);
  }
  const final = rounds.at(-1)?.[0];
  const champion = final && isEntry(final.winner) ? final.winner : null;
  return { rounds, totalRounds, champion, entryById, byRowId };
}

export const isEntry = (x) => x !== EMPTY && x !== PENDING && x != null;

/**
 * Walkovers (Rich, round 37): the side given the match without it being played — "a", "b" or null.
 * A walkover has no score; the side goes through as if it had won (advance_winner() in schema.sql does the same).
 */
export const walkoverSide = (row) => (row?.walkover === "a" || row?.walkover === "b" ? row.walkover : null);

/** A competition match's result as text: "3 - 1", "W/O" for a walkover, or "" when there is no result yet. */
export function compScoreText(row, sep = " - ") {
  if (walkoverSide(row)) return "W/O";
  return row?.score_a != null && row?.score_b != null ? `${row.score_a}${sep}${row.score_b}` : "";
}

/** What one side's score box shows: its frames, "W/O" for the side given a walkover, "" for the other side. */
export function sideScore(row, side) {
  const wo = walkoverSide(row);
  if (wo) return wo === side ? "W/O" : "";
  return row?.[side === "a" ? "score_a" : "score_b"] ?? null;
}

/**
 * Who won a match row: "a", "b" or null. More frames wins. A finished match that is level on
 * frames goes to the side with more points in total (handicap competitions — the points include
 * the handicap starts). Mirrors advance_winner() in supabase/schema.sql.
 */
export function winnerSide(row) {
  const wo = walkoverSide(row);
  if (wo) return wo;
  if (row?.score_a == null || row?.score_b == null) return null;
  if (row.score_a !== row.score_b) return row.score_a > row.score_b ? "a" : "b";
  if (row.status !== "completed" || row.points_a == null || row.points_b == null || row.points_a === row.points_b) return null;
  return row.points_a > row.points_b ? "a" : "b";
}

function decide(a, b, row) {
  const played = winnerSide(row) !== null;
  if (a === EMPTY && b === EMPTY) return { winner: EMPTY, loser: EMPTY, isBye: true, played: false };
  if (a === EMPTY) return { winner: b, loser: EMPTY, isBye: true, played: false };
  if (b === EMPTY) return { winner: a, loser: EMPTY, isBye: true, played: false };
  if (a === PENDING || b === PENDING || !played) return { winner: PENDING, loser: PENDING, isBye: false, played: false };
  const aWins = winnerSide(row) === "a";
  return { winner: aWins ? a : b, loser: aWins ? b : a, isBye: false, played: true };
}

/** Where every entrant got to: furthest round, W/L, frames for/against, status text. */
export function competitionStandings(bracket) {
  const { rounds, totalRounds, champion, entryById } = bracket;
  const rows = new Map([...entryById.keys()].map((id) => [id, { entry: entryById.get(id), reached: 0, lastWon: 0, w: 0, l: 0, f: 0, a: 0, out: false }]));
  for (const list of rounds) for (const m of list) {
    for (const [side, scoreKey, otherKey] of [["a", "score_a", "score_b"], ["b", "score_b", "score_a"]]) {
      const id = m[side];
      if (!isEntry(id)) continue;
      const r = rows.get(id);
      r.reached = Math.max(r.reached, m.round);
      if (m.played) {
        r.f += m.row[scoreKey] ?? 0; r.a += m.row[otherKey] ?? 0;
        if (m.winner === id) { r.w++; r.lastWon = m.round; } else { r.l++; r.out = true; }
      }
    }
  }
  const status = (r) => {
    if (r.entry.id === champion) return "Winner";
    if (r.out && r.reached === totalRounds) return "Runner-up";
    const name = (round) => roundName(round, totalRounds, bracket).replace(/^Round/, "round").replace(/^Pre-q/, "pre-q").replace(/^(Q|S|F)/, (c) => c.toLowerCase());
    // Round 126: "in round 2", not "in the round 2" ("the" only before quarter-finals, semi-finals, final, pre-qualifier).
    const the = (round) => { const n = name(round); return /^round /.test(n) ? n : `the ${n}`; };
    if (r.out) return `Out in ${the(r.reached)}`;
    if (!r.reached) return "Waiting for the draw";
    if (r.lastWon && r.lastWon === r.reached) return `Through to ${the(r.reached + 1)}`;
    return `Playing in ${the(r.reached)}`;
  };
  return [...rows.values()]
    .map((r) => ({ ...r, status: status(r), alive: !r.out }))
    .sort((x, y) => (y.entry.id === champion) - (x.entry.id === champion) || y.reached - x.reached || y.alive - x.alive || y.w - x.w || (y.f - y.a) - (x.f - x.a) || x.entry.name.localeCompare(y.entry.name));
}

/** One-line summary, e.g. "Winner: Bethel A" or "Quarter-finals · 2 of 4 played". */
export function progressText(bracket) {
  if (!bracket.totalRounds) return "Draw not made yet";
  if (bracket.champion) return `Winner: ${bracket.entryById.get(bracket.champion).name}`;
  const current = bracket.rounds.find((list) => list.some((m) => !m.isBye && !m.played)) ?? bracket.rounds.at(-1);
  const real = current.filter((m) => !m.isBye);
  return `${roundName(current[0].round, bracket.totalRounds, bracket)} · ${real.filter((m) => m.played).length} of ${real.length} played`;
}

/**
 * "Redraw every round": once every match in `round` has a winner, pair the
 * winners at random for the next round. Returns [{ slot, entry_a, entry_b }]
 * for the next round's rows, or throws if the round isn't finished.
 */
export function redrawNextRound(bracket, round) {
  const list = bracket.rounds[round - 1];
  if (!list || round >= bracket.totalRounds) throw new Error("There's no next round to draw.");
  const winners = list.map((m) => m.winner);
  if (winners.some((w) => w === PENDING)) throw new Error(`Finish every ${roundName(round, bracket.totalRounds, bracket).toLowerCase()} match first.`);
  const real = shuffle(winners.filter(isEntry));
  const byes = winners.length - real.length;
  // Any byes left over (from empty slots) are spread across different matches.
  const order = [];
  for (let i = 0; i < winners.length / 2; i++) order.push(real.shift() ?? null, i < byes ? null : real.shift() ?? null);
  return Array.from({ length: winners.length / 2 }, (_, slot) => ({ slot, entry_a: order[slot * 2], entry_b: order[slot * 2 + 1] }));
}

/**
 * After a match is decided, write the winner into the next round's match
 * (bracket draws only). Returns { id, entry_a | entry_b } to save, or null.
 */
export function winnerAdvance(bracket, round, slot) {
  const m = bracket.rounds[round - 1]?.[slot];
  const next = bracket.rounds[round]?.[Math.floor(slot / 2)];
  if (!m || !next?.row?.id || !isEntry(m.winner)) return null;
  // A place set by hand to a bye or "Winner of …" is left alone (the database fills "Winner of …" itself).
  const side = slot % 2 ? "b" : "a";
  if (next.row[`bye_${side}`] || next.row[`from_${side}`]) return null;
  return { id: next.row.id, [slot % 2 ? "entry_b" : "entry_a"]: m.winner };
}

/**
 * Who goes into a plate competition: every entrant that lost its FIRST match —
 * a first-round loser, or (after a first-round bye) a second-round loser.
 * Returns the entry rows, in bracket order.
 */
export function firstMatchLosers(bracket) {
  const [r1 = [], r2 = []] = bracket.rounds;
  const ids = r1.filter((m) => m.played && isEntry(m.loser)).map((m) => m.loser);
  for (const m of r2) {
    if (m.played && isEntry(m.loser) && r1.some((x) => x.isBye && x.winner === m.loser)) ids.push(m.loser);
  }
  return ids.map((id) => bracket.entryById.get(id)).filter(Boolean);
}

// ── live draws ───────────────────────────────────────────────────
/**
 * The order a live draw is made in for `n` entrants: one first-round tie at a
 * time. When the field isn't a power of two, some ties are byes (one name
 * only) — the same ones makeDraw() would give, spread through the bracket.
 * Returns [{ slot, sides: ["a", "b"] | ["a"] | ["b"] }].
 */
export function drawPlan(n, prelims = null) {
  const template = makeDraw(Array.from({ length: n }, (_, i) => `seat-${i}`), { prelims }).filter((r) => r.round === 1);
  return template.map((r) => ({ slot: r.slot, sides: ["a", "b"].filter((s) => r[`entry_${s}`]) })).filter((t) => t.sides.length);
}

/** Pick `count` different items at random (using the browser's secure random numbers when it has them). */
export function pickRandom(list, count = 1) {
  const pool = [...list], out = [];
  const rand = (max) => {
    if (globalThis.crypto?.getRandomValues) {
      // Throw away values that would favour the low numbers, so every name is equally likely.
      const limit = Math.floor(0x100000000 / max) * max, buf = new Uint32Array(1);
      do globalThis.crypto.getRandomValues(buf); while (buf[0] >= limit);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  };
  while (out.length < count && pool.length) out.push(pool.splice(rand(pool.length), 1)[0]);
  return out;
}

/**
 * The next tie of a live draw: who is still in the hat, drawn at random into
 * the next place in the plan. `live` is competitions.draw_live.
 * Returns { tie: { slot, a, b }, done } — a or b is null for a bye — or null when the draw is finished.
 */
export function drawNextTie(entryIds, live) {
  const plan = drawPlan(entryIds.length, live.prelims ?? null);   // round 72: the number of pre-qualifiers chosen
  const made = live.log ?? [];
  const next = plan[made.length];
  if (!next) return null;
  const drawn = new Set(made.flatMap((t) => [t.a, t.b]));
  const names = pickRandom(entryIds.filter((id) => !drawn.has(id)), next.sides.length);
  const tie = { slot: next.slot, a: null, b: null, at: new Date().toISOString() };
  next.sides.forEach((side, i) => { tie[side] = names[i]; });
  return { tie, done: made.length + 1 >= plan.length };
}

/**
 * What a not-yet-known place says: "St Neot or Mevagissey C" for the winner of a match whose two sides are known,
 * "Winner of …" further back. Round 41 (paper draws).
 */
export function placeLabel(bracket, m, side) {
  const from = m.row?.[`from_${side}`];
  if (!from) return null;
  const src = bracket.byRowId?.get(from);
  if (!src) return "Winner of another match";
  // A bye leads to just the other side ("Mevagissey A or Tregonissey C", not "… or Bye").
  const name = (x, s) => (isEntry(x) ? bracket.entryById.get(x)?.name : x === EMPTY ? null : placeLabel(bracket, src, s) ?? "TBC");
  return [name(src.a, "a"), name(src.b, "b")].filter(Boolean).join(" or ") || "TBC";
}
