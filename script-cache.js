/* step1tasks script and page cache, shared by focus-timer-sw.js and inbox-sw.js through importScripts.
   Files: content-hashed build files (<site>/_next/static/..., name contains a hex hash) come from
   cache, so reloads and visits after a release download only renamed files. A file's name changes
   when its content changes, so a cached copy is always the right one for the page that asks for it.
   Pages: the HTML of a page is the same for everybody (sign-in and all student data happen in the
   page), so a visit gets the copy on the device at once and the copy is renewed in the background.
   After a release a student may see the previous version for one load. A copy is used only when it
   is under a day old and every build file it names is in the file cache, because a release deletes
   the old files from the server. Admin and sign-in pages, data, Supabase, API and media requests
   are never touched, and ?reload=... (the recovery button) always gets the page from the network.
   First Aid book pages (first-aid/<edition>/<page>.webp?v=<book hash>) are cached the same
   way as files in a second, bounded cache: the reader puts the book's source hash in the URL, so a
   re-rendered book asks for new URLs. Unversioned page requests go to the network.
   Switch off: delete the fetch listener below and rename the caches (activate then
   deletes the old ones); the next release updates every installed worker. */
'use strict';

const scriptCacheName = 'step1tasks-scripts-v1';
// shortcut: insertion-order cap, not per-release cleanup; enough while a build is ~200 files.
const scriptCacheLimit = 300;
const scriptCachePrefix = new URL('_next/static/', self.location).pathname;
const pageCacheName = 'step1tasks-pages-v1';
const pageCacheLimit = 40;
const pageMaxAge = 24 * 60 * 60 * 1000;
const siteRootPath = new URL('./', self.location).pathname;
// Home moved on 2026-12-29. An old link opens the kept Home, so it still works without a network.
const oldHomeKey = new URL('dashboard/', self.location).href, homeKey = new URL('home/', self.location).href;
const neverCachedPages = /^(?:admin|admin-dashboard|auth|sign-in|sign-up|reset-password|forgot-password|resend-confirmation)\//;
// Files of the pages handed out by this worker: a page still loading keeps its files after a release replaces it.
const filesInUse = new Set();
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

/** Drops the oldest build files, never one that a cached or loading page needs. */
async function trimScripts(cache) {
  const keys = await cache.keys();
  let extra = keys.length - scriptCacheLimit;
  if (extra <= 0) return;
  const needed = new Set(filesInUse);
  for (const page of await (await caches.open(pageCacheName)).matchAll()) for (const file of filesOf(page)) needed.add(file);
  for (const key of keys) {
    if (extra <= 0) return;
    if (!needed.has(key.url)) { await cache.delete(key); extra--; }
  }
}

async function cachedFile(request, name, limit) {
  try {
    // A warm reload reads dozens of files. Match in the named cache in one round trip.
    const hit = await caches.match(request, { cacheName: name });
    if (hit) return hit;
    const response = await fetch(request);
    // A release removed this file: the pages kept here are from before it.
    if (response.status === 404 && name === scriptCacheName) caches.delete(pageCacheName).catch(() => undefined);
    if (response.ok && response.type === 'basic') {
      const copy = response.clone();
      caches.open(name).then(async cache => {
        await cache.put(request, copy);
        return name === scriptCacheName ? trimScripts(cache) : trimCache(cache, limit);
      }).catch(() => undefined);
    }
    return response;
  } catch {
    // Storage unavailable, quota, private mode or a failed fetch: behave as if there were no worker.
    return fetch(request);
  }
}

/** The cache key of a page this worker may keep, or null. */
function pageKey(request) {
  if (request.method !== 'GET' || request.mode !== 'navigate') return null;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(siteRootPath) || !url.pathname.endsWith('/')) return null;
  return neverCachedPages.test(url.pathname.slice(siteRootPath.length)) ? null : url.origin + url.pathname;
}

const filesOf = page => JSON.parse(page.headers.get('x-files') || '[]');

/** The device's copy, if it is fresh enough and none of its files is missing. */
async function cachedPage(key) {
  const page = await caches.match(key, { cacheName: pageCacheName });
  if (!page) return null;
  const age = Date.now() - Number(page.headers.get('x-stored-at')), files = filesOf(page);
  if (!(age >= 0 && age < pageMaxAge) || !files.length) return null;
  const held = new Set((await (await caches.open(scriptCacheName)).keys()).map(file => file.url));
  if (!files.every(file => held.has(file))) return null;
  files.forEach(file => filesInUse.add(file));
  return page;
}

/** Fetches the page again and keeps it: first the build files it names, then the page itself. */
async function renewPage(key) {
  const response = await fetch(key, { cache: 'no-cache' });
  if (!response.ok || response.type !== 'basic' || response.redirected) return;
  const html = await response.text();
  // Next.js cuts its page data into script tags at any letter: join them, so no file name is in two parts.
  const names = html.replaceAll('"])</script><script>self.__next_f.push([1,"', '').match(/static\/(?:chunks|css|media)\/[^"'\\\s()<>?]+/g);
  const files = [...new Set(names)].map(name => new URL('_next/' + name, self.location).href);
  if (!files.length) return;
  const pages = await caches.open(pageCacheName), scripts = await caches.open(scriptCacheName);
  const held = new Set((await scripts.keys()).map(file => file.url));
  await Promise.all(files.filter(file => !held.has(file)).map(async file => {
    const part = await fetch(file);
    if (!part.ok || part.type !== 'basic') throw new Error('A build file is missing');
    await scripts.put(file, part);
  }));
  const before = await pages.match(key), changed = before && await before.text() !== html;
  await pages.put(key, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-stored-at': String(Date.now()), 'x-files': JSON.stringify(files) } }));
  // A release changes every page: the others are fetched again, not shown one version late each.
  if (changed) for (const page of await pages.keys()) if (page.url !== key) await pages.delete(page);
  await trimCache(pages, pageCacheLimit);
  await trimScripts(scripts);
}

/** The old address alone only leads to Home: a device that keeps it keeps Home too, or the old bookmark has nothing to open without a network. */
async function keepHome() {
  const pages = await caches.open(pageCacheName);
  if (await pages.match(oldHomeKey) && !await pages.match(homeKey)) await renewPage(homeKey);
}

self.addEventListener('fetch', event => {
  const key = pageKey(event.request);
  if (key) {
    const { search, searchParams } = new URL(event.request.url), kept = name => cachedPage(name).catch(() => null);
    const moved = key === oldHomeKey ? kept(homeKey) : Promise.resolve(null);
    const answer = moved.then(home => home ? Response.redirect(homeKey + search) : (searchParams.has('reload') ? null : kept(key)))
      .then(page => page || fetch(event.request));
    event.respondWith(answer);
    event.waitUntil(answer.then(page => page.status === 302 ? undefined : renewPage(key).finally(keepHome)).catch(() => undefined));
    return;
  }
  if (cacheableScript(event.request)) event.respondWith(cachedFile(event.request, scriptCacheName, scriptCacheLimit));
  else if (cacheableBookPage(event.request)) event.respondWith(cachedFile(event.request, bookCacheName, bookCacheLimit));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => (name.startsWith('step1tasks-scripts-') && name !== scriptCacheName) || (name.startsWith('step1tasks-book-') && name !== bookCacheName) || (name.startsWith('step1tasks-pages-') && name !== pageCacheName)).map(name => caches.delete(name))))
    .catch(() => undefined));
  // The worker before this one may have kept the old address without Home. Not waited for: every page would wait with it.
  keepHome().catch(() => undefined);
});
