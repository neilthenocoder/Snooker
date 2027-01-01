// ─────────────────────────────────────────────────────────────
//  DATA ACCESS — every read and write the site makes goes through
//  here. Pages never talk to the database directly.
// ─────────────────────────────────────────────────────────────
import { db, run, callFunction } from "./db.js";
import { DEMO_MODE } from "../config.js";
import { withLegacyFrames, legacyFrames, markPulledOut, isOut } from "./rules.js";

const PAGE = 1000;           // Supabase returns at most 1000 rows per request
const CHUNK = 100;           // keep "id in (...)" lists short enough for a URL
const cache = new Map();

/** Fetch every row of a query, page by page. `build` must return a fresh query. */
export async function selectAll(build) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const rows = await run(build().range(from, from + PAGE - 1));
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/** Rows of `table` whose `col` is one of `ids`, fetched in URL-safe chunks. */
export async function selectIn(table, col, ids) {
  const unique = [...new Set(ids)].filter(Boolean);
  const parts = [];
  for (let i = 0; i < unique.length; i += CHUNK)
    parts.push(selectAll(() => db.from(table).select("*").in(col, unique.slice(i, i + CHUNK))));
  return (await Promise.all(parts)).flat();
}

/** Whole small table (cached until the next write). */
export function table(name, order = "id") {
  if (!cache.has(name)) cache.set(name, selectAll(() => db.from(name).select("*").order(order)).catch((e) => { cache.delete(name); throw e; }));
  return cache.get(name);
}

/** Is there anything at all in a table? (Asks for one row's id, nothing more — core/empties.js.) */
export async function anyRows(name, where = {}) {
  let q = db.from(name).select("id");
  for (const [k, v] of Object.entries(where)) q = q.eq(k, v);
  return (await run(q.limit(1))).length > 0;
}

export function invalidate() { cache.clear(); }

// ── generic writes (used by the admin dashboard) ─────────────────
export async function save(tableName, row) {
  const { id, ...fields } = row;
  const q = id ? db.from(tableName).update(fields).eq("id", id) : db.from(tableName).insert(fields);
  const [saved] = await run(q.select());
  if (tableName === "seasons" && fields.is_current) {
    await run(db.from("seasons").update({ is_current: false }).neq("id", saved.id));
  }
  invalidate();
  return saved;
}

export async function insertMany(tableName, rows, { chunk = 400 } = {}) {
  const saved = [];
  for (let i = 0; i < rows.length; i += chunk) saved.push(...await run(db.from(tableName).insert(rows.slice(i, i + chunk)).select()));
  invalidate();
  return saved;
}

export async function remove(tableName, id) {
  await run(db.from(tableName).delete().eq("id", id));
  invalidate();
}

// ── season data ──────────────────────────────────────────────────
export async function currentSeason() {
  const seasons = await table("seasons", "name");
  return seasons.find((s) => s.is_current) ?? seasons[seasons.length - 1];
}

/** Everything needed to draw tables, fixtures and rankings for one season. */
export function loadSeason(seasonId) {
  const key = `season:${seasonId}`;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const [seasons, leagues, venues, teams, players, { fixtures, frames, breaks }, byes] = await Promise.all([
        table("seasons", "name"), table("leagues", "sort"), table("venues", "name"),
        table("teams", "name"), table("players", "full_name"),
        // No season yet (brand-new database): show everything else with no fixtures.
        seasonId ? seasonFixtures(seasonId) : { fixtures: [], frames: [], breaks: [] },
        // Bye weeks: shown in fixture lists only. (No table yet = schema.sql hasn't been re-run: carry on without them.)
        seasonId ? selectAll(() => db.from("byes").select("*").eq("season_id", seasonId).order("bye_on")).catch(() => []) : [],
      ]);
      return { season: seasons.find((s) => s.id === seasonId), seasons, leagues, venues, teams, players, fixtures, frames: withLegacyFrames(fixtures, frames), breaks, byes };
    })().catch((e) => { cache.delete(key); throw e; }));
  }
  return cache.get(key);
}

/**
 * Round 130 (speed): a season's fixtures WITH their frames and breaks, in one request to the database (the frames
 * and breaks come inside each fixture). It used to be the fixtures first, then — once they had arrived — the
 * frames and breaks in batches of 100 fixtures: six or more requests, one after another, on every page.
 * The demo database can't do this, and if the live one ever refuses it, the old way is used.
 */
async function seasonFixtures(seasonId) {
  const oldWay = async () => {
    const fixtures = await selectAll(() => db.from("fixtures").select("*").eq("season_id", seasonId).order("starts_at"));
    const ids = fixtures.map((f) => f.id);
    const [frames, breaks] = await Promise.all([selectIn("frames", "fixture_id", ids), selectIn("breaks", "fixture_id", ids)]);
    return { fixtures, frames, breaks };
  };
  if (DEMO_MODE) return oldWay();
  try {
    const rows = await selectAll(() => db.from("fixtures").select("*, frames(*), breaks(*)").eq("season_id", seasonId).order("starts_at"));
    return splitEmbedded(rows);
  } catch { return oldWay(); }
}
/** Fixture rows that came with their frames (and breaks) inside them → plain fixtures, frames and breaks lists. */
function splitEmbedded(rows) {
  const fixtures = [], frames = [], breaks = [];
  for (const { frames: fr, breaks: br, ...fx } of rows) {
    fixtures.push(fx);
    if (fr) frames.push(...fr);
    if (br) breaks.push(...br);
  }
  frames.sort((a, b) => a.frame_no - b.frame_no);
  return { fixtures, frames, breaks };
}

