// ─────────────────────────────────────────────────────────────
//  APP SHELL — draws the header, footer and sponsors once, then
//  shows the right page for the current URL. Every page lives in
//  js/pages/ and is loaded only when it's needed.
// ─────────────────────────────────────────────────────────────
import { SITE, DEMO_MODE } from "./config.js";
import { html, mount, $, ukDay, toast, safeHref } from "./core/dom.js";
import { applyBranding, loaderOn, loaderOff, layoutFor, TICKER_PX } from "./core/branding.js";
import { getUser, signOut, mySnookerOn, mySnookerHome, canOpenSection, isMaster } from "./core/auth.js";
import { applyPageText, startTextEditing } from "./core/page-text.js";
let stopPageText = () => {};   // round 79: undoes applyPageText() when the page changes
import { seasonContext, sideBoxData } from "./core/context.js";
import { sidebar, crumbs, zoneNote } from "./core/components.js";
import { openAccount, openNotifications, closeDrawer, accountLinks, roleLabel, initials } from "./core/drawers.js";
import { toggleFollow } from "./core/my-snooker.js";
import { openSearch } from "./core/search.js";
import { initSuggest } from "./core/suggest.js";
import { footerLink } from "./core/terms.js";
import { listItems } from "./core/list-field.js";
import { table, invalidate, settings, nearbyMatches, subscribe, trackPageView, articles, liveMatches, warmUp } from "./core/api.js";
import { liveState } from "./core/rules.js";
import { onTable } from "./core/live-score.js";
import { notificationsOn, startNotifications, unreadNotices, setNoticeWatcher } from "./core/notify.js";
import { urls } from "./core/components.js";
import { setNavigator, setShellRefresher, takeEditTarget, takeSideContext } from "./core/router.js";
import { menuItems, menuMore, menuLook, isOutside } from "./core/menu.js";
import { applySeo } from "./core/seo.js";
import { keepPage, forgetPages } from "./core/snapshot.js";
import { checkEmpties, hasContent, isPlaceholderPage, realSponsors, socialHref } from "./core/empties.js";
import { loginGate } from "./core/api.js";
import { showPopups, openNewsletter } from "./core/popups.js";
import { ROUTES } from "./core/routes.js";
import { placeAds } from "./core/ads.js";
import { rulesHelpButton } from "./core/rules-help.js";
import { canInstall, installApp, offerInstall } from "./core/install.js";
import { appMenu, sbmGo, sbmReset, wireAppMenu } from "./core/app-menu.js";
import { maybeOnboard, applyPendingPicks, startOnboarding } from "./core/onboard.js";
wireAppMenu();
import { requestGuide } from "./core/guide.js";

// Round 130 (speed): ask the database for everything the menu and the first page need, all at once, before anything is drawn.
try { warmUp(location.pathname); } catch { /* the page asks for itself */ }

// Every address of the website and the page that draws it: core/routes.js (the link checker uses the list too).


// Which part of the site each page belongs to. Its headers take that menu button's colour
// (Admin → Branding → "Colour-code each section").
const SECTION = {
  competitions: "competitions", competition: "competitions", "cup-match": "competitions", handicaps: "competitions", enter: "competitions", draw: "competitions", scoreboard: "competitions",
  fixtures: "fixtures", team: "fixtures", match: "fixtures", calendar: "fixtures", live: "fixtures", results: "fixtures",
  league: "league", tables: "league", standings: "league", shield: "league", archive: "league", seasons: "league", players: "league", player: "league", form: "league",
  venues: "league", venue: "league", page: "league", presentation: "league", memoriam: "league", meetings: "league", rules: "league", sponsor: "league",
  merchandise: "league", cueview: "league", marketplace: "league", "market-ad": "league", "market-edit": "league", sponsorship: "league", downloads: "league", "hall-of-fame": "league", support: "league",
  news: "news", article: "news",
  login: "login", my: "login", myteam: "login", scorecard: "login", "cup-scorecard": "login",
};
// Page layout (Admin → Branding → Page layout) is chosen for these parts of the site.
const LAYOUT_GROUP = (page) => (page === "home" ? "home" : ["competitions", "fixtures", "league", "news"].includes(SECTION[page]) ? SECTION[page] : null);
// Pages that never get the standard side boxes added (they need the full width, or are a short form).
const NO_SIDE = new Set(["calendar", "enter", "draw", "not-found", "scoreboard", "presentation", "cueview"]);

function match(path) {
  const parts = path.replace(/\/+$/, "").split("/").filter(Boolean);
  for (const [pattern, page] of ROUTES) {
    const pp = pattern.split("/").filter(Boolean);
    if (pp.length !== parts.length) continue;
    const params = {};
    if (pp.every((p, i) => (p.startsWith(":") ? (params[p.slice(1)] = decodeURIComponent(parts[i])) : p === parts[i])))
      return { page, params };
  }
  return { page: "not-found", params: {} };
}

// ── shell ──────────────────────────────────────────────────────
const bell = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3a1.5 1.5 0 0 0-3 0v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1Z"/><path class="slash" d="M3.3 2.3 21.7 20.7l-1.4 1.4L1.9 3.7Z"/></svg>`;
const searchIcon = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2Zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z"/></svg>`;
// Footer social icons: [settings field, name, icon]
const SOCIAL = [
  ["facebook_url", "Facebook", html`<path d="M14 8V6.5c0-.8.2-1.2 1.3-1.2H17V2.2c-.3 0-1.3-.2-2.4-.2-2.4 0-4.1 1.5-4.1 4.2V8H8v3.2h2.5V22H14V11.2h2.7l.4-3.2Z"/>`],
  ["x_url", "X", html`<path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L2 3h6.4l4.4 5.8Zm-1.1 16.2h1.7L7.4 4.7H5.6Z"/>`],
  ["instagram_url", "Instagram", html`<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.2" cy="6.8" r="1.2"/>`],
  ["youtube_url", "YouTube", html`<path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8ZM10 15V9l5.2 3Z"/>`],
];
const LIVE_LABEL = { live: "Live", soon: "Live soon", idle: "Live" };

/** Recolour the LIVE button (orange "LIVE SOON" an hour before, green while matches are on). */
async function refreshLive() {
  const [{ fixtures, comps }, competitions, boards] = await Promise.all([
    nearbyMatches(36).catch(() => ({ fixtures: [], comps: [] })), table("competitions", "sort").catch(() => []), liveMatches().catch(() => [])]);
  // A match being scored ball by ball counts as well.
  const scored = boards.filter((m) => onTable(m) || (m.status === "setup" && m.starts_at))
    .map((m) => ({ starts_at: m.started_at ?? m.starts_at, status: m.status === "live" ? "in_progress" : "scheduled" }));
  // A competition draw counts too: "live soon" before it, "live" while it's being made.
  const draws = competitions.filter((c) => c.draw_live?.status === "live" || (!c.draw_live && c.draw_at))
    .map((c) => ({ starts_at: c.draw_live?.started_at ?? c.draw_at, status: c.draw_live ? "in_progress" : "scheduled" }));
  const state = liveState([...fixtures, ...comps, ...draws, ...scored], Date.now(), ukDay);
  for (const btn of document.querySelectorAll("[data-live-btn]")) {
    btn.className = btn.className.replace(/state-\w+/, `state-${state}`);
    (btn.querySelector("span:last-child") ?? btn).textContent = LIVE_LABEL[state];
  }
}

/** The bell has a line through it while live notifications are switched off. */
function drawBell() {
  const on = notificationsOn();
  const b = $("[data-bell-btn]");
  if (!b) return;
  b.classList.toggle("off", !on);
  b.title = on ? "Notifications: choose what you hear about" : "Notifications are off — press to change";
  // A red number: breaking news, important updates and offers sent since this visitor last opened the bell.
  unreadNotices().then((n) => {
    let dot = b.querySelector(".nav-bell-count");
    if (!n) return dot?.remove();
    if (!dot) { dot = document.createElement("span"); dot.className = "sb-bell__count"; b.append(dot); }
    dot.textContent = n > 9 ? "9+" : String(n);
    b.setAttribute("aria-label", `Notifications: ${n} new`);
  }).catch(() => {});
}

