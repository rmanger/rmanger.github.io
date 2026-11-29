// Keeps the app working with no reception. Network first, so app updates are
// picked up when online; the saved copy is used otherwise.
// Sign-in and price requests are NOT handled here.
const CACHE = 'bbq-checkout-v2';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'config.js',
  'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const URLS = new Set(FILES.map((f) => new URL(f, self.location).href));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // Only remove this app's old caches, never another app's.
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys
      .filter((k) => k.startsWith('bbq-checkout-') && k !== CACHE)
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url.split('?')[0];
  if (event.request.method !== 'GET' || !URLS.has(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 3000); // don't hang on weak signal
    try {
      const response = await fetch(url, { cache: 'no-cache', signal: abort.signal });
      if (!response.ok) throw new Error('bad response');
      await cache.put(url, response.clone());
      return response;
    } catch (error) {
      const saved = await cache.match(url);
      if (saved) return saved;
      throw error;
    } finally {
      clearTimeout(timer);
    }
  })());
});
