const CACHE_NAME = "cssd-app-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./js/config.js",
  "./js/app.js",
  "./lang/en.js",
  "./lang/ta.js",
  "./lang/hi.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});