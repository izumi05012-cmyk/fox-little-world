// The little world as an app on her phone: pages always try the network
// first (so a new version shows up right away) and fall back to the last
// copy when there's no signal; the built files never change once named, so
// they come straight from the cache.
//
// It also makes every page of 小窝 cross-origin isolated (Render can't send these
// headers): 望舒电话亭 runs the Lyra codec on threads inside the 来电 page, and that
// needs SharedArrayBuffer. "credentialless" keeps pictures from other sites loading.
const CACHE = "xiaowo-v2";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isolate(response) {
  if (!response || response.status === 0 || response.type === "opaque") return response;
  const headers = new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "credentialless");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// the letter tin and the other rooms are pages of their own inside a frame:
// always fresh, and never stored as the app's front page
const ROOMS = ["/mailbox/", "/pixel-home/", "/ar/", "/bookstore/", "/stocks/", "/booth/", "/snowglobe/"];

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;

  if (ROOMS.some((p) => url.pathname.startsWith(p))) {
    event.respondWith(fetch(request).then(isolate));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("/", copy));
          return isolate(response);
        })
        .catch(() => caches.match("/").then(isolate))
    );
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          (hit && isolate(hit)) ||
          fetch(request).then((response) => {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
            return isolate(response);
          })
      )
    );
    return;
  }

  event.respondWith(fetch(request).then(isolate));
});
