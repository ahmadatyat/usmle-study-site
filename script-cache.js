/* step1tasks script cache, shared by focus-timer-sw.js and inbox-sw.js through importScripts.
   Serves content-hashed build files (<site>/_next/static/..., name contains a hex hash) from
   cache, so reloads and visits after a release download only renamed files. HTML, data,
   Supabase, API and media requests are never touched. A file's name changes when its
   content changes, so a cached copy is always the right one for the page that asks for it.
   Switch off: delete the fetch listener below and rename scriptCacheName (activate then
   deletes the old cache); the next release updates every installed worker. */
'use strict';

const scriptCacheName = 'step1tasks-scripts-v1';
// shortcut: insertion-order cap, not per-release cleanup; enough while a build is ~200 files.
const scriptCacheLimit = 300;
const scriptCachePrefix = new URL('_next/static/', self.location).pathname;

function cacheableScript(request) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(scriptCachePrefix) || url.search) return false;
  // Content-hashed names only (chunks, css, fonts, images). _buildManifest.js and dev files have none.
  return /[0-9a-f]{8,}/.test(url.pathname.slice(url.pathname.lastIndexOf('/') + 1));
}

async function trimScriptCache(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - scriptCacheLimit))) await cache.delete(key);
}

async function cachedScript(request) {
  try {
    const cache = await caches.open(scriptCacheName);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      cache.put(request, response.clone()).then(() => trimScriptCache(cache)).catch(() => undefined);
    }
    return response;
  } catch {
    // Storage unavailable, quota, private mode or a failed fetch: behave as if there were no worker.
    return fetch(request);
  }
}

self.addEventListener('fetch', event => {
  if (cacheableScript(event.request)) event.respondWith(cachedScript(event.request));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name.startsWith('step1tasks-scripts-') && name !== scriptCacheName).map(name => caches.delete(name))))
    .catch(() => undefined));
});
