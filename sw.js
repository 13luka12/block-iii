// Bump VERSION on every release so phones pick up the new files.
// Only app code is cached here. Your data lives in IndexedDB/localStorage and is never touched.
// Cache names start with 'b3-' so Block II's and Pace's caches on the same site are never touched either.
const VERSION = 'v1.3.0';
const CACHE = 'b3-' + VERSION;
const FILES = ['./', './index.html', './css/app.css', './js/exercises.js', './js/programs.js', './js/engine.js', './js/store.js', './js/native.js',
  './js/nutrition.js', './js/foods-db.js', './js/dishes.js', './js/ui.js', './js/ui-today.js', './js/ui-food.js', './js/pose.js', './js/ui-form.js', './js/health.js', './js/remind.js', './js/ui-recomp.js', './js/ui-move.js', './js/autobackup.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('b3-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first so updates arrive; cache fallback so the gym with no signal still works.
// The form-check model files (vendor/) are cached the first time they're used.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then(r => {
    if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(m => m || caches.match('./index.html'))));
});
