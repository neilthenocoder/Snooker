// The loading screen and the colours chosen under Admin → Branding, applied before anything is drawn
// (they are remembered in the browser, so they show at once). This is a file of its own, loaded by
// index.html, because the site's security rules (public/_headers) do not allow a script to be written
// straight into a page.
try {
  var b = JSON.parse(localStorage.getItem("sbdsl-brand") || "{}"), r = document.documentElement, boot = document.getElementById("boot");
  for (var k in (b.vars || {})) r.style.setProperty(k, b.vars[k], "important");
  if (b.sidebar === "left") r.classList.add("sidebar-left");
  if (b.sections !== false) r.classList.add("section-colors");
  if (b.look !== "classic") r.classList.add("look-calm");
  if (b.strip === "dark") r.classList.add("strip-dark");
  if (b.header === "grey") r.classList.add("head-grey");
  if (b.header === "light") r.classList.add("head-light");
  if (b.loaderShow === false) boot.classList.add("off");
  // Only the logo uploaded under Admin → Branding — there is no stand-in picture.
  if (b.loader) { var img = boot.querySelector("img"); img.onload = function () { img.hidden = false; }; img.src = b.loader; }      // shown once it has arrived (round 133: it was an empty box until then)
} catch (e) {}

// Round 130b (speed, phones): switch on the stylesheets index.html fetched without waiting for them (media="print"),
// and let main.js know when they have all arrived — it waits for this before drawing anything, so no page is ever
// shown without its styles. If one is very slow or fails, the website carries on after 10 seconds rather than hang.
// Round 134: a page Netlify has already drawn brings the few rules it needs with it (<style data-drawn-css>), so it shows
// without waiting. The full stylesheets then arrive quietly; main.js switches them on (sbdslFull), all together, just before it
// draws the page again, so the browser works the page out once more instead of twice.
window.sbdslBuild = (document.querySelector("script[data-main]") || document.querySelector('script[src*="/js/main.js"]') || {});
window.sbdslBuild = window.sbdslBuild.src || (window.sbdslBuild.getAttribute && window.sbdslBuild.getAttribute("data-main")) || "";      // changes with every new version of the website
window.sbdslCss = new Promise(function (done) {
  var quiet = !!document.querySelector("style[data-drawn-css]");
  var all = [].slice.call(document.querySelectorAll("link[data-css]")), own = all.filter(function (l) { return l.getAttribute("href").charAt(0) === "/"; });
  var links = document.documentElement.hasAttribute("data-drawn") ? own : all, left = links.length;      // (a drawn page never waits for the font)
  function on(l) { l.media = "all"; }
  window.sbdslFull = function () { links.forEach(on); };
  function finish() { if (!quiet) window.sbdslFull(); done(); }
  function one() { if (--left === 0) finish(); }
  all.forEach(function (l) {
    var counts = links.indexOf(l) >= 0, then = function () { if (counts) one(); else on(l); };
    if (l.sheet) then(); else { l.addEventListener("load", then, { once: true }); l.addEventListener("error", then, { once: true }); }
    if (!quiet) on(l);
  });
  if (!links.length) done();
  setTimeout(function () { window.sbdslFull(); done(); }, 10000);
});