const personIcon = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 0 1 6.3 12.9c-1.3-1.8-3.6-2.9-6.3-2.9s-5 1.1-6.3 2.9A8 8 0 0 1 12 4Zm0 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm0 9.5c2 0 3.7.8 4.8 2.2a8 8 0 0 1-9.6 0c1.1-1.4 2.8-2.2 4.8-2.2Z"/></svg>`;
const starIcon = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.5 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8Z"/></svg>`;
const menuIcon = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v2H3Zm0 5h18v2H3Zm0 5h18v2H3Z"/></svg>`;
// The pages in the menu bar, in order, and the extra links in the phone menu: Admin → Website → Menu (core/menu.js).
const navLink = (item, inner) => { const { cls, style } = menuLook(item);
  return html`<a class="${cls}" style="${style}" href="${item.href}" ${isOutside(item.href) ? html`target="_blank" rel="noopener"` : ""}>${inner}</a>`; };
const menuLink = (item, inner) => (item.color === "live"
  ? html`<a class="nav-live-btn menu-live state-idle" href="${item.href}">${inner}</a>` : navLink(item, inner));

// ── Round 84 (Rich): phones get a menu bar fixed to the bottom of the screen instead of the ☰ button ──
// A frosted-glass bar (Apple's "liquid glass") with the five places people go most — Home, Fixtures, Tables,
// Competitions and More (the full menu) — and a round search button beside it. A pill slides to the page you're on.
const bi = (d) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const BNAV_ICONS = {
  // Round 116 (Rich: "a triangle with a door inside it — still a home button, but a snooker triangle").
  home: bi("M12 2.4a1.2 1.2 0 0 1 1.05.6l9.3 16.2a1.2 1.2 0 0 1-1.05 1.8h-6.9v-6.3a2.4 2.4 0 0 0-4.8 0V21H2.7a1.2 1.2 0 0 1-1.05-1.8L10.95 3A1.2 1.2 0 0 1 12 2.4Z"),
  fixtures: bi("M4 5h16v2H4Zm0 6h16v2H4Zm0 6h10v2H4Z"),
  league: bi("M3 4h18v16H3Zm2 2v3h14V6Zm0 5v3h4v-3Zm6 0v3h8v-3Zm-6 5v2h4v-2Zm6 0v2h8v-2Z"),
  competitions: bi("M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V18h3v2H8v-2h3v-3.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3Zm0 4H6v1a2 2 0 0 0 1 1.7Zm10 0v2.7A2 2 0 0 0 18 8V7Z"),
  more: bi("M5 10.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Zm7 0a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Zm7 0a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6Z"),
  search: bi("M10.5 3a7.5 7.5 0 0 1 5.9 12.1l4.8 4.8-1.4 1.4-4.8-4.8A7.5 7.5 0 1 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z"),
  menu: bi("M3 6h18v2H3Zm0 5h18v2H3Zm0 5h18v2H3Z"),
  mysnooker: bi("m12 2.5 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8Z"),
};
// Round 85 (Neil, like the Premier League app): a solid bar fixed to the bottom — nothing shows through it — with
// Home, Fixtures, Tables, Comps and More (the full menu). Above it, a row of shortcuts: your account (a circle), Following,
// Matches, My Snooker and Search. The shortcuts tuck away behind the bar while you scroll down the page and come back
// when you scroll up (or press the little handle).
const TRAY_ICONS = {
  person: bi("M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 0 1 6.3 12.9c-1.3-1.8-3.6-2.9-6.3-2.9s-5 1.1-6.3 2.9A8 8 0 0 1 12 4Zm0 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm0 9.5c2 0 3.7.8 4.8 2.2a8 8 0 0 1-9.6 0c1.1-1.4 2.8-2.2 4.8-2.2Z"),
  following: bi("M9 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm0-2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm-7 11c0-3.3 3.1-6 7-6s7 2.7 7 6v1h-2v-1c0-2.1-2.2-4-5-4s-5 1.9-5 4v1H2Zm15.5-9.3 3.3-3.3 1.4 1.4-4.7 4.7-2.6-2.6 1.4-1.4Z"),
  matches: bi("M4 5h2v2H4Zm4 0h12v2H8Zm-4 6h2v2H4Zm4 0h12v2H8Zm-4 6h2v2H4Zm4 0h12v2H8Z"),
  star: bi("m12 2.5 2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.9 3.3 1.3-6.5-4.9-4.5 6.6-.8Z"),
};
function bottomNav(seasons, user) {
  // Round 115 (Rich: "it was all getting too complicated — need to simplify"): no shortcuts row above the bar any more,
  // just five: Home, League, Competitions, My Snooker (where Following lives too) and Search. Everything else is in the
  // menu at the top left (☰), and your account is the circle at the top right.
  // Round 116 (Rich: "one page too many to get to the tables"): League opens the tables themselves (/tables).
  const tables = "/tables";
  const item = (key, href, label) => html`<a class="bnav-item" href="${href}" data-bnav="${key}"><span class="bnav-ico">${BNAV_ICONS[key]}</span><span class="bnav-label">${label}</span></a>`;
  return html`<nav class="bnav bnav--five" aria-label="Quick menu">
    <div class="bnav-bar"><span class="bnav-line" aria-hidden="true"></span>
      ${item("home", "/", "Home")}${item("league", tables, "League")}${item("competitions", "/competitions", "Comps")}${item("mysnooker", "/mysnooker", "My Snooker")}
      <button type="button" class="bnav-item" data-bnav="search" data-search-open aria-label="Search"><span class="bnav-ico">${BNAV_ICONS.search}</span><span class="bnav-label">Search</span></button>
    </div></nav>`;
}
/** Light up the part of the site you're in, and slide the red line over it. */
function markBottomNav() {
  markTopNav();
  const bar = $(".bnav-bar");
  if (!bar) return;
  const open = document.documentElement.classList.contains("menu-open");
  const section = document.documentElement.dataset.section || "";
  const key = open ? "" : document.body.dataset.page === "myteam" ? "mysnooker" : section === "home" ? "home" : ["league", "competitions"].includes(section) ? section : "";
  let on = null;
  for (const a of bar.querySelectorAll("[data-bnav]")) { const hit = a.dataset.bnav === key; a.classList.toggle("on", hit); if (hit) { on = a; a.setAttribute("aria-current", "page"); } else a.removeAttribute("aria-current"); }
  if (!on || !on.offsetWidth) { bar.style.setProperty("--line-o", "0"); return; }
  bar.style.setProperty("--line-x", `${on.offsetLeft + on.offsetWidth / 2 - 14}px`);
  bar.style.setProperty("--line-o", "1");
}
/** The shortcuts above the bar: away while scrolling down, back when scrolling up, at the top, or from the handle. */
let trayY = window.scrollY, trayPinned = null;
const setTray = (show) => {
  document.documentElement.classList.toggle("bnav-tucked", !show);
  $("[data-bnav-tray]")?.setAttribute("aria-expanded", String(show));
};
window.addEventListener("scroll", () => {
  const y = window.scrollY, dy = y - trayY;
  if (Math.abs(dy) < 6) return;
  trayY = y;
  if (trayPinned !== null && Math.abs(dy) < 60) return;
  trayPinned = null;
  setTray(y < 80 || dy < 0);
}, { passive: true });
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-bnav-tray]")) return;
  const show = document.documentElement.classList.contains("bnav-tucked");
  trayPinned = show; setTray(show);
});
window.addEventListener("resize", markBottomNav, { passive: true });
// Round 107 (Neil): on a phone the shortcuts can also be swiped away — drag them down and they follow your finger and
// tuck behind the bar; swipe up on the bar to bring them back. A tap on the handle still does the same.
{
  let drag = null;
  const root = document.documentElement, tray = () => $(".bnav-tray");
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || !e.target.closest(".bnav")) return;
    drag = { x: e.clientX, y: e.clientY, dy: 0, id: e.pointerId, on: false, tucked: root.classList.contains("bnav-tucked") };
  }, { passive: true });
  document.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { drag = null; return; }   // sideways: the shortcuts row scrolling
      if (Math.abs(dy) < 8) return;
      drag.on = true;
      const t = tray(); if (t) t.style.transition = "none";
    }
    drag.dy = dy;
    const t = tray();
    if (t && !drag.tucked && dy > 0) t.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  const end = () => {
    if (!drag) return;
    const d = drag; drag = null;
    const t = tray();
    if (t) { t.style.transition = ""; t.style.transform = ""; }
    if (!d.on) return;
    if (!d.tucked && d.dy > 36) { trayPinned = false; setTray(false); }
    else if (d.tucked && d.dy < -24) { trayPinned = true; setTray(true); }
    // the tap that ends a swipe doesn't open what it started on
    const stop = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
    document.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => document.removeEventListener("click", stop, { capture: true }), 350);
  };
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
}


