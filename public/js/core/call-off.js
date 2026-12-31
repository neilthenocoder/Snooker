// ─────────────────────────────────────────────────────────────
//  Calling a league match off (round 138): who called it off matters, because of league rules 12 and 13. The match must be
//  played within 28 days, and if the team calling it off holds the runabout shield, the shield passes to their opponents.
//  The weather is nobody's fault (rule 15), so then the shield stays where it is.
// ─────────────────────────────────────────────────────────────
import { html, mount } from "./dom.js";
import { POSTPONE_DAYS } from "./rules.js";

/**
 * Ask before a match is called off. `mine` = the team id of the captain asking: they can only answer for their own team.
 * Resolves to the team id that called it off, null for the weather or nobody's fault, or undefined when they change their mind.
 */
export function askCallOff(ctx, fx, { mine = null } = {}) {
  const teams = [fx.home_team_id, fx.away_team_id].map((id) => ctx.team.get(id)).filter((t) => t && (!mine || t.id === mine));
  const other = mine ? ctx.team.get(fx.home_team_id === mine ? fx.away_team_id : fx.home_team_id) : null;
  const league = ctx.league.get(fx.league_id), holderId = league?.shield_team_id ? ctx.shield(league).holderId : null;
  const loses = (t) => t.id === holderId;
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "confirm-box call-off";
    mount(dlg, html`<form method="dialog"><h3>Call this match off?</h3>
      <p>${ctx.team.get(fx.home_team_id)?.name} v ${ctx.team.get(fx.away_team_id)?.name}. It must be played within ${POSTPONE_DAYS} days. ${mine ? "Tell the league secretary the new date and they will put it back on the fixture list." : "It shows as P - P until you give it a new date."}</p>
      <fieldset><legend>Who is calling it off?</legend>
        ${teams.map((t) => html`<label><input type="radio" name="by" value="${t.id}" required><span>${mine ? `We are (${t.name})` : t.name}${loses(t) ? html`<small>${mine ? `You hold the shield, so it passes to ${other?.name}.` : "They hold the shield, so it passes to their opponents."}</small>` : ""}</span></label>`)}
        <label><input type="radio" name="by" value="none" required><span>The weather, or nobody's fault</span></label></fieldset>
      ${other ? html`<p class="muted">Is ${other.name} calling it off? Ask their captain to do this, or tell the league secretary.</p>` : ""}
      <div class="btn-row"><button type="button" class="btn ghost" data-no>Cancel</button><button type="submit" class="btn green">Call it off</button></div></form>`);
    const done = (answer) => { dlg.close(); dlg.remove(); resolve(answer); };
    dlg.addEventListener("click", (e) => { if (e.target.closest("[data-no]") || e.target === dlg) done(undefined); });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); done(undefined); });
    dlg.addEventListener("submit", (e) => { e.preventDefault(); const by = new FormData(e.target).get("by"); done(by === "none" ? null : by); });
    document.body.append(dlg);
    dlg.showModal();
  });
}
/** Who called off a postponed match this time: the team id, or null. */
export const calledOffBy = (fx) => (fx.called_off ?? []).find((c) => Date.parse(c.at) === Date.parse(fx.postponed_at))?.by ?? null;
