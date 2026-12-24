import { html, mount, fmtDate, fmtTime, paragraphs, cssUrl, ukDay } from "../core/dom.js";
import { seasonContext, sideBoxData } from "../core/context.js";
import { articles, fullArticle, isLive, articleStatus, mediaMeta } from "../core/api.js";
import { getUser, isMaster, canManage } from "../core/auth.js";
import { addDays } from "../core/schedule.js";
import { breadcrumb, panel, dataTable, quoteBox, playerLink, teamLink, leagueTablePanel, urls, cueviewSection, gallery, newsStrip, videoEmbed, shareButton, readTime, categoriesOf, tagsOf, breakTag } from "../core/components.js";
import { SITE } from "../config.js";
import { articleCueview } from "../core/cueview.js";
import { setTitle, adminEdit } from "../core/router.js";
import { profileTabs, wireProfile } from "../core/profile.js";
import notFound from "./not-found.js";

// Round 116 — Preview: Admin → News → "Preview" keeps the form as it stands (saved or not) in this browser and opens
// /news/<address>?preview=1. Only someone logged in with the News part of the dashboard is shown it; nothing is saved.
export const PREVIEW_KEY = "sbds-article-preview";
function previewDraft(slug) {
  try { const d = JSON.parse(localStorage.getItem(PREVIEW_KEY) || "null");
    return d && d.row && (d.row.slug === slug || slug === "preview") && Date.now() - d.at < 6 * 3600e3 ? d.row : null; } catch { return null; }
}

