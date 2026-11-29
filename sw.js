// ============================================================
// TX-Dom-Dev Service Worker
// Version: v14.9.1 — bug fixes from the full review (REVIEW.md)
// UPDATE CACHE_NAME every release to bust old caches
// ============================================================

const CACHE_NAME = 'tx-dom-v14.9.1';
const urlsToCache = [
  './index.html',
  './sw.js',
  // CSS
  './assets/css/styles.css',
  // JS — core (defer-loaded in order)
  './assets/js/sfx.js',
  './assets/js/game.js',
  './assets/js/multiplayer.js',
  './assets/js/ai-engine.js',
  './assets/js/mp-social.js',
  './assets/js/orientation.js',
  './assets/js/domino-picker.js',
  './assets/js/popup-config.js',
  // JS — lazy-loaded modules (pre-cached for offline)
  './assets/js/monte-carlo.js',
  './assets/js/observer.js',
  './assets/js/replay.js',
  './assets/js/dev-tools.js',
  // Images
  './assets/images/icon-180.png',
  './assets/images/icon-512.png',
  './assets/images/manifest-icon-192.png',
  './assets/images/manifest-icon-512.png',
  './assets/images/splash-bg.png',
  './assets/images/home-logo.png',
  './assets/images/logo-tn51.png',
  './assets/images/logo-t42.png',
  './assets/images/logo-moon.png',
  './assets/images/textures/ivory.jpg',
  './assets/images/textures/white.jpg',
  './assets/images/textures/cream.jpg',
  './assets/images/textures/wood.jpg',
  './assets/images/textures/navy.jpg',
  './assets/images/textures/black.jpg',
  './assets/images/textures/marble.jpg',
  './assets/images/textures/flowers.jpg',
  // SFX
  './assets/audio/sfx-click.mp3',
  './assets/audio/sfx-play1.mp3',
  './assets/audio/sfx-play3.mp3',
  './assets/audio/sfx-shuffle.mp3',
  './assets/audio/sfx-invalid.mp3',
  './assets/audio/sfx-collect.mp3',
  // BGM & result songs
  './assets/audio/bgm1.mp3',
  './assets/audio/bgm2.mp3',
  './assets/audio/bgm3.mp3',
  './assets/audio/win-song.mp3',
  './assets/audio/lose-song.mp3',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(urlsToCache)));
  // v14.1.0: no automatic skipWaiting. A new version waits until the player taps Update.
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

const NETWORK_TIMEOUT_MS = 3000; // on a weak signal, answer images/audio from the cache after this long
// The page and its code always come from one place: the network, or the cache only when the network fails.
// A timeout here could mix a new index.html with old scripts after a deploy.
const isCode = req => req.mode === 'navigate' || /\.(html|js|css|json|webmanifest)$/.test(new URL(req.url).pathname);

// Our cached copy; a page load with no cached copy of its own gets the cached index.html
function fromCache(req) {
  return caches.match(req).then(m => m || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
}

// The network's answer, or the cached copy if the network fails or is slower than
// NETWORK_TIMEOUT_MS for images/audio (then it keeps waiting for the network only if nothing is cached)
function networkOrCache(req, net) {
  return new Promise((resolve, reject) => {
    let answered = false;
    const answer = r => { if (r && !answered) { answered = true; resolve(r); } return answered; };
    const timer = isCode(req) ? null : setTimeout(() => fromCache(req).then(answer), NETWORK_TIMEOUT_MS);
    net.then(r => { clearTimeout(timer); answer(r); })
      .catch(err => { clearTimeout(timer); fromCache(req).then(m => answer(m) || reject(err)); });
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  // Other sites and non-GET requests go straight to the network, untouched
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Range requests (audio streaming, 206 partial answers) are never cached
  if (req.headers.has('range')) { e.respondWith(fetch(req).catch(() => caches.match(req))); return; }
  // v14.1.1: ask the server whether our own files changed (cheap 304 when not), so an
  // update never mixes a new page with old scripts from the browser's HTTP cache.
  const net = (req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache' }) : fetch(req, { cache: 'no-cache' }))
    .then(r => {
      // Only complete, successful answers are cached (no 404/500 pages, no partial content)
      if (r.ok && r.status === 200) { const rc = r.clone(); caches.open(CACHE_NAME).then(c => c.put(req, rc)); }
      return r;
    });
  e.respondWith(networkOrCache(req, net));
});
