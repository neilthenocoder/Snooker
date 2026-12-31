// ─────────────────────────────────────────────────────────────
//  GENERIC ADMIN EDITOR — one list + form engine used by every
//  section in admin/resources.js. Nothing here is table-specific.
// ─────────────────────────────────────────────────────────────
import { isMaster } from "../core/auth.js";
import { html, mount, $, toast, fmtDate, fmtTime, toLocalInput, fromLocalInput, confirmBox } from "../core/dom.js";
import { table, save, remove, invalidate } from "../core/api.js";
import { slugify } from "../core/schedule.js";
import { dataTable, panel } from "../core/components.js";
import { uploadImage, uploadFile, makeAppIcons, DOC_ACCEPT } from "../core/upload.js";
import { markup, MARKUP_HELP } from "../core/markup.js";
import { pickImage, uploadFiles } from "./picker.js";
import { cropImage, canCrop } from "../core/crop.js";
import { listField, wireListFields, listItems } from "../core/list-field.js";

const MAX_ROWS = 100;   // lists without paging show this many, then ask you to search or filter
export const labelOf = (row) => row?.name ?? row?.full_name ?? row?.title ?? row?.email ?? "–";
const shortLabel = (f) => f.short ?? f.label.split(" (")[0];
/** "vice_captain" → "Vice Captain" (a field can give its own names with `labels`). */
const pretty = (v) => String(v ?? "").replace(/_/g, " ").replace(/\b[a-z]/g, (c) => c.toUpperCase());
const optionLabel = (f, v) => f.labels?.[v] ?? pretty(v);
const isField = (f) => f.type !== "heading" && f.type !== "custom";   // "custom": a piece of the form that isn't saved (a preview)
/** A select's choices: a fixed list, or worked out from the row being edited (options: (row) => [...]). */
const optionsOf = (f, row = {}) => (typeof f.options === "function" ? f.options(row) : f.options ?? []);

/** Form-element name. Fields with `in` live inside a JSON column (e.g. players.cueview). */
const key = (f) => (f.in ? `${f.in}__${f.name}` : f.name);
const valueOf = (f, row) => (f.in ? row[f.in]?.[f.name] : row[f.name]);

async function loadRefs(res) {
  const names = [...new Set([...res.fields.filter((f) => ["ref", "tags"].includes(f.type) || f.suggest).map((f) => f.ref ?? f.suggest), ...res.fields.flatMap((f) => f.needs ?? [])])];
  // Competitions are listed season by season (round 53 — the same cup every year looked like one name repeated).
  if (names.includes("competitions") && !names.includes("seasons")) names.push("seasons");
  const byName = { players: "full_name" };
  const order = { leagues: "sort", categories: "sort", competitions: "sort", fixtures: "starts_at", articles: "published_at", pages: "sort" };
  const loaded = await Promise.all(names.map((n) => table(n, order[n] ?? byName[n] ?? "name")));
  return Object.fromEntries(names.map((n, i) => [n, loaded[i]]));
}

/** For a ref field: the stored value of a referenced row (its id, or e.g. its name). */
const refValue = (f, r) => r[f.store ?? "id"];

function display(field, value, refs) {
  if (value == null || value === "") return "–";
  switch (field.type) {
    case "ref": return labelOf(refs[field.ref].find((r) => refValue(field, r) === value)) ?? value;
    case "checkbox": return value ? "Yes" : "No";
    case "datetime": return `${fmtDate(value)} ${fmtTime(value)}`;
    case "date": return fmtDate(value);
    case "select": return optionLabel(field, value);
    case "color": return html`<span class="swatch" style="background:${value}"></span>`;
    case "image": return html`<img class="thumb" src="${value}" alt="">`;
    case "appicon": return value?.i192 ? html`<img class="thumb" src="${value.i192}" alt="">` : "–";
    case "gallery": return `${value.length} picture${value.length === 1 ? "" : "s"}`;
    case "list": return listItems(value).join(", ");
    case "tags": return (value ?? []).map((id) => (field.store ? id : labelOf(refs[field.ref].find((r) => r.id === id)))).join(", ") || (field.empty ?? "–");
    default: return String(value).length > 60 ? `${String(value).slice(0, 60)}…` : value;
  }
}

const appIconPreviews = (icons) => (icons.apple ? html`<figure><img src="${icons.apple}" alt="" class="ai-apple"><figcaption>iPhone</figcaption></figure>
  <figure><img src="${icons.maskable}" alt="" class="ai-round"><figcaption>Android</figcaption></figure>
  <figure><img src="${icons.i192}" alt="" class="ai-plain"><figcaption>Installed app</figcaption></figure>` : html`<p class="muted">No app icon yet: phones use the standard one.</p>`);

const galleryThumbs = (name, urls) => html`${urls.map((u, i) => html`<figure class="gal-thumb"><img src="${u}" alt="">
  <button type="button" data-gal-remove="${name}" data-i="${i}" aria-label="Remove">×</button></figure>`)}`;

// (A tags field normally keeps ids; with store: "name" it keeps that column instead — e.g. category names.)
const tagChips = (name, ids, options, store = "id") => html`${ids.map((id, i) => html`<span class="chip">${store !== "id" && !options.some((r) => r[store] === id) ? id : labelOf(options.find((r) => r[store] === id))}
  <button type="button" data-tag-remove="${name}" data-i="${i}" aria-label="Remove">×</button></span>`)}`;

