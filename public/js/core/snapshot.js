// ─────────────────────────────────────────────────────────────
//  THE PAGE AS IT LOOKED LAST TIME (round 132, speed on phones). A few seconds after a page has settled, what is on
//  the screen is kept in this browser; js/boot.js shows it at once on the next visit, while the website starts, and
//  the real page is then drawn over it. Only public pages (and a logged-in person's own home page, shown only to them and
//  removed when they log out), a few pages at most.
// ─────────────────────────────────────────────────────────────
const PRE = "sbds-snap:", KEEP = 5, MAX = 400_000;
const PAGES = new Set(["home", "fixtures", "league", "tables", "standings", "results", "news", "competitions", "team", "handicaps", "players", "myteam"]);
const PARTS = ["ticker", "site-header", "view", "side", "site-find", "site-footer"];
const LOOK = ["sb-navover", "sb-has-quick", "has-bnav"];       // how the menu bar sits on this page
const el = (id) => document.getElementById(id);
const boot = globalThis.sbdslBuild ?? "";      // set by js/boot.js; changes with every new version of the website
const mine = () => Object.keys(localStorage).filter((k) => k.startsWith(PRE));

export function forgetPages() { try { mine().forEach((k) => localStorage.removeItem(k)); } catch { /* nothing kept */ } }
let timer = null;
/** Called each time a page has been drawn. */
export function keepPage(page, { user, site }) {
  clearTimeout(timer);
  if (site?.maintenance_on || !PAGES.has(page) || location.search || location.hash) return;
  const path = location.pathname;
  timer = setTimeout(() => {
    // Not while something is open, or part-way down the page.
    if (globalThis.sbdslServer || location.pathname !== path || location.search || document.hidden || scrollY > 10 || document.documentElement.classList.contains("menu-open") || document.querySelector("dialog[open], [aria-expanded=true]")) return;
    try {
      const view = el("view"), root = document.documentElement;
      const data = JSON.stringify({ build: boot, at: Date.now(), member: user?.id ?? "", page, view: view.className, layout: view.dataset.layout ?? "", section: view.dataset.section ?? "", shell: el("shell").className,
        root: root.dataset.section ?? "", html: LOOK.filter((c) => root.classList.contains(c)), parts: Object.fromEntries(PARTS.map((id) => [id, el(id).innerHTML])) });
      if (data.length > MAX) return;
      const old = mine().filter((k) => k !== PRE + path);
      if (old.length >= KEEP) old.map((k) => [k, JSON.parse(localStorage.getItem(k)).at]).sort((a, b) => a[1] - b[1]).slice(0, old.length - KEEP + 1).forEach(([k]) => localStorage.removeItem(k));
      localStorage.setItem(PRE + path, data);
    } catch { forgetPages(); }      // no room left: do without
  }, 3500);
}
