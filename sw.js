/* Service worker minimal untuk dashboard Irigasi 2027 (app-shell offline). */
const CACHE = "irigasi2027-v23";
const ASSETS = ["./", "./index.html", "./pg2-redesign.js?v=23", "./pg2-redesign.css?v=20", "./manifest.webmanifest",
                "./icon-16.png", "./icon-32.png", "./icon-180.png",
                "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.startsWith("irigasi2027-") && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== location.origin) return; /* jangan cache lintas-origin (API JSONP) */
  /* navigasi/dokumen: selalu ambil segar dari jaringan (bypass HTTP cache browser) */
  var opts = (req.mode === "navigate" || req.destination === "document") ? { cache: "reload" } : undefined;
  e.respondWith(
    fetch(req, opts).then(function (r) {
      if (r.ok) {
        var copy = r.clone();
        caches.open(CACHE).then(function (c) { return c.put(req, copy); }).catch(function () {});
      }
      return r;
    }).catch(function () {
      return caches.match(req).then(function (m) {
        if (m) return m;
        return (req.mode === "navigate" || req.destination === "document") ? caches.match("./index.html") : Response.error();
      });
    })
  );
});