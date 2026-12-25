const SHELL_CACHE = "nutriscan-shell-v2";
const MODEL_CACHE = "nutriscan-paddle-models-v1";
const SHELL_FILES = [
  "/", "/index.html", "/manifest.webmanifest",
  "/icon-192.png", "/icon-512.png", "/icon-maskable.jpeg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith("nutriscan-") && ![SHELL_CACHE, MODEL_CACHE].includes(key)).map((key) => caches.delete(key)),
    )),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isModelAsset = /PP-OCRv5|paddleocr.*model|inference\.onnx|\.tar(?:$|\?)/i.test(url.href);
  if (isModelAsset) {
    event.respondWith(modelCacheFirst(request));
    return;
  }

  if (url.origin === self.location.origin && request.mode === "navigate") {
    event.respondWith(
      fetch(request).then((response) => {
        const copy = response.clone();
        event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.put("/index.html", copy)));
        return response;
      }).catch(async () => (await caches.match("/index.html")) || Response.error()),
    );
    return;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      })),
    );
  }
});

async function modelCacheFirst(request) {
  const cache = await caches.open(MODEL_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok || response.type === "opaque") {
    try {
      await cache.put(request, response.clone());
    } catch (error) {
      console.warn("NutriScan could not cache a PaddleOCR asset", error);
    }
  }
  return response;
}