function input(field, row, refs, rows) {
  const isNew = !row.id;
  const name = key(field);
  // A new row starts from the field's standard value — and so does a setting that has never been saved
  // (a column added since the row was made comes back as "not there", not as empty).
  const stored = valueOf(field, row);
  const value = stored ?? (isNew || stored === undefined ? field.default : undefined) ?? "";
  const req = field.required || (isNew && field.requiredOnCreate);
  const attrs = `name="${name}" ${req ? "required" : ""} ${field.createOnly && !isNew ? "disabled" : ""}`;
  const a = (s) => html([s]); // attrs are built from our own config only, never user text
  switch (field.type) {
    case "textarea": return html`<textarea ${a(attrs)} placeholder="${field.placeholder ?? ""}" style="${field.rows ? `min-height:${field.rows * 24}px` : ""}">${value}</textarea>`;
    case "checkbox": return html`<input type="checkbox" ${a(attrs)} ${value ? "checked" : ""}>`;
    case "range": return html`<span class="range-field"><input type="range" ${a(attrs)} value="${value || field.default || field.min || 0}" ${a(["min", "max", "step"].filter((k) => field[k] != null).map((k) => `${k}="${field[k]}"`).join(" "))} data-range>
      <output>${value || field.default || field.min || 0}</output></span>`;
    case "file": return html`<div class="file-field">
      <div class="btn-row">
        <label class="btn small secondary">${field.anyDoc ? "Upload a file" : "Upload a PDF"}<input type="file" accept="${field.anyDoc ? DOC_ACCEPT : "application/pdf"}" hidden data-file-upload="${name}" data-folder="${field.folder ?? "files"}" ${field.anyDoc ? a("data-any") : ""}></label>
        <a class="btn small ghost ${value ? "" : "hidden"}" href="${value}" target="_blank" rel="noopener" data-file-open="${name}">Open it</a>
        <button type="button" class="btn small ghost" data-file-clear="${name}">Remove</button>
      </div>
      <input type="text" ${a(attrs)} value="${value}" placeholder="…or paste a link to the document" data-file-url></div>`;
    case "number": return html`<input type="number" ${a(attrs)} value="${value}" placeholder="${field.placeholder ?? ""}" ${a(["min", "max", "step"].filter((k) => field[k] != null).map((k) => `${k}="${field[k]}"`).join(" "))}>`;
    case "list": return listField(name, value, { add: field.add, placeholder: field.placeholder ?? "", max: field.max, suggestions: field.suggestions ? field.suggestions(refs) : field.suggest ? (refs[field.suggest] ?? []).map(labelOf) : [] });
    case "date": return html`<input type="date" ${a(attrs)} value="${String(value).slice(0, 10)}">`;
    case "datetime": return html`<input type="datetime-local" ${a(attrs)} value="${toLocalInput(value)}">`;
    case "password": return html`<input type="password" autocomplete="new-password" minlength="${field.minLength ?? 8}" ${a(attrs)}>`;
    case "email": return html`<input type="email" ${a(attrs)} value="${value}">`;
    case "select": return html`<select ${a(attrs)}>${optionsOf(field, row).map((o) => html`<option value="${o}" ${o === value ? "selected" : ""}>${optionLabel(field, o) || "–"}</option>`)}</select>`;
    case "color": {
      const set = /^#[0-9a-f]{6}$/i.test(value);
      const picker = html`<input type="color" ${a(attrs)} value="${set ? value : field.default ?? "#000000"}">`;
      // Optional colours can be left on the standard one: the picker only counts when "Use my own" is ticked.
      return field.optional ? html`<span class="color-field">${picker}<label class="check"><input type="checkbox" data-own-color="${name}" ${set ? "checked" : ""}> Use my own colour</label></span>` : picker;
    }
    case "appicon": {
      // One square picture in; the four PNG sizes phones and browsers ask for come out (makeAppIcons in core/upload.js).
      const icons = value && typeof value === "object" ? value : {};
      return html`<div class="appicon-field">
        <div class="appicon-previews" data-appicon-previews="${name}">${appIconPreviews(icons)}</div>
        <div class="btn-row">
          <label class="btn small secondary">Upload app icon<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden data-appicon-upload="${name}"></label>
          <button type="button" class="btn small ghost" data-appicon-clear="${name}">Remove</button>
        </div>
        <input type="hidden" name="${name}" value="${JSON.stringify(icons)}"></div>`;
    }
    case "image": return html`<div class="image-field">
      <img class="image-preview ${field.round ? "round" : ""} ${value ? "" : "hidden"}" src="${value}" alt="" data-preview="${name}">
      <div class="btn-row">
        <button type="button" class="btn small blue" data-library="${name}" data-folder="${field.folder ?? "misc"}" data-max="${field.maxSize ?? 1600}">Choose from library</button>
        <label class="btn small secondary">Upload image<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml" hidden data-upload="${name}" data-folder="${field.folder ?? "misc"}" data-max="${field.maxSize ?? 1600}" data-format="${field.format ?? "webp"}" ${field.crop ? html`data-crop="${field.crop}"` : ""}></label>
        ${field.crop ? html`<button type="button" class="btn small ghost" data-crop-image="${name}" data-crop="${field.crop}" data-folder="${field.folder ?? "misc"}" data-max="${field.maxSize ?? 1600}" data-format="${field.format ?? "webp"}" title="Cut this picture to the right shape">Crop</button>` : ""}
        <button type="button" class="btn small ghost" data-clear-image="${name}">Remove</button>
      </div>
      <input type="text" ${a(attrs)} value="${value}" placeholder="…or paste an image link" data-image-url></div>`;
    case "gallery": {
      const urls = Array.isArray(value) ? value : [];
      return html`<div class="gallery-field">
        <div class="gal-thumbs" data-gal="${name}">${galleryThumbs(name, urls)}</div>
        <div class="btn-row">
          <button type="button" class="btn small blue" data-gal-add="${name}">Add from library</button>
          <label class="btn small secondary">Upload pictures<input type="file" accept="image/*" multiple hidden data-gal-upload="${name}"></label>
        </div>
        <input type="hidden" name="${name}" value="${JSON.stringify(urls)}"></div>`;
    }
    case "tags": {
      const ids = Array.isArray(value) ? value : [];
      return html`<div class="tags-field">
        <div class="tag-chips" data-tags="${name}">${tagChips(name, ids, refs[field.ref], field.store)}</div>
        <select data-tag-add="${name}"><option value="">+ Add…</option>${refs[field.ref].map((r) => html`<option value="${r[field.store ?? "id"]}">${labelOf(r)}</option>`)}</select>
        <input type="hidden" name="${name}" value="${JSON.stringify(ids)}"></div>`;
    }
    case "ref": {
      const opt = (r) => html`<option value="${refValue(field, r)}" ${refValue(field, r) === value ? "selected" : ""}>${labelOf(r)}</option>`;
      const none = html`<option value="">${field.empty ?? "– none –"}</option>`;
      if (field.ref === "competitions" && refs.seasons?.length) {
        // Newest season first, each in its own group; competitions with no season at the end.
        const seasons = [...refs.seasons].sort((x, y) => String(y.name).localeCompare(String(x.name)));
        const inSeason = (id) => refs.competitions.filter((c) => c.season_id === id);
        const loose = refs.competitions.filter((c) => !seasons.some((se) => se.id === c.season_id));
        return html`<select ${a(attrs)}>${none}${seasons.filter((se) => inSeason(se.id).length).map((se) => html`<optgroup label="${se.name}">${inSeason(se.id).map(opt)}</optgroup>`)}
          ${loose.length ? html`<optgroup label="Any season">${loose.map(opt)}</optgroup>` : ""}</select>`;
      }
      return html`<select ${a(attrs)}>${none}${refs[field.ref].map(opt)}</select>`;
    }
    default: {
      // A text box can offer choices as you type: the values already used (list: true), or its own (choices: (refs) => [[value, label]]).
      const list = field.choices ? html`<datalist id="dl-${name}">${field.choices(refs).map(([v, l]) => html`<option value="${v}">${l}</option>`)}</datalist>`
        : field.list ? html`<datalist id="dl-${name}">${[...new Set(rows.map((r) => valueOf(field, r)).filter(Boolean))].map((o) => html`<option value="${o}">`)}</datalist>` : "";
      return html`<input type="text" ${a(attrs)} ${field.list || field.choices ? a(`list="dl-${name}"`) : ""} ${field.maxLength ? a(`maxlength="${Number(field.maxLength)}"`) : ""} value="${value}" placeholder="${field.placeholder ?? ""}">${list}`;
    }
  }
}

/** Read the form back into a row, converting each field by its type. */
function collect(form, res, editing) {
  const row = editing.id != null ? { id: editing.id } : {};
  for (const f of res.fields.filter(isField)) {
    const el = form.elements[key(f)];
    if (!el || el.disabled) continue;
    let v = f.type === "checkbox" ? el.checked : el.value.trim();
    if (f.type === "color" && f.optional && !form.querySelector(`[data-own-color="${key(f)}"]`)?.checked) v = "";
    if (["number", "range"].includes(f.type)) v = v === "" ? null : Number(v);
    else if (f.type === "datetime") v = fromLocalInput(v);
    else if (["gallery", "tags"].includes(f.type)) v = JSON.parse(v || "[]");
    else if (f.type === "appicon") v = JSON.parse(v || "{}");
    // Round 78: an empty list is saved as "" (its column can't be empty — "null value in column triple_crown").
    else if (f.type !== "checkbox" && v === "") v = f.type === "list" ? "" : null;
    if (f.type === "password" && !v) continue;
    if (f.in) row[f.in] = { ...(editing[f.in] ?? {}), ...(row[f.in] ?? {}), [f.name]: v ?? "" };
    else row[f.name] = v;
  }
  for (const f of res.fields.filter((x) => x.type === "slug")) {
    if (!row[f.name]) row[f.name] = slugify(row[f.from] ?? "");
  }
  return row;
}

