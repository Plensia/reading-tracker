// Uses the newest files when online and the saved copy when offline.
const CACHE = "reading-tracker-6";
const FILES = ["./", "style.css", "ui.js", "photos.js", "scene.js", "world.js", "reader.js", "app.js", "icon.svg", "manifest.webmanifest"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("reading-tracker-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || !(e.request.url.startsWith(self.registration.scope) || /^https:\/\/(fonts\.(googleapis|gstatic)|cdnjs\.cloudflare)\.com\//.test(e.request.url))) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.status === 200) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
