// Lab Inventory service worker: the app opens instantly from the phone, even with bad signal.
// App files: served from the phone at once, then quietly updated from the web for next time.
// Inventory data is not handled here (the app keeps its own copy and talks to Google directly).
const PREVIEW = self.registration.scope.indexOf('/preview/') >= 0;      // a test copy at /preview/ keeps its own saved files
const PREFIX = PREVIEW ? 'lab-preview-' : 'lab-inventory-', CACHE = PREFIX + 'v28';
const SHELL = ['./', 'index.html', 'labels.html', 'item-labels.html', 'config.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'app/app.css', 'app/main.js', 'app/api.js', 'app/store.js', 'app/ui.js', 'app/util.js', 'app/camera.js',
  'app/views/home.js', 'app/views/places.js', 'app/views/loc.js', 'app/views/lens.js', 'app/views/add.js', 'app/views/audit.js', 'app/views/more.js',
  'app/views/parts.js', 'app/views/picker.js', 'app/views/scan.js', 'app/views/physical.js', 'app/views/scanner.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.indexOf(PREFIX) === 0 && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;                                     // API calls go straight to Google
  const own = url.origin === self.location.origin, lib = url.hostname === 'cdn.jsdelivr.net';
  if (!own && !lib) return;
  if (own && !PREVIEW && url.pathname.indexOf('/preview/') === 0) return;   // the test copy answers for itself
  if (lib) {                                                             // pinned library versions never change: phone copy first
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })));
    return;
  }
  // A printed label (lab.m8.ink/K7Q) or any app link opens the app shell; the app reads the address itself.
  const isPage = req.mode === 'navigate';
  const key = isPage ? new Request(new URL('index.html', self.registration.scope).href) : req;
  const fresh = fetch(req).then(res => {
    if (res.ok && !isPage) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    if (res.ok && isPage && /\/(index\.html)?$/.test(url.pathname)) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
    return res;
  });
  e.respondWith(caches.match(isPage && !/labels\.html$/.test(url.pathname) ? key : req, { ignoreSearch: true }).then(hit => {
    if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
    return fresh.catch(() => caches.match(key));
  }));
});
