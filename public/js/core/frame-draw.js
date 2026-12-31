// ─────────────────────────────────────────────────────────────
//  THE MATCH-NIGHT DRAW (round 122 — Rich: "who plays who on the Tuesday match evenings is done on the night by
//  using name cards — can we automate this by clicking a button? A random draw that fills the 2 teams in — could do
//  a fun graphic way of doing it, shuffle or animated").
//
//  drawSetup()  — on the scorecard before anything is scored: tick tonight's players for both teams, then Draw.
//  playDraw()   — the show: two decks of name cards shuffle, then each frame's pair is dealt and turned over.
//
//  The shuffle itself is done by the database (draw_frames() in supabase/schema.sql), never on a phone, and there is
//  one draw per match: captains can't redo it or change the drawn players afterwards. A league officer can clear it.
// ─────────────────────────────────────────────────────────────
import { html, mount, $, $$, toast, confirmBox } from "./dom.js";
import { badge } from "./components.js";
import { FOUR_PLAYER_NIGHTS } from "./rules.js";

const dice = html`<svg class="fd-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/></svg>`;
const cross = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export { dice as drawIcon };

/**
 * The set-up box. opts: {
 *   count (players per team, e.g. 5),
 *   sides: { a: { name, team, squad: [{ id, name, avatar }], others: [{ id, name, avatar, group }] }, b: { … } },
 *   preset: { a: [{ player_id, ext }], b: [...] }   — ticked to start with (the team sheets),
 *   onDraw(homeList, awayList) → Promise (makes the draw; the page plays it and reloads)
 * }
 */
