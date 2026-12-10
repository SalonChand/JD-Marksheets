const CACHE = "jd-marksheet-v71";
const SHELL = [
  "/", "/index.html", "/styles.css", "/fonts.css", "/app.js",
  "/logo.png", "/manifest.json",
  "/icon-192.png", "/icon-512.png",
  "/icon-maskable-192.png", "/icon-maskable-512.png"
];

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.allSettled(SHELL.map(u => c.add(u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", e => {
  if (e.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);

  // Never cache API calls; always go to the network.
  if (url.pathname.startsWith("/api/") || req.method !== "GET") return;

  // Navigation requests: serve the app shell so the PWA launches offline.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).catch(() => caches.match("/index.html").then(r => r || caches.match("/")))
    );
    return;
  }

  // Static assets: stale-while-revalidate — serve the cached copy instantly for
  // speed, and refresh the cache from the network in the background. Shell assets
  // (app.js, styles.css, etc.) change only on a version bump, which clears the old
  // cache on activate, so a stale asset is replaced on the next load, not held.
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(req);
      const network = fetch(req)
        .then(res => {
          if (res && res.status === 200 && url.origin === self.location.origin) {
            cache.put(req, res.clone());
          }
          return res;
        })
        .catch(() => cached || caches.match("/index.html"));
      return cached || network;
    })
  );
});
