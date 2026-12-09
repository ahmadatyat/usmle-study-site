/* Timer alerts, plus a cache for content-hashed /_next/static/ build files (see the end of this file). No page, data or offline-review cache. */
const databaseName = 'studywell-focus-alerts';
function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function state(key, value, write = false) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('state', write ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('state'), request = write ? store.put(value, key) : store.get(key);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}
async function claimNotification(userId, id) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('state', 'readwrite'), store = transaction.objectStore('state');
      let claimed = false;
      const account = store.get('account');
      account.onsuccess = () => {
        if (account.result !== userId) return;
        const seen = store.get('seen:' + id);
        seen.onsuccess = () => { if (!seen.result) { store.put(Date.now(), 'seen:' + id); claimed = true; } };
      };
      transaction.oncomplete = () => resolve(claimed); transaction.onerror = () => reject(transaction.error);
    });
  } finally { db.close(); }
}
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  if (!event.source?.url || !event.source.url.startsWith(self.registration.scope)) return;
  if (event.data?.type === 'studywell-account' && (typeof event.data.userId === 'string' || event.data.userId === null)) {
    event.waitUntil(state('account', event.data.userId, true));
  }
});
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data;
    try { data = event.data?.json(); } catch { return; }
    if (!data || typeof data.id !== 'string' || typeof data.tag !== 'string' || typeof data.userId !== 'string' || !Number.isFinite(data.expiresAt) || data.expiresAt < Date.now()) return;
    const target = new URL(data.url, self.registration.scope), scope = new URL(self.registration.scope);
    if (target.origin !== scope.origin || !target.pathname.startsWith(scope.pathname)) return;
    if (!await claimNotification(data.userId, data.id)) return;
    await self.registration.showNotification(String(data.title).slice(0, 100), { body: String(data.body).slice(0, 250), tag: data.tag, icon: new URL('studywell-icon.svg', self.registration.scope).href, data: { url: target.href }, renotify: false });
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(event.notification.data?.url || 'dashboard/#focus-timer', self.registration.scope), scope = new URL(self.registration.scope);
    if (target.origin !== scope.origin || !target.pathname.startsWith(scope.pathname)) return;
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find(client => client.url.startsWith(scope.href));
    if (tab) { await tab.focus(); await tab.navigate(target.href); } else await self.clients.openWindow(target.href);
  })());
});
/* step1tasks static cache: begin (appended by .github/release-hardening/postbuild.py) */
/* Cache-first ONLY for content-hashed build files under <scope>_next/static/,
   plus the three UI-layer files under <scope>enhance/ when requested with their
   content-hash version (?v=<10 hex>, written by postbuild.py), so a changed file
   always has a new URL. Pages, RSC payloads (index.txt), study media, API calls
   and cross-origin requests are never intercepted. The cache is versioned per
   build, so a new release always starts clean, and every failure falls back to
   the network. */
