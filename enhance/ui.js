/*
 * step1tasks UI enhancement layer (ui.js)
 * 1. A slim top progress bar while the app's own workspace router is loading a page. It follows the
 *    router's "Opening your page…" status (.workspace-navigation-status, a direct child of <body>,
 *    shown only when a page takes >120ms), so it never appears for instant or cancelled navigations.
 * 2. Clean theme/accent switches: transitions are paused for the one frame in which the palette
 *    changes, so links and buttons do not fade while everything else flips. (A full-page colour
 *    crossfade was measured at 80-320ms of long tasks per switch and was dropped.)
 * Vanilla, no dependencies, no network, no eval/innerHTML. Starts only after the app hydrates.
 * Writes data-* attributes on <html> and owns one element (#ui-nav-progress) appended to <body>;
 * it never edits React-managed elements and leaves focus handling to the app.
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
    var pending = 0;
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        if (records[i].oldValue === root.getAttribute(records[i].attributeName) || pending) continue;
        /* Runs before the next style recalc; cleared after that frame has been styled. */
        pending = 1;
        root.setAttribute('data-ui-theming', '');
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { pending = 0; root.removeAttribute('data-ui-theming'); });
        });
        return;
      }
    }).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-accent'], attributeOldValue: true });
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
