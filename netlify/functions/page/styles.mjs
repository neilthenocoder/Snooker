// Round 134 (speed): the few stylesheet rules one page needs. The three stylesheets are for the whole website (the dashboard
// included) and a page uses about a tenth of them, so the drawn page brings its own rules along and shows without waiting
// for the rest (js/boot.js switches the full set on when it has arrived).
//
// A rule is kept when every class, id and element it names is on the page. What is inside :not( ), :is( ) and the like is not
// looked at, so at worst a rule too many is kept, never one too few.
const NAMES = /([.#]?)((?:[\w-]|[^\x00-\x7f])+)/g;

/** Splits minified CSS into its blocks: { head, body } ("body" is the text between the braces) or { text } for a line such as @import. */
function blocks(css) {
  const out = [];
  let i = 0, from = 0, depth = 0, open = 0;
  for (; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") { for (i++; i < css.length && css[i] !== c; i++) if (css[i] === "\\") i++; continue; }
    if (c === "\\") { i++; continue; }
    if (c === "{") { if (depth++ === 0) open = i; }
    else if (c === "}") { if (--depth === 0) { out.push({ head: css.slice(from, open).trim(), body: css.slice(open + 1, i) }); from = i + 1; } }
    else if (c === ";" && depth === 0) { out.push({ text: css.slice(from, i + 1) }); from = i + 1; }
  }
  return out;
}
/** Cuts "a, b:is(c, d)" at its own commas only. */
function parts(selector) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "(" || c === "[") depth++; else if (c === ")" || c === "]") depth--;
    else if (c === "," && !depth) { out.push(selector.slice(from, i)); from = i + 1; }
  }
  return [...out, selector.slice(from)];
}
/** The classes, ids and elements a selector names; null = always keep it. */
function names(selector) {
  if (selector.includes("\\")) return null;
  let s = "", depth = 0;
  for (const c of selector) { if (c === "(" || c === "[") depth++; else if (c === ")" || c === "]") depth--; else if (!depth) s += c; }
  s = s.replace(/::?[\w-]+/g, " ");
  return [...s.matchAll(NAMES)].map((m) => (m[1] ? m[0] : m[2].toLowerCase()));
}
function read(css) {
  return blocks(css).map((b) => {
    if (b.text) return b;
    if (/^@(media|supports|container|layer)/.test(b.head)) return { head: b.head, inside: read(b.body) };
    if (b.head.startsWith("@")) return { ...b, frames: b.head.match(/^@(?:-webkit-)?keyframes\s+([\w-]+)/)?.[1] ?? "", at: true };
    return { body: b.body, selectors: parts(b.head).map((text) => ({ text, names: names(text) })) };
  });
}
function write(rules, on, used) {
  let out = "";
  for (const r of rules) {
    if (r.text) out += r.text;
    else if (r.inside) { const t = write(r.inside, on, used); if (t) out += `${r.head}{${t}}`; }
    else if (r.at) { if (!r.frames) out += `${r.head}{${r.body}}`; }
    else {
      const keep = r.selectors.filter((s) => !s.names || s.names.every((n) => on.has(n)));
      if (keep.length) { out += `${keep.map((s) => s.text).join(",")}{${r.body}}`; for (const m of r.body.matchAll(/animation(?:-name)?:([^;]+)/g)) used.push(m[1]); }
    }
  }
  return out;
}
const framesOf = (rules) => rules.flatMap((r) => (r.inside ? framesOf(r.inside) : r.frames ? [r] : []));

let sheet = null;
/** The rules of `css` that this document needs. */
export function rulesFor(document, css) {
  if (!css) return "";
  sheet ??= read(css);
  const on = new Set(["*", ".sb-css", ".sb-started", ".sb-fade", ".is-auto"]);
  for (const el of document.querySelectorAll("*")) {
    on.add(el.localName.toLowerCase());
    if (el.id) on.add(`#${el.id}`);
    for (const c of String(el.getAttribute("class") ?? "").split(/\s+/)) if (c) on.add(`.${c}`);
  }
  const used = [], text = write(sheet, on, used), moves = used.join(" ");
  return (text + framesOf(sheet).filter((r) => moves.includes(r.frames)).map((r) => `${r.head}{${r.body}}`).join("")).replace(/<\/style/gi, "");
}
