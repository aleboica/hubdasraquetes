/* Hub das Raquetes — service worker do PWA instalável.
 *
 * Regras de segurança dos dados:
 * - Navegação (HTML) é network-first: nunca serve página velha tendo rede.
 * - /api/ e qualquer dado dinâmico nunca são cacheados.
 * - Só assets estáticos do próprio site (JS/CSS com hash, imagens, fontes
 *   locais, ícones) entram em cache, com revalidação em segundo plano.
 * - Sem rede, a navegação cai numa página offline mínima.
 */
const CACHE = 'hub-raquetes-static-v2';
const PRECACHE = [
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-64.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

function isStaticAsset(url) {
  if (url.pathname.endsWith('.mp4')) return false;
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?)$/.test(url.pathname)
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Dados de torneios, alertas e qualquer API: sempre rede, nunca cache.
  if (url.pathname.startsWith('/api/')) return;

  // Navegação: rede primeiro; offline só como último recurso.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE);
        const offline = await cache.match('/offline.html');
        return offline || Response.error();
      })
    );
    return;
  }

  if (!isStaticAsset(url)) return;

  // Estáticos: cache primeiro (abertura rápida) + atualização em segundo plano.
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
