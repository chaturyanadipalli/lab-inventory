// The preview is now the main app. Remove this old preview worker.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.indexOf('lab-preview-') === 0).map(x => caches.delete(x)))).then(() => self.registration.unregister())));
