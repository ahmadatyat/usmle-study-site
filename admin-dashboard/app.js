/* step1tasks owner console.
   - No loading screen: boot.js opens the console frame before paint when this
     tab holds a session, the last report is drawn from this tab's
     sessionStorage, and fresh data replaces it in place (stale-while-revalidate).
   - Owner check happens in the browser first (SHA-256 of the confirmed email,
     so the address is not published here) and again in the database for every
     report and action.
   - Every label is set with textContent; no HTML strings are built. */
(() => {
  'use strict';
  const OWNER_DIGEST = 'b95561ad50deedb738cb3a9f3f95dc0bf75219d5c23dae79fd5986dd8ff393fa';
  const AUTH_KEY = 'studywell-owner-console-auth-v1';
  const CACHE_KEY = 'step1tasks-owner-console-cache-v1';
  const SECTIONS = ['overview', 'people', 'access', 'waitlist', 'payments', 'content', 'messages', 'system'];
  const ANCHORS = { 'bookshop-admin': 'content', 'videos-admin': 'content', 'telegram-admin': 'messages', 'updates-admin': 'messages', 'payments-admin': 'payments', 'waitlist-admin': 'waitlist' };
  const TITLES = { overview: 'Overview', people: 'People', access: 'Access', waitlist: 'Waitlist', payments: 'Payments', content: 'Content', messages: 'Messages', system: 'System' };
  const STEP1_FEATURES = ['planning', 'resources', 'exams', 'flashcards', 'avatar', 'team'];
  const FEATURE_NAMES = { planning: 'Planning', resources: 'Resources', exams: 'Exams', flashcards: 'Flashcards', avatar: 'Avatar', team: 'Team and focus', step2: 'Step 2 CK' };
  const FAMILY_NAMES = { tasks: 'Tasks', focus: 'Focus sessions', questions: 'Question bank', flashcards: 'Flashcards', videos: 'Lesson videos', book: 'Book reader', plan: 'Study plan', search: 'Search', team: 'Study teams' };

  const root = document.documentElement;
  const byId = id => document.getElementById(id);
  const C = window.Step1Charts;
  const I = window.Step1AdminI18n || { t: text => text, apply: () => {} };
  const t = text => I.t(text);
  // Runtime sentences with numbers: the template is translated, then filled.
  const tf = (template, vars = {}) => t(template).replace(/\{(\w+)\}/g, (_, key) => (vars[key] ?? ''));
  const login = byId('login'), shell = byId('overview'), statusPanel = byId('status-panel');
  const message = byId('message');

  const state = {
    client: null, version: 0, user: null, ready: false, signingOut: false, wasSignedIn: false,
    days: 30, section: 'overview', report: null, reportState: 'idle', overview: null, services: null,
    access: null, people: { query: '', offset: 0, limit: 25, total: 0, loaded: false, selected: null, version: 0 },
    personRequest: null, lastLoad: 0, mounted: { payments: false, updates: false, waitlist: false },
    // Edge Function answers this console saw itself: name -> { ok, at, error }.
    health: {},
  };

  // ---- Small helpers -------------------------------------------------------
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#${name}`);
    svg.append(use);
    return svg;
  }
  const locale = () => (root.lang === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB');
  const num = value => (Number.isFinite(Number(value)) ? new Intl.NumberFormat(locale()).format(Number(value)) : '—');
  const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');
  function dateTime(value, style) {
    if (!value) return t('Never');
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return t('Unavailable');
    return new Intl.DateTimeFormat(locale(), style || { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }
  const dateOnly = value => dateTime(value, { day: 'numeric', month: 'short', year: 'numeric' });
  const clock = value => dateTime(value, { hour: '2-digit', minute: '2-digit' });
  function ago(value) {
    if (!value) return t('Never');
    const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
    const days = Math.round((Date.now() - date.getTime()) / 86400000);
    if (!Number.isFinite(days)) return '—';
    const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
    if (days < 1 && value.length === 10) return rtf.format(0, 'day');
    if (days < 1) return rtf.format(-Math.max(0, Math.round((Date.now() - date.getTime()) / 3600000)), 'hour');
    if (days < 45) return rtf.format(-days, 'day');
    return rtf.format(-Math.round(days / 30), 'month');
  }
  function bytes(value) {
    if (!Number.isFinite(Number(value))) return t('Unavailable');
    let n = Number(value), unit = 0;
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
    while (n >= 1024 && unit < units.length - 1) { n /= 1024; ++unit; }
    // The console's own locale (Latin digits in Arabic too), not the browser default.
    return `${n.toLocaleString(locale(), { maximumFractionDigits: 2 })} ${units[unit]}`;
  }
  // Every Step 1 feature reads as one phrase, so access rows stay one line.
  const featureText = features => {
    const list = features || [];
    const step1 = STEP1_FEATURES.every(f => list.includes(f));
    const rest = step1 ? list.filter(f => !STEP1_FEATURES.includes(f)) : list;
    return [...(step1 ? [t('Step 1 study tools')] : []), ...rest.map(f => t(FEATURE_NAMES[f] || f))].join(' · ');
  };
  // Access codes last N hours, days or months (access_codes.duration_unit).
  const DURATION_UNITS = { hours: '{n} hours', days: '{n} days', months: '{n} months' };
  const durationText = (value, unit) => (DURATION_UNITS[unit] ? tf(DURATION_UNITS[unit], { n: num(value) }) : `${num(value)} ${unit ?? ''}`.trim());
  const sum = (rows, key) => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const current = version => version === state.version;
  const uuid = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}-4000-8000-000000000000`);
  function missingRpc(error) {
    const code = String(error?.code || '');
    return code === 'PGRST202' || code === '42883' || error?.status === 404 || /could not find the function/i.test(String(error?.message || ''));
  }
  function pill(text, tone) {
    const node = el('span', 'pill', text);
    if (tone) node.dataset.tone = tone;
    return node;
  }

  let toastTimer;
  function toast(text, tone) {
    const node = byId('toast');
    clearTimeout(toastTimer);
    node.textContent = text;
    if (tone) node.dataset.tone = tone; else delete node.dataset.tone;
    node.dataset.open = '';
    // Close, then clear the text only once the exit transition has run, so
    // the words do not vanish before the box does.
    toastTimer = setTimeout(() => {
      delete node.dataset.open;
      toastTimer = setTimeout(() => { node.textContent = ''; }, 220);
    }, tone === 'error' ? 8000 : 4000);
  }
  function notify(text, tone) {
    message.textContent = text;
    message.hidden = !text;
    if (tone) message.dataset.tone = tone; else delete message.dataset.tone;
    if (text) message.focus();
  }

  // ---- Confirmation (typed for destructive actions) ------------------------
  const dialog = byId('confirm-dialog');
  function confirmAction({ title, body, action, typed, danger }) {
    if (typeof dialog?.showModal !== 'function') return Promise.resolve(window.confirm(`${title}\n\n${body}`));
    return new Promise(resolve => {
      byId('confirm-title').textContent = title;
      byId('confirm-body').textContent = body;
      const ok = byId('confirm-ok');
      const input = byId('confirm-input');
      ok.textContent = action;
      ok.className = danger ? 'btn btn--danger' : 'btn btn--primary';
      byId('confirm-type-label').hidden = !typed;
      input.value = '';
      input.required = Boolean(typed);
      // The word to type follows the console language; the English word is accepted too,
      // so a Latin keyboard never blocks the action.
      const word = typed ? t(typed) : '';
      const matches = () => [typed, word].includes(input.value.trim().toLowerCase());
      if (typed) {
        byId('confirm-type-hint').textContent = tf('Type “{word}” to confirm', { word });
        ok.disabled = true;
        input.oninput = () => { ok.disabled = !matches(); };
      } else {
        ok.disabled = false;
        input.oninput = null;
      }
      dialog.returnValue = '';
      const opener = document.activeElement;
      dialog.addEventListener('close', () => {
        resolve(dialog.returnValue === 'ok' && (!typed || matches()));
        // The opener is usually disabled while it waits, so the browser cannot return
        // focus to it; once the caller has re-enabled it, do so (WCAG 2.4.3).
        setTimeout(() => {
          const active = document.activeElement;
          const lost = !active || active === document.body || active.closest('dialog:not([open])');
          if (lost && opener?.isConnected && !opener.disabled) opener.focus();
        }, 0);
      }, { once: true });
      dialog.showModal();
      (typed ? input : ok).focus();
    });
  }
  window.Step1AdminConfirm = confirmAction;

  // ---- Views and sections --------------------------------------------------
  function setView(view) {
    root.dataset.consoleView = view;
    login.hidden = view !== 'login';
    statusPanel.hidden = view !== 'denied';
    shell.hidden = view !== 'console';
  }
  function sectionFromHash() {
    const hash = location.hash.slice(1);
    if (SECTIONS.includes(hash)) return { section: hash, anchor: null };
    if (ANCHORS[hash]) return { section: ANCHORS[hash], anchor: hash };
    return { section: 'overview', anchor: null };
  }
  function showSection(section, anchor) {
    if ((section === 'payments' || section === 'waitlist') && !state.mounted[section] && state.ready) section = 'overview';
    state.section = section;
    root.dataset.section = section;
    byId('view-title').textContent = t(TITLES[section]);
    document.querySelectorAll('.nav a[data-section]').forEach(link => {
      if (link.dataset.section === section) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.title = tf('{section} · step1tasks console', { section: t(TITLES[section]) });
    revealTab();
    if (anchor) byId(anchor)?.scrollIntoView({ block: 'start' });
    if (section === 'people' && state.ready && !state.people.loaded) void loadPeople();
    // Charts drawn while their section was hidden measured zero width; redraw.
    if (state.ready) (window.requestAnimationFrame || setTimeout)(() => redraw(section));
    queueScrollers();
  }
  window.addEventListener('hashchange', () => {
    const { section, anchor } = sectionFromHash();
    showSection(section, anchor);
    focusArrival(anchor);
  });
  // Keyboard and screen-reader users land where the link pointed: the section
  // title, or the heading of the anchored panel ("Needs you" rows, WCAG 2.4.3).
  function focusArrival(anchor) {
    const target = anchor ? byId(anchor) : null;
    const heading = target ? target.querySelector('h2, h3') || target : byId('view-title');
    if (!heading) { byId('content').focus({ preventScroll: true }); return; }
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: !anchor });
  }

  // ---- Theme ---------------------------------------------------------------
  byId('theme-toggle').addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    root.dataset.themePreference = next;
    try { localStorage.setItem('studywell-theme', next); } catch { /* Not stored. */ }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#141518' : '#f7f7f8');
    redraw(state.section);
  });

  // ---- Cache (this tab only, cleared on sign-out) --------------------------
  function readCache() {
    try { return JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null'); } catch { return null; }
  }
  function writeCache() {
    if (!state.user) return;
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ v: 1, userId: state.user.id, days: state.days, report: state.report, overview: state.overview, services: state.services, savedAt: Date.now() }));
    } catch { /* Quota or blocked storage: the console still works without it. */ }
  }
  function dropCache() {
    try { sessionStorage.removeItem(CACHE_KEY); } catch { /* Nothing stored. */ }
  }

  // ---- Clearing ------------------------------------------------------------
  function clearData() {
    ++state.version;
    state.ready = false;
    state.report = null; state.reportState = 'idle'; state.overview = null; state.services = null; state.access = null; state.health = {}; state.servicesFailed = false;
    state.people = { query: '', offset: 0, limit: 25, total: 0, loaded: false, selected: null, version: state.people.version + 1 };
    window.BookshopAdmin?.clear();
    window.TelegramAdmin?.clear();
    window.VideoAdmin?.clear();
    unmountModules();
    for (const id of ['grants', 'accounts', 'codes', 'people-rows', 'attention', 'database-metrics', 'table-metrics', 'api-traffic', 'provider-measurements', 'deployments', 'person', 'function-health']) byId(id).replaceChildren();
    for (const id of ['chart-active', 'chart-features', 'chart-funnel', 'chart-retention', 'chart-questions', 'chart-minutes', 'accounts-chart', 'chart-grants', 'traffic-chart', 'spark-active', 'spark-minutes', 'spark-new', 'spark-questions']) byId(id).replaceChildren();
    for (const id of ['db-size', 'storage-size', 'storage-files', 'db-connections', 'grant-count', 'supabase-status', 'bandwidth-status', 'scrape-status', 'vercel-status', 'updated', 'directory-count', 'password-limit', 'code-message', 'people-count', 'people-page', 'session-detail', 'hosting', 'saved-records', 'login-limit', 'functions-status']) byId(id).textContent = '';
    for (const id of ['total', 'today', 'active', 'questions']) byId(id).textContent = '—';
    for (const id of ['new-delta', 'today-delta', 'range-delta', 'accuracy']) { byId(id).textContent = ''; delete byId(id).dataset.dir; }
    byId('grant-search').value = '';
    byId('people-search').value = '';
    byId('create-code').disabled = true;
    byId('code-form').reset();
    syncLimits();
    byId('nav-attention').hidden = true;
    byId('nav-orders').hidden = true;
    delete byId('updated').dataset.state;
  }
  function unmountModules() {
    if (state.mounted.payments) { try { window.Step1AdminPayments?.unmount(); } catch { /* Module owns its errors. */ } }
    if (state.mounted.updates) { try { window.Step1AdminUpdates?.unmount(); } catch { /* Module owns its errors. */ } }
    if (state.mounted.waitlist) { try { window.Step1AdminWaitlist?.unmount(); } catch { /* Module owns its errors. */ } }
    state.mounted.payments = false;
    state.mounted.updates = false;
    state.mounted.waitlist = false;
    byId('payments-admin').replaceChildren();
    byId('updates-admin').replaceChildren();
    byId('updates-admin').hidden = true;
    byId('waitlist-admin').replaceChildren();
    byId('nav-payments').hidden = true;
    byId('nav-waitlist').hidden = true;
  }
  function showLogin(note) {
    clearData();
    dropCache();
    setView('login');
    byId('password').value = '';
    notify(note || '', note ? 'info' : undefined);
  }
  function showStatus(title, description, canRetry) {
    setView('denied');
    byId('status-title').textContent = t(title);
    byId('status-description').textContent = description ? t(description) : '';
    byId('retry').hidden = !canRetry;
  }

  // ---- Scrolling tables reachable by keyboard (WCAG 2.1.1) ----------------
  // A table wider than its box scrolls sideways. When nothing inside can take
  // focus, the box itself becomes a named, focusable region so arrow keys reach
  // the hidden columns; it stops being a tab stop once it fits again.
  const SCROLLERS = '.table-wrap';
  const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex="0"]';
  function markScrollers() {
    document.querySelectorAll(SCROLLERS).forEach(box => {
      const scrolls = box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1;
      const inner = box.querySelector(FOCUSABLE);
      if (scrolls && !inner) {
        if (box.getAttribute('tabindex') === '0') return;
        const heading = box.closest('section, .panel')?.querySelector('h2[id], h3[id]');
        box.setAttribute('tabindex', '0');
        box.setAttribute('role', 'region');
        if (heading) box.setAttribute('aria-labelledby', heading.id);
        else box.setAttribute('aria-label', t('Table'));
        box.dataset.scrollRegion = '';
      } else if (box.dataset.scrollRegion !== undefined) {
        for (const name of ['tabindex', 'role', 'aria-labelledby', 'aria-label', 'data-scroll-region']) box.removeAttribute(name);
      }
    });
  }
  function queueScrollers() {
    if (state.scrollerFrame) return;
    state.scrollerFrame = (window.requestAnimationFrame || setTimeout)(() => { state.scrollerFrame = 0; markScrollers(); });
  }
  if (typeof MutationObserver === 'function') new MutationObserver(queueScrollers).observe(byId('content'), { childList: true, subtree: true });
  window.addEventListener('resize', queueScrollers);

  // ---- Phone section bar: fade the edge that has more tabs behind it --------
  const navBar = document.querySelector('.nav');
  function navEdges() {
    const hidden = navBar.scrollWidth - navBar.clientWidth;
    const along = Math.abs(navBar.scrollLeft); // negative in RTL
    navBar.toggleAttribute('data-more-start', hidden > 2 && along > 2);
    navBar.toggleAttribute('data-more-end', hidden > 2 && along < hidden - 2);
  }
  navBar.addEventListener('scroll', navEdges, { passive: true });
  window.addEventListener('resize', navEdges);
  // The current section's tab is always in view on a phone.
  function revealTab() {
    const tab = navBar.querySelector('a[aria-current="page"]');
    if (tab && navBar.scrollWidth > navBar.clientWidth) {
      // Sideways only: scrollIntoView could also move the page.
      const r = tab.getBoundingClientRect(), b = navBar.getBoundingClientRect();
      if (r.left < b.left + 24) navBar.scrollLeft -= b.left + 24 - r.left;
      else if (r.right > b.right - 24) navBar.scrollLeft += r.right - (b.right - 24);
    }
    navEdges();
  }

  // ---- Owner check ---------------------------------------------------------
  async function ownerVerdict(user) {
    if (!user || user.is_anonymous || !user.email_confirmed_at || !user.email) return false;
    const subtle = window.crypto?.subtle;
    if (!subtle) return true; // Cannot check here; the database still refuses non-owners.
    const data = new TextEncoder().encode(user.email.trim().toLowerCase());
    const digest = await subtle.digest('SHA-256', data);
    const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    return hex === OWNER_DIGEST;
  }

  // ---- Overview: tiles, attention, charts ----------------------------------
  const rangeLabel = () => t(state.days === 365 ? '12 months' : `${state.days} days`);
  function validReport(r) {
    return Boolean(r && Array.isArray(r.series) && r.accounts && r.active && Array.isArray(r.features) && Array.isArray(r.retention) && r.funnel && Array.isArray(r.grants) && r.attention);
  }
  function validOverview(data) {
    const counts = [data?.accounts?.total, data?.accounts?.confirmed, data?.accounts?.activeLast30Days, data?.accounts?.createdLast7Days];
    if (!counts.every(n => Number.isSafeInteger(n) && n >= 0) || !Array.isArray(data?.accounts?.recent) || data.accounts.recent.length > 100) throw new Error('Invalid overview response');
    return data;
  }
  function delta(id, text, dir) {
    const node = byId(id);
    node.textContent = text;
    if (dir) node.dataset.dir = dir; else delete node.dataset.dir;
  }
  function change(now, before) {
    if (!(before > 0)) return { text: '', dir: null };
    const diff = Math.round(((now - before) / before) * 100);
    if (Math.abs(diff) < 3) return { text: t('level with the period before'), dir: null };
    return { text: tf('{arrow} {n}% on the period before', { arrow: diff > 0 ? '▲' : '▼', n: Math.abs(diff) }), dir: diff > 0 ? 'up' : 'down' };
  }

  function renderTiles() {
    const r = state.report;
    if (r) {
      const series = r.series;
      byId('total').textContent = num(r.accounts.total);
      const newChange = change(r.accounts.newInRange, r.accounts.newPrevious);
      delta('new-delta', `${tf('+{n} in {range}', { n: num(r.accounts.newInRange), range: rangeLabel() })}${newChange.text ? ` · ${newChange.text}` : ''}`, newChange.dir);
      byId('today').textContent = num(r.active.today);
      delta('today-delta', tf('{week} this week · {month} this month', { week: num(r.active.week), month: num(r.active.month) }));
      byId('active').textContent = num(r.active.range);
      const activeChange = change(r.active.range, r.active.previousRange);
      delta('range-delta', activeChange.text || tf('{n} study hours', { n: num(Math.round(sum(series, 'studyMinutes') / 60)) }), activeChange.dir);
      const questions = sum(series, 'questions');
      byId('questions').textContent = num(questions);
      delta('accuracy', questions ? tf('{pct} correct', { pct: pct(sum(series, 'correct'), questions) }) : tf('none in {range}', { range: rangeLabel() }));
      C.sparkline(byId('spark-new'), series.map(d => d.signups));
      C.sparkline(byId('spark-active'), series.map(d => d.active));
      C.sparkline(byId('spark-minutes'), series.map(d => d.studyMinutes));
      C.sparkline(byId('spark-questions'), series.map(d => d.questions));
    } else if (state.overview) {
      const a = state.overview.accounts;
      byId('total').textContent = num(a.total);
      delta('new-delta', tf('+{n} in {range}', { n: num(a.createdLast7Days), range: t('7 days') }));
      byId('active').textContent = num(a.activeLast30Days);
      delta('range-delta', t('signed in during the last 30 days'));
    }
  }

  // After a load, a tile still showing the loading mark has no source: say so.
  function settleTiles() {
    for (const id of ['total', 'today', 'active', 'questions']) if (byId(id).textContent === '…') byId(id).textContent = '—';
    if (state.report) return;
    const why = t(state.reportState === 'missing' ? 'Needs usage reports' : 'Could not load');
    if (!byId('today-delta').textContent) delta('today-delta', why);
    if (!byId('accuracy').textContent) delta('accuracy', why);
    if (!state.overview) { delta('new-delta', byId('new-delta').textContent || why); delta('range-delta', byId('range-delta').textContent || why); }
  }
  // Four fixed checks, always in the same order and the same rows, so the
  // list never changes height when the report lands (fix-layout-shift).
  const CHECKS = [
    { key: 'pendingOrders', href: '#bookshop-admin', go: 'Content', one: 'book order waits for review', many: 'book orders wait for review', label: 'Book orders' },
    { key: 'expiringGrants', href: '#access', go: 'Access', one: 'access grant ends within 7 days', many: 'access grants end within 7 days', label: 'Access ending this week' },
    { key: 'fullCodes', href: '#access', go: 'Access', one: 'enabled access code is full', many: 'enabled access codes are full', label: 'Full access codes' },
    { key: 'unconfirmedAccounts', href: '#people', go: 'People', one: 'new account is not confirmed yet', many: 'new accounts are not confirmed yet', label: 'Unconfirmed new accounts' },
  ];
  function renderAttention() {
    const host = byId('attention');
    const a = state.report?.attention;
    const note = byId('attention-note');
    note.textContent = a ? '' : state.reportState === 'missing' ? t('Usage reports are not installed on this database yet, so these checks are not running.') : state.reportState === 'error' ? t('These checks could not load. Use Refresh to try again.') : '';
    let total = 0;
    const nodes = CHECKS.map(check => {
      const n = a ? Number(a[check.key]) || 0 : null;
      total += n || 0;
      const row = n ? el('a') : el('p', 'calm');
      if (n) row.href = check.href;
      // Zero reads as a count too ("0 book orders wait for review"), never as a
      // second negative beside the 0.
      const text = n === null ? t(check.label) : t(n === 1 ? check.one : check.many);
      row.append(el('span', 'n', n === null ? (state.reportState === 'idle' ? '…' : '—') : num(n)), el('span', null, text));
      // The arrow keeps its space on every row, so text wraps the same way
      // before and after the counts arrive.
      const go = el('span', 'go', t(check.go));
      go.append(icon('i-go'));
      if (!n) { go.setAttribute('aria-hidden', 'true'); go.classList.add('blank'); }
      row.append(go);
      return row;
    });
    host.replaceChildren(...nodes);
    byId('nav-attention').hidden = !total;
    byId('nav-attention').textContent = total ? badgeCount(total) : '';
    byId('nav-attention').setAttribute('aria-label', total === 1 ? t('1 item needs you') : tf('{n} items need you', { n: num(total) }));
    byId('nav-orders').hidden = !a?.pendingOrders;
    byId('nav-orders').textContent = a?.pendingOrders ? badgeCount(a.pendingOrders) : '';
    byId('nav-orders').setAttribute('aria-label', a?.pendingOrders === 1 ? t('1 order waiting') : tf('{n} orders waiting', { n: num(a?.pendingOrders || 0) }));
  }

  function weekChange(values) {
    if (values.length < 14) return null;
    const last = values.slice(-7).reduce((a, b) => a + b, 0) / 7;
    const before = values.slice(-14, -7).reduce((a, b) => a + b, 0) / 7;
    if (!(before > 0)) return null;
    return Math.round(((last - before) / before) * 100);
  }
  // A family added on the server before the console knows its name still reads as words.
  // A family the console has no name for shows its event code (in Arabic as is, like other codes).
  const familyName = family => (FAMILY_NAMES[family] ? t(FAMILY_NAMES[family]) : root.lang === 'ar' ? String(family || '') : String(family || '').replace(/[._-]+/g, ' ').replace(/^./, c => c.toUpperCase()));
  const chartOpts = {};
  function draw(id, kind, opts) {
    chartOpts[id] = { kind, opts };
    const host = byId(id);
    if (!host) return;
    C[kind](host, opts);
  }
  function redraw(section) {
    const view = document.querySelector(`.view[data-panel="${section}"]`);
    if (!view) return;
    for (const [id, { kind, opts }] of Object.entries(chartOpts)) {
      const host = byId(id);
      if (host && view.contains(host) && host.querySelector('.chart-plot svg')) C[kind](host, opts);
    }
    if (section === 'overview' && state.report) renderTiles();
  }
  function chartState(ids, kind, retry) {
    for (const [id, title] of ids) {
      const host = byId(id);
      if (!host) continue;
      if (kind === 'busy') { C.busy(host, true); continue; }
      delete chartOpts[id];
      if (kind === 'loading') C.loading(host, { title: t(title) });
      else if (kind === 'missing') C.empty(host, { title: t(title) }, t('Usage reports are not installed on this database yet. Apply the usage analytics migration to start counting.'));
      else C.failed(host, { title: t(title) }, retry);
    }
  }
  const OVERVIEW_CHARTS = [['chart-active', 'Daily active accounts'], ['chart-features', 'Feature use'], ['chart-funnel', 'New account journey'], ['chart-retention', 'Weekly return rate'], ['chart-questions', 'Questions answered'], ['chart-minutes', 'Study time'], ['accounts-chart', 'New accounts']];

  function renderCharts() {
    const r = state.report;
    if (!r) {
      if (state.reportState === 'missing' || state.reportState === 'error') {
        chartState(OVERVIEW_CHARTS, state.reportState === 'missing' ? 'missing' : 'error', () => void loadReport());
        if (state.overview) renderAccountsFallback();
      }
      return;
    }
    const s = r.series;
    const labels = s.map(d => d.day);
    const active = s.map(d => d.active);
    const change7 = weekChange(active);
    const today = active[active.length - 1] || 0;
    draw('chart-active', 'line', {
      title: change7 === null ? tf('{n} active accounts today', { n: num(today) }) : Math.abs(change7) < 5 ? tf('Daily activity is steady at about {n} accounts a day', { n: num(Math.round(active.slice(-7).reduce((a, b) => a + b, 0) / 7)) }) : tf(change7 > 0 ? 'Daily active accounts are up {n}% on the week before' : 'Daily active accounts are down {n}% on the week before', { n: Math.abs(change7) }),
      subtitle: tf('Accounts that opened the app each day, last {range}', { range: rangeLabel() }),
      labels, series: [{ name: t('Active accounts'), values: active }], area: true, bucketMode: 'mean', height: 230,
      emptyText: t('No one has opened the app in this range yet. Activity appears here a minute after a signed-in visit.'),
    });

    const features = r.features.filter(f => f.family !== 'app');
    const lead = features[0];
    draw('chart-features', 'bars', {
      title: lead ? tf('{feature} leads: {n} accounts used it', { feature: familyName(lead.family), n: num(lead.users) }) : t('Feature use'),
      subtitle: tf('Accounts that used each part of the site, last {range}', { range: rangeLabel() }),
      items: features.map(f => ({ label: familyName(f.family), value: f.users, cells: [f.users, f.count], read: [{ name: t('accounts'), value: num(f.users), color: 'var(--chart-1)' }, { name: t('events'), value: num(f.count) }] })),
      labelHeading: t('Feature'), columns: [t('Accounts'), t('Events')], valueName: t('accounts'),
      emptyText: t('No feature use recorded in this range yet.'),
    });

    const f = r.funnel;
    draw('chart-funnel', 'funnel', {
      title: f.signedUp ? tf('{pct} of new accounts finished a first task', { pct: pct(f.firstTask, f.signedUp) }) : t('New account journey'),
      subtitle: tf('Accounts created in the last {range}. Week two counts accounts at least 14 days old.', { range: rangeLabel() }),
      stages: [
        { label: t('Signed up'), value: f.signedUp },
        { label: t('Made a plan'), value: f.planCreated },
        { label: t('First task'), value: f.firstTask },
        { label: t('Back in week two'), value: f.weekTwoActive, base: f.weekTwoEligible },
      ],
      emptyText: t('No new accounts in this range yet.'),
    });

    const cohorts = r.retention.map(c => ({ week: c.week, size: Number(c.size) || 0, weeks: c.weeks }));
    const second = cohorts.filter(c => c.weeks[1] !== null && c.weeks[1] !== undefined && c.size);
    const avg = second.length ? Math.round((second.reduce((n, c) => n + c.weeks[1] / c.size, 0) / second.length) * 100) : null;
    draw('chart-retention', 'heat', {
      title: avg === null ? t('Weekly return rate') : tf('On average {n}% come back in their second week', { n: avg }),
      subtitle: t('Share of each sign-up week active in later weeks (last 8 weeks)'),
      cohorts, emptyText: t('No sign-ups in the last 8 weeks yet.'),
    });

    const questions = s.map(d => d.questions);
    const correct = s.map(d => Math.min(d.correct, d.questions));
    const totalQ = questions.reduce((a, b) => a + b, 0);
    draw('chart-questions', 'columns', {
      title: totalQ ? tf('{n} questions answered, {pct} correct', { n: num(totalQ), pct: pct(correct.reduce((a, b) => a + b, 0), totalQ) }) : t('Questions answered'),
      subtitle: tf('Per day, last {range}', { range: rangeLabel() }),
      labels, series: [{ name: t('Correct'), values: correct }, { name: t('Not correct'), values: questions.map((q, i) => q - correct[i]) }], height: 238,
      emptyText: t('No questions answered in this range yet.'),
    });

    const study = s.map(d => d.studyMinutes);
    const hours = Math.round(study.reduce((a, b) => a + b, 0) / 60);
    draw('chart-minutes', 'line', {
      title: hours ? tf('Students spent {n} hours with the site open', { n: num(hours) }) : t('Study time'),
      subtitle: tf('Minutes per day: time on the site, focus sessions and lesson videos, last {range}', { range: rangeLabel() }),
      labels, series: [{ name: t('On the site'), values: study }, { name: t('Focus sessions'), values: s.map(d => d.focusMinutes) }, { name: t('Lesson videos'), values: s.map(d => d.videoMinutes) }],
      emptyText: t('No study time recorded in this range yet.'),
    });

    const signups = s.map(d => d.signups);
    const newChange = change(r.accounts.newInRange, r.accounts.newPrevious);
    draw('accounts-chart', 'columns', {
      title: newChange.dir ? tf(newChange.dir === 'up' ? '{n} new accounts in {range}, up {pct}% on the period before' : '{n} new accounts in {range}, down {pct}% on the period before', { n: num(r.accounts.newInRange), range: rangeLabel(), pct: Math.abs(Math.round(((r.accounts.newInRange - r.accounts.newPrevious) / r.accounts.newPrevious) * 100)) }) : tf('{n} new accounts in {range}', { n: num(r.accounts.newInRange), range: rangeLabel() }),
      subtitle: tf('{n} of {total} accounts have confirmed their email', { n: num(r.accounts.confirmed), total: num(r.accounts.total) }),
      labels, series: [{ name: t('New accounts'), values: signups }],
      emptyText: t('No new accounts in this range.'),
    });

    renderGrantsChart();
  }
  function renderAccountsFallback() {
    const a = state.overview.accounts;
    draw('accounts-chart', 'bars', {
      title: tf('{n} accounts, {active} signed in this month', { n: num(a.total), active: num(a.activeLast30Days) }),
      subtitle: t('From the sign-in service (usage reports are not available)'),
      items: [['Total accounts', a.total], ['Confirmed', a.confirmed], ['Signed in · 30 days', a.activeLast30Days], ['New · 7 days', a.createdLast7Days]].map(([label, value]) => ({ label: t(label), value })),
      labelHeading: t('Measure'), valueName: t('Accounts'),
    });
  }
  function renderGrantsChart() {
    const grants = state.report?.grants;
    if (!grants) return;
    const kinds = [['step1', t('Step 1 codes')], ['step2', 'Step 2 CK'], ['direct', t('Granted directly')]];
    const keys = [{ key: 'active', name: t('Active') }, { key: 'expiring', name: t('Ends within 14 days') }, { key: 'expired', name: t('Expired') }, { key: 'revoked', name: t('Revoked') }];
    const rows = kinds.map(([kind, label]) => ({ label, parts: keys.map(k => ({ key: k.key, value: Number(grants.find(g => g.kind === kind && g.status === k.key)?.count) || 0 })) }));
    const active = sum(grants.filter(g => g.status === 'active' || g.status === 'expiring'), 'count');
    const expiring = sum(grants.filter(g => g.status === 'expiring'), 'count');
    draw('chart-grants', 'stacked', {
      title: expiring ? tf('{n} grants are active; {soon} end within 14 days', { n: num(active), soon: num(expiring) }) : tf('{n} grants are active', { n: num(active) }),
      subtitle: t('Every access grant by source and state'),
      rows, keys, labelHeading: t('Source'), emptyText: t('No access has been granted yet.'),
    });
  }

  function renderOverviewFunction() {
    const data = state.overview;
    const rows = data.accounts.recent.map(account => {
      const row = document.createElement('tr');
      for (const value of [account.email ?? t('No email'), account.email_confirmed_at ? t('Yes') : t('No'), dateTime(account.created_at), dateTime(account.last_sign_in_at), account.trial_ends_at ? dateTime(account.trial_ends_at) : t('Not recorded')]) {
        row.append(el('td', null, value));
      }
      return row;
    });
    byId('accounts').replaceChildren(...rows);
    byId('directory-count').textContent = tf('{count} accounts shown', { count: num(data.accounts.recent.length) });
    byId('password-limit').textContent = data.limits?.passwords ? t('Passwords are never visible to the owner.') : '';
    renderSite();
    renderTiles();
    if (!state.report && (state.reportState === 'missing' || state.reportState === 'error')) renderAccountsFallback();
  }

  // ---- Loading -------------------------------------------------------------
  function setStamp(kind, text) {
    const node = byId('updated');
    node.textContent = text;
    if (kind) node.dataset.state = kind; else delete node.dataset.state;
  }
  function finishStamp(version, failures) {
    if (!current(version)) return;
    const when = state.report?.generatedAt || state.overview?.generatedAt;
    if (failures.length && !when) setStamp('error', t('Account activity unavailable. Use Refresh to retry; other controls still work.'));
    else if (failures.length) setStamp('error', tf('Could not refresh {areas}. Showing figures from {time}.', { areas: new Intl.ListFormat(locale(), { type: 'conjunction' }).format(failures.map(t)), time: clock(when) }));
    else setStamp(null, `${t('Updated')} ${clock(when || new Date())}`);
  }

  async function loadReport() {
    const version = state.version;
    const hadReport = Boolean(state.report);
    if (hadReport) chartState(OVERVIEW_CHARTS.concat([['chart-grants', '']]), 'busy');
    else if (state.reportState !== 'missing') chartState(OVERVIEW_CHARTS, 'loading');
    try {
      const { data, error } = await state.client.rpc('admin_usage_report', { p_days: state.days });
      if (!current(version)) return true;
      if (error) {
        state.reportState = missingRpc(error) ? 'missing' : 'error';
        if (!hadReport || state.reportState === 'missing') { state.report = null; renderCharts(); }
        else state.reportState = 'ready';
        renderAttention();
        document.querySelectorAll('.chart[data-state="refreshing"]').forEach(node => { node.dataset.state = ''; });
        return state.reportState === 'missing';
      }
      if (!validReport(data)) throw new Error('Invalid report');
      document.querySelectorAll('.chart[data-state="refreshing"]').forEach(node => { node.dataset.state = ''; });
      state.report = data;
      state.reportState = 'ready';
      renderTiles();
      renderCharts();
      renderAttention();
      writeCache();
      return true;
    } catch {
      if (!current(version)) return true;
      state.reportState = state.report ? 'ready' : 'error';
      if (!state.report) renderCharts();
      document.querySelectorAll('.chart[data-state="refreshing"]').forEach(node => { node.dataset.state = ''; });
      renderAttention();
      return false;
    }
  }

  // ---- Function health (System > Functions) ---------------------------------
  // A short, translated reason for a failed Edge Function call. Never the raw
  // body: it can carry server detail the owner does not need here.
  function callFailure(error) {
    const status = Number(error?.context?.status);
    if (status) return tf('HTTP {status}', { status });
    if (/timeout|abort/i.test(String(error?.name || error?.message || ''))) return t('No answer before the time limit');
    return t('No answer (network or service down)');
  }
  // One function can answer several calls (admin-overview: accounts and
  // services); each is kept, so one success never hides the other's failure.
  function noteHealth(name, view, ok, error) {
    const calls = state.health[name] || (state.health[name] = {});
    calls[view] = { ok, at: Date.now(), error: ok ? '' : error || t('Failed') };
    renderFunctions();
  }
  document.addEventListener('step1admin:function', event => {
    const d = event.detail || {};
    if (state.ready && typeof d.name === 'string') noteHealth(d.name, String(d.view || 'main'), Boolean(d.ok), d.error ? String(d.error) : '');
  });

  // ---- After the owner acts: "Needs you" and the nav badges follow at once ---
  // Any module that changes something the checks count (an order status, a
  // grant, a code) dispatches `step1admin:changed`. A module that knows the new
  // count passes it (detail.pendingOrders) so the badge moves at once; the
  // report is then asked again, quietly, for the server's own numbers.
  function announceChange(area, extra) {
    document.dispatchEvent(new CustomEvent('step1admin:changed', { detail: { area, ...extra } }));
  }
  window.Step1AdminChanged = announceChange;
  let attentionTimer = 0;
  document.addEventListener('step1admin:changed', event => {
    if (!state.ready) return;
    const d = event.detail || {};
    if (state.report?.attention && Number.isSafeInteger(d.pendingOrders) && d.pendingOrders >= 0) {
      state.report.attention.pendingOrders = d.pendingOrders;
      renderAttention();
    }
    clearTimeout(attentionTimer);
    attentionTimer = setTimeout(() => void refreshAttention(), 250);
  });
  async function refreshAttention() {
    if (!state.ready || !state.client || state.reportState === 'missing') return;
    const version = state.version;
    const days = state.days;
    try {
      const { data, error } = await state.client.rpc('admin_usage_report', { p_days: days });
      if (!current(version) || days !== state.days || error || !validReport(data)) return;
      state.report = data;
      state.reportState = 'ready';
      renderAttention();
      renderGrantsChart();
      writeCache();
    } catch { /* The badges keep their last value; Refresh asks again. */ }
  }

  async function loadOverviewFunction() {
    const version = state.version;
    try {
      const { data, error } = await state.client.functions.invoke('admin-overview', { method: 'GET', timeout: 15000 });
      if (!current(version)) return true;
      if (error) { if (denied(error)) { noteHealth('admin-overview', 'accounts', false, callFailure(error)); return true; } throw error; }
      state.overview = validOverview(data);
      noteHealth('admin-overview', 'accounts', true);
      renderOverviewFunction();
      writeCache();
      return true;
    } catch (error) {
      if (!current(version)) return true;
      noteHealth('admin-overview', 'accounts', false, error?.message === 'Invalid overview response' ? t('Answer was not in the expected shape') : callFailure(error));
      if (!state.overview && !state.report) for (const id of ['total', 'active']) if (byId(id).textContent === '…') byId(id).textContent = '—';
      return false;
    }
  }

  async function loadServices() {
    const version = state.version;
    try {
      const { data, error } = await state.client.functions.invoke('admin-overview?view=services', { method: 'GET', timeout: 15000 });
      if (!current(version)) return true;
      if (error) { if (denied(error)) { noteHealth('admin-overview', 'services', false, callFailure(error)); return true; } throw error; }
      state.services = data;
      state.servicesFailed = false;
      noteHealth('admin-overview', 'services', true);
      renderServices(data);
      writeCache();
      return true;
    } catch (error) {
      if (!current(version)) return true;
      state.servicesFailed = true;
      noteHealth('admin-overview', 'services', false, callFailure(error));
      if (state.services) {
        byId('supabase-status').textContent = t('Service reports unavailable right now. Showing the last figures; use Refresh to retry.');
      } else {
        renderServices({ providers: { supabase: { reason: 'Service reports unavailable. Use Refresh to retry.' }, vercel: { reason: 'Deployment reports unavailable.' } } });
      }
      return false;
    }
  }

  function denied(error) {
    const status = error?.context?.status;
    if (status !== 401 && status !== 403) return false;
    clearData();
    dropCache();
    showStatus('Owner access required', 'Sign out and sign in with your verified owner account.');
    return true;
  }

  async function loadAll() {
    if (!state.client || !state.ready) return;
    const version = state.version;
    state.lastLoad = Date.now();
    setStamp('refreshing', t('Loading account activity…'));
    if (!state.report && !state.overview) {
      for (const id of ['total', 'today', 'active', 'questions']) byId(id).textContent = '…';
    }
    if (!state.services) {
      byId('supabase-status').textContent = t('Loading service reports…');
      byId('vercel-status').textContent = t('Loading deployment reports…');
      pendingFrames();
    }
    const jobs = [
      ['account activity', loadOverviewFunction()],
      ['usage reports', loadReport()],
      ['service reports', loadServices()],
      ['access codes', loadAccess()],
    ];
    if (state.people.loaded) jobs.push(['accounts', loadPeople()]);
    const results = await Promise.all(jobs.map(([, job]) => job));
    if (!current(version)) return;
    const failures = jobs.filter((_, i) => !results[i]).map(([name]) => name);
    settleTiles();
    finishStamp(version, failures);
  }

  // ---- Access codes and grants ---------------------------------------------
  async function mutateCode(action, data = {}) {
    const { data: result, error } = await state.client.rpc('manage_access', { p_action: action, p_data: data });
    if (error) throw new Error(t('Could not save access settings. Verify your owner sign-in, code uniqueness, limits and selected features, then retry.'));
    if (!Array.isArray(result?.codes) || !Array.isArray(result?.grants)) throw new Error(t('Invalid access response. Please retry.'));
    if (action !== 'list') announceChange('access');
    return result;
  }
  async function loadAccess() {
    const version = state.version;
    if (!state.access) {
      byId('code-message').textContent = t('Loading access codes…');
      pendingFrames();
    }
    try {
      const data = await mutateCode('list');
      if (!current(version)) return true;
      renderAccess(data);
      byId('code-message').textContent = '';
      return true;
    } catch (error) {
      if (!current(version)) return true;
      byId('code-message').textContent = error.message;
      if (!state.access) { byId('create-code').disabled = true; byId('codes').replaceChildren(); byId('grants').replaceChildren(); }
      return false;
    }
  }
  function actionButton(label, onClick, tone) {
    const button = el('button', `btn btn--small${tone ? ` btn--${tone}` : ''}`, label);
    button.type = 'button';
    button.addEventListener('click', async () => {
      if (button.dataset.busy) return;
      button.dataset.busy = '1';
      button.disabled = true;
      const version = state.version;
      try { await onClick(); }
      catch (error) { if (current(version)) { byId('code-message').textContent = error.message; toast(error.message, 'error'); } }
      finally {
        if (current(version)) { delete button.dataset.busy; button.disabled = false; }
        // A cancelled confirmation closes while this button is still disabled, so focus
        // fell to the page; put it back where the owner was (WCAG 2.4.3).
        const lost = !document.activeElement || document.activeElement === document.body || document.activeElement.closest('dialog:not([open])');
        if (button.isConnected && lost) button.focus();
      }
    });
    return button;
  }
  // Cells that read on their own when a table becomes cards on phones (styles.css, table.cards).
  function labelled(cell, label) { cell.dataset.label = label; return cell; }
  function codeStatus(code) {
    if (!code.enabled) return [t('Disabled'), null];
    if (!code.unlimited_uses && code.used >= code.max_users) return [t('Full'), 'warn'];
    return [t('Enabled'), 'ok'];
  }
  function renderAccess(data) {
    state.access = data;
    byId('create-code').disabled = false;
    const rows = data.codes.map(code => {
      const row = el('tr');
      // Hash-only codes from before encryption cannot be shown; say so in plain text, not code type.
      const value = code.code_value ? el('td', 'code-value', code.code_value) : el('td', 'muted small', t('Not recoverable (older code)'));
      const [status, tone] = codeStatus(code);
      value.classList.add('cell-lead');
      const statusCell = el('td', 'cell-status');
      statusCell.append(pill(status, tone));
      const action = el('td', 'cell-action');
      action.append(actionButton(code.enabled ? t('Disable') : t('Enable'), async () => {
        const result = await mutateCode('toggle', { id: code.id, enabled: !code.enabled });
        renderAccess(result);
        toast(t(code.enabled ? 'Code disabled. Existing grants keep working.' : 'Code enabled.'));
      }));
      // Numbers sit in <bdi> so "12 / 120" and "180 days" keep their order in Arabic.
      const used = el('td', 'num');
      used.append(el('bdi', null, num(code.used)), ' / ', el('bdi', null, code.unlimited_uses ? t('Unlimited') : num(code.max_users)));
      const duration = el('td');
      duration.append(el('bdi', null, code.unlimited_duration ? t('Unlimited') : durationText(code.duration_value, code.duration_unit)));
      const label = el('td');
      if (code.label) label.append(el('bdi', null, code.label));
      row.append(value, label, labelled(used, t('Used')), labelled(duration, t('Duration')), el('td', null, featureText(code.features)), statusCell, action);
      return row;
    });
    if (!rows.length) {
      const row = el('tr', 'empty');
      const cell = el('td', null, t('No codes yet. Create one above; it appears here with its exact spelling.'));
      cell.colSpan = 7;
      row.append(cell);
      rows.push(row);
    }
    byId('codes').replaceChildren(...rows);
    rememberRows('codes', data.codes.length);
    renderGrants();
  }
  function grantState(grant) {
    if (grant.revokedAt) return [t('Revoked'), null];
    if (grant.expiresAt && new Date(grant.expiresAt) <= new Date()) return [t('Expired'), null];
    if (grant.expiresAt) return [tf('Until {date}', { date: dateOnly(grant.expiresAt) }), new Date(grant.expiresAt) - Date.now() < 14 * 86400000 ? 'warn' : 'ok'];
    return [t('Unlimited duration'), 'ok'];
  }
  async function revokeGrant(grant, email) {
    const ok = await confirmAction({
      title: t('Revoke this access?'),
      body: tf('{who} loses {features} at once. Saved study data is kept, and you can grant access again later.', { who: email || t('This account'), features: featureText(grant.features) || t('these features') }),
      action: t('Revoke'), typed: 'revoke', danger: true,
    });
    if (!ok) return null;
    const result = await mutateCode('revoke', { id: grant.id });
    renderAccess(result);
    toast(t('Access revoked. Study data was kept.'));
    return result;
  }
  function renderGrants() {
    const query = byId('grant-search').value.toLowerCase();
    const grants = (state.access?.grants || []).filter(g => (g.email || '').toLowerCase().includes(query));
    const rows = grants.slice(0, 300).map(grant => {
      const row = el('tr');
      const [status, tone] = grantState(grant);
      const statusCell = el('td', 'cell-status');
      statusCell.append(pill(status, tone));
      const action = el('td', 'cell-action');
      if (!grant.revokedAt) action.append(actionButton(t('Revoke'), () => revokeGrant(grant, grant.email), 'ghost'));
      row.append(el('td', 'email cell-lead', grant.email ?? ''), el('td', null, grant.codeId ? state.access.codes.find(c => c.id === grant.codeId)?.label || t('Access code') : t('Granted directly')), el('td', null, featureText(grant.features)), statusCell, action);
      return row;
    });
    if (state.access && !rows.length) {
      const row = el('tr', 'empty');
      const cell = el('td', null, t(query ? 'No grants match this search.' : 'No account has access through a grant yet.'));
      cell.colSpan = 5;
      row.append(cell);
      rows.push(row);
    }
    byId('grants').replaceChildren(...rows);
    if (!query) rememberRows('grants', grants.length);
  }
  byId('grant-search').addEventListener('input', renderGrants);

  const codeForm = byId('code-form');
  function syncLimits() {
    codeForm.elements.maxUses.disabled = codeForm.elements.unlimitedUses.checked;
    codeForm.elements.durationDays.disabled = codeForm.elements.unlimitedDuration.checked;
  }
  codeForm.addEventListener('change', syncLimits);
  codeForm.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!state.client || !state.access || byId('create-code').disabled || !form.reportValidity()) return;
    const fields = new FormData(form);
    const code = String(fields.get('code')).trim();
    const features = fields.get('product') === 'step2' ? ['step2'] : STEP1_FEATURES.slice();
    if (!code) { byId('code-message').textContent = t('Enter a code.'); return; }
    const button = byId('create-code');
    button.disabled = true;
    button.dataset.busy = '1';
    byId('code-message').textContent = t('Saving…');
    const version = state.version;
    try {
      const result = await mutateCode('create', { code, label: String(fields.get('label')), maxUses: Number(fields.get('maxUses') || 1), durationDays: Number(fields.get('durationDays') || 1), unlimitedUses: fields.has('unlimitedUses'), unlimitedDuration: fields.has('unlimitedDuration'), features });
      if (!current(version)) return;
      renderAccess(result);
      byId('code-message').textContent = tf('Created “{code}”. You can find the exact code in the first column.', { code });
      form.reset();
      syncLimits();
    } catch (error) {
      if (current(version)) byId('code-message').textContent = error.message;
    } finally {
      if (current(version)) { button.disabled = false; delete button.dataset.busy; }
    }
  });

  // ---- People --------------------------------------------------------------
  async function loadPeople() {
    if (!state.client) return false;
    const people = state.people;
    const version = state.version;
    const request = ++people.version;
    people.loaded = true;
    const body = byId('people-rows');
    if (!body.children.length) pendingFrames();
    else body.closest('table').dataset.state = 'refreshing';
    try {
      const { data, error } = await state.client.rpc('admin_people', { p_query: people.query, p_limit: people.limit, p_offset: people.offset });
      if (!current(version) || request !== people.version) return true;
      body.closest('table').dataset.state = '';
      if (error) {
        body.replaceChildren(messageRow(missingRpc(error) ? 'People reports are not installed on this database yet.' : 'Accounts could not load.', 4, missingRpc(error) ? null : () => void loadPeople()));
        return missingRpc(error);
      }
      if (!data || !Array.isArray(data.rows)) throw new Error('Invalid response');
      people.total = Number(data.total) || 0;
      renderPeople(data.rows);
      return true;
    } catch {
      if (!current(version) || request !== people.version) return true;
      body.closest('table').dataset.state = '';
      body.replaceChildren(messageRow('Accounts could not load.', 4, () => void loadPeople()));
      return false;
    }
  }
  function messageRow(text, span, retry) {
    const row = el('tr', 'empty');
    const cell = el('td', null, t(text));
    cell.colSpan = span;
    if (retry) {
      const button = el('button', 'btn btn--small', t('Retry'));
      button.type = 'button';
      button.addEventListener('click', retry);
      cell.append(document.createTextNode(' '), button);
    }
    row.append(cell);
    return row;
  }
  // Placeholder rows while a table's first answer is on its way (fix-layout-shift):
  // as many rows as the table had last time (or a typical count), each as tall as a
  // real row (styles.css, tr.skeleton), so nothing below moves when the data lands.
  const ROWS_KEY = 'step1tasks-owner-console-rows-v1';
  function rememberedRows(name, fallback) {
    try { const n = Number(JSON.parse(localStorage.getItem(ROWS_KEY) || '{}')[name]); return Number.isFinite(n) && n >= 0 ? n : fallback; } catch { return fallback; }
  }
  function rememberRows(name, count) {
    try { const all = JSON.parse(localStorage.getItem(ROWS_KEY) || '{}'); all[name] = count; localStorage.setItem(ROWS_KEY, JSON.stringify(all)); } catch { /* Not stored: the next load uses the typical count. */ }
  }
  function placeholderRows(body, count, span) {
    const rows = [];
    for (let i = 0; i < Math.max(1, count); i++) {
      const row = el('tr', 'skeleton');
      const cell = el('td');
      cell.colSpan = span;
      if (i === 0) cell.append(el('span', 'visually-hidden', t('Loading…')));
      const bar = el('span', 'bar');
      bar.setAttribute('aria-hidden', 'true');
      cell.append(bar);
      row.append(cell);
      rows.push(row);
    }
    body.replaceChildren(...rows);
  }
  function accessPill(access) {
    if (!access || !access.active) return pill(t('No access'), null);
    const label = access.step2 ? (access.active > 1 ? 'Step 1 + 2' : 'Step 2 CK') : 'Step 1';
    const soon = access.nextExpiry && new Date(access.nextExpiry) - Date.now() < 14 * 86400000;
    return pill(label, soon ? 'warn' : 'ok');
  }
  // Nav badges show at most three characters; the aria-label keeps the exact number.
  function badgeCount(n) { return n > 99 ? `${num(99)}+` : num(n); }
  function renderPeople(rows) {
    const people = state.people;
    const body = byId('people-rows');
    const nodes = rows.map(person => {
      const row = el('tr');
      row.dataset.id = person.id;
      if (person.id === people.selected) row.setAttribute('aria-selected', 'true');
      const cell = el('td');
      const button = el('button', 'row-btn');
      button.type = 'button';
      button.append(el('span', 'email', person.email || t('No email')), el('span', 'small muted', `${t('Created')} ${dateOnly(person.createdAt)}${person.confirmed ? '' : ` · ${t('unconfirmed')}`}${person.hasNote ? ` · ${t('note')}` : ''}`));
      button.addEventListener('click', () => { void selectPerson(person.id); });
      cell.append(button);
      const accessCell = el('td');
      accessCell.append(accessPill(person.access));
      const lastCell = el('td', 'nowrap', person.lastActive ? ago(person.lastActive) : t('Never'));
      const daysCell = el('td', 'num', num(person.activeDays30));
      // Labels for the stacked phone layout, where the column headers are hidden.
      lastCell.dataset.label = t('Last active');
      daysCell.dataset.label = t('Days active');
      row.append(cell, lastCell, daysCell, accessCell);
      return row;
    });
    if (!nodes.length) nodes.push(messageRow(people.query ? t('No accounts match.') : t('No accounts yet.'), 4));
    if (!people.query && !people.offset) rememberRows('people', rows.length);
    body.replaceChildren(...nodes);
    const from = people.total ? people.offset + 1 : 0;
    const to = Math.min(people.total, people.offset + rows.length);
    byId('people-count').textContent = tf(people.query ? '{n} matching' : people.total === 1 ? '{n} account' : '{n} accounts', { n: num(people.total) });
    byId('people-page').textContent = people.total ? tf('{from}–{to} of {total}', { from: num(from), to: num(to), total: num(people.total) }) : '';
    byId('people-prev').disabled = people.offset <= 0;
    byId('people-next').disabled = people.offset + people.limit >= people.total;
    if (!people.selected && !byId('person').children.length) renderPersonEmpty();
  }
  function renderPersonEmpty() {
    const box = el('div', 'empty-state');
    box.append(el('strong', null, t('Select an account to see its activity.')));
    byId('person').replaceChildren(box);
  }
  let searchTimer;
  byId('people-search').addEventListener('input', event => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.people.query = event.target.value.trim().slice(0, 120);
      state.people.offset = 0;
      void loadPeople();
    }, 250);
  });
  byId('people-prev').addEventListener('click', () => { state.people.offset = Math.max(0, state.people.offset - state.people.limit); void loadPeople(); });
  byId('people-next').addEventListener('click', () => { state.people.offset += state.people.limit; void loadPeople(); });

  async function selectPerson(id) {
    state.people.selected = id;
    markSelected();
    const box = byId('person');
    const version = state.version;
    const request = state.personRequest = Symbol('person');
    box.dataset.state = 'refreshing';
    if (!box.querySelector('.person-head')) box.replaceChildren(el('p', 'muted', t('Loading…')));
    try {
      const { data, error } = await state.client.rpc('admin_person', { p_user: id });
      if (!current(version) || request !== state.personRequest) return;
      box.dataset.state = '';
      if (error) throw error;
      if (!data) { box.replaceChildren(el('p', 'muted', t('This account no longer exists.'))); return; }
      renderPerson(data);
    } catch {
      if (!current(version) || request !== state.personRequest) return;
      box.dataset.state = '';
      const p = el('p', 'notice', `${t('This account could not load.')} `);
      const retry = el('button', 'btn btn--small', t('Retry'));
      retry.type = 'button';
      retry.addEventListener('click', () => void selectPerson(id));
      p.append(retry);
      box.replaceChildren(p);
    }
  }
  function renderPerson(person) {
    const box = byId('person');
    const totals = person.totals || {};
    const get = (event, key) => Number(totals[event]?.[key]) || 0;
    const head = el('div', 'person-head');
    head.append(el('h2', null, person.email || t('No email')), el('p', 'small muted', `${t('Created')} ${dateOnly(person.createdAt)} · ${t(person.confirmed ? 'Email confirmed' : 'Email not confirmed')} · ${t('Last sign-in')} ${person.lastSignInAt ? ago(person.lastSignInAt) : t('Never')}`));
    const stats = el('dl', 'stats');
    const q30 = get('questions.answered', 'count30');
    for (const [label, value] of [
      ['Active days (all time)', num(person.activeDays)],
      ['Study minutes · 30 days', num(get('study.minutes', 'count30'))],
      ['Questions · 30 days', q30 ? `${num(q30)} · ${pct(get('questions.answered', 'amount30'), q30)}` : '0'],
      ['Tasks done · 30 days', num(get('tasks.completed', 'count30'))],
      ['Flashcards · 30 days', num(get('flashcards.reviewed', 'count30'))],
      ['Study teams', num(person.teams)],
    ]) {
      const item = el('div');
      item.append(el('dt', null, t(label)), el('dd', null, value));
      stats.append(item);
    }
    const chartHost = el('div', 'person-chart');
    chartHost.id = 'person-chart';
    const days = Array.isArray(person.days) ? person.days : [];
    const minutes = days.map(d => Number(d.minutes) || 0);
    const activeDays = days.filter(d => d.active).length;

    const grantsHead = el('h3', null, t('Access'));
    const grants = el('div', 'grant-list');
    for (const grant of person.grants || []) {
      const row = el('div');
      const what = el('div', 'what');
      what.append(el('strong', null, featureText(grant.features) || t('Access')), el('span', null, `${grant.codeLabel ? tf('Code “{label}”', { label: grant.codeLabel }) : t(grant.codeId ? 'Access code' : 'Granted directly')} · ${dateOnly(grant.redeemedAt)}`));
      const [status, tone] = grantState(grant);
      row.append(what, pill(status, tone));
      if (!grant.revokedAt) {
        row.append(actionButton(t('Revoke'), async () => {
          const result = await revokeGrant(grant, person.email);
          if (result) await selectPerson(person.id);
        }, 'ghost'));
      }
      grants.append(row);
    }
    if (!grants.children.length) grants.append(el('p', 'small muted grant-empty', t('No access granted yet.')));

    const grantForm = el('form', 'form grant-form');
    const product = el('select');
    product.name = 'product';
    for (const [value, label] of [['step1', 'Step 1 study tools'], ['step2', 'Step 2 CK question bank']]) {
      const option = el('option', null, t(label));
      option.value = value;
      product.append(option);
    }
    const daysInput = el('input');
    Object.assign(daysInput, { type: 'number', name: 'days', min: '1', max: '36500', step: '1', value: '30', required: true });
    const unlimited = el('input');
    unlimited.type = 'checkbox';
    unlimited.name = 'unlimited';
    unlimited.addEventListener('change', () => { daysInput.disabled = unlimited.checked; });
    const productLabel = el('label');
    productLabel.append(el('span', null, t('Product')), product);
    const daysLabel = el('label');
    daysLabel.append(el('span', null, t('Days')), daysInput);
    const unlimitedLabel = el('label', 'check');
    unlimitedLabel.append(unlimited, el('span', null, t('Unlimited duration')));
    const fields = el('div', 'field-row');
    fields.append(productLabel, daysLabel);
    const submit = el('button', 'btn btn--primary btn--small', t('Grant access'));
    submit.type = 'submit';
    const status = el('p', 'small muted');
    status.setAttribute('role', 'status');
    const actions = el('div', 'form-actions');
    actions.append(unlimitedLabel, submit, status);
    grantForm.append(fields, actions);
    let requestId = null;
    grantForm.addEventListener('input', () => { requestId = null; });
    grantForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.dataset.busy || !grantForm.reportValidity()) return;
      const days = unlimited.checked ? null : Number(daysInput.value);
      const productName = product.value === 'step2' ? 'the Step 2 CK question bank' : 'Step 1 study tools';
      const ok = await confirmAction({ title: t('Grant access?'), body: tf(days ? '{who} gets {product} for {days} days. You can revoke it at any time.' : '{who} gets {product} with no end date. You can revoke it at any time.', { who: person.email || t('This account'), product: t(productName), days }), action: t('Grant access') });
      if (!ok) return;
      requestId = requestId || uuid();
      submit.dataset.busy = '1';
      submit.disabled = true;
      status.textContent = t('Saving…');
      const version = state.version;
      try {
        const { data, error } = await state.client.rpc('admin_grant_access', { p_user: person.id, p_product: product.value, p_days: days, p_request: requestId });
        if (!current(version)) return;
        if (error) {
          const failure = new Error(missingRpc(error) ? t('Granting from here needs the usage analytics migration.') : tf('Could not grant access ({reason}). Nothing was saved; you can retry safely.', { reason: String(error.message || error.code || t('no answer')).slice(0, 120) }));
          failure.ready = true;
          throw failure;
        }
        status.textContent = t(data?.repeated ? 'This grant was already saved.' : 'Access granted.');
        toast(t('Access granted.'));
        requestId = null;
        announceChange('access');
        void loadAccess();
        await selectPerson(person.id);
      } catch (error) {
        if (current(version)) status.textContent = error.ready ? error.message : t('Could not grant access (no answer). Nothing was saved; you can retry safely.');
      } finally {
        if (current(version)) { delete submit.dataset.busy; submit.disabled = false; }
      }
    });

    const noteForm = el('form', 'form');
    const noteLabel = el('label');
    const note = el('textarea');
    note.maxLength = 2000;
    note.rows = 3;
    note.value = person.note || '';
    noteLabel.append(el('span', null, t('Private note')), note);
    const noteSave = el('button', 'btn btn--small', t('Save note'));
    noteSave.type = 'submit';
    const noteStatus = el('p', 'small muted', person.noteUpdatedAt ? `${t('Saved')} ${ago(person.noteUpdatedAt)}` : t('Only you can see this note.'));
    noteStatus.setAttribute('role', 'status');
    const noteActions = el('div', 'form-actions');
    noteActions.append(noteSave, noteStatus);
    noteForm.append(noteLabel, noteActions);
    noteForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (noteSave.dataset.busy) return;
      noteSave.dataset.busy = '1';
      noteSave.disabled = true;
      noteStatus.textContent = t('Saving…');
      const version = state.version;
      try {
        const { data, error } = await state.client.rpc('admin_person_note', { p_user: person.id, p_note: note.value });
        if (!current(version)) return;
        if (error) throw new Error(t(error.code === '22001' ? 'Notes are limited to 2000 characters.' : 'The note could not be saved. Your text is still here; try again.'));
        noteStatus.textContent = data?.note ? `${t('Saved')} ${clock(data.updatedAt)}` : t('Note removed.');
      } catch (error) {
        if (current(version)) noteStatus.textContent = error.message;
      } finally {
        if (current(version)) { delete noteSave.dataset.busy; noteSave.disabled = false; }
      }
    });

    box.replaceChildren(head, stats, chartHost, grantsHead, grants, grantForm, noteForm);
    draw('person-chart', 'columns', {
      title: activeDays ? tf('Active on {n} of the last 30 days', { n: activeDays }) : t('Not active in the last 30 days'),
      subtitle: t('Minutes with the site open, per day'),
      labels: days.map(d => d.day), series: [{ name: t('Minutes'), values: minutes }], height: 150, level: 3,
      emptyText: t(activeDays ? 'Opened the site but no timed study yet.' : 'No activity in the last 30 days.'),
    });
  }
  function markSelected() {
    document.querySelectorAll('#people-rows tr[data-id]').forEach(row => {
      if (row.dataset.id === state.people.selected) row.setAttribute('aria-selected', 'true');
      else row.removeAttribute('aria-selected');
    });
  }

  // ---- System --------------------------------------------------------------
  const SYSTEM_TABLES = {
    'deployments': [['Deployment', 'Environment', 'State', 'Created', 'Ready'], 5],
    'table-metrics': [['Table', 'Estimated rows', 'Size incl. indexes', 'Dead rows', 'Inserts', 'Updates', 'Deletes', 'Last auto vacuum', 'Last auto analyze'], 6],
    'database-metrics': [['Database measurement', 'Value'], 12],
    'provider-measurements': [['Metric', 'Value (sum of label series)', 'Series count'], 3],
  };
  // Every table that fills from the network gets its placeholder rows before the
  // first paint of the console, so no answer pushes the panels below it.
  function pendingFrames() {
    if (!state.services) {
      for (const [id, [headings, typical]] of Object.entries(SYSTEM_TABLES)) {
        if (byId(id).children.length) continue;
        table(id, headings, []);
        placeholderRows(byId(id).querySelector('tbody'), rememberedRows(id, typical), headings.length);
      }
    }
    // The known functions are listed at once, each "Checking…" until its answer lands.
    if (!byId('function-health').children.length) renderFunctions();
    if (!state.access) {
      if (!byId('codes').children.length) placeholderRows(byId('codes'), rememberedRows('codes', 3), 7);
      if (!byId('grants').children.length) placeholderRows(byId('grants'), Math.min(12, rememberedRows('grants', 3)), 5);
    }
    const people = state.people;
    if (!byId('people-rows').children.length) placeholderRows(byId('people-rows'), Math.min(people.limit, people.total ? people.total - people.offset : rememberedRows('people', people.limit)), 4);
    if (!people.selected && !byId('person').children.length) renderPersonEmpty();
  }
  function table(id, headings, rows, emptyText) {
    const node = el('table', 'data');
    const head = el('thead');
    const header = el('tr');
    for (const title of headings) { const cell = el('th', null, t(title)); cell.scope = 'col'; header.append(cell); }
    head.append(header);
    const body = el('tbody');
    for (const values of rows) {
      const row = el('tr');
      for (const value of values) {
        if (value instanceof Node) { const cell = el('td'); cell.append(value); row.append(cell); continue; }
        row.append(el('td', typeof value === 'number' ? 'num' : null, typeof value === 'number' ? num(value) : value ?? t('Unavailable')));
      }
      body.append(row);
    }
    if (!rows.length) body.append(messageRow(emptyText || 'No measurements available.', headings.length));
    node.append(head, body);
    byId(id).replaceChildren(node);
    if (SYSTEM_TABLES[id] && rows.length) rememberRows(id, rows.length);
  }
  function deployState(value) {
    const words = { READY: ['Ready', 'ok'], ERROR: ['Failed', 'danger'], BUILDING: ['Building', 'warn'], QUEUED: ['Queued', 'warn'], INITIALIZING: ['Starting', 'warn'], CANCELED: ['Cancelled', null] };
    const [text, tone] = words[String(value || '').toUpperCase()] || [value ? String(value) : 'Unknown', null];
    return pill(t(text), tone);
  }
  function renderServices(data) {
    const m = data.metrics, p = data.providers || {}, supa = p.supabase, vercel = p.vercel;
    byId('db-size').replaceChildren(el('bdi', null, m ? bytes(m.database?.sizeBytes) : t('Unavailable')));
    byId('storage-size').replaceChildren(el('bdi', null, m ? bytes(m.storage?.bytes) : t('Unavailable')));
    byId('storage-files').textContent = m && Number.isFinite(Number(m.storage?.objects)) ? tf(Number(m.storage.objects) === 1 ? '{n} file' : '{n} files', { n: num(m.storage.objects) }) : '';
    byId('db-connections').textContent = Number.isFinite(Number(m?.database?.connections)) ? num(m.database.connections) : t('Unavailable');
    byId('grant-count').textContent = m ? `${num(m.activeGrants)} / ${num(m.expiredGrants)}` : t('Unavailable');
    const labels = { statisticsSince: 'Statistics reset', transactionsCommitted: 'Committed transactions', transactionsRolledBack: 'Rolled back transactions', blocksRead: 'Disk blocks read', cacheHits: 'Cached blocks hit', rowsReturned: 'Rows returned', rowsFetched: 'Rows fetched', rowsInserted: 'Rows inserted', rowsUpdated: 'Rows updated', rowsDeleted: 'Rows deleted', temporaryBytes: 'Temporary data (bytes)', deadlocks: 'Deadlocks' };
    table('database-metrics', SYSTEM_TABLES['database-metrics'][0], m?.database ? Object.entries(labels).map(([key, label]) => [t(label), key === 'statisticsSince' ? (m.database[key] ? dateTime(m.database[key]) : t('Not recorded')) : m.database[key] ?? t('Unavailable')]) : []);
    table('table-metrics', SYSTEM_TABLES['table-metrics'][0], (m?.tables || []).map(row => [el('bdi', null, row.name), row.estimatedRows, el('bdi', null, bytes(row.sizeBytes)), row.deadRows, row.inserts, row.updates, row.deletes, row.lastVacuum ? dateTime(row.lastVacuum) : t('Not recorded'), row.lastAnalyze ? dateTime(row.lastAnalyze) : t('Not recorded')]));
    byId('supabase-status').textContent = !supa?.available ? t(supa?.reason || 'Provider metrics unavailable.') : supa.requests?.available ? t('Measured by Supabase.') : t(supa.requests?.reason || '');
    const points = supa?.requests?.points || [];
    const hour = value => dateTime(value, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const totalRequests = points.reduce((n, point) => n + (Number(point.auth) || 0) + (Number(point.rest) || 0) + (Number(point.storage) || 0) + (Number(point.realtime) || 0), 0);
    const restShare = totalRequests ? Math.round((points.reduce((n, point) => n + (Number(point.rest) || 0), 0) / totalRequests) * 100) : 0;
    draw('traffic-chart', 'columns', {
      title: totalRequests ? tf('{n} API requests; {pct}% were database reads and writes', { n: num(totalRequests), pct: restShare }) : t('API traffic'),
      subtitle: t('Requests by service, as Supabase measures them'),
      labels: points.map(point => point.timestamp), labelFormat: hour, labelHeading: t('Time'),
      series: [
        { name: t('Database (REST)'), values: points.map(point => Number(point.rest) || 0) },
        { name: t('Sign-in (Auth)'), values: points.map(point => Number(point.auth) || 0) },
        { name: t('Storage'), values: points.map(point => Number(point.storage) || 0) },
        { name: t('Realtime'), values: points.map(point => Number(point.realtime) || 0) },
      ],
      emptyText: t(supa?.requests?.reason || supa?.reason || 'Request counts appear once the Supabase management token is configured.'),
    });
    table('api-traffic', ['Time', 'Auth requests', 'REST requests', 'Storage requests', 'Realtime requests'], points.map(point => [dateTime(point.timestamp), point.auth, point.rest, point.storage, point.realtime]));
    byId('bandwidth-status').textContent = t(supa?.bandwidth?.reason || 'Billed bandwidth is unavailable until a supported billing usage integration is connected. Stored file size is not bandwidth.');
    byId('scrape-status').textContent = t(supa?.metricsStatus || supa?.reason || 'Infrastructure measurements unavailable.');
    table('provider-measurements', SYSTEM_TABLES['provider-measurements'][0], (supa?.measurements || []).map(row => [el('bdi', null, row.name), row.value, row.series]));
    byId('vercel-status').textContent = t(vercel?.available ? vercel.traffic?.reason || 'Latest deployments from Vercel.' : vercel?.reason || 'Vercel integration unavailable.');
    table('deployments', SYSTEM_TABLES.deployments[0], (vercel?.deployments || []).map(d => [el('bdi', null, d.url || d.name), t(d.target === 'production' ? 'Production' : d.target ? String(d.target) : 'Preview'), deployState(d.state), dateTime(d.created), d.ready ? dateTime(d.ready) : t('Not ready')]), 'No deployments reported.');
    renderSite();
    renderFunctions();
  }

  // Hosting, visits and the two outside links (kept from the first console).
  function renderSite() {
    const o = state.overview;
    const hosting = o?.hosting;
    const parts = [];
    if (hosting?.provider) parts.push(tf('Hosting: {provider}', { provider: hosting.provider }));
    if (hosting?.vercel) parts.push(t(hosting.vercel));
    byId('hosting').textContent = parts.join(' · ');
    // #visits is fixed text in index.html: admin-overview has no page-view source, so the
    // GitHub report is the place to look, and the line is on screen from the first paint.
    const usage = o?.usage;
    byId('saved-records').textContent = usage && Number.isFinite(Number(usage.savedStudyStates))
      ? tf('Exact counts: {states} accounts have saved progress · {settings} have saved settings', { states: num(usage.savedStudyStates), settings: num(usage.savedStudySettings) })
      : '';
    byId('login-limit').textContent = o?.limits?.signInHistory ? t('Only the latest sign-in of each account is kept; there is no full sign-in history.') : '';
  }

  // ---- Functions: what this console saw, plus 24-hour counts from Supabase --
  const FUNCTIONS = [
    ['admin-overview', 'Console accounts and System figures'],
    ['telegram', 'Telegram messages'],
    ['flashcard-review', 'Flashcard reviews'],
    ['focus-push', 'Focus timer alerts'],
    ['google-signup', 'Google sign-up'],
  ];
  const VIEW_NAMES = { accounts: 'Accounts', services: 'System figures', main: '' };
  function renderFunctions() {
    const host = byId('function-health');
    if (!host) return;
    const listed = state.services?.providers?.supabase?.functions;
    const items = Array.isArray(listed?.items) ? listed.items.filter(item => item && typeof item.slug === 'string') : [];
    const names = FUNCTIONS.map(([slug]) => slug);
    for (const item of items) if (!names.includes(item.slug)) names.push(item.slug);
    const purpose = Object.fromEntries(FUNCTIONS);
    const count = value => (Number.isFinite(Number(value)) && value !== null ? num(value) : '—');
    // Settled: the services answer came back, or failed (then nothing is still "checking").
    const settled = Boolean(state.services || state.servicesFailed);
    const rows = names.map(slug => {
      const seen = Object.entries(state.health[slug] || {});
      const item = items.find(entry => entry.slug === slug);
      const row = el('tr');
      const name = el('td', 'cell-lead');
      name.append(el('bdi', 'fn-slug', slug));
      if (purpose[slug]) name.append(el('span', 'fn-purpose', t(purpose[slug])));
      let pillNode;
      let checked = '—';
      let problem = '';
      if (seen.length) {
        const failed = seen.filter(([, call]) => !call.ok);
        pillNode = failed.length ? pill(t('Failed'), 'danger') : pill(t('Answering'), 'ok');
        checked = clock(Math.max(...seen.map(([, call]) => call.at)));
        if (failed.length) problem = failed.map(([view, call]) => (VIEW_NAMES[view] ? `${t(VIEW_NAMES[view])}: ${call.error}` : call.error)).join(' · ');
      } else if (item) {
        const active = String(item.status || '').toUpperCase() === 'ACTIVE';
        // Supabase's function states (ACTIVE, REMOVED, THROTTLED) read as words; an unknown state shows as sent.
        const words = { REMOVED: 'Removed', THROTTLED: 'Throttled' };
        const status = String(item.status || '').toUpperCase();
        pillNode = !active ? pill(item.status ? (words[status] ? t(words[status]) : String(item.status)) : t('Unknown'), 'warn') : Number(item.errors) > 0 ? pill(t('Recent errors'), 'warn') : pill(t('Deployed'), 'ok');
        checked = t('Last 24 hours');
      } else {
        pillNode = pill(settled ? t('Not checked') : t('Checking…'));
      }
      if (item && Number(item.errors) > 0 && !problem) problem = tf(Number(item.errors) === 1 ? '1 failed request in 24 hours' : '{n} failed requests in 24 hours', { n: num(item.errors) });
      const status = el('td', 'cell-action');
      status.append(pillNode);
      row.append(name, status,
        labelled(el('td', checked === '—' ? 'none' : null, checked), t('Checked')),
        labelled(el('td', item ? 'num' : 'num none', item ? count(item.requests) : '—'), t('Requests · 24 h')),
        labelled(el('td', item ? 'num' : 'num none', item ? count(item.errors) : '—'), t('Errors · 24 h')),
        labelled(el('td', 'fn-problem', problem), t('Last problem')));
      return row;
    });
    // While the list from Supabase is on its way, hold the rows it added last time.
    if (!settled) {
      for (let i = names.length; i < rememberedRows('function-health', names.length); i++) {
        const row = el('tr', 'skeleton');
        const cell = el('td');
        cell.colSpan = 6;
        const bar = el('span', 'bar');
        bar.setAttribute('aria-hidden', 'true');
        cell.append(bar);
        row.append(cell);
        rows.push(row);
      }
    } else rememberRows('function-health', names.length);
    const node = el('table', 'data cards');
    const head = el('thead');
    const header = el('tr');
    for (const title of ['Function', 'State', 'Checked', 'Requests · 24 h', 'Errors · 24 h', 'Last problem']) {
      const cell = el('th', /Requests|Errors/.test(title) ? 'num' : null, t(title));
      cell.scope = 'col';
      header.append(cell);
    }
    head.append(header);
    const body = el('tbody');
    body.append(...rows);
    node.append(head, body);
    host.replaceChildren(node);
    const reason = listed?.reason || (!state.services?.providers?.supabase?.available ? state.services?.providers?.supabase?.reason : '');
    byId('functions-status').textContent = !settled ? t('Checking each function…')
      : !state.services ? `${t('Answers this console saw.')} ${t('Counts from Supabase could not load. Use Refresh to retry.')}`
      : listed?.available ? t('Answers this console saw, plus request and error counts from Supabase for the last 24 hours.')
        : `${t('Answers this console saw.')} ${reason ? t(reason) : t('Request and error counts need the Supabase management token.')}`;
  }

  // ---- Optional modules (CONTRACTS.md sections 3 and 4) --------------------
  function mountModules() {
    const payments = window.Step1AdminPayments;
    if (payments && typeof payments.mount === 'function') {
      try {
        payments.mount(byId('payments-admin'), state.client);
        state.mounted.payments = true;
        byId('nav-payments').hidden = false;
      } catch {
        byId('payments-admin').replaceChildren(el('p', 'notice', t('The payments module could not start. Reload the page to try again.')));
        state.mounted.payments = true;
        byId('nav-payments').hidden = false;
      }
    }
    // Off until Ahmad says yes: waitlist.js then defines nothing, and the link stays hidden (order 34, Part B).
    const waitlist = window.Step1AdminWaitlist;
    if (waitlist && typeof waitlist.mount === 'function') {
      waitlist.mount(byId('waitlist-admin'), state.client);
      state.mounted.waitlist = true;
      byId('nav-waitlist').hidden = false;
    }
    const updates = window.Step1AdminUpdates;
    if (updates && typeof updates.mount === 'function') {
      byId('updates-admin').hidden = false;
      try {
        updates.mount(byId('updates-admin'), state.client);
      } catch {
        byId('updates-admin').replaceChildren(el('p', 'notice', t('The product updates module could not start. Reload the page to try again.')));
      }
      state.mounted.updates = true;
    }
  }

  // ---- Session lifecycle ---------------------------------------------------
  function showSessionDetail(session) {
    const expires = Number(session?.expires_at);
    // A token that renews tomorrow says the day too, so the time never reads as the current time.
    const sameDay = Number.isFinite(expires) && new Date(expires * 1000).toDateString() === new Date().toDateString();
    const when = sameDay ? clock(expires * 1000) : dateTime(expires * 1000, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    byId('session-detail').textContent = Number.isFinite(expires) && expires > 0 ? tf('Renews by {time}', { time: when }) : t('Session active');
  }

  async function start(session) {
    if (!state.client || state.signingOut) return;
    const version = ++state.version;
    notify('');
    try {
      const { data: { user }, error } = await state.client.auth.getUser();
      if (!current(version)) return;
      if (error || !user) { showLogin(); return; }
      const owner = await ownerVerdict(user);
      if (!current(version)) return;
      if (!owner) {
        clearData();
        dropCache();
        showStatus('Owner access required', 'This console is only for the site owner. Sign out, then sign in with the owner account.');
        return;
      }
      const cached = readCache();
      if (cached && cached.userId !== user.id) { clearData(); dropCache(); }
      state.user = user;
      state.ready = true;
      state.wasSignedIn = true;
      setView('console');
      showSessionDetail(session);
      if (!state.report && !state.overview && cached?.userId === user.id) restore(cached);
      pendingFrames();
      mountModules();
      showSection(sectionFromHash().section, null);
      void window.BookshopAdmin?.load(state.client);
      void window.TelegramAdmin?.load(state.client);
      void window.VideoAdmin?.load(state.client);
      await loadAll();
    } catch {
      if (current(version)) showStatus('Console unavailable', 'We could not reach the account service. Check your connection and try again.', true);
    }
  }
  function restore(cached) {
    state.days = [7, 30, 90, 365].includes(cached.days) ? cached.days : 30;
    syncRange();
    if (validReport(cached.report)) { state.report = cached.report; state.reportState = 'ready'; }
    try { if (cached.overview) state.overview = validOverview(cached.overview); } catch { state.overview = null; }
    state.services = cached.services || null;
    if (state.report) { renderTiles(); renderCharts(); renderAttention(); }
    if (state.overview) renderOverviewFunction();
    if (state.services) renderServices(state.services);
    if (state.report || state.overview) setStamp('refreshing', t('Showing saved figures while they refresh.'));
  }

  // Draw the last figures from this tab right away; auth confirms the owner
  // behind them and replaces or clears them.
  function earlyPaint() {
    if (root.dataset.consoleView !== 'console') return;
    const cached = readCache();
    if (!cached) {
      // First visit: draw the loading frames now, at their final size.
      renderAttention();
      chartState(OVERVIEW_CHARTS, 'loading');
    } else restore(cached);
    pendingFrames();
  }

  // ---- Range, refresh, sign-in, sign-out -----------------------------------
  function syncRange() {
    byId('range').querySelectorAll('button[data-days]').forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.days) === state.days));
    });
  }
  byId('range').addEventListener('click', event => {
    const button = event.target.closest('button[data-days]');
    if (!button || Number(button.dataset.days) === state.days) return;
    state.days = Number(button.dataset.days);
    syncRange();
    if (!state.ready) return;
    setStamp('refreshing', t('Loading account activity…'));
    void loadReport().then(ok => finishStamp(state.version, ok ? [] : ['usage reports']));
  });
  byId('refresh').addEventListener('click', () => {
    if (!state.ready) return;
    if (state.section === 'content') { void window.BookshopAdmin?.load(state.client); void window.VideoAdmin?.load(state.client); }
    if (state.section === 'messages') void window.TelegramAdmin?.load(state.client);
    if (state.section === 'people' && state.people.selected) void selectPerson(state.people.selected);
    void loadAll();
  });
  byId('retry').addEventListener('click', () => void start());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.ready && Date.now() - state.lastLoad > 5 * 60 * 1000) void loadAll();
  });

  byId('login-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!state.client || !event.currentTarget.reportValidity()) return;
    const button = byId('login-button');
    button.disabled = true;
    button.dataset.busy = '1';
    button.textContent = t('Signing in…');
    notify('');
    try {
      const { error } = await state.client.auth.signInWithPassword({ email: byId('email').value.trim(), password: byId('password').value });
      byId('password').value = '';
      if (error) notify(t('Sign in failed. Check your email and password. Use the password reset link if you need a new password.'));
    } catch {
      notify(t('We could not reach the account service. Check your connection and try again.'));
    } finally {
      button.disabled = false;
      delete button.dataset.busy;
      button.textContent = t('Sign in');
    }
  });
  async function signOut() {
    state.signingOut = true;
    state.wasSignedIn = false;
    showLogin();
    try {
      const { error } = await state.client.auth.signOut({ scope: 'local' });
      if (error) notify(t('Sign out could not be confirmed. Close this tab to discard the console session, or try signing out again.'));
    } catch {
      notify(t('Sign out could not be confirmed. Close this tab to discard the console session.'));
    } finally {
      state.signingOut = false;
    }
  }
  byId('sign-out').addEventListener('click', () => void signOut());
  byId('denied-sign-out').addEventListener('click', () => void signOut());

  window.addEventListener('pagehide', event => {
    // Leaving for good: drop private data from the page. A bfcache restore
    // redraws from this tab's saved figures and revalidates.
    if (!event.persisted) return;
    clearData();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && state.client) void state.client.auth.getSession?.().then(({ data }) => { if (data?.session) void start(data.session); else showLogin(); });
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (state.report || state.services) redraw(state.section); }, 150);
  });

  // ---- Boot ----------------------------------------------------------------
  I.apply();
  setView(root.dataset.consoleView === 'console' ? 'console' : 'login');
  const initial = sectionFromHash();
  showSection(initial.section, null);
  syncLimits();
  try {
    const config = window.STUDYWELL_ADMIN_PUBLIC_CONFIG;
    if (!config?.url || !config?.publishableKey || !window.supabase || !C) throw new Error('Missing configuration');
    state.client = window.supabase.createClient(config.url, config.publishableKey, { auth: { storage: window.sessionStorage, storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    earlyPaint();
    let sessionUserId = null;
    state.client.auth.onAuthStateChange((event, session) => {
      const id = session?.user?.id ?? null;
      if (id && id === sessionUserId && (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN' || event === 'USER_UPDATED')) {
        if (state.ready) showSessionDetail(session);
        return;
      }
      sessionUserId = id;
      if (!session) {
        const unexpected = state.wasSignedIn && !state.signingOut;
        state.wasSignedIn = false;
        if (!state.signingOut) showLogin(unexpected ? t('Your session ended. Sign in again to continue.') : '');
        return;
      }
      // Never await inside this callback (supabase-js holds a lock).
      setTimeout(() => void start(session), 0);
    });
  } catch {
    showStatus('Console unavailable', 'The owner console could not initialize. Please reload this page.', false);
  }
})();
