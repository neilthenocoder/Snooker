// Round 130 (speed): makes the website's own stylesheets and scripts smaller before Netlify publishes them —
// the notes, blank lines and long names are taken out, so phones download much less. The code does exactly the same.
//
// It runs ONLY on Netlify, while it builds the site (netlify.toml → command), on Netlify's own copy of the files.
// The files in this repo are never changed: you keep reading and editing the full, commented versions.
// If you drag the "public" folder onto Netlify by hand, nothing breaks — the files are just not made smaller.
//
// Each file is made smaller on its own (nothing is joined together), so every page still loads only what it needs.
// If a file can't be made smaller for any reason, it is left as it is and the build carries on.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { transform } from "esbuild";

const root = process.argv[2] ?? "public";
async function* files(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if ([".js", ".css"].includes(extname(e.name))) yield p;
  }
}
let before = 0, after = 0, count = 0;
for await (const p of files(root)) {
  const src = await readFile(p, "utf8");
  try {
    const { code } = await transform(src, { loader: extname(p) === ".css" ? "css" : "js", minify: true, target: "es2022", legalComments: "none" });
    await writeFile(p, code);
    before += src.length; after += code.length; count++;
  } catch (e) { console.warn(`minify: left ${p} as it is (${e.message.split("\n")[0]})`); }
}
console.log(`minify: ${count} files, ${Math.round(before / 1024)} KB → ${Math.round(after / 1024)} KB`);
