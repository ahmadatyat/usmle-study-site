/* Runs before first paint (loaded without defer). Picks theme, language and
   which view to show, so a reload never flashes a loading screen: a stored
   owner session opens the console frame at once and revalidates behind it. */
(() => {
  'use strict';
  const root = document.documentElement;
  let preference = 'system', language = 'en', hasSession = false;
  try {
    const stored = localStorage.getItem('studywell-theme');
    preference = stored === 'light' || stored === 'dark' ? stored : 'system';
    language = localStorage.getItem('studywell-ui-language') === 'ar' ? 'ar' : 'en';
    const raw = sessionStorage.getItem('studywell-owner-console-auth-v1');
    const session = raw ? JSON.parse(raw) : null;
    hasSession = Boolean(session && (session.access_token || session.refresh_token));
  } catch {
    /* Storage blocked: defaults below. */
  }
  const dark = preference === 'dark' || (preference === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.themePreference = preference;
  root.lang = language;
  root.dir = language === 'ar' ? 'rtl' : 'ltr';
  root.dataset.consoleView = hasSession ? 'console' : 'login';
  // Row counts from the last visit (app.js, bookshop.js): tables hold that much
  // space from the first paint, so their answers move nothing (fix-layout-shift).
  try {
    const rows = JSON.parse(localStorage.getItem('step1tasks-owner-console-rows-v1') || '{}');
    const caps = { people: 25, codes: 100, grants: 12, deployments: 20, 'table-metrics': 40, 'database-metrics': 12, 'provider-measurements': 40, 'shop-orders': 100, 'shop-items': 100 };
    for (const [name, cap] of Object.entries(caps)) {
      const n = Number(rows[name]);
      if (Number.isInteger(n) && n >= 0) root.style.setProperty(`--rows-${name}`, String(Math.min(n, cap)));
    }
  } catch {
    /* Nothing remembered: the stylesheet's typical counts apply. */
  }
  const sections = ['overview', 'people', 'access', 'waitlist', 'payments', 'content', 'messages', 'system'];
  const anchors = { 'bookshop-admin': 'content', 'videos-admin': 'content', 'telegram-admin': 'messages', 'updates-admin': 'messages', 'payments-admin': 'payments', 'waitlist-admin': 'waitlist' };
  const hash = location.hash.slice(1);
  root.dataset.section = sections.includes(hash) ? hash : anchors[hash] || 'overview';
})();
