// ─────────────────────────────────────────────────────────────
//  SOCIAL PREVIEWS AND APP ICONS — runs on Netlify in front of every page.
//
//  When a link to the website is shared (Facebook, WhatsApp, X, iMessage, Slack…), the service
//  reads the page's <head> without running any JavaScript. This puts the right title, text and
//  picture there before the page goes out:
//    • a news article (/news/<slug>): its own Social preview (Admin → News → the article), or
//      its headline, intro and picture;
//    • a page with its own settings under Admin → Website → SEO (Rich, round 22): its title,
//      description and picture, and "noindex" when it is kept out of search engines;
//    • the standard pages, and each team, player, competition, venue, league table and info page (round 132): a
//      title and a sentence of their own, so a shared link says what it opens;
//    • every other page: Admin → Website → SEO → Site settings (the same as Site settings → Sharing).
//  The page's language (<html lang="…">) comes from there too.
//  It also fills in the icons a phone uses for "Add to Home Screen" and an installed app
//  (Admin → Branding → App icon), and the favicon — in the page and in /manifest.webmanifest.
//
//  Where the database is: SUPABASE_URL / SUPABASE_ANON_KEY in Netlify's environment variables if
//  they are set, otherwise read from public/js/config.js (the same public values the browser uses).
//  What it reads is public anyway: the site settings and published articles.
//  If anything goes wrong — the database is slow or unreachable, a column is missing — the page
//  goes out exactly as it is in index.html. It never stops a page from loading.
// ─────────────────────────────────────────────────────────────
const TTL_MS = 60_000;        // the site settings are asked for at most once a minute
const WAIT_MS = 800;          // never hold a page up longer than this (Round 128: was 1.5 s)
// Round 128 (speed): the finished page is kept on Netlify's servers for 5 minutes (and, after that, handed out
// at once while a fresh copy is made), so a visitor no longer waits for this function to ask the database.
// A new deploy clears it. Changes under Admin → SEO / Site settings reach shared links within about 5 minutes.
const CDN_CACHE = "public, s-maxage=300, stale-while-revalidate=604800";
const DRAWN_CACHE = "public, s-maxage=60, stale-while-revalidate=86400";      // round 133: with the page drawn in it
const DEFAULT_TEXT = "Fixtures, results, league tables, breaks and rankings for the St Blazey and District Snooker League, established 1941.";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const env = (k) => { try { return globalThis.Netlify?.env?.get?.(k) ?? Deno.env.get(k) ?? ""; } catch { return ""; } };
const web = (u) => (/^https?:\/\//i.test(String(u ?? "").trim()) ? String(u).trim() : "");
const short = (text, n = 200) => { const t = String(text ?? "").replace(/\[[a-z]+\]/gi, " ").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : t; };

let conf = null, confAt = 0;

async function connection(request) {
  if (conf && Date.now() - confAt < TTL_MS * 10) return conf;
  let url = env("SUPABASE_URL"), key = env("SUPABASE_ANON_KEY"), name = "";
  try {
    const text = await (await fetch(new URL("/js/config.js", request.url), { signal: AbortSignal.timeout(WAIT_MS) })).text();
    url ||= text.match(/SUPABASE_URL\s*=\s*"([^"]*)"/)?.[1] ?? "";
    key ||= text.match(/SUPABASE_ANON_KEY\s*=\s*"([^"]*)"/)?.[1] ?? "";
    name = text.match(/name:\s*"([^"]+)"/)?.[1] ?? "";
  } catch { /* use what the environment gave */ }
  conf = { url: url.replace(/\/+$/, ""), key, name: name || "St Blazey and District Snooker League" };
  confAt = Date.now();
  return conf;
}

async function rows(c, query) {
  if (!c.url || !c.key) return [];
  const res = await fetch(`${c.url}/rest/v1/${query}`, { headers: { apikey: c.key, Authorization: `Bearer ${c.key}`, Accept: "application/json" }, signal: AbortSignal.timeout(WAIT_MS) });
  return res.ok ? res.json() : [];
}

/** Round 128: once something has been fetched it is answered from memory straight away; when it is older than a
 *  minute a fresh copy is fetched in the background for the next page (instead of the page waiting for it). */