/**
 * Round 130 (speed): ask for the things nearly every page needs straight away, all at the same time, before the
 * menu and the page start asking for them one by one. Each answer is kept (see table()), so when the menu, the page
 * and the side boxes ask, they get it at once. Nothing is drawn here and an error is ignored — the page will ask again.
 */
export function warmUp(path = "/") {
  const quiet = (p) => Promise.resolve(p).catch(() => {});
  for (const [name, order] of [["settings", "id"], ["seasons", "name"], ["leagues", "sort"], ["venues", "name"], ["teams", "name"],
    ["players", "full_name"], ["competitions", "sort"], ["sponsors", "sort"], ["pages", "sort"]]) quiet(table(name, order));
  quiet(articleList());
  quiet(currentSeason().then((s) => s && loadSeason(s.id)));
  if (path === "/" || path === "") {
    quiet(table("announcements", "sort"));
    quiet(table("key_dates", "starts_on"));
    quiet(currentCompetitions());
  }
}

// ── round 136: a team that has pulled out of the league ──────────
/** These fixtures with the ones of a team that has pulled out marked "void" or "cancelled" (markPulledOut in rules.js). */
async function marked(fixtures, frames = []) {
  const teams = new Map((await table("teams", "name").catch(() => [])).map((t) => [t.id, t]));
  const have = new Set(frames.map((f) => f.fixture_id));
  return fixtures.map((f) => markPulledOut(f, teams, have.has(f.id)));
}
/** Only the fixtures that still count or are still to be played. */
const stillOn = async (fixtures) => (await marked(fixtures)).filter((f) => !isOut(f));
/** Write down that a team has pulled out this season — or, with `note` null, take that away again (Undo). Nothing else is touched. */
export async function setPulledOut(teamId, seasonId, note) {
  const [team] = await run(db.from("teams").select("*").eq("id", teamId));
  if (!team) throw new Error("That team is not on the website any more.");
  const { [seasonId]: _, ...others } = team.pulled_out ?? {};
  const [saved] = await run(db.from("teams").update({ pulled_out: note ? { ...others, [seasonId]: note } : others }).eq("id", teamId).select());
  invalidate();
  if (!saved) throw new Error("You don't have permission to do that.");
  return saved;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** One fixture with its frames and breaks. `ref` is its short code (2627-14) or its long id. */
export async function loadFixture(ref) {
  const fixture = await run(db.from("fixtures").select("*").eq(UUID.test(ref) ? "id" : "code", ref).maybeSingle());
  if (!fixture) return null;
  const id = fixture.id;
  const [frames, breaks] = await Promise.all([
    run(db.from("frames").select("*").eq("fixture_id", id).order("frame_no")),
    run(db.from("breaks").select("*").eq("fixture_id", id).order("frame_no")),
  ]);
  return { fixture: (await marked([fixture], frames))[0], frames: withLegacyFrames([fixture], frames), breaks };
}

/** All meetings between two teams, any season, with frames. */
export async function headToHead(teamA, teamB) {
  const fixtures = await stillOn((await selectAll(() => db.from("fixtures").select("*").in("home_team_id", [teamA, teamB]).order("starts_at", { ascending: false })))
    .filter((f) => [teamA, teamB].includes(f.away_team_id)));
  const [frames, breaks] = await Promise.all([selectIn("frames", "fixture_id", fixtures.map((f) => f.id)), selectIn("breaks", "fixture_id", fixtures.map((f) => f.id))]);
  return { fixtures, frames: withLegacyFrames(fixtures, frames), breaks };
}

/**
 * Is this article on the website now? Round 116 (drafts and scheduling, as in WordPress): Published, and — if it was
 * given a date and time to go live (publish_at) — that time has come. The database has the same rule (schema.sql:
 * the "public read" policy on articles), so a visitor's browser is never even sent a story before its time.
 */
export const isLive = (a) => !!a?.is_published && (!a.publish_at || Date.parse(a.publish_at) <= Date.now());
/** Draft · Scheduled · Published (and Waiting for approval, for a story a captain has sent in). */
export const articleStatus = (a) => (a?.awaiting_approval && !a.is_published ? "waiting" : !a?.is_published ? "draft" : isLive(a) ? "published" : "scheduled");
export async function articles() {
  return (await articleList())
    .filter(isLive)
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
}

// Round 32: with the old website's 528 articles in, every page was fetching every article's full text (well over
// a megabyte) just to list headlines. Lists now fetch everything EXCEPT the long text; an article's own page fetches
// it in full (fullArticle). word_count (schema.sql, version 22) keeps "3 min read" right without the text.
// If the database hasn't been updated yet (no word_count), the list falls back to fetching everything, as before.
const ARTICLE_LIST = ["id", "title", "slug", "category", "more_categories", "excerpt", "image_url", "circle_image_url", "published_at", "is_published",
  "featured", "hub_featured", "breaking", "awaiting_approval", "created_by", "author", "player_ids", "league_id", "competition_id", "week_ending",
  "cueview", "cueview_name", "cueview_extra", "cueview_featured", "video_url", "social_image_url", "social_description", "word_count", "story_on", "story_title"].join(",");
// Round 116: when it goes live, its hashtags, and which part of the picture to keep in view.
const ARTICLE_LIST_116 = `${ARTICLE_LIST},publish_at,tags,image_focus`;
/** Every article without its long text (cached until the next write). */
export function articleList() {
  if (!cache.has("articles:list")) cache.set("articles:list", selectAll(() => db.from("articles").select(ARTICLE_LIST_116).order("published_at"))
    .catch(() => selectAll(() => db.from("articles").select(ARTICLE_LIST).order("published_at")))   // database not updated to round 116 yet
    .catch(() => table("articles", "published_at"))
    .catch((e) => { cache.delete("articles:list"); throw e; }));
  return cache.get("articles:list");
}
/** One article in full (its story, lead and quote), by its web address. Null if it isn't there or can't be read. */
export async function fullArticle(slug) {
  const key = `article:${slug}`;
  if (!cache.has(key)) cache.set(key, run(db.from("articles").select("*").eq("slug", slug).maybeSingle()).catch((e) => { cache.delete(key); throw e; }));
  return cache.get(key);
}

// ── scorecards ───────────────────────────────────────────────────
/** Replace a fixture's frames and breaks with what the scorecard form holds. */
export async function saveScorecard(fixtureId, frames, breaks) {
  const rows = frames.filter((f) => !f.legacy).map((f) => ({ ...f, fixture_id: fixtureId }));
  if (rows.length) await run(db.from("frames").upsert(rows, { onConflict: "fixture_id,frame_no" }).select());
  await run(db.from("frames").delete().eq("fixture_id", fixtureId).gt("frame_no", rows.length));
  await run(db.from("breaks").delete().eq("fixture_id", fixtureId));
  if (breaks.length) await run(db.from("breaks").insert(breaks.map((b) => ({ ...b, fixture_id: fixtureId }))).select());
  // Round 112: the live website's database marks the match as being played now (live_at, a trigger on frames); the demo does it here.
  if (DEMO_MODE && rows.length) await db.from("fixtures").update({ live_at: new Date().toISOString() }).eq("id", fixtureId).in("status", ["scheduled", "in_progress"]);
  invalidate();
}

/** Captains can only move a fixture to in_progress / submitted (enforced in the database). */
export async function setFixtureStatus(fid, newStatus) {
  await run(db.rpc("set_fixture_status", { fid, new_status: newStatus }));
  invalidate();
}

/** Round 138: postpone a league match and note which team called it off (null = the weather, or nobody). On a match that is already off, an officer changes who. */
export async function callOffFixture(fid, by) {
  await run(db.rpc("call_off_fixture", { fid, by_team: by }));
  invalidate();
}

/** Round 139: a team concedes a match (5–0). `players`: the opponents who get the ranking points. by = null takes it back. */
export async function concedeFixture(fid, by, players = []) {
  await run(db.rpc("concede_fixture", { fid, by_team: by, p_players: players }));
  invalidate();
}

// ── realtime ─────────────────────────────────────────────────────
/** Call `onChange` whenever any of `tables` changes. Returns an unsubscribe function. */
export function subscribe(tables, onChange) {
  let timer;
  const debounced = () => { invalidate(); clearTimeout(timer); timer = setTimeout(onChange, 300); };
  const ch = db.channel(`live-${tables.join("-")}-${Math.random().toString(36).slice(2)}`);
  for (const t of tables) ch.on("postgres_changes", { event: "*", schema: "public", table: t }, debounced);
  ch.subscribe();
  return () => db.removeChannel(ch);
}

// ── competitions ─────────────────────────────────────────────────
/**
 * This season's competitions only (and any with no season set), with their entrants and draws — for the pages
 * every visitor opens first (home page, side column, My Snooker, form, notifications). Round 32: with the past
 * seasons' cups in, loading every competition ever played there made the first page slow on phones.
 */
export async function currentCompetitions() {
  if (!cache.has("comps:current")) cache.set("comps:current", (async () => {
    const [competitions, season] = await Promise.all([table("competitions", "sort"), currentSeason()]);
    const mine = competitions.filter((c) => !c.season_id || c.season_id === season?.id);
    const ids = mine.map((c) => c.id);
    const [entries, matches] = await Promise.all([selectIn("competition_entries", "competition_id", ids), selectIn("competition_matches", "competition_id", ids)]);
    return { competitions: mine, entries: entries.sort((a, b) => (a.seed ?? 0) - (b.seed ?? 0)), matches: matches.sort((a, b) => a.round - b.round) };
  })().catch((e) => { cache.delete("comps:current"); throw e; }));
  return cache.get("comps:current");
}

/** Every competition with its entrants and draw (small tables, cached). */
export async function loadCompetitions() {
  const [competitions, entries, matches] = await Promise.all([
    table("competitions", "sort"), table("competition_entries", "seed"), table("competition_matches", "round"),
  ]);
  return { competitions, entries, matches };
}

/** Every break made in one competition's matches. */
export async function competitionBreaks(matchIds) {
  return selectIn("competition_breaks", "match_id", matchIds);
}

/** The same, from the whole (small) list kept in memory: for the form guide and the side boxes, which need them on nearly every page. */
export async function knownCompetitionBreaks(matchIds) {
  const want = new Set(matchIds);
  return (await table("competition_breaks", "id")).filter((b) => want.has(b.match_id));
}

/** Replace a competition's draw with freshly generated match rows. */
export async function replaceDraw(competitionId, rows) {
  await run(db.from("competition_matches").delete().eq("competition_id", competitionId));
  if (rows.length) await run(db.from("competition_matches").insert(rows.map((r) => ({ ...r, competition_id: competitionId }))).select());
  invalidate();
}

// ── players ──────────────────────────────────────────────────────
/**
 * Every frame a player has played (any season), plus those fixtures and their breaks. Matches of a team that has pulled
 * out are left out of all three, so they count towards nothing; their frames are in `void` (to be shown, not counted).
 */
export async function playerHistory(playerId) {
  const [asHome, asAway, breaks, conceded] = await Promise.all([
    selectAll(() => db.from("frames").select("*").eq("home_player_id", playerId)),
    selectAll(() => db.from("frames").select("*").eq("away_player_id", playerId)),
    selectAll(() => db.from("breaks").select("*").eq("player_id", playerId)),
    // Round 139: matches conceded to their team, for which they were named (no frames were played).
    (DEMO_MODE ? selectAll(() => db.from("fixtures").select("*")) : selectAll(() => db.from("fixtures").select("*").not("conceded", "is", null))).catch(() => []),
  ]);
  const given = conceded.filter((f) => f.conceded?.players?.includes(playerId)).flatMap(legacyFrames).filter((f) => [f.home_player_id, f.away_player_id].includes(playerId));
  const frames = [...asHome, ...asAway, ...given];
  const all = await marked(await selectIn("fixtures", "id", frames.map((f) => f.fixture_id)), frames);
  const out = new Map(all.filter(isOut).map((f) => [f.id, f])), on = (r) => !out.has(r.fixture_id);
  return { frames: frames.filter(on), fixtures: all.filter((f) => !out.has(f.id)), breaks: breaks.filter(on),
    void: { frames: frames.filter((f) => !on(f)), fixtures: [...out.values()] } };
}

// ── site settings ────────────────────────────────────────────────
/** The single settings row (logo, favicon, homepage options). */
export async function settings() {
  const rows = await table("settings", "id").catch(() => []);
  return rows[0] ?? { id: 1 };
}

// ── image library ────────────────────────────────────────────────
export const mediaLibrary = () => table("media", "created_at").then((rows) => [...rows].reverse());

/**
 * Round 118: the title, description (alt text) and caption typed for pictures in the image library, for the
 * addresses given — { [url]: { title, alt_text, caption } }. Pictures with nothing typed are simply not in it.
 * (The database function media_meta hands these out; the library itself stays private.)
 */
export async function mediaMeta(urls) {
  const list = [...new Set(urls.filter((u) => typeof u === "string" && /^https?:/.test(u)))].slice(0, 40);
  if (!list.length || DEMO_MODE) return {};
  try { const { data, error } = await db.rpc("media_meta", { p_urls: list }); return error ? {} : Object.fromEntries((data ?? []).map((m) => [m.url, m])); }
  catch { return {}; }
}

export async function addToLibrary(item) {
  await run(db.from("media").insert(item).select());
  invalidate();
}

/** Remove from the library and, on the live site, delete the file itself. */
export async function deleteFromLibrary(item) {
  if (item.path && db.storage) {
    const { error } = await db.storage.from("images").remove([item.path]);
    if (error) throw new Error(error.message);
  }
  await remove("media", item.id);
}

// ── scorecards ───────────────────────────────────────────────────
/** Captains add a player to their own team (admins to any team). */
export async function addPlayerToTeam(name, teamId) {
  const id = await run(db.rpc("add_player", { p_name: name, p_team: teamId }));
  invalidate();
  return id;
}

/**
 * A captain signs someone who is already on the website but has no team (the list of past players).
 * Like a brand-new player, they wait for the league to accept them — but can be picked straight away.
 */
export async function claimPlayer(playerId, teamId) {
  await run(db.rpc("claim_player", { p_player: playerId, p_team: teamId }));
  invalidate();
}

// ── team sheets (Manage team) ────────────────────────────────────
/**
 * The players a captain has picked ahead of a match night: one row per match and team,
 * picks = [{ player_id, ext }] in frame order. Only that team's captains (and whoever looks after
 * match nights) can read a team sheet before the day of the match; from that day the other captain can too.
 * Empty until schema.sql has been run again.
 */
export const lineupsFor = (fixtureId) => run(db.from("lineups").select("*").eq("fixture_id", fixtureId)).catch(() => []);
export const teamLineups = (teamId) => run(db.from("lineups").select("*").eq("team_id", teamId)).catch(() => []);

// Round 122: the match-night draw (who plays who). The shuffle happens in the database: draw_frames() in schema.sql.
/** The draw for a match, or null if it hasn't been made. */
export const frameDraw = (fixtureId) => run(db.from("frame_draws").select("*").eq("fixture_id", fixtureId)).then((rows) => rows[0] ?? null).catch(() => null);
/** Make the draw: home and away are [{ player_id, ext }] (tonight's players, in any order). Returns the draw. */
export async function drawFrames(fixtureId, home, away) {
  const d = await run(db.rpc("draw_frames", { fid: fixtureId, p_home: home, p_away: away }));
  invalidate();
  return d;
}
/** League officers only: take the draw away (frames not yet scored are emptied). */
export async function clearFrameDraw(fixtureId) {
  await run(db.rpc("clear_frame_draw", { fid: fixtureId }));
  invalidate();
}
/** Save (or, with no picks, clear) your own team's sheet for a match. The database checks it is your team and your players. */
export async function setLineup(fixtureId, picks) {
  await run(db.rpc("set_lineup", { fid: fixtureId, p_picks: picks }));
  invalidate();
}

export async function setScorecardPhoto(fid, url) {
  await run(db.rpc("set_scorecard_photo", { fid, url }));
  invalidate();
}

/** Every frame in a season that counts (for counting Ext and drafted-in appearances). */
export async function seasonFrames(seasonId) {
  const fixtures = await stillOn(await selectAll(() => db.from("fixtures").select("id, season_id, home_team_id, away_team_id, status").eq("season_id", seasonId)));
  return selectIn("frames", "fixture_id", fixtures.map((f) => f.id));
}

/** Round 73: the photo of a competition match's paper scorecard (set_comp_scorecard_photo() in schema.sql). */
export async function setCompScorecardPhoto(mid, url) {
  await run(db.rpc("set_comp_scorecard_photo", { mid, url }));
  invalidate();
}

// ── competition scorecards ───────────────────────────────────────
/** `ref` is the match's short number (27) or its long id. */
export async function loadCompMatch(ref) {
  const byNo = /^\d+$/.test(String(ref));
  const match = await run(db.from("competition_matches").select("*").eq(byNo ? "no" : "id", byNo ? Number(ref) : ref).maybeSingle());
  if (!match) return null;
  const id = match.id;
  const [frames, breaks] = await Promise.all([
    run(db.from("competition_frames").select("*").eq("match_id", id).order("frame_no")),
    run(db.from("competition_breaks").select("*").eq("match_id", id).order("frame_no")),
  ]);
  return { match, frames, breaks };
}

/** Replace a competition match's frames and breaks, then update its score. */
export async function saveCompScorecard(matchId, frames, breaks, finished) {
  const rows = frames.map((f) => ({ ...f, match_id: matchId }));
  if (rows.length) await run(db.from("competition_frames").upsert(rows, { onConflict: "match_id,frame_no" }).select());
  await run(db.from("competition_frames").delete().eq("match_id", matchId).gt("frame_no", rows.length));
  await run(db.from("competition_breaks").delete().eq("match_id", matchId));
  if (breaks.length) await run(db.from("competition_breaks").insert(breaks.map((b) => ({ ...b, match_id: matchId }))).select());
  await run(db.rpc("sync_comp_match", { mid: matchId, finished }));
  invalidate();
}

/**
 * Give a competition match to one side without it being played (side "a" or "b"), or take a walkover back (null).
 * The database moves the side into the next round (set_walkover() in schema.sql). Round 37.
 */
export async function setWalkover(matchId, side) {
  await run(db.rpc("set_walkover", { mid: matchId, side: side || null }));
  invalidate();
}

// ── statistics ───────────────────────────────────────────────────
/** Record one anonymous page view (no names, no IP addresses, no cookies). */
export function trackPageView(path) {
  try {
    if (/^\/(admin|scorecard|cup-scorecard|captain|my|login)/.test(path)) return;
    let isNew = false;
    try { isNew = !sessionStorage.getItem("sbdsl-s"); sessionStorage.setItem("sbdsl-s", "1"); } catch {}
    const w = window.innerWidth;
    let referrer = null;
    try { const r = document.referrer && new URL(document.referrer); referrer = r && r.host !== location.host ? r.host : null; } catch {}
    db.from("page_views").insert({
      path: path.slice(0, 200), referrer, new_session: isNew,
      device: w < 700 ? "mobile" : w < 1100 ? "tablet" : "desktop",
    }).then(() => {}, () => {});
  } catch {}
}

export const pageViews = (sinceIso) =>
  selectAll(() => db.from("page_views").select("*").gte("created_at", sinceIso).order("created_at"));

/** Like subscribe(), but passes each changed row to `onRow(table, row, eventType)`. */
export function listen(tables, onRow) {
  const ch = db.channel(`rows-${tables.join("-")}-${Math.random().toString(36).slice(2)}`);
  for (const t of tables) ch.on("postgres_changes", { event: "*", schema: "public", table: t }, (p) => onRow(t, p.new ?? {}, p.eventType));
  ch.subscribe();
  return () => db.removeChannel(ch);
}

/** Fixtures and competition matches within `hours` either side of now (for the LIVE button and scroller). */
const nearbyCache = new Map();
/** Round 130 (speed): the menu's LIVE button and the page ask for this at the same moment — they now share one answer (for 5 seconds). */
export function nearbyMatches(hours = 36) {
  const hit = nearbyCache.get(hours);
  if (hit && Date.now() - hit.at < 5000) return hit.p;
  const p = nearbyMatchesNow(hours);
  nearbyCache.set(hours, { at: Date.now(), p });
  p.catch(() => nearbyCache.delete(hours));
  return p;
}
/** `hours` from now, to the last ten minutes: phones asking within the same ten minutes ask exactly the same question,
 *  so the answer can come from the start file (netlify/edge-functions/start-data.js has the same line). */
const at = (hours) => new Date(Math.floor((Date.now() + hours * 3600e3) / 6e5) * 6e5).toISOString();
async function nearbyMatchesNow(hours) {
  const from = at(-hours), to = at(hours);
  const [fixtures, live, comps] = await Promise.all([
    selectAll(() => db.from("fixtures").select("*").gte("starts_at", from).lte("starts_at", to).order("starts_at")),
    selectAll(() => db.from("fixtures").select("*").eq("status", "in_progress")),
    selectAll(() => db.from("competition_matches").select("*").gte("starts_at", from).lte("starts_at", to).order("starts_at")),
    // Rich, round 33: a cup match being scored is live whatever date it has — often none (a draw without dates).
    selectAll(() => db.from("competition_matches").select("*").eq("status", "in_progress")).catch(() => []),
  ]).then(([f, l, c, cl]) => [f, l, [...new Map([...c, ...cl].map((m) => [m.id, m])).values()]]);
  const byId = new Map([...fixtures, ...live].map((f) => [f.id, f]));
  return { fixtures: await stillOn([...byId.values()].sort((a, b) => a.starts_at.localeCompare(b.starts_at))), comps };
}

/**
 * Live matches, recent results and the next few coming up (league fixtures and competition matches).
 * `hours`: how far back results are fetched (Admin → Site settings → Live & upcoming strip; round 38).
 */
// The fixture lists for the strip bring each fixture's frames with them (live site only — the demo database can't).
const FX = DEMO_MODE ? "*" : "*, frames(*)";
export async function upcomingMatches(limit = 12, hours = 48) {
  const since = at(-12);
  const back = at(-Math.max(0, hours)), now = at(0);
  const ahead = at(168);
  const [fixtures, live, recent, comps] = await Promise.all([
    selectAll(() => db.from("fixtures").select(FX).gte("starts_at", since).neq("status", "postponed").order("starts_at").limit(limit)),
    selectAll(() => db.from("fixtures").select(FX).eq("status", "in_progress")),
    // Round 38: league results from the last `hours` (submitted = waiting for approval, approved = completed).
    hours > 0 ? selectAll(() => db.from("fixtures").select(FX).gte("starts_at", back).lte("starts_at", now).in("status", ["submitted", "approved"]).order("starts_at", { ascending: false }).limit(30)) : [],
    // Round 76 (Rich: a postponed match played later — Luxulyan A v Bethel A, still dated 27th Oct — didn't show):
    // league results that went in during the last `hours`, whatever date the match has (result_at: schema.sql version 39).
    hours > 0 ? selectAll(() => db.from("fixtures").select(FX).gte("result_at", back).in("status", ["submitted", "approved"]).order("result_at", { ascending: false }).limit(30)).catch(() => []) : [],
    selectAll(() => db.from("competition_matches").select("*").gte("starts_at", since).neq("status", "postponed").order("starts_at").limit(limit)),
    selectAll(() => db.from("competition_matches").select("*").eq("status", "in_progress")).catch(() => []),
    // Round 35: cup results that went in during the last `hours`, dated or not (result_at: schema.sql version 24).
    hours > 0 ? selectAll(() => db.from("competition_matches").select("*").gte("result_at", back).order("result_at", { ascending: false }).limit(30)).catch(() => []) : [],
    // Round 39 (Rich): postponed matches stay on the strip, labelled — from the results window up to a week ahead.
    selectAll(() => db.from("fixtures").select(FX).eq("status", "postponed").gte("starts_at", back).lte("starts_at", ahead).order("starts_at").limit(20)).catch(() => []),
    selectAll(() => db.from("competition_matches").select("*").eq("status", "postponed").gte("starts_at", back).lte("starts_at", ahead).order("starts_at").limit(20)).catch(() => []),
  ]).then(([f, l, r, rr, c, cl, cr, pf, pc]) => [f, l, [...new Map([...r, ...rr, ...pf].map((x) => [x.id, x])).values()], [...new Map([...cr, ...cl, ...c, ...pc].map((m) => [m.id, m])).values()]]);
  const all = await stillOn([...new Map([...live, ...fixtures, ...recent].map((f) => [f.id, f])).values()]);
  // Round 130 (speed): on the live site the frames came inside the fixtures (FX below), so there is no second wait.
  const frames = all.every((f) => Array.isArray(f.frames)) ? splitEmbedded(all).frames : await selectIn("frames", "fixture_id", all.map((f) => f.id));
  for (const f of all) delete f.frames;
  return { fixtures: all, comps, frames: withLegacyFrames(all, frames) };
}

// ── players: self-service and history ────────────────────────────
/** A logged-in player edits their own profile (only the allowed fields — see update_my_player in schema.sql). */
export async function updateMyPlayer(patch) {
  await run(db.rpc("update_my_player", { patch }));
  invalidate();
}

/** Ids of everyone who has ever played a frame for this team (any season). */
export async function teamPlayerHistory(teamId) {
  const [home, away] = await Promise.all([
    selectAll(() => db.from("fixtures").select("*").eq("home_team_id", teamId)),
    selectAll(() => db.from("fixtures").select("*").eq("away_team_id", teamId)),
  ]);
  const homeIds = new Set(home.map((f) => f.id));
  const frames = await selectIn("frames", "fixture_id", [...home, ...away].map((f) => f.id));
  return new Set(frames.map((f) => (homeIds.has(f.fixture_id) ? f.home_player_id : f.away_player_id)).filter(Boolean));
}

// ── handicaps ────────────────────────────────────────────────────
/** Change one player's handicap (league or competition secretary); the change is logged with the note. */
export async function setHandicap(playerId, value, note = "") {
  await run(db.rpc("set_handicap", { pid: playerId, value, note }));
  invalidate();
}
/** Yearly review: remember today's handicaps as "last year's". Returns how many players were updated. */
export async function startHandicapReview() {
  const n = await run(db.rpc("start_handicap_review"));
  invalidate();
  return n;
}
/** The most recent handicap changes (officers only). */
export const handicapLog = (limit = 40) => run(db.from("handicap_changes").select("*").order("created_at", { ascending: false }).limit(limit));

// ── match night photos ───────────────────────────────────────────
/** The home captain (or an admin) sets a match's photos. */
export async function setMatchPhotos(fixtureId, urls) {
  await run(db.rpc("set_match_photos", { fid: fixtureId, urls }));
  invalidate();
}

// ── competition entry forms ──────────────────────────────────────
/** Enter a player (or their team / doubles pair) into one or more competitions. Returns the pending entries. */
export async function enterCompetitions(playerId, competitionIds, contact, partners = {}) {
  const made = await run(db.rpc("enter_competitions", { p_player: playerId, p_competitions: competitionIds, p_contact: contact, p_partners: partners }));
  invalidate();
  return made;
}
/** Names entered through the form for one competition (no contact details). */
export const signupNames = (competitionId) => run(db.rpc("signup_names", { p_competition: competitionId })).catch(() => []);
/** Entries waiting for the competition secretary (officers only). Unpaid ones past their date are lapsed first. */
export async function signups() {
  await run(db.rpc("expire_signups")).catch(() => {});
  return selectAll(() => db.from("competition_signups").select("*").order("created_at", { ascending: false }));
}
/** Confirm payment (the entrant joins the competition) or remove the entry. */
export async function decideSignup(id, approve) {
  await run(db.rpc("decide_signup", { sid: id, approve }));
  invalidate();
}

// ── CSV import ───────────────────────────────────────────────────
/** Every fixture in every season (the importer checks new rows against them). */
export const allFixtures = () => selectAll(() => db.from("fixtures").select("*").order("starts_at"));

/** Add or replace frames (one per fixture + frame number), a few hundred at a time. */
export async function upsertFrames(rows, { chunk = 400 } = {}) {
  for (let i = 0; i < rows.length; i += chunk)
    await run(db.from("frames").upsert(rows.slice(i, i + chunk), { onConflict: "fixture_id,frame_no" }).select());
  invalidate();
}

/** Remove every break recorded for these fixtures (before importing their scorecards again). */
export async function clearBreaks(fixtureIds) {
  for (let i = 0; i < fixtureIds.length; i += CHUNK)
    await run(db.from("breaks").delete().in("fixture_id", fixtureIds.slice(i, i + CHUNK)));
  invalidate();
}

// ── master admin tools ───────────────────────────────────────────
/** What each officer role may use in the dashboard: [{ role, areas: [...] }]. */
export const rolePermissions = () => run(db.from("role_permissions").select("*"));
/** Master Admin only (the database refuses anyone else). */
export async function saveRolePermissions(rows) {
  await run(db.from("role_permissions").upsert(rows.map((r) => ({ role: r.role, areas: r.areas, updated_at: new Date().toISOString() })), { onConflict: "role" }).select());
  invalidate();
}
/** The activity log, newest first (Master Admin only). */
export const auditLog = (limit = 500) => run(db.from("audit_log").select("*").order("at", { ascending: false }).limit(limit));
/** Every row of one table, for the backup download. */
export const allRows = (tableName) => selectAll(() => db.from(tableName).select("*"));

// ── live scoreboard (ball by ball) ───────────────────────────────
export const liveMatches = () => run(db.from("live_matches").select("*").order("updated_at", { ascending: false }));
/** `ref` is the scoreboard's short number or its long id. */
export async function loadLiveMatch(ref) {
  const byNo = /^\d+$/.test(String(ref));
  return run(db.from("live_matches").select("*").eq(byNo ? "no" : "id", byNo ? Number(ref) : ref).maybeSingle());
}

/**
 * Bring a competition's draw up to date from a scoreboard match that is tied to one of its matches
 * (the frames so far; and, once the match is over, the result and the winner going through).
 * Returns "finished", "updated" or "none" (not tied to the draw).
 */
export async function scoreboardToDraw(liveMatchId) {
  const outcome = await run(db.rpc("scoreboard_to_draw", { lid: liveMatchId }));
  invalidate();
  return outcome;
}

/**
 * The ball-by-ball scoreboards of one league match: a row for each frame a captain has scored that way
 * (live_matches.fixture_id / frame_no). Empty until schema.sql has been run again.
 */
export const fixtureBoards = (fixtureId) => run(db.from("live_matches").select("*").eq("fixture_id", fixtureId).order("frame_no")).catch(() => []);

// ── My Snooker ───────────────────────────────────────────────────
/** Save the logged-in person's own-page choices: which team it follows, and whether it is switched on. */
/** My Snooker: everything a login has chosen for its own page — { place, teams, players, sections, cats } — and whether it is on. */
export async function setMyPrefs(on, prefs) {
  await run(db.rpc("set_my_prefs", { p_on: on, p_prefs: prefs ?? {} }));
  invalidate();
}
export async function setMySnooker(teamId, on) {
  await run(db.rpc("set_my_snooker", { p_team: teamId || null, p_on: on }));
  invalidate();
}

// ── CueViews sent in on the form ─────────────────────────────────
/** Send a CueView in from the public form (/cueview). It waits for an officer to approve it. */
export const submitCueview = (row) => run(db.rpc("submit_cueview", {
  p_player: row.player_id || null, p_name: row.name ?? "", p_team: row.team ?? "", p_answers: row.answers ?? {}, p_bio: row.bio ?? "", p_contact: row.contact ?? "" }));
/** Every CueView sent in, newest first (officers who look after the players only). */
export const cueviewSubmissions = () => selectAll(() => db.from("cueview_submissions").select("*").order("created_at", { ascending: false }));

// ── result emails ────────────────────────────────────────────────
/** Who gets the email when a captain submits a card (officers with Settings only). */
export const privateSettings = () => run(db.from("private_settings").select("*").eq("id", 1).maybeSingle());
/** Ask the server to email the results secretary about a submitted card. Never throws: an email problem must not stop a result. */
export async function sendResultEmail(fixtureId) {
  if (DEMO_MODE) return { demo: true };
  try { return await callFunction("result-email", { action: "submitted", fixture_id: fixtureId }); }
  catch (err) { console.warn("Result email not sent:", err.message); return { error: err.message }; }
}
/** Send a test email to the addresses saved in the dashboard (which: "results" or "entries"). */
export async function testResultEmail(which = "results") {
  if (DEMO_MODE) throw new Error("Emails are only sent on the live site — the demo has no email service.");
  return callFunction("result-email", { action: "test", which });
}
/** Tell the competition secretary about entries just made on the entry form. Never throws: the entry is made either way. */
export async function sendEntriesEmail(ids) {
  if (DEMO_MODE || !ids?.length) return { demo: DEMO_MODE };
  try { return await callFunction("result-email", { action: "entries", ids }); }
  catch (err) { console.warn("Entries email not sent:", err.message); return { error: err.message }; }
}

// ── Round 22 ─────────────────────────────────────────────────────
// Newsletter: signing up and leaving are open to everyone (through two database functions); the list itself is private.
export const newsletterSubscribe = (email, name = "") => run(db.rpc("newsletter_subscribe", { p_email: email, p_name: name || null }));
export const newsletterUnsubscribe = (token) => run(db.rpc("newsletter_unsubscribe", { p_token: token }));
export const subscribers = () => selectAll(() => db.from("newsletter_subscribers").select("*").order("created_at", { ascending: false }));
export const campaigns = () => run(db.from("newsletter_campaigns").select("*").order("created_at", { ascending: false }));
/** Send a campaign (or a test of it) — the Netlify function newsletter.mjs, through Resend. */
export function newsletterSend(body) {
  if (DEMO_MODE) throw new Error("Emails are only sent on the live site — the demo has no email service.");
  return callFunction("newsletter", body);
}

// Marketplace.
export const marketAds = () => selectAll(() => db.from("market_ads").select("*").order("created_at", { ascending: false }));
export const marketCategories = () => table("market_categories", "sort");

// Comments on a match night. `where` = { fixture_id } or { comp_match_id }.
export async function matchComments(where) {
  const [col, id] = Object.entries(where)[0];
  return run(db.from("match_comments").select("*").eq(col, id).order("created_at"));
}
export async function addComment(where, body) {
  const [saved] = await run(db.from("match_comments").insert({ ...where, body }).select());
  return saved;
}

// SEO for each page (by its address).
export const seoPages = () => table("seo_pages", "path");
export async function saveSeoPage(row) {
  await run(db.from("seo_pages").upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "path" }).select());
  invalidate();
}
export async function deleteSeoPage(path) { await run(db.from("seo_pages").delete().eq("path", path)); invalidate(); }

