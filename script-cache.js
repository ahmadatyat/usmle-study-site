/* step1tasks script cache, shared by focus-timer-sw.js and inbox-sw.js through importScripts.
   Serves content-hashed build files (<site>/_next/static/..., name contains a hex hash) from
   cache, so reloads and visits after a release download only renamed files. HTML, data,
   Supabase, API and media requests are never touched. A file's name changes when its
   content changes, so a cached copy is always the right one for the page that asks for it.
   First Aid book pages (first-aid/<edition>/<page>.webp?v=<book hash>) are cached the same
   way in a second, bounded cache: the reader puts the book's source hash in the URL, so a
   re-rendered book asks for new URLs. Unversioned page requests go to the network.
   Switch off: delete the fetch listener below and rename scriptCacheName (activate then
   deletes the old cache); the next release updates every installed worker. */
'use strict';

const scriptCacheName = 'step1tasks-scripts-v1';
// shortcut: insertion-order cap, not per-release cleanup; enough while a build is ~200 files.
const scriptCacheLimit = 300;
const scriptCachePrefix = new URL('_next/static/', self.location).pathname;
const bookCacheName = 'step1tasks-book-v1';
// About 140 kB a page: 250 pages is ~35 MB, a few chapters either way of where the student reads.
const bookCacheLimit = 250;
const bookPagePattern = new RegExp('^' + new URL('first-aid/', self.location).pathname + '20[0-9]{2}/(?:d-)?[1-9][0-9]{0,3}\\.webp$');

function cacheableScript(request) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(scriptCachePrefix) || url.search) return false;
  // Content-hashed names only (chunks, css, fonts, images). _buildManifest.js and dev files have none.
  return /[0-9a-f]{8,}/.test(url.pathname.slice(url.pathname.lastIndexOf('/') + 1));
}

function cacheableBookPage(request) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  return url.origin === self.location.origin && bookPagePattern.test(url.pathname) && /^\?v=[0-9a-f]{8,64}$/.test(url.search);
}

async function trimCache(cache, limit) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(key);
}

async function cachedFile(request, name, limit) {
  try {
    const cache = await caches.open(name);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      cache.put(request, response.clone()).then(() => trimCache(cache, limit)).catch(() => undefined);
    }
    return response;
  } catch {
    // Storage unavailable, quota, private mode or a failed fetch: behave as if there were no worker.
    return fetch(request);
  }
}

self.addEventListener('fetch', event => {
  if (cacheableScript(event.request)) event.respondWith(cachedFile(event.request, scriptCacheName, scriptCacheLimit));
  else if (cacheableBookPage(event.request)) event.respondWith(cachedFile(event.request, bookCacheName, bookCacheLimit));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => (name.startsWith('step1tasks-scripts-') && name !== scriptCacheName) || (name.startsWith('step1tasks-book-') && name !== bookCacheName)).map(name => caches.delete(name))))
    .catch(() => undefined));
});
