// Driver PWA service worker.
// Cache only the offline fallback page. Never cache authenticated pages,
// Firestore traffic or delivery photos.
const CACHE = "cedar-driver-fallback-v1";
const FALLBACK = "/driver/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.add(FALLBACK)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith("cedar-driver-fallback-") && key !== CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (
    event.request.mode === "navigate" &&
    url.origin === self.location.origin &&
    url.pathname.startsWith("/driver/")
  ) {
    event.respondWith(
      fetch(event.request).catch(() => caches.match(FALLBACK)),
    );
  }
});
