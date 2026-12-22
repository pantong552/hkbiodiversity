const SHELL_CACHE_NAME = 'hkbc-shell-v2';
const STATIC_CACHE_NAME = 'hkbc-static-v2';
const LEGACY_OFFLINE_STYLE_CACHE_NAME = 'hkbiodiversity-offline-osm-bright-v1';
const META_CACHE_NAME = 'hkbc-meta-v2';
const META_BUILD_KEY = '/__hkbc_offline_build_id__';
const NAVIGATION_TIMEOUT_MS = 4500;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL_CACHE_NAME, STATIC_CACHE_NAME, META_CACHE_NAME]);
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('hkbc-') && !keep.has(key))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

function isCacheableStaticPath(url) {
  const { pathname, searchParams } = url;
  if (pathname.startsWith('/_next/static/')) return true;
  if (pathname.startsWith('/map-styles/')) return true;
  if (pathname.startsWith('/logo/')) return true;
  if (pathname.startsWith('/api/map/fonts/')) return true;
  if (pathname === '/logo.svg' || pathname === '/site.webmanifest') return true;
  if (pathname === '/api/map/osm-bright' && searchParams.get('source') === 'offline') {
    return true;
  }
  return false;
}

function isBypassPath(url) {
  const { pathname, searchParams } = url;
  if (pathname === '/api/offline-manifest') return true;
  if (pathname.startsWith('/api/auth/')) return true;
  if (pathname.startsWith('/auth/')) return true;
  if (pathname.startsWith('/api/')) {
    if (pathname === '/api/map/osm-bright' && searchParams.get('source') === 'offline') {
      return false;
    }
    if (pathname.startsWith('/api/map/fonts/')) {
      return false;
    }
    return true;
  }
  return false;
}

async function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function handleNavigationRequest(request, url) {
  const shellCache = await caches.open(SHELL_CACHE_NAME);
  try {
    const response = await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS);
    if (response && response.ok && response.type === 'basic') {
      await shellCache.put(url.pathname, response.clone());
    }
    return response;
  } catch {
    const cachedExact = await shellCache.match(url.pathname);
    if (cachedExact) return cachedExact;

    const cachedGis = await shellCache.match('/gis');
    if (cachedGis && url.pathname.startsWith('/gis')) return cachedGis;

    const cachedHome = await shellCache.match('/');
    if (cachedHome) return cachedHome;

    return new Response(
      '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HKBC 離線</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#083344;color:#f8fafc;font-family:sans-serif;text-align:center;padding:24px"><div><h1 style="font-size:20px;margin:0 0 8px">目前無網路連線</h1><p style="font-size:14px;color:#cbd5e1;margin:0 0 16px">請先在有網路時開啟一次 App 以下載離線框架。</p><button onclick="location.reload()" style="border:0;border-radius:9999px;background:#10b981;color:#fff;padding:10px 20px;font-weight:600">重新連線</button></div></body></html>',
      {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      },
    );
  }
}

async function matchStaticWithLegacyFallback(request) {
  const cache = await caches.open(STATIC_CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return { cache, cached };

  // 相容 offlineBasemapStore 既有的樣式快取（避免使用者已下載離線底圖卻讀不到）
  const legacyCache = await caches.open(LEGACY_OFFLINE_STYLE_CACHE_NAME);
  const legacyCached = await legacyCache.match(request);
  if (legacyCached) return { cache, cached: legacyCached };

  return { cache, cached: undefined };
}

async function handleStaticCacheFirst(request) {
  const { cache, cached } = await matchStaticWithLegacyFallback(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response('Offline resource unavailable', { status: 503 });
  }
}

async function handleStaleWhileRevalidate(request) {
  const { cache, cached } = await matchStaticWithLegacyFallback(request);
  const networkPromise = fetch(request)
    .then(async (response) => {
      if (response && response.ok) {
        await cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);

  if (cached) return cached;
  const networkResponse = await networkPromise;
  if (networkResponse) return networkResponse;
  return new Response('Offline resource unavailable', { status: 503 });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isBypassPath(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigationRequest(request, url));
    return;
  }

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/api/map/fonts/')) {
    event.respondWith(handleStaticCacheFirst(request));
    return;
  }

  if (isCacheableStaticPath(url)) {
    event.respondWith(handleStaleWhileRevalidate(request));
  }
});

async function syncAppShell({ buildId, routes = [], urls = [], pruneUnused = false }) {
  const shellCache = await caches.open(SHELL_CACHE_NAME);
  const staticCache = await caches.open(STATIC_CACHE_NAME);
  const metaCache = await caches.open(META_CACHE_NAME);

  const prevBuildResponse = await metaCache.match(META_BUILD_KEY);
  const prevBuildId = prevBuildResponse ? (await prevBuildResponse.text()).trim() : null;
  const isNewBuild = Boolean(buildId && buildId !== prevBuildId);

  // 1. 快取 HTML 路由（特別是 /gis）
  await Promise.allSettled(
    routes.map(async (route) => {
      if (typeof route !== 'string' || !route.startsWith('/')) return;
      const existing = !isNewBuild ? await shellCache.match(route) : null;
      if (existing) return;
      const res = await fetch(route, { cache: 'no-cache', credentials: 'include' });
      if (res.ok && res.type === 'basic') {
        await shellCache.put(route, res.clone());
      }
    }),
  );

  // 2. 分批快取靜態資源（JS/CSS/字體/樣式/Sprite）
  const uniqueUrls = Array.from(
    new Set(urls.filter((item) => typeof item === 'string' && item.startsWith('/'))),
  );
  const validStaticUrls = new Set();
  const batchSize = 8;

  for (let i = 0; i < uniqueUrls.length; i += batchSize) {
    const batch = uniqueUrls.slice(i, i + batchSize);
    await Promise.allSettled(
      batch.map(async (rawUrl) => {
        const parsed = new URL(rawUrl, self.location.origin);
        if (parsed.origin !== self.location.origin) return;
        validStaticUrls.add(parsed.href);

        const existing = await staticCache.match(parsed.href);
        if (existing && (!isNewBuild || parsed.pathname.startsWith('/_next/static/'))) {
          return;
        }
        const res = await fetch(parsed.href, {
          cache: parsed.pathname.startsWith('/_next/static/') ? 'force-cache' : 'no-cache',
        });
        if (res.ok) {
          await staticCache.put(parsed.href, res.clone());
        }
      }),
    );
  }

  // 3. 若偵測到新版 buildId 且由 /gis 完整同步，才清除舊版不再使用的 /_next/static/ 檔案並更新版本標記
  if (isNewBuild && buildId && pruneUnused) {
    const staticKeys = await staticCache.keys();
    const keepNextAssets = new Set(
      Array.from(validStaticUrls).filter((href) => new URL(href).pathname.startsWith('/_next/static/')),
    );
    await Promise.all(
      staticKeys
        .filter((req) => {
          const reqUrl = new URL(req.url);
          return (
            reqUrl.pathname.startsWith('/_next/static/')
            && keepNextAssets.size > 0
            && !keepNextAssets.has(reqUrl.href)
          );
        })
        .map((req) => staticCache.delete(req)),
    );

    await metaCache.put(META_BUILD_KEY, new Response(buildId));
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SYNC_APP_SHELL') {
    event.waitUntil(syncAppShell(data));
  }
});
