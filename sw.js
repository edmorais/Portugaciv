// Portugaciv service worker: stores the app and its data so it opens offline.
// Change VERSION whenever you upload new files, so installed copies fetch the update.
const VERSION = 'portugaciv-v7';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'src/app.js',
  'src/i18n.js',
  'src/lenses.js',
  'src/tiles.js',
  'src/color.js',
  'src/style.css',
  'data/world.json',
  'data/stats.json',
  'data/network.json',
  'data/ages.json',
  'data/origins.json',
  'icons/favicon.svg',
  'icons/favicon-32.png',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-192.png',
  'icons/maskable-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('portugaciv-') && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The page asks for its data with cache: "no-cache"; match the stored copy by URL alone.
const match = req => caches.match(req.url, { ignoreSearch: true });

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Pages: network first so updates show up, stored copy when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(VERSION).then(cache => cache.put('index.html', copy));
        return res;
      }).catch(() => caches.match('index.html'))
    );
    return;
  }
  // Code, data and icons: stored copy at once, refreshed in the background.
  event.respondWith(
    match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(cache => cache.put(req.url, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
