// Offline cache. The app shell, the default look's videos and every look's small
// camera/poster files are cached on install; another look's videos are cached the
// first time that look is chosen (so installing doesn't pull ~11 MB of kits).
// Only this app's caches ("bi-…") are cleared on update: on github.io other sites share the origin.
const VERSION = "bi-v0.8.2";
const LOOKS = ["blue", "green", "yellow"];
const FILES = [
  "./", "index.html", "privacy.html", "support.html", "styles.css", "app.js", "ball.js", "pitchmap.js", "config.js", "sounds.js", "game.js", "install.js", "theme.js",
  "manifest.webmanifest", "data/camera.json", "media/poster.jpg",
  "media/delivery_1080p60.mp4", "media/delivery_720p60.mp4",
  ...LOOKS.flatMap((l) => [`data/camera_${l}.json`, `media/poster_${l}.jpg`]),
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("bi-") && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  const keep = url.origin === location.origin && /\/(media|data)\//.test(url.pathname) && !e.request.headers.has("range");
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    if (keep && res.ok && res.status === 200) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  })));
});
