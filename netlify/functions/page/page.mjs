// ─────────────────────────────────────────────────────────────
//  /data/page?path=/… — a public page of the website, already drawn (round 133, speed).
//
//  The website used to send an almost empty page: the phone had to fetch every script and all the data before there
//  was anything to see. This runs the website's own code (site-code.mjs, made by scripts/site-code.mjs) in a pretend
//  browser and gives back what it drew; netlify/edge-functions/social.js puts that into the page it sends. The scripts
//  then take over on the phone and draw the page again in place with the newest data.
//
//  It sees only what a visitor who is not logged in sees, and it can only read: anything that would change the
//  database is refused here. Netlify keeps each drawn page (see CACHE), so this runs at most about once a minute per page.
//  If anything goes wrong the answer is empty and the page is drawn on the phone, as before.
// ─────────────────────────────────────────────────────────────
import { parseHTML } from "linkedom";
import siteCode, { css } from "./site-code.mjs";
import { rulesFor } from "./styles.mjs";
import { ROUTES } from "../../../public/js/core/routes.js";

process.env.TZ = "Europe/London";      // times and dates as they read in St Blazey
const CACHE = "public, durable, s-maxage=60, stale-while-revalidate=86400";
const WAIT_MS = 8000;
// The pages worth drawing here: public, the same for every visitor, and without a scrolled-to place of their own.
const PAGES = /^\/$|^\/(fixtures|league|tables|results|news|competitions|handicaps|players|venues|form|seasons|archive|live|rules|meetings|presentation|in-memoriam)$|^\/(news|team|player|competition|standings|venue|match|shield|page|cup-match)\/[\w-]{1,120}$/;
const PARTS = ["ticker", "site-header", "view", "side", "site-find", "site-footer"];
const SHELL = `<!doctype html><html lang="en-GB"><head><title></title></head><body><div id="boot" class="boot"><img alt=""></div><div id="ticker"></div><div id="site-header"></div><div id="shell"><main id="view"></main><div id="side"></div></div><div id="site-find"></div><div id="site-footer"></div></body></html>`;

const known = ROUTES.map(([path]) => new RegExp(`^${path.replace(/:\w+/g, "[^/]+")}$`));
export const isAddress = (path) => known.some((r) => r.test(path));

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
let program = null;

/** Everything the website's code expects a browser to have. What a page looks like can't be measured here, so sizes are 0. */
function browser(href) {
  const { window: w, document } = parseHTML(SHELL);
  const nothing = () => {}, timers = new Set();
  let closed = false;
  const trouble = { count: 0 };      // questions the database did not answer: then "not found" can't be trusted
  const later = (f, ms, ...a) => {
    if (closed) return 0;
    const t = setTimeout(() => { timers.delete(t); try { f(...a); } catch { /* not on the page */ } }, ms);
    timers.add(t); return t;
  };
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
  class Watcher { observe() {} unobserve() {} disconnect() {} }
  const get = (input, init = {}) => {
    const url = String(input?.url ?? input);
    const reads = (init.method ?? "GET").toUpperCase() === "GET" || url.endsWith("/rpc/login_gate");
    if (closed || !reads || !/^https:\/\/[a-z0-9]+\.supabase\.co\/rest\/v1\//.test(url)) return Promise.reject(new Error("not from here"));
    return fetch(url, { ...init, signal: AbortSignal.timeout(WAIT_MS) }).then((r) => { if (!r.ok) trouble.count++; return r; }, (e) => { trouble.count++; throw e; });
  };
  const g = {
    document, location: new URL(href), history: { state: null, scrollRestoration: "auto", replaceState: nothing, pushState: nothing }, localStorage: store(), sessionStorage: store(),
    navigator: { userAgent: "server", onLine: true, language: "en-GB", maxTouchPoints: 0 }, screen: { width: 1280, height: 900 }, innerWidth: 1280, innerHeight: 900, scrollX: 0, scrollY: 0,
    matchMedia: () => ({ matches: false, addEventListener: nothing, removeEventListener: nothing }), getComputedStyle: () => ({ getPropertyValue: () => "" }),
    requestAnimationFrame: (f) => later(f, 0), cancelAnimationFrame: clearTimeout, requestIdleCallback: (f) => later(f, 1), setTimeout: later, clearTimeout, setInterval: () => 0, clearInterval: nothing,
    ResizeObserver: Watcher, IntersectionObserver: Watcher, MutationObserver: Watcher, addEventListener: nothing, removeEventListener: nothing, dispatchEvent: nothing, scrollTo: nothing, scrollBy: nothing,
    WebSocket: class { close() {} send() {} addEventListener() {} }, Element: w.Element, HTMLElement: w.HTMLElement, Node: w.Node, Event: w.Event, CustomEvent: w.CustomEvent,
    performance: { now: () => performance.now(), getEntriesByType: () => [], mark: nothing }, console: { log: nothing, info: nothing, debug: nothing, warn: nothing, error: nothing }, fetch: get,
  };
  const win = { ...g, sbdslServer: true };
  Object.assign(g, { window: win, self: win, globalThis: win }); win.window = win.self = win;
  document.fonts ??= { ready: Promise.resolve() };
  const proto = w.HTMLElement.prototype;
  for (const p of ["offsetHeight", "offsetWidth", "clientWidth", "clientHeight", "scrollWidth", "scrollHeight", "scrollLeft", "scrollTop"]) if (!(p in proto)) Object.defineProperty(proto, p, { get: () => 0, set: nothing, configurable: true });
  for (const p of ["scrollTo", "scrollBy", "scrollIntoView", "focus"]) proto[p] ??= nothing;
  proto.getBoundingClientRect ??= () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 });
  return { g, win, document, trouble, close: () => { closed = true; timers.forEach(clearTimeout); } };
}