// Rounds 132 and 133 (speed). Something to read straight away, before any other script has arrived:
//  1. Netlify sends the page already drawn (netlify/functions/page), so it only has to be shown: <html data-drawn>;
//  2. if it could not, or for someone who is logged in, the page as it looked last time on this device, kept when a page
//     has finished drawing (core/snapshot.js). Only for three days, never from an older version of the website, and a
//     logged-in person's only for that same person (logging out removes it).
// The real page is drawn over it, in place, as soon as it is ready (main.js).
// And, for visitors: /data/start, everything the page needs from the database in one file (js/core/start-data.js).
window.sbdslSaved = null;
try {
  var here = location.pathname, root = document.documentElement, drawn = root.hasAttribute("data-drawn"), instant = !!document.querySelector("style[data-drawn-css]"), member = "";
  for (var n = 0; n < localStorage.length; n++) {
    var key = localStorage.key(n);
    if (/^sb-.+-auth-token$/.test(key)) { try { member = JSON.parse(localStorage.getItem(key)).user.id; } catch (e) { member = "?"; } }
  }
  var el = function (id) { return document.getElementById(id); };
  if (!member && !/^\/(admin|my|login|scorecard|cup-scorecard|scoreboard|unsubscribe)(\/|$)/.test(here)) {
    var ask = function () { window.sbdslStart = fetch("/data/start?p=" + (here === "/" ? "home" : "page"), drawn ? { priority: "low" } : {}).then(function (r) {
      return r.ok && /^text\/plain/.test(r.headers.get("content-type") || "") ? r.text() : ""; }).catch(function () { return ""; }); };
    ask();
  }
  var snap = location.search || location.hash || (drawn && !member) ? null : JSON.parse(localStorage.getItem("sbds-snap:" + here) || "null");
  if (snap && (snap.build !== window.sbdslBuild || (snap.member || "") !== member || Date.now() - snap.at > 3 * 864e5)) snap = null;
  if (snap) {
    for (var id in snap.parts) el(id).innerHTML = snap.parts[id];
    var view = el("view");
    view.className = snap.view; view.dataset.layout = snap.layout; view.dataset.section = snap.section;
    el("shell").className = snap.shell; document.body.dataset.page = snap.page; root.dataset.section = snap.root;
    ["sb-navover", "sb-has-quick"].forEach(function (c) { root.classList.remove(c); });
    snap.html.forEach(function (c) { root.classList.add(c); });
  } else if (drawn && member && here === "/") {
    // A logged-in person's home page is their own: not the one every visitor gets.
    ["ticker", "site-header", "view", "side", "site-find", "site-footer"].forEach(function (id) { el(id).innerHTML = ""; });
    ["sb-navover", "sb-has-quick"].forEach(function (c) { root.classList.remove(c); });
    root.removeAttribute("data-drawn"); drawn = false;
  }
  if (snap) instant = false;      // not the page Netlify drew: it needs the full stylesheets
  if (snap || drawn) {
    window.sbdslSaved = here;
    [].forEach.call(document.querySelectorAll("link[data-brand-font]"), function (l) { l.media = "all"; });
    // The few sizes that can only be measured on the screen itself (the same as main.js and pages/home.js do), and each
    // picture fetched at the size it is shown (fitImages in core/dom.js). Everything is measured first and only then
    // changed: changing and measuring in turns made the browser lay out the whole page again each time (round 134).
    var fit = function () {
      var bar = document.querySelector(".sb-header"), top = document.querySelector(".sb-fh"), strip = top && document.querySelector(".sb-strip");
      var h = bar ? bar.offsetHeight : 0, sh = strip ? strip.offsetHeight : 0, tall = 0;
      if (top) [].forEach.call(top.querySelectorAll(".sb-fh__inner"), function (x) { tall = Math.max(tall, x.offsetHeight); });
      var pics = [].map.call(document.querySelectorAll("img[data-fit]"), function (x) { return [x, x.clientWidth, x.clientHeight]; });
      if (h) root.style.setProperty("--header-h", h + "px");
      if (top) {
        if (sh) top.style.setProperty("--fh-strip", sh + "px");
        if (h) top.style.setProperty("--hdr-h", h + "px");
        top.style.setProperty("--fh-body", tall + "px");
      }
      pics.forEach(function (a) { if (a[1] || a[2]) { a[0].sizes = Math.ceil(Math.max(a[1], a[2] * 1.5)) + "px"; a[0].removeAttribute("data-fit"); } });
    };
    el("boot").classList.add("off");
    var show = function () { if (!window.sbdslStarted) { root.classList.add("sb-css", "sb-started"); fit(); } };
    if (instant) show(); else window.sbdslCss.then(function () { window.sbdslFull(); show(); });
  }
} catch (e) {}