function formFields(res, editing, refs, rows) {
  return res.fields.map((f, i) => {
    if (f.type === "heading") return html`<h4 class="form-heading" data-fkey="h${i}">${f.label}${f.help ? html`<small>${f.help}</small>` : ""}</h4>`;
    if (f.type === "custom") return html`<div class="field-label" style="grid-column:1/-1">${f.render(editing)}</div>`;
    // "Photo (square works best)" → bold "Photo", then the hint in lighter text.
    const head = f.label.split(" (")[0];
    const caption = head === f.label ? f.label : html`${head} <span class="muted" style="font-weight:400">${f.label.slice(head.length + 1)}</span>`;
    const help = f.help ? html`<small class="help">${f.help}</small>` : "";
    if (f.type === "checkbox") return html`<label class="check">${input(f, editing, refs, rows)}${f.label}</label>`;
    // Image and gallery fields contain their own buttons, so they sit in a <div> rather than a <label>.
    if (["image", "gallery", "tags", "list", "file", "appicon"].includes(f.type)) return html`<div class="field-label" style="grid-column:1/-1">${caption}${help}${input(f, editing, refs, rows)}</div>`;
    // Formatted text: the typing help underneath, and a button to see how it will look.
    if (f.formatted) return html`<div class="field-label formatted-field" style="grid-column:1/-1"><label>${caption}${help}${input(f, editing, refs, rows)}</label>
      <small class="help">${MARKUP_HELP}</small>
      <button type="button" class="btn small ghost" data-preview-markup="${key(f)}">Preview</button>
      <div class="markup-preview prose rich" data-markup-preview="${key(f)}" hidden></div></div>`;
    if (f.type === "color" && f.optional) return html`<div class="field-label">${caption}${help}${input(f, editing, refs, rows)}</div>`;
    return html`<label style="${f.type === "textarea" || f.wide ? "grid-column:1/-1" : ""}">${caption}${help}${input(f, editing, refs, rows)}</label>`;
  });
}

/**
 * options: preset   – filters to start with (also pre-fills a new row),
 *          editId   – open this row's form straight away (the "Edit this page" buttons use it),
 *          onChange – called after anything is saved or removed (the dashboard updates its counts).
 */
