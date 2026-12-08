/* =========================================================================
   Contents · page script (bespoke; the engine is untouched)
   ---------------------------------------------------------------------------
   1. The contents pour: 197 dots, one per task, leave their dot leaders and
      arc across the gutter into a year calendar, one task per date with
      Sundays off. Each dot owns its own window of the act's progress.
      Positions are measured after fonts load and on resize; motion is
      transform only, smoothed by a lerp so a wheel notch becomes a glide.
   2. The running head (left margin) and the highlighter thumb tab (right).
   3. The calculator: days = ceil(7.1 h / hours a day).
   ========================================================================= */
(function () {
  'use strict';

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var phoneMQ = matchMedia('(max-width: 860px)');
  var clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // Small seeded random, so every visit pours the same arcs.
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  var contents = document.getElementById('contents');
  var stage = $('[data-sc-stage]', contents);
  var caption = $('.cal-cap', contents);

  // Reduced motion: no pinned travel at all. The spread is shown finished,
  // side by side, as an ordinary section (no extra scroll to sit through).
  if (reduce) {
    contents.setAttribute('data-sc-act', 'flow');
    contents.removeAttribute('data-sc-span');
    caption.removeAttribute('data-sc-cue');
    contents.classList.add('is-still');
  }

  /* ---------------------------------------------------------- calendar -- */
  var cal = $('.cal', contents);
  var YEAR = 2027;
  var START = new Date(YEAR, 0, 4);           // the first Monday of the year
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
                'August', 'September', 'October', 'November', 'December'];
  var WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  var plan = [];                               // date cells that receive a task
  var TASKS = 197;

  for (var m = 0; m < 12; m++) {
    if (m % 4 === 0) {
      var wd = el('div', 'cal__wd');
      WD.forEach(function (w) { wd.appendChild(el('span', null, w)); });
      cal.appendChild(wd);
    }
    var block = el('div', 'cal__month');
    block.appendChild(el('div', 'cal__name', MONTHS[m]));
    var grid = el('div', 'cal__grid');
    var first = new Date(YEAR, m, 1);
    var off = (first.getDay() + 6) % 7;        // Monday = 0
    for (var b = 0; b < off; b++) grid.appendChild(el('span', 'cal__b'));
    var days = new Date(YEAR, m + 1, 0).getDate();
    for (var d = 1; d <= days; d++) {
      var date = new Date(YEAR, m, d);
      var w = (date.getDay() + 6) % 7;
      var cell = el('span', 'cal__d' + (w === 6 ? ' is-sun' : ''));
      if (w !== 6 && date >= START && plan.length < TASKS) plan.push(cell);
      grid.appendChild(cell);
    }
    block.appendChild(grid);
    cal.appendChild(block);
  }

  /* -------------------------------------------------------------- dots -- */
  var pour = $('.pour', contents);
  var rows = $$('.toc__row', contents).map(function (li) {
    var num = $('.toc__n', li);
    // wrap the figure so the highlighter can sit exactly behind it
    var v = el('span', 'toc__v', num.firstChild.nodeValue.trim());
    num.replaceChild(v, num.firstChild);
    v.insertAdjacentHTML('beforeend',
      '<svg class="hl" aria-hidden="true" focusable="false"><use href="#hl-shape" width="100%" height="100%"/></svg>');
    var lead = $('.toc__lead', li);
    lead.style.setProperty('--n', li.getAttribute('data-n'));
    return { li: li, n: +li.getAttribute('data-n'), lead: lead, hl: $('.hl', v), dots: [], f: -1 };
  });

  var dots = [];
  var rand = rng(197);
  rows.forEach(function (r) {
    // the end nearest the gutter pours first
    for (var k = r.n - 1; k >= 0; k--) {
      var e = el('span', 'dot');
      pour.appendChild(e);
      var D = { el: e, row: r, k: k, cell: plan[dots.length], u: -1,
                r1: rand(), r2: rand(), hx: 0, hy: 0, dx: 0, dy: 0, cx: 0, cy: 0 };
      r.dots.push(D);
      dots.push(D);
    }
  });
  var N = dots.length;                          // 197

  // Timeline inside the pinned act (progress 0..1):
  //   0    .. 0.15  authored silence: the spread holds perfectly still
  //   0.15 .. 0.82  the pour, every dot in its own staggered window
  //   0.84 ..       the caption arrives and the finished calendar holds
  var P0 = 0.15, P1 = 0.82, WIN = 0.16;
  dots.forEach(function (D, g) {
    D.s = (g / (N - 1)) * (1 - WIN) + (D.r1 - 0.5) * 0.006;
    D.s = clamp(D.s, 0, 1 - WIN);
  });

  var hs = 0.4;                                 // home scale: leader dot / calendar dot
  var phone = false;

  function measure() {
    phone = phoneMQ.matches;
    var base = pour.getBoundingClientRect();
    var dotPx = dots[0].el.offsetWidth || 7;
    var homePx = parseFloat(getComputedStyle(contents).getPropertyValue('--home')) || 2.6;
    hs = clamp(homePx / dotPx, 0.2, 1);
    rows.forEach(function (r) {
      var lr = r.lead.getBoundingClientRect();
      var step = lr.width / r.n;
      var cy = lr.top + lr.height * 0.58 - base.top;
      r.dots.forEach(function (D) {
        D.hx = lr.left - base.left + (D.k + 0.5) * step;
        D.hy = cy;
      });
    });
    dots.forEach(function (D) {
      var cr = D.cell.getBoundingClientRect();
      D.dx = cr.left + cr.width / 2 - base.left - D.hx;
      D.dy = cr.top + cr.height / 2 - base.top - D.hy;
      D.el.style.left = D.hx.toFixed(1) + 'px';
      D.el.style.top = D.hy.toFixed(1) + 'px';
      if (phone) {
        // phones: the spread is stacked, so the dots hop and fall downward
        D.cx = D.dx * (0.12 + D.r1 * 0.22);
        D.cy = -(16 + D.r2 * 30);
      } else {
        // desktop: an arc over the gutter, higher for longer throws
        var lift = 30 + Math.abs(D.dx) * 0.1 + D.r2 * 34;
        D.cx = D.dx * (0.42 + (D.r1 - 0.5) * 0.16);
        D.cy = Math.min(0, D.dy) - lift * 2;
      }
      D.u = -1;
    });
    rows.forEach(function (r) { r.f = -1; });
    render();
  }

  function inOut(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }

  function place(D, u) {
    var s = D.el.style;
    if (u <= 0) {
      s.transform = 'translate3d(0,0,0) scale(' + hs.toFixed(3) + ')';
      s.setProperty('--lift', '0');
      D.el.classList.remove('is-hot');
      return;
    }
    if (u >= 1) {
      s.transform = 'translate3d(' + D.dx.toFixed(1) + 'px,' + D.dy.toFixed(1) + 'px,0) scale(1)';
      s.setProperty('--lift', '0');
      D.el.classList.remove('is-hot');
      return;
    }
    var e = 0.28 * u + 0.72 * inOut(u);
    var a = 2 * (1 - e) * e, b = e * e;
    var x = a * D.cx + b * D.dx;
    var y = a * D.cy + b * D.dy;
    var arc = Math.sin(Math.PI * e);
    var grow = hs + (1 - hs) * Math.min(1, e * 1.5);
    var sc = grow * (1 + (phone ? 0.18 : 0.26) * arc);
    // the landing: a small press into the paper, then rest
    if (u > 0.86) sc *= 1 - 0.18 * Math.sin(Math.PI * (u - 0.86) / 0.14);
    s.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + sc.toFixed(3) + ')';
    s.setProperty('--lift', arc.toFixed(2));
    D.el.classList.add('is-hot');
  }

  var disp = reduce ? 1 : 0;
  function render() {
    var t = clamp((disp - P0) / (P1 - P0), 0, 1);
    var landed = 0, flying = 0;
    for (var i = 0; i < N; i++) {
      var D = dots[i];
      var u = clamp((t - D.s) / WIN, 0, 1);
      u = Math.round(u * 2000) / 2000;
      if (u >= 1) landed++; else if (u > 0) flying++;
      if (u === D.u) continue;
      D.u = u;
      place(D, u);
    }
    for (var r = 0; r < rows.length; r++) {
      var R = rows[r], sum = 0;
      for (var j = 0; j < R.dots.length; j++) sum += R.dots[j].u;
      var f = Math.round((sum / R.n) * 400) / 400;
      if (f === R.f) continue;
      R.f = f;
      R.hl.style.clipPath = 'inset(-30% ' + ((1 - f) * 102).toFixed(1) + '% -30% 0)';
    }
    if (!reduce) {
      stage.setAttribute('data-sc-verify-state', 'L' + landed + 'F' + flying);
      // Declared holds: the authored silence before the pour, and the finished
      // calendar once the caption has fully arrived. Nothing else is still.
      var silent = disp < P0 - 0.002 && landed === 0 && flying === 0;
      var done = landed === N && disp > 0.9;
      stage.setAttribute('data-sc-verify-hold', silent || done ? 'true' : 'false');
    }
  }

  function targetP() {
    if (reduce) return 1;
    var r = contents.getBoundingClientRect();
    var travel = r.height - innerHeight;
    if (travel <= 1) return r.top < 0 ? 1 : 0;
    return clamp(-r.top / travel, 0, 1);
  }

  var raf = 0, last = 0;
  function frame(now) {
    raf = 0;
    var tp = targetP();
    var r = contents.getBoundingClientRect();
    var onscreen = r.bottom > 0 && r.top < innerHeight;
    var dt = last ? Math.min(140, now - last) : 16.7;
    last = now;
    if (!onscreen) disp = tp;                   // a jump past the act lands finished
    else {
      var k = 1 - Math.pow(1 - 0.17, dt / 16.7);
      disp += (tp - disp) * k;
      if (Math.abs(tp - disp) < 0.0004) disp = tp;
    }
    render();
    if (disp !== tp) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  /* ------------------------------------------ running head + thumb tab -- */
  var chapters = $$('main > .ch');
  var rhRun = $('.rh__run'), rhSign = $('.rh__sign'), rhChapter = $('.rh__chapter');
  var track = $('.thumbs__track'), tab = $('.thumbs__tab');
  var links = $$('.thumbs a');
  var tops = [], maxScroll = 1, trackH = 0, tabH = 0, linkY = [], trackTop = 64;
  var currentTitle = rhChapter.textContent, swapTimer = 0;

  function chapterAt(y) {
    var i = 0;
    for (var c = 0; c < tops.length; c++) if (tops[c] <= y) i = c;
    return i;
  }
  function groundAt(y) { return chapters[chapterAt(y)].getAttribute('data-ground'); }

  function layoutChrome() {
    maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    trackH = track.clientHeight;
    tabH = tab.offsetHeight;
    tops = chapters.map(function (c) { return c.getBoundingClientRect().top + scrollY; });
    trackTop = track.getBoundingClientRect().top;
    linkY = links.map(function (a, i) {
      var f = clamp(tops[i] / maxScroll, 0, 1);
      var y = f * (trackH - tabH) + tabH / 2;
      a.style.top = y.toFixed(1) + 'px';
      return trackTop + y;
    });
    updateChrome();
  }

  function setG(node, g) { if (node.getAttribute('data-g') !== g) node.setAttribute('data-g', g); }
  var chromeRaf = 0;
  function updateChrome() {
    chromeRaf = 0;
    var y = scrollY, vh = innerHeight;
    var idx = chapterAt(y + vh * 0.42);
    var title = chapters[idx].getAttribute('data-title');
    if (title !== currentTitle) {
      currentTitle = title;
      rhChapter.classList.add('is-swap');
      clearTimeout(swapTimer);
      swapTimer = setTimeout(function () {
        rhChapter.textContent = currentTitle;
        rhChapter.classList.remove('is-swap');
      }, 150);
    }
    links.forEach(function (a, i) {
      if (i === idx) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    // ground under each piece of chrome, so nothing is ever ink on ink
    var runRect = rhRun.getBoundingClientRect();
    var g = groundAt(y + runRect.top + runRect.height / 2);
    document.documentElement.setAttribute('data-ground', g);
    setG(rhRun, g);
    setG(rhSign, groundAt(y + 40));
    links.forEach(function (a, i) { setG(a, groundAt(y + linkY[i])); });
    var f = clamp(y / maxScroll, 0, 1);
    var ty = f * (trackH - tabH);
    tab.style.transform = 'translate3d(0,' + ty.toFixed(1) + 'px,0)';
    setG(tab, groundAt(y + trackTop + ty + tabH / 2));
  }
  function kickChrome() { if (!chromeRaf) chromeRaf = requestAnimationFrame(updateChrome); }

  /* -------------------------------------------------------- calculator -- */
  var sel = document.getElementById('hours');
  var out = document.getElementById('days');
  var nEl = $('.result__n', out);
  var divide = document.getElementById('divide');
  var daysRow = document.getElementById('days-row');
  var TOTAL = 7.1;                              // 2.5 + 2.5 + 2.1 h
  var shown = 3, tw = 0;
  function daysFor(h) { return Math.ceil(TOTAL / h - 1e-9); }
  var daysWrap = $('.ruler__days');
  function drawDays(h, animate) {
    var n = daysFor(h);
    var px = daysWrap.clientWidth / 8;
    daysWrap.textContent = '';
    for (var k = 0; k < n; k++) {
      var a = k * h, b = Math.min((k + 1) * h, TOTAL);
      var w = (b - a) * px;
      var d = el('span', 'day');
      d.style.setProperty('--a', a);
      d.style.setProperty('--b', b);
      d.style.setProperty('--k', k);
      if (w >= 16) d.appendChild(el('span', null, w >= 66 ? 'Day ' + (k + 1) : String(k + 1)));
      daysWrap.appendChild(d);
    }
    daysWrap.classList.remove('is-new');
    if (animate && !reduce) { void daysWrap.offsetWidth; daysWrap.classList.add('is-new'); }
  }
  sel.addEventListener('change', function () {
    var h = +sel.value, target = daysFor(h);
    drawDays(h, true);
    divide.textContent = 'At ' + h + ' h a day, rounded up';
    daysRow.textContent = target + (target === 1 ? ' study day' : ' study days');
    cancelAnimationFrame(tw);
    if (reduce) { shown = target; nEl.textContent = target; return; }
    var from = shown, t0 = performance.now(), dur = 420;
    (function step(now) {
      var k = clamp((now - t0) / dur, 0, 1);
      k = 1 - Math.pow(1 - k, 3);
      var v = Math.round(from + (target - from) * k);
      if (String(v) !== nEl.textContent) nEl.textContent = v;
      shown = v;
      if (k < 1) tw = requestAnimationFrame(step);
    })(t0);
    out.classList.remove('is-new');
    void out.offsetWidth;
    out.classList.add('is-new');
  });

  /* ------------------------------------------------------------- mount -- */
  window.ScrollCraft.mount(document.body);

  var settleTimer = 0;
  function relayout() {
    drawDays(+sel.value, false);
    measure();
    layoutChrome();
    kick();
  }
  function soon() { clearTimeout(settleTimer); settleTimer = setTimeout(function () { requestAnimationFrame(relayout); }, 120); }

  addEventListener('scroll', function () { kick(); kickChrome(); }, { passive: true });
  addEventListener('resize', soon, { passive: true });
  addEventListener('load', soon);
  if (document.fonts) {
    if (document.fonts.ready) document.fonts.ready.then(soon);
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', soon);
  }
  if (window.ResizeObserver) new ResizeObserver(soon).observe($('.spread', contents));

  relayout();
  disp = targetP();                             // arrive where the page already is
  render();
})();
