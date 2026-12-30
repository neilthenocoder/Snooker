// ─────────────────────────────────────────────────────────────
//  THE FIRST ANSWERS, ALL AT ONCE (round 132, speed on phones). js/boot.js fetches /data/start — one file with
//  everything a page needs to start (netlify/edge-functions/start-data.js) — while the scripts are still arriving.
//  Every question the website asks the database goes through startFetch() below: if the answer is in that file it is
//  used, otherwise the question goes to the database as usual. The answers are only for getting the page up: once it
//  is showing (or after 20 seconds) an answer already used is never used again, so anything asked again (a live score, a refresh) always comes fresh from the database.
//  Logged in: never used (what you may see can be different). No file, or a slow one: nothing changes.
// ─────────────────────────────────────────────────────────────
const FRESH_MS = 20000;      // after this the file is forgotten
const WAIT_MS = 4000;        // never wait longer than this for the file
const started = Date.now();
const used = new Set();
let answers = null, gone = !globalThis.sbdslStart;
const file = gone ? null : Promise.race([globalThis.sbdslStart, new Promise((no) => setTimeout(no, WAIT_MS))]).then((text) => {
  const lines = String(text || "").split("\n");
  if (lines.length < 2) { gone = true; return; }
  answers = new Map();
  for (let i = 0; i + 1 < lines.length; i += 2) answers.set(lines[i], lines[i + 1]);
}).catch(() => { gone = true; });

/** Used by the database library in place of fetch(). */
export function startFetch(anonKey) {
  const mark = "/rest/v1/";
  return async (input, init = {}) => {
    const url = typeof input === "string" ? input : String(input?.url ?? input), i = url.indexOf(mark), method = (init.method ?? "GET").toUpperCase();
    const gate = method === "POST" && url.endsWith("/rpc/login_gate");
    if (!gone && i > 0 && (method === "GET" || gate) && Date.now() - started < FRESH_MS
      && new Headers(init.headers).get("authorization") === `Bearer ${anonKey}`) {
      await file;
      let q = url.slice(i + mark.length); try { q = decodeURIComponent(q); } catch { /* as it is */ }
      if (gate) q += ` ${init.body}`;
      const hit = answers?.get(q);
      if (hit !== undefined && !(globalThis.sbdslStarted && used.has(q))) {
        used.add(q);
        // "maybeSingle" asks for one row rather than a list; those questions are not in the file.
        return new Response(hit, { status: 200, headers: { "content-type": "application/json; charset=utf-8" } });
      }
    }
    return fetch(input, init);
  };
}