export default async function article(view, { params, query }) {
  const [ctx, news, box] = await Promise.all([seasonContext(), articles(), sideBoxData()]);
  // The list has no long text (round 32); this page fetches the article in full.
  const whole = await fullArticle(params.slug).catch(() => null);
  let a = news.find((x) => x.slug === params.slug) && whole ? whole : null, preview = false, unsaved = false;
  // Not on the website yet: the Master Admin (approving it), the News & website officers and its writer can still read it.
  if (!a) {
    const user = await getUser();
    const hidden = user && whole && !isLive(whole) ? whole : null;
    if (hidden && (isMaster(user) || canManage(user, "website") || (hidden.created_by && hidden.created_by === user.id))) { a = hidden; preview = true; }
  }
  // The dashboard's Preview button: the form as it stands, laid over the saved article (or on its own for a new one).
  if (query?.get("preview")) {
    const user = await getUser(), draft = previewDraft(params.slug);
    if (draft && user && (isMaster(user) || canManage(user, "website") || canManage(user, "news"))) { a = { ...(a ?? whole ?? {}), ...draft }; preview = true; unsaved = true; }
  }
  if (!a) return notFound(view);
  setTitle(a.title);
  adminEdit("articles", a.id);
  view.classList.add("flush");
  const league = ctx.league.get(a.league_id);

  // The week the round-up covers: the 7 days ending on week_ending (or the article date).
  const weekEnd = (a.week_ending || a.published_at || "").slice(0, 10);
  const weekStart = weekEnd ? addDays(weekEnd, -6) : null;
  const inWeek = (iso) => weekStart && ukDay(iso) >= weekStart && ukDay(iso) <= weekEnd;
  // The weekly tables: for the league chosen, or for every league when none is (Rich, round 21: "all leagues").
  // Round 53 (Rich: "show both leagues"): no league chosen = both, whether or not a week-ending date was filled in.
  const wantsTables = !!(a.show_breaks || a.show_results || a.show_standings);
  const roundLeagues = league ? [league] : wantsTables ? ctx.leagues : [];
  const many = roundLeagues.length > 1;
  // Match night photos the home captains added to that week's matches (the round-up's league, or every league).
  const isRoundup = league || a.week_ending || wantsTables;
  const photoMatches = isRoundup && a.show_photos !== false
    ? (league ? ctx.fixturesIn(league.id) : ctx.fixtures).filter((f) => inWeek(f.starts_at) && f.gallery?.length) : [];

  // Related: the same competition first, then anything sharing a category, newest first.
  const shares = (x) => categoriesOf(x).some((c) => categoriesOf(a).includes(c));
  const related = [...news.filter((x) => x.id !== a.id && a.competition_id && x.competition_id === a.competition_id),
    ...news.filter((x) => x.id !== a.id && !(a.competition_id && x.competition_id === a.competition_id) && shares(x))].slice(0, 10);
  const author = a.author || box?.site?.news_author || SITE.name;
  const longDate = new Date(`${String(a.published_at).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const video = videoEmbed(a.video_url);

  // Round 118: the caption typed for the main picture in the image library (Admin → Image library → Details).
  const picMeta = a.image_url ? (await mediaMeta([a.image_url]))[a.image_url] : null;
  // Round 131 (Rich: "a lot of scrolling to do on this page to see anything"): the extras under the article, each kind in
  // one place — every league's breaks together, then the results, then the tables — so the mini menu can jump to each.
  // A league with nothing that week is left out; if none has anything, one line says so.
  const weekFixtures = (lg) => ctx.fixturesIn(lg.id).filter((f) => inWeek(f.starts_at) && ctx.hasResult(f));
  const weekBreaks = (lg) => ctx.breaksIn(lg.id).filter((b) => b.fixture && inWeek(b.fixture.starts_at));
  const perLeague = (title, rowsOf, draw, none) => { const some = roundLeagues.map((lg) => [lg, rowsOf(lg)]).filter(([, rows]) => rows.length);
    return some.length ? some.map(([lg, rows]) => draw(lg, rows)) : panel(title, html`<div class="empty">${none}</div>`); };
  const cueQs = articleCueview(a).filter((q) => q.key !== "hand");
  const extras = [
    cueQs.length ? ["cueview-part", "CueView", cueviewSection(a.cueview_name || a.title, cueQs)] : null,
    a.show_breaks && roundLeagues.length ? ["breaks", "Breaks", perLeague("Top breaks of the week", weekBreaks, (lg, rows) => panel(`Top breaks of the week — ${lg.name}`, dataTable([
      { label: "Player", cell: (b) => playerLink(b.player) },
      { label: "Team", cell: (b) => teamLink(ctx.team.get(b.player?.team_id)), cls: "hide-sm" },
      { label: "Date", cell: (b) => html`<a href="${urls.match(b.fixture)}">${fmtDate(b.fixture.starts_at)}</a>` },
      { label: "Break", cell: (b) => breakTag(b.value), cls: "num strong" },
    ], rows.slice(0, 10))), "No breaks of 30 or more recorded that week.")] : null,
    a.show_results && roundLeagues.length ? ["results", "Results", perLeague("Team results", weekFixtures, (lg, rows) => panel(`Team results${many ? ` — ${lg.name}` : ""} — week ending ${fmtDate(weekEnd)}`, dataTable([
      { label: "Home", cell: (f) => teamLink(ctx.team.get(f.home_team_id)) },
      { label: "Score", cell: (f) => { const sc = ctx.scoreOf(f); return html`<a class="res-score done" href="${urls.match(f)}">${sc.home} - ${sc.away}</a>`; }, cls: "num" },
      { label: "Away", cell: (f) => teamLink(ctx.team.get(f.away_team_id)) },
    ], rows)), `No results in the week ending ${fmtDate(weekEnd)}.`)] : null,
    a.show_standings && roundLeagues.length ? ["tables", many ? "Tables" : "Table", roundLeagues.map((lg) => leagueTablePanel(ctx, lg))] : null,
    photoMatches.length ? ["photos", "Photos", html`<div class="mn-week"><h3>Match night photos</h3>
      ${photoMatches.map((f) => html`<div class="mn-match"><a href="${urls.match(f)}">${ctx.team.get(f.home_team_id)?.name} v ${ctx.team.get(f.away_team_id)?.name}</a>${gallery(f.gallery)}</div>`)}</div>`] : null,
  ].filter(Boolean);
  mount(view, html`
    ${preview ? html`<div class="notice art-preview art-preview--${unsaved ? "unsaved" : articleStatus(a)}">${unsaved ? html`<b>Preview.</b> This is how the article will look with the changes in the form — they are not saved yet. Go back to the dashboard tab and press Save to keep them.`
      : articleStatus(a) === "scheduled" ? html`<b>Scheduled.</b> This article goes on the website by itself on ${fmtDate(a.publish_at)} at ${fmtTime(a.publish_at)}. Until then only the league's officers can see this page.`
      : html`<b>${a.awaiting_approval ? "Waiting for the Master Admin's approval." : "Draft."}</b> This article is not on the website yet. Only you can see this page.`}</div>` : ""}
    <header class="art-hero art-focus-${["top", "bottom"].includes(a.image_focus) ? a.image_focus : "center"}" style="${a.image_url ? `--art-img:${cssUrl(a.image_url)}` : ""}">
      <div class="wrap">
        ${breadcrumb([["Home", "/"], ["News", "/news"], [a.title]])}
        <div class="art-cats">${categoriesOf(a).map((c) => html`<a href="/news?category=${encodeURIComponent(c)}">${c}</a>`)}</div>
        <h1>${a.title}</h1>
      </div>
    </header>
    ${picMeta?.caption ? html`<p class="art-caption wrap">${picMeta.caption}</p>` : ""}
    <div class="wrap art-wrap">
      <div class="art-bar">
        <p class="art-by"><span>By: <b>${author}</b></span><span>Date: <b><time datetime="${String(a.published_at).slice(0, 10)}">${longDate}</time></b></span><span>${readTime(a)} min read</span></p>
      </div>
      ${/* Round 131 (Rich: "news articles should have a mini menu"): it stays under the menu bar as the page scrolls. */ ""}
      ${extras.length || related.length ? profileTabs([["Article", "#article"], ...extras.map(([id, label]) => [label, `#${id}`]), related.length ? ["Related news", "#related"] : null]) : ""}
      <article class="art-body" id="article">
        ${a.lead ? html`<p class="lead">${a.lead}</p>` : ""}
        ${bodyWithQuote(a, video)}
      </article>
      <div class="stack art-extra">
        ${extras.map(([id, , body]) => html`<section class="stack art-part" id="${id}">${body}</section>`)}
        ${tagsOf(a).length ? html`<ul class="art-tags" aria-label="Hashtags">${tagsOf(a).map((t) => html`<li><a href="/news?tag=${encodeURIComponent(t)}">#${t}</a></li>`)}</ul>` : ""}
        <div class="art-foot">${shareButton}<a class="btn ghost" href="/news">More news</a></div>
      </div>
    </div>
    <div id="related">${newsStrip("Related news", related)}</div>`);
  wireProfile(view);
  // The mini menu marks the part being read.
  const links = [...view.querySelectorAll(".art-wrap > .pp-tabs a")], parts = links.map((l) => view.querySelector(l.getAttribute("href")));
  if (!links.length) return;
  const mark = () => {
    const line = (links[0].parentElement.getBoundingClientRect().bottom || 0) + 60;
    let at = 0; parts.forEach((p, i) => { if (p && p.getBoundingClientRect().top <= line) at = i; });
    links.forEach((l, i) => { l.classList.toggle("is-on", i === at); if (i === at) l.setAttribute("aria-current", "true"); else l.removeAttribute("aria-current"); });
  };
  mark();
  addEventListener("scroll", mark, { passive: true });
  return () => removeEventListener("scroll", mark);
}

/**
 * Article text with the quote box where "[quote]" is typed (or after the first paragraph),
 * and the video where "[video]" is typed (or above the text).
 */
function bodyWithQuote(a, video = "") {
  const parts = String(a.body || a.excerpt || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const quote = quoteBox(a.quote_text, a.quote_author);
  let at = parts.findIndex((p) => p.toLowerCase() === "[quote]");
  if (at >= 0) parts.splice(at, 1); else at = Math.min(1, parts.length);
  const placed = parts.some((p) => p.toLowerCase() === "[video]");
  // Each stretch of text between the markers is ordinary paragraphs.
  const text = (list) => { const out = []; let run = [];
    for (const p of list) { if (p.toLowerCase() === "[video]") { out.push(paragraphs(run.join("\n\n")), video); run = []; } else run.push(p); }
    out.push(paragraphs(run.join("\n\n")));
    return out; };
  return html`${placed ? "" : video}${text(parts.slice(0, at))}${quote}${text(parts.slice(at))}`;
}
