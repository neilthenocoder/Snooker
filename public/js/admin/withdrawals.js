// ─────────────────────────────────────────────────────────────
//  Admin → League → Team pulls out (round 136).
//  Rich: "if a team pulls out we need to have a way of automatically adjusting the points".
//  Pick the team and the day, choose what happens to their results, and see the table before and after. Nothing is
//  saved until the button is pressed, nothing is deleted, and "Put the team back" undoes all of it.
//  The points are worked out by leagueTable() in core/rules.js; the matches they had left are cancelled by
//  withdraw_team() in supabase/schema.sql.
// ─────────────────────────────────────────────────────────────
import { html, mount, toast, confirmBox, todayUK, ukDay, fmtDate } from "../core/dom.js";
import { withdrawTeam, reinstateTeam } from "../core/api.js";
import { seasonContext } from "../core/context.js";
import { leagueTable, matchesLeft, shieldHolder, isCounted } from "../core/rules.js";
import { panel, dataTable, withdrawnText } from "../core/components.js";
import { friendly } from "./crud.js";

const matches = (n) => `${n} ${n === 1 ? "match" : "matches"}`;

export async function withdrawalsPage(el) {
  let ctx = await seasonContext();
  const pick = { team: "", on: todayUK(), results: "void", points: 0, keepPlayers: true, shieldTo: "" };

  /** What would happen, worked out with the same rules as the website. */
  const plan = () => {
    const team = ctx.team.get(pick.team); if (!team || !pick.on) return null;
    const league = ctx.leagues.find((l) => ctx.fixturesFor(team.id).some((f) => f.league_id === l.id)); if (!league) return null;
    const mine = ctx.fixturesFor(team.id), left = matchesLeft(team.id, pick.on, mine, ctx.framesByFixture, ukDay), played = mine.filter((f) => isCounted(f) && ctx.framesByFixture.get(f.id)?.length);
    const gone = new Set(left.map((f) => f.id)), missed = {};
    for (const f of left) { const o = f.home_team_id === team.id ? f.away_team_id : f.home_team_id; missed[o] = (missed[o] ?? 0) + 1; }
    const w = { team_id: team.id, withdrawn_on: pick.on, results: pick.results, points_each: pick.results === "keep" ? pick.points : 0, missed };
    const before = ctx.standings(league.id), after = leagueTable(ctx.teamsIn(league.id), ctx.fixturesIn(league.id).filter((f) => !gone.has(f.id)), ctx.framesByFixture, [...ctx.withdrawalsIn(league.id), w]);
    return { team, league, left, played, before, after, live: mine.some((f) => f.status === "in_progress"), holds: shieldHolder(league, ctx.fixtures, ctx.framesByFixture).holderId === team.id, w };
  };

  const table = (rows, was) => dataTable([
    { label: "Pos", cell: (r) => r.pos, cls: "num" },
    { label: "Team", cell: (r) => (r.team.id === pick.team ? html`<b>${r.name}</b>` : r.name) },
    { label: "P", cell: (r) => r.p, cls: "num" },
    { label: "Pts", cell: (r) => { const d = was ? r.pts - (was.get(r.team.id) ?? 0) : 0; return html`<b>${r.pts}</b>${d ? html` <small class="muted">(${d > 0 ? "+" : "−"}${Math.abs(d)})</small>` : ""}`; }, cls: "num" },
  ], rows, { empty: "No teams." });

  const preview = () => {
    const box = el.querySelector("[data-plan]"), p = plan();
    if (!p) return mount(box, html`<p class="muted">Pick a team to see what would change.</p>`);
    mount(box, html`<div class="stack">
      <div class="notice"><b>${p.team.name}</b> have played ${matches(p.played.length)} and have ${p.left.length} left. ${p.left.length ? `Those ${p.left.length} would be cancelled, and the other teams get a bye week on those dates.` : ""}
        ${pick.results === "void" ? `The ${p.played.length} already played would stop counting for every team.` : "The results already played would still count."}</div>
      ${p.live ? html`<div class="notice error">They have a match being played now. Finish its scorecard first.</div>` : ""}
      ${p.holds ? html`<label class="field"><span>They hold the shield. Who takes it?</span><select name="shieldTo" required><option value="">Choose a team</option>${ctx.teamsIn(p.league.id).filter((t) => t.id !== p.team.id && !ctx.withdrawalOf(t.id)).map((t) => html`<option value="${t.id}" ${pick.shieldTo === t.id ? "selected" : ""}>${t.name}</option>`)}</select></label>` : ""}
      <div class="wd-tables">${panel(`${p.league.name} now`, table(p.before))}${panel("After", table(p.after, new Map(p.before.map((r) => [r.team.id, r.pts]))))}</div>
      <div class="btn-row form-actions"><button type="button" class="btn" data-go ${p.live || (p.holds && !pick.shieldTo) ? "disabled" : ""}>Take ${p.team.name} out of the league</button></div></div>`);
  };

  const draw = () => {
    const out = ctx.leagues.flatMap((l) => ctx.withdrawalsIn(l.id)), groups = ctx.leagues.map((l) => ({ l, teams: ctx.teamsIn(l.id).filter((t) => !ctx.withdrawalOf(t.id) && ctx.fixturesFor(t.id).length).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.teams.length);
    const radio = (name, value, now, label, help) => html`<label class="wd-choice"><input type="radio" name="${name}" value="${value}" ${now === value ? "checked" : ""}><span><b>${label}</b><small class="muted">${help}</small></span></label>`;
    mount(el, html`<div class="stack">
      ${out.length ? panel("Pulled out this season", html`<div class="stack wd-pad">${out.map((w) => html`<div class="wd-out"><div><p>${withdrawnText(ctx, w)}</p></div><button type="button" class="btn small ghost" data-back="${w.team_id}">Put the team back</button></div>`)}</div>`) : ""}
      ${panel("Take a team out", html`<form class="form stack" data-form>
        <div class="grid-2"><label class="field"><span>Team</span><select name="team"><option value="">Choose a team</option>${groups.map((g) => html`<optgroup label="${g.l.name}">${g.teams.map((t) => html`<option value="${t.id}" ${pick.team === t.id ? "selected" : ""}>${t.name}</option>`)}</optgroup>`)}</select></label>
          <label class="field"><span>The day they pulled out</span><input type="date" name="on" value="${pick.on}" required></label></div>
        <fieldset class="wd-set"><legend>What happens to the results they have already played?</legend>
          ${radio("results", "void", pick.results, "Wipe them", "Nobody keeps points from playing this team, so every other team is on level terms. Many leagues do this.")}
          ${radio("results", "keep", pick.results, "Keep them", "Points already won against them stay. Teams who hadn't played them yet miss out, unless you give points below.")}</fieldset>
        <label class="field" data-only="keep" ${pick.results === "keep" ? "" : "hidden"}><span>Points to each team for a match that couldn't be played</span><input type="number" name="points" min="0" max="20" step="1" value="${pick.points}"></label>
        <label class="check" data-only="void" ${pick.results === "void" ? "" : "hidden"}><input type="checkbox" name="keepPlayers" ${pick.keepPlayers ? "checked" : ""}> Players keep the frames and breaks they made in those matches</label></form>
        <div class="wd-pad" data-plan></div>`)}</div>`);
    preview();
  };
  draw();

  el.oninput = (e) => {
    const { name, value, checked, type } = e.target; if (!(name in pick)) return;
    pick[name] = type === "checkbox" ? checked : name === "points" ? Math.max(0, Math.min(20, Math.round(Number(value) || 0))) : value;
    if (name === "team") pick.shieldTo = "";
    if (name === "results") for (const x of el.querySelectorAll("[data-only]")) x.hidden = x.dataset.only !== pick.results;
    preview();
  };
  el.onsubmit = (e) => e.preventDefault();
  el.onclick = async (e) => {
    const t = e.target.closest("button"); if (!t) return;
    try {
      if (t.matches("[data-go]")) {
        const p = plan(); if (!p) return;
        if (!(await confirmBox(`${matches(p.left.length)} will be cancelled and the ${p.league.name} table changes straight away for everyone. You can put the team back at any time.`, { title: `Take ${p.team.name} out from ${fmtDate(`${pick.on}T12:00:00Z`)}?`, ok: "Take them out" }))) return;
        t.disabled = true;
        await withdrawTeam({ season: ctx.season.id, team: p.team.id, on: pick.on, results: pick.results, points: p.w.points_each, keepPlayers: pick.results === "void" ? pick.keepPlayers : true, shieldTo: p.holds ? pick.shieldTo : null });
        toast(`${p.team.name} are out, and the table is up to date`); Object.assign(pick, { team: "", shieldTo: "", points: 0 });
      } else if (t.dataset.back) {
        const name = ctx.team.get(t.dataset.back)?.name;
        if (!(await confirmBox("Their matches, results and points all come back, and the extra bye weeks go.", { title: `Put ${name} back in the league?`, ok: "Put them back" }))) return;
        t.disabled = true; await reinstateTeam(ctx.season.id, t.dataset.back); toast(`${name} are back in`);
      } else return;
      ctx = await seasonContext(); draw();
    } catch (err) { t.disabled = false; toast(friendly(err), "error"); }
  };
}