export async function crud(el, res, { preset = {}, editId = null, onChange = () => {}, findField = null, user = null } = {}) {
  // Round 77 (Rich): some settings are the Master Admin's alone (the home page's layout) — others don't see them.
  if (res.fields.some((f) => f.master) && !isMaster(user)) res = { ...res, fields: res.fields.filter((f) => !f.master) };
  const refs = await loadRefs(res);
  let rows = [];
  let editing = null;
  const filters = { ...preset };
  let search = "";
  // Round 54 (Rich): a section can offer ways to sort its list (res.sorts: [[key, label, (a, b, refs) => …], …]);
  // the first is the standard, and the choice is remembered on this device.
  let sortKey = res.sorts?.[0]?.[0] ?? null;
  try { const kept = localStorage.getItem(`sbdsl-sort-${res.table}`); if (kept && res.sorts?.some(([k]) => k === kept)) sortKey = kept; } catch { /* standard order */ }
  let page = 0;
  // Every list is paged like an email inbox: "1–50 of 116  ‹ ›". A section can set its own `pageSize` in resources.js.
  const PAGE_SIZE = res.pageSize ?? 50;
  // A section can flag rows that are waiting for someone to look at them (res.flag — e.g. players a captain added).
  const flag = res.flag;
  const flagged = (r) => !!flag && !!r[flag.field];

  const load = async () => {
    invalidate();
    rows = [...(await table(res.table, res.order))];
    if (res.load) rows = await res.load(rows);      // a section can add to each row (e.g. an info page's SEO, kept in seo_pages)
    if (res.desc) rows.reverse();
  };

  const filterFields = (res.filters ?? []).map((n) => res.fields.find((f) => f.name === n));
  const columns = [
    ...(res.columns ?? []).map((name) => {
      const f = res.fields.find((x) => x.name === name);
      const tag = (r) => (flag && name === flag.column && flagged(r) ? html` <span class="new-tag">${flag.tag}</span>` : "");
      return { label: shortLabel(f), cell: (r) => html`${f.cellOf ? f.cellOf(r, refs) : display(f, r[name], refs)}${tag(r)}` };
    }),
    { label: "", cls: "right", cell: (r) => html`<span class="btn-row" style="justify-content:flex-end;flex-wrap:nowrap">
      ${(res.rowActions ?? []).map((a) => html`<a class="btn small ${a.cls ?? "ghost"}" href="${a.href(r)}" ${a.title ? html`title="${a.title}"` : ""}>${a.label}</a>`)}
      ${flagged(r) ? html`<button class="btn small green" data-unflag="${r.id}">${flag.clear}</button>${flag.reject ? html`<button class="btn small" data-reject="${r.id}">${flag.reject.label}</button>` : ""}` : ""}
      <button class="btn small secondary" data-edit="${r.id}">Edit</button>
      <button class="btn small" data-delete="${r.id}">Delete</button></span>` },
  ];

  // What matches the search and filters — with anything flagged as new at the top.
  const visible = () => rows.filter((r) =>
    Object.entries(filters).every(([k, v]) => !v || r[k] === v) &&
    (!search || (res.columns ?? []).some((c) => String(display(res.fields.find((f) => f.name === c), r[c], refs)).toLowerCase().includes(search))))
    .sort((a, b) => { const s = res.sorts?.find(([k]) => k === sortKey); return s ? s[2](a, b, refs) : 0; })
    .sort((a, b) => flagged(b) - flagged(a));

  /** "1–50 of 115  ‹ ›" — like an email inbox. */
  const pager = (total) => {
    const from = page * PAGE_SIZE + 1, to = Math.min(total, (page + 1) * PAGE_SIZE);
    return html`<div class="pager"><span><b>${from}–${to}</b> of <b>${total}</b></span>
      <button type="button" data-page="-1" aria-label="Previous ${PAGE_SIZE}" title="Previous ${PAGE_SIZE}" ${page === 0 ? "disabled" : ""}>‹</button>
      <button type="button" data-page="1" aria-label="Next ${PAGE_SIZE}" title="Next ${PAGE_SIZE}" ${to >= total ? "disabled" : ""}>›</button></div>`;
  };

  function drawList() {
    if (res.single) return;
    const list = visible();
    const paged = PAGE_SIZE > 0 && list.length > PAGE_SIZE;
    page = paged ? Math.max(0, Math.min(page, Math.ceil(list.length / PAGE_SIZE) - 1)) : 0;
    const shown = PAGE_SIZE ? list.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE) : list.slice(0, MAX_ROWS);
    const waiting = rows.filter(flagged).length;
    mount($("[data-list]", el), html`
      ${waiting ? html`<div class="notice todo list-todo"><span>${flag.banner(waiting)}</span>
        <button type="button" class="btn small ghost" data-unflag-all>${waiting > 1 ? (flag.clearAll?.(waiting) ?? `Mark all ${waiting} as checked`) : flag.clear}</button></div>` : ""}
      ${paged ? pager(list.length) : ""}
      ${!PAGE_SIZE && list.length > MAX_ROWS ? html`<div class="notice">Showing the first ${MAX_ROWS} of ${list.length} — use search or filters to narrow down.</div>` : ""}
      ${res.groupBy && shown.length ? groupedTables(shown) : dataTable(columns, shown, { empty: "Nothing here yet — press “Add new”.", rowClass: res.rowClass })}
      ${paged ? pager(list.length) : ""}`);
  }
  // Round 73 (Rich: the same competitions come round every year, so the list needs a heading for each season):
  // a section can split its list into blocks (res.groupBy(row, refs) → the block's heading).
  function groupedTables(list) {
    const groups = [];
    for (const r of list) { const g = res.groupBy(r, refs); (groups.find((x) => x.g === g) ?? groups[groups.push({ g, rows: [] }) - 1]).rows.push(r); }
    if (res.groupSort) groups.sort((a, b) => res.groupSort(a.g, b.g));
    return html`${groups.map(({ g, rows: rs }) => html`<section class="crud-group"><h3 class="crud-group-h">${g}<small>${rs.length}</small></h3>
      ${dataTable(columns, rs, { rowClass: res.rowClass })}</section>`)}`;
  }

  let keepPlace = false;   // round 73: after Save the form stays where it is on the screen
  function drawForm() {
    const box = $("[data-form]", el);
    if (!editing) return mount(box, "");
    const title = res.single ? res.label : editing.id ? `Edit ${res.label}` : `Add to ${res.label}`;
    // Round 40: a long form (Site settings) is split into tabs — each heading says which tab it goes on.
    const fieldsHtml = formFields(res, editing, refs, rows);
    // Round 46 (Neil): each heading starts its own box — the heading on top, its settings underneath —
    // so a long form reads as separate settings, one at a time. Fields before the first heading get a box too.
    const boxes = (items) => {
      const out = [];
      for (const { f, h } of items) {
        if (f.type === "heading") out.push({ head: h, fields: [] });
        else { if (!out.length) out.push({ head: "", fields: [] }); out.at(-1).fields.push(h); }
      }
      return out.map((b) => html`<section class="form-sec ${b.head ? "" : "no-head"}">${b.head}${b.fields.length ? html`<div class="grid-2">${b.fields}</div>` : ""}</section>`);
    };
    const pairs = res.fields.map((f, i) => ({ f, h: fieldsHtml[i] }));
    let body;
    if (res.fields.some((f) => f.tab)) {
      // Sections with the same tab go together, in the order the tabs first appear.
      const groups = [];
      let current = null;
      pairs.forEach((p) => {
        if (p.f.type === "heading" && p.f.tab) current = groups.find((g) => g.tab === p.f.tab) ?? groups[groups.push({ tab: p.f.tab, items: [] }) - 1];
        current ??= groups[groups.push({ tab: "General", items: [] }) - 1];
        current.items.push(p);
      });
      let open = 0;
      try { open = Math.max(0, groups.findIndex((g) => g.tab === localStorage.getItem(`sbdsl-tab-${res.table}`))); } catch { /* first tab */ }
      body = html`<div class="form-tabs" role="tablist">${groups.map((g, i) => html`<button type="button" role="tab" class="${i === open ? "on" : ""}" data-form-tab="${i}" aria-selected="${i === open}">${g.tab}</button>`)}</div>
        ${groups.map((g, i) => html`<div class="form-pane" data-form-pane="${i}" ${i === open ? "" : "hidden"}>${boxes(g.items)}</div>`)}`;
    } else body = res.fields.some((f) => f.type === "heading") ? html`<div class="form-pane">${boxes(pairs)}</div>` : html`<div class="grid-2">${fieldsHtml}</div>`;
    mount(box, panel(title, html`<form class="form" data-crud-form>
      ${body}
      <div class="btn-row form-actions"><button class="btn">Save</button>${res.single ? "" : html`<button class="btn secondary" data-save-close>Save &amp; back to the list</button><button type="button" class="btn ghost" data-cancel>Back to the list</button>`}<small class="muted form-saved" data-saved-note></small></div>
    </form>`));
    if (!res.single && !keepPlace) box.scrollIntoView({ behavior: "smooth", block: "start" });
    keepPlace = false;
    // Round 136: a section can have something of its own under the form (res.below — e.g. Teams: "Team has pulled out").
    if (res.below && editing.id) { const under = document.createElement("div"); under.className = "form-below"; box.append(under); res.below(under, editing); }
    const formEl = $("[data-crud-form]", box);
    formEl.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-form-tab]");
      if (!tab) return;
      for (const b of formEl.querySelectorAll("[data-form-tab]")) { b.classList.toggle("on", b === tab); b.setAttribute("aria-selected", String(b === tab)); }
      for (const p of formEl.querySelectorAll("[data-form-pane]")) p.hidden = p.dataset.formPane !== tab.dataset.formTab;
      try { localStorage.setItem(`sbdsl-tab-${res.table}`, tab.textContent); } catch { /* not remembered */ }
    });
    // Live previews (res.live): called now and whenever something in the form changes.
    if (res.live) { const go = () => res.live(formEl); formEl.addEventListener("input", go); formEl.addEventListener("change", go); go(); }
  }

  await load();
  mount(el, html`
    ${res.intro ? html`<div class="notice">${res.intro}</div>` : ""}
    ${res.single ? "" : html`<div class="toolbar">
      <button class="btn green" data-new>+ Add new</button>
      <input type="search" placeholder="Search…" data-search>
      ${res.sorts ? html`<select data-sort aria-label="Sort">${res.sorts.map(([k, l]) => html`<option value="${k}" ${k === sortKey ? "selected" : ""}>Sort: ${l}</option>`)}</select>` : ""}
      ${filterFields.map((f) => html`<select data-filter="${f.name}"><option value="">Any ${shortLabel(f).toLowerCase()}</option>
        ${(f.type === "ref" ? refs[f.ref].map((r) => [refValue(f, r), labelOf(r)]) : (f.options ? optionsOf(f) : [...new Set(rows.map((r) => r[f.name]).filter(Boolean))]).map((o) => [o, optionLabel(f, o)]))
          .map(([v, l]) => html`<option value="${v}" ${filters[f.name] === v ? "selected" : ""}>${l}</option>`)}</select>`)}
    </div>`}
    <div data-form style="margin-bottom:20px"></div>
    <div class="panel" data-list></div>`);
  drawList();
  if (res.single) { editing = rows[0] ?? { id: 1 }; drawForm(); }
  else if (editId && rows.some((r) => r.id === editId)) { editing = rows.find((r) => r.id === editId); drawForm(); }
  // Round 73 (Neil: "settings such as logo or loading screen don't appear when searching"): the dashboard search
  // opens a settings page at the setting found — its tab opened, the setting scrolled to and flashed.
  if (findField) setTimeout(() => {
    const form = $("[data-crud-form]", el);
    const hit = form?.querySelector(`[data-fkey="${CSS.escape(findField)}"]`) ?? form?.querySelector(`[name="${CSS.escape(findField)}"]`);
    if (!hit) return;
    const pane = hit.closest("[data-form-pane]");
    if (pane?.hidden) form.querySelector(`[data-form-tab="${pane.dataset.formPane}"]`)?.click();
    const box = hit.closest("label, .field-label, .form-sec") ?? hit;
    box.scrollIntoView({ behavior: "smooth", block: "center" });
    box.classList.add("find-flash"); setTimeout(() => box.classList.remove("find-flash"), 2600);
  }, 60);

  // Image fields: upload / pick → put the URL in the text box → show a preview.
  const form = () => $("[data-crud-form]", el);
  const setImage = (name, url) => {
    form().elements[name].value = url;
    const img = $(`[data-preview="${name}"]`, form());
    img.src = url; img.classList.toggle("hidden", !url);
  };
  // File fields (a PDF): the link goes in the text box, and the "Open it" button follows it.
  const setFile = (name, url) => {
    form().elements[name].value = url;
    const open = $(`[data-file-open="${name}"]`, form());
    open.href = url; open.classList.toggle("hidden", !url);
  };
  // Gallery fields keep their list of links as JSON in a hidden input.
  const galleryList = (name) => JSON.parse(form().elements[name].value || "[]");
  const setGallery = (name, urls) => {
    form().elements[name].value = JSON.stringify(urls);
    mount($(`[data-gal="${name}"]`, form()), galleryThumbs(name, urls));
  };

  // Tag fields (e.g. the players an article is about) keep their ids as JSON too.
  const setTags = (name, ids) => {
    const field = res.fields.find((f) => key(f) === name);
    form().elements[name].value = JSON.stringify(ids);
    mount($(`[data-tags="${name}"]`, form()), tagChips(name, ids, refs[field.ref], field.store));
  };

  el.addEventListener("change", async (e) => {
    const tagAdd = e.target.closest("[data-tag-add]");
    if (tagAdd) {
      const name = tagAdd.dataset.tagAdd, ids = galleryList(name);
      if (tagAdd.value && !ids.includes(tagAdd.value)) setTags(name, [...ids, tagAdd.value]);
      tagAdd.value = "";
      return;
    }
    const gal = e.target.closest("[data-gal-upload]");
    if (gal) {
      const name = gal.dataset.galUpload;
      const urls = await uploadFiles(gal, { folder: "gallery" });
      if (urls.length) { setGallery(name, [...galleryList(name), ...urls]); toast("Pictures added — press Save to keep them"); }
      return;
    }
    const doc = e.target.closest("[data-file-upload]");
    if (doc) {
      if (!doc.files[0]) return;
      const label = doc.closest("label");
      label.firstChild.textContent = "Uploading…";
      try { setFile(doc.dataset.fileUpload, await uploadFile(doc.files[0], { folder: doc.dataset.folder, any: "any" in doc.dataset })); toast("Document uploaded — press Save to keep it"); }
      catch (err) { toast(err.message, "error"); }
      finally { label.firstChild.textContent = "any" in doc.dataset ? "Upload a file" : "Upload a PDF"; doc.value = ""; }
      return;
    }
    const icon = e.target.closest("[data-appicon-upload]");
    if (icon) {
      if (!icon.files[0]) return;
      const label = icon.closest("label"), name = icon.dataset.appiconUpload;
      label.firstChild.textContent = "Making the icons…";
      try {
        const icons = await makeAppIcons(icon.files[0], { background: form()?.elements.app_icon_bg?.value || "#000000" });
        form().elements[name].value = JSON.stringify(icons);
        mount(form().querySelector(`[data-appicon-previews="${name}"]`), appIconPreviews(icons));
        toast("App icon made — press Save to keep it");
      } catch (err) { toast(err.message, "error"); }
      finally { label.firstChild.textContent = "Upload app icon"; icon.value = ""; }
      return;
    }
    const input = e.target.closest("[data-upload]");
    if (!input?.files[0]) return;
    const label = input.closest("label");
    label.firstChild.textContent = "Uploading…";
    try {
      // Round 116: a picture that has to be a certain shape (a news story's main picture) is cropped first.
      let file = input.files[0];
      if (input.dataset.crop && canCrop(file)) { label.firstChild.textContent = "Upload image"; file = await cropImage(file, { aspect: input.dataset.crop }); if (!file) return; label.firstChild.textContent = "Uploading…"; }
      setImage(input.dataset.upload, await uploadImage(file, { folder: input.dataset.folder, maxSize: Number(input.dataset.max), format: input.dataset.format })); toast("Image uploaded — press Save to keep it"); }
    catch (err) { toast(err.message, "error"); }
    finally { label.firstChild.textContent = "Upload image"; input.value = ""; }
  });

  wireListFields(el);
  el.addEventListener("input", (e) => {
    // A section can react while its form is being filled in (res.onInput — e.g. Branding offers a pasted font straight away).
    if (form()?.contains(e.target)) res.onInput?.(form(), e.target);
    if (e.target.matches("[data-image-url]")) setImage(e.target.name, e.target.value.trim());
    if (e.target.matches("[data-file-url]")) setFile(e.target.name, e.target.value.trim());
    if (e.target.matches("[data-range]")) e.target.nextElementSibling.textContent = e.target.value;
    // A formatted box that is being previewed keeps its preview up to date.
    if (e.target.matches("textarea")) { const pv = form()?.querySelector(`[data-markup-preview="${e.target.name}"]`); if (pv && !pv.hidden) mount(pv, markup(e.target.value)); }
    // Picking a colour means you want your own.
    if (e.target.type === "color") { const own = form()?.querySelector(`[data-own-color="${e.target.name}"]`); if (own) own.checked = true; }
    if (e.target.matches("[data-search]")) { search = e.target.value.trim().toLowerCase(); page = 0; drawList(); }
    if (e.target.matches("[data-filter]")) { filters[e.target.dataset.filter] = e.target.value; page = 0; drawList(); }
    if (e.target.matches("[data-sort]")) { sortKey = e.target.value; page = 0; try { localStorage.setItem(`sbdsl-sort-${res.table}`, sortKey); } catch { /* not remembered */ } drawList(); }
  });

  el.addEventListener("click", async (e) => {
    const t = e.target;
    if (t.matches("[data-new]")) { editing = { ...filters }; drawForm(); }
    if (t.matches("[data-cancel]")) { editing = null; drawForm(); }
    if (t.matches("[data-clear-image]")) setImage(t.dataset.clearImage, "");
    // Round 116: "Crop" on a picture that is already chosen — cut it to shape and upload the result in its place.
    if (t.matches("[data-crop-image]")) {
      const name = t.dataset.cropImage, current = form().elements[name].value.trim();
      if (!current) return toast("Choose or upload a picture first, then crop it.", "error");
      try {
        const file = await cropImage(current, { aspect: t.dataset.crop });
        if (!file) return;
        t.disabled = true; t.textContent = "Uploading…";
        setImage(name, await uploadImage(file, { folder: t.dataset.folder, maxSize: Number(t.dataset.max), format: t.dataset.format })); toast("Cropped — press Save to keep it");
      } catch (err) { toast(err.message, "error"); }
      finally { t.disabled = false; t.textContent = "Crop"; }
      return;
    }
    // A section's own buttons inside its form (res.actions — e.g. News → Preview): given the form as it stands.
    const act = t.closest("[data-res-action]");
    if (act && form()?.contains(act) && res.actions?.[act.dataset.resAction]) { e.preventDefault(); res.actions[act.dataset.resAction](collect(form(), res, editing), editing, refs); return; }
    if (t.matches("[data-appicon-clear]")) { const n = t.dataset.appiconClear; form().elements[n].value = "{}"; mount(form().querySelector(`[data-appicon-previews="${n}"]`), appIconPreviews({})); }
    if (t.matches("[data-file-clear]")) setFile(t.dataset.fileClear, "");
    if (t.matches("[data-preview-markup]")) {
      const pv = $(`[data-markup-preview="${t.dataset.previewMarkup}"]`, form());
      pv.hidden = !pv.hidden;
      t.textContent = pv.hidden ? "Preview" : "Hide the preview";
      if (!pv.hidden) mount(pv, markup(form().elements[t.dataset.previewMarkup].value));
    }
    if (t.matches("[data-library]")) {
      const url = await pickImage({ folder: t.dataset.folder, maxSize: Number(t.dataset.max) });
      if (url) setImage(t.dataset.library, url);
    }
    if (t.matches("[data-gal-add]")) {
      const url = await pickImage({ folder: "gallery" });
      if (url) setGallery(t.dataset.galAdd, [...galleryList(t.dataset.galAdd), url]);
    }
    if (t.matches("[data-tag-remove]")) {
      const ids = galleryList(t.dataset.tagRemove);
      ids.splice(Number(t.dataset.i), 1);
      setTags(t.dataset.tagRemove, ids);
    }
    if (t.matches("[data-gal-remove]")) {
      const list = galleryList(t.dataset.galRemove);
      list.splice(Number(t.dataset.i), 1);
      setGallery(t.dataset.galRemove, list);
    }
    if (t.matches("[data-page]")) {
      page += Number(t.dataset.page);
      drawList();
      $("[data-list]", el).scrollIntoView({ block: "start", behavior: "smooth" });
    }
    // "Mark as checked": the row stops being flagged as new (one row, or all of them).
    if (t.matches("[data-unflag], [data-unflag-all]")) {
      const ids = t.matches("[data-unflag]") ? [t.dataset.unflag] : rows.filter(flagged).map((r) => r.id);
      t.disabled = true;
      try { for (const id of ids) await save(res.table, { id, [flag.field]: false }); toast(flag.cleared?.(ids.length) ?? (ids.length > 1 ? `${ids.length} marked as checked` : "Marked as checked")); await load(); drawList(); onChange(); }
      catch (err) { toast(friendly(err), "error"); t.disabled = false; }
    }
    // "Reject": turn a flagged row down (what that means is the section's own business — see res.flag.reject).
    if (t.matches("[data-reject]") && flag?.reject) {
      const row = rows.find((r) => r.id === t.dataset.reject);
      if (!row || !(await confirmBox(flag.reject.confirm(row), { title: `${flag.reject.label}?`, ok: flag.reject.label }))) return;
      t.disabled = true;
      try { await flag.reject.run(row, { save, remove }); toast(flag.reject.done?.(row) ?? "Done"); await load(); drawList(); onChange(); }
      catch (err) { toast(friendly(err), "error"); t.disabled = false; }
    }
    if (t.matches("[data-edit]")) { editing = rows.find((r) => r.id === t.dataset.edit); drawForm(); }
    if (t.matches("[data-delete]")) {
      const row = rows.find((r) => r.id === t.dataset.delete);
      if (!confirm(`Delete “${labelOf(row) !== "–" ? labelOf(row) : "this item"}”? This can't be undone.`)) return;
      try { await (res.remove ? res.remove(row) : remove(res.table, row.id)); toast("Deleted"); await load(); drawList(); onChange(); }
      catch (err) { toast(friendly(err), "error"); }
    }
  });

  el.addEventListener("submit", async (e) => {
    if (!e.target.matches("[data-crud-form]")) return;
    e.preventDefault();
    let row = collect(e.target, res, editing);
    const problem = res.validate?.(row);
    if (problem) return toast(problem, "error");
    if (res.beforeSave) row = res.beforeSave(row, refs);
    if (flag) row[flag.field] = false;   // saving a row means it has been looked at
    // Round 73 (Rich: "after saving a news article you can't make another change — the button stays grey, then a few
    // seconds later it goes back to the list"): Save keeps you on the item, ready for the next change;
    // "Save & back to the list" closes it.
    const close = e.submitter?.matches?.("[data-save-close]");
    const btns = [...e.target.querySelectorAll("button:not([type=button])")];
    btns.forEach((b) => { b.disabled = true; });
    const btn = e.submitter ?? btns[0];
    const label = btn.textContent; btn.textContent = "Saving…";
    try {
      const saved = await (res.save ? res.save(row) : save(res.table, row));
      toast("Saved");
      await load();
      if (res.single) { editing = rows[0]; keepPlace = true; drawForm(); res.afterSave?.(); }
      else if (close) { editing = null; drawForm(); drawList(); }
      else {
        const id = saved?.id ?? row.id;
        editing = (id && rows.find((r) => r.id === id)) || null;
        keepPlace = true; drawForm(); drawList();
        const note = $("[data-saved-note]", el);
        if (note) note.textContent = `✓ Saved at ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} — carry on editing, or go back to the list.`;
      }
      onChange();
    } catch (err) { toast(friendly(err), "error"); btns.forEach((b) => { b.disabled = false; }); btn.textContent = label; }
  });
}

/** Turn common database errors into plain English. */
export function friendly(err) {
  const m = err.message || String(err);
  if (/duplicate key|unique/i.test(m)) return "That name or web address is already used — try a different one.";
  if (/foreign key/i.test(m)) return "This is still used elsewhere (e.g. a team still has players or fixtures). Remove those first.";
  if (/row-level security|permission/i.test(m)) return "You don't have permission to do that.";
  return m;
}
