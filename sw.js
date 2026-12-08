// Ver.2.2: install updates in the background, activate only after user approval.
const CACHE = 'daraku-shell-v421-release-notice-1';
const CORE = ['./', './index.html', './style.css', './script.js', './activity-chart.js', './sync-prod.js', './friends.js', './friends.css', './rank-engine.js', './rank-ui.js', './hidden-rank-aura.js', './hidden-rank-emblem.webp', './rank-ui.css', './firebase-prod.js', './firebase-config-prod.js'];
const OPTIONAL = ['./manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    await Promise.allSettled(OPTIONAL.map(path => cache.add(path)));
    // First installation may activate normally. Updates wait for user approval.
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('daraku-shell-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url=new URL(event.request.url);
  const sdk=url.origin==='https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/12.6.0/');
  if (event.request.method !== 'GET' || (!sdk && url.origin !== self.location.origin)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (response.ok && (response.type === 'basic' || (sdk && response.type === 'cors'))) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, copy)));
      }
      return response;
    } catch (_) {
      return await caches.match(event.request) ||
        (event.request.mode === 'navigate' ? await caches.match('./index.html') : null) ||
        Response.error();
    }
  })());
});
