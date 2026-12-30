// Round 130 (speed): makes the website's own stylesheets and scripts smaller before Netlify publishes them —
// the notes, blank lines and long names are taken out, so phones download much less. The code does exactly the same.
//
// It runs ONLY on Netlify, while it builds the site (netlify.toml → command), on Netlify's own copy of the files.
// The files in this repo are never changed: you keep reading and editing the full, commented versions.
// If you drag the "public" folder onto Netlify by hand, nothing breaks — the files are just not made smaller.
//
// Each file is made smaller on its own; the copy visitors get is also joined together (see the end of this file).
// If a file can't be made smaller for any reason, it is left as it is and the build carries on.
import { readdir, readFile, writeFile, cp, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, extname, dirname, relative, resolve } from "node:path";
import { build, transform } from "esbuild";

const root = process.argv[2] ?? "public";
async function* files(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if ([".js", ".css"].includes(extname(e.name))) yield p;
  }
}
const sum = createHash("sha256");
let before = 0, after = 0, count = 0;
for await (const p of files(root)) {
  if (p.startsWith(join(root, "v"))) continue;
  const src = await readFile(p, "utf8");
  try {
    const { code } = await transform(src, { loader: extname(p) === ".css" ? "css" : "js", minify: true, target: "es2022", legalComments: "none" });
    await writeFile(p, code);
    before += src.length; after += code.length; count++;
  } catch (e) { console.warn(`minify: left ${p} as it is (${e.message.split("\n")[0]})`); }
}
console.log(`minify: ${count} files, ${Math.round(before / 1024)} KB → ${Math.round(after / 1024)} KB`);

