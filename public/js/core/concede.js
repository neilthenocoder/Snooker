// ─────────────────────────────────────────────────────────────
//  A team concedes a league match (round 139, from Geoff): it goes down as 5–0, and the five opponents who would have
//  played each get the ranking points of a frame won. League officers only; it can be taken back (the scorecard page).
// ─────────────────────────────────────────────────────────────
import { html, mount, $, $$, toast } from "./dom.js";
import { lineupsFor, concedeFixture } from "./api.js";
import { RULES } from "./rules.js";

/** Ask who is conceding and which opponents get the points, and save it. Resolves to true once it is saved. */
export async function askConcede(ctx, fx) {
  const teams = [fx.home_team_id, fx.away_team_id].map((id) => ctx.team.get(id)), N = RULES.framesPerMatch;
  const sheets = await lineupsFor(fx.id);
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "confirm-box call-off";
    mount(dlg, html`<form><h3>A team concedes this match</h3>
      <p>It goes down as ${N}–0. Nobody plays, and the match counts in the table straight away.</p>
      <fieldset><legend>Who is conceding?</legend>
        ${teams.map((t) => html`<label><input type="radio" name="by" value="${t.id}" required><span>${t.name}</span></label>`)}</fieldset>
      <div data-who></div>
      <div class="btn-row"><button type="button" class="btn ghost" data-no>Cancel</button><button type="submit" class="btn green" disabled>Save as ${N}–0</button></div></form>`);
    const done = (answer) => { dlg.close(); dlg.remove(); resolve(answer); };
    const ticked = () => $$("[name=player]:checked", dlg).map((x) => x.value), save = $("[type=submit]", dlg);
    dlg.addEventListener("change", (e) => {
      if (e.target.name === "by") {
        const winner = teams.find((t) => t.id !== e.target.value), squad = ctx.playersOf(winner.id);
        // The team they had picked for the night, if there is one.
        const sheet = new Set((sheets.find((l) => l.team_id === winner.id)?.picks ?? []).filter((x) => x?.player_id && !x.ext).map((x) => x.player_id));
        mount($("[data-who]", dlg), html`<fieldset><legend>Which ${N} ${winner.name} players get the ${RULES.frameWinPoints} ranking points?</legend>
          ${squad.map((p) => html`<label><input type="checkbox" name="player" value="${p.id}" ${sheet.has(p.id) || squad.length <= N ? "checked" : ""}><span>${p.full_name}</span></label>`)}
          ${squad.length < N ? html`<p class="muted">They have only ${squad.length} players on the website. The score is still ${N}–0.</p>` : ""}</fieldset>`);
      }
      const need = Math.min(N, $$("[name=player]", dlg).length), n = ticked().length;
      for (const x of $$("[name=player]", dlg)) x.disabled = !x.checked && n >= N;
      save.disabled = !$("[name=by]:checked", dlg) || n !== need;
    });
    dlg.addEventListener("click", (e) => { if (e.target.closest("[data-no]") || e.target === dlg) done(false); });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
    dlg.addEventListener("submit", async (e) => {
      e.preventDefault();
      save.disabled = true;
      try { await concedeFixture(fx.id, $("[name=by]:checked", dlg).value, ticked()); toast("Saved as conceded"); done(true); }
      catch (err) { toast(err.message, "error"); save.disabled = false; }
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}
