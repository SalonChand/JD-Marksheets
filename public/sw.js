const CACHE = "jd-marksheet-v66";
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

  // Static assets: network-first (fresh updates), fall back to cache offline.
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.status === 200 && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match("/index.html")))
  );
});
