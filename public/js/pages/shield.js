// The story of a league's weekly shield over one season: who holds it now,
// who has won it most, and every match it was played for.
// (Who holds it is worked out from the results by shieldHolder() in core/rules.js.)
import { html, mount, fmtDate, fmtLongDate } from "../core/dom.js";
import { seasonContext } from "../core/context.js";
import { shieldTable, matchScore } from "../core/rules.js";
import { breadcrumb, panel, dataTable, teamLink, badge, seasonPicker, shortName, urls, shieldPicture, seasonTitle } from "../core/components.js";
import { setTitle, adminEdit, sideContext } from "../core/router.js";
import notFound from "./not-found.js";

export default async function shield(view, { params, query }) {
  const ctx = await seasonContext(query.get("season"));
  const league = ctx.leagues.find((l) => l.slug === params.slug);
  if (!league) return notFound(view);
  const name = league.shield_name || `${league.name} Runabout Shield`;
  setTitle(`${name} ${ctx.season?.name ?? ""}`);
  adminEdit("leagues", league.id);
  sideContext({ league });

  const shield = ctx.shield(league), { holderId, since, given, passed, defences, history } = shield;
  const holder = ctx.team.get(holderId), first = ctx.team.get(league.shield_team_id);
  const table = shieldTable(shield);
  const matches = history.filter((h) => h.fixture), changes = history.filter((h) => !h.defended).length;
  // Round 136: how a team pulling out has moved the shield, in words.
  const outs = ctx.outOf(league.id);
  const other = (h) => ctx.team.get([h.fixture.home_team_id, h.fixture.away_team_id].find((id) => id !== h.from));
  const score = (fx) => { const s = matchScore(ctx.framesByFixture.get(fx.id)); return `${s.home} - ${s.away}`; };

  mount(view, html`<div class="wrap stack">
    <div>${breadcrumb([["Home", "/"], ["Our League", "/league"], [league.name, urls.standings(league)], [name]])}
      <div class="title-plain">${seasonTitle(name, ctx.season)}${seasonPicker(ctx)}</div></div>

    ${!league.shield_team_id ? html`<div class="notice">This league's shield hasn't been set up yet. The league admin chooses who holds it at the start of the season under Admin → Leagues.</div>` : html`
    <div class="shield-now">
      ${shieldPicture(league)}
      <small>${ctx.season?.is_current === false ? "Holders at the end of the season" : "Current holders"}</small>
      ${holder ? html`<a class="shield-team" href="${urls.team(holder)}">${badge(holder)}<strong>${holder.name}</strong></a>` : html`<strong>–</strong>`}
      <span>${!holderId ? "The league is choosing who holds it next" : since ? `Won it on ${fmtDate(since.starts_at)}` : passed ? `It passed to them on ${fmtDate(given)}, when the holders called a match off` : given ? `Given it by the league on ${fmtDate(given)}` : "Holders since the start of the season"}${defences ? ` · defended it ${defences} time${defences > 1 ? "s" : ""} since` : ""}</span>
    </div>
    <div class="stats">
      <div class="stat"><b>${matches.length}</b>Shield matches</div>
      <div class="stat"><b>${changes}</b>Times it changed hands</div>
      <div class="stat"><b>${new Set([league.shield_team_id, ...history.filter((h) => !h.defended && h.to).map((h) => h.to)]).size}</b>Teams that have held it</div>
      <div class="stat"><b class="words">${table[0]?.wins ? ctx.team.get(table[0].teamId)?.name ?? "–" : "–"}</b>Most shield wins${table[0]?.wins ? ` (${table[0].wins})` : ""}</div>
    </div>

    ${panel("Who has won it most", dataTable([
      { label: "", cell: (r, i) => i + 1, cls: "num" },
      { label: "Team", cell: (r) => teamLink(ctx.team.get(r.teamId), r.teamId === holderId) },
      { label: "Shield wins", cell: (r) => r.wins, cls: "num strong" },
      { label: "Won the shield", cell: (r) => r.won, cls: "num" },
      { label: "Defended it", cell: (r) => r.defended, cls: "num" },
      { label: "Lost it", cell: (r) => r.lost, cls: "num hide-sm" },
      { label: "Failed challenges", cell: (r) => r.tried, cls: "num hide-sm" },
    ], table, { highlight: (r) => r.teamId === holderId, empty: "No shield matches have been played yet this season." }))}
    <p class="table-note" style="background:none;padding:0">A shield win is any shield match a team won — taking it from the holders, or defending it. The current holders are highlighted.</p>

    ${panel("Where the shield has been", html`<ol class="shield-trail">
      <li class="start"><span class="when">Start of season</span><div><b>${first?.name ?? "–"}</b> begin the season as holders.</div></li>
      ${history.map((h) => { if (h.calledOff) return html`<li class="moved"><span class="when">${fmtDate(h.given)}</span><div><b>${ctx.team.get(h.from)?.name}</b> called off <a href="${urls.match(h.calledOff)}">their match with ${ctx.team.get(h.to)?.name}</a> while holding the shield.
          <p>It passed to <b>${ctx.team.get(h.to)?.name}</b>.</p></div></li>`;
        if (!h.fixture) return html`<li class="moved"><span class="when">${fmtDate(h.given)}</span><div><b>${ctx.team.get(h.from)?.name}</b> pulled out of the league while holding the shield.
          <p>${h.to ? html`The league gave it to <b>${ctx.team.get(h.to)?.name}</b>.` : "The league is choosing who holds it next."}</p></div></li>`;
        const from = ctx.team.get(h.from), ch = other(h), to = ctx.team.get(h.to);
        return html`<li class="${h.defended ? "kept" : "moved"}"><span class="when">${fmtDate(h.fixture.starts_at)}</span>
          <div><a href="${urls.match(h.fixture)}">${ctx.team.get(h.fixture.home_team_id)?.name} <b>${score(h.fixture)}</b> ${ctx.team.get(h.fixture.away_team_id)?.name}</a>
            <span class="status ${h.defended ? "approved" : "in_progress"}">${h.defended ? "Defended" : "Changed hands"}</span>
            <p>${h.defended ? html`<b>${from?.name}</b> kept the shield against ${ch?.name}.` : html`<b>${to?.name}</b> took the shield from ${from?.name}.`}</p></div></li>`; })}
      ${history.length ? "" : html`<li class="none"><span class="when"></span><div class="muted">No shield matches played yet — the holders defend it every time they play.</div></li>`}
    </ol>`)}
    ${outs.map((x) => { const m = shield.moves.find((y) => y.id === x.id);
      return html`<p class="muted">${x.team.name} pulled out of the league on ${fmtLongDate(x.at)}, so their matches no longer count.${m?.how === "returned" ? ` They held the shield at the time, so it went back to ${ctx.team.get(m.to)?.name}, the team they took it from.` : ""}</p>`; })}
    <p class="muted">How it works: whoever holds the shield defends it in every league match they play. If they lose, the winners take it and defend it in their next match. If the holders call a match off, the shield passes to their opponents.</p>`}
  </div>`);
}
