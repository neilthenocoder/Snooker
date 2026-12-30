// Round 133 (speed): joins the website's scripts into one piece of text that the server can run
// (netlify/functions/page/page.mjs draws the pages with it, so visitors are sent a finished page instead of an empty one).
// Runs while Netlify builds the site, before minify.mjs. If it can't, the site still works: pages are drawn on the phone.
import { build, transform } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
const out = "netlify/functions/page/site-code.mjs";
let code = "";
try {
  const r = await build({ entryPoints: ["public/js/main.js"], bundle: true, format: "esm", target: "es2022", platform: "browser", write: false, minify: true, legalComments: "none", logLevel: "error",
    define: { "import.meta.url": '"https://site.invalid/js/core/x.js"' },
    plugins: [{ name: "server", setup(b) {
      // The database library: from package.json here, from cdn.jsdelivr.net in the browser.
      b.onResolve({ filter: /^https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/ }, () => b.resolve("@supabase/supabase-js", { resolveDir: process.cwd(), kind: "import-statement" }));
      // The demo database is never needed on the server.
      b.onResolve({ filter: /demo-client\.js$/ }, (a) => ({ path: a.path, namespace: "empty" }));
      b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "export {}" }));
    } }] });
  code = r.outputFiles[0].text;
} catch (e) { console.warn(`site-code: pages will be drawn on the phone only (${e.message.split("\n")[0]})`); }
// Round 134: and the stylesheets, in the order index.html has them (page/styles.mjs picks out what each page needs).
let css = "";
try { for (const f of ["style", "tokens", "sb"]) css += (await transform(await readFile(`public/css/${f}.css`, "utf8"), { loader: "css", minify: true, target: "es2022", legalComments: "none" })).code; }
catch (e) { css = ""; console.warn(`site-code: drawn pages wait for the stylesheets (${e.message.split("\n")[0]})`); }
await writeFile(out, `export default ${JSON.stringify(code)};\nexport const css = ${JSON.stringify(css)};\n`);
console.log(`site-code: ${Math.round(code.length / 1024)} KB, styles ${Math.round(css.length / 1024)} KB`);
