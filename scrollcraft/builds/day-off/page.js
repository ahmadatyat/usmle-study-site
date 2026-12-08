/* ============================================================================
   step1tasks · Day off. Page logic.

   Everything on this page is computed here, in the browser, from two arrays:
   the real task list in data.js and the three real Endocrine estimates below.
   Every other hour figure is a SAMPLE estimate and is labelled as one wherever
   it shows. The scheduler is the same one for every panel: the exploded hero,
   the setup answers, the week rail, the calendar and the dashboard.

   Signature move: the rest-day cascade. Making any day a rest day re-runs the
   scheduler, then FLIP-animates every chip from where it was to where it now
   lands, with a domino stagger (transform only). Inside the Day off act,
   crossing 32% of its scroll applies a default rest day on the first Thursday;
   scrolling back removes it. Clicking a day does the same on demand.
   ========================================================================== */
(function () {
  'use strict';

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)');
  var phoneMQ = matchMedia('(max-width: 700px)');

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  var clamp01 = function (x) { return clamp(x, 0, 1); };
  var smooth = function (x) { x = clamp01(x); return x * x * (3 - 2 * x); };
  var easeOut = function (x) { x = clamp01(x); return 1 - Math.pow(1 - x, 3); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var hrs = function (min) { return (min / 60).toFixed(1); };

  // ------------------------------------------------------------------ data --
  var SUBJECTS = window.STEP1_SUBJECTS || [];
  var HUE = {
    endocrine: '#0B7A63', cardiovascular: '#9E5560', renal: '#A3701A', hematology: '#585CA3',
    gastrointestinal: '#5F8129', musculoskeletal: '#8A5A44', respiratory: '#2C759E', neurology: '#7A4E8C',
    psychiatry: '#A14E77', reproductive: '#B86243', 'general-pharmacology': '#3E7C72', biochemistry: '#837324',
    'general-pathology': '#636689', immunology: '#2E8662', biostatistics: '#5A6A7B', microbiology: '#788A32'
  };
  // FACTS.md: estimate preview default (Endocrine, videos + First Aid reading).
  // These three are the only real hour figures on the page.
  var FIRST_READ = { 'endocrine-1': 150, 'endocrine-2': 150, 'endocrine-3': 126 };
  var RESOURCES = [
    { id: 'videos', name: 'Videos', lower: 'videos', icon: 'video', weight: 0.55,
      detail: function (t) { return t.lessons ? t.lessons + ' linked lesson' + (t.lessons === 1 ? '' : 's') : 'Question-practice task, no lessons'; } },
    { id: 'reading', name: 'First Aid reading', lower: 'First Aid reading', icon: 'book', weight: 0.45,
      detail: function () { return 'Pages for the edition you choose'; } },
    { id: 'questions', name: 'Question practice', lower: 'question practice', icon: 'questions', weight: 0.5,
      detail: function () { return 'UWorld question-practice references'; } },
    { id: 'flashcards', name: 'Flashcards', lower: 'flashcards', icon: 'cards', weight: 0.2,
      detail: function () { return 'Mnemosyne flashcards'; } }
  ];
  var RES_BY_ID = {}; RESOURCES.forEach(function (r) { RES_BY_ID[r.id] = r; });
  var HOURS = [1, 2, 3, 4, 6];
  var DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
  var GRID_DAYS = 35;

  var TASKS = [];
  SUBJECTS.forEach(function (s, si) {
    s.tasks.forEach(function (row, ti) {
      var id = s.id + '-' + (ti + 1);
      TASKS.push({ id: id, s: s, si: si, n: ti + 1, name: row[0], lessons: row[1],
        first: FIRST_READ[id] || 0, base: FIRST_READ[id] || sampleBase(row[0], si, ti) });
    });
  });
  // A SAMPLE estimate, not product data: longer for tasks that bundle more topics.
  function sampleBase(name, si, ti) {
    if (/^question practice|first aid review/i.test(name)) return 120;
    var parts = name.split(' / ').length;
    var base = [0, 108, 138, 162, 180][Math.min(parts, 4)];
    return base + (((ti * 7 + si * 3) % 5) - 2) * 6;
  }

  // ----------------------------------------------------------------- dates --
  var DAY = 864e5;
  var parseISO = function (iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)); };
  var toISO = function (ms) { return new Date(ms).toISOString().slice(0, 10); };
  var addDays = function (iso, n) { return toISO(parseISO(iso) + n * DAY); };
  var dowOf = function (iso) { return new Date(parseISO(iso)).getUTCDay(); };
  var fmt = function (iso, o) { o.timeZone = 'UTC'; return new Date(parseISO(iso)).toLocaleDateString('en-US', o); };
  var fShort = function (iso) { return fmt(iso, { weekday: 'short', month: 'short', day: 'numeric' }); };
  var fMD = function (iso) { return fmt(iso, { month: 'short', day: 'numeric' }); };
  var fLong = function (iso) { return fmt(iso, { weekday: 'long', month: 'long', day: 'numeric' }); };
  var fYear = function (iso) { return fmt(iso, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); };
  var fMonthYear = function (iso) { return fmt(iso, { month: 'long', year: 'numeric' }); };

  // ----------------------------------------------------------------- state --
  var DEFAULTS = { hours: 3, weekly: [0], res: ['videos', 'reading'] };
  var state = {
    start: '2027-01-04',
    hours: DEFAULTS.hours,
    weekly: new Set(DEFAULTS.weekly),
    subjects: new Set(SUBJECTS.map(function (s) { return s.id; })),
    res: new Set(DEFAULTS.res),
    userRest: new Set(),
    userCleared: new Set(),
    scrollRest: false,
    doneRes: new Set(),
    userDone: null,
    scrollDone: false
  };

  function isDefaultRes() { return state.res.size === 2 && state.res.has('videos') && state.res.has('reading'); }
  function estimate(t) {
    if (isDefaultRes()) return { min: t.base, real: !!t.first };
    var w = 0; state.res.forEach(function (id) { w += RES_BY_ID[id].weight; });
    return { min: Math.max(30, Math.round(t.base * w / 6) * 6), real: false };
  }
  // "Thursday: something came up." The first Thursday that is a study day,
  // at least two days into the plan.
  function defaultRest() {
    var iso = addDays(state.start, 2);
    for (var k = 0; k < 21; k++) {
      if (dowOf(iso) === 4 && !state.weekly.has(4)) return iso;
      iso = addDays(iso, 1);
    }
    iso = addDays(state.start, 2);
    while (state.weekly.has(dowOf(iso))) iso = addDays(iso, 1);
    return iso;
  }
  function effectiveRest(scrollRest) {
    var set = new Set(state.userRest);
    var d = defaultRest();
    if ((scrollRest === undefined ? state.scrollRest : scrollRest) && !state.userCleared.has(d)) set.add(d);
    return set;
  }

  // ------------------------------------------------------------- scheduler --
  // Walk tasks in order, pack estimated minutes into study days at the chosen
  // hours (splitting long tasks), skip weekly days off and rest dates.
  function buildPlan(opt) {
    opt = opt || {};
    var tasks = TASKS.filter(function (t) { return state.subjects.has(t.s.id); });
    var cap = state.hours * 60;
    var rest = effectiveRest(opt.scrollRest);
    var ests = {}; tasks.forEach(function (t) { ests[t.id] = estimate(t); });
    var days = [], iso = state.start, i = 0, part = 0, guard = 0;
    var rem = tasks.length ? ests[tasks[0].id].min : 0;
    while (i < tasks.length && guard++ < 3000) {
      var dow = dowOf(iso);
      if (state.weekly.has(dow)) days.push({ iso: iso, dow: dow, type: 'off', pieces: [], total: 0 });
      else if (rest.has(iso)) days.push({ iso: iso, dow: dow, type: 'rest', pieces: [], total: 0 });
      else {
        var left = cap, pieces = [];
        while (i < tasks.length && left > 0) {
          if (pieces.length && left < Math.max(20, cap * 0.13)) break;
          var take = Math.min(left, rem);
          if (rem - take > 0 && rem - take < Math.max(15, cap * 0.1)) take = rem;   // no slivers
          var t = tasks[i];
          pieces.push({ key: t.id + '#' + part, t: t, part: part, min: take, real: ests[t.id].real });
          rem -= take; left -= take; part++;
          if (rem <= 0) { i++; part = 0; if (i < tasks.length) rem = ests[tasks[i].id].min; }
        }
        days.push({ iso: iso, dow: dow, type: 'study', pieces: pieces, total: pieces.reduce(function (a, p) { return a + p.min; }, 0) });
      }
      iso = addDays(iso, 1);
    }
    var partsOf = {}, firstDay = {};
    days.forEach(function (d) { d.pieces.forEach(function (p) {
      partsOf[p.t.id] = (partsOf[p.t.id] || 0) + 1;
      if (!firstDay[p.t.id]) firstDay[p.t.id] = d.iso;
    }); });
    days.forEach(function (d) { d.pieces.forEach(function (p) { p.of = partsOf[p.t.id]; }); });
    var study = days.filter(function (d) { return d.type === 'study'; });
    return {
      days: days, tasks: tasks, ests: ests, cap: cap, rest: rest, firstDay: firstDay,
      finish: study.length ? study[study.length - 1].iso : state.start,
      studyDays: study.length,
      restDays: days.length - study.length,
      totalMin: tasks.reduce(function (a, t) { return a + ests[t.id].min; }, 0)
    };
  }
  // The visible calendar always shows five whole weeks from the start's Monday.
  function gridStart() { var d = dowOf(state.start); return addDays(state.start, -((d + 6) % 7)); }
  function gridDays(plan) {
    var byIso = {}; plan.days.forEach(function (d) { byIso[d.iso] = d; });
    var out = [], iso = gridStart();
    for (var k = 0; k < GRID_DAYS; k++) {
      var d = byIso[iso];
      if (!d) {
        var dow = dowOf(iso);
        var type = iso < state.start ? 'before' : state.weekly.has(dow) ? 'off' : plan.rest.has(iso) ? 'rest' : 'study';
        d = { iso: iso, dow: dow, type: type, pieces: [], total: 0 };
      }
      out.push(d);
      iso = addDays(iso, 1);
    }
    return out;
  }
  function placeOf(plan) {
    var m = {}; plan.days.forEach(function (d) { d.pieces.forEach(function (p) { m[p.key] = d.iso; }); }); return m;
  }
  function movedTasks(a, b) {
    var pa = placeOf(a), n = new Set();
    b.days.forEach(function (d) { d.pieces.forEach(function (p) { if (pa[p.key] && pa[p.key] !== d.iso) n.add(p.t.id); }); });
    return n.size;
  }

  // ---------------------------------------------------------- small render --
  function chipName(p) { return p.t.name + (p.of > 1 && p.part > 0 ? ' (cont.)' : ''); }
  // Browsers will not hyphenate capitalised words, and chips are narrow, so
  // long medical words get soft hyphens at their natural joins.
  var SHY_PRE = /^(Hyper|Hypo|Anti|Neuro|Immuno|Cardio|Gastro|Gluco|Osteo|Myelo|Pharmaco|Spondylo|Tubulo|Glomerulo|Vertebro|Hemo|Spermato|Carcino|Coagulo|Rhabdo|Embryo|Morpho|Lumbo|Micro|Pseudo|Strepto|Staphylo|Myco|Electro|Endo|Dehydro|Phenyl|Acetyl|Thalass|Pancrea|Intra|Trans|Repro|Respira|Inflam|Obstruc|Restric|Sarco|Demyelin|Radiculo|Characte|Confiden|Identi|Quanti|Opportun|Signifi|Corre|Require|Hemato|Leuko|Erythro|Thrombo|Arrhyth|Atheros)(?=[a-z]{4})/;
  var SHY_SUF = /([a-z]{4})(nephritis|arthritis|pathies|pathy|genesis|logy|matosis|lysis|kinetics|tension|sitivity|ficiency|stitial|ferative|pressive|intestinal|basilar|metabolites|depressants|psychotics|lipidemia|coagulable|epinephrine|cutaneous|corticoids|teristics|tiality|ductive|matous|sclerosis|myelitis|cellular|vascular)$/;
  function shy(text) {
    return text.replace(/[A-Za-z']{10,}/g, function (w) {
      return w.replace(SHY_PRE, '$1\u00AD').replace(SHY_SUF, '$1\u00AD$2');
    });
  }
  function chipHTML(p, cap, extra) {
    return '<span class="chip' + (p.real ? '' : ' chip--sample') + (extra || '') +
      '" style="--c:' + HUE[p.t.s.id] + ';--m:' + p.min + '">' +
      '<span class="chip__name">' + esc(shy(chipName(p))) + '</span><span class="chip__h">' + (p.real ? '' : '~') + hrs(p.min) + ' h</span></span>';
  }
  // A chip's height is its share of the day, so the text has to fit the box it
  // got: count the name lines that fit, and drop the hours line when it can't.
  function fitChips(root) {
    var chips = $$('.chip', root);
    if (!chips.length) return;
    var c0 = chips[0], cs = getComputedStyle(c0);
    var lh = parseFloat(getComputedStyle($('.chip__name', c0)).fontSize) * 1.22;
    var hl = parseFloat(getComputedStyle($('.chip__h', c0)).fontSize) * 1.22 + 2;
    var padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    var row = getComputedStyle(c0.parentElement).flexDirection === 'row';
    var hs = chips.map(function (c) { return c.clientHeight; });
    chips.forEach(function (c, k) {
      var h = hs[k], lines, tight, min = false;
      if (row || !h) { lines = 1; tight = row; }
      else {
        var avail = h - padY + 1;
        tight = avail < lh + hl;
        lines = Math.max(1, Math.floor((tight ? avail : avail - hl) / lh));
        min = avail < lh;
      }
      if (c.style.getPropertyValue('--fit') !== String(lines)) c.style.setProperty('--fit', lines);
      c.classList.toggle('is-tight', tight);
      c.classList.toggle('is-min', min);
    });
  }
  function freeHTML(d, cap) { var free = Math.max(0, cap - d.total); return free ? '<span class="free" style="--m:' + free + '"></span>' : ''; }
  function bind(name, value) { $$('[data-bind="' + name + '"]').forEach(function (el) { if (el.textContent !== value) el.textContent = value; }); }
  function list(words) { return words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1]; }
  function resWords(lowerFirst) {
    return RESOURCES.filter(function (r) { return state.res.has(r.id); }).map(function (r, k) { return lowerFirst || k ? r.lower : r.name; });
  }
  var statusEl = $('#status'), statusBar = $('.statusbar'), statusText = '';
  function say(msg) {
    if (msg === statusText) return;
    statusText = msg;
    statusEl.textContent = msg;
    statusBar.classList.toggle('has-msg', !!msg);
    statusEl.classList.remove('is-fresh'); void statusEl.offsetWidth; statusEl.classList.add('is-fresh');
  }

  // ================================================================ HERO ==
  function renderHero(plan) {
    var grid = gridDays(plan);
    var cap = plan.cap;
    var m = '<div class="hx-month__head"><p class="hx-month__title">' + esc(fMonthYear(state.start)) +
      '</p><p class="hx-month__range mono">' + esc(fMD(grid[0].iso) + ' to ' + fMD(grid[GRID_DAYS - 1].iso)) + '</p></div>' +
      '<div class="hx-month__dow"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div><div class="hx-month__grid">';
    grid.forEach(function (d) {
      m += '<div class="hm hm--' + d.type + '"><span class="hm__n">' + (+d.iso.slice(8)) + '</span><div class="hm__bars">' +
        d.pieces.map(function (p) { return '<i style="--c:' + HUE[p.t.s.id] + ';--m:' + p.min + '"></i>'; }).join('') +
        (d.type === 'study' ? '<i class="free" style="--m:' + Math.max(0, cap - d.total) + '"></i>' : '') + '</div></div>';
    });
    $('#hx-month').className = 'hx-month hx-card';
    $('#hx-month').innerHTML = m + '</div>';

    var wk = grid.slice(0, 7), wkMin = wk.reduce(function (a, d) { return a + d.total; }, 0);
    var w = '<div class="hx-week__head"><p class="hx-week__title">Week 1</p><p class="hx-week__meta mono">' +
      esc(fMD(wk[0].iso) + ' to ' + fMD(wk[6].iso)) + ' · ' + hrs(wkMin) + ' h</p></div><div class="hx-week__days">';
    wk.forEach(function (d) {
      w += '<div class="hw hw--' + d.type + '"><span class="hw__d">' + DOW_SHORT[d.dow] + ' ' + (+d.iso.slice(8)) + '</span><div class="hw__col">' +
        d.pieces.map(function (p) { return chipHTML(p, cap); }).join('') + (d.type === 'study' ? freeHTML(d, cap) : '') + '</div></div>';
    });
    $('#hx-week').className = 'hx-week hx-card';
    $('#hx-week').innerHTML = w + '</div>';
    fitChips($('#hx-week'));

    var t0 = plan.tasks[0], e0 = t0 && plan.ests[t0.id];
    if (t0) {
      var rows = RESOURCES.filter(function (r) { return state.res.has(r.id); }).slice(0, 2).map(function (r) {
        return '<div class="hx-row"><span class="hx-box"></span><svg><use href="#i-' + r.icon + '"/></svg>' + esc(r.name) + '<small>' + esc(r.detail(t0)) + '</small></div>';
      }).join('');
      $('#hx-today').className = 'hx-today hx-card';
      $('#hx-today').innerHTML = '<p class="hx-today__label"><b>Today</b><span class="mono">' + esc(fShort(plan.firstDay[t0.id])) + '</span></p>' +
        '<p class="hx-today__title">' + esc(t0.name) + '</p>' +
        '<p class="hx-today__meta">' + esc(t0.s.name + ' · Task ' + t0.n + ' · about ' + hrs(e0.min) + ' h') + '</p>' +
        '<div class="hx-today__rows">' + rows + '</div>' +
        '<div class="hx-today__foot"><span class="hx-btn">Mark complete</span><span class="hx-est">' + (e0.real ? 'first-read estimate' : 'sample estimate') + '</span></div>';
    }
    $('#hx-pop').className = 'hx-pop hx-card';
    $('#hx-pop').innerHTML = '<p class="hx-pop__title">Resources<span>Settings</span></p>' + RESOURCES.map(function (r) {
      return '<div class="hx-pop__row"><svg><use href="#i-' + r.icon + '"/></svg>' + esc(r.name) + '<span class="hx-switch' + (state.res.has(r.id) ? ' is-on' : '') + '"></span></div>';
    }).join('');
  }

  // Scroll-progress parallax: the stack floats apart on load and settles flat
  // as the first screen scrolls. Each plane converges at its own rate, and
  // the scene itself travels slower than the page, so depth reads as distance.
  var PLANES = {
    dots:    { x: -10, y: -14, z: -280 },
    far:     { x: -34, y: -40, z: -170 },
    mid:     { x: -16, y: -16, z: -64 },
    subject: { x: 18, y: 14, z: 36 },
    near:    { x: 44, y: 34, z: 104 }
  };
  var hero = {
    stack: $('#stack'), scene: $('#scene'),
    planes: $$('[data-plane]').map(function (el) { return { el: el, k: PLANES[el.getAttribute('data-plane')], name: el.getAttribute('data-plane') }; }),
    intro: reduce ? 1 : 0, introT0: 0, px: 0, py: 0, tx: 0, ty: 0, last: '', running: false, fit: 1
  };
  // Scale the whole stack to the scene column so no plane is ever cropped.
  function fitHero() {
    var w = hero.scene.clientWidth, h = hero.scene.clientHeight;
    var sw = hero.stack.offsetWidth, sh = hero.stack.offsetHeight;
    hero.fit = phoneMQ.matches ? Math.min(1, (w - 8) / sw) : Math.min(1, (w - 40) / (sw * 1.12), (h - 20) / (sh * 1.1));
    hero.last = '';
  }
  function heroFrame(now) {
    var vh = innerHeight;
    var s = reduce ? 0 : clamp01(scrollY / (vh * 0.72));
    if (!reduce && hero.introT0) hero.intro = easeOut((now - hero.introT0) / 1600);
    var e = reduce ? 0.78 : hero.intro * (1 - smooth(s));
    hero.px += (hero.tx - hero.px) * 0.08;
    hero.py += (hero.ty - hero.py) * 0.08;
    var phone = phoneMQ.matches;
    var rx = (phone ? 9 : 12) * e + hero.py;
    var ry = (phone ? -8 : -15) * e + hero.px;
    var rz = (phone ? 1.2 : 2.2) * e;
    var lift = reduce ? 0 : Math.min(scrollY, vh * 1.2) * 0.4;
    var sig = [e.toFixed(3), lift.toFixed(1), hero.px.toFixed(3), hero.py.toFixed(3), s.toFixed(3)].join('|');
    if (sig !== hero.last) {
      hero.last = sig;
      hero.stack.style.transform = 'translate3d(0,' + lift.toFixed(1) + 'px,0) scale(' + hero.fit.toFixed(3) + ') rotateX(' + rx.toFixed(3) + 'deg) rotateY(' + ry.toFixed(3) + 'deg) rotateZ(' + rz.toFixed(3) + 'deg)';
      var spread = phone ? 0.62 : 1;
      hero.planes.forEach(function (P) {
        var k = P.k;
        P.el.style.transform = 'translate3d(' + (k.x * e * spread).toFixed(2) + 'px,' + (k.y * e * spread).toFixed(2) + 'px,' + (k.z * e * spread).toFixed(2) + 'px)';
        if (P.name === 'far') {
          P.el.style.opacity = (1 - 0.3 * e).toFixed(3);
          P.el.style.filter = e > 0.04 ? 'blur(' + (0.9 * e).toFixed(2) + 'px)' : 'none';
        }
      });
      hero.stack.style.opacity = reduce ? '' : (1 - smooth(clamp01((s - 0.3) / 0.6))).toFixed(3);
      hero.scene.setAttribute('data-sc-verify-state', e.toFixed(2) + '|' + Math.round(lift / 20));
    }
    var busy = (!reduce && hero.intro < 1) || Math.abs(hero.tx - hero.px) > 0.005 || Math.abs(hero.ty - hero.py) > 0.005;
    if (busy) requestAnimationFrame(heroFrame); else hero.running = false;
  }
  function kickHero() { if (!hero.running) { hero.running = true; requestAnimationFrame(heroFrame); } }
  if (!reduce) {
    $('#overview').addEventListener('pointermove', function (ev) {
      if (ev.pointerType !== 'mouse' || !fine.matches) return;
      var r = hero.scene.getBoundingClientRect();
      var nx = clamp((ev.clientX - (r.left + r.width / 2)) / (r.width / 2), -1, 1);
      var ny = clamp((ev.clientY - (r.top + r.height / 2)) / (r.height / 2), -1, 1);
      hero.tx = nx * 3; hero.ty = -ny * 3;
      kickHero();
    });
    $('#overview').addEventListener('pointerleave', function () { hero.tx = 0; hero.ty = 0; kickHero(); });
  }

  // ============================================================== CHOOSE ==
  var setupEls = {};
  function buildSetup() {
    function subjHTML(s, k) {
      var short = s.short !== s.name ? '<span class="subj__name subj__name--short">' + esc(s.short) + '</span>' : '';
      return '<label class="subj" style="--c:' + HUE[s.id] + '"><input class="check" type="checkbox" name="subject" value="' + s.id + '" checked>' +
        '<span class="box"><svg><use href="#i-check"/></svg></span><span class="subj__dot" aria-hidden="true"></span>' +
        '<span class="subj__name' + (short ? ' subj__name--full' : '') + '">' + esc(s.name) + '</span>' + short +
        '<span class="subj__n" aria-label="' + s.tasks.length + ' tasks">' + s.tasks.length + '</span></label>';
    }
    $('#subjects-organ').innerHTML = SUBJECTS.filter(function (s) { return s.group === 'organ'; }).map(subjHTML).join('');
    $('#subjects-found').innerHTML = SUBJECTS.filter(function (s) { return s.group === 'found'; }).map(subjHTML).join('');
    $('#resources').innerHTML = RESOURCES.map(function (r) {
      return '<label class="res-opt"><svg aria-hidden="true"><use href="#i-' + r.icon + '"/></svg><span class="res-opt__text"><span>' + esc(r.name) + '</span><small>' +
        esc(r.id === 'videos' ? 'Linked video lessons' : r.detail({})) + '</small></span>' +
        '<input class="check" type="checkbox" role="switch" name="resource" value="' + r.id + '"' + (state.res.has(r.id) ? ' checked' : '') + '><span class="switch" aria-hidden="true"></span></label>';
    }).join('');
    $('#hours').innerHTML = HOURS.map(function (h) {
      return '<label class="seg"><input class="check" type="radio" name="hours" value="' + h + '"' + (h === state.hours ? ' checked' : '') + '>' + h + ' h</label>';
    }).join('');
    $('#weekly-rest').innerHTML = WEEK_ORDER.map(function (d) {
      return '<label class="wd" title="' + DOW_LONG[d] + '"><input class="check" type="checkbox" name="weekly" value="' + d + '"' + (state.weekly.has(d) ? ' checked' : '') +
        ' aria-label="' + DOW_LONG[d] + 's off"><span aria-hidden="true">' + DOW_SHORT[d].slice(0, 2) + '</span></label>';
    }).join('');

    var form = $('#setup');
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    form.addEventListener('change', function (e) {
      var el = e.target;
      if (el.name === 'subject') {
        if (!el.checked && state.subjects.size === 1) { el.checked = true; say('Keep at least one subject in the plan.'); return; }
        el.checked ? state.subjects.add(el.value) : state.subjects.delete(el.value);
        say(el.checked ? 'Added ' + nameOf(el.value) + ' to the plan.' : 'Removed ' + nameOf(el.value) + ' from the plan.');
      } else if (el.name === 'resource') {
        if (!el.checked && state.res.size === 1) { el.checked = true; say('Keep at least one resource.'); return; }
        el.checked ? state.res.add(el.value) : state.res.delete(el.value);
        say(isDefaultRes() ? 'Resources: videos and First Aid reading. First-read estimates apply.' : 'Resources changed. Hours are now sample estimates.');
      } else if (el.name === 'hours') {
        state.hours = +el.value;
        say(state.hours + ' h per study day. The calendar repacked.');
      } else if (el.name === 'weekly') {
        var d = +el.value;
        if (el.checked && state.weekly.size >= 6) { el.checked = false; say('Leave at least one study day a week.'); return; }
        el.checked ? state.weekly.add(d) : state.weekly.delete(d);
        say(el.checked ? DOW_LONG[d] + 's are now weekly rest days.' : DOW_LONG[d] + 's are study days again.');
      }
      commit({ animate: true });
    });
    $('#setup-reset').addEventListener('click', function () {
      state.hours = DEFAULTS.hours; state.weekly = new Set(DEFAULTS.weekly); state.res = new Set(DEFAULTS.res);
      state.subjects = new Set(SUBJECTS.map(function (s) { return s.id; }));
      syncSetup(); commit({ animate: true }); say('Setup reset: all 16 subjects, videos and First Aid reading, 3 h, Sundays off.');
    });
    setupEls.fields = $$('#setup .field');
  }
  function nameOf(id) { for (var k = 0; k < SUBJECTS.length; k++) if (SUBJECTS[k].id === id) return SUBJECTS[k].name; return id; }
  function syncSetup() {
    $$('#setup input[name="subject"]').forEach(function (el) { el.checked = state.subjects.has(el.value); });
    $$('#setup input[name="resource"]').forEach(function (el) { el.checked = state.res.has(el.value); });
    $$('#setup input[name="hours"]').forEach(function (el) { el.checked = +el.value === state.hours; });
    $$('#setup input[name="weekly"]').forEach(function (el) { el.checked = state.weekly.has(+el.value); });
  }
  function renderChoose(plan) {
    var subs = SUBJECTS.filter(function (s) { return state.subjects.has(s.id); });
    var organ = subs.filter(function (s) { return s.group === 'organ'; }).length, found = subs.length - organ;
    bind('taskCount', String(plan.tasks.length));
    $('#choose-readout').textContent = 'Subjects: ' + subs.length + ' selected · ' + plan.tasks.length + ' tasks';
    var parts = [];
    if (organ) parts.push(organ + ' organ system' + (organ === 1 ? '' : 's'));
    if (found) parts.push(found + ' foundational science' + (found === 1 ? '' : 's'));
    bind('subjectsSentence', subs.length + ' subject' + (subs.length === 1 ? '' : 's') + ': ' + list(parts) + '.');
    bind('resourcesSentence', list(resWords(false)) + '.');

    var first3 = plan.tasks.slice(0, 3), sum = 0, allReal = true;
    var rows = first3.map(function (t) {
      var e = plan.ests[t.id]; sum += e.min; allReal = allReal && e.real;
      return '<tr><td>' + esc(t.name) + '</td><td>' + (e.real ? '' : '~') + hrs(e.min) + ' h</td></tr>';
    }).join('');
    var days = Math.ceil(sum / plan.cap - 0.05);
    $('#preview').innerHTML = '<caption class="sr-only" style="position:absolute;clip:rect(0 0 0 0)">First three tasks</caption><tbody>' + rows +
      '<tr class="total"><td>' + esc((first3[0] ? first3[0].s.name : '') + ' at ' + state.hours + ' h a day') + '</td><td>about ' + days + ' study day' + (days === 1 ? '' : 's') + '</td></tr></tbody>';
    bind('previewNote', allReal ? 'Illustrative first-read estimates (videos and First Aid reading).' : 'Sample estimates for this combination, for illustration only.');

    var studyPerWeek = 7 - state.weekly.size;
    bind('studyPerWeek', String(studyPerWeek));
    var offs = WEEK_ORDER.filter(function (d) { return state.weekly.has(d); }).map(function (d) { return DOW_LONG[d] + 's'; });
    bind('weekSentence', (offs.length ? list(offs) + ' off.' : 'No weekly rest day.') + ' Add single rest days on the calendar whenever you need them.');
  }

  // ================================================================ FILL ==
  var WEEKS_SHOWN = 4;
  function renderFill(plan) {
    var grid = gridDays(plan), cap = plan.cap, html = '';
    for (var w = 0; w < WEEKS_SHOWN; w++) {
      var wk = grid.slice(w * 7, w * 7 + 7), tot = wk.reduce(function (a, d) { return a + d.total; }, 0);
      html += '<article class="week" aria-label="Week ' + (w + 1) + ', ' + esc(fMD(wk[0].iso) + ' to ' + fMD(wk[6].iso)) + '">' +
        '<header class="week__head"><h3 class="week__title">Week ' + (w + 1) + '</h3><p class="week__range mono">' + esc(fMD(wk[0].iso) + ' to ' + fMD(wk[6].iso)) +
        '</p><p class="week__total mono">' + hrs(tot) + ' h</p></header><div class="week__days">';
      wk.forEach(function (d) {
        var label = d.type === 'off' ? 'Rest' : d.type === 'rest' ? 'Rest day' : '';
        html += '<div class="wday wday--' + d.type + '"><p class="wday__head"><span>' + DOW_SHORT[d.dow] + '</span><b>' + (+d.iso.slice(8)) + '</b></p><div class="wday__col">' +
          (label ? label : d.pieces.map(function (p) { return chipHTML(p, cap, reduce ? ' is-landed' : ''); }).join('') + freeHTML(d, cap)) + '</div></div>';
      });
      html += '</div></article>';
    }
    $('#weeks').innerHTML = html;
    fill.cards = $$('#weeks .week');
    fill.chips = fill.cards.map(function (c) { return $$('.chip', c); });
    fitChips($('#weeks'));
    fill.landed = fill.cards.map(function () { return -1; });

    // Whole-plan weekly load: the real shape of the sample, one bar per week.
    var wkMin = [], base = parseISO(gridStart());
    plan.days.forEach(function (d) { var k = Math.floor((parseISO(d.iso) - base) / (7 * DAY)); wkMin[k] = (wkMin[k] || 0) + d.total; });
    var max = Math.max.apply(null, wkMin.concat([1]));
    fill.weekCount = wkMin.length;
    $('#overview-bars').innerHTML = wkMin.map(function (m, k) {
      return '<i style="height:' + Math.max(3, Math.round(m / max * 26)) + 'px"' + (k < WEEKS_SHOWN ? ' class="is-shown"' : '') + '></i>';
    }).join('');
    fill.bars = $$('#overview-bars i');
    $('#rail-end').innerHTML = '<p class="rail__end-label">Week ' + wkMin.length + ' of ' + wkMin.length + '</p>' +
      '<p class="rail__end-big">Projected finish: ' + esc(fYear(plan.finish)) + '</p>' +
      '<p class="rail__end-body">' + plan.tasks.length + ' tasks over ' + plan.studyDays + ' study days at ' + state.hours + ' h a day. Uses sample estimates after Endocrine Task 3, so treat the date as a sketch.</p>';
    bind('fillBody', 'Each block is one task, or the part of it that fits the day. A taller block is a longer study estimate, at ' + state.hours + ' h a day.');
    fill.here = -1;
    fillFrame(true);
  }
  var fill = { cards: [], chips: [], landed: [], bars: [], here: -1, weekCount: 0 };
  function fillFrame(force) {
    if (!fill.cards.length) return;
    var vw = innerWidth, best = 0, bestD = 1e9, phone = phoneMQ.matches;
    fill.cards.forEach(function (card, k) {
      var r = card.getBoundingClientRect();
      var arrive = reduce ? 1 : clamp01((vw - r.left) / (r.width * (phone ? 0.75 : 0.85)));
      var chips = fill.chips[k], n = Math.ceil(arrive * 1.08 * chips.length);
      if (n !== fill.landed[k] || force) {
        fill.landed[k] = n;
        chips.forEach(function (c, j) {
          var on = j < n;
          if (on !== c.classList.contains('is-landed')) {
            c.style.transitionDelay = on ? ((j % 6) * 40) + 'ms' : '0ms';
            c.classList.toggle('is-landed', on);
          }
        });
      }
      var d = Math.abs(r.left + r.width / 2 - vw * (phone ? 0.5 : 0.6));
      if (d < bestD) { bestD = d; best = k; }
    });
    if (best !== fill.here) {
      fill.here = best;
      fill.bars.forEach(function (b, k) { b.classList.toggle('is-here', k === best); });
      $('#overview-label').textContent = 'Week ' + (best + 1) + ' of ' + fill.weekCount;
    }
  }
  function fitRail() {
    var rail = $('#rail'), stage = rail.parentElement;
    var pad = phoneMQ.matches ? 16 : 40;
    rail.style.setProperty('--tail', Math.round(stage.getBoundingClientRect().left + pad) + 'px');
  }

  // ============================================================ CALENDAR ==
  var cal = { el: $('#cal'), cells: [], chips: new Map(), focus: 0 };
  function buildCal() {
    var html = '';
    for (var k = 0; k < GRID_DAYS; k++) {
      html += '<li><button type="button" class="day" data-i="' + k + '" tabindex="-1"><span class="day__head"><span class="day__dow"></span><span class="day__num"></span>' +
        '<span class="day__mon"></span><span class="day__hrs"></span></span><span class="day__chips" aria-hidden="true"></span>' +
        '<span class="day__rest" aria-hidden="true"><svg><use href="#i-rest"/></svg><span></span></span></button></li>';
    }
    cal.el.innerHTML = html;
    cal.cells = $$('.day', cal.el).map(function (b) {
      return { btn: b, li: b.parentElement, dow: $('.day__dow', b), num: $('.day__num', b), mon: $('.day__mon', b), hrs: $('.day__hrs', b),
        chips: $('.day__chips', b), rest: $('.day__rest span', b), iso: '' };
    });
    cal.el.addEventListener('click', function (e) {
      var b = e.target.closest('.day'); if (!b) return;
      setFocus(+b.getAttribute('data-i'), false);
      toggleDay(cal.cells[+b.getAttribute('data-i')].iso);
    });
    cal.el.addEventListener('keydown', onCalKey);
    $('#clear-rest').addEventListener('click', function () {
      var had = effectiveRest().size;
      state.userRest.clear();
      if (state.scrollRest) state.userCleared.add(defaultRest()); else state.userCleared.clear();
      commit({ animate: true });
      say(had ? 'Rest days cleared. Tasks moved back to the earliest study days.' : 'No single rest days to clear.');
    });
  }
  function toggleDay(iso) {
    var c = cal.cells.filter(function (x) { return x.iso === iso; })[0];
    if (!c) return;
    var type = c.type;
    if (type === 'off') { say(DOW_LONG[dowOf(iso)] + 's are weekly rest days. Change them in Subjects, under Rest days.'); return; }
    if (type === 'before') { say('That day is before the plan starts.'); return; }
    var eff = effectiveRest();
    if (eff.has(iso)) {
      if (state.userRest.has(iso)) state.userRest.delete(iso); else state.userCleared.add(iso);
      commit({ animate: true, msg: 'Rest day removed: ' + fShort(iso) + '. Tasks after it moved back one study day.' });
    } else {
      if (state.userCleared.has(iso)) state.userCleared.delete(iso); else state.userRest.add(iso);
      commit({ animate: true, msg: 'Rest day added: ' + fShort(iso) + '. Every task after it moved one study day later.' });
    }
  }
  function visibleCells() { return cal.cells.filter(function (c) { return !c.li.classList.contains('is-clipped'); }); }
  function setFocus(i, move) {
    cal.cells.forEach(function (c, k) { c.btn.tabIndex = k === i ? 0 : -1; });
    cal.focus = i;
    if (move) cal.cells[i].btn.focus();
  }
  function onCalKey(e) {
    var b = e.target.closest('.day'); if (!b) return;
    var i = +b.getAttribute('data-i'), phone = phoneMQ.matches, n = visibleCells().length, j = i;
    var row = phone ? 1 : 7;
    switch (e.key) {
      case 'ArrowRight': j = i + 1; break;
      case 'ArrowLeft': j = i - 1; break;
      case 'ArrowDown': j = i + row; break;
      case 'ArrowUp': j = i - row; break;
      case 'Home': j = phone ? 0 : i - (i % 7); break;
      case 'End': j = phone ? n - 1 : i - (i % 7) + 6; break;
      default: return;
    }
    e.preventDefault();
    setFocus(clamp(j, 0, n - 1), true);
  }

  // The cascade. FIRST: measure every chip where it is painted now (mid-flight
  // included). Cancel what was running. Re-parent chips into their new days.
  // LAST: measure again. INVERT + PLAY: animate transform from old to new with
  // a domino delay in plan order. Chips that leave the visible range fade out
  // as ghosts; chips that arrive fade in.
  function renderCal(plan, opts) {
    var animate = !!(opts && opts.animate) && cal.measured;
    var grid = gridDays(plan), cap = plan.cap, first = new Map();
    var hostRect = $('.cal').getBoundingClientRect();
    if (animate) cal.chips.forEach(function (el, k) {
      var r = el.getBoundingClientRect();
      if (r.width > 0) first.set(k, r);
    });
    cal.chips.forEach(function (el) { el.getAnimations().forEach(function (a) { a.cancel(); }); el.classList.remove('is-moving'); });

    var seen = new Set(), flag = cal.flagIso, def = defaultRest(), todayIso = plan.tasks[0] ? plan.firstDay[plan.tasks[0].id] : '';
    grid.forEach(function (d, idx) {
      var c = cal.cells[idx], was = c.type;
      c.iso = d.iso; c.type = d.type;
      var dt = new Date(parseISO(d.iso));
      c.dow.textContent = DOW_SHORT[d.dow];
      c.num.textContent = String(dt.getUTCDate());
      c.mon.textContent = (idx === 0 || dt.getUTCDate() === 1) ? fmt(d.iso, { month: 'short' }) : '';
      c.hrs.textContent = d.type === 'study' && d.total ? hrs(d.total) + ' h' : '';
      c.rest.textContent = d.type === 'rest' ? 'Rest day' : d.type === 'off' ? 'Rest' : '';
      c.btn.classList.toggle('is-rest', d.type === 'rest');
      c.btn.classList.toggle('is-rest-new', d.type === 'rest' && was && was !== 'rest');
      c.btn.classList.toggle('is-off', d.type === 'off' || d.type === 'before');
      c.btn.classList.toggle('is-flag', d.iso === flag && d.type === 'study');
      c.btn.classList.toggle('is-today', d.iso === todayIso);
      var names = d.pieces.map(function (p) { return chipName(p) + ', ' + hrs(p.min) + ' hours' + (p.real ? '' : ', sample estimate'); });
      var label = fLong(d.iso) + '. ' + (
        d.type === 'study' ? (d.pieces.length ? d.pieces.length + ' task' + (d.pieces.length === 1 ? '' : 's') + ': ' + names.join('; ') + '. Press to make it a rest day.' : 'Study day, nothing scheduled.') :
        d.type === 'rest' ? 'Rest day. Press to make it a study day again.' :
        d.type === 'off' ? 'Weekly rest day.' : 'Before the plan starts.');
      c.btn.setAttribute('aria-label', label);
      if (d.type === 'study' || d.type === 'rest') { c.btn.setAttribute('aria-pressed', d.type === 'rest' ? 'true' : 'false'); c.btn.removeAttribute('aria-disabled'); }
      else { c.btn.removeAttribute('aria-pressed'); c.btn.setAttribute('aria-disabled', 'true'); }

      var box = c.chips;
      d.pieces.forEach(function (p, j) {
        var el = cal.chips.get(p.key);
        if (!el) {
          var tmp = document.createElement('div'); tmp.innerHTML = chipHTML(p, cap); el = tmp.firstChild;
          el.appendChild(document.createElement('span')).className = 'chip__flash';
          cal.chips.set(p.key, el);
        } else {
          var fresh = document.createElement('div'); fresh.innerHTML = chipHTML(p, cap); fresh = fresh.firstChild;
          if (el.className.replace(' is-moving', '') !== fresh.className) el.className = fresh.className;
          el.setAttribute('style', fresh.getAttribute('style'));
          if (el.firstChild.textContent !== fresh.firstChild.textContent) el.firstChild.textContent = fresh.firstChild.textContent;
          if (el.children[1].textContent !== fresh.children[1].textContent) el.children[1].textContent = fresh.children[1].textContent;
        }
        if (box.children[j] !== el) box.insertBefore(el, box.children[j] || null);
        seen.add(p.key);
      });
      var free = box.querySelector('.free');
      if (d.type === 'study') {
        if (!free) { free = document.createElement('span'); free.className = 'free'; }
        free.style.setProperty('--m', Math.max(0, cap - d.total));
        box.appendChild(free);
      } else if (free) free.remove();
    });

    // anything not placed is leaving the visible five weeks
    var leaving = [];
    cal.chips.forEach(function (el, k) { if (!seen.has(k)) { leaving.push([k, el]); cal.chips.delete(k); } });
    leaving.forEach(function (pair) {
      var el = pair[1], r = first.get(pair[0]);
      el.remove();
      if (!animate || !r || reduce) return;
      var g = el.cloneNode(true);
      g.classList.add('ghost');
      g.style.left = (r.left - hostRect.left) + 'px'; g.style.top = (r.top - hostRect.top) + 'px';
      g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
      $('.cal').appendChild(g);
      var a = g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(14px, 6px, 0) scale(0.96)' }],
        { duration: 420, delay: 260, easing: 'cubic-bezier(0.23,1,0.32,1)', fill: 'both' });
      a.onfinish = function () { g.remove(); };
    });
    cal.measured = true;
    fitAgenda();
    fitChips(cal.el);
    if (!animate) return 0;

    // LAST + PLAY, in plan order so the wave runs like dominoes
    var moves = [];
    grid.forEach(function (d) { d.pieces.forEach(function (p) {
      var el = cal.chips.get(p.key), r0 = first.get(p.key), r1 = el.getBoundingClientRect();
      if (r1.width === 0) return;
      if (!r0) { moves.push({ el: el, enter: true }); return; }
      var dx = r0.left - r1.left, dy = r0.top - r1.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) moves.push({ el: el, dx: dx, dy: dy, sx: r0.width / r1.width, sy: r0.height / r1.height });
    }); });
    var step = Math.min(22, 900 / Math.max(moves.length, 1));
    moves.forEach(function (m, k) {
      var delay = Math.round(k * step);
      var flash = m.el.querySelector('.chip__flash');
      if (reduce) {
        if (flash) flash.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 1400, easing: 'ease-out' });
        return;
      }
      if (m.enter) {
        m.el.animate([{ opacity: 0, transform: 'scale(0.95)' }, { opacity: 1, transform: 'none' }],
          { duration: 360, delay: delay + 200, easing: 'cubic-bezier(0.23,1,0.32,1)', fill: 'backwards' });
        return;
      }
      m.el.classList.add('is-moving');
      var sx = Math.abs(m.sx - 1) > 0.02 ? m.sx : 1, sy = Math.abs(m.sy - 1) > 0.02 ? m.sy : 1;
      var a = m.el.animate([
        { transform: 'translate3d(' + m.dx + 'px,' + m.dy + 'px,0) scale(' + sx + ',' + sy + ')', transformOrigin: '0 0' },
        { transform: 'translate3d(' + (m.dx * 0.06) + 'px,' + (m.dy * 0.06 - 2) + 'px,0)', transformOrigin: '0 0', offset: 0.72 },
        { transform: 'none', transformOrigin: '0 0' }
      ], { duration: 640, delay: delay, easing: 'cubic-bezier(0.25,0.8,0.3,1)', fill: 'backwards' });
      a.onfinish = function () { m.el.classList.remove('is-moving'); };
      if (flash) flash.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.25 }, { opacity: 0 }], { duration: 1100, delay: delay + 420, easing: 'ease-out' });
    });
    return moves.length;
  }
  // Phones show the five weeks as an agenda; show only the rows that fit.
  function fitAgenda() {
    var phone = phoneMQ.matches, rows = cal.cells.length;
    cal.cells.forEach(function (c) { c.li.classList.remove('is-clipped'); });
    if (phone) {
      var h = cal.el.clientHeight;
      rows = clamp(Math.floor((h + 4) / (44 + 4)), 6, GRID_DAYS);
      cal.cells.forEach(function (c, k) { c.li.classList.toggle('is-clipped', k >= rows); });
      $('#cal-more').textContent = rows < GRID_DAYS ? 'Showing ' + rows + ' of ' + GRID_DAYS + ' days' : '';
    } else $('#cal-more').textContent = '';
    if (cal.focus >= rows) setFocus(rows - 1, false);
  }
  function renderCalSide(plan) {
    var g = gridDays(plan);
    bind('calRange', fMD(g[0].iso) + ' to ' + fMD(g[GRID_DAYS - 1].iso) + ', ' + g[GRID_DAYS - 1].iso.slice(0, 4));
    bind('studyDays', String(plan.studyDays));
    bind('restDays', String(plan.restDays));
    bind('finish', fShort(plan.finish));
    var def = defaultRest();
    var without = buildPlan({ scrollRest: false }), withIt = buildPlan({ scrollRest: true });
    bind('logCameUp', DOW_LONG[dowOf(def)] + ': something came up.');
    var n = movedTasks(without, withIt);
    bind('logMoved', n + ' tasks moved. Nothing was dropped.');
    bind('logFinish', without.finish === withIt.finish
      ? 'Projected finish holds at ' + fShort(withIt.finish) + '.'
      : 'Projected finish: ' + fShort(withIt.finish) + ', was ' + fShort(without.finish) + '. Sample estimates.');
    $('#clear-rest').disabled = effectiveRest().size === 0;
  }

  // ======================================================= TODAY + PROGRESS ==
  function todayComplete() {
    if (state.userDone !== null) return state.userDone;
    var all = true; state.res.forEach(function (id) { if (!state.doneRes.has(id)) all = false; });
    return all || state.scrollDone;
  }
  function renderToday(plan) {
    var t0 = plan.tasks[0]; if (!t0) return;
    var e0 = plan.ests[t0.id], done = todayComplete();
    bind('todayDate', fShort(plan.firstDay[t0.id]));
    bind('todayTask', t0.name + '.');
    bind('todayMeta', t0.s.name + ', Task ' + t0.n + '. About ' + hrs(e0.min) + ' h with ' + list(resWords(true)) + '.');
    bind('todayEstKind', e0.real ? 'First-read estimate' : 'Sample estimate');
    $('#today-est .swatch').className = 'swatch ' + (e0.real ? 'swatch--real' : 'swatch--sample');

    var sel = RESOURCES.filter(function (r) { return state.res.has(r.id); });
    var nextShown = false, doneN = 0;
    var html = sel.map(function (r) {
      var on = done || state.doneRes.has(r.id); if (on) doneN++;
      var next = !on && !nextShown; if (next) nextShown = true;
      return '<li><label class="res' + (on ? ' is-done' : '') + '"><input class="check" type="checkbox" data-res="' + r.id + '"' + (on ? ' checked' : '') + '>' +
        '<span class="box"><svg><use href="#i-check"/></svg></span><span class="res__icon" aria-hidden="true"><svg><use href="#i-' + r.icon + '"/></svg></span>' +
        '<span class="res__text"><span class="res__name">' + esc(r.name) + '</span><span class="res__detail">' + esc(r.detail(t0)) + '</span></span>' +
        (next ? '<span class="res__next">Next</span>' : '') + '</label></li>';
    }).join('');
    var ul = $('#today-resources');
    var focused = document.activeElement && ul.contains(document.activeElement) ? document.activeElement.getAttribute('data-res') : null;
    ul.innerHTML = html;
    if (focused) { var f = ul.querySelector('[data-res="' + focused + '"]'); if (f) f.focus(); }
    var btn = $('#today-complete');
    btn.setAttribute('aria-pressed', done ? 'true' : 'false');
    btn.lastElementChild.textContent = done ? 'Completed' : 'Mark task complete';
    $('#today-state').textContent = done ? 'Task complete · ' + hrs(e0.min) + ' h logged' : doneN + ' of ' + sel.length + ' resources done';

    var up = plan.tasks.slice(1, 4).map(function (t) {
      var e = plan.ests[t.id];
      return '<li><span class="upnext__name">' + esc(t.name) + '</span><span class="upnext__meta"><span>' + esc(t.s.name + ' · Task ' + t.n) + '</span><span class="mono">' +
        esc(fShort(plan.firstDay[t.id])) + ' · ' + (e.real ? '' : '~') + hrs(e.min) + ' h</span></span></li>';
    }).join('');
    $('#upnext').innerHTML = up;
  }
  $('#today-resources').addEventListener('change', function (e) {
    var id = e.target.getAttribute('data-res'); if (!id) return;
    var wasDone = todayComplete();
    if (wasDone && state.doneRes.size < state.res.size) state.res.forEach(function (r) { state.doneRes.add(r); });
    if (e.target.checked) state.doneRes.add(id); else state.doneRes.delete(id);
    var all = true; state.res.forEach(function (r) { if (!state.doneRes.has(r)) all = false; });
    state.userDone = all;
    renderProgressAll();
    say(all ? 'Task complete. Your dashboard counts it.' : RES_BY_ID[id].name + (e.target.checked ? ' marked complete.' : ' marked not done.'));
  });
  $('#today-complete').addEventListener('click', function () {
    var now = !todayComplete();
    state.userDone = now;
    state.doneRes = now ? new Set(state.res) : new Set();
    renderProgressAll();
    say(now ? 'Task complete. Your dashboard counts it.' : 'Task marked not complete.');
  });

  var lastCount = null;
  function renderProgress(plan) {
    var t0 = plan.tasks[0]; if (!t0) return;
    var e0 = plan.ests[t0.id], done = todayComplete(), count = done ? 1 : 0, total = plan.tasks.length;
    var el = $('#done-count');
    if (lastCount !== count) {
      el.textContent = String(count);
      if (lastCount !== null && !reduce) { el.classList.remove('is-rolling'); void el.offsetWidth; el.classList.add('is-rolling'); }
      lastCount = count;
    }
    bind('doneOf', 'of ' + total);
    bind('doneReadout', count + ' of ' + total + ' tasks complete');
    $('#done-meter').style.transform = 'scaleX(' + Math.max(count / total, count ? 0.012 : 0).toFixed(4) + ')';
    bind('loggedHours', hrs(done ? e0.min : 0));
    bind('loggedNote', done ? (e0.real ? 'From the first-read estimate' : 'From a sample estimate') : 'Nothing logged yet');
    var next = done ? plan.tasks[1] : t0;
    bind('nextTask', next ? next.name : 'All tasks complete');
    bind('nextWhen', next ? fShort(plan.firstDay[next.id]) + ' · ' + next.s.name + ', Task ' + next.n : '');
    bind('doneTitle', t0.name);
    bind('doneMeta', t0.s.name + ' · Task ' + t0.n + ' · ' + hrs(e0.min) + ' h');
    $('#done-card').classList.toggle('is-done', done);

    var subs = SUBJECTS.filter(function (s) { return state.subjects.has(s.id); });
    $('#subj-progress').innerHTML = subs.map(function (s) {
      var n = s.tasks.length, d = (done && s.id === t0.s.id) ? 1 : 0;
      return '<li class="sp" style="--c:' + HUE[s.id] + '"><span class="sp__dot" aria-hidden="true"></span><span class="sp__name">' + esc(s.name) +
        '</span><span class="sp__n">' + d + '/' + n + '</span><span class="sp__bar" aria-hidden="true"><i style="--f:' + (d / n).toFixed(3) + '"></i></span></li>';
    }).join('');
  }
  function renderProgressAll() { renderToday(plan); renderProgress(plan); }

  // =============================================================== CLOSE ==
  var startInput = $('#start-date');
  startInput.addEventListener('change', function () {
    var v = startInput.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { $('#start-result').textContent = 'Pick a date. The sample plan lays itself out from that day.'; return; }
    state.start = v;
    state.userRest.clear(); state.userCleared.clear();
    commit({ animate: false });
    var t0 = plan.tasks[0];
    $('#start-result').textContent = 'Day 1 is ' + fYear(plan.firstDay[t0.id]) + ': ' + t0.name + '. With sample estimates, this plan finishes around ' + fYear(plan.finish) + '.';
    say('Start date set to ' + fShort(v) + '. Every panel above recomputed.');
  });

  // =============================================================== CHROME ==
  function renderChrome(plan) {
    var offs = WEEK_ORDER.filter(function (d) { return state.weekly.has(d); }).map(function (d) { return DOW_SHORT[d]; });
    var extra = effectiveRest().size;
    bind('startShort', fShort(state.start));
    bind('hours', state.hours + ' h');
    bind('restShort', (offs.join(', ') || 'None') + (extra ? ' + ' + extra + ' date' + (extra === 1 ? '' : 's') : ''));
    bind('statusPlan', state.subjects.size + ' subjects · ' + plan.tasks.length + ' tasks · ' + state.hours + ' h a day');
  }

  // ============================================================== COMMIT ==
  var plan = null;
  function commit(opts) {
    opts = opts || {};
    var prev = plan;
    plan = buildPlan();
    renderHero(plan);
    renderChoose(plan);
    renderFill(plan);
    var moved = renderCal(plan, { animate: opts.animate && prev });
    renderCalSide(plan);
    renderToday(plan);
    renderProgress(plan);
    renderChrome(plan);
    if (opts.msg) say(opts.msg);
    if (prev && opts.reason === 'scroll-add') say('Rest day added. Every task after it moved one study day later.');
    if (prev && opts.reason === 'scroll-remove') say(DOW_LONG[dowOf(defaultRest())] + ' is a study day again. Tasks moved back.');
    if (sc) sc.read();
    return moved;
  }

  // ======================================================== SCROLL WIRING ==
  buildSetup();
  buildCal();
  var sc = null;
  commit({ animate: false });
  setFocus(cal.cells.map(function (c) { return c.iso; }).indexOf(defaultRest()), false);

  // Reduced motion: the weeks rail is a plain horizontal scroller, so the act
  // gives back its pinned travel instead of holding a still frame for it.
  if (reduce) {
    var fillAct = $('#fill');
    fillAct.setAttribute('data-sc-act', 'flow');
    fillAct.removeAttribute('data-sc-span');
    $('#rail').removeAttribute('data-sc-pan');
  }
  sc = window.ScrollCraft.mount(document.body);
  var acts = {}; sc.acts.forEach(function (a) { if (a.el.id) acts[a.el.id] = a; });
  fitRail(); sc.layout();

  var chooseStage = $('#choose [data-sc-stage]'), dayStage = $('#day-off [data-sc-stage]');
  var dayPhase = '', chooseStep = -1, routeLabel = '';
  function frame() {
    // CHOOSE: the focus walks the four fields as the act advances.
    var pc = acts.choose.p, step = pc < 0.25 ? 0 : pc < 0.5 ? 1 : pc < 0.75 ? 2 : 3;
    if (step !== chooseStep) {
      chooseStep = step;
      setupEls.fields.forEach(function (f) { f.classList.toggle('is-active', +f.getAttribute('data-step') === step); });
      chooseStage.setAttribute('data-sc-verify-state', 'step' + step);
    }

    fillFrame(false);

    // DAY OFF: 15% of stillness, the status line speaks, the Thursday is
    // flagged, then at 32% the rest day lands and the cascade runs.
    var a = acts['day-off'], p = a.p, inAct = a.raw > 0 && a.raw < 1;
    var want = state.scrollRest ? p >= 0.3 : p >= 0.32;
    if (want !== state.scrollRest) {
      state.scrollRest = want;
      var def = defaultRest();
      commit({ animate: true, reason: state.userCleared.has(def) || state.userRest.has(def) ? '' : (want ? 'scroll-add' : 'scroll-remove') });
    }
    var phase = p < 0.02 ? 'idle' : !state.scrollRest ? 'cameup' : 'added';
    var flagIso = (p >= 0.16 && !state.scrollRest) ? defaultRest() : '';
    if (flagIso !== cal.flagIso) {
      cal.flagIso = flagIso;
      cal.cells.forEach(function (c) { c.btn.classList.toggle('is-flag', c.iso === flagIso && c.type === 'study'); });
    }
    if (phase !== dayPhase) {
      if (phase === 'cameup' && inAct) say(DOW_LONG[dowOf(defaultRest())] + ': something came up.');
      dayPhase = phase;
    }
    dayStage.setAttribute('data-sc-verify-state', phase + '|' + (flagIso ? 'flag' : '-') + '|' + Array.from(effectiveRest()).join(','));

    // PROGRESS: tick it as the route changes; the dashboard counts it.
    var pp = acts.progress.p;
    var wantDone = state.scrollDone ? pp >= 0.2 : pp >= 0.22;
    if (wantDone !== state.scrollDone) {
      state.scrollDone = wantDone; renderProgressAll();
      if (state.userDone === null && plan.tasks[0]) say(wantDone ? plan.tasks[0].name + ' marked complete. Your dashboard counts it.' : plan.tasks[0].name + ' is not complete yet.');
    }
    var lbl = pp > 0.4 ? 'Overview' : 'Today';
    if (lbl !== routeLabel) { routeLabel = lbl; $('#route-label').textContent = lbl; }

    navFrame();
  }

  // NAV: the sidebar and tab bar highlight the state on screen.
  var navLinks = $$('[data-nav]'), sections = $$('main > section'), navNow = '';
  function navFrame() {
    var mid = innerHeight * 0.45, view = 'dashboard';
    for (var k = 0; k < sections.length; k++) {
      var r = sections[k].getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) { view = sections[k].getAttribute('data-view'); break; }
    }
    if (view === navNow) return;
    navNow = view;
    navLinks.forEach(function (l) {
      if (l.getAttribute('data-nav') === view) l.setAttribute('aria-current', 'true'); else l.removeAttribute('aria-current');
    });
  }

  var queued = false;
  function onScroll() {
    kickHero();
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; frame(); });
  }
  addEventListener('scroll', onScroll, { passive: true });
  var lastW = innerWidth;
  addEventListener('resize', function () {
    if (innerWidth !== lastW) { lastW = innerWidth; renderHero(plan); renderFill(plan); }
    fitRail(); fitAgenda(); fitChips($('#weeks')); fitChips(cal.el); fitHero(); sc.layout(); kickHero(); frame();
  });

  // Close: a date field with a cursor in it, the first time it is in view on
  // a desktop, and only if the visitor is not already somewhere else.
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.disconnect();
        if (fine.matches && (document.activeElement === document.body || !document.activeElement)) {
          try { startInput.focus({ preventScroll: true }); } catch (err) {}
        }
      });
    }, { threshold: 0.7 });
    io.observe($('.window--close'));
  }

  fitHero();
  frame();
  var go = function () { hero.introT0 = performance.now() + 120; hero.last = ''; kickHero(); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { renderHero(plan); renderFill(plan); fitAgenda(); fitChips(cal.el); fitHero(); sc.layout(); go(); });
  else go();
  kickHero();
  window.__dayoff = { state: state, plan: function () { return plan; }, commit: commit, toggleDay: toggleDay };
})();