// Round 133: on a page Netlify has already drawn, the website's scripts start once the page is on the screen (see fill() in
// netlify/edge-functions/social.js). On its own, so that nothing above can keep them from starting.
(function () {
  var main = document.querySelector("script[data-main]"), begun = false;
  if (!main) return;
  function start() {
    if (begun) return;
    begun = true;
    [].forEach.call(document.querySelectorAll("link[data-later]"), function (l) { l.rel = l.getAttribute("data-later"); });
    var src = main.getAttribute("data-main"), page = document.body.getAttribute("data-page");
    if (src.indexOf("/v/") === 0 && page) { var p = document.createElement("link"); p.rel = "modulepreload"; p.href = src.replace("main.js", "pages/" + page + ".js"); document.head.appendChild(p); }
    var s = document.createElement("script"); s.type = "module"; s.src = src; document.body.appendChild(s);
  }
  // (A tab opened in the background draws nothing, so there is a timer as well.)
  var go = function () { requestAnimationFrame(function () { setTimeout(start, 0); }); setTimeout(start, 300); };
  if (document.documentElement.classList.contains("sb-css")) go(); else window.sbdslCss.then(go);
})();

// Round 133: a button pressed while the page is already showing but its scripts are still on their way is not lost: it is
// pressed again as soon as they have arrived. (Links work from the first moment.)
document.addEventListener("click", function (e) {
  var b = !window.sbdslStarted && window.sbdslSaved && e.isTrusted && e.target.closest && e.target.closest("button");
  if (!b || b.closest(".boot, form")) return;
  var name = [].filter.call(b.attributes, function (a) { return a.name.indexOf("data-") === 0 || a.name === "aria-label" || a.name === "id"; })
    .map(function (a) { return "[" + a.name + "=" + JSON.stringify(a.value) + "]"; }).join("");
  if (!name) return;
  e.preventDefault(); e.stopPropagation();
  var tries = 0, again = setInterval(function () {
    if (window.sbdslStarted || ++tries > 200) clearInterval(again);
    if (window.sbdslStarted) { try { document.querySelector("button" + name).click(); } catch (x) {} }
  }, 60);
}, true);

// Round 116 (speed): open the connection to the database straight away (its address is remembered from the last
// visit), so the first question the page asks does not wait for a new connection to be set up.
try {
  var origin = localStorage.getItem("sbdsl-db-origin");
  if (origin && /^https:\/\/[a-z0-9.-]+$/i.test(origin)) { var pre = document.createElement("link"); pre.rel = "preconnect"; pre.href = origin; pre.crossOrigin = "anonymous"; document.head.appendChild(pre); }
} catch (e) {}

// A safety net. If the website has not managed to show its first page after 20 seconds (12 until round 32) (a phone holding on to
// out-of-date files from an earlier version, a login that could not be refreshed, no signal…), the loading screen
// does not just stay there: it says so and offers two buttons. main.js sets window.sbdslStarted once a page is up.
setTimeout(function () {
  if (window.sbdslStarted) return;
  var boot = document.getElementById("boot");
  if (!boot || boot.querySelector(".boot-help")) return;
  boot.classList.remove("done", "off");
  var box = document.createElement("div");
  box.className = "boot-help";
  box.innerHTML = '<p>The website is taking longer than it should to open.</p>'
    + '<button type="button" data-boot="again">Try again</button>'
    + '<button type="button" data-boot="fresh">Start fresh on this device</button>'
    + '<small>“Start fresh” clears what this website has saved on this phone or computer (you will need to log in again) and loads the newest version. Nothing on the website itself is changed.</small>';
  boot.appendChild(box);
  box.addEventListener("click", function (e) {
    var what = e.target && e.target.getAttribute && e.target.getAttribute("data-boot");
    if (!what) return;
    if (what === "fresh") {
      try { localStorage.clear(); } catch (x) {}
      try { sessionStorage.clear(); } catch (x) {}
      try { if (window.caches) caches.keys().then(function (k) { k.forEach(function (n) { caches.delete(n); }); }); } catch (x) {}
    }
    // A new address makes the browser fetch the page again rather than reuse what it kept.
    location.replace(location.pathname + "?v=" + Date.now());
  });
}, 20000);
