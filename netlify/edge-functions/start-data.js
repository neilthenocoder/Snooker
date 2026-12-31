// ─────────────────────────────────────────────────────────────
//  /data/start — everything a page needs to start, in one go (round 132, speed on phones).
//
//  Opening a page used to mean about forty questions from the phone to the database, each one crossing the mobile
//  network (twice: browsers ask permission first when the database is at another address). This runs on Netlify,
//  a few milliseconds from the database: it asks the same questions there and sends the answers as one file.
//  Netlify keeps that file for half a minute, so on a busy match night most visitors don't touch the database at all.
//
//  The browser side is public/js/core/start-data.js: when the website is about to ask the database something that
//  is in this file, it uses the answer from here instead. The questions below are written exactly as the website
//  writes them (js/core/api.js). If one stops matching, or this can't run, nothing breaks: the website asks the
//  database itself, as it always did.
//
//  Only for people who are not logged in, and only what anyone may read: it uses the public (anon) key.
//
//  The file is plain text, two lines per answer: the question, then the answer as the database wrote it.
// ─────────────────────────────────────────────────────────────
const WAIT_MS = 4000;
const env = (k) => { try { return globalThis.Netlify?.env?.get?.(k) ?? Deno.env.get(k) ?? ""; } catch { return ""; } };
let conf = null;
async function connection(request) {
  if (conf) return conf;
  // Always the address and key the browser itself uses.
  const text = await (await fetch(new URL("/js/config.js", request.url), { signal: AbortSignal.timeout(WAIT_MS) })).text();
  const url = text.match(/SUPABASE_URL\s*=\s*"([^"]*)"/)?.[1] || env("SUPABASE_URL"), key = text.match(/SUPABASE_ANON_KEY\s*=\s*"([^"]*)"/)?.[1] || env("SUPABASE_ANON_KEY");
  if (!url || !key) throw new Error("no database");
  return (conf = { url: url.replace(/\/+$/, ""), key });
}

const all = "offset=0&limit=1000";
const table = (name, order) => `${name}?select=*&order=${order}.asc&${all}`;
// The same list as ARTICLE_LIST_116 in js/core/api.js.
const ARTICLES = "id,title,slug,category,more_categories,excerpt,image_url,circle_image_url,published_at,is_published,featured,hub_featured,breaking,awaiting_approval,created_by,author,player_ids,league_id,competition_id,week_ending,cueview,cueview_name,cueview_extra,cueview_featured,video_url,social_image_url,social_description,word_count,story_on,story_title,publish_at,tags,image_focus";
/** `hours` from now, to the last ten minutes (the same as at() in js/core/api.js). */
const at = (hours) => new Date(Math.floor((Date.now() + hours * 3600e3) / 6e5) * 6e5).toISOString();

