/* Service worker Quantro.
 * Les deux constantes ci-dessous sont remplies au build (plugin quantro-sw dans vite.config.ts) :
 * chaque déploiement a son cache, qui contient TOUS les fichiers de l'application,
 * y compris les écrans chargés à la demande. Hors ligne, aucun écran ne reste blanc.
 */
const BUILD_ID = '__QUANTRO_BUILD_ID__';
const BUILD_ASSETS = /* __QUANTRO_ASSETS__ */ [];
// SQLite WebAssembly du hors ligne complet : mis en cache seulement à la demande
// de la page (comptes avec l'option hors ligne), pour ne pas alourdir les autres.
const OFFLINE_DB_ASSETS = /* __QUANTRO_OFFLINE_DB_ASSETS__ */ [];

const CACHE_NAME = `quantro-shell-${BUILD_ID}`;
const SHELL_URLS = ['/', '/index.html', '/favicon.svg', '/pwa-icon.svg', '/pwa-192.png', '/apple-touch-icon.png', '/manifest.webmanifest'];
const PRECACHE_URLS = [...SHELL_URLS, ...BUILD_ASSETS];

self.addEventListener('install', (event) => {
  // Pas de skipWaiting automatique : la page propose « Mettre à jour » (voir registerServiceWorker)
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)));
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  if (event.data === 'CACHE_OFFLINE_DB') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        Promise.all(
          OFFLINE_DB_ASSETS.map((url) =>
            cache.match(url).then((hit) => hit || cache.add(url).catch(() => undefined))
          )
        )
      )
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('quantro-shell-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Ne jamais mettre en cache les appels API externes (Supabase Auth / REST / Storage)
  if (url.origin !== self.location.origin) return;

  // Navigation SPA : réseau d'abord, repli sur l'application en cache hors ligne
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.open(CACHE_NAME).then((cache) => cache.match('/index.html'))
      )
    );
    return;
  }

  // Fichiers de l'application (noms hachés, immuables) : cache d'abord
  if (url.pathname.startsWith('/assets/') || SHELL_URLS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return res;
          })
      )
    );
  }
});