function remembered(get) {
  let value = null, at = 0, pending = null;
  const refresh = (c) => (pending ??= get(c).then((v) => { value = v; at = Date.now(); return v; }).finally(() => { pending = null; }));
  return (c) => {
    if (value === null) return refresh(c);
    if (Date.now() - at > TTL_MS) refresh(c).catch(() => {});
    return Promise.resolve(value);
  };
}

/** The site settings row. */
const settings = remembered(async (c) => (await rows(c, "settings?select=*&limit=1"))[0] ?? {});

/** Every page's own SEO settings (Admin → Website → SEO). */
const seoRows = remembered(async (c) => { const r = await rows(c, "seo_pages?select=*"); return Array.isArray(r) ? r : []; });
const norm = (path) => (String(path || "/").replace(/\/+$/, "") || "/").toLowerCase();

// Round 132: what each standard page is called and what is on it. (Admin → SEO still wins where it has been filled in.)
const PAGES = {
  "/news": ["News", "The latest news, match reports and competition results from the league."],
  "/fixtures": ["Fixtures", "Every team in the league, with its fixtures and results."],
  "/results": ["Results", "The latest league and cup results, frame by frame."],
  "/league": ["Our League", "League tables, players, handicaps, venues, rules and past seasons."],
  "/tables": ["League tables", "This season's tables for every league."],
  "/competitions": ["Competitions", "The league's cups and knockouts: draws, results and round dates."],
  "/live": ["Live scores", "Matches being played now, and what is coming up next."],
  "/scoreboard": ["Live scoreboard", "Matches scored ball by ball, as they happen."],
  "/calendar": ["Calendar", "Every league match, cup round and key date, month by month."],
  "/players": ["Our Players", "Every team's players, with their results, breaks and rankings."],
  "/seasons": ["Seasons", "Fixtures, results, tables, rankings and breaks for every season."],
  "/archive": ["Season archive", "The roll of honour: past seasons' champions, tables and highest breaks."],
  "/handicaps": ["Handicaps", "Every player's current handicap."],
  "/form": ["Form guide", "Who is in form: every player and team marked out of 10 from their last six matches."],
  "/venues": ["Venues", "The clubs and venues the league plays at, and how to find them."],
  "/rules": ["Rules", "The league's rules and the rules of the game."],
  "/meetings": ["Meetings", "The AGM and committee meetings: dates, agendas and minutes."],
  "/presentation": ["Presentation night", "The winners and runners-up of every league and competition."],
  "/season-review": ["Season review", "The season at a glance: honours, top players and the numbers."],
  "/wrapped": ["Season wrapped", "The season in numbers."],
  "/in-memoriam": ["Sadly no longer with us", "Remembering the players and friends the league has lost."],
  "/hall-of-fame": ["Hall of Fame", "The players, teams and moments that made the league."],
  "/marketplace": ["Marketplace", "Cues, cases and kit for sale between players."],
  "/merchandise": ["Merchandise", "League shirts and more, and how to order."],
  "/downloads": ["Downloads", "Posters, rules and forms to print."],
  "/sponsorship": ["Sponsor the league", "How a business can support local snooker."],
  "/enter": ["Enter a competition", "Sign up for the league's competitions."],
  "/cueview": ["Send in your CueView", "Players: answer the CueView questions for your own player page."],
  "/support": ["Contact the league", "Send the league a question or a problem."],
  "/newsletter": ["Newsletter", "Sign up to the league's newsletter."],
};
PAGES["/teams"] = PAGES["/fixtures"];
// Pages about one thing: the address → [the table, the columns, how to say it].
const ABOUT = {
  team: ["teams", "name,logo_url", (r) => [r.name, `${r.name}: fixtures, results, squad and league position.`, r.logo_url,
    (o) => ({ "@type": "SportsTeam", name: r.name, sport: "Snooker", ...(web(r.logo_url) ? { logo: r.logo_url } : {}), memberOf: { "@id": `${o}/#league` }, up: ["Fixtures", "/fixtures"] })]],
  match: ["fixtures", "starts_at,status,season_id,home:teams!fixtures_home_team_id_fkey(*),away:teams!fixtures_away_team_id_fkey(*),venue:venues(name,address)", (r) => r.home && r.away && [`${r.home.name} v ${r.away.name}`,
    `${r.home.name} v ${r.away.name}, ${new Date(r.starts_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })}: ${r.status === "approved" ? "the result, every frame and the breaks" : "when, where and earlier meetings"}.`, "",
    (o) => { const side = (t) => ({ "@type": "SportsTeam", name: t.name, url: `${o}/team/${t.slug}` });
      return { "@type": "SportsEvent", name: `${r.home.name} v ${r.away.name}`, sport: "Snooker", startDate: r.starts_at, homeTeam: side(r.home), awayTeam: side(r.away), organizer: { "@id": `${o}/#league` },
        eventStatus: `https://schema.org/${[r.home, r.away].some((t) => t.pulled_out?.[r.season_id]) && r.status !== "approved" ? "EventCancelled" : r.status === "postponed" ? "EventPostponed" : "EventScheduled"}`, ...(r.venue ? { location: { "@type": "Place", name: r.venue.name, ...(r.venue.address ? { address: r.venue.address } : {}) } } : {}), up: ["Fixtures", "/fixtures"] }; }], "code"],
  player: ["players", "full_name,avatar_url", (r) => [r.full_name, `${r.full_name}: results, breaks, ranking and competitions.`, r.avatar_url]],
  competition: ["competitions", "name", (r) => [r.name, `${r.name}: the draw, results and round dates.`]],
  draw: ["competitions", "name", (r) => [`${r.name} draw`, `${r.name}: the draw, results and round dates.`]],
  venue: ["venues", "name", (r) => [r.name, `${r.name}: address, directions and the teams that play there.`]],
  standings: ["leagues", "name", (r) => [r.name, `${r.name}: the full table, player rankings and breaks.`]],
  page: ["pages", "title,summary", (r) => [r.title, r.summary]],
};
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** [title, text, picture] for a page about one team, player… or null. */
async function about(c, path) {
  const m = path.match(/^\/(\w+)\/([^/]+)$/), kind = m && Object.hasOwn(ABOUT, m[1]) ? ABOUT[m[1]] : null;
  if (!kind) return null;
  const [table, cols, say, column = "slug"] = kind, key = decodeURIComponent(m[2]);
  const [r] = await rows(c, `${table}?select=${cols}&${UUID.test(key) ? "id" : column}=eq.${encodeURIComponent(key)}&limit=1`);
  return r ? say(r) : null;
}

