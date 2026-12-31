// /results — every result of the season, newest first: league matches and competition
// matches together, grouped by the day they were played. The side column's
// "Latest Results" box links here.
import { html, mount, $, fmtDate, ukDay } from "../core/dom.js";
import { seasonContext, cupResults } from "../core/context.js";
import { breadcrumb, panel, seasonPicker, urls, shortName, seasonTitle } from "../core/components.js";
import { setTitle, adminEdit } from "../core/router.js";

const PER_PAGE = 12;   // match days shown before "Show earlier results"

// Round 73 (Rich): names in black; the scores themselves coloured — green for the winner, red for the loser.
function scoreBox(r) {
  const parts = String(r.score ?? "").split(/\s*[–-]\s*/);
  if (parts.length !== 2 || parts.some((x) => !/^\d+$/.test(x))) return html`<b class="rs-one">${r.score}</b>`;
  const cls = (side) => (!r.won ? "" : r.won === side ? "w" : "l");
  return html`<b class="rs"><i class="${cls("h")}">${parts[0]}</i><i class="${cls("a")}">${parts[1]}</i></b>`;
}

export default async function results(view, { query }) {
  const [ctx, cups] = await Promise.all([seasonContext(query.get("season")), cupResults().catch(() => [])]);
  setTitle(`Results ${ctx.season?.name ?? ""}`);
  adminEdit("results", null, { label: "Results to approve" });
  const current = ctx.seasons.find((s) => s.is_current) ?? ctx.seasons.at(-1);
  const which = query.get("show") ?? "";            // "" = everything, a league id, or "cups"
  let shown = PER_PAGE;

  // Round 136: results of a team that has pulled out stay in the list, marked — they don't count any more.
  const league = [...ctx.fixtures.filter((f) => ctx.hasResult(f) && f.status !== "in_progress"), ...ctx.outFixtures.filter((f) => f.status === "void")].map((f) => {
    const s = ctx.scoreOf(f);
    return { when: f.starts_at, group: f.league_id, title: shortName(ctx.league.get(f.league_id) ?? { name: "League" }),
      home: ctx.team.get(f.home_team_id)?.name, away: ctx.team.get(f.away_team_id)?.name, score: `${s.home} – ${s.away}`,
      href: urls.match(f), won: s.home > s.away ? "h" : s.away > s.home ? "a" : "", out: !!f.out };
  });
  const comp = cups.filter((c) => (c.season_id ?? current?.id) === ctx.season?.id).map((c) => ({ ...c, group: "cups" }));
  const all = [...league, ...comp].filter((r) => !which || r.group === which)
    .sort((a, b) => String(b.when ?? "").localeCompare(String(a.when ?? "")));
  // One block per match day.
  const days = new Map();
  for (const r of all) { const d = r.when ? ukDay(r.when) : "undated"; (days.get(d) ?? days.set(d, []).get(d)).push(r); }
  const link = (v) => `/results?${new URLSearchParams({ ...(query.get("season") ? { season: query.get("season") } : {}), ...(v ? { show: v } : {}) })}`;

  const draw = () => mount(view, html`<div class="wrap stack">
    <div>${breadcrumb([["Home", "/"], ["Fixtures", "/fixtures"], ["Results"]])}
      <div class="title-plain">${seasonTitle("Results", ctx.season)}${seasonPicker(ctx)}</div>
      <div class="chips chips--line" data-line>
        <a class="tag-link ${which ? "" : "on"}" href="${link("")}">All results</a>
        ${ctx.leagues.map((l) => html`<a class="tag-link ${which === l.id ? "on" : ""}" href="${link(l.id)}">${l.name}</a>`)}
        ${comp.length || which === "cups" ? html`<a class="tag-link ${which === "cups" ? "on" : ""}" href="${link("cups")}">Competitions</a>` : ""}
      </div></div>
    ${days.size ? [...days].slice(0, shown).map(([day, rows]) => panel(day === "undated" ? "Date not set" : fmtDate(day), html`<div class="res-list wide">
      ${rows.map((r) => html`<a class="res-mini ${r.out ? "is-out" : ""}" href="${r.href}"><small>${r.title}${r.out ? " · doesn't count" : ""}</small>
        <span class="${r.won === "h" ? "won" : r.won ? "lost" : ""}">${r.home}</span>${scoreBox(r)}<span class="${r.won === "a" ? "won" : r.won ? "lost" : ""}">${r.away}</span></a>`)}</div>`))
      : html`<div class="empty box">No results yet${which ? " for this choice" : ""}.</div>`}
    ${days.size > shown ? html`<button type="button" class="btn ghost" data-more style="align-self:center">Show earlier results (${days.size - shown} more match day${days.size - shown > 1 ? "s" : ""})</button>` : ""}
    <div class="btn-row res-more"><a class="btn secondary" href="/fixtures${query.get("season") ? `?season=${query.get("season")}` : ""}">Fixtures by team</a><a class="btn ghost" href="/calendar">Calendar</a></div>
  </div>`);
  // Round 135 (Rich): the choices in one line that slides, fading out on the right until its end is reached.
  const fade = () => { const el = $("[data-line]", view); el?.classList.toggle("at-end", el.scrollLeft + el.clientWidth >= el.scrollWidth - 4); };
  const line = () => {
    const el = $("[data-line]", view), on = $(".on", el);
    if (on) el.scrollLeft = on.offsetLeft - el.offsetLeft - 16;      // the chosen one in view
    el.addEventListener("scroll", fade, { passive: true });
    fade();
  };
  draw(); line();
  window.addEventListener("resize", fade);

  const more = (e) => { if (e.target.matches("[data-more]")) { shown += PER_PAGE; const x = $("[data-line]", view).scrollLeft; draw(); line(); $("[data-line]", view).scrollLeft = x; } };
  view.addEventListener("click", more);
  return () => { view.removeEventListener("click", more); window.removeEventListener("resize", fade); };
}
