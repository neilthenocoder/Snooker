import { html, mount, $, toast, fmtTime, confirmBox } from "../core/dom.js";
import { seasonContext } from "../core/context.js";
import { askConcede } from "../core/concede.js";
import { askCallOff } from "../core/call-off.js";
import { loadFixture, saveScorecard, setFixtureStatus, callOffFixture, concedeFixture, seasonFrames, setScorecardPhoto, addPlayerToTeam, sendResultEmail, fixtureBoards, save, lineupsFor, frameDraw, drawFrames, clearFrameDraw, subscribe } from "../core/api.js";
import { drawSetup, playDraw, drawIcon } from "../core/frame-draw.js";
import { RULES, FOUR_PLAYER_NIGHTS, fourPlayerNights } from "../core/rules.js";
import { extCounts, draftCounts, DRAFT_PER_SEASON } from "../core/rules.js";
import { canEditFixture, isAdmin, canLiveScore } from "../core/auth.js";
import { uploadImage } from "../core/upload.js";
import { scorecardEditor, breaksText } from "../core/scorecard-editor.js";
import { breadcrumb, statusBadge, urls, blankAvatar } from "../core/components.js";
import { setTitle, navigate } from "../core/router.js";
import notFound from "./not-found.js";

export function mustLogin(view) {
  mount(view, html`<div class="wrap"><h1>Please log in</h1>
    <p>This area is for players, team captains and the league secretary. <a class="btn" href="/login">Log in</a></p></div>`);
}

