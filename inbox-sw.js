/* step1tasks inbox notifications: push and notification clicks, plus the
   build-file and page cache in script-cache.js (pages under /inbox/ are controlled by this
   worker, not the root one). No data cache. Registered with the scope
   "<site>/inbox/" by src/lib/inbox-push.ts. */
'use strict';
importScripts('script-cache.js');

const databaseName = 'step1tasks-inbox-push';
// The site root is the parent of this worker's scope ("<site>/inbox/").
const siteRoot = new URL('../', self.registration.scope);

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function writeAccount(userId) {
  const db = await database();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction('state', 'readwrite');
      transaction.objectStore('state').put(userId, 'account');
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** True once per notification id, and only for the account signed in here. */
async function claim(userId, id) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('state', 'readwrite');
      const store = transaction.objectStore('state');
      let claimed = false;
      const account = store.get('account');
      account.onsuccess = () => {
        if (account.result !== userId) return;
        const seen = store.get('seen:' + id);
        seen.onsuccess = () => {
          if (!seen.result) {
            store.put(Date.now(), 'seen:' + id);
            claimed = true;
          }
        };
      };
      transaction.oncomplete = () => resolve(claimed);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

function insideSite(url) {
  return url.origin === siteRoot.origin && url.pathname.startsWith(siteRoot.pathname);
}

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('message', event => {
  const source = event.source && event.source.url ? new URL(event.source.url) : null;
  if (!source || !insideSite(source)) return;
  const data = event.data || {};
  if (data.type === 'step1tasks-inbox-account' && (typeof data.userId === 'string' || data.userId === null)) {
    event.waitUntil(writeAccount(data.userId));
  }
});

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data;
    try { data = event.data ? event.data.json() : null; } catch { return; }
    if (!data || typeof data.id !== 'string' || typeof data.userId !== 'string' || typeof data.tag !== 'string'
        || !Number.isFinite(data.expiresAt) || data.expiresAt < Date.now()) return;
    let target;
    try { target = new URL(String(data.url || 'inbox/'), siteRoot); } catch { return; }
    // The server names one address for every student. A device on the site's other address opens its own inbox.
    if (!insideSite(target)) target = new URL('inbox/', siteRoot);
    if (!await claim(data.userId, data.id)) return;
    await self.registration.showNotification(String(data.title || 'step1tasks').slice(0, 100), {
      body: String(data.body || '').slice(0, 240),
      tag: data.tag.slice(0, 80),
      icon: new URL('studywell-icon.svg', siteRoot).href,
      badge: new URL('studywell-icon.svg', siteRoot).href,
      data: { url: target.href },
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    let target;
    try { target = new URL((event.notification.data && event.notification.data.url) || 'inbox/', siteRoot); } catch { return; }
    if (!insideSite(target)) return;
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find(client => client.url.startsWith(siteRoot.href));
    if (tab) {
      await tab.focus();
      try {
        await tab.navigate(target.href);
      } catch {
        // Tabs outside this worker's scope cannot be navigated from here; the
        // page's inbox runtime listens for this message and navigates itself.
        tab.postMessage({ type: 'step1tasks-inbox-open', url: target.href });
      }
      return;
    }
    await self.clients.openWindow(target.href);
  })());
});
