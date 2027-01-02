/* M 站 Service Worker：只接管 /m/ 作用域，预缓存应用壳，运行时缓存静态资源。 */
const BUILD_ID = __BUILD_ID__;
const PRECACHE_URLS = __PRECACHE_URLS__;
const CACHE_PREFIX = 'hh-jianpu-m-';
const PRECACHE_CACHE = `${CACHE_PREFIX}precache-${BUILD_ID}`;
const RUNTIME_CACHE = `${CACHE_PREFIX}runtime-v1`;
const NAVIGATION_FALLBACK_URL = '/m/index.html';
const NAVIGATION_TIMEOUT_MS = 4000;
const RUNTIME_MAX_ENTRIES = 120;

function isNetworkOnlyPath(pathname) {
  return (
    pathname === '/version.json' ||
    pathname === '/m/sw.js' ||
    pathname.startsWith('/rest/') ||
    pathname.startsWith('/functions/')
  );
}

function isCacheableAsset(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/m/') ||
    pathname === '/site.webmanifest' ||
    /\.(?:png|ico|webmanifest)$/.test(pathname)
  );
}

async function matchPrecache(url) {
  const cache = await caches.open(PRECACHE_CACHE);
  return cache.match(url);
}

async function trimRuntimeCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= RUNTIME_MAX_ENTRIES) return;
  const stale = keys.slice(0, keys.length - RUNTIME_MAX_ENTRIES);
  await Promise.all(stale.map(key => cache.delete(key)));
}

async function handleNavigation(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NAVIGATION_TIMEOUT_MS);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response) return response;
  } catch {
    // 离线或超时：回退到已缓存的应用壳。
  } finally {
    clearTimeout(timer);
  }
  const fallback = await matchPrecache(NAVIGATION_FALLBACK_URL);
  if (fallback) return fallback;
  return new Response('离线且尚未缓存页面，请联网后重试。', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

async function handleAsset(request, url) {
  const precached = await matchPrecache(url.pathname);
  if (precached) return precached;

  const runtime = await caches.open(RUNTIME_CACHE);
  const cached = await runtime.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.status === 200 && response.type === 'basic') {
      const copy = response.clone();
      await runtime.put(request, copy);
      await trimRuntimeCache(runtime);
    }
    return response;
  } catch {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(PRECACHE_CACHE);
    await Promise.allSettled(
      PRECACHE_URLS.map(async url => {
        try {
          const response = await fetch(new Request(url, { cache: 'reload' }));
          if (response && response.ok) await cache.put(url, response);
        } catch {
          // 单个资源失败不阻断整个安装，离线时由运行时缓存兜底。
        }
      }),
    );
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.startsWith(`${CACHE_PREFIX}precache-`) && key !== PRECACHE_CACHE)
        .map(key => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isNetworkOnlyPath(url.pathname)) return;

  if (request.mode === 'navigate') {
    if (url.pathname === '/m' || url.pathname.startsWith('/m/')) {
      event.respondWith(handleNavigation(request));
    }
    return;
  }

  if (request.headers.has('range')) return;
  if (isCacheableAsset(url.pathname)) {
    event.respondWith(handleAsset(request, url));
  }
});