// Round 104: the menu bar gets shorter (with the thin red line under it) once the page is scrolled a little — on every page.
{
  let ticking = false;
  const mark = () => { ticking = false; document.documentElement.classList.toggle("sb-scrolled", scrollY > 24); };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(mark); } }, { passive: true });
  mark();
}
// ── Light / dark (round 99, the design system's ThemeToggle) ──
const sunIcon = html`<svg class="sb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8"/></svg>`;
const moonIcon = html`<svg class="sb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>`;
const currentTheme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
/** The league's logo: the light-background version in light mode (or the main one turned dark), the main one in dark mode. */
const brandMark = (site) => html`<span class="sb-brand__mark"><img class="sb-logo-dark" src="${site.logo_url || "/assets/logo.svg"}" alt=""><img class="sb-logo-light ${site.logo_light_url ? "" : "auto"}" src="${site.logo_light_url || site.logo_url || "/assets/logo.svg"}" alt=""></span>`;
function themeToggle() {
  const t = currentTheme();
  return html`<div class="sb-theme" role="group" aria-label="Colour theme">
    <button type="button" data-theme-set="light" aria-label="Light mode" aria-pressed="${String(t === "light")}">${sunIcon}</button>
    <button type="button" data-theme-set="dark" aria-label="Dark mode" aria-pressed="${String(t === "dark")}">${moonIcon}</button></div>`;
}
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("sb-theme", t); } catch { /* not remembered: fine for this visit */ }
  for (const b of document.querySelectorAll("[data-theme-set]")) b.setAttribute("aria-pressed", String(b.dataset.themeSet === t));
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-theme-set]"); if (b) setTheme(b.dataset.themeSet); });
/** Which part of the site a menu link belongs to, so the page you're on shows as the red pill. */
function navSection(href = "") {
  const p = String(href).split(/[?#]/)[0];
  if (p === "/" || p === "") return "home";
  const page = match(p).page;
  return SECTION[page] ?? "";
}
/** Mark the menu link for the part of the site you're in (the red pill on a computer, red text in the drawer). */
function markTopNav() {
  const section = document.documentElement.dataset.section || "";
  for (const a of document.querySelectorAll("[data-nav-section]")) {
    const on = !!section && a.dataset.navSection === section;
    a.classList.toggle("on", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
}
/** "Find your way around": the pages that sat under the old "More" menu, just above the footer (computers). */
/** The extra links — without the pages that have nothing on them yet, unless the league chose its own list under
 *  Admin → Website → Menu, or someone is logged in (round 132, core/empties.js). */
const moreLinks = (site, user) => (user || Array.isArray(site?.menu_more) ? menuMore(site) : menuMore(site).filter((l) => hasContent(l.href)));
async function drawFind() {
  const box = $("#site-find");
  if (!box) return;
  const [site, user] = await Promise.all([settings(), getUser()]);
  const more = moreLinks(site, user);
  mount(box, more.length ? html`<section class="sb-find" aria-labelledby="sb-find-h"><div class="sb-container">
    <div class="sb-section-head"><div><h2 id="sb-find-h">Find your way around</h2><p>Every other page of the league's website.</p></div></div>
    <div class="sb-find__grid">${more.map((l) => html`<a class="sb-find__item" href="${l.href}" ${isOutside(l.href) ? html`target="_blank" rel="noopener"` : ""}><span class="sb-find__ico">${moreIcon(l.href)}</span><span>${l.label}</span></a>`)}</div>
  </div></section>` : "");
}

async function drawHeader() {
  const [user, site, gate, seasons] = await Promise.all([getUser(), settings(), loginGate(), table("seasons", "name").catch(() => [])]);
  applyBranding(site);
  // Round 111: the teams and competitions picked in the welcome set-up go onto My Snooker the first time they log in.
  if (user) applyPendingPicks(user).catch(() => {});
  const MENU = menuItems(site);
  // Security → custom login address: the person button can be hidden from visitors (people then log in at that address).
  const noLogin = !user && !!gate.hide_button;
  const name = user?.profile?.full_name || user?.email || "";
  const role = user ? roleLabel(user) : "";
  const more = moreLinks(site, user);
  // On the right, always in this order: the person (log in / my account), the bell (notifications), search.
  // Phones add the menu button, which opens the full-screen menu.
  const logoSrc = site.logo_url || "/assets/logo.svg";
  const liveItem = MENU.find((item) => item.color === "live");
  const socials = SOCIAL.filter(([key]) => socialHref(site[key]));
  // Round 99 (the St Blazey design system): one line on a computer — the brand, the menu pages as pills, then Live,
  // Log in (or the account menu), the bell and search. Round 108 (Rich: "More isn't there on desktop — do we need it
  // back?"): More ▾ is back as a dropdown after the menu pages; logged in, a gold My Snooker star sits before the account. Phones keep their top bar and the bar at the bottom; "More" there
  // opens a side drawer (not the whole screen) with every page, the account, and light/dark.
  mount($("#site-header"), html`
    ${DEMO_MODE ? html`<div class="demo-banner">Demo mode — sample data saved in this browser only. Add your Supabase keys in js/config.js to go live.</div>` : ""}
    <header class="sb-header" data-site-header><div class="sb-header__inner">
      ${/* Round 115 (Rich): phones — the menu (☰) on the left, the logo in the middle, your account circle and Live on the right. */ ""}
      <button type="button" class="sb-burger" data-menu-open aria-label="Menu" aria-expanded="false"><svg class="sb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
      <a class="sb-brand" href="/" aria-label="${SITE.name} home">${brandMark(site)}</a>
      <nav class="sb-header__links" aria-label="Main menu">
        ${MENU.filter((item) => item.color !== "live").map((item) => html`<a class="sb-navlink" data-nav-section="${navSection(item.href)}" href="${item.href}" ${isOutside(item.href) ? html`target="_blank" rel="noopener"` : ""}>${item.label}</a>`)}
        ${more.length ? html`<div class="nav-drop-wrap sb-more-wrap"><button type="button" class="sb-navlink sb-morebtn" data-drop="more" aria-expanded="false" aria-haspopup="true">More<svg class="sb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
          <div class="sb-drop sb-drop--more" data-drop-panel="more" hidden>${more.map((l) => html`<a class="acct-item" href="${l.href}" ${isOutside(l.href) ? html`target="_blank" rel="noopener"` : ""}><span class="acct-ico">${moreIcon(l.href)}</span><span><b>${l.label}</b></span></a>`)}</div></div>` : ""}
      </nav>
      <div class="sb-header__actions">
        ${liveItem ? html`<a class="sb-btn sb-btn--live sb-livebtn state-idle" data-live-btn href="${liveItem.href}"><span class="sb-dot" aria-hidden="true"></span><span>Live</span></a>` : ""}
        ${user ? html`<a class="sb-icon-btn sb-mystar" href="/mysnooker" data-nav-section="mysnooker" aria-label="My Snooker" title="My Snooker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.2l-5.8 3.2 1.2-6.5-4.8-4.5 6.5-.8z"/></svg></a>` : ""}
        ${user ? html`<div class="nav-drop-wrap sb-acct-wrap"><button type="button" class="sb-acct" data-drop="acct" aria-expanded="false" aria-haspopup="true" aria-label="${role} menu: ${name}" title="${name}">
            <span class="sb-acct__initials">${initials(name)}</span><svg class="sb-acct__ava" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c.9-3.6 3.8-5.6 7.2-5.6s6.3 2 7.2 5.6"/></svg><span class="sb-acct__word">${role}</span><svg class="sb-icon sb-acct__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>
          <div class="sb-drop" data-drop-panel="acct" hidden>
            ${acctItems(user)}
            <button type="button" class="acct-item acct-out" data-logout><span class="acct-ico">${logoutIcon}</span><span><b>Log out</b></span></button>
          </div></div>`
          : noLogin ? "" : html`<button type="button" class="sb-btn sb-btn--primary sb-loginbtn" data-account-open aria-label="Log in"><svg class="sb-icon sb-loginbtn__ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h3.5A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5H14"/><path d="m10 16.5 4.5-4.5L10 7.5"/><path d="M14.5 12H4"/></svg><span class="sb-loginbtn__word">Log in</span></button>`}
        <button type="button" class="sb-icon-btn sb-bell" data-bell data-bell-btn aria-label="Notifications" title="Notifications">${bell}</button>
        <button type="button" class="sb-icon-btn sb-hide-phone" data-search-open aria-label="Search" title="Search"><svg class="sb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M20 20l-3.5-3.5"/></svg></button>
      </div>
    </div></header>
    ${bottomNav(seasons, user)}
    ${/* Round 111 (Rich: "as app-like as possible"): the phone menu is a full screen, and each part of the site slides
       in its own screen of pages — core/app-menu.js */ ""}
    ${appMenu({ menu: MENU, more, user, name, role, initials: initials(name), acct: user ? acctItems(user) : "", logoutIcon, noLogin, navSection, show: (href) => !!user || hasContent(href),
      installable: canInstall(),
      socials: socials.map(([key, label, icon]) => html`<a href="${safeHref(site[key])}" target="_blank" rel="noopener" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></a>`) })}`);
  // The favicon and the iPhone home-screen icon (Admin → Branding). On Netlify they are already in the page
  // (netlify/edge-functions/social.js); this keeps them right in the preview and straight after a change.
  // Only what has been uploaded: with nothing uploaded there is no icon at all (no stand-in logo).
  const icons = site.app_icons ?? {};
  const setLink = (rel, href) => {
    let link = document.querySelector(`link[rel="${rel}"]`);
    if (!href) return link?.remove();
    if (!link) { link = document.createElement("link"); link.rel = rel; document.head.append(link); }
    if (link.getAttribute("href") !== href) link.href = href;
  };
  setLink("icon", site.favicon_url || icons.i192 || "");
  setLink("apple-touch-icon", icons.apple || "");
  drawBell();
  refreshLive();
  measureHeader();
  document.documentElement.classList.add("has-bnav");
  requestAnimationFrame(markBottomNav);
}

/**
 * The menu bar stays at the top of the screen and gets slimmer once you have scrolled.
 *
 * Getting slimmer must not move the page. If it did, the browser would shift the scroll position to keep
 * what you are reading in place, that would cross the line where the bar changes size, and the bar would
 * flip back — over and over (the "shaking" bar). So:
 *   1. <header class="site-header"> always keeps the height of the full-size bar (--header-full), and only
 *      the bar inside it (.site-bar) changes size. Nothing below the header ever moves;
 *   2. it goes slim at SLIM_AT and only goes back to full size above FULL_AT — two lines, well apart.
 * The stylesheet is also told how tall the bar is right now (--header-h), so things that stick below it line up.
 */
const SLIM_AT = 120, FULL_AT = 60;
let headerWatch = null, headerSlim = false;
/** Slim or full size, from how far the page is scrolled (remembered, so a redrawn bar comes back the same size). */
function slimHeader() {
  // Round 17: the bar no longer gets slimmer when scrolling. Getting slimmer needed a see-through strip under
  // the bar (so the page would not move), and that strip showed the page scrolling behind it — the "white line
  // under the menu". The bar is now one solid height all the time: nothing to flicker, nothing to shake.
  $(".sb-header")?.classList.remove("stuck");
}
function measureHeader() {
  const head = $(".sb-header"), bar = $(".sb-header");
  if (!head || !bar) return;
  const root = document.documentElement.style;
  // How tall the bar is at full size: measured without its animation, whatever size it is at this moment.
  head.classList.add("measuring");
  head.classList.remove("stuck");
  // Rounded up to a whole pixel: a header ending part-way through a pixel left a thin line of the page showing
  // under it for a moment while scrolling (Rich, round 16: "a white line flickers when I scroll").
  root.setProperty("--header-full", `${Math.ceil(bar.getBoundingClientRect().height)}px`);
  slimHeader();            // drawn again part-way down a page: slim straight away
  void bar.offsetHeight;   // settle before the animation is allowed again
  head.classList.remove("measuring");
  const fit = () => root.setProperty("--header-h", `${Math.round(bar.getBoundingClientRect().height)}px`);
  fit();
  headerWatch?.disconnect();
  if (typeof ResizeObserver === "function") { headerWatch = new ResizeObserver(fit); headerWatch.observe(bar); }
}
window.addEventListener("resize", measureHeader, { passive: true });   // a different width can mean a different height
// Round 116: on a keyboard, "/" (or Ctrl/⌘ + K) opens Search from anywhere — unless you are typing in a box.
document.addEventListener("keydown", (e) => {
  const typing = e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable]");
  const hit = (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) || ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k");
  if (!hit || document.querySelector("dialog[open]")) return;
  e.preventDefault(); setMenu(false); openSearch();
});
const setMenu = (open) => {
  const was = document.documentElement.classList.contains("menu-open");
  if (!open && was) setTimeout(() => { if (!document.documentElement.classList.contains("menu-open")) sbmReset(); }, 300);   // back to the first screen once it has closed
  if (open && !was) sbmReset();
  document.documentElement.classList.toggle("menu-open", open);
  for (const b of document.querySelectorAll("[data-menu-open]")) b.setAttribute("aria-expanded", String(open));
  if (open) closeDrops();
  markBottomNav();
};
/** The account links as rows (the dropdown on a computer and the phone menu share them — drawers.js accountLinks). */
const acctItems = (user) => html`${accountLinks(user).map((l) => (l.guide
  ? html`<button type="button" class="acct-item" data-guide-start><span class="acct-ico">${l.icon}</span><span><b>${l.label}</b>${l.note ? html`<small>${l.note}</small>` : ""}</span></button>`
  : html`<a class="acct-item ${l.special ? "acct-special" : ""}" href="${l.href}"><span class="acct-ico">${l.icon}</span><span><b>${l.label}</b>${l.note ? html`<small>${l.note}</small>` : ""}</span></a>`))}`;
/** Round 53: a small picture for each page in the More dropdown (styled like the Admin dropdown). */
const mi = (d) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const MORE_ICONS = [
  [/calendar/, "M7 2h2v2h6V2h2v2h3v17H4V4h3Zm11 8H6v9h12Zm0-4H6v2h12Z"],
  [/results/, "M4 4h16v16H4Zm2 2v12h12V6Zm2 2h3v3H8Zm5 1h3v1h-3Zm-5 4h3v3H8Zm5 1h3v1h-3Z"],
  [/handicap/, "M4 7h3V4h2v3h3v2H9v3H7V9H4Zm9 9h7v2h-7Zm4.6-11.5 1.6 1.2-11 14.6-1.6-1.2Z"],
  [/players/, "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8c0-3.3 3.6-6 8-6s8 2.7 8 6v1H4Z"],
  [/form/, "M4 20V10h4v10Zm6 0V4h4v16Zm6 0v-7h4v7Z"],
  [/wrapped/, "M4 8h16v12H4Zm0-2h16v2H4Zm7-2h2v16h-2Z"],
  [/seasons/, "M5 3h14v18H5Zm2 2v14h10V5Zm2 2h6v2H9Zm0 4h6v2H9Z"],
  [/scoreboard|live/, "M3 5h18v12H3Zm2 2v8h14V7Zm2 12h10v2H7Z"],
  [/market/, "M4 4h16l-1 5a3 3 0 0 1-5 1 3 3 0 0 1-4 0 3 3 0 0 1-5-1Zm1 8h14v8H5Z"],
  [/hall-of-fame/, "M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V18h3v2H8v-2h3v-3.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3Z"],
  [/download/, "M11 3h2v9l3-3 1.4 1.4L12 15.8l-5.4-5.4L8 9l3 3Zm-7 14h16v4H4Z"],
];
const moreIcon = (href) => mi((MORE_ICONS.find(([re]) => re.test(href)) ?? [, "M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z"])[1]);
const logoutIcon = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3h9v18h-9v-2h7V5h-7Zm-.6 4.6L5 12l4.4 4.4 1.4-1.4-2-2H15v-2H8.8l2-2Z"/></svg>`;
/** The two dropdowns in the menu bar (More ▾ and Admin ▾ / Captain ▾ / My account ▾): one open at a time. */
function closeDrops(except = null) {
  for (const b of document.querySelectorAll("[data-drop]")) {
    if (b.dataset.drop === except) continue;
    b.setAttribute("aria-expanded", "false");
    const panel = document.querySelector(`[data-drop-panel="${b.dataset.drop}"]`); if (panel) panel.hidden = true;
  }
}
const phoneMenu = () => window.matchMedia("(max-width: 900px)").matches;
/** Open the account part: the dropdown on a computer; on a phone, the one menu, at its account section. */
function openAcctMenu() {
  if (phoneMenu()) { setMenu(true); sbmGo("acct", { instant: true }); return; }
  const b = $('[data-drop="acct"]'); if (!b) return;
  closeDrops("acct"); b.setAttribute("aria-expanded", "true"); $('[data-drop-panel="acct"]').hidden = false;
  $('[data-drop-panel="acct"] .acct-item')?.focus();
}

async function drawFooter() {
  const [allSponsors, pages, site] = await Promise.all([
    table("sponsors", "sort").catch(() => []), table("pages", "sort").catch(() => []), settings(),
  ]);
  const sponsors = realSponsors(allSponsors);
  // Round 132: no links to info pages that still say "Placeholder" (Help and Contact have the website's own answers on them).
  const unwritten = new Set(pages.filter((p) => isPlaceholderPage(p) && !/help|contact/.test(p.slug)).map((p) => `/page/${p.slug}`));
  const socials = SOCIAL.filter(([key]) => socialHref(site[key]));
  // The bottom menu: the links chosen under Site settings → Footer, in that order; if none were chosen,
  // every info page ticked "Show as a link in the footer".
  const chosen = listItems(site.footer_links).map((text) => footerLink(text, pages)).filter(Boolean);
  const links = (chosen.length ? chosen : pages.filter((p) => p.show_in_footer).map((p) => ({ label: p.title, href: `/page/${p.slug}` })))
    .filter((l) => !unwritten.has(l.href));
  // The copyright line and the credit after it (Site settings → Footer; config.js holds the standard wording).
  const owner = (site.footer_copyright || "").trim() || SITE.copyright || "St Blazey and District Snooker";
  const creditText = site.footer_credit_show === false ? "" : (site.footer_credit_text || "").trim() || SITE.credit?.text || "";
  const credit = creditText ? footerLink(`${creditText} | ${(site.footer_credit_url || "").trim() || SITE.credit?.url || ""}`) : null;
  mount($("#site-footer"), html`<footer class="site-footer"><div class="wrap">
    ${sponsors.length ? html`<h3 class="foot-h">Principal Partners</h3>
      <div class="sponsors">${sponsors.map((s) => html`<a href="${urls.sponsor(s)}" title="About ${s.name}">${s.image_url ? html`<img src="${s.image_url}" alt="${s.name}">` : s.name}</a>`)}</div>` : ""}
    <h3 class="foot-h">#SBDS</h3>
    ${socials.length ? html`<div class="socials">${socials.map(([key, name, icon]) => html`<a href="${safeHref(site[key])}" target="_blank" rel="noopener" aria-label="${name}">
      <svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg></a>`)}</div>` : ""}
    <nav class="foot-links" aria-label="Footer"><a href="/" class="foot-help" data-guide-start>Help: show me around</a>${[["/page/help", "Help & FAQs"], ["/support", "Contact the league"]].filter(([h, l]) => !links.some((x) => x.href === h || (h === "/support" && /contact/i.test(x.label)))).map(([h, l]) => html`<a href="${h}">${l}</a>`)}${links.map((l) => html`<a href="${l.href}" ${l.outside ? html`target="_blank" rel="noopener"` : ""}>${l.label}</a>`)}</nav>
    ${site.newsletter_footer_link !== false ? html`<p class="foot-news"><a href="/newsletter" data-newsletter-open>✉ Sign up to the newsletter</a></p>` : ""}
    ${zoneNote()}
    <p class="foot-copy">© ${new Date().getFullYear()} ${owner}${creditText ? html` · ${credit ? html`<a href="${credit.href}" ${credit.outside ? html`target="_blank" rel="noopener"` : ""}>${creditText}</a>` : creditText}` : ""}</p>
  </div></footer>`);
}

// ── announcements ticker (home page only) ──────────────────────
async function drawTicker(show) {
  const box = $("#ticker");
  if (!show) return mount(box, "");
  const [site, rows] = await Promise.all([settings(), table("announcements", "sort").catch(() => [])]);
  const today = ukDay(new Date().toISOString());
  const items = rows.filter((a) => a.is_active !== false && a.text && (!a.starts_on || a.starts_on <= today) && (!a.ends_on || a.ends_on >= today));
  if (site.ticker_show === false || !items.length) return mount(box, "");
  const one = (a) => { const url = safeHref(a.url); return url ? html`<a class="ticker-item" href="${url}" ${/^https?:/.test(url) ? html`target="_blank" rel="noopener"` : ""}>${a.text}<i>→</i></a>` : html`<span class="ticker-item">${a.text}</span>`; };
  // The list is written twice so the loop has no gap; the copy is hidden from screen readers.
  mount(box, html`<div class="ticker" role="region" aria-label="Announcements">
    <span class="ticker-label">Announcements</span>
    <div class="ticker-view"><div class="ticker-track">
      <div class="ticker-set">${items.map(one)}</div><div class="ticker-set" aria-hidden="true" inert>${items.map(one)}</div></div></div>
    <button type="button" class="ticker-stop" data-ticker-stop aria-pressed="false" aria-label="Stop the announcements moving" title="Stop / start"><span></span></button>
  </div>`);
  // The speed is set from how wide the announcements really are, so a short list doesn't race across a wide screen.
  const track = $(".ticker-track", box), pace = Math.max(1, Math.min(10, Math.round(Number(site.ticker_pace) || 3)));
  const setPace = () => { track.style.animationDuration = `${Math.max(8, Math.round($(".ticker-set", box).getBoundingClientRect().width / TICKER_PX[pace - 1]))}s`; };
  setPace();
  document.fonts?.ready.then(() => track.isConnected && setPace());
}

/**
 * Page layout for this part of the site: as designed, a right sidebar on every page, or full width.
 * Pages that already have side boxes are handled by the stylesheet; a page without any gets the
 * standard ones (latest results, breaks, rankings) in the #side column next to it.
 */
async function applyLayout(view, page) {
  const shell = $("#shell"), side = $("#side");
  const group = LAYOUT_GROUP(page);
  const mode = group ? layoutFor(group) : "auto";
  view.dataset.layout = mode;
  const add = mode === "sidebar" && !NO_SIDE.has(page) && !view.querySelector(".layout > .sidebar, .layout > aside");
  shell.classList.toggle("has-side", add);
  if (!add) return mount(side, "");
  const [ctx, news, box] = await Promise.all([seasonContext(), articles(), sideBoxData()]);
  // What the page is about (a competition, a league, a team, a player…) decides what the side boxes show.
  const { contextSidebar } = await import("./core/side.js");
  mount(side, await contextSidebar(ctx, news, box, { page, group, about: takeSideContext() }) ?? sidebar(ctx, news, { box }));
}

/** Maintenance mode (Admin → Site settings): visitors see a holding page, anyone logged in sees the site. */
function holdingPage(view, site) {
  view.classList.add("flush");
  mount(view, html`<div class="holding"><img src="${site.logo_url || "/assets/logo.svg"}" alt="">
    <h1>${SITE.name}</h1>
    <p>${site.maintenance_text || "We're making a few improvements to the website. Please check back shortly."}</p>
    <button type="button" class="btn ghost" data-account-open>Officer and captain login</button></div>`);
}

// ── routing ────────────────────────────────────────────────────
let cleanup = null;

// Round 76 (Neil): coming back to a page (the Back button, or the browser's back) puts you where you left it.
// Each page's scroll position is kept in this tab as you leave it; going back restores it once the page has drawn.
const SCROLL_KEY = "sbds-scroll";
const scrollMemo = () => { try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) || "{}"); } catch { return {}; } };
const here = () => location.pathname + location.search;
let routing = false;      // while a page is being drawn, its scroll position isn't real yet — don't keep it
function rememberScroll() {
  if (routing) return;
  try { const m = scrollMemo(); m[here()] = Math.round(window.scrollY); const keys = Object.keys(m); if (keys.length > 60) delete m[keys[0]]; sessionStorage.setItem(SCROLL_KEY, JSON.stringify(m)); } catch { /* not kept */ }
}
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
let restoring = false;   // true while drawing a page reached with Back / Forward

