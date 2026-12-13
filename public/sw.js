// Minimal service worker: the fetch handler is required for the install prompt.
// All requests go to the network, so notes always show fresh data.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Network only.
});
