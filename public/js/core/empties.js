// ─────────────────────────────────────────────────────────────
//  NOTHING TO SEE YET (round 132). Visitors were being sent to pages that are still empty: a Marketplace with no
//  adverts, "Sponsor 1" in the footer, info pages that only say "Placeholder", a Facebook button that opens
//  Facebook's own front page. Those links now stay out of the menus, the League page and the footer until there is
//  something behind them, and then appear by themselves — nobody has to switch them on. The pages still work
//  at their own addresses, and anyone logged in still sees every link (that is how the first advert gets added).
// ─────────────────────────────────────────────────────────────
import { safeHref } from "./dom.js";
import { anyRows, table } from "./api.js";

/** An info page still holding the text it came with ("Placeholder — add your privacy policy under Admin…"). */
export const isPlaceholderPage = (p) => {
  const text = String(p?.body ?? "").trim();
  if ((p?.gallery ?? []).some((u) => !/picsum\.photos/.test(u))) return false;      // (picsum: the sample pictures it came with)
  return !text || (/\bplaceholder\b/i.test(text) && text.length < 400);
};
/** "Sponsor 1", "Sponsor 2"… with no logo, web address or words of their own. */
export const isPlaceholderSponsor = (s) => /^sponsor\s*\d*$/i.test(String(s?.name ?? "").trim())
  && ![s.image_url, s.url, s.about, s.photo_url, s.phone, s.email, s.address].some((x) => String(x ?? "").trim());
export const realSponsors = (list) => list.filter((s) => !isPlaceholderSponsor(s));
/** A social media address with a page after the slash ("https://x.com/" on its own is nobody's page). */
export const socialHref = (u) => {
  const href = safeHref(u);
  if (!/^https?:/i.test(href)) return "";
  try { const x = new URL(href); return x.pathname.replace(/\/+$/, "") || x.search ? href : ""; } catch { return ""; }
};

// The pages that are filled from one list: address → [table, only rows where…] (or a question of its own)
const LISTS = {
  "/marketplace": ["market_ads", { status: "approved" }], "/hall-of-fame": ["hall_of_fame"], "/downloads": ["downloads"],
  "/merchandise": ["merchandise"], "/meetings": ["meetings"], "/sponsorship": ["sponsor_packages"],
  "/rules": [async () => (await table("pages", "sort")).some((p) => (p.show_in_rules || p.slug === "rules") && !isPlaceholderPage(p))],
};
const KEY = "sbds-filled";
let filled = null;        // the addresses above that have something on them; null = not known yet
try { filled = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { /* asked for below */ }
const path = (href) => String(href ?? "").split(/[?#]/)[0].replace(/\/+$/, "");
/** Is this link worth showing to a visitor? Until it is known, these few pages are left out, so a menu only ever gains a link. */
export const hasContent = (href) => !(path(href) in LISTS) || !!filled?.includes(path(href));
/** Look again (one tiny question per list). Says whether the answer is different from last time. */
export async function checkEmpties() {
  const found = (await Promise.all(Object.entries(LISTS).map(async ([href, [list, where]]) => (await (typeof list === "function" ? list() : anyRows(list, where)).catch(() => true)) ? href : null))).filter(Boolean);
  const changed = String(found) !== String(filled ?? []);
  filled = found;
  try { localStorage.setItem(KEY, JSON.stringify(found)); } catch { /* asked again next time */ }
  return changed;
}