// stay (round 131): the same page drawn again after a save — it comes back at the same place, not at the top.
async function navigate(path, { replace = false, stay = false } = {}) {
  if (path !== location.pathname + location.search + location.hash) {
    if (!replace) rememberScroll();
    history[replace ? "replaceState" : "pushState"](null, "", path);
  }
  restoring = false;
  await renderRoute({ keepPlace: replace, stayAt: stay ? window.scrollY : null });
}

async function refreshShell() {
  invalidate();
  await Promise.all([drawHeader(), drawFooter(), drawFind()]);
}
setNavigator(navigate);
setShellRefresher(refreshShell);

async function renderRoute({ quiet = false, keepPlace = false, stayAt = null } = {}) {
  routing = true;
  // Round 120b (Neil: "make sure the nav bar does not change back to any other variant when I am away from the browser
  // for a while and then come back"). Leaving a page takes its menu-bar look with it (the bar over the home page photo,
  // say). A quiet redraw is the same page again, so the look is put straight back: the bar never shows its other
  // variant while the page's data is fetched, and keeps the right one even if that fetch fails.
  const barLook = quiet ? ["sb-navover", "sb-has-quick"].filter((c) => document.documentElement.classList.contains(c)) : [];
  if (typeof cleanup === "function") cleanup();
  cleanup = null;
  document.documentElement.classList.add(...barLook);
  stopPageText(); stopPageText = () => {};
  document.querySelector(".tw-bar")?.remove(); document.querySelector(".tw-menu")?.remove(); document.body.classList.remove("tw-on");
  document.querySelector(".edit-page")?.remove();
  const view = $("#view");
  if (!quiet) view.className = "";      // (drawn again in place: it keeps its look until then — round 132)
  setMenu(false); closeDrawer(); closeDrops();
  let { page, params } = match(location.pathname);
  // Security → custom login address (Rich, round 22): /login only works while no address of its own is set; the chosen one does.
  if (page === "login" || page === "not-found") {
    const gate = await loginGate(location.pathname);
    if (page === "login" && !gate.login) page = "not-found";
    else if (page === "not-found" && gate.login) page = "login";
  }
  // The dashboard and My area keep the full trail (Home - Admin - Players); public pages get a back arrow.
  crumbs.trail = ["admin", "my", "scorecard", "cup-scorecard"].includes(page);
  document.body.dataset.page = page;
  view.dataset.section = SECTION[page] ?? "";
  document.documentElement.dataset.section = page === "home" ? "home" : SECTION[page] ?? "";   // the menu underlines this part (calm look)
  markBottomNav();
  // Round 73 (Rich: "the whole website refreshing is annoying — you're in the middle of something and suddenly you get the
  // loading screen"): the quiet refresh in the background swaps the page in place, with no blank page and no loading screen.
  if (!quiet) {
    if (stayAt != null) view.style.minHeight = `${view.offsetHeight}px`;   // the page keeps its height while it is drawn again
    mount(view, "");
    mount($("#side"), ""); $("#shell").classList.remove("has-side");
    loaderOn();   // the black loading screen appears only if this takes more than a moment (and, unless chosen, only when the site is first opened)
  }
  trackPageView(location.pathname);
  try {
    let [mod, user, site] = await Promise.all([import(`./pages/${page}.js`), getUser(), settings()]);
    // Two-step login still to do (Security → Two-step login): every page asks for the code first.
    if (user?.mfaNeeded) { const { twoStep } = await import("./pages/login.js"); return twoStep(view); }
    // Round 48: the home page itself is a logged-in person's My Snooker (pages/home.js draws it), so Home no longer
    // jumps to a separate page. /myteam still works for old links and bookmarks: it comes back here.
    document.body.classList.toggle("maintenance", !!site.maintenance_on && !user);
    // Round 130: the announcements bar is in place before the page is drawn, so the page doesn't jump down when it appears.
    await drawTicker(page === "home" && !(site.maintenance_on && !user)).catch(() => {});
    if (site.maintenance_on && !user && page !== "login") return holdingPage(view, site);
    takeEditTarget(); takeSideContext();
    cleanup = await mod.default(view, { params, user, query: new URLSearchParams(location.search) });
    await applyLayout(view, page);
    applySeo(site, location.pathname, { missing: page === "not-found" }).catch(() => {});
    // Side adverts (Admin → Website → Side adverts): everywhere, or only on this venue / team / kind of page.
    if (!["admin", "login", "my", "scorecard", "cup-scorecard", "unsubscribe", "not-found", "market-edit"].includes(page)) placeAds(view, page, params).catch(() => {});
    // Pop-up adverts (home page) and the newsletter sign-up (Admin → Website → Pop-up adverts / Newsletter).
    // Round 111: the welcome set-up comes first for a first-time visitor (then the pop-ups wait for another page).
    if (!["admin", "login", "my", "scorecard", "cup-scorecard", "unsubscribe", "not-found"].includes(page)) {
      // ?welcome=preview shows it to anyone (Admin's preview link); ?welcome=confirmed is where the confirmation email lands.
      const welcome = new URLSearchParams(location.search).get("welcome");
      if (welcome === "confirmed") { toast(user ? "Your email is confirmed — welcome!" : "Your email is confirmed. Log in with your email and password."); history.replaceState(null, "", location.pathname); }
      maybeOnboard(page, site, user, { force: welcome === "preview" }).then((busy) => { if (!busy) { showPopups(page, site, user); offerInstall(); } }).catch(() => {});
    }
    // Round 79: the Master Admin's changes to the wording (Edit → "Edit the wording on this page").
    if (!["admin", "scorecard", "cup-scorecard", "login", "my"].includes(page)) stopPageText = applyPageText(view, page, site);
    drawEditButton(user, page, site);
    keepPage(page, { user, site });
    // "Stuck?" — search the league's rules and the rules of snooker from any scorecard (Rich, round 23).
    if (["scorecard", "cup-scorecard"].includes(page) || (page === "admin" && params.section === "scoreboard")) rulesHelpButton(); else document.querySelector(".rh-btn")?.remove();
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    else if (stayAt != null) {
      const put = () => window.scrollTo(0, Math.min(stayAt, document.documentElement.scrollHeight - window.innerHeight));
      view.style.minHeight = ""; put(); requestAnimationFrame(put);
      setTimeout(() => { routing = false; }, 50);
    }
    else if (restoring && scrollMemo()[here()] > 0) {
      // Back on a page: put it where it was. Pictures and live parts may still be filling in, so try again as it grows.
      const y = scrollMemo()[here()];
      const put = () => window.scrollTo(0, Math.min(y, document.documentElement.scrollHeight - window.innerHeight));
      put(); for (const t of [120, 350, 800]) setTimeout(() => { if (Math.abs(window.scrollY - y) > 4) put(); }, t);
      setTimeout(() => { routing = false; }, 900);
    } else { if (!quiet && !keepPlace) window.scrollTo(0, 0); setTimeout(() => { routing = false; }, 50); }
    restoring = false;
    drawScrollHint();
    try { sessionStorage.removeItem("sbds-reloaded"); } catch { /* fine */ }
  } catch (err) {
    console.error(err);
    routing = false;
    // Round 112: a tab left open while a new version of the website went live still holds some of the old files, and
    // a page from the new version can't use them ("Importing binding name … is not found", "does not provide an
    // export named", "Failed to fetch dynamically imported module"). Load the whole page again, once, to get the new set.
    if (/importing binding name|does not provide an export named|dynamically imported module|error loading dynamically|module script failed/i.test(err?.message ?? "")) {
      let tried = false; try { tried = sessionStorage.getItem("sbds-reloaded") === location.pathname; sessionStorage.setItem("sbds-reloaded", location.pathname); } catch { /* fine */ }
      if (!tried) { location.reload(); return; }
    }
    mount(view, html`<div class="wrap"><div class="notice error">Something went wrong: ${err.message}. <button type="button" class="link-btn" data-reload>Reload the page</button></div></div>`);
  } finally { view.style.minHeight = ""; document.documentElement.classList.add("sb-css"); loaderOff(); window.sbdslStarted = true; document.documentElement.classList.add("sb-started"); }   // sb-started: see index.html     // (the safety net in boot.js stands down)
}

