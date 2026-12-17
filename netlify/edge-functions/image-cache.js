// Round 130b (speed, phones): pictures from Netlify's image service (/.netlify/images — see js/core/dom.js) are
// kept by the browser for a year, so a phone doesn't download the same photos again on every visit.
//
// Why here: the photos come from Supabase storage, which sends them with "don't keep" (private, no-cache), and
// Netlify's _headers file doesn't apply to /.netlify/images. Each picture's address never changes its content
// (a new upload always gets a new address), so keeping it a long time is safe.
// Only a picture that came back fine is marked; an error is passed on as it is.
export default async (request, context) => {
  const response = await context.next();
  if (!response.ok) return response;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

export const config = { path: "/.netlify/images", onError: "bypass" };
