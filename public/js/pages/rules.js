// /rules — the league's rules and the rules of snooker, each on its own tab.
//   • The league's rules come from Admin → Info pages: every page with "Show on the Rules page" ticked is a tab here.
//     Headings, bullets, numbered lists and tables are typed as plain text (see core/markup.js).
//   • The full Rules of Snooker are the last tab (core/snooker-rules.js, fetched only when it is opened).
// Every rule has its own address (/rules#league-rules-12, /rules?p=rules-of-snooker#s3-r14-d), and where one rule
// mentions another ("Section 3 Rule 14(d)", "Rule 12") the words are a link to it.
import { html, mount, $, $$, raw, esc } from "../core/dom.js";
import { table } from "../core/api.js";
import { renderMarkup } from "../core/markup.js";
import { breadcrumb, gallery } from "../core/components.js";
import { setTitle, adminEdit } from "../core/router.js";
import { isPlaceholderPage } from "../core/empties.js";
import { openRulesHelp, SNOOKER_TAB, ownsSnookerRules } from "../core/rules-help.js";

export default async function rules(view, { query }) {
  const all = await table("pages", "sort");
  // The pages ticked "Show on the Rules page" — or, until one is ticked, the info page called Rules.
  const ticked = all.filter((p) => p.show_in_rules);
  const written = (ticked.length ? ticked : all.filter((p) => p.slug === "rules")).filter((p) => !isPlaceholderPage(p));
  const tabs = written.some(ownsSnookerRules) ? written : [...written, SNOOKER_TAB];
  const page = tabs.find((p) => p.slug === query.get("p")) ?? tabs[0];
  setTitle(page.title);
  adminEdit("pages", page.id ?? null, page.id ? {} : { label: "Edit the league's rules" });
  const { body, contents } = page === SNOOKER_TAB ? await snookerRules() : leagueRules(page);

  mount(view, html`<div class="wrap rules-page">
    ${breadcrumb([["Home", "/"], ["Our League", "/league"], ["Rules"]])}
    <header class="rules-head"><div><h1>${page.title}</h1>${page.summary ? html`<p class="rules-lead">${page.summary}</p>` : ""}</div>
      <div class="rules-tools"><button type="button" class="btn small" data-rules-search>Search the rules</button>
        <button type="button" class="btn small ghost" data-rules-print>Print</button></div></header>
    ${tabs.length > 1 ? html`<nav class="rules-tabs" aria-label="Sets of rules">${tabs.map((p) => html`<a href="/rules?p=${p.slug}" ${p === page ? raw('aria-current="page"') : ""}>${p.title}</a>`)}</nav>` : ""}
    <div class="rules-layout">
      ${contents.length ? html`<details class="rules-toc" ${matchMedia("(max-width: 900px)").matches ? "" : "open"}><summary>On this page</summary>
        <nav aria-label="On this page"><ol>${contents.map((h) => html`<li class="l${h.level}"><a href="#${h.id}">${h.text}</a></li>`)}</ol></nav></details>` : ""}
      <article class="rules-body">${body}</article>
    </div>
    ${page.gallery?.length ? html`<div><h3>Gallery</h3>${gallery(page.gallery)}</div>` : ""}
  </div>`);

  if (page !== SNOOKER_TAB) numberRules($(".rules-body", view));
  // Opened at one rule (a shared link): mark it. The browser only does this by itself for links pressed on the page.
  if (location.hash) document.getElementById(location.hash.slice(1))?.classList.add("is-here");
  view.querySelector(".rules-page").addEventListener("click", (e) => { if (e.target.closest('a[href^="#"]')) $(".is-here", view)?.classList.remove("is-here"); });
  $("[data-rules-search]", view).addEventListener("click", openRulesHelp);
  $("[data-rules-print]", view).addEventListener("click", () => window.print());
  // On a phone the contents close again once a rule has been chosen.
  const toc = $(".rules-toc", view);
  toc?.addEventListener("click", (e) => { if (e.target.closest("a") && matchMedia("(max-width: 900px)").matches) toc.open = false; });
}