/**
 * Admins and officers get an "Edit this page" button that opens the right part of the dashboard.
 * Round 79 (Neil): for the Master Admin it opens a small choice — the dashboard, or the wording on this page.
 */
function drawEditButton(user, page, site) {
  document.querySelector(".edit-page")?.remove();
  document.querySelector(".tw-menu")?.remove();
  const target = takeEditTarget();
  if (!user || ["admin", "scorecard", "cup-scorecard", "login", "my"].includes(page)) return;
  const master = isMaster(user);
  const dash = target && canOpenSection(user, target.section) ? target : null;
  if (!dash && !master) return;
  const pen = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.2V21h3.8L17.9 9.9l-3.8-3.8Zm17.7-10.4a1 1 0 0 0 0-1.4l-2.1-2.1a1 1 0 0 0-1.4 0l-1.7 1.7 3.8 3.8Z"/></svg>`;
  if (!master) {
    const a = document.createElement("a");
    a.className = "edit-page";
    a.href = dash.href;
    mount(a, html`${pen}<span>${dash.label ?? "Edit this page"}</span>`);
    document.body.append(a);
    return;
  }
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "edit-page"; btn.setAttribute("aria-haspopup", "true"); btn.setAttribute("aria-expanded", "false");
  mount(btn, html`${pen}<span>${dash?.label ?? "Edit this page"}</span>`);
  const menu = document.createElement("div");
  menu.className = "tw-menu"; menu.hidden = true;
  mount(menu, html`${dash ? html`<a href="${dash.href}" data-tw-dash><b>Edit in the dashboard</b><small>${dash.label ?? "This page's settings"}</small></a>` : ""}
    <button type="button" data-tw-start><b>Edit the wording on this page</b><small>Click any heading, line or button and type</small></button>`);
  const close = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute("aria-expanded", String(!menu.hidden)); });
  menu.addEventListener("click", (e) => {
    if (e.target.closest("[data-tw-dash]")) { close(); return; }
    if (e.target.closest("[data-tw-start]")) {
      close(); btn.hidden = true;
      stopPageText(); stopPageText = () => {};
      startTextEditing($("#view"), page, site, { done: () => renderRoute({ quiet: true, keepPlace: true }) });
    }
  });
  const away = (e) => { if (!menu.isConnected) return document.removeEventListener("click", away); if (!menu.hidden && !e.target.closest(".tw-menu, .edit-page")) close(); };
  document.addEventListener("click", away);
  document.body.append(btn, menu);
}

