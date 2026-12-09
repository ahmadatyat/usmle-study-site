/*
 * step1tasks content guard.
 *
 * Deterrents only: a browser page cannot stop operating-system screenshots,
 * screen recorders or a phone camera, and anyone can change the code running in
 * their own browser. Real protection for accounts and data lives on the server
 * (Supabase row-level security); injection is blocked by the hash-based CSP.
 *
 * What this does:
 *  - hides protected study media (First Aid pages, deck and question images)
 *    while common screenshot shortcuts are held, on PrintScreen, and in print;
 *  - blocks "save image", image dragging and long-press callouts on that media;
 *  - blocks the context menu outside editable fields, and the view-source,
 *    save-page and developer-tools shortcuts;
 *  - prints a self-XSS warning in the console;
 *  - registers the service worker that caches content-hashed build files.
 * It never touches React-managed DOM: it only sets a data attribute on <html>.
 */
(() => {
  'use strict';
  if (window.__step1Guard) return;
  window.__step1Guard = true;

  const root = document.documentElement;
  const PROTECTED = [
    'img[src*="/first-aid/"]',
    'img[src*="/deck-media/"]',
    'img[src*="/question-bank/media/"]',
    'img[src*="question-bank%2Fmedia"]',
    'img[src^="blob:"]',
    'img[src*="/storage/v1/object/"]',
    'video',
    'canvas',
    '[data-protected-media]'
  ].join(',');

  const css = `
:is(${PROTECTED}){-webkit-user-select:none;user-select:none;-webkit-user-drag:none;-webkit-touch-callout:none}
html[data-step1-shield] :is(${PROTECTED}){opacity:0!important;filter:blur(32px)!important;transition:none!important}
@media print{:is(${PROTECTED}){visibility:hidden!important}}
`;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch {
    const style = document.createElement('style');
    style.textContent = css;
    (document.head || root).appendChild(style);
  }

  let shieldTimer = 0;
  function shield(ms) {
    root.setAttribute('data-step1-shield', '');
    clearTimeout(shieldTimer);
    shieldTimer = setTimeout(() => root.removeAttribute('data-step1-shield'), ms);
  }
  function unshieldSoon() {
    clearTimeout(shieldTimer);
    shieldTimer = setTimeout(() => root.removeAttribute('data-step1-shield'), 150);
  }

  const isEditable = el => !!(el && el.closest && el.closest('input,textarea,select,[contenteditable=""],[contenteditable="true"]'));
  const isProtected = el => !!(el && el.matches && el.matches(PROTECTED));

  // Context menu: allowed in editable fields (paste, spellcheck), blocked elsewhere.
  document.addEventListener('contextmenu', event => {
    if (!isEditable(event.target)) event.preventDefault();
  }, { capture: true });

  // No dragging protected media out of the page.
  document.addEventListener('dragstart', event => {
    if (isProtected(event.target)) event.preventDefault();
  }, { capture: true });

  document.addEventListener('keydown', event => {
    const key = (event.key || '').toLowerCase();
    const mod = event.ctrlKey || event.metaKey;

    // Screenshot chords: Win+Shift+S, Cmd+Shift+3/4/5, Cmd+Ctrl+Shift+3/4.
    // The operating system swallows the capture key, so hide protected media as
    // soon as both modifiers are held. If the chord turns out to be an ordinary
    // shortcut that reaches the page (Cmd+Shift+Z, Cmd+Shift+T...), show it again.
    if (event.shiftKey && event.metaKey) {
      if (key === 'meta' || key === 'os' || key === 'shift' || ['3', '4', '5', '6', 's'].includes(key)) shield(5000);
      else unshieldSoon();
    }
    if (key === 'printscreen') { shield(2500); }

    const devtools =
      key === 'f12' ||
      (mod && event.shiftKey && ['i', 'j', 'c', 'k'].includes(key)) ||
      (event.metaKey && event.altKey && ['i', 'j', 'c', 'u'].includes(key));
    const viewSource = mod && !event.shiftKey && key === 'u';
    const savePage = mod && !event.shiftKey && key === 's';
    if (devtools || viewSource || savePage) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, { capture: true });

  document.addEventListener('keyup', event => {
    const key = (event.key || '').toLowerCase();
    if (key === 'printscreen') {
      shield(2500);
      // Best effort: replace the captured image on the clipboard.
      try { navigator.clipboard && navigator.clipboard.writeText('').catch(() => {}); } catch {}
    }
  }, { capture: true });

  // If the window loses focus while a screenshot chord is held (the OS overlay
  // took over), keep the media hidden a little longer.
  window.addEventListener('blur', () => {
    if (root.hasAttribute('data-step1-shield')) shield(4000);
  });

  // Faster repeat visits: register the site's service worker (the same script
  // and scope the focus-timer alerts use) so content-hashed build files and the
  // versioned UI-layer files are served from a local cache. Runs after load,
  // when the browser is idle, and never asks for notification permission.
  function registerStaticCache() {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    if (location.pathname.indexOf('/usmle-study-site/admin-dashboard/') === 0) return;
    const prefix = location.origin + '/usmle-study-site/_next/static/';
    const layer = location.origin + '/usmle-study-site/enhance/';
    navigator.serviceWorker.register('/usmle-study-site/focus-timer-sw.js', { scope: '/usmle-study-site/' })
      .then(() => navigator.serviceWorker.ready)
      .then(registration => {
        const urls = performance.getEntriesByType('resource').map(entry => entry.name)
          .filter(url => (url.indexOf(prefix) === 0 && url.indexOf('?') < 0) ||
            (url.indexOf(layer) === 0 && /^[a-z.]+\?v=[0-9a-f]{10}$/.test(url.slice(layer.length))));
        if (registration.active && urls.length) registration.active.postMessage({ type: 'step1tasks-cache-warm', urls });
      })
      .catch(() => {});
  }
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(registerStaticCache, { timeout: 10000 }) : setTimeout(registerStaticCache, 3000));
  if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });

  try {
    const warning = 'Stop! This browser feature is intended for developers. If someone told you to copy and paste something here, it is a scam that can give them access to your step1tasks account.';
    console.log('%cStop!', 'color:#c0392b;font:700 40px system-ui,sans-serif');
    console.log('%c' + warning, 'font:16px system-ui,sans-serif');
  } catch {}
})();
