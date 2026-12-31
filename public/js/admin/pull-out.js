// Round 136 (Rich, league rule 10): a team pulls out of the league. Admin → Teams → a team → "Team has pulled out".
// One button shows the league table before and after; one more confirms it. All that is saved is a note on the team
// (teams.pulled_out: this season, when, and — only if there is nobody to give the shield back to — who the officer chose).
// Tables, rankings, breaks, bye weeks, reminder emails and the shield follow from that note (markPulledOut and
// shieldHolder in core/rules.js), so Undo takes the note away and everything is exactly as it was.
import { html, mount, $, toast, confirmBox, fmtDate, fmtLongDate } from "../core/dom.js";
import { currentSeason, setPulledOut, table } from "../core/api.js";
import { seasonContext } from "../core/context.js";
import { pulledOut } from "../core/rules.js";
import { dataTable, panel, matchStatus } from "../core/components.js";
import { friendly } from "./crud.js";

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

export async function pullOutPanel(el, teamId) {
  const season = await currentSeason();
  const team = (await table("teams", "name")).find((t) => t.id === teamId);
  if (!season || !team || !el.isConnected) return;
  const note = pulledOut(team, season.id);
  // The website's files can go live before the SQL has been run: say so, rather than fail on the last press.
  if (!("pulled_out" in team)) {
    return mount(el, panel("Pulling out of the league", html`<div class="po-body"><p>This needs a small update to the database first: run <b>supabase/fixes/round136-team-pulls-out.sql</b> in Supabase → SQL Editor.</p></div>`));
  }

  if (note) {
    const ctx = await seasonContext(season.id), mine = ctx.outFixturesFor(teamId);
    mount(el, panel("Pulling out of the league", html`<div class="po-body">
      <p><b>${team.name} pulled out of the league on ${fmtLongDate(note.at)}</b> (season ${season.name}). Results that no longer count: ${mine.filter((f) => f.status === "void").length}. Matches cancelled: ${mine.filter((f) => f.status === "cancelled").length}.</p>
      <p class="muted">Undo puts everything back exactly as it was: the table, rankings, breaks, matches and the shield. Nothing was deleted.</p>
      <div class="btn-row"><button type="button" class="btn secondary" data-po-undo>Undo</button></div></div>`));
    $("[data-po-undo]", el).addEventListener("click", async (e) => {
      if (!(await confirmBox(`${team.name} go back in the table, their results count again and their matches are back on.`, { title: `Put ${team.name} back in the league?`, ok: "Undo" }))) return;
      e.target.disabled = true;
      try { await setPulledOut(teamId, season.id, null); toast(`${team.name} are back in the league`); await pullOutPanel(el, teamId); }
      catch (err) { toast(friendly(err), "error"); e.target.disabled = false; }
    });
    return;
  }

  const start = () => {
    mount(el, panel("Pulling out of the league", html`<div class="po-body">
      <p class="muted">For a team that leaves the league part of the way through ${season.name}. You see the table before and after first.</p>
      <div class="btn-row"><button type="button" class="btn" data-po-open>Team has pulled out</button></div></div>`));
    $("[data-po-open]", el).addEventListener("click", () => preview().catch((err) => toast(friendly(err), "error")));
  };

  const preview = async (shieldTo = null) => {
    const suppose = { ...team, pulled_out: { ...team.pulled_out, [season.id]: { at: new Date().toISOString(), shield_to: shieldTo } } };
    const [before, after] = await Promise.all([seasonContext(season.id), seasonContext(season.id, { suppose: [suppose] })]);
    const league = after.leagues.find((l) => l.id === team.league_id);
    if (!league) return toast("Choose this team's league and save first.", "error");
    const mine = after.outFixtures.filter((f) => f.out.team_id === teamId), has = new Set(before.fixtures.map((f) => f.id));
    const now = mine.filter((f) => has.has(f.id)), played = now.filter((f) => f.status === "void"), cancelled = now.filter((f) => f.status === "cancelled");
    const frames = played.reduce((n, f) => n + before.scoreOf(f).framesPlayed, 0), breaks = before.breaks.length - after.breaks.length;
    const top = (ctx) => ctx.breaksIn(league.id)[0], was = top(before), is = top(after);
    const name = (id) => after.team.get(id)?.name ?? "nobody";
    // The shield of any league they have played in (nearly always just their own).
    const shields = after.leagues.filter((l) => l.shield_team_id).map((l) => ({ l, was: before.shield(l), is: after.shield(l) }))
      .map((s) => ({ ...s, move: s.is.moves.find((m) => m.id === teamId) })).filter((s) => s.move && (s.l.id === league.id || s.move.how !== "kept"));
    const choose = shields.find((s) => s.move.how === "chosen");
    const shieldLine = ({ l, is: sh, move }) => { const what = l.shield_name || `${l.name} shield`;
      return move.how === "kept" ? html`<b>${what}:</b> ${team.name} don't hold it, so ${name(sh.holderId)} keep it.`
        : move.how === "returned" ? html`<b>${what}:</b> it goes back to ${name(move.to)}, the team ${team.name} took it from.${sh.holderId !== move.to ? html` They have been beaten since, so it passes to <b>${name(sh.holderId)}</b>.` : ""}`
        : html`<b>${what}:</b> ${team.name} have held it since the start of the season, so there is no team to give it back to. Choose who holds it now.`; };
    // Its own small table: the dashboard's lists turn into blocks on a phone, and a league table has to stay a table.
    const small = (ctx) => html`<table class="po-table"><thead><tr>${["Pos", "Team", "P", "W", "L", "F", "A", "Pts"].map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>
      <tbody>${ctx.standings(league.id).map((r) => html`<tr class="${r.team.id === teamId ? "is-it" : ""}">${[r.pos, r.name, r.p, r.w, r.l, r.f, r.a, r.pts].map((v) => html`<td>${v}</td>`)}</tr>`)}</tbody></table>`;

    mount(el, panel(`${team.name} has pulled out`, html`<div class="po-body">
      <div class="po-tables"><div><h4>${league.name} now</h4>${small(before)}</div><div><h4>Afterwards</h4>${small(after)}
        <p class="table-note">${team.name} pulled out of the league on ${fmtLongDate(suppose.pulled_out[season.id].at)}. Their matches don't count.</p></div></div>
      <ul class="po-list">
        <li><b>${many(played.length, "result")}</b> stop${played.length === 1 ? "s" : ""} counting for both teams and their players (${many(frames, "frame")}, ${many(breaks, "break")}). The results are kept.</li>
        ${was && is?.id !== was.id ? html`<li>The highest break in the league goes from ${was.value} (${was.player?.full_name ?? "–"}) to ${is ? html`${is.value} (${is.player?.full_name ?? "–"})` : "none"}.</li>` : ""}
        <li><b>${many(cancelled.length, "match", "matches")}</b> cancelled. The opponents get a bye week, and no reminder emails go out.</li>
        ${shields.map((s) => html`<li>${shieldLine(s)}</li>`)}
      </ul>
      ${cancelled.length ? html`<details class="po-more"><summary>The cancelled matches</summary>${dataTable([
        { label: "Date", cell: (f) => fmtDate(f.starts_at) }, { label: "Match", cell: (f) => `${name(f.home_team_id)} v ${name(f.away_team_id)}` }, { label: "", cell: (f) => matchStatus(f.status) },
      ], cancelled)}</details>` : ""}
      ${choose ? html`<label class="po-choose">Who holds the ${choose.l.shield_name || "shield"} now?<select data-po-shield><option value="">– choose a team –</option>
        ${after.standings(choose.l.id).map((r) => html`<option value="${r.team.id}" ${r.team.id === shieldTo ? "selected" : ""}>${r.name}</option>`)}</select></label>` : ""}
      <div class="btn-row"><button type="button" class="btn" data-po-confirm ${choose && !shieldTo ? "disabled" : ""}>Confirm: ${team.name} has pulled out</button>
        <button type="button" class="btn ghost" data-po-cancel>Cancel</button></div>
    </div>`));
    $("[data-po-cancel]", el).addEventListener("click", start);
    $("[data-po-shield]", el)?.addEventListener("change", (e) => { shieldTo = e.target.value || null; $("[data-po-confirm]", el).disabled = !shieldTo; });
    $("[data-po-confirm]", el).addEventListener("click", async (e) => {
      e.target.disabled = true;
      try {
        await setPulledOut(teamId, season.id, { at: new Date().toISOString(), shield_to: choose ? shieldTo : null });
        toast(`${team.name} has pulled out of the league`);
        await pullOutPanel(el, teamId);
        el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      } catch (err) { toast(friendly(err), "error"); e.target.disabled = false; }
    });
  };
  start();
}
