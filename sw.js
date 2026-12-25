/* 缓存不变的标识牌字体文件及带 ?v= 内容哈希的静态资源；不缓存 HTML 文档，确保发布后即时生效。 */
'use strict';

const FONT_CACHE_PREFIX = 'crt-sign-fonts-cache-';
const FONT_CACHE_NAME = FONT_CACHE_PREFIX + 'v1';
const STATIC_CACHE_PREFIX = 'crt-sign-static-cache-';
const STATIC_CACHE_NAME = STATIC_CACHE_PREFIX + 'v1';
const FONT_PATH_PATTERN = /(?:^|\/)(?:fonts-subsets|fonts)\/.+\.(?:woff2|ttf|otf)$/i;
const STATIC_ASSET_PATTERN = /\.(?:js|css|svg|png|webp)$/i;

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter(name =>
          (name.startsWith(FONT_CACHE_PREFIX) && name !== FONT_CACHE_NAME) ||
          (name.startsWith(STATIC_CACHE_PREFIX) && name !== STATIC_CACHE_NAME),
        )
        .map(name => caches.delete(name)),
    );
    await self.clients.claim();
  })());
});

async function fetchWithRetry(request, attempts) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(request);
      if (response.ok || (response.status >= 400 && response.status < 500)) return response;
      lastError = new Error('HTTP ' + response.status);
    } catch (error) {
      lastError = error;
    }
    if (i < attempts - 1) {
      await new Promise(resolve => setTimeout(resolve, 300 * Math.pow(3, i)));
    }
  }
  throw lastError;
}

async function pruneOlderStaticVersions(cache, currentUrl) {
  const keys = await cache.keys();
  const removals = [];
  for (const key of keys) {
    try {
      const parsed = new URL(key.url);
      if (parsed.pathname === currentUrl.pathname && parsed.href !== currentUrl.href) {
        removals.push(cache.delete(key));
      }
    } catch { /* 忽略非法地址 */ }
  }
  if (removals.length) await Promise.all(removals);
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  let url;
  try { url = new URL(request.url); }
  catch { return; }
  if (url.origin !== self.location.origin) return;

  if (FONT_PATH_PATTERN.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(FONT_CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetchWithRetry(request, 3);
      if (response && response.ok && response.status === 200) {
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })());
    return;
  }

  // 仅对带有 ?v= 内容哈希的静态脚本、样式和图标启用 Cache-First，并在版本更新时清理旧哈希。
  if (url.searchParams.has('v') && STATIC_ASSET_PATTERN.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok && response.status === 200) {
        await cache.put(request, response.clone()).catch(() => {});
        pruneOlderStaticVersions(cache, url).catch(() => {});
      }
      return response;
    })());
  }
});

self.addEventListener('message', event => {
  if (event.data?.type === 'CLEAR_FONT_CACHE') {
    event.waitUntil(caches.delete(FONT_CACHE_NAME));
  }
});