export function drawSetup(el, opts) {
  const { count, sides } = opts;
  const picked = { a: [], b: [] };
  for (const s of ["a", "b"]) for (const x of opts.preset?.[s] ?? []) {
    if (!x?.player_id || picked[s].length >= count) continue;
    if (!x.ext && picked[s].some((p) => p.player_id === x.player_id && !p.ext)) continue;
    picked[s].push({ player_id: x.player_id, ext: !!x.ext });
  }
  const all = (s) => [...sides[s].squad, ...sides[s].others];
  const who = (s, id) => all(s).find((p) => p.id === id) ?? { name: "A player", avatar: "" };
  const isOn = (s, id) => picked[s].some((p) => p.player_id === id && !p.ext);
  const full = (s) => picked[s].length === count;

  const chip = (s, p) => html`<button type="button" class="fd-chip ${isOn(s, p.id) ? "on" : ""}" aria-pressed="${isOn(s, p.id)}" data-tick="${s}" data-id="${p.id}"
      ${!isOn(s, p.id) && full(s) ? "disabled" : ""}><img src="${p.avatar}" alt="" loading="lazy"><span>${p.name}</span><i aria-hidden="true"></i></button>`;
  const added = (s) => picked[s].filter((x) => x.ext || !sides[s].squad.some((p) => p.id === x.player_id));
  const addChoices = (s) => {
    const exts = picked[s].filter((x) => !x.ext && !picked[s].some((y) => y.ext && y.player_id === x.player_id));
    const others = sides[s].others.filter((o) => !picked[s].some((x) => x.player_id === o.id));
    const noExt = (sides[s].four ?? 0) >= FOUR_PLAYER_NIGHTS;       // its four-player nights are used up
    if (full(s) || (!exts.length && !others.length)) return "";
    return html`<label class="fd-add"><span>Someone else?</span><select data-add="${s}"><option value="">Add a player…</option>
      ${exts.length && !noExt ? html`<optgroup label="Plays a second frame, drawn last (Ext) · ${sides[s].four ?? 0} of ${FOUR_PLAYER_NIGHTS} used">${exts.map((x) => html`<option value="${x.player_id}|ext">${who(s, x.player_id).name} (Ext)</option>`)}</optgroup>` : ""}
      ${[...new Set(others.map((o) => o.group))].map((g) => html`<optgroup label="${g}">${others.filter((o) => o.group === g).map((o) => html`<option value="${o.id}">${o.name}</option>`)}</optgroup>`)}
    </select></label>`;
  };
  const column = (s) => html`<section class="fd-side">
    <header><span class="fd-crest">${badge(sides[s].team)}</span><b>${sides[s].name}</b><span class="fd-count ${full(s) ? "ok" : ""}">${picked[s].length} of ${count}</span></header>
    <div class="fd-chips">${sides[s].squad.map((p) => chip(s, p))}
      ${added(s).map((x) => html`<span class="fd-chip on fd-chip--extra"><img src="${who(s, x.player_id).avatar}" alt=""><span>${who(s, x.player_id).name}${x.ext ? html` <em>Ext</em>` : ""}</span>
        <button type="button" class="fd-x" data-untick="${s}" data-id="${x.player_id}" data-ext="${x.ext ? 1 : ""}" aria-label="Take ${who(s, x.player_id).name}${x.ext ? " (Ext)" : ""} out">${cross}</button></span>`)}</div>
    ${addChoices(s)}
  </section>`;
  const draw = () => mount(el, html`<div class="fd-setup">
    <div class="fd-setup__head"><span class="fd-setup__ico">${dice}</span><div><h2>Match night draw</h2>
      <p>Tick tonight's ${count} players for each team, then press <b>Draw</b>. The website shuffles the name cards and fills in who plays who, frame by frame.</p></div></div>
    <div class="fd-sides">${column("a")}${column("b")}</div>
    <div class="fd-go"><button type="button" class="btn green fd-go__btn" data-draw ${full("a") && full("b") ? "" : "disabled"}>${dice}<span>Draw tonight's frames</span></button>
      <small>${full("a") && full("b") ? "One draw per match: once it's made it can't be redone." : `Both teams need ${count} players ticked.`}</small></div>
  </div>`);
  draw();

  el.onclick = async (e) => {
    const t = e.target.closest("[data-tick], [data-untick], [data-draw]");
    if (!t) return;
    if (t.dataset.tick) {
      const s = t.dataset.tick, id = t.dataset.id;
      if (isOn(s, id)) picked[s] = picked[s].filter((x) => x.player_id !== id);   // and their Ext frame with them
      else if (!full(s)) picked[s].push({ player_id: id, ext: false });
      return draw();
    }
    if (t.dataset.untick) {
      const s = t.dataset.untick, id = t.dataset.id, ext = !!t.dataset.ext;
      picked[s] = picked[s].filter((x) => !(x.player_id === id && x.ext === ext) && !(ext === false && x.player_id === id));
      return draw();
    }
    if (t.dataset.draw !== undefined) {
      const ok = await confirmBox(`${sides.a.name}: ${picked.a.map((x) => who("a", x.player_id).name + (x.ext ? " (Ext)" : "")).join(", ")}\n\n${sides.b.name}: ${picked.b.map((x) => who("b", x.player_id).name + (x.ext ? " (Ext)" : "")).join(", ")}\n\nThe draw can't be redone once it's made.`,
        { title: "Make the draw?", ok: "Draw" });
      if (!ok) return;
      t.disabled = true;
      try { await opts.onDraw(picked.a, picked.b); }
      catch (err) { toast(err.message, "error"); t.disabled = false; }
    }
  };
  el.onchange = (e) => {
    const sel = e.target.closest("[data-add]");
    if (!sel || !sel.value) return;
    const [id, ext] = sel.value.split("|");
    if (!full(sel.dataset.add)) picked[sel.dataset.add].push({ player_id: id, ext: ext === "ext" });
    draw();
  };
}

/**
 * The show. opts: { draw (a frame_draws row), sides: { a: { name, team }, b: { … } }, person(id) → { name, avatar } }.
 * Resolves when it is closed.
 */