/** Full-size picture viewer for galleries. */
function openLightbox(url) {
  const dlg = document.createElement("dialog");
  dlg.className = "lightbox";
  mount(dlg, html`<img src="${url}" alt=""><button type="button" aria-label="Close">×</button>`);
  dlg.addEventListener("click", () => { dlg.close(); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
}

// Intercept clicks on internal links so pages switch without a full reload.
document.addEventListener("click", async (e) => {
  const a = e.target.closest("a[href]");
  // A safety net for the whole site: a link whose address is a piece of code (javascript:…) never does anything,
  // wherever on the site it was typed in. (The pages don't draw such links either — see safeHref in core/dom.js.)
  if (a && /^\s*(javascript|vbscript)\s*:/i.test(a.getAttribute("href") ?? "")) return e.preventDefault();
  if (e.target.closest("[data-logout]")) {
    await signOut(); forgetPages(); try { sessionStorage.removeItem("sbds-my-snooker-seen"); } catch { /* nothing stored */ }
    closeDrawer(); await drawHeader(); return navigate("/");
  }
  // The bottom bar's More opens the menu, and closes it again when it is already open (like an app's tab).
  if (e.target.closest("[data-menu-open]")) return setMenu(!(e.target.closest(".bnav, .sb-burger") && document.documentElement.classList.contains("menu-open")));
  if (e.target.closest("[data-menu-close]")) return setMenu(false);
  if (e.target.closest("[data-reload]")) return location.reload();
  // Log in (logged out); once logged in the same buttons open the account menu instead (round 51 — one menu, not two).
  if (e.target.closest("[data-account-open]")) { const u = await getUser(); if (u) return openAcctMenu(); setMenu(false); return openAccount(u, { back: e.target.closest("[data-account-open]").dataset.back ?? "" }); }
  // The menu bar's dropdowns: More ▾, and Admin ▾ / Captain ▾ / My account ▾ (on a phone that one opens the phone menu).
  const dropBtn = e.target.closest("[data-drop]");
  if (dropBtn) {
    if (dropBtn.dataset.drop === "acct" && phoneMenu()) return openAcctMenu();
    const open = dropBtn.getAttribute("aria-expanded") !== "true";
    closeDrops(); dropBtn.setAttribute("aria-expanded", String(open));
    const panel = $(`[data-drop-panel="${dropBtn.dataset.drop}"]`); if (panel) panel.hidden = !open;
    return;
  }
  if (!e.target.closest("[data-drop-panel]") || e.target.closest("a, button")) closeDrops();
  // "Show me around" (account menu, footer): the guided tour of the home page (core/guide.js).
  if (e.target.closest("[data-guide-start]")) { e.preventDefault(); setMenu(false); closeDrawer(); return requestGuide(navigate, !!(await getUser())); }
  if (e.target.closest("[data-scroll-down]")) return window.scrollBy({ top: window.innerHeight * 0.8, behavior: "smooth" });
  // The ‹ › buttons of a news strip move it along by most of its width.
  const nsMove = e.target.closest("[data-ns-move]");
  if (nsMove) { const row = nsMove.closest(".news-strip")?.querySelector(".ns-row"); return row?.scrollBy({ left: Number(nsMove.dataset.nsMove) * row.clientWidth * 0.8, behavior: "smooth" }); }
  // Share buttons (articles): the phone's own share sheet, copy the link, or one of the usual places.
  const share = e.target.closest("[data-share]");
  if (share) {
    const url = `${location.origin}${share.dataset.sharePath || location.pathname}`, title = share.dataset.shareTitle || document.title, kind = share.dataset.share;
    const q = encodeURIComponent;
    if (kind === "share" && navigator.share) return navigator.share({ title, url }).catch(() => {});
    if (kind === "share" || kind === "link") {
      try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch { prompt("Copy this link:", url); }
      return;
    }
    const to = { whatsapp: `https://wa.me/?text=${q(`${title} ${url}`)}`, facebook: `https://www.facebook.com/sharer/sharer.php?u=${q(url)}`,
      x: `https://twitter.com/intent/tweet?text=${q(title)}&url=${q(url)}`, email: `mailto:?subject=${q(title)}&body=${q(`${title}\n\n${url}`)}` }[kind];
    if (to) kind === "email" ? (location.href = to) : window.open(to, "_blank", "noopener");
    return;
  }
  // Follow / stop following a team or a player (My Snooker). Logged out: the log in panel opens.
  const follow = e.target.closest("[data-follow]");
  if (follow) {
    const user = await getUser(), [kind, id] = follow.dataset.follow.split(":");
    if (!user) return openAccount(null, { message: "Log in to follow teams and players. They then appear on your own My Snooker page." });
    follow.disabled = true;
    try {
      const on = await toggleFollow(user, kind, id);
      follow.classList.toggle("on", on); follow.setAttribute("aria-pressed", String(on));
      follow.querySelector("span").textContent = on ? "Following" : "Follow";
      toast(on ? "Added to My Snooker" : "Removed from My Snooker");
    } catch (err) { toast(err.message, "error"); }
    follow.disabled = false;
    return;
  }
  if (e.target.closest("[data-to-top]")) return window.scrollTo({ top: 0, behavior: "smooth" });
  const stop = e.target.closest("[data-ticker-stop]");
  if (stop) {
    const paused = stop.closest(".ticker").classList.toggle("paused");
    stop.setAttribute("aria-pressed", String(paused));
    stop.setAttribute("aria-label", paused ? "Start the announcements moving again" : "Stop the announcements moving");
    return;
  }
  const shot = e.target.closest("[data-lightbox]");
  if (shot) return openLightbox(shot.dataset.lightbox);
  if (e.target.closest("[data-search-open]")) { setMenu(false); return openSearch(); }
  if (e.target.closest("[data-install-app]")) { setMenu(false); return installApp(); }
  const resMore = e.target.closest("[data-res-more]");
  if (resMore) { const card = resMore.closest(".res-card"), open = card.classList.toggle("open"); resMore.setAttribute("aria-expanded", String(open)); return; }
  if (e.target.closest("[data-newsletter-open]")) { e.preventDefault(); setMenu(false); return openNewsletter(await settings()); }
  if (e.target.closest("[data-bell]")) { setMenu(false); return openNotifications({ onChange: drawBell }); }
  if (!a || a.target || a.hasAttribute("download") || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || /\.\w+$/.test(url.pathname)) return;
  // A link to /login while the league uses its own login address (Security): the log in panel opens instead.
  if (url.pathname === "/login" && !e.defaultPrevented) {
    e.preventDefault();
    const gate = await loginGate("/login");
    if (!gate.login && !gate.hide_button) { setMenu(false); return openAccount(await getUser()); }
    return navigate(url.pathname + url.search + url.hash);
  }
  if (url.pathname === location.pathname && url.hash) return;
  e.preventDefault();
  navigate(url.pathname + url.search + url.hash);
});
window.addEventListener("popstate", () => { restoring = true; renderRoute(); });
// Leaving by Back: the page being left keeps its place too (for Forward), and a full reload keeps it as well.
window.addEventListener("pagehide", rememberScroll);
let scrollSaveTimer = null;
window.addEventListener("scroll", () => { clearTimeout(scrollSaveTimer); scrollSaveTimer = setTimeout(rememberScroll, 250); }, { passive: true });
document.addEventListener("change", (e) => {
  if (e.target.matches("[data-season-picker]")) navigate(`${location.pathname}?season=${e.target.value}`);
});

// Round 130b: the stylesheets are switched on by boot.js without holding up the loading screen — wait for them before drawing.
await window.sbdslCss;
await Promise.all([drawHeader(), drawFooter(), drawFind()]);
// A reload, or arriving with the browser's back / forward buttons, also returns to the same place.
try { restoring = ["reload", "back_forward"].includes(performance.getEntriesByType("navigation")[0]?.type); } catch { /* top of the page */ }
// Round 132: boot.js may already be showing this page as it looked last time. Then it is drawn again in place, like any
// quiet refresh — no blank page, no loading screen — and stays where the reader has scrolled to.
if (window.sbdslSaved === location.pathname) {
  const view = $("#view"), was = view.offsetHeight;
  view.style.minHeight = `${was}px`;
  renderRoute({ quiet: true, keepPlace: true });
} else renderRoute();

// Round 132: which of the optional pages have something on them — asked once the page is up, so it holds nothing back.
setTimeout(async () => { if (await checkEmpties().catch(() => false)) refreshMenus(); }, 4000);
async function refreshMenus() {
  if (document.documentElement.classList.contains("menu-open") || document.querySelector('[data-drop][aria-expanded="true"]')) return;   // next visit
  await Promise.all([drawHeader(), drawFind()]);
}

// Two round white buttons: "scroll down" on phones while there is more of the page below,
// and "back to top" once you have scrolled down a screen or so.
const arrow = (d) => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const toTop = Object.assign(document.createElement("button"), { type: "button", className: "to-top round-btn" });
toTop.dataset.toTop = "";
toTop.setAttribute("aria-label", "Back to top");
mount(toTop, arrow("M12 7.5 5 14.4l1.4 1.4L12 10.3l5.6 5.5L19 14.4Z"));
const scrollHint = Object.assign(document.createElement("button"), { type: "button", className: "scroll-down round-btn" });
scrollHint.dataset.scrollDown = "";
scrollHint.setAttribute("aria-label", "Scroll down for more");
mount(scrollHint, arrow("M12 16.5 5 9.6l1.4-1.4L12 13.7l5.6-5.5L19 9.6Z"));
document.body.append(scrollHint, toTop);
/** Show "scroll down" only at the top of a page that goes on well below the screen. */
function drawScrollHint() {
  const more = document.documentElement.scrollHeight - window.innerHeight;
  scrollHint.classList.toggle("show", more > 240 && window.scrollY < 80);
}
window.addEventListener("scroll", () => {
  toTop.classList.toggle("show", window.scrollY > 500);
  slimHeader();
  drawScrollHint();
}, { passive: true });
window.addEventListener("resize", drawScrollHint, { passive: true });
setTimeout(drawScrollHint, 1500);   // once pictures and the first page have settled

// Keep the LIVE button current: every minute, and whenever a match changes.
setInterval(refreshLive, 60e3);
subscribe(["fixtures", "competition_matches", "competitions", "live_matches"], refreshLive);
// Always listening: the pop-ups obey the bell, the highest-break celebration obeys Admin → Site settings.
setNoticeWatcher(drawBell);
startNotifications();

// The list of names that opens under a text box as you type (the browser's own does not open on iPhones).
initSuggest();

// A long table of players shows the top ten: "Show all" opens the rest (and closes them again).
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fold-toggle]");
  if (!b) return;
  const box = b.closest("[data-table-fold]"), open = !box.classList.contains("open");
  box.classList.toggle("open", open);
  b.textContent = open ? b.dataset.less : b.dataset.more;
  if (!open) box.scrollIntoView({ block: "nearest" });
});