export default async function scorecard(view, { params, user }) {
  if (!user) return mustLogin(view);
  const bundle = await loadFixture(params.id);
  if (!bundle) return notFound(view);
  const fx = bundle.fixture;
  const admin = isAdmin(user);
  if (!canEditFixture(user, fx)) {
    return mount(view, html`<div class="wrap"><h1>Scorecard locked</h1>
      <div class="notice error">${fx.out ? `${fx.out.name} have pulled out of the league, so this match ${fx.status === "void" ? "no longer counts" : "is cancelled"} and its scorecard can't be changed.` : "You can only edit scorecards for your own team's matches, and only until they are approved."}</div>
      <a class="btn" href="${urls.match(fx)}">View the match</a></div>`);
  }

  const [ctx, allSeasonFrames] = await Promise.all([seasonContext(fx.season_id), seasonFrames(fx.season_id)]);
  const home = ctx.team.get(fx.home_team_id), away = ctx.team.get(fx.away_team_id);
  const league = ctx.league.get(fx.league_id);
  setTitle(`Scorecard: ${home?.name} vs ${away?.name}`);
  // Round 139: a conceded match has no scorecard. An officer can take it back.
  if (fx.conceded) {
    mount(view, html`<div class="wrap"><h1>${home?.name} v ${away?.name}</h1>
      <div class="notice">${ctx.team.get(fx.conceded.by)?.name} conceded this match, so there is no scorecard. It counts as ${fx.home_score}–${fx.away_score}.</div>
      <div class="btn-row"><a class="btn" href="${urls.match(fx)}">View the match</a><button type="button" class="btn ghost" data-unconcede>It wasn't conceded: undo</button></div></div>`);
    $("[data-unconcede]", view).addEventListener("click", async (e) => {
      if (!(await confirmBox("The 5–0 and the ranking points come off, and the match goes back to how it was before.", { title: "Undo the concession?", ok: "Undo" }))) return;
      e.target.disabled = true;
      try { await concedeFixture(fx.id, null); toast("Undone"); navigate(location.pathname, { replace: true }); }
      catch (err) { toast(err.message, "error"); e.target.disabled = false; }
    });
    return;
  }

  // Ext appearances already used this season (not counting this match).
  const extUsed = extCounts(allSeasonFrames.filter((f) => f.fixture_id !== fx.id));
  // Nights each team has already played with four players (not counting this match).
  const four = fourPlayerNights(allSeasonFrames.filter((f) => f.fixture_id !== fx.id), ctx.fixture), fourUsed = (teamId) => four.get(teamId)?.size ?? 0;
  const shield = ctx.shieldMatch(league, fx);
  const holder = ctx.team.get(shield.holderId);

  const toEditor = (f) => ({
    frame_no: f.frame_no, a_points: f.home_points, b_points: f.away_points,
    a: [{ player_id: f.home_player_id, ext: !!f.home_ext, breaks: breaksText(bundle.breaks, f.frame_no, f.home_player_id) }],
    b: [{ player_id: f.away_player_id, ext: !!f.away_ext, breaks: breaksText(bundle.breaks, f.frame_no, f.away_player_id) }],
  });
  const fromEditor = (f) => ({
    frame_no: f.frame_no, home_points: f.a_points, away_points: f.b_points,
    home_player_id: f.a[0].player_id, away_player_id: f.b[0].player_id, home_ext: !!f.a[0].ext, away_ext: !!f.b[0].ext,
  });
  const playerOption = (p) => ({ id: p.id, name: `${p.full_name}${p.position === "Team Captain" ? " (c)" : p.position === "Vice Captain" ? " (vc)" : ""}` });
  // Who can be picked: the team's squad today, plus anyone already on this card (someone who has since left, say).
  const squad = (teamId, side) => {
    const list = ctx.playersOf(teamId);
    const onCard = bundle.frames.map((f) => ctx.player.get(f[`${side}_player_id`])).filter((p) => p && !list.includes(p));
    return [...list, ...new Set(onCard)].map(playerOption);
  };
  // Round 112 (Rich: "a player from the Rees League has been drafted in to the Victory League (which is allowed 3 times
  // a season) — how would I add that to the card?"): every other player of the season is in the list too, under
  // "Drafted in from …", with how many times they've been drafted already. The card won't save a 4th time.
  const draftUsed = draftCounts(allSeasonFrames.filter((f) => f.fixture_id !== fx.id), ctx.fixture, ctx.player);
  const drafted = (teamId) => {
    const own = new Set(ctx.playersOf(teamId).map((p) => p.id));
    return [...ctx.player.values()].filter((p) => p.team_id && p.team_id !== teamId && !own.has(p.id) && ctx.team.get(p.team_id) && !["not_playing", "deceased"].includes(p.status))
      .sort((x, y) => (ctx.team.get(x.team_id).name).localeCompare(ctx.team.get(y.team_id).name) || x.full_name.localeCompare(y.full_name))
      .map((p) => { const t = ctx.team.get(p.team_id), n = draftUsed.get(p.id) ?? 0;
        return { id: p.id, noExt: true, group: `Drafted in from ${ctx.league.get(t.league_id)?.name ?? "another league"}`, name: `${p.full_name} — ${t.name} (drafted ${n} of ${DRAFT_PER_SEASON})` }; });
  };
  const withDrafts = (teamId, side) => { const mine = squad(teamId, side), ids = new Set(mine.map((o) => o.id)); return [...mine, ...drafted(teamId).filter((o) => !ids.has(o.id))]; };
  const sides = {
    a: { name: home?.name, team: home, options: withDrafts(fx.home_team_id, "home") },
    b: { name: away?.name, team: away, options: withDrafts(fx.away_team_id, "away") },
  };
  const draftCheck = (frames) => {
    const errors = [];
    // Round 138 (the 2026 AGM): a team may play with four players five times a season.
    for (const [sd, teamId] of [["a", fx.home_team_id], ["b", fx.away_team_id]])
      if (fourUsed(teamId) >= FOUR_PLAYER_NIGHTS && frames.some((f) => f[sd].some((x) => x.ext)))
        errors.push(`${ctx.team.get(teamId)?.name} have already played with four players ${fourUsed(teamId)} times this season — only ${FOUR_PLAYER_NIGHTS} allowed.`);
    for (const [sd, teamId] of [["a", fx.home_team_id], ["b", fx.away_team_id]]) {
      const ids = new Set(frames.flatMap((f) => f[sd].map((x) => x.player_id)).filter(Boolean));
      for (const id of ids) {
        const p = ctx.player.get(id);
        if (!p?.team_id || p.team_id === teamId || ctx.playersOf(teamId).some((x) => x.id === id)) continue;
        if ((draftUsed.get(id) ?? 0) + 1 > DRAFT_PER_SEASON)
          errors.push(`${p.full_name} has already been drafted in ${draftUsed.get(id)} times this season — only ${DRAFT_PER_SEASON} allowed.`);
      }
    }
    return errors;
  };
  // Team sheets picked ahead of the night (My area → Manage team): the names go into any place on the card
  // that is still empty. Nothing is saved until the card is — and they can be changed here as usual.
  const cardFrames = bundle.frames.filter((f) => !f.legacy).map(toEditor);
  const [sheets, draw] = await Promise.all([["scheduled", "in_progress"].includes(fx.status) ? lineupsFor(fx.id) : [], frameDraw(fx.id)]);
  const filled = [];
  for (const [side, teamId] of [["a", fx.home_team_id], ["b", fx.away_team_id]]) {
    const picks = (sheets.find((l) => l.team_id === teamId)?.picks ?? []).filter((x) => !x?.player_id || sides[side].options.some((o) => o.id === x.player_id));
    if (!picks.some((x) => x?.player_id) || cardFrames.some((f) => f[side][0].player_id)) continue;   // nothing picked, or this side is already on the card
    picks.forEach((x, i) => {
      cardFrames[i] ??= { frame_no: i + 1, a_points: null, b_points: null, a: [{ player_id: null, ext: false, breaks: "" }], b: [{ player_id: null, ext: false, breaks: "" }] };
      if (x?.player_id) Object.assign(cardFrames[i][side][0], { player_id: x.player_id, ext: !!x.ext });
    });
    filled.push(sides[side].name);
  }
  const myTeam = admin ? null : user.profile.team_id;
  const scored = bundle.frames.some((f) => f.home_points != null || f.away_points != null);
  const canDraw = !draw && !scored && ["scheduled", "in_progress"].includes(fx.status);
  const back = admin ? "/admin/results" : "/my/fixtures";
  const CHECK = "Please be certain the scores are correct and in the right columns.";

  mount(view, html`<div class="wrap">
    ${breadcrumb([["Home", "/"], [admin ? "Admin" : "My Team", back], ["Scorecard"]])}
    <p class="sc-intro">Status: <span data-status>${statusBadge(fx.status)}</span> · Each frame you save shows on the live pages straight away.</p>
    <div data-draw-setup></div>
    <div data-editor></div>
    ${admin && !bundle.frames.length && ["scheduled", "in_progress", "postponed"].includes(fx.status) ? html`<p class="sc-intro">A team isn't playing at all? <button type="button" class="btn small ghost" data-concede>A team concedes the match</button></p>` : ""}
    <input type="file" accept="image/*" capture="environment" hidden data-photo>
  </div>`);

  const editor = scorecardEditor({
    el: $("[data-editor]", view),
    subtitle: league?.name ?? "League match", when: fx.starts_at, venue: ctx.venue.get(fx.venue_id)?.name,
    sides, allowExt: true, extUsed, check: draftCheck, fourLimit: FOUR_PLAYER_NIGHTS,
    playerName: (id) => ctx.player.get(id)?.full_name ?? "A player",
    person: (id) => { const p = ctx.player.get(id); return { name: p?.full_name ?? "A player", avatar_url: p?.avatar_url, club: ctx.team.get(p?.team_id)?.name }; },
    photo: { required: true, url: () => fx.scorecard_url, pick: () => pickPhoto() },
    addPlayer: myTeam || admin ? { label: `+ Add a new player to ${admin ? "a team" : ctx.team.get(myTeam)?.name}`, run: () => addPlayer() } : null,
    frames: cardFrames,
    // Round 122: frames whose players were drawn on the night are fixed (a league officer can still change them).
    lockedFrames: draw && !admin ? draw.home.length : 0,
    // The third view: each frame scored ball by ball. A frame gets its own scoreboard row (tied to this match),
    // which is what visitors watch; the score and breaks come back onto this card when the frame ends.
    // Only for those given "Live scoring" under Admin → Roles & permissions (captains and vice captains: not unless ticked).
    ballByBall: !canLiveScore(user) ? null : {
      async open(f) {
        const a = f.a[0] ?? null, b = f.b[0] ?? null;
        const row = (await fixtureBoards(fx.id)).find((m) => m.frame_no === f.frame_no);
        const who = { player_a_id: a, player_b_id: b, title: `${home?.name} v ${away?.name}`, round_name: `${home?.name} v ${away?.name} · Frame ${f.frame_no}` };
        if (!row) return save("live_matches", { fixture_id: fx.id, frame_no: f.frame_no, ...who, best_of: 1, status: "setup", frames_a: 0, frames_b: 0, state: {},
          venue: ctx.venue.get(fx.venue_id)?.name ?? null, created_by: user?.profile?.full_name ?? null, updated_at: new Date().toISOString() });
        // Different players picked for this frame since it was last on the pad: start it afresh for them.
        if (row.player_a_id !== a || row.player_b_id !== b)
          return save("live_matches", { id: row.id, ...who, status: "setup", frames_a: 0, frames_b: 0, state: {}, commentary: [], started_at: null, finished_at: null, updated_at: new Date().toISOString() });
        return row;
      },
      save: (row) => save("live_matches", row),
      // Live text is the league's voice: the box is there when an admin is scoring (what is typed shows under the frame's public scoreboard).
      liveText: admin ? (row) => urls.scoreboard(row) : null,
    },
    notice: html`${shield.isShield ? html`<div class="sc-shield">🛡 ${league.shield_name || "Shield"} match — <b>${holder?.name}</b> ${holder ? "hold the shield and are defending it tonight." : ""}</div>` : ""}
      ${draw ? html`<div class="sc-sheet fd-drawn">${drawIcon}<span><b>Drawn on the night</b>${draw.drawn_by ? ` by ${draw.drawn_by}` : ""}, ${fmtTime(draw.drawn_at)}. ${admin ? "You can still change the players as a league officer." : "The players for each frame are fixed."}</span>
          <span class="fd-drawn__btns"><button type="button" class="btn small ghost" data-draw-replay>Watch the draw again</button>${admin && !scored ? html`<button type="button" class="btn small ghost" data-draw-clear>Clear the draw</button>` : ""}</span></div>`
        : filled.length ? html`<div class="sc-sheet">✓ ${filled.join(" and ")}: the players picked under <b>Manage team</b> are already on the card. Change any of them under Players.</div>` : ""}`,
    actions: [
      { key: "progress", label: "Save progress", done: "Progress saved", saves: true },
      { key: "submit", label: "Submit results", cls: "green", final: true, needsPhoto: true, done: "Result submitted",
        confirmTitle: "Submit the final result?", confirm: `${CHECK}\n\nOnce submitted, the result goes to the league admin to approve.` },
      ...(admin ? [
        { key: "approve", label: "Save & approve", cls: "blue", final: true, done: "Approved",
          confirmTitle: "Approve this result?", confirm: `${CHECK}\n\nCaptains won't be able to edit it afterwards.` },
        { key: "postponed", label: "Mark postponed", cls: "ghost", skipChecks: true, done: "Marked as postponed" },
      ] : []),
      { key: "view", label: "View public page", cls: "ghost", skipChecks: true, quiet: true },
    ],
    async onSave(frames, breaks, action) {
      if (action === "view") return navigate(urls.match(fx));
      if (action === "postponed") {
        const by = await askCallOff(ctx, fx);
        if (by === undefined) return false;
        await saveScorecard(fx.id, frames.map(fromEditor), breaks);
        await callOffFixture(fx.id, by);
        return navigate(location.pathname, { replace: true });
      }
      await saveScorecard(fx.id, frames.map(fromEditor), breaks);
      const target = { progress: fx.status === "scheduled" ? "in_progress" : fx.status, submit: "submitted", approve: "approved" }[action];
      if (target && target !== fx.status) {
        await setFixtureStatus(fx.id, target); fx.status = target; mount($("[data-status]", view), statusBadge(target));
        // The results secretary gets an email as soon as a card is submitted (Admin → Result emails).
        if (target === "submitted") sendResultEmail(fx.id);
      }
      if (action === "submit" && !admin) navigate(back);
      if (action === "approve") navigate(location.pathname, { replace: true });
    },
  });

  // ── Round 122: the match-night draw ──
  const face = (id) => { const p = ctx.player.get(id); return { name: p?.full_name ?? "A player", avatar: p?.avatar_url || blankAvatar(p) }; };
  const pickable = (teamId, side) => ({
    squad: ctx.playersOf(teamId).filter((p) => !["not_playing", "deceased"].includes(p.status)).map((p) => ({ id: p.id, ...face(p.id) })),
    others: drafted(teamId).map((o) => ({ id: o.id, name: o.name, avatar: face(o.id).avatar, group: o.group })),
  });
  const drawSides = { a: { name: home?.name, team: home }, b: { name: away?.name, team: away } };
  let drawing = false;
  const showDraw = (d) => playDraw({ draw: d, sides: drawSides, person: face });
  const reload = () => navigate(location.pathname, { replace: true });
  if (canDraw) {
    const preset = {};
    for (const [side, teamId] of [["a", fx.home_team_id], ["b", fx.away_team_id]]) preset[side] = sheets.find((l) => l.team_id === teamId)?.picks ?? [];
    drawSetup($("[data-draw-setup]", view), {
      count: RULES.framesPerMatch, preset,
      sides: { a: { ...drawSides.a, four: fourUsed(fx.home_team_id), ...pickable(fx.home_team_id, "home") }, b: { ...drawSides.b, four: fourUsed(fx.away_team_id), ...pickable(fx.away_team_id, "away") } },
      async onDraw(a, b) { drawing = true; try { const d = await drawFrames(fx.id, a, b); await showDraw(d); reload(); } finally { drawing = false; } },
    });
  }
  // (on the editor's own box: #view is the same element on every page, so nothing is left listening on it)
  $("[data-editor]", view).addEventListener("click", async (e) => {
    if (e.target.closest("[data-draw-replay]")) return showDraw(draw);
    if (e.target.closest("[data-draw-clear]")) {
      if (!(await confirmBox("The players drawn tonight come off the card, and the captains can make the draw again.", { title: "Clear the draw?", ok: "Clear it" }))) return;
      try { await clearFrameDraw(fx.id); toast("The draw has been cleared"); reload(); } catch (err) { toast(err.message, "error"); }
    }
  });
  $("[data-concede]", view)?.addEventListener("click", async () => { if (await askConcede(ctx, fx)) navigate(urls.match(fx)); });
  // The other captain's phone: the draw plays here the moment it is made there.
  const stopWatch = canDraw ? subscribe(["frame_draws"], async () => {
    if (drawing) return;
    const d = await frameDraw(fx.id);
    if (!d) return;
    stopWatch?.(); await showDraw(d); reload();
  }) : null;

  // Photo of the paper card (opens the camera on phones). The scorecard on
  // screen is left alone while it uploads, so nothing typed is lost.
  function pickPhoto() {
    const input = $("[data-photo]", view);
    input.onchange = async () => {
      if (!input.files[0]) return;
      try {
        toast("Uploading photo…");
        const url = await uploadImage(input.files[0], { folder: "scorecards", maxSize: 2000, library: false, target: 700 * 1024 });
        await setScorecardPhoto(fx.id, url);
        fx.scorecard_url = url;
        editor.redraw();
        toast("Scorecard photo uploaded");
      } catch (err) { toast(err.message, "error"); }
    };
    input.click();
  }

  // Captains can register a new player for their own team from the scorecard.
  // (The player is flagged for the league admin, who sets the handicap.)
  async function addPlayer() {
    const name = prompt("New player's full name:")?.trim();
    if (!name) return;
    let teamId = myTeam;
    if (admin) {
      const pick = prompt(`Which team? Type 1 for ${home?.name} or 2 for ${away?.name}`, "1");
      teamId = pick === "2" ? fx.away_team_id : fx.home_team_id;
    }
    try {
      const id = await addPlayerToTeam(name, teamId);
      const p = { id, full_name: name, team_id: teamId, position: "Player" };
      ctx.player.set(id, p);
      sides[teamId === fx.home_team_id ? "a" : "b"].options.push(playerOption(p));
      editor.redraw();
      toast(admin ? `${name} added — you can pick them now` : `${name} added — you can pick them now. The league admin will be asked to set their handicap.`);
    } catch (err) { toast(err.message, "error"); }
  }

  return () => { stopWatch?.(); editor.destroy(); };
}
