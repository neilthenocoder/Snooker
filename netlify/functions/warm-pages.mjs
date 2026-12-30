// Netlify Scheduled Function (round 134, speed): opens the main pages once an hour, from early morning to late evening, so they
// are already drawn (netlify/functions/page) when the first visitor comes, instead of that visitor waiting a second or two.
// What people then see is brought up to date in place, as always. It only reads public pages.
const PAGES = ["/", "/news", "/fixtures", "/results", "/league", "/tables", "/competitions", "/players", "/handicaps", "/venues"];

export default async () => {
  const site = process.env.URL;
  if (!site) return;
  const get = (path) => fetch(`${site}/data/page?path=${encodeURIComponent(path)}`, { signal: AbortSignal.timeout(12000) }).then((r) => r.json()).catch(() => null);
  const home = await get("/");
  // The newest stories too: they are what people open from a shared link.
  const news = [...new Set([...String(home?.parts?.view ?? "").matchAll(/href="(\/news\/[\w-]+)"/g)].map((m) => m[1]))].slice(0, 3);
  const list = [...PAGES.slice(1), ...news];
  for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(get));      // a few at a time, to go easy on the database
};
export const config = { schedule: "12 6-22 * * *" };
