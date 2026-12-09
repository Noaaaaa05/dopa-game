// Service Worker: オフライン対応 + 高速起動 (stale-while-revalidate)
const VERSION = 'lumina-v3.1.0';
const ASSETS = [
  './', './index.html', './css/style.css', './manifest.webmanifest',
  './js/main.js', './js/game.js', './js/data.js', './js/ui.js', './js/render.js', './js/audio.js',
  './js/util.js', './js/icons.js', './js/save.js', './js/big.js', './js/layers.js', './js/ui-layers.js',
  './js/unlock.js', './js/constel.js', './js/ui-constel.js', './js/gear.js', './js/sats.js', './js/world.js', './js/lab.js',
  './js/feats.js', './js/v3game.js', './js/forge.js', './js/render-v3.js', './js/ui-gear.js', './js/ui-sats.js', './js/ui-world.js',
  './js/ui-records.js', './js/render-fx.js', './js/fx-overlay.js', './js/title-bg.js', './js/builds.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const net = fetch(req).then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => cached);
      return cached || net;
    }),
  );
});
