// Keeps the app working with no reception. Network first, so app updates are
// picked up when online; the saved copy is used otherwise.
// Sign-in and price requests are NOT handled here.
// Cache names include this app's folder, so copies don't clear each other.
const PREFIX = `bbq-checkout:${new URL('./', self.location).pathname}:`;
const CACHE = PREFIX + 'v20';
const FILES = ['./', 'index.html', 'styles.css', 'school.js', 'app.js', 'install.js', 'poster.html', 'poster.js', 'qrcode.js', 'config.js', 'setup.html', 'setup.js', 'about.html', 'privacy.html', 'terms.html', 'qrcode-LICENSE.txt',
  'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'icon-maskable-512.png'];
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
      .filter((k) => k.startsWith(PREFIX) && k !== CACHE)
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Other apps on this domain share cache storage and could clear ours, so the
// page asks for any missing files to be saved again while it's open, and is told
// whether they're all there (for "Ready for offline use").
self.addEventListener('message', (event) => {
  if (event.data !== 'ensure-cached') return;
  const reply = event.ports[0];
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(FILES.map(async (f) => {
    if (!(await cache.match(new URL(f, self.location).href))) {
      await cache.add(new Request(f, { cache: 'reload' }));
    }
  }))).then(() => true, () => false).then((saved) => reply?.postMessage({ saved })));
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
