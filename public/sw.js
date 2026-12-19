// The little world as an app on her phone: pages always try the network
// first (so a new version shows up right away) and fall back to the last
// copy when there's no signal; the built files never change once named, so
// they come straight from the cache.
const CACHE = "xiaowo-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  // the letter tin is a page of its own inside a frame: always fresh, and
  // never stored as the app's front page (the phone booth too: it needs its own headers)
  if (url.pathname.startsWith("/mailbox/") || url.pathname.startsWith("/pixel-home/") || url.pathname.startsWith("/ar/") || url.pathname.startsWith("/bookstore/") || url.pathname.startsWith("/stocks/") || url.pathname.startsWith("/booth/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("/", copy));
          return response;
        })
        .catch(() => caches.match("/"))
    );
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
            return response;
          })
      )
    );
  }
});