// Round 134 (search engines): what a page is about, in the form search engines read (schema.org), beside the ordinary page.
const LEAGUE = (origin, name, logo) => ({ "@type": "SportsOrganization", "@id": `${origin}/#league`, name, url: `${origin}/`, sport: "Snooker", ...(logo ? { logo } : {}) });
const crumbs = (origin, list) => ({ "@type": "BreadcrumbList", itemListElement: list.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${origin}${path}` })) });
function structured({ origin, path, league, logo, article, thing, image, text }) {
  const org = LEAGUE(origin, league, logo), here = `${origin}${path}`, graph = [];
  if (path === "/") graph.push({ "@type": "WebSite", name: league, url: `${origin}/`, publisher: { "@id": org["@id"] } }, org);
  else if (article) graph.push({ "@type": "NewsArticle", headline: String(article.title ?? "").slice(0, 110), description: text, ...(image ? { image: [image] } : {}), datePublished: article.published_at,
    author: article.author ? { "@type": "Person", name: article.author } : { "@id": org["@id"] }, publisher: { "@id": org["@id"] }, mainEntityOfPage: here }, org, crumbs(origin, [["Home", "/"], ["News", "/news"], [article.title, path]]));
  else if (thing?.[3]) { const { up, ...about } = thing[3](origin); graph.push({ url: here, ...about }, org, crumbs(origin, [["Home", "/"], up, [thing[0], path]])); }
  return graph.length ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>` : "";
}

/** The lines between <!--social--> and <!--/social--> in index.html, filled in for this page. */
function head({ title, text, image, url, canonical, type, favicon, apple, noindex, data }) {
  return [
    noindex ? `<meta name="robots" content="noindex, nofollow">` : "",
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(text)}">`,
    canonical ? `<link rel="canonical" href="${esc(canonical)}">` : "",
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:site_name" content="${esc(conf.name)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(text)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    image ? `<meta property="og:image" content="${esc(image)}">` : "",
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(text)}">`,
    image ? `<meta name="twitter:image" content="${esc(image)}">` : "",
    favicon ? `<link rel="icon" href="${esc(favicon)}">` : "",
    apple ? `<link rel="apple-touch-icon" href="${esc(apple)}">` : "",
    data ?? "",
  ].filter(Boolean).join("\n  ");
}