export function playDraw({ draw, sides, person }) {
  const n = draw.home.length, quick = reduced();
  const card = (s, x) => { const p = person(x.player_id); return html`<span class="fd-card fd-card--${s}"><span class="fd-card__in">
    <span class="fd-card__back" aria-hidden="true"><i></i></span>
    <span class="fd-card__face"><img src="${p.avatar}" alt=""><span><b>${p.name}</b>${x.ext ? html`<em>Ext</em>` : ""}</span></span></span></span>`; };
  const deck = (s) => html`<div class="fd-deck fd-deck--${s}" aria-hidden="true">${Array.from({ length: n }, (_, i) => html`<span class="fd-deck__card" style="--k:${i};--dx:${(i % 2 ? -1 : 1) * (18 + ((i * 7) % 16))}px;--r:${(i % 2 ? -1 : 1) * (6 + ((i * 5) % 9))}deg"><i></i></span>`)}
    <small>${sides[s].name}</small></div>`;
  const stage = document.createElement("div");
  stage.className = "fd-stage";
  stage.setAttribute("role", "dialog"); stage.setAttribute("aria-modal", "true"); stage.setAttribute("aria-label", "The match night draw");
  mount(stage, html`<div class="fd-stage__in">
    <header class="fd-stage__top"><span class="fd-eyebrow">${dice} Match night draw</span>
      <h2><span>${badge(sides.a.team)}${sides.a.name}</span><i>v</i><span>${sides.b.name}${badge(sides.b.team)}</span></h2>
      <button type="button" class="fd-skip" data-fd-skip>Skip</button></header>
    <div class="fd-decks">${deck("a")}<b class="fd-decks__word" aria-live="polite">Shuffling the cards…</b>${deck("b")}</div>
    <ol class="fd-rows">${draw.home.map((h, i) => html`<li class="fd-row"><span class="fd-cell">${card("a", h)}</span><b class="fd-no"><small>Frame</small>${i + 1}</b><span class="fd-cell">${card("b", draw.away[i])}</span></li>`)}</ol>
    <div class="fd-end"><p>${draw.drawn_by ? `Drawn by ${draw.drawn_by}. ` : ""}The players are on the scorecard.</p><button type="button" class="btn green" data-fd-close>See the scorecard</button></div>
  </div>`);
  document.body.append(stage);
  document.documentElement.classList.add("fd-open");
  const rows = $$(".fd-row", stage), word = $(".fd-decks__word", stage);
  let skipped = false, closed;
  const done = new Promise((r) => { closed = r; });
  const finish = () => {
    skipped = true;
    stage.classList.remove("is-shuffling"); stage.classList.add("is-dealt", "is-done");
    rows.forEach((r) => r.classList.add("in", "flip"));
    $$(".fd-deck__card", stage).forEach((c) => c.classList.add("gone"));
    word.textContent = "The draw is made";
    $("[data-fd-close]", stage).focus();
  };
  const close = () => { stage.remove(); document.documentElement.classList.remove("fd-open"); removeEventListener("keydown", onKey); closed(); };
  const onKey = (e) => { if (e.key === "Escape") (stage.classList.contains("is-done") ? close() : finish()); };
  addEventListener("keydown", onKey);
  stage.addEventListener("click", (e) => { if (e.target.closest("[data-fd-skip]")) finish(); if (e.target.closest("[data-fd-close]")) close(); });
  (async () => {
    if (quick) return finish();
    requestAnimationFrame(() => stage.classList.add("is-open"));
    await wait(250); if (skipped) return;
    stage.classList.add("is-shuffling");
    await wait(2100); if (skipped) return;
    stage.classList.remove("is-shuffling"); stage.classList.add("is-dealt");
    word.textContent = "Dealing…";
    for (let i = 0; i < n; i++) {
      if (skipped) return;
      for (const s of ["a", "b"]) $$(`.fd-deck--${s} .fd-deck__card:not(.gone)`, stage).at(-1)?.classList.add("gone");
      rows[i].classList.add("in");
      await wait(420); if (skipped) return;
      rows[i].classList.add("flip");
      await wait(620);
    }
    if (!skipped) finish();
  })();
  return done;
}