// ── The league's own rules ───────────────────────────────────────
/** Each main heading and what is under it is a card. */
function leagueRules(page) {
  const { html: text, headings } = renderMarkup(page.body);
  const cards = text.toString().split(/(?=<h2 id=)/).filter((x) => x.trim());
  return { body: cards.map((c) => html`<section class="rules-card rich">${raw(c)}</section>`), contents: headings.length > 1 ? headings.filter((h) => h.level <= 2) : [] };
}
/** Give every numbered rule an address of its own, and link "Rule 12" to it (within the same set of rules). */
function numberRules(el) {
  for (const card of $$(".rules-card", el)) {
    const set = $("h2", card)?.id ?? "rule";
    const items = [...card.children].filter((x) => x.tagName === "OL").flatMap((ol) => [...ol.children]);
    items.forEach((li, i) => { li.id = `${set}-${i + 1}`; });
    items.forEach((li, i) => {
      if (li.querySelector("a")) return;
      li.innerHTML = li.innerHTML.replace(/\bRule (\d+)\b/g, (m, n) => (+n >= 1 && +n <= items.length && +n !== i + 1 ? `<a href="#${set}-${n}">${m}</a>` : m));
    });
  }
}

// ── The Rules of Snooker ─────────────────────────────────────────
async function snookerRules() {
  const { SNOOKER_RULES } = await import("../core/snooker-rules.js");
  // The address of each clause: s3-r14, s3-r14-d, s3-r14-d-ii.
  const lines = new Map(), ids = new Set();
  for (const s of SNOOKER_RULES) for (const r of s.rules) {
    const at = `s${s.n}-r${r.n}`;
    let letter = "";
    ids.add(at);
    for (const line of r.body) {
      const [level, label] = line;
      if (!label) continue;
      if (level === 1) letter = label;
      const id = level === 1 ? `${at}-${label}` : `${at}-${letter}-${label}`;
      ids.add(id); lines.set(line, id);
    }
  }
  /** "Section 3 Rule 14(d) (ii)" and "Rule 10" (the same section) become links, to the nearest clause there is. */
  const linked = (text, section) => raw(esc(text).replace(/(?:Section (\d),? )?Rule (\d+)((?: ?\([a-z]+\))*)/g, (m, s, n, clause) => {
    const parts = [`s${s ?? section}-r${n}`, ...(clause.match(/[a-z]+/g) ?? [])];
    while (parts.length && !ids.has(parts.join("-"))) parts.pop();
    return parts.length ? `<a href="#${parts.join("-")}">${m}</a>` : m;
  }));
  const line = (l, section) => {
    const [level, label, text, isTitle] = l;
    return html`<div class="rl rl-${level}" ${label ? raw(`id="${lines.get(l)}"`) : ""}>${label ? html`<span class="rl-no">(${label})</span>` : ""}<p>${isTitle ? html`<strong>${text}</strong>` : linked(text, section)}</p></div>`;
  };
  return {
    contents: SNOOKER_RULES.flatMap((s) => [{ level: 1, id: `s${s.n}`, text: `${s.n}. ${s.title}` }, ...s.rules.map((r) => ({ level: 2, id: `s${s.n}-r${r.n}`, text: `${r.n}. ${r.title}` }))]),
    body: html`${SNOOKER_RULES.map((s) => html`<section class="rules-card">
        <h2 id="s${s.n}"><small>Section ${s.n}</small>${s.title}</h2>
        ${s.intro ? html`<p class="rules-intro">${s.intro}</p>` : ""}
        ${s.rules.map((r) => html`<section class="rules-rule"><h3 id="s${s.n}-r${r.n}"><span class="rules-no">${r.n}</span>${r.title}</h3>${r.body.map((l) => line(l, s.n))}</section>`)}
      </section>`)}
      <p class="rules-source">These rules are written by the World Professional Billiards and Snooker Association, who update them from time to time. The latest version is on <a href="https://wpbsa.com/rules/" target="_blank" rel="noopener">the WPBSA website</a>.</p>`,
  };
}
