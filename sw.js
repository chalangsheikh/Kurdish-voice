// Keeps the page itself on the phone, so it opens without internet after the first visit.
const NAME = "kurdish-voice-page-1";
const FILES = ["./", "index.html", "style.css", "app.js", "engine.js", "mic.js", "models/tokens.txt", "ort/ort.wasm.min.js", "ort/ort-wasm-simd-threaded.mjs", "manifest.webmanifest", "icon-192.png",
  ...["marcellus-latin-400", "noto-naskh-arabic-arabic-400", "noto-naskh-arabic-arabic-600", "vazirmatn-arabic-400", "vazirmatn-arabic-600", "vazirmatn-latin-400"].map((f) => `fonts/${f}-normal.woff2`)];
addEventListener("install", (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith("kurdish-voice-page-") && n !== NAME).map((n) => caches.delete(n)))).then(() => clients.claim())));
// Newest page first; the saved one when there is no internet. The big model files are kept by engine.js.
addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin || /\.(onnx|wasm)$/.test(e.request.url)) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(NAME).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || Response.error())));
});
