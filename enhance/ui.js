/*
 * step1tasks UI enhancement layer (ui.js). Vanilla, no network, no eval/innerHTML; starts after hydration.
 * 1. Slim top progress bar that follows the workspace router's own "Opening your page…" status
 *    (.workspace-navigation-status, shown only after 120ms), so instant navigations never show it.
 * 2. Theme/accent switches pause transitions for the one frame in which the palette flips. (A full
 *    crossfade cost 80-320ms of long tasks per switch and was dropped.)
 * 3. "Skip to content": the router turned the #main-content link into a history push + remount
 *    that left focus on <body>; this moves focus to <main> instead.
 * 4. <meta name=theme-color> (fixed #ffffff) follows the page background for mobile browser chrome.
 * Writes data-* on <html> and owns #ui-nav-progress. React nodes are touched only for 3 (tabindex=-1
 * on #main-content when it has none) and 4 (the meta's content).
 */
(function () {
  'use strict';
  var w = window, d = document, root = d.documentElement;
  if (w.__step1UI) return;
  w.__step1UI = 1;

  var reduce = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var started = 0;

  function start() {
    if (started || !d.body) return;
    started = 1;
    root.setAttribute('data-ui-ready', '');
    progress();
    themeSwap();
    skipLink();
    themeColor();
  }

  function progress() {
    var status = d.body.getElementsByClassName('workspace-navigation-status'); /* live list */
    var bar = null, anim = null, active = 0;

    /* Loading = a status card without buttons (the error card carries Retry/Reload buttons). */
    function loading() {
      for (var i = 0; i < status.length; i++) if (!status[i].querySelector('button')) return 1;
      return 0;
    }

    function sync() {
      var l = loading();
      if (l && !active) show();
      else if (!l && active) finish(!status.length);
    }

    function show() {
      active = 1;
      if (!bar || !bar.isConnected) {
        bar = d.createElement('div');
        bar.id = 'ui-nav-progress';
        bar.setAttribute('aria-hidden', 'true');
        d.body.appendChild(bar);
      }
      if (anim) anim.cancel();
      anim = null;
      bar.setAttribute('data-state', 'loading');
      if (reduce.matches || !bar.animate) return; /* static bar from ui.css */
      anim = bar.animate(
        [{ transform: 'scaleX(0.08)' }, { transform: 'scaleX(0.88)' }],
        { duration: 7000, easing: 'cubic-bezier(.08,.7,.2,1)', fill: 'forwards' }
      );
    }

    function finish(ok) {
      active = 0;
      if (!bar) return;
      if (reduce.matches || !bar.animate) {
        if (anim) anim.cancel();
        anim = null;
        bar.removeAttribute('data-state');
        return;
      }
      var from = getComputedStyle(bar).transform;
      if (!from || from === 'none') from = 'scaleX(0.08)';
      if (anim) anim.cancel();
      var a = bar.animate(
        ok
          ? [{ transform: from, opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: 0.5 }, { transform: 'scaleX(1)', opacity: 0 }]
          : [{ transform: from, opacity: 1 }, { transform: from, opacity: 0 }],
        { duration: ok ? 480 : 260, easing: 'ease-out' }
      );
      anim = a;
      a.onfinish = function () {
        if (anim !== a) return;
        anim = null;
        if (!active) bar.removeAttribute('data-state');
      };
    }

    new MutationObserver(sync).observe(d.body, { childList: true });
    sync();
  }

  function themeSwap() {
    var pending = 0, color = 0;
    new MutationObserver(function (records) {
      for (var i = 0, changed = 0; i < records.length; i++) if (records[i].oldValue !== root.getAttribute(records[i].attributeName)) changed = 1;
      if (!changed) return;
      if (!pending) {
        /* Runs before the next style recalc; cleared after that frame has been styled. */
        pending = 1;
        root.setAttribute('data-ui-theming', '');
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { pending = 0; root.removeAttribute('data-ui-theming'); });
        });
      }
      /* Read in that frame (transitions paused, colour final), not as a forced recalc in the click. */
      if (!color) { color = 1; requestAnimationFrame(function () { color = 0; themeColor(); }); }
    }).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-accent'], attributeOldValue: true });
  }

  function skipLink() {
    /* Window capture runs before the router's document listener. Enter on a link fires click too. */
    w.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a.skip-link, a[href="#main-content"]') : null;
      var main = a && d.getElementById('main-content');
      if (!main || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
      main.focus({ preventScroll: false });
    }, true);
  }

  function themeColor() {
    var meta = d.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    var bg = getComputedStyle(d.body).backgroundColor, clear = /^transparent$|,\s*0\)$/;
    if (clear.test(bg)) bg = getComputedStyle(root).backgroundColor;
    if (!clear.test(bg) && meta.getAttribute('content') !== bg) meta.setAttribute('content', bg);
  }

  if (root.hasAttribute('data-studywell-hydrated')) start();
  else {
    w.addEventListener('studywell-hydrated', start, { once: true });
    var mo = new MutationObserver(function () {
      if (root.hasAttribute('data-studywell-hydrated')) { mo.disconnect(); start(); }
    });
    mo.observe(root, { attributes: true, attributeFilter: ['data-studywell-hydrated'] });
  }
})();
