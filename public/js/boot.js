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
  if (b.loader) { var img = boot.querySelector("img"); img.src = b.loader; img.hidden = false; }
} catch (e) {}

// Round 130b (speed, phones): switch on the stylesheets index.html fetched without waiting for them (media="print"),
// and let main.js know when they have all arrived — it waits for this before drawing anything, so no page is ever
// shown without its styles. If one is very slow or fails, the website carries on after 10 seconds rather than hang.
window.sbdslCss = new Promise(function (done) {
  var links = [].slice.call(document.querySelectorAll("link[data-css]")), left = links.length;
  if (!left) return done();
  function one() { if (--left === 0) done(); }
  links.forEach(function (l) {
    if (l.sheet) one(); else { l.addEventListener("load", one); l.addEventListener("error", one); }
    l.media = "all";
  });
  setTimeout(done, 10000);
});

// Round 132 (speed, phones). Two things for people who are not logged in, both before any other script has arrived:
//  1. /data/start — everything the page needs from the database, in one file (js/core/start-data.js uses it);
//  2. the page as it looked last time on this phone. It is kept when a page has finished drawing (core/snapshot.js) and
//     shown again at once, so coming back to the website there is something to read within a second. The real page
//     is drawn over it, in place, as soon as it is ready. Only for three days, and never one from an older version.
window.sbdslSaved = null;
try {
  var here = location.pathname, member = false;
  for (var n = 0; n < localStorage.length; n++) if (/^sb-.+-auth-token/.test(localStorage.key(n))) member = true;
  if (!member && !/^\/(admin|my|login|scorecard|cup-scorecard|scoreboard|unsubscribe)(\/|$)/.test(here)) {
    window.sbdslStart = fetch("/data/start?p=" + (here === "/" ? "home" : "page")).then(function (r) {
      return r.ok && /^text\/plain/.test(r.headers.get("content-type") || "") ? r.text() : ""; }).catch(function () { return ""; });
    var snap = location.search || location.hash ? null : JSON.parse(localStorage.getItem("sbds-snap:" + here) || "null");
    if (snap && snap.build === document.currentScript.src && Date.now() - snap.at < 3 * 864e5) {
      var put = function (id, markup) { document.getElementById(id).innerHTML = markup; }, root = document.documentElement;
      for (var id in snap.parts) put(id, snap.parts[id]);
      var view = document.getElementById("view");
      view.className = snap.view; view.dataset.layout = snap.layout; view.dataset.section = snap.section;
      document.getElementById("shell").className = snap.shell; document.body.dataset.page = snap.page;
      root.dataset.section = snap.root; snap.html.forEach(function (c) { root.classList.add(c); });
      window.sbdslSaved = here;
      window.sbdslCss.then(function () {
        if (window.sbdslStarted) return;
        root.classList.add("sb-started"); document.getElementById("boot").classList.add("off");
      });
    }
  }
} catch (e) {}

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