(() => {
  const PREFIX = 'step1tasks-static-';
  const VERSION = '9e7103747e6bd836';
  const ENABLED = true;
  const CACHE = PREFIX + VERSION;
  const MAX_ENTRIES = 400;
  let STATIC_PATH = '/usmle-study-site/_next/static/';
  let LAYER_PATH = '/usmle-study-site/enhance/';
  try { STATIC_PATH = new URL('_next/static/', self.registration.scope).pathname; } catch (_) {}
  try { LAYER_PATH = new URL('enhance/', self.registration.scope).pathname; } catch (_) {}
  const HASHED = /^(?:chunks\/[\w\-./%\[\]]*[-.][0-9a-f]{8,}\.js|css\/[0-9a-f]{8,}\.css|media\/[\w\-.]+\.[0-9a-f]{8,}\.(?:svg|webp|png|jpe?g|gif|avif|woff2?)|[\w-]{8,}\/_(?:buildManifest|ssgManifest)\.js)$/;
  const LAYER = /^(?:ui\.css|ui\.js|guard\.js)$/;
  const LAYER_VERSION = /^\?v=[0-9a-f]{10}$/;
  const TYPES = [[/\.js$/, /javascript/], [/\.css$/, /text\/css/], [/\.(?:svg|webp|png|jpe?g|gif|avif)$/, /^image\//], [/\.woff2?$/, /font|octet-stream/]];

  function eligible(request) {
    try {
      if (request.method !== 'GET' || request.mode === 'navigate' || request.headers.has('range')) return false;
      const url = new URL(request.url);
      if (url.origin !== self.location.origin) return false;
      if (url.pathname.startsWith(LAYER_PATH)) return LAYER_VERSION.test(url.search) && LAYER.test(url.pathname.slice(LAYER_PATH.length));
      if (url.search || !url.pathname.startsWith(STATIC_PATH)) return false;
      return HASHED.test(url.pathname.slice(STATIC_PATH.length));
    } catch (_) { return false; }
  }
  function storable(request, response) {
    try {
      if (!response || response.status !== 200 || response.type !== 'basic' || response.redirected) return false;
      if (/no-store/i.test(response.headers.get('cache-control') || '')) return false;
      const path = new URL(request.url).pathname, type = response.headers.get('content-type') || '';
      const rule = TYPES.find(([ext]) => ext.test(path));
      return !!rule && rule[1].test(type);
    } catch (_) { return false; }
  }
  async function trim(cache) {
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - MAX_ENTRIES; i++) await cache.delete(keys[i]);
  }
  async function store(request, response) {
    try { const cache = await caches.open(CACHE); await cache.put(request, response); await trim(cache); } catch (_) {}
  }

  self.addEventListener('activate', event => {
    event.waitUntil(caches.keys()
      .then(names => Promise.all(names.filter(n => n.startsWith(PREFIX) && (!ENABLED || n !== CACHE)).map(n => caches.delete(n))))
      .catch(() => {}));
  });
  if (!ENABLED) return;

  // Chrome 123+: requests outside _next/static/ and enhance/ skip the worker
  // entirely, so the fetch handler adds no start-up delay to page navigations.
  // Simpler rules are tried in turn if a browser rejects a condition type.
  self.addEventListener('install', event => {
    if (typeof event.addRoutes !== 'function' || typeof URLPattern !== 'function') return;
    event.waitUntil((async () => {
      const under = path => ({ urlPattern: new URLPattern({ pathname: path + '*' }) });
      const conditions = [
        () => ({ not: { or: [under(STATIC_PATH), under(LAYER_PATH)] } }),
        () => ({ not: under(STATIC_PATH) }),
        () => ({ requestMode: 'navigate' }),
      ];
      for (const condition of conditions) {
        try { await event.addRoutes([{ condition: condition(), source: 'network' }]); return; } catch (_) {}
      }
    })());
  });

  self.addEventListener('fetch', event => {
    const request = event.request;
    if (!eligible(request)) return;
    event.respondWith((async () => {
      try {
        const hit = await (await caches.open(CACHE)).match(request);
        if (hit) return hit;
      } catch (_) {}
      const response = await fetch(request);
      if (storable(request, response)) event.waitUntil(store(request, response.clone()));
      return response;
    })());
  });

  // A page may send {type:'step1tasks-cache-warm', urls:[...]} with the build files
  // it already loaded; they are copied from the HTTP cache for the next visit.
  self.addEventListener('message', event => {
    try {
      if (!event.source?.url || !event.source.url.startsWith(self.registration.scope)) return;
      if (event.data?.type !== 'step1tasks-cache-warm' || !Array.isArray(event.data.urls)) return;
      const urls = event.data.urls.slice(0, MAX_ENTRIES).filter(u => typeof u === 'string');
      event.waitUntil((async () => {
        try {
          const cache = await caches.open(CACHE);
          for (const u of urls) {
            const request = new Request(u);
            if (!eligible(request) || await cache.match(request)) continue;
            try { const response = await fetch(request); if (storable(request, response)) await cache.put(request, response); } catch (_) {}
          }
          await trim(cache);
        } catch (_) {}
      })());
    } catch (_) {}
  });
})();
/* step1tasks static cache: end */