// Round 132 (speed): the scripts and stylesheets also get an address of their own for each version of the website
// (/v/3f9c2a…/js/main.js), and the page asks for them there. A phone can then keep them for good and open the site
// without checking 50 files one by one; a new version has new addresses, so nobody is ever left on an old one.
// (/js and /css stay where they were as well, and if this step fails the page simply uses those.) public/_headers says how long each may be kept.
//
// Round 134 (speed): in that copy the scripts are also joined together: one file with everything each page needs, and one for
// each kind of page (js/pages/…), instead of about sixty. The database library comes along from package.json (the same version
// as in js/core/db.js), so nothing is fetched from another website. And the two little scripts that run before the page is
// shown (theme.js, boot.js) are written into the page itself, so it never waits for them; public/_headers gets their
// fingerprints, because the security rules only allow a script in the page when they know exactly which one.
const LIBRARY = /^https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js/;
async function joined() {
  const { rollup } = await import("rollup");
  const js = resolve(root, "js"), main = join(js, "main.js"), short = (p) => relative(js, p);
  const library = await build({ stdin: { contents: 'export { createClient } from "@supabase/supabase-js";', resolveDir: process.cwd() }, bundle: true, format: "esm", platform: "browser", target: "es2022", write: false, logLevel: "error" });
  const pages = (await readdir(join(js, "pages"))).filter((f) => f.endsWith(".js"));
  const problems = [];
  const bundle = await rollup({
    input: Object.fromEntries([["main", main], ...pages.map((f) => [`pages/${f.slice(0, -3)}`, join(js, "pages", f)])]),
    plugins: [{ name: "library", resolveId: (id) => (LIBRARY.test(id) ? "library.js" : null), load: (id) => (id === "library.js" ? library.outputFiles[0].text : null) }],
    onwarn: (w) => { if (!["CIRCULAR_DEPENDENCY", "EMPTY_BUNDLE", "EVAL", "THIS_IS_UNDEFINED"].includes(w.code)) problems.push(w.message); },
  });
  const { output } = await bundle.generate({ format: "es", entryFileNames: "[name].js", chunkFileNames: "part/[name]-[hash].js", experimentalMinChunkSize: 12000,
    // Everything main.js needs goes in one file, "core". (Not main.js itself: it waits for the pages, and they need core.)
    // What the demo version's sample database shares with core is a file of its own, "base": core waits for that database
    // (core/db.js), so the database must not have to wait for core.
    manualChunks(id, { getModuleInfo }) {
      if (id === main) return null;
      if (id === "library.js") return "library";
      if (short(id) === "core/side.js") return "side";      // asked for by every page: nothing else may be merged into it
      const all = (from) => { const seen = new Set([from]), walk = (m) => { for (const d of getModuleInfo(m)?.importedIds ?? []) if (!seen.has(d)) { seen.add(d); walk(d); } }; walk(from); return seen; };
      const demo = all(join(js, "core/demo-client.js")).has(id);
      if (short(id).startsWith("pages/")) return null;
      return all(main).has(id) ? (demo ? "base" : "core") : demo ? "demo" : null;
    } });
  await bundle.close();
  if (problems.length) throw new Error(problems[0]);
  const chunks = output.filter((o) => o.type === "chunk"), first = chunks.find((c) => c.fileName === "main.js"), lib = chunks.find((c) => "library.js" in c.modules);
  // core waits for the database, so neither database may wait for core: the website would never start.
  const reach = (c, seen = new Set()) => { for (const n of c.imports) if (!seen.has(n)) { seen.add(n); reach(chunks.find((x) => x.fileName === n), seen); } return seen; };
  const core = chunks.find((c) => join(js, "core/db.js") in c.modules);
  for (const n of core.dynamicImports) if (n === core.fileName || reach(chunks.find((x) => x.fileName === n)).has(core.fileName)) throw new Error(`${n} waits for ${core.fileName}`);
  const needed = new Set(), walk = (c) => { for (const n of c.imports) if (!needed.has(n)) { needed.add(n); walk(chunks.find((x) => x.fileName === n)); } };
  walk(first);
  if (lib) needed.add(lib.fileName);
  // The boxes beside a page are asked for by every page as soon as it starts, so they come along too.
  const side = chunks.find((c) => join(js, "core/side.js") in c.modules);
  if (side && !needed.has(side.fileName)) { needed.add(side.fileName); walk(side); }
  return { files: await Promise.all(chunks.map(async (c) => ({ path: `js/${c.fileName}`, text: (await transform(c.code, { loader: "js", format: "esm", minify: true, target: "es2022", legalComments: "none" })).code }))), needed: [...needed].map((n) => `js/${n}`) };
}
try {
  for (const dir of ["js", "css"]) {
    const list = [];
    for await (const p of files(join(root, dir))) list.push(p);
    for (const p of list.sort()) sum.update(p).update(await readFile(p));
  }
  const together = await joined().catch((e) => { console.warn(`minify: the scripts stay separate (${e.message.split("\n")[0]})`); return null; });
  for (const f of together?.files ?? []) sum.update(f.path).update(f.text);
  const v = `/v/${sum.digest("hex").slice(0, 12)}`;
  const index = join(root, "index.html");
  let page = await readFile(index, "utf8");
  for (const dir of ["js", "css"]) await cp(join(root, dir), join(root, v, dir), { recursive: true });
  if (together) {
    for (const f of together.files) { await mkdir(dirname(join(root, v, f.path)), { recursive: true }); await writeFile(join(root, v, f.path), f.text); }
    page = page.replace(/\s*<link rel="(?:modulepreload|preconnect)" href="https:\/\/cdn\.jsdelivr\.net[^>]*>/g, "")
      .replace(/<!--modulepreload[\s\S]*?<!--\/modulepreload-->/, () => together.needed.map((n) => `<link rel="modulepreload" href="/${n}">`).join("\n  "));
  }
  page = page.replace(/(href|src)="\/(js|css)\//g, `$1="${v}/$2/`);
  const prints = [], headers = join(root, "_headers"), rules = await readFile(headers, "utf8");
  if (rules.includes("script-src 'self'")) {
    for (const name of ["theme", "boot"]) {
      const code = (await readFile(join(root, "js", `${name}.js`), "utf8")).trim();
      if (/<\/script|<!--/i.test(code)) continue;
      page = page.replace(`<script src="${v}/js/${name}.js"></script>`, () => { prints.push(`'sha256-${createHash("sha256").update(code).digest("base64")}'`); return `<script>${code}</script>`; });
    }
    await writeFile(headers, rules.replace("script-src 'self'", () => `script-src 'self' ${prints.join(" ")}`));
  }
  await writeFile(index, page);
  console.log(`minify: this version's files are at ${v}${together ? ` (${together.files.length} joined scripts, ${together.needed.length + 1} to start with)` : ""}`);
} catch (e) { console.warn(`minify: the files keep their ordinary addresses (${e.message})`); }
