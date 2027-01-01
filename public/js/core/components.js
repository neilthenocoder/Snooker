// Reusable building blocks. Every table, panel and card on the site
// is drawn by one of these functions — change it here, it changes everywhere.
import { html, fmtDate, fmtTime, fmtDay, ukDay, notUKTime, zoneName, fmtAgo, fmtLongDate } from "./dom.js";
import { urls } from "./urls.js";
import { isProvisional, PROVISIONAL_NOTE, frameWinner, NOT_UPDATED, isLiveSoon, isOut, isCounted, playOffs } from "./rules.js";
import { formBadge as formBadgeFn, formChips as formChipsFn } from "./form.js";
/** The picture for a player with no photo (round 77): one of Rich's generic cartoon players.
 * Round 78 (Neil: "look at the player's name first"): the first name decides a man or a woman, then the player's id
 * picks one of those at random — the same one every time. (Rich's "man-17" is a woman, so it's woman-5 now.)
 * A name that could be either (Sam, Jo, Alex…) gets a man unless it's on the women's list. */
const MEN_PICS = 16, WOMEN_PICS = 5;
const WOMEN = new Set(("abbie abby abigail ada adele agnes aimee alexandra alice alicia alison amanda amber amelia amy andrea angela angie ann anna anne annette annie april audrey ava barbara beatrice becky belinda beth bethany betty beverley bev brenda bridget brooke caitlin carla carly carol carole caroline carolyn cassie catherine cath cathy charlene charlotte chelsea cheryl chloe christina christine claire clare colleen courtney crystal daisy dawn debbie deborah debra denise diana diane dianne donna doreen doris dorothy eileen elaine eleanor elena elizabeth ella ellen ellie eloise elsie emily emma erica esther eve evelyn faye fiona florence frances freya gail gemma georgia georgina geraldine gillian gill gina gladys glenda gloria grace hannah harriet hazel heather heidi helen hilary holly imogen irene isabel isabella isabelle isla jackie jacqueline jade jan jane janet janice jasmine jayne jean jeanette jemma jenna jennifer jenny jess jessica jill joan joanna joanne jodie josephine joy joyce judith judy julia julie june karen kate katherine kathleen kathryn kathy katie katy kay kayleigh kelly kerry kim kimberley kirsty laura lauren leah lesley lilian lily linda lindsay lindsey lisa liz lizzie lois lorna lorraine louise lucy lydia lynda lynn lynne maddie madison maggie mandy margaret maria marian marie marilyn marion martha mary maureen megan melanie melissa mia michelle millie miriam molly monica nancy naomi natalie natasha nicola nicole nikki nina norma olivia paige pam pamela patricia paula pauline penny phoebe phyllis polly poppy rachel rachael rebecca rhiannon rita rosa rose rosemary rosie ruby ruth sally samantha sandra sara sarah scarlett shannon sharon sheila shirley sian sonia sophia sophie stacey stella steph stephanie sue susan suzanne sylvia tamsin tanya tara teresa theresa tina tonia tracey tracy valerie vanessa vera veronica vicky victoria violet wendy yvonne zoe zara").split(" "));
const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, "");
export const isWomansName = (name) => WOMEN.has(firstName(name));
export const genericAvatar = (seed = "", name = "") => {
  let h = 2166136261;                                   // FNV-1a, so the pictures spread out evenly
  for (const ch of String(seed || name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return isWomansName(name) ? `/assets/players/woman-${(h % WOMEN_PICS) + 1}.svg` : `/assets/players/man-${(h % MEN_PICS) + 1}.svg`;
};
export const blankAvatar = (player) => genericAvatar(player?.id || player?.slug || player?.full_name || "", player?.full_name || player?.name || "");

// ── URLs (one place to change the site's link structure) ──────
// Matches, cup matches and players have short addresses (/match/2627-14, /cup-match/27, /player/sam-bolitho);
// the long id is the fallback for rows made before those existed, and old links keep working.
// (The addresses live in core/urls.js — a file with no dependencies — and are passed on from here, so every page still imports them from components.js.)
export { urls };

/** Is this player in the current squad lists? (Not for those who have stopped playing or have died.) */
export const isActivePlayer = (p) => !["not_playing", "deceased"].includes(p?.status);
/**
 * The trophy picture of a league, competition or award (Admin → Edit → Trophy). Until one is uploaded
 * a placeholder cup stands in — pass { always: false } for small spots that should stay empty instead.
 */
/**
 * A league's weekly shield: the picture uploaded for it (Admin → Leagues → Weekly shield), or a gold shield until there is one.
 * Small — it sits beside the holder's name, it is not a background.
 */
export const shieldPicture = (league, cls = "") => (league?.shield_image_url
  ? html`<img class="shield-pic ${cls}" src="${league.shield_image_url}" alt="" loading="lazy">`
  : html`<svg class="shield-pic placeholder ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5.2 3.4 9.7 8 11 4.6-1.3 8-5.8 8-11V5Z"/><path class="shine" d="M12 4.2 6 6.4V11c0 4 2.5 7.5 6 8.8Z"/></svg>`);
export const trophy = (thing, cls = "", { always = true } = {}) => (thing?.trophy_url || always
  ? html`<img class="trophy ${cls} ${thing?.trophy_url ? "" : "placeholder"}" src="${thing?.trophy_url || "/assets/trophy.svg"}" alt="${thing?.trophy_url ? `${thing?.name ?? ""} trophy` : ""}" loading="lazy">` : "");

/**
 * What a competition's box shows (Admin → Competitions → "The competition's box … shows", Rich, round 34):
 * "picture" — the picture filling the box; "trophy" — the trophy on its own; empty — the picture with the trophy in
 * the corner if there is a picture, otherwise the trophy. A "picture" choice with no picture uploaded shows the trophy.
 */
export const compBoxStyle = (c) => (c?.card_style === "trophy" || !c?.image_url ? "trophy" : c?.card_style === "picture" ? "picture" : "both");

export const shortName = (league) => league.short_name || league.name.replace(/ League$/i, "");

// ── primitives ────────────────────────────────────────────────
/** A player's photo, or the default cartoon if none has been uploaded. */
export const avatar = (player, cls = "avatar") =>
  html`<img class="${cls}" src="${player?.avatar_url || blankAvatar(player)}" alt="" loading="lazy">`;

/** Photo + name, linking to the player's page. */
export const playerLink = (player, cls = "") =>
  player ? html`<a class="team-cell ${cls}" href="${urls.player(player)}">${avatar(player)}${player.full_name}</a>` : "Unknown";
export const picture = (url, alt = "", cls = "") =>
  url ? html`<img class="${cls}" src="${url}" alt="${alt}" loading="lazy">` : html`<div class="ph ${cls}"></div>`;

export function badge(team) {
  if (!team) return "";
  if (team.logo_url) return html`<span class="badge logo"><img src="${team.logo_url}" alt="" loading="lazy"></span>`;
  const initials = team.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  return html`<span class="badge">${initials}</span>`;
}

/**
 * Round 98: the crest wall — each league a card with a green header and its team count, its teams as club crests
 * with a line under each name. Used on the home page (Our teams), Fixtures and Our Players.
 * opts.href(team) → the link; opts.note(team) → the line under the name.
 */
export function leagueCrests(ctx, { href = (t) => urls.team(t), note = () => "" } = {}) {
  const groups = ctx.leagues.map((l) => ({ l, teams: ctx.teamsIn(l.id).slice().sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.teams.length);
  if (!groups.length) return "";
  return html`<div class="bz-teams">${groups.map(({ l, teams }) => html`<section class="bz-league">
    <header class="bz-league-head"><h3>${l.name}</h3><span>${teams.length} teams</span></header>
    <div class="bz-crests">${teams.map((t) => html`<a class="bz-crest" href="${href(t)}"><span class="bz-crest-badge">${badge(t)}</span><b>${t.name}</b>${note(t) ? html`<small>${note(t)}</small>` : ""}</a>`)}</div>
  </section>`)}</div>`;
}

/** A league's or venue's emblem (or its initials when none has been uploaded). */
export const emblem = (thing, cls = "") => (thing ? html`<span class="emblem ${cls}">${badge({ name: thing.name, logo_url: thing.logo_url })}</span>` : "");

/** Photo, name and a line of small print — used for squads and "Our Players". */
export const personCard = (p, note = "") => html`<a class="person-card" href="${urls.player(p)}">${avatar(p, "person-photo")}
  <strong>${p.full_name}</strong>${note ? html`<small>${note}</small>` : ""}</a>`;

export const teamLink = (team, strong = false) =>
  team ? html`<a class="team-cell ${strong ? "strong" : ""}" href="${urls.team(team)}">${badge(team)}${team.name}</a>` : "–";

export const statusBadge = (status) => (["void", "cancelled"].includes(status) ? matchStatus(status) : html`<span class="status ${status}">${String(status).replace("_", " ")}</span>`);

/** A match's status in words a visitor uses (the dashboard keeps the officers' own words). Round 132. */
const MATCH_STATUS = { void: "Doesn't count", cancelled: "Cancelled", scheduled: "To be played", in_progress: "Being played", submitted: "Result in, waiting for the league to check it", approved: "Final result", postponed: "Postponed" };
export const matchStatus = (status) => html`<span class="status ${status}">${MATCH_STATUS[status] ?? String(status ?? "").replace("_", " ")}</span>`;

/** Signed handicap: +16, -14, 0. */
/** "Not updated yet" when the league hasn't set one (real data, round 27). */
export const handicapText = (h) => (h === null || h === undefined || h === "" ? NOT_UPDATED : Number(h) > 0 ? `+${h}` : String(h));
export const notUpdatedTag = (text = NOT_UPDATED) => html`<span class="not-upd">${text}</span>`;
/** The orange pulsing "Live soon" label, for a match starting within the hour (round 30). */
export const liveSoonTag = (m) => (isLiveSoon(m) ? html`<span class="live-soon">Live soon</span>` : "");

/** Up or down arrow against last year's handicap (set at the yearly review), or nothing if it hasn't moved. */
/** A handicap as a coloured tag: scratch and minus handicaps green, plus handicaps red. */
export const handicapTag = (h) => (h === null || h === undefined || h === "" ? notUpdatedTag()
  : html`<span class="hc-val ${Number(h) > 0 ? "plus" : Number(h) < 0 ? "minus" : "zero"}">${handicapText(h)}</span>`);

export function handicapMove(player) {
  if (player?.last_handicap == null || player?.handicap == null || player.last_handicap === player.handicap) return "";
  const diff = player.handicap - player.last_handicap, up = diff > 0;
  return html`<span class="hc-move ${up ? "up" : "down"}" title="${up ? "Up" : "Down"} ${Math.abs(diff)} from last year (was ${handicapText(player.last_handicap)})">${up ? "▲" : "▼"} ${Math.abs(diff)}</span>`;
}

/** Season dropdown — main.js reloads the page with ?season=… when it changes. */
export const seasonPicker = (ctx) => html`<label class="toolbar" style="font-weight:700">Season
  <select data-season-picker>${[...ctx.seasons].reverse().map((s) => html`<option value="${s.id}" ${s.id === ctx.season?.id ? "selected" : ""}>${s.name}</option>`)}</select></label>`;

/** "26-27" from "2026-2027". */
export const seasonShort = (season) => (season?.name ?? "").replace(/\d\d(\d\d)/g, "$1");

/**
 * Won / Lost / Drawn, always in the same colours everywhere: a win is green, a loss is red.
 * `what` is "won" | "lost" | "drawn" (anything else shows nothing).
 */
export const outcomeTag = (what, text = null) => (["won", "lost", "drawn"].includes(what)
  ? html`<span class="wl ${what}">${text ?? { won: "Won", lost: "Lost", drawn: "Drawn" }[what]}</span>` : "");

/**
 * Where a page sits. On the public site this is a single back arrow to the page above
 * ("‹ Our League"); in the dashboard and My area it is the full trail (Home - Admin - Players).
 * main.js sets which, page by page (crumbs.trail).
 */
export const crumbs = { trail: false };
const backArrow = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.7 5.3 8 12l6.7 6.7 1.4-1.4L10.8 12l5.3-5.3Z"/></svg>`;
// Round 78 (Neil): the share icon as a line drawing, like the WhatsApp one.
const sharePageIcon = html`<svg class="stroke-ico share-ico" viewBox="0 0 256 256" aria-hidden="true"><circle cx="64" cy="128" r="32"/><circle cx="176" cy="200" r="32"/><circle cx="176" cy="56" r="32"/><line x1="149.09" y1="73.3" x2="90.91" y2="110.7"/><line x1="90.91" y1="145.3" x2="149.09" y2="182.7"/></svg>`;
/** The one Share button (the phone's share sheet, or the link copied on a computer — main.js). */
export const shareButton = html`<button type="button" class="share-page" data-share-page>${sharePageIcon}<span>Share</span></button>`;
/** The back button on its own: "‹ Home". */
export const backLink = (label, href, cls = "") => html`<a class="back-link ${cls}" href="${href}">${backArrow}<span>${label}</span></a>`;
export function breadcrumb(items) {
  if (!crumbs.trail) {
    // Round 44 (Rich: "back button on some league pages not working"): never point back at the page you are on.
    const here = (h) => { try { const u = new URL(h, location.href); return u.pathname === location.pathname && (!u.search || u.search === location.search); } catch { return false; } };
    const up = [...items].slice(0, -1).reverse().find(([, href]) => href && !here(href));
    // Rich, round 44: every page can be shared — the phone's share sheet, or the link copied on a computer (main.js).
    const share = shareButton;
    if (!up) return html`<nav class="back-nav only-share" aria-label="Share">${share}</nav>`;
    return html`<nav class="back-nav" aria-label="Back">${backLink(up[0], up[1])}${share}</nav>`;
  }
  return trail(items);
}
function trail(items) {
  return html`<nav class="breadcrumb" aria-label="Breadcrumb">${items.map(([label, href]) =>
    href ? html`<a href="${href}">${label}</a>` : html`<span aria-current="page">${label}</span>`)}</nav>`;
}

/** Round 120 (Rich: "where 2026-2027 appears in the title, could this be removed and put underneath in a pill"). */
export function seasonTitle(title, season) {
  const name = typeof season === "string" ? season : season?.name;
  return html`<div class="title-season"><h1>${title}</h1>${name ? html`<span class="season-pill">${name} season</span>` : ""}</div>`;
}

export function panel(title, body, { color = "", href = "", foot = null, cls = "" } = {}) {
  const head = href ? html`<a class="panel-head ${color}" href="${href}">${title}</a>` : html`<div class="panel-head ${color}">${title}</div>`;
  return html`<section class="panel ${cls}">${head}${body}${foot ? html`<a class="panel-foot" href="${foot.href}">${foot.label}</a>` : ""}</section>`;
}

/**
 * columns: [{ label, cell: (row, i) => content, cls?: "num" | "right" | "hide-sm" }]
 * options: { highlight: (row) => bool, rowClass: (row) => "class", empty: "text",
 *            phoneLimit: n — only the first n rows show (on phones and big screens alike), with a "Show all" button under them (long lists of players),
 *            more: "players" — the word on that button }
 * A highlighted row ("hl") is the top of the table: faded green, like the top of a league table.
 */
export function dataTable(columns, rows, { highlight = () => false, rowClass = () => "", empty = "Nothing to show yet.", phoneLimit = 0, more = "rows", minHidden = 3 } = {}) {
  if (!rows.length) return html`<div class="empty">${empty}</div>`;
  const folds = phoneLimit > 0 && rows.length >= phoneLimit + minHidden;      // (by default not worth it for one or two more)
  const table = html`<div class="table-scroll"><table class="data">
    <thead><tr>${columns.map((c) => html`<th class="${c.cls || ""}">${c.label}</th>`)}</tr></thead>
    <tbody>${rows.map((r, i) => html`<tr class="${highlight(r) ? "hl" : ""} ${rowClass(r)} ${folds && i >= phoneLimit ? "ph-more" : ""}">${columns.map((c) => html`<td class="${c.cls || ""}" data-label="${String(c.label ?? "").replace(/<[^>]*>/g, "").trim()}">${c.cell(r, i)}</td>`)}</tr>`)}</tbody>
  </table></div>`;
  return folds ? html`<div class="table-fold" data-table-fold>${table}<button type="button" class="table-fold-btn" data-fold-toggle data-more="Show all ${rows.length} ${more}" data-less="Show the first ${phoneLimit} only">Show all ${rows.length} ${more}</button></div>` : table;
}
/** A break, highlighted (Rich, round 22): every break shown on the site — league or competition — is in a gold pill. */
export const breakTag = (v, provisional = false) => (v ? html`<span class="tally brk ${provisional ? "prov" : ""}" title="${provisional ? "Not official until the result is approved" : ""}">${v}${provisional ? "*" : ""}</span>` : "–");
/** Round 136, under a league table: who has pulled out of the league, and when. */
export const pulledOutNote = (ctx, league) => (ctx.outOf?.(league.id) ?? []).map(({ team, at }) => html`<p class="table-note out-note"><a href="${urls.team(team)}">${team.name}</a> pulled out of the league on ${fmtLongDate(at)}. Their matches don't count.</p>`);
/** Round 138 (the 2026 AGM), under a finished league table: teams that can only be split by a play-off. */
export function playOffNote(ctx, league, up, down) {
  const fx = ctx.fixturesIn(league.id);
  if (!fx.length || !fx.every(isCounted) || fx.some((f) => f.status === "in_progress")) return "";
  return playOffs(ctx.standings(league.id), up, down).map(({ teams, what }) => html`<p class="table-note out-note"><b>Play-off needed for ${what}:</b> ${teams.map((r) => r.name).join(teams.length > 2 ? ", " : " and ")} are level on points, wins and the results between them.</p>`);
}
/** What the shield's holders are: "Won 6 Oct 2026 · 2 defences". `shield` is ctx.shield(league). */
export const shieldSince = ({ holderId, since, given, passed, defences }) => (!holderId ? "The league is choosing who holds it next"
  : `${since ? `Won ${fmtDate(since.starts_at)}` : passed ? `Passed to them on ${fmtDate(given)}, when a match was called off` : given ? `Given to them on ${fmtDate(given)}` : "Holders since the start of the season"}${defences ? ` · ${defences} defence${defences > 1 ? "s" : ""}` : ""}`);
/** Under a table, rankings or breaks that include scores not approved yet (Rich, round 23). */
export const provisionalNote = (ctx, league) => (ctx.provisionalIn?.(league.id) ? html`<p class="table-note prov-note">* ${PROVISIONAL_NOTE}</p>` : "");
/** "Chris Rowe 34, Pete Tregear 41" with each break highlighted. `list` = [{ name, value, extra }] */
export const breakList = (list) => (list.length ? html`<span class="brk-list">${list.map((b) => html`<span class="brk-item">${b.name} ${breakTag(b.value)}${b.extra ? html` <small class="muted">${b.extra}</small>` : ""}</span>`)}</span>` : "–");
/** The points of the player at the top of a ranking table: a green pill, like the top points in a league table. */
export const topPoints = (r, top) => (r === top && Number(r.pts) > 0 ? html`<span class="lt-pts">${r.pts}</span>` : r.pts);

export const tile = (title, text, href, cls = "") =>
  html`<a class="tile ${cls}" href="${href}"><h4>${title}</h4><span class="tile-go">View</span>${text ? html`<p>${text}</p>` : ""}</a>`;

/** The small round picture for an article (its circle image, or its main image). */
/** The longest headline (Rich, round 22): the home page banner keeps a headline to three lines. */
// Round 132: 70 was cutting headlines off in the middle of a word ("…Edge Thrilling Cont"). The banner has room for
// more: 70 is now the advice, and 120 the limit.
export const HEADLINE_MAX = 120, HEADLINE_GOOD = 70;
export const articleThumb = (a) => a.circle_image_url || a.image_url;

export function articleCard(a) {
  return html`<a class="card" href="${urls.article(a)}">${picture(a.image_url || a.circle_image_url, a.title)}
    <div><h4>${a.title}</h4><small>${fmtAgo(a.published_at)}</small>${a.excerpt}</div></a>`;
}

// ── league widgets ────────────────────────────────────────────
/** How many teams go up from, and down from, a league (Admin → Leagues → Promotion and relegation). */
export function zoneCounts(ctx, league) {
  const order = [...ctx.leagues].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  const at = order.findIndex((l) => l.id === league.id);
  const above = at > 0 ? order[at - 1] : null, below = at >= 0 ? order[at + 1] ?? null : null;
  // Until schema.sql has been run again the leagues have no numbers of their own: two up, two down.
  const num = (v, fallback) => (v == null || !Number.isFinite(Number(v)) ? fallback : Math.max(0, Math.round(Number(v))));
  return { above, below, up: num(league.promote_count, above ? 2 : 0), down: num(league.relegate_count, below ? 2 : 0) };
}

// Round 108 (Rich: "add back the up, down and level icons"): a green arrow up, a red arrow down, a grey bar for level.
const MOVE_ICO = { up: "M12 6l7 9H5z", down: "M12 18l-7-9h14z", same: "M5 10.5h14v3H5z" };
const mvIco = (k) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${MOVE_ICO[k]}"/></svg>`;
/** Places moved since last week: n > 0 up, n < 0 down, 0 level. */
export function placeMove(n) {
  if (!n) return html`<span class="lt-mv same" title="No change since last week">${mvIco("same")}<span class="sr-only"> no change since last week</span></span>`;
  const dir = n > 0 ? "up" : "down", by = Math.abs(n);
  return html`<span class="lt-mv ${dir}" title="${n > 0 ? "Up" : "Down"} ${by} place${by > 1 ? "s" : ""} since last week">${mvIco(dir)}${by > 1 ? html`<small>${by}</small>` : ""}<span class="sr-only"> ${by} place${by > 1 ? "s" : ""} ${dir} since last week</span></span>`;
}
const moveKey = () => html`<span><span class="lt-mv up">${mvIco("up")}</span><span class="lt-mv down">${mvIco("down")}</span><span class="lt-mv same">${mvIco("same")}</span>Up, down or level since last week</span>`;
/**
 * Round 131 (Rich: "on the rankings can we have the up and down arrow like the league tables"): the same arrows for a
 * league's player rankings. Returns { move: (row) => the arrow, key: the line that explains them }.
 */
export function rankMoves(ctx, league) {
  const was = new Map((ctx.previousRankings?.(league.id) ?? []).map((r) => [r.player.id, r.pos]));
  return { move: (r) => placeMove(was.has(r.player.id) ? was.get(r.player.id) - r.pos : 0), key: html`<p class="lt-key">${moveKey()}</p>` };
}
/** Round 131 (Rich: green = current and winning, red = lost or out): where an entrant stands in a competition, as a pill. */
export const standingTag = (r) => (!r?.status ? "–" : html`<span class="cst ${r.status === "Winner" || (r.alive && r.reached) ? "is-in" : r.alive || r.status === "Runner-up" ? "is-mid" : "is-out"}">${r.status}</span>`);
/**
 * Round 131 (Rich: "can the dropdown list be broken into years — the names of the comps are the same every year"):
 * the options of a competition dropdown, under a heading for each season, newest first.
 */
export function compOptions(competitions, seasons, selected) {
  const groups = [...seasons].sort((a, b) => String(b.name).localeCompare(String(a.name))).map((s) => [`${s.name}${s.is_current ? " (this season)" : ""}`, competitions.filter((c) => c.season_id === s.id)]);
  const known = new Set(seasons.map((s) => s.id));
  groups.push(["No season", competitions.filter((c) => !known.has(c.season_id))]);
  return groups.filter(([, list]) => list.length).map(([name, list]) => html`<optgroup label="${name}">${list.map((c) => html`<option value="${c.id}" ${c.id === selected ? "selected" : ""}>${c.name}</option>`)}</optgroup>`);
}

/**
 * How a league's table is marked, shared by every page that shows one:
 *  - the leader's row is green, and the highest points total is picked out;
 *  - the promotion places (the top N) carry a green "P", the relegation places (the bottom N) are pink with
 *    a red "R" — N is set for each league under Admin → Leagues. Only the current season's table is marked,
 *    because the numbers are today's rules;
 *  - beside each position: how many places the team has moved since last week's table (▲2, ▼1, – for no change).
 * Nothing is marked before the league has a result. `highlightTeamId` picks out one team's own row as well.
 * Returns { highlight, rowClass, pos, team, pts, key } for dataTable() and its cells.
 */
export function leagueMarks(ctx, league, { highlightTeamId, shown } = {}) {
  const all = ctx.standings(league.id);
  const zone = zoneCounts(ctx, league);
  const started = all.some((r) => r.p > 0);
  const current = !(ctx.seasons ?? []).some((s) => s.is_current) || ctx.season?.is_current !== false;
  const top = started && all[0].p > 0 ? all[0] : null;
  // Never more places than there are teams: relegation gives way to promotion in a very small league.
  const nUp = started && current ? Math.min(zone.up, all.length) : 0;
  const nDown = started && current ? Math.min(zone.down, Math.max(0, all.length - nUp - 1)) : 0;
  const ups = new Set(all.slice(0, nUp)), downs = new Set(nDown ? all.slice(-nDown) : []);
  const topPts = top ? top.pts : null;
  const mine = (r) => !!highlightTeamId && r.team.id === highlightTeamId;
  // Places moved since last week (by the position shown, so teams level on everything share one).
  const before = ctx.previousStandings?.(league.id) ?? null;
  const was = new Map((before ?? []).map((r) => [r.team.id, r.pos]));
  const moved = (r) => (was.has(r.team.id) ? was.get(r.team.id) - r.pos : null);
  // Every team gets an arrow once the league has results (level until there is a week to compare with).
  const move = (r) => (started ? placeMove(moved(r) ?? 0) : "");
  const upTitle = `Promotion place${zone.above ? `: up to the ${zone.above.name}` : ""}`, downTitle = `Relegation place${zone.below ? `: down to the ${zone.below.name}` : ""}`;
  // Round 108 (Rich): no P and R chips — a green or red line down the left edge of the row marks the places instead.
  const chip = (r) => (ups.has(r) ? html`<span class="sr-only"> (${upTitle})</span>` : downs.has(r) ? html`<span class="sr-only"> (${downTitle})</span>` : "");
  const last = started && all.length > 1 ? all[all.length - 1] : null;
  const strong = (r) => r === top || downs.has(r) || mine(r);
  const visible = shown ?? all;
  const keys = [
    visible.some((r) => ups.has(r)) ? html`<span><span class="lt-edge up" aria-hidden="true"></span>${nUp > 1 ? `Promotion places (top ${nUp})` : "Promotion place"}${zone.above ? `, up to the ${zone.above.name}` : ""}</span>` : "",
    visible.some((r) => downs.has(r)) ? html`<span><span class="lt-edge down" aria-hidden="true"></span>${nDown > 1 ? `Relegation places (bottom ${nDown})` : "Relegation place"}${zone.below ? `, down to the ${zone.below.name}` : ""}</span>` : "",
    started ? moveKey() : "",
  ].filter(Boolean);
  // Within the promotion places and within the relegation places every other row is a shade lighter, so two
  // teams side by side in the same zone can be told apart (Rich, round 16).
  const upList = [...ups], downList = [...downs];
  // Round 115 (Rich): the relegation places get darker towards the bottom — counted from the last place up.
  const alt = (r) => (ups.has(r) ? upList.indexOf(r) % 2 === 1 : downs.has(r) ? (downList.length - 1 - downList.indexOf(r)) % 2 === 1 : false);
  return {
    // Only the leader is the big green row. The team someone follows (My Snooker, a team's page) keeps its own
    // cream row with a dark edge — the same size as the others.
    highlight: (r) => r === top,
    rowClass: (r) => [r === top ? "lt-top" : "", ups.has(r) ? "lt-up" : "", downs.has(r) ? "lt-down" : "", alt(r) ? "lt-alt" : "", mine(r) && r !== top ? "lt-mine" : "", r === last ? "lt-last" : ""].join(" "),
    strong,
    pos: (r) => html`<span class="lt-pos"><b class="lt-circ">${r.pos}</b>${move(r)}</span>`,
    team: (r) => html`<span class="lt-team">${teamLink(r.team, strong(r))}${chip(r)}</span>`,
    // The highest points total in green; the points of the teams in the relegation places in red.
    pts: (r) => (topPts > 0 && r.pts === topPts ? html`<span class="lt-pts">${r.pts}</span>` : downs.has(r) ? html`<span class="lt-pts down">${r.pts}</span>` : r.pts),
    key: html`${pulledOutNote(ctx, league)}${started && current ? playOffNote(ctx, league, nUp, nDown) : ""}${keys.length ? html`<p class="lt-key">${keys}</p>` : ""}`,
  };
}

export function leagueTablePanel(ctx, league, { limit = Infinity, highlightTeamId, around = 0 } = {}) {
  // around (round 48, the personal home page): just the part of the table round the highlighted team —
  // `around` places above and below it (more below when it is near the top) — with "View full table" underneath.
  const all = ctx.standings(league.id);
  let rows = all.slice(0, limit);
  const at = around && highlightTeamId ? all.findIndex((r) => r.team.id === highlightTeamId) : -1;
  if (at >= 0 && all.length > around * 2 + 1) {
    const size = around * 2 + 1, start = Math.max(0, Math.min(at - around, all.length - size));
    rows = all.slice(start, start + size); limit = size;
  }
  const m = leagueMarks(ctx, league, { highlightTeamId, shown: rows });
  const table = dataTable([
    { label: "Pos", cell: m.pos, cls: "num" },
    { label: "Team", cell: m.team },
    { label: "P", cell: (r) => r.p, cls: "num" },
    { label: "W", cell: (r) => r.w, cls: "num" },
    { label: "L", cell: (r) => r.l, cls: "num" },
    { label: "F", cell: (r) => r.f, cls: "num" },
    { label: "A", cell: (r) => r.a, cls: "num" },
    { label: "Pts", cell: m.pts, cls: "num strong" },
    // Form (Rich, round 25): on the full table, when the page has loaded it (see core/form.js).
    ...(ctx.form && !Number.isFinite(limit) ? [{ label: "Form", cell: (r) => html`<span class="lt-form">${formChipsFn(ctx.form.team(r.team.id))}</span>`, cls: "hide-sm lt-form-cell" }] : []),
  ], rows, { highlight: m.highlight, rowClass: m.rowClass, empty: "No teams in this league yet." });
  return panel(html`${trophy(league, "tiny", { always: false })}${league.name} Table`, html`${table}${m.key}${provisionalNote(ctx, league)}`, {
    foot: Number.isFinite(limit) ? { href: urls.standings(league), label: "View full table" } : null, cls: "lt-panel",
  });
}

export function rankingsPanel(ctx, league, { limit = Infinity, scroll = false } = {}) {
  const rows = ctx.rankings(league.id).slice(0, limit), mv = rankMoves(ctx, league);
  const table = dataTable([
    // Round 111 (Rich: "all the pages inherit the styling of the homepage"): the place in a circle, as on the home page.
    { label: "", cell: (r) => html`<span class="lt-pos"><b class="lt-circ">${r.pos}</b>${mv.move(r)}</span>`, cls: "num" },
    { label: "Player", cell: (r) => playerLink(r.player) },
    ...(Number.isFinite(limit) ? [] : [
      { label: "Team", cell: (r) => teamLink(ctx.team.get(r.player.team_id)), cls: "hide-sm" },
      { label: "Won", cell: (r) => r.won, cls: "num" },
      { label: "Lost", cell: (r) => r.lost, cls: "num" },
      { label: "Break pts", cell: (r) => r.breakPts, cls: "num hide-sm" },
      ...(ctx.form ? [{ label: "Form", cell: (r) => formBadgeFn(ctx.form.player(r.player.id), { trend: true }), cls: "num" }] : []),
    ]),
    { label: "Pts", cell: (r) => topPoints(r, rows[0]), cls: "num strong" },
  ], rows, { highlight: (r) => r === rows[0], empty: "No frames played yet.", phoneLimit: Number.isFinite(limit) ? 0 : 10, more: "players" });
  // Rich, round 44: in the side column the top ten scroll in a short box and the leader stays pinned at the top.
  const body = scroll ? html`<div class="rk-scroll">${noHead(table, limit)}</div>` : noHead(table, limit);
  return panel(`${shortName(league)} Rankings`, html`${body}${rows.length && !scroll ? mv.key : ""}${provisionalNote(ctx, league)}`, { cls: scroll ? "rk-panel" : "",
    foot: Number.isFinite(limit) ? { href: `${urls.standings(league)}#players`, label: "View all players" } : null,
  });
}

export function breaksPanel(ctx, league, { limit = Infinity } = {}) {
  // Short lists sit under the big "Highest Break" box, so they start with the next one down.
  const all = ctx.breaksIn(league.id);
  const rows = Number.isFinite(limit) ? all.slice(1, 1 + limit) : all;
  const table = dataTable([
    { label: "Player", cell: (b) => playerLink(b.player) },
    ...(Number.isFinite(limit) ? [] : [
      { label: "Team", cell: (b) => teamLink(ctx.team.get(b.player?.team_id)), cls: "hide-sm" },
      { label: "Date", cell: (b) => html`<a href="${urls.match(b.fixture)}">${fmtDate(b.fixture.starts_at)}</a>` },
    ]),
    { label: "Break", cell: (b) => (!Number.isFinite(limit) && b === rows[0] ? html`<span class="lt-pts">${b.value}${isProvisional(b.fixture) ? "*" : ""}</span>` : breakTag(b.value, isProvisional(b.fixture))), cls: "num strong" },
  ], rows, { highlight: (b) => !Number.isFinite(limit) && b === rows[0], empty: "No breaks recorded yet.", phoneLimit: Number.isFinite(limit) ? 0 : 10, more: "breaks" });
  return panel(`${shortName(league)} Breaks`, html`${noHead(table, limit)}${provisionalNote(ctx, league)}`, {
    foot: Number.isFinite(limit) && all.length ? { href: `${urls.standings(league)}#breaks`, label: "View all breaks" } : null,
  });
}

/** A break made in the last week gets a pulsing NEW label. */
const NEW_DAYS = 7;
const isRecent = (iso) => iso && Date.now() - Date.parse(iso) < NEW_DAYS * 864e5;

/** Big "highest break" panel. `best` = { value, player, when } or undefined. */
export function topBreakPanel(title, best) {
  const body = best
    ? html`<a class="top-break" href="${best.player ? urls.player(best.player) : "#"}">${avatar(best.player)}<div class="value">${best.value}</div><span></span><div class="who">${best.player?.full_name}</div></a>`
    : html`<div class="top-break">${avatar(null)}<div class="value">0</div><span></span><div class="who">No breaks yet</div></div>`;
  return panel(html`${title}${best && isRecent(best.when) ? html`<span class="new-badge">NEW</span>` : ""}`, body);
}

/**
 * One "Breaks" box (Rich, round 18): the three highest at the top — 1st in the middle, 2nd and 3rd either side —
 * then the next few in a list underneath. `list` = [{ value, player, when }], highest first.
 * Options: limit (how many in all, default 7), more = { href, label } for a link at the bottom.
 */
export function breaksBox(title, list, { limit = 7, more = null } = {}) {
  const top = list.slice(0, 3), rest = list.slice(3, limit);
  const place = ["1st", "2nd", "3rd"];
  const slot = (b, i) => (b ? html`<a class="bk-pod p${i + 1}" href="${b.player ? urls.player(b.player) : "#"}" title="${place[i]}: ${b.player?.full_name ?? ""} ${b.value}">
      <span class="bk-rank">${place[i]}</span>${avatar(b.player)}<b>${b.value}</b><small>${b.player?.full_name ?? ""}</small></a>` : html`<span class="bk-pod empty"></span>`);
  const body = !list.length ? html`<div class="empty">No breaks recorded yet.</div>` : html`
    <div class="bk-podium">${slot(top[1], 1)}${slot(top[0], 0)}${slot(top[2], 2)}</div>
    ${rest.length ? html`<div class="no-head bk-rest">${dataTable([
      { label: "", cell: (b, i) => i + 4, cls: "num" },
      { label: "Player", cell: (b) => playerLink(b.player) },
      { label: "Break", cell: (b) => breakTag(b.value), cls: "num strong" },
    ], rest)}</div>` : ""}`;
  return panel(html`${title}${top[0] && isRecent(top[0].when) ? html`<span class="new-badge">NEW</span>` : ""}`, body, { foot: more, cls: "bk-box" });
}
/** A league's Breaks box, for the side column. */
export const leagueBreaksBox = (ctx, league) => {
  const list = ctx.breaksIn(league.id).map((b) => ({ ...b, when: b.fixture?.starts_at }));
  return breaksBox(`${shortName(league)} Breaks`, list, { more: list.length > 7 ? { href: `${urls.standings(league)}#breaks`, label: "View all breaks" } : null });
};

export function highestBreakPanel(ctx, league) {
  const best = ctx.breaksIn(league.id)[0];
  return topBreakPanel(`${shortName(league)} Highest Break`, best && { ...best, when: best.fixture?.starts_at });
}

// Sidebar widgets hide the grey column-heading row, like the original site.
const noHead = (table, limit) => (Number.isFinite(limit) ? html`<div class="no-head">${table}</div>` : table);

/**
 * Which articles the home page's Latest News box shows (Admin → Site settings):
 * the newest, the newest that aren't in the banner, one category, or hand-picked.
 */
export function latestNews(news, site, bannerIds = []) {
  const mode = site.latest_news_mode ?? "newest";
  const picked = (site.latest_news_ids ?? []).map((id) => news.find((a) => a.id === id)).filter(Boolean);
  const list = mode === "picked" && picked.length ? picked
    : mode === "category" && site.latest_news_category ? news.filter((a) => a.category === site.latest_news_category)
    : mode === "not_banner" ? news.filter((a) => !bannerIds.includes(a.id))
    : news;
  return list.length ? list : news;
}

export const newsMini = (a) => html`<a class="news-mini" href="${urls.article(a)}">${picture(articleThumb(a))}
  <div><strong>${a.title}</strong><small>${a.category} · ${fmtAgo(a.published_at)}</small>${a.excerpt}</div></a>`;

/**
 * The right-hand column. By default it shows every league; pass `leagues`
 * to show only the relevant one(s), and `top` for page-specific panels
 * (e.g. a competition's own highest breaks).
 */
export function sidebar(ctx, news = [], { leagues = ctx.leagues, top = "", count = 1, box = null, breaks = true, rankings = true } = {}) {
  return html`<aside class="sidebar">
    ${top}
    ${sideBox(ctx, news, count, box)}
    ${leagues.map((l) => html`${breaks ? leagueBreaksBox(ctx, l) : ""}${rankings ? rankingsPanel(ctx, l, { limit: 10, scroll: true }) : ""}`)}
  </aside>`;
}

/** Round 77: the Latest Results box on its own (the home page has no side column now). */
export const resultsBox = (ctx, box) => sideBox(ctx, [], 1, box);

/**
 * The box at the top of the side column. What it shows is chosen under
 * Admin → Site settings → "Side column: top box": the latest league results (the standard),
 * competition results, both, the latest news (as it used to be), or nothing.
 * `box` comes from sideBoxData() in core/context.js.
 */
function sideBox(ctx, news, count, box) {
  const site = box?.site ?? {};
  // Round 43: the standard ("results") now shows league AND competition results together — Rich couldn't see the
  // Team Handicap results because the standard was league only. "league" is league only; "both" (older choice) = standard.
  const mode = site.side_box_mode === "both" ? "results" : (site.side_box_mode ?? "results");
  if (mode === "off") return "";
  if (mode === "news") {
    const latest = news.slice(0, Math.max(1, count));
    return html`${panel(site.side_box_title || "Latest News", latest.length ? html`<div>${latest.map(newsMini)}</div>` : "", { color: "blue", href: "/news" })}
      <a class="btn-bar" href="/news">All the news</a>`;
  }
  const league = mode === "cup" ? [] : ctx.fixtures
    .filter((f) => ctx.hasResult(f) && f.status !== "in_progress" && (!site.side_box_league || f.league_id === site.side_box_league))
    .map((f) => { const s = ctx.scoreOf(f); return { fx: f, kind: "league", tag: ctx.league.get(f.league_id)?.name ?? "League", when: f.starts_at, homeTeam: ctx.team.get(f.home_team_id), awayTeam: ctx.team.get(f.away_team_id), home: ctx.team.get(f.home_team_id)?.name, away: ctx.team.get(f.away_team_id)?.name,
      hs: s.home, as: s.away, score: `${s.home} – ${s.away}`, href: urls.match(f), won: s.home > s.away ? "h" : s.away > s.home ? "a" : "" }; });
  const cups = mode === "league" ? [] : (box?.cups ?? []).map((c) => ({ ...c, kind: "cup", tag: c.title }));
  // Rich, round 30: each result says what it was — the league (green tag) or the competition (gold tag, gold edge).
  const tag = (r) => html`<span class="res-tag ${r.kind}">${r.kind === "cup" ? html`<i aria-hidden="true">🏆</i>` : ""}${r.tag}</span>`;
  const chevron = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.7 8.6 12 13.9l5.3-5.3 1.4 1.4-6.7 6.7-6.7-6.7Z"/></svg>`;
  // Rich, round 42: newest date at the top — "should that not show the gold competition results from team handicap at
  // the top (or the newest date)". Results go by the day they were PLAYED, newest first. (Round 38 sorted cup results by
  // when they were typed in, so an older result entered late — e.g. September's Shootout — jumped above newer ones.)
  // A cup result with no date goes by the day it went in. On the same day, the one entered last comes first, so a
  // night's cup results (typed in afterwards) sit above that night's league results.
  const day = (r) => (r.when ? ukDay(r.when) : r.entered ? ukDay(r.entered) : "");
  const stamp = (r) => String(r.entered ?? r.when ?? "");
  const rows = [...league, ...cups].sort((a, b) => day(b).localeCompare(day(a)) || stamp(b).localeCompare(stamp(a)))
    .slice(0, Math.max(1, site.side_box_count || 5));
  const shownDate = (r) => r.when ?? r.entered;
  // Rich, round 23: more visual — emblems and a score pill — and point at (or tap) a result to see more:
  // every frame, the best break, the venue and a link to the full scorecard.
  // Rich, round 24: a press on a result (the ⌄ or anywhere on the row) opens a short summary under it — who won the most
  // frames, the best break, the venue — with a button to the full match statistics. It opens and closes smoothly.
  const more = (r, i) => {
    if (!r.fx) {
      // Round 78 (Neil): competition results get a short summary too — who won, the round, the date.
      const hi = Math.max(Number(r.hs) || 0, Number(r.as) || 0), lo = Math.min(Number(r.hs) || 0, Number(r.as) || 0);
      return html`<div class="res-more" id="res-cup-${r.id ?? i}"><div class="res-more-in">
        <p class="res-facts">${r.winner ? html`<b>${r.winner}</b> won${r.hs != null && r.as != null ? ` ${hi}–${lo}` : ""}` : html`<b>${r.score ?? ""}</b>`}</p>
        <ul class="res-bits">
          <li>${r.title}${r.round ? ` · ${r.round}` : ""}</li>
          ${shownDate(r) ? html`<li>Played ${fmtDate(shownDate(r))}</li>` : ""}
        </ul>
        <a class="btn small res-go" href="${r.href}">View the match →</a></div></div>`;
    }
    const frames = ctx.framesOf(r.fx.id), brk = ctx.breaksOf(r.fx.id).sort((a, b) => b.value - a.value)[0];
    const wins = new Map();
    for (const fr of frames) { const w = frameWinner(fr); if (w) { const id = fr[`${w}_player_id`]; wins.set(id, (wins.get(id) ?? 0) + 1); } }
    const star = [...wins].sort((a, b) => b[1] - a[1])[0];
    const venue = ctx.venue.get(r.fx.venue_id);
    return html`<div class="res-more" id="res-${r.fx.id}"><div class="res-more-in">
      <p class="res-facts">${r.won ? html`<b>${r.won === "h" ? r.home : r.away}</b> won ${Math.max(r.hs, r.as)}–${Math.min(r.hs, r.as)}` : html`<b>Drawn</b> ${r.hs}–${r.as}`}${isProvisional(r.fx) ? html` <em>(waiting for approval)</em>` : ""}</p>
      <ul class="res-bits">
        ${brk ? html`<li>Best break ${breakTag(brk.value, isProvisional(r.fx))} ${ctx.player.get(brk.player_id)?.full_name ?? ""}</li>` : r.fx.conceded ? html`<li>${ctx.team.get(r.fx.conceded.by)?.name} conceded the match</li>` : html`<li>No breaks of 30 or more</li>`}
        ${star && star[1] > 1 ? html`<li>${ctx.player.get(star[0])?.full_name ?? ""} won ${star[1]} frames</li>` : ""}
        ${venue ? html`<li>${venue.name} · ${fmtDate(r.fx.starts_at)}</li>` : ""}
      </ul>
      <a class="btn small res-go" href="${r.href}">View full match statistics →</a></div></div>`;
  };
  // Round 54 (Rich: "the balance isn't quite right"): every result is a small scoreboard — the league or competition and
  // the date on top, then each side on its own line with its badge and its score lined up on the right. The winner is
  // bold with a green score, the loser has a red one (wins green, losses red, all over the site).
  const num = (v) => (v === null || v === undefined || v === "" ? null : v);
  const sideLine = (team, name, score, side, r) => {
    const state = r.won === side ? "won" : r.won ? "lost" : "";
    const shown = num(score) ?? (r.won === side ? "W/O" : "–");
    // A singles or doubles side: the player's picture (two, overlapping, for a pair) instead of initials.
    const people = r.kind === "cup" ? (side === "h" ? r.aPlayers : r.bPlayers) ?? [] : [];
    const pic = people.length
      ? html`<span class="res-av ${people.length > 1 ? "duo" : ""}">${people.slice(0, 2).map((id) => avatar(ctx.player.get(id) ?? { id, full_name: name }, "avatar"))}</span>`
      : badge(team ?? { name });
    return html`<span class="res-line ${state}">${pic}<em>${name}</em><b>${shown}</b></span>`;
  };
  const meta = (r) => html`<span class="res-meta">${tag(r)}<time>${shownDate(r) ? fmtDay(shownDate(r)) : ""}</time></span>`;
  return html`${panel(site.side_box_title || "Latest Results", rows.length
      ? html`<div class="res-list res-sb-list">${rows.map((r, i) => html`<div class="res-card res-sb-card ${r.kind}">
          <button type="button" class="res-sb" data-res-more aria-expanded="false" aria-controls="${r.fx ? `res-${r.fx.id}` : `res-cup-${r.id ?? i}`}">${meta(r)}
            ${r.fx ? html`${sideLine(r.homeTeam, r.home, r.hs, "h", r)}${sideLine(r.awayTeam, r.away, r.as, "a", r)}`
              : html`${sideLine(ctx.team.get(r.aTeam), r.home, r.hs, "h", r)}${sideLine(ctx.team.get(r.bTeam), r.away, r.as, "a", r)}`}
            <span class="res-sum-btn" aria-hidden="true"><span class="rs-open">Short summary</span><span class="rs-close">Hide summary</span>${chevron}</span></button>${more(r, i)}</div>`)}</div>`
      : html`<div class="empty">No results yet.</div>`, { color: "green", href: "/results" })}
    <a class="btn-bar green" href="/results">See all results</a>`;
}

// ── fixtures ──────────────────────────────────────────────────
export function resultText(ctx, fx) {
  if (fx.status === "cancelled") return "–";
  if (fx.status === "void") { const s = ctx.scoreOf(fx); return `${s.home} - ${s.away}`; }
  if (fx.status === "postponed") return "P - P";
  if (ctx.notUpdated?.(fx)) return NOT_UPDATED;
  if (!ctx.hasResult(fx)) return fmtTime(fx.starts_at);
  const s = ctx.scoreOf(fx);
  return `${s.home} - ${s.away}`;
}

/**
 * Full fixtures table used on team pages and in the captain area.
 * `byes` are that team's bye weeks (ctx.byesFor): each shows as a line on its date, with no match behind it.
 */
export function fixturesTable(ctx, fixtures, { actions, byes = [], forTeam = null } = {}) {
  const rows = [...fixtures, ...byes.map((b) => ({ ...b, bye: true, starts_at: `${b.bye_on}T12:00:00Z` }))]
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  // A finished match (not one still being played) has a result to pick out.
  const done = (f) => !f.bye && ctx.hasResult(f) && f.status !== "in_progress";
  /** "won" | "lost" | "drawn" for the team whose list this is. */
  const outcome = (f) => { if (!forTeam || !done(f)) return ""; const s = ctx.scoreOf(f), us = f.home_team_id === forTeam ? s.home : s.away, them = f.home_team_id === forTeam ? s.away : s.home;
    return us > them ? "won" : us < them ? "lost" : "drawn"; };
  // On a phone each match is a small block (see ".fx-list" in style.css): the teams and the score on the first line,
  // the date under them, and any buttons on a line of their own — nothing has to be slid sideways to reach "Enter scorecard".
  return html`<div class="fx-list">${dataTable([
    { label: "Date", cell: (f) => fmtDate(f.starts_at), cls: "fx-date" },
    { label: "Fixtures", cell: (f) => (f.bye ? html`<span class="bye-row">${ctx.team.get(f.team_id)?.name} <b>Bye week</b>${f.out ? html` <small class="muted">(${f.out.name} pulled out)</small>` : ""}</span>`
      : html`<a href="${urls.match(f)}">${ctx.team.get(f.home_team_id)?.name} vs ${ctx.team.get(f.away_team_id)?.name}</a>`), cls: "fx-name" },
    { label: "Results", cell: (f) => (f.bye ? html`<span class="fx-none">–</span>` : ctx.notUpdated?.(f) ? notUpdatedTag() : isOut(f) ? html`${f.status === "void" ? html`<span class="res-score">${resultText(ctx, f)}</span> ` : ""}${matchStatus(f.status)}` : html`<span class="res-score ${done(f) ? "done" : ""}">${resultText(ctx, f)}</span>${f.status === "in_progress" ? html` <span class="live-dot">Live</span>` : liveSoonTag(f)}`), cls: "num fx-res" },
    ...(forTeam ? [{ label: "Won / Lost", cell: (f) => outcomeTag(outcome(f)) || html`<span class="fx-none">–</span>`, cls: "num fx-out" }] : []),
    { label: "League", cell: (f) => ctx.league.get(f.league_id)?.name, cls: "hide-sm" },
    { label: "Season", cell: () => ctx.season?.name, cls: "hide-sm" },
    { label: "Venue", cell: (f) => { const v = ctx.venue.get(f.venue_id); return v ? html`<a href="${urls.venue(v)}">${v.name}</a>` : "–"; }, cls: "hide-sm" },
    actions
      ? { label: "", cell: (f) => (f.bye ? "" : actions(f)), cls: "fx-act" }
      : { label: "Article", cell: (f) => (f.bye || f.status === "cancelled" ? "No match" : html`<a href="${urls.match(f)}">${ctx.hasResult(f) || f.status === "void" ? "Recap" : "Preview"}</a>`), cls: "fx-art" },
    { label: "Postponed", cell: (f) => (f.status === "postponed" ? "Yes" : "-"), cls: "hide-sm" },
  ], rows, { rowClass: (f) => (f.bye ? "is-bye" : isOut(f) ? "is-out" : ""), empty: "No fixtures for this season yet." })}</div>${zoneNote()}`;
}

/** For visitors outside the UK: a small line saying the times are in their own time zone. Nothing for UK visitors. */
export const zoneNote = () => (notUKTime()
  ? html`<p class="zone-note"><span aria-hidden="true">🕒</span> Times are shown in your local time (${zoneName()}).</p>`
  : "");

/** Compact Home / Results / Away table (team history, past meetings). */
export function resultsList(ctx, fixtures, { scoreFn = (f) => resultText(ctx, f) } = {}) {
  return dataTable([
    { label: "Date", cell: (f) => html`<a href="${urls.match(f)}">${fmtDate(f.starts_at)}</a>` },
    { label: "Home", cell: (f) => ctx.team.get(f.home_team_id)?.name, cls: "right" },
    { label: "Results", cell: (f) => scoreFn(f), cls: "num" },
    { label: "Away", cell: (f) => ctx.team.get(f.away_team_id)?.name },
    { label: "Time", cell: (f) => fmtTime(f.starts_at), cls: "num" },
  ], fixtures, { empty: "No previous meetings." });
}

// ── galleries & quotes ────────────────────────────────────────
/** Picture grid; clicking a picture opens it full size (see main.js). */
export const gallery = (urls = []) => (urls?.length
  ? html`<div class="gallery">${urls.map((u, i) => html`<button type="button" class="gallery-item" data-lightbox="${u}" aria-label="Open picture ${i + 1} of ${urls.length}"><img src="${u}" alt="" loading="lazy"></button>`)}</div>`
  : "");

/** The dark CueView block: `qa` is [{ label, answer, long? }]. Used on player pages and news articles. */
export const cueviewSection = (name, qa) => (qa.length ? html`<section class="cueview" id="cueview">
  <div class="cueview-head"><span>CueView</span><h2>${name}</h2></div>
  <div class="cueview-grid">${qa.map((q) => html`<div class="${q.long ? "wide" : ""}"><h4>${q.label}</h4><p>${q.answer}</p></div>`)}</div>
</section>` : "");

export const quoteBox = (text, by) => (text
  ? html`<blockquote class="quote-box"><p>${text}</p>${by ? html`<cite>— ${by}</cite>` : ""}</blockquote>`
  : "");

// ── competition matches ───────────────────────────────────────
/**
 * Everything about one cup match: the competition, the two entrants
 * (worked out from the bracket for later rounds) and their players.
 */
export function cupMatchInfo(compData, match, buildBracket) {
  const c = compData.competitions.find((x) => x.id === match.competition_id);
  const entries = compData.entries.filter((e) => e.competition_id === c?.id);
  const b = buildBracket(entries, compData.matches.filter((m) => m.competition_id === c?.id));
  const bm = b.rounds[match.round - 1]?.[match.slot];
  const entry = (id) => entries.find((e) => e.id === id) ?? null;
  return { c, bracket: b, bm, a: entry(bm?.a), b: entry(bm?.b) };
}

// ── news: the related-news strip, video and share buttons ─────
const WORDS_A_MINUTE = 200;
/** Roughly how long an article takes to read, in whole minutes. */
// Lists carry word_count instead of the text itself (round 32); an article's own page has the text.
export const readTime = (a) => Math.max(1, Math.round((a.body == null && a.word_count != null ? a.word_count
  : String(`${a.excerpt ?? ""} ${a.lead ?? ""} ${a.body ?? ""}`).trim().split(/\s+/).length) / WORDS_A_MINUTE));
/** Every category an article is listed under: its main one first, then any others. */
/** An article's hashtags as a tidy list: "#Victory League, #bethel #Bethel" → ["VictoryLeague", "bethel"] (no #, no repeats). */
export const tagsOf = (a) => { const seen = new Set();
  return String(Array.isArray(a?.tags) ? a.tags.join(" ") : a?.tags ?? "").split(/[\s,;]+/).map((t) => t.replace(/^#+/, "").replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 40))
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())).slice(0, 12); };
export const categoriesOf = (a) => [...new Set([a.category, ...(Array.isArray(a.more_categories) ? a.more_categories : [])].filter(Boolean))];

/**
 * A strip of news that scrolls sideways: picture cards with the headline over the picture.
 * Used for "Related news" under an article and under a competition. The ‹ › buttons are
 * handled once, in main.js (data-ns-move).
 */
export function newsStrip(title, list, { more = "/news" } = {}) {
  if (!list.length) return "";
  return html`<section class="news-strip" aria-label="${title}"><div class="wrap">
    <header><h2>${title}</h2><span class="ns-ctrl"><a href="${more}">All news</a>
      <button type="button" data-ns-move="-1" aria-label="Earlier articles">‹</button><button type="button" data-ns-move="1" aria-label="More articles">›</button></span></header>
    <div class="ns-row">${list.map((a) => html`<a class="ns-card" href="${urls.article(a)}">
      ${a.image_url || a.circle_image_url ? html`<img src="${a.image_url || a.circle_image_url}" alt="" loading="lazy">` : html`<span class="ns-ph" aria-hidden="true"></span>`}
      <span class="ns-text"><strong>${a.title}</strong><small>${a.category} | ${fmtAgo(a.published_at)}</small></span></a>`)}</div>
  </div></section>`;
}

/**
 * A video from the link pasted into an article: YouTube and Vimeo are shown in their own player,
 * anything else that is a video file plays in the browser's. Nothing else is ever put in a frame.
 */
export function videoEmbed(url) {
  const u = String(url ?? "").trim();
  if (!/^https:\/\//i.test(u)) return "";
  const yt = u.match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,20})/i);
  const vm = u.match(/^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{5,12})/i);
  const src = yt ? `https://www.youtube-nocookie.com/embed/${yt[1]}` : vm ? `https://player.vimeo.com/video/${vm[1]}` : "";
  if (src) return html`<div class="video-box"><iframe src="${src}" title="Video" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(u)) return html`<div class="video-box"><video src="${u}" controls preload="metadata" playsinline></video></div>`;
  return html`<p><a class="btn ghost" href="${u}" target="_blank" rel="noopener">Watch the video</a></p>`;
}

const shareIcon = {
  share: "M18 16a3 3 0 0 0-2.2 1l-7-4a3 3 0 0 0 0-2l7-4A3 3 0 1 0 15 5a3 3 0 0 0 .1.7l-7 4a3 3 0 1 0 0 4.6l7 4A3 3 0 1 0 18 16Z",
  link: "M10.6 13.4a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7l-1.1 1.1 1.4 1.4 1.1-1.1a2 2 0 0 1 2.9 2.9l-3.5 3.5a2 2 0 0 1-2.9 0Zm2.8-2.8a4 4 0 0 0-5.7 0l-3.5 3.5a4 4 0 0 0 5.7 5.7l1.1-1.1-1.4-1.4-1.1 1.1a2 2 0 0 1-2.9-2.9l3.5-3.5a2 2 0 0 1 2.9 0Z",
  whatsapp: "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 2a8 8 0 1 1-4.1 14.9l-.4-.2-2.6.7.7-2.6-.2-.4A8 8 0 0 1 12 4Zm-3.1 3.8c-.3 0-.6.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.1.2 2 3.1 4.9 4.3 2.4 1 2.9.8 3.4.7.5 0 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4-.1-.1-.3-.2-.6-.4l-1.9-.9c-.3-.1-.5-.1-.7.2l-.9 1.1c-.2.2-.3.2-.6.1a7 7 0 0 1-3.4-3c-.3-.4.3-.4.7-1.3.1-.2 0-.4 0-.5l-.9-2.1c-.2-.5-.4-.5-.6-.5Z",
  facebook: "M14 8V6.5c0-.8.2-1.2 1.3-1.2H17V2.2c-.3 0-1.3-.2-2.4-.2-2.4 0-4.1 1.5-4.1 4.2V8H8v3.2h2.5V22H14V11.2h2.7l.4-3.2Z",
  x: "M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L2 3h6.4l4.4 5.8Zm-1.1 16.2h1.7L7.4 4.7H5.6Z",
  email: "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm1.8 2 7.2 5.4L19.2 7Zm15.2 1.6-8 6-8-6V17h16Z",
};
/**
 * Share buttons for a page: the phone's own share sheet (where there is one), copy the link,
 * WhatsApp, Facebook, X and email. Presses are handled once, in main.js (data-share).
 */
export function shareBar(title, path) {
  // Round 76 (Neil): WhatsApp as a line drawing (the phone in a speech bubble), drawn in the site's own colours like the rest.
  const wa = html`<svg class="stroke-ico" viewBox="0 0 256 256" aria-hidden="true"><path d="M72,104a32,32,0,0,1,32-32l16,32-12.32,18.47a48.19,48.19,0,0,0,25.85,25.85L152,136l32,16a32,32,0,0,1-32,32A80,80,0,0,1,72,104Z"/><path d="M79.93,211.11a96,96,0,1,0-35-35h0L32.42,213.46a8,8,0,0,0,10.12,10.12l37.39-12.47Z"/></svg>`;
  const btn = (kind, label) => html`<button type="button" class="share-btn ${kind}" data-share="${kind}" data-share-title="${title}" data-share-path="${path}" aria-label="${label}" title="${label}">
    ${kind === "whatsapp" ? wa : kind === "share" ? sharePageIcon : html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${shareIcon[kind]}"/></svg>`}</button>`;
  return html`<div class="share-bar"><span>Share</span>${btn("share", "Share this")}${btn("link", "Copy the link")}${btn("whatsapp", "Share on WhatsApp")}${btn("facebook", "Share on Facebook")}${btn("x", "Share on X")}${btn("email", "Send by email")}</div>`;
}