/** Draws one page; null if it can't be drawn (or isn't there). */
export async function draw(href, cookie = "") {
  if (!siteCode) return null;
  const { g, win, document, trouble, close } = browser(href);
  // The first answers in one file, as on the phone (js/boot.js): far fewer trips to the database.
  const at = new URL(href);
  win.sbdslStart = fetch(`${at.origin}/data/start?p=${at.pathname === "/" ? "home" : "page"}`, { signal: AbortSignal.timeout(3000), headers: cookie ? { cookie } : {} })
    .then((r) => (r.ok && /^text\/plain/.test(r.headers.get("content-type") ?? "") ? r.text() : "")).catch(() => "");
  const names = Object.keys(g);
  program ??= new AsyncFunction(...names, siteCode);
  let failed = false;
  const t0 = performance.now();
  try {
    program(...names.map((k) => g[k])).catch(() => { failed = true; });
    while (!win.sbdslStarted && !failed && performance.now() - t0 < WAIT_MS) await new Promise((r) => setTimeout(r, 10));
    const page = document.body.dataset.page, view = document.getElementById("view"), root = document.documentElement;
    // Round 134: a team, article… that isn't there: the edge function answers "404 not found", so search engines drop it.
    if (!failed && win.sbdslStarted && !trouble.count && view.querySelector(".nf")) return { missing: true };
    if (failed || !win.sbdslStarted || !page || page === "not-found" || view.querySelector(".nf, .notice.error") || document.body.classList.contains("maintenance")) return null;
    await new Promise((r) => setTimeout(r, 20));       // the LIVE button and the like, filled in straight after
    document.querySelectorAll("script").forEach((x) => x.remove());      // drawn pages are only ever something to look at
    return {
      at: Date.now(), css: rulesFor(document, css), page, root: root.dataset.section ?? "", html: root.className.split(/\s+/).filter((c) => c && !["sb-started", "sb-scrolled", "sb-css"].includes(c)),
      vars: String(root.getAttribute("style") ?? "").split(";").filter((x) => x.trim() && !/^\s*--(header|fh|hdr)/.test(x)).join(";"),
      fonts: [...document.querySelectorAll("link[data-brand-font]")].map((l) => l.getAttribute("href")).filter((h) => /^https:\/\/fonts\.googleapis\.com\//.test(h ?? "")),
      view: view.className, layout: view.dataset.layout ?? "", section: view.dataset.section ?? "", shell: document.getElementById("shell").className,
      parts: Object.fromEntries(PARTS.map((id) => [id, document.getElementById(id).innerHTML])),
    };
  } finally { close(); }
}

export default async (request) => {
  const url = new URL(request.url), path = (url.searchParams.get("path") ?? "").replace(/(.)\/+$/, "$1");
  const none = () => new Response("null", { headers: { "content-type": "application/json", "cache-control": "no-store", "Netlify-CDN-Cache-Control": "public, s-maxage=20", "Netlify-Vary": "query=path" } });
  const missing = () => new Response('{"missing":true}', { headers: { "content-type": "application/json", "cache-control": "no-store", "Netlify-CDN-Cache-Control": "public, durable, s-maxage=300", "Netlify-Vary": "query=path" } });
  if (request.method === "GET" && path.startsWith("/") && !isAddress(path)) return missing();
  if (request.method !== "GET" || !PAGES.test(path)) return none();
  const drawn = await draw(`${url.origin}${path}`, url.hostname.includes("--") ? request.headers.get("cookie") ?? "" : "").catch(() => null);
  if (!drawn) return none();
  if (drawn.missing) return missing();
  return new Response(JSON.stringify(drawn), { headers: { "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff", "x-robots-tag": "noindex",
    "cache-control": "public, max-age=0, must-revalidate", "Netlify-CDN-Cache-Control": CACHE, "Netlify-Vary": "query=path" } });
};
export const config = { path: "/data/page" };