// Security: what the login form needs to know (never the whole private settings row).
// Round 128 (speed): asked once per address and remembered until the next save (main.js and auth.js both ask for
// it while the page starts — that was a second trip to the database before anything showed).
export function loginGate(path = "/login") {
  const key = `gate:${path}`;
  if (!cache.has(key)) cache.set(key, run(db.rpc("login_gate", { p_path: path })).then((g) => g ?? {})
    .catch(() => { cache.delete(key); return { login: path === "/login", custom: false, mfa_roles: [], access: "all" }; }));
  return cache.get(key);
}
export const loginWait = (email) => run(db.rpc("login_wait", { p_email: email })).catch(() => 0);
export const loginRecord = (email, ok) => run(db.rpc("login_record", { p_email: email, p_ok: ok })).catch(() => null);
export const securitySettings = () => run(db.from("security_settings").select("*").eq("id", 1).maybeSingle());
export const loginAttempts = (limit = 100) => run(db.from("login_attempts").select("*").order("at", { ascending: false }).limit(limit)).catch(() => []);

// Version history (Netlify's list of updates, through netlify/functions/site-versions.mjs) and our notes on each.
export const siteVersionNotes = () => run(db.from("site_versions").select("*")).catch(() => []);
export async function saveVersionNote(row) { await run(db.from("site_versions").upsert(row, { onConflict: "deploy_id" }).select()); }
export function siteVersions(body = { action: "list" }) {
  if (DEMO_MODE) throw new Error("The version history comes from Netlify, so it only works on the live site.");
  return callFunction("site-versions", body);
}
/** Check a list of web addresses from Netlify's side (a browser is not allowed to look at other websites). */
export function checkLinks(urls) {
  if (DEMO_MODE) return Promise.resolve({ results: urls.map((url) => ({ url, status: 0, note: "Not checked in the demo" })) });
  return callFunction("link-check", { urls });
}