// Rich, round 44: the Share button next to the back arrow on every public page.
document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-share-page]");
  if (!btn) return;
  const url = location.href.split("#")[0], title = document.title;
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title, url });
    await navigator.clipboard.writeText(url);
    toast("Link copied — paste it anywhere to share this page");
  } catch (err) {
    if (err?.name !== "AbortError") prompt("Copy this link to share the page:", url);
  }
});

// Esc closes the menu bar's dropdowns (and puts the focus back on their button).
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (document.documentElement.classList.contains("menu-open")) { setMenu(false); return; }
  const open = document.querySelector('[data-drop][aria-expanded="true"]');
  if (open) { closeDrops(); open.focus(); }
});

// ── Keeping it up to date (Rich, round 53: the home-screen app showed old news until it was closed) ──
// People rarely close the app — they switch away and come back. So when the website comes back on screen after
// more than 30 seconds away, and every 5 minutes while it is open, the page fetches everything again and is drawn
// afresh where the reader was. Never while someone is typing, in a form, in the dashboard or scoring a match.
// (Round 73: only after 15 minutes away, and never on a timer — see below.)
let awayAt = 0;
const busy = () => !!document.querySelector("input:focus, textarea:focus, select:focus, [contenteditable]:focus, dialog[open], .guide-tip")
  || document.documentElement.classList.contains("menu-open") || document.querySelector('[data-drop][aria-expanded="true"]')
  || /^\/(admin|my|scorecard|cup-scorecard|scoreboard|marketplace\/new|login)/.test(location.pathname) || /\/edit$/.test(location.pathname);