/** Round 133 (speed): the page already drawn by netlify/functions/page, or null — then the phone draws it, as before. */
const DRAW_WAIT_MS = 3000;
async function drawnPage(request, path) {
  const { origin, hostname } = new URL(request.url), cookie = request.headers.get("cookie");
  // A deploy preview sits behind the Netlify login: ask as the person looking at it. (Never on the live website.)
  const preview = hostname.endsWith(".netlify.app") && hostname.includes("--") && cookie;
  const res = await fetch(`${origin}/data/page?path=${encodeURIComponent(path)}`, { signal: AbortSignal.timeout(DRAW_WAIT_MS), headers: preview ? { cookie } : {} });
  const d = res.ok ? await res.json() : null;
  return d?.parts?.view || d?.missing ? d : null;
}
const NOT_DRAWN = /^\/(admin|my|myteam|mysnooker|captain|login|scorecard|cup-scorecard|scoreboard|unsubscribe|newsletter|support|enter|cueview|marketplace|calendar)(\/|$)/;
/** Puts the drawn page into the empty boxes of index.html. (js/boot.js shows it as soon as the styles are there.) */
function fill(page, d) {
  const box = (html, id, attrs = "") => { const i = html.indexOf(` id="${id}"`), j = html.indexOf(">", i) + 1; return i < 0 ? html : `${html.slice(0, j - 1)}${attrs}>${d.parts[id] ?? ""}${html.slice(j)}`; };
  let out = page;
  for (const id of ["site-footer", "site-find", "side"]) out = box(out, id);
  out = box(out, "view", ` class="${esc(d.view)}" data-layout="${esc(d.layout)}" data-section="${esc(d.section)}"`);
  out = out.replace('<div id="shell"', () => `<div id="shell" class="${esc(d.shell)}"`);
  for (const id of ["site-header", "ticker"]) out = box(out, id);
  // The scripts wait until the page is on the screen, so they don't share the connection with its styles: js/boot.js
  // starts them (and asks for the files they need) straight after.
  out = out.replace(/<link rel="modulepreload" href=/g, '<link data-later="modulepreload" href=').replace(/<script type="module" src="([^"]+)"><\/script>/, (_, src) => `<script type="text/plain" data-main="${src}"></script>`);
  // Round 134: the page's own few rules come with it, so it shows as soon as it arrives; the full stylesheets follow quietly.
  if (d.css) out = out.replace(/\s*<link rel="preload" as="style" href="\/[^>]*>/g, "").replace("<link data-css", () => `<style data-drawn-css>${d.css}</style>\n  <link data-css`);
  return out.replace("<body>", () => `<body data-page="${esc(d.page)}">`)
    .replace(/<html lang="([^"]*)">/, (_, lang) => `<html lang="${lang}" class="${esc(d.html.join(" "))}" data-theme="light" data-section="${esc(d.root)}" data-drawn="${Number(d.at) || 0}" style="${esc(d.vars)}">`)
    .replace("</head>", () => `${(d.fonts ?? []).map((h) => `<link rel="stylesheet" data-brand-font href="${esc(h)}" media="print">`).join("")}</head>`);
}

