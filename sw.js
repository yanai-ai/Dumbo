// Lets Dumbo open without a connection. The app's own files are fetched fresh when
// possible, so an update shows on the next visit; vendor files only change with VERSION.
const VERSION = 'dumbo-1';
const FILES = [
  './', 'css/app.css', 'favicon.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/main.js', 'js/ui.js', 'js/util.js', 'js/store.js', 'js/theme.js', 'js/sound.js', 'js/engine.js', 'js/bot.js', 'js/review.js', 'js/pgn.js',
  'js/board/board.js', 'js/board/board2d.js', 'js/board/board3d.js', 'js/board/flat.js', 'js/board/geometry.js', 'js/board/looks.js', 'js/board/materials.js', 'js/board/profiles.js',
  'js/sections/play.js', 'js/sections/learn.js', 'js/sections/puzzles.js', 'js/sections/engine.js', 'js/sections/more.js', 'js/sections/review.js', 'js/sections/appearance.js',
  'data/lessons.js', 'data/openings.js', 'data/puzzles.json',
  'vendor/chess/chess.js', 'vendor/three/three.module.min.js', 'vendor/three/three.core.min.js', 'vendor/three/OrbitControls.js',
  'vendor/stockfish/stockfish-19-lite-single.js', 'vendor/stockfish/stockfish-19-lite-single.wasm',
  'vendor/fonts/federo.woff2', 'vendor/fonts/schibsted-grotesk.woff2',
];

self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  // Other projects can share this address, so only Dumbo's own old copies are removed.
  for (const k of await caches.keys()) if (k.startsWith('dumbo-') && k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const saved = () => cache.match(e.request, { ignoreSearch: true });
    if (url.pathname.includes('/vendor/')) { const hit = await saved(); if (hit) return hit; }
    try {
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await saved() || (e.request.mode === 'navigate' && await cache.match('./'));
      if (hit) return hit;
      throw err;
    }
  })());
});