// ── Round 23 ─────────────────────────────────────────────────────
/** Add or change a row whose key isn't "id" (e.g. hall_of_fame_contacts by entry_id). */
export async function upsertRow(tableName, row, onConflict) { await run(db.from(tableName).upsert(row, { onConflict }).select()); invalidate(); }
/** A memory sent in on the Hall of Fame form (anyone; it waits for the league). */
export const submitMemory = (entry) => run(db.rpc("submit_memory", { p: entry }));
export const hallOfFame = () => selectAll(() => db.from("hall_of_fame").select("*").order("sort").order("created_at", { ascending: false }));
/** Open or close the match night chat for one match (the league only — Rich, round 24). */
export const setChatOff = (where, off) => run(db.rpc("set_chat_off", { p_fixture: where.fixture_id ?? null, p_comp_match: where.comp_match_id ?? null, p_off: off }));

// ── Round 55: Help & support requests ────────────────────────────
// Sending, reading by the private link and answering go through database functions; the dashboard reads and
// changes the requests it looks after directly (the database only lets each officer see their own categories).
export const supportCategories = () => selectAll(() => db.from("support_categories").select("*").order("sort"));
export const submitSupport = (p) => run(db.rpc("submit_support", { p }));
export const supportThread = (token) => run(db.rpc("support_thread", { p_token: token }));
export const supportReply = ({ ticket = null, token = null, body, internal = false, status = null, image = null }) =>
  run(db.rpc("support_reply", { p_ticket: ticket, p_token: token, p_body: body, p_internal: internal, p_status: status, p_image: image }));
export const supportTickets = () => selectAll(() => db.from("support_tickets").select("*").order("updated_at", { ascending: false }));
export const myTickets = (uid) => selectAll(() => db.from("support_tickets").select("*").eq("user_id", uid).order("updated_at", { ascending: false }));
export const ticketMessages = (id) => selectAll(() => db.from("support_messages").select("*").eq("ticket_id", id).order("created_at"));
export const updateTicket = (id, patch) => run(db.from("support_tickets").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select());
export const supportStaff = () => run(db.rpc("support_staff"));
export const deleteTicket = (id) => run(db.from("support_tickets").delete().eq("id", id));
/** Email whoever should hear about this new message (see netlify/functions/support-email.mjs). Never throws. */
export async function sendSupportEmail(messageId) {
  if (DEMO_MODE || !messageId) return { demo: DEMO_MODE };
  try { return await callFunction("support-email", { message_id: messageId }); }
  catch (err) { console.warn("Support email not sent:", err.message); return { error: err.message }; }
}