export default async (request, context) => {
  const url = new URL(request.url);
  if (request.method !== "GET") return context.next();
  const response = await context.next();

  // The app's name, colours and icons for "Add to Home Screen" / install.
  if (url.pathname === "/manifest.webmanifest") {
    try {
      const c = await connection(request), s = await settings(c).catch(() => ({})), icons = s.app_icons ?? {};
      if (!web(icons.i192) || !web(icons.i512)) return response;
      const manifest = await response.json();
      manifest.icons = [
        { src: icons.i192, sizes: "192x192", type: "image/png", purpose: "any" },
        { src: icons.i512, sizes: "512x512", type: "image/png", purpose: "any" },
        ...(web(icons.maskable) ? [{ src: icons.maskable, sizes: "512x512", type: "image/png", purpose: "maskable" }] : []),
      ];
      return new Response(JSON.stringify(manifest, null, 2), { status: 200, headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=300" } });
    } catch { return response; }
  }

  if (!(response.headers.get("content-type") ?? "").includes("text/html")) return response;
  let page = null;
  const asItWas = () => new Response(page, { status: response.status, headers: response.headers });
  try {
    page = await response.text();
    if (!page.includes("<!--social-->")) return asItWas();
    const c = await connection(request);
    const slug = url.pathname.match(/^\/news\/([^/]+)\/?$/)?.[1];
    // Round 128: the three questions go to the database together, not one after the other.
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const wantsDrawn = !url.search && !NOT_DRAWN.test(path);      // (a chosen season or filter is drawn on the phone)
    const [s, seoList, article, thing, drawn] = await Promise.all([
      settings(c).catch(() => ({})),
      seoRows(c).catch(() => []),
      slug ? rows(c, `articles?select=*&slug=eq.${encodeURIComponent(decodeURIComponent(slug))}&is_published=eq.true&limit=1`).then((r) => r[0] ?? null).catch(() => null) : null,
      about(c, path).catch(() => null),
      wantsDrawn ? drawnPage(request, path).catch(() => null) : null,
    ]);
    const own = seoList.find((r) => norm(r.path) === norm(url.pathname));
    const siteTitle = String(s.social_title ?? "").trim() || conf.name;
    const siteText = String(s.social_description ?? "").trim() || DEFAULT_TEXT;
    const siteImage = web(s.social_image_url);
    const icons = s.app_icons ?? {};
    const meta = article ? {
      title: `${article.title} | ${siteTitle}`,
      text: short(article.social_description || article.excerpt || article.lead || article.body) || siteText,
      image: web(article.social_image_url) || web(article.image_url) || web(article.circle_image_url) || siteImage,
      type: "article",
    } : { title: siteTitle, text: siteText, image: siteImage, type: "website" };
    const std = article ? null : thing ?? (Object.hasOwn(PAGES, path) ? PAGES[path] : null);
    if (std?.[0]) Object.assign(meta, { title: `${std[0]} | ${siteTitle}`, text: short(std[1]) || siteText, image: web(std[2]) || siteImage });
    if (own) Object.assign(meta, { title: String(own.title ?? "").trim() || meta.title, text: String(own.description ?? "").trim() || meta.text, image: web(own.image_url) || meta.image, noindex: !!own.noindex });
    const missing = !!drawn?.missing && response.status === 200;
    if (missing) Object.assign(meta, { title: `Page not found | ${siteTitle}`, noindex: true });
    const data = missing || meta.noindex ? "" : structured({ origin: url.origin, path, league: conf.name, logo: web(icons.i512) || web(icons.i192), article, thing, image: meta.image, text: meta.text });
    const filled = head({ ...meta, data, url: `${url.origin}${url.pathname}`, canonical: missing ? "" : `${url.origin}${path === "/teams" ? "/fixtures" : path}`,
      favicon: web(s.favicon_url) || web(icons.i192), apple: web(icons.apple) });     // only what was uploaded: no stand-in logo
    const lang = /^[a-z]{2,3}(-[A-Za-z]{2})?$/.test(String(s.site_language ?? "")) ? s.site_language : "en-GB";
    const plain = page.replace(/<!--social-->[\s\S]*?<!--\/social-->/, () => `<!--social-->\n  ${filled}\n  <!--/social-->`)   /* a function, so "$&" or "$'" in a headline is only ever text */.replace(/<html lang="[^"]*">/, `<html lang="${lang}">`);
    const out = drawn && !missing ? fill(plain, drawn) : plain;
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    // (A page that could not be drawn this time is only kept for a moment, so the next visitor gets it drawn.)
    if (response.status === 200) headers.set("Netlify-CDN-Cache-Control", missing ? "public, s-maxage=60" : drawn ? DRAWN_CACHE : wantsDrawn ? "public, s-maxage=5" : CDN_CACHE);
    return new Response(out, { status: missing ? 404 : response.status, headers });      // (the website still shows its own "not found" page)
  } catch {
    return page === null ? response : asItWas();
  }
};

export const config = {
  path: "/*",
  excludedPath: ["/js/*", "/css/*", "/assets/*", "/data/*", "/v/*", "/.netlify/*", "/robots.txt", "/sitemap.xml", "/_headers", "/_redirects"],
  onError: "bypass",
  cache: "manual",      // Round 128: lets Netlify keep the finished page (see CDN_CACHE above)
};