// Round 73: …and never while someone is using the page — only after two minutes without a click, tap, key or scroll.
let lastUse = Date.now();
for (const ev of ["pointerdown", "keydown", "scroll", "touchstart", "wheel"]) addEventListener(ev, () => { lastUse = Date.now(); }, { passive: true, capture: true });
async function quietRefresh({ force = false } = {}) {
  if (busy() || (!force && Date.now() - lastUse < 120e3)) return;
  const y = window.scrollY;
  invalidate();
  // The page keeps its height while it is redrawn, so it cannot jump to the top for a moment (which made the menu bar
  // grow back to full size and shrink again).
  const view = $("#view");
  if (view) view.style.minHeight = `${view.offsetHeight}px`;
  await Promise.all([drawHeader(), drawFooter()]).catch(() => {});
  await renderRoute({ quiet: true }).catch(() => {});
  window.scrollTo(0, y);
  if (view) view.style.minHeight = "";
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { awayAt = Date.now(); return; }
  // Round 73 (Neil: "the website keeps refreshing on its own"): no more refreshing every 5 minutes, and coming back to
  // the website only redraws the page after 15 minutes or more away — silently, in place (no loading screen, no blank
  // page). While the site is open, live scores, results and news arrive on their own (the live updates), so nothing
  // needs reloading under the reader's feet.
  if (awayAt && Date.now() - awayAt > 15 * 60e3) quietRefresh({ force: true });
  awayAt = 0;
});