export default async (request) => {
  if (request.method !== "GET") return new Response("", { status: 405 });
  const home = new URL(request.url).searchParams.get("p") === "home";
  try {
    const c = await connection(request);
    const out = [];
    const headers = { apikey: c.key, Authorization: `Bearer ${c.key}`, Accept: "application/json" };
    /** Ask, keep the answer for the file, and give it back. A question that fails is simply left out. */
    const ask = async (q, body) => {
      try {
        const res = await fetch(`${c.url}/rest/v1/${q}`, { method: body ? "POST" : "GET", headers: body ? { ...headers, "Content-Type": "application/json" } : headers, body, signal: AbortSignal.timeout(WAIT_MS) });
        if (!res.ok) return null;
        const text = (await res.text()).replaceAll("\n", "");     // on one line (inside a text the database writes a new line as \\n)
        out.push(`${body ? `${q} ${body}` : q}\n${text}`);
        return JSON.parse(text);
      } catch { return null; }
    };
    const seasons = ask(table("seasons", "name")), competitions = ask(table("competitions", "sort")), settings = ask(table("settings", "id"));
    const current = seasons.then((s) => s?.find((x) => x.is_current) ?? s?.at(-1) ?? null);
    const FX = "*,frames(*)";
    const jobs = [
      seasons, competitions, settings,
      ...[["leagues", "sort"], ["venues", "name"], ["teams", "name"], ["players", "full_name"], ["sponsors", "sort"], ["pages", "sort"], ["seo_pages", "path"], ["ads", "sort"], ["popups", "sort"], ["notices", "created_at"]].map(([n, o]) => ask(table(n, o))),
      ask(`articles?select=${ARTICLES}&order=published_at.asc&${all}`),
      ask("rpc/login_gate", '{"p_path":"/login"}'),
      ask("live_matches?select=*&order=updated_at.desc"),
      current.then((s) => s && Promise.all([
        ask(`fixtures?select=*,frames(*),breaks(*)&season_id=eq.${s.id}&order=starts_at.asc&${all}`),
        ask(`byes?select=*&season_id=eq.${s.id}&order=bye_on.asc&${all}`),
        ask(`team_withdrawals?select=*&season_id=eq.${s.id}&order=withdrawn_on.asc&${all}`),
      ])),
      // The menu's LIVE button.
      ask(`fixtures?select=*&status=eq.in_progress&${all}`), ask(`competition_matches?select=*&status=eq.in_progress&${all}`),
      ...["fixtures", "competition_matches"].map((t) => ask(`${t}?select=*&starts_at=gte.${at(-36)}&starts_at=lte.${at(36)}&order=starts_at.asc&${all}`)),
    ];
    if (home) jobs.push(
      ask(table("announcements", "sort")), ask(table("key_dates", "starts_on")), ask(table("competition_breaks", "id")),
      Promise.all([current, competitions]).then(([s, list]) => {
        const ids = (list ?? []).filter((x) => !x.season_id || x.season_id === s?.id).map((x) => x.id);
        if (ids.length && ids.length <= 100) return Promise.all(["competition_entries", "competition_matches"].map((t) => ask(`${t}?select=*&competition_id=in.(${ids.join(",")})&${all}`)));
      }),
      // The live & upcoming strip (upcomingMatches in js/core/api.js).
      settings.then(([s]) => {
        const back = at(-Math.max(0, Number(s?.strip_result_hours ?? 48)));
        return Promise.all([
          ask(`fixtures?select=${FX}&starts_at=gte.${at(-12)}&status=neq.postponed&order=starts_at.asc&limit=1000&offset=0`),
          ask(`fixtures?select=${FX}&status=eq.in_progress&${all}`),
          ask(`fixtures?select=${FX}&starts_at=gte.${back}&starts_at=lte.${at(0)}&status=in.(submitted,approved)&order=starts_at.desc&limit=1000&offset=0`),
          ask(`fixtures?select=${FX}&result_at=gte.${back}&status=in.(submitted,approved)&order=result_at.desc&limit=1000&offset=0`),
          ask(`fixtures?select=${FX}&status=eq.postponed&starts_at=gte.${back}&starts_at=lte.${at(168)}&order=starts_at.asc&limit=1000&offset=0`),
          ask(`competition_matches?select=*&starts_at=gte.${at(-12)}&status=neq.postponed&order=starts_at.asc&limit=1000&offset=0`),
          ask(`competition_matches?select=*&result_at=gte.${back}&order=result_at.desc&limit=1000&offset=0`),
          ask(`competition_matches?select=*&status=eq.postponed&starts_at=gte.${back}&starts_at=lte.${at(168)}&order=starts_at.asc&limit=1000&offset=0`),
        ]);
      }).catch(() => null),
    );
    await Promise.all(jobs);
    // Netlify keeps it for 30 seconds, and may hand out that copy for up to 30 more while it makes the next one.
    return new Response(out.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "public, max-age=0, must-revalidate",
      ...(out.length > 10 ? { "Netlify-CDN-Cache-Control": "public, s-maxage=30, stale-while-revalidate=30", "Netlify-Vary": "query=p" } : {}) } });
  } catch { return new Response("", { status: 503, headers: { "cache-control": "no-store" } }); }
};

export const config = { path: "/data/start", cache: "manual" };
