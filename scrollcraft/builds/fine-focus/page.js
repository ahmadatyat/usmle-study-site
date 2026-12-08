/* ==========================================================================
   Fine Focus · page script. Bespoke behaviour lives here; the engine is
   untouched. Everything reads scroll through the engine's own act geometry.
   ========================================================================== */
(function () {
  'use strict';

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fineMQ = matchMedia('(hover: hover) and (pointer: fine)');
  var smallMQ = matchMedia('(max-width: 860px)');
  var docEl = document.documentElement;
  var clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  var clamp01 = function (x) { return clamp(x, 0, 1); };
  var smooth = function (x) { x = clamp01(x); return x * x * (3 - 2 * x); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // ---------------------------------------------------------------- label art
  // Hand lettering for the frosted end, as single strokes, so it never
  // depends on a third typeface. Cap height 100, baseline at 100.
  var GLYPH = {
    'L': [70, 'M10 4 C9 38 8 70 9 99 C28 97 46 98 62 100'],
    'u': [70, 'M8 46 C6 72 10 99 30 99 C46 99 54 82 56 48 M56 48 C55 70 56 90 62 101'],
    'n': [68, 'M8 48 C8 66 7 86 8 101 M8 64 C14 50 27 45 39 47 C53 50 57 62 56 77 C56 87 56 95 58 101'],
    'g': [68, 'M54 56 C46 46 24 44 14 58 C4 74 14 96 32 94 C46 92 54 78 55 50 C56 80 58 110 52 128 C46 146 20 146 8 132'],
    ',': [30, 'M12 92 C15 98 14 108 6 116'],
    'H': [78, 'M8 6 C7 40 7 70 8 100 M64 4 C63 40 63 70 64 100 M8 54 C27 52 45 51 64 52'],
    '&': [84, 'M68 100 C48 80 24 56 20 36 C16 16 30 4 42 6 C56 8 58 26 48 38 C36 52 14 62 12 80 C10 96 24 104 40 102 C56 100 66 86 72 70'],
    'E': [70, 'M58 6 C40 5 24 5 8 6 C7 40 7 70 8 100 C27 99 45 99 62 100 M8 52 C22 51 36 51 50 52']
  };
  function line(text, x0, y0, jit) {
    var out = '', x = x0;
    for (var i = 0; i < text.length; i++) {
      var g = GLYPH[text[i]];
      if (!g) { x += 34; continue; }
      var dy = Math.sin(i * 2.1 + jit) * 2.2, rot = Math.sin(i * 1.7 + jit) * 1.6;
      out += '<path d="' + g[1] + '" transform="translate(' + x.toFixed(1) + ' ' + (y0 + dy).toFixed(1) + ') rotate(' + rot.toFixed(2) + ' 35 60)"/>';
      x += g[0];
    }
    return out;
  }
  function handSVG() {
    return '<svg class="ff-slide__hand" viewBox="-6 -8 320 290" aria-hidden="true">' +
      '<g transform="skewX(-9)" fill="none" stroke="#24232a" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" opacity=".86">' +
      line('Lung,', 26, 4, 0.3) + line('H&E', 34, 150, 1.9) + '</g></svg>';
  }
  function matrixSVG() {
    var n = 12, s = 1, cells = '';
    var seed = 9157;
    var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      var on = x === 0 || y === n - 1 ? 1 : (y === 0 ? (x % 2 === 0) : (x === n - 1 ? (y % 2 === 1) : rnd() > 0.52));
      if (on) cells += '<rect x="' + x * s + '" y="' + y * s + '" width="' + s + '" height="' + s + '"/>';
    }
    return '<svg class="ff-slide__matrix" viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true"><g fill="#1c1b20" opacity=".86">' + cells + '</g></svg>';
  }
  var labelHTML = handSVG() + '<span class="ff-slide__case">S26-04117 A2</span>' + matrixSVG();
  $$('.ff-slide__label').forEach(function (el) { el.innerHTML = labelHTML; });

  $$('.ff-card__ticks').forEach(function (el) {
    var n = parseInt(el.getAttribute('data-n'), 10) || 0, h = '';
    for (var i = 0; i < n; i++) h += '<i></i>';
    el.innerHTML = h;
    el.setAttribute('aria-hidden', 'true');
  });

  // ------------------------------------------------------------------ engine
  var SC = ScrollCraft.mount(document.body);
  var acts = SC.acts;
  function actFor(sel) { var el = $(sel); for (var i = 0; i < acts.length; i++) if (acts[i].el === el) return acts[i]; return null; }
  var vh = innerHeight, vw = innerWidth;
  function pinnedP(a) { return clamp01((scrollY - a.top) / Math.max(a.height - vh, 1)); }
  // progress across the stage's whole visible life, entry slide included
  function lifeP(a) { return clamp01((scrollY - (a.top - vh)) / Math.max(a.height, 1)); }
  function onScreen(a) { return scrollY > a.top - vh * 1.05 && scrollY < a.top + a.height + vh * 0.05; }

  // ------------------------------------------------------------------ tissue
  var scopeCanvas = $('.ff-scope__canvas');
  var T = window.Tissue ? window.Tissue.create(scopeCanvas) : null;
  var macro = null;
  var target = null;
  var FOV = function (m) { return 18000 / m; };
  var C4 = [0, 0];

  if (T) {
    try {
      T.setStructures([
        [-3500, -1700, 760, 0], [-2500, -760, 440, 1], [2900, 2000, 540, 2],
        [1300, -2800, 400, 0], [1950, -2350, 260, 1], [-1700, 2800, 320, 2]
      ]);
      macro = T.renderMacro(720, 536, 25500 / 720, [10400, 7700], 2);
      macro.toBlob(function (b) {
        if (!b) return;
        var url = URL.createObjectURL(b);
        $$('.ff-slide__tissue').forEach(function (el) {
          el.style.backgroundImage = 'url(' + url + ')';
          el.style.backgroundSize = '100% 100%';
        });
        docEl.classList.add('ff-has-tissue');
      });
      target = findTarget();
      var t = target.center;
      C4 = [t[0] - 560, t[1] - 330];
      T.setStructures([
        [t[0] - 1300, t[1] - 760, 300, 0],
        [t[0] - 900, t[1] - 400, 175, 1],
        [t[0] - 1700, t[1] - 230, 120, 2],
        [t[0] + 1500, t[1] - 1300, 210, 1]
      ]);
    } catch (e) {
      console.warn('[fine-focus] tissue unavailable: ' + e.message);
      T = null;
    }
  }
  if (!T) docEl.classList.add('ff-no-gl');

  // Render id maps at high power around candidate centres until one holds a
  // type I nucleus, a type II cell and a macrophage close together. The labels
  // then point at cells the GPU actually drew.
  function findTarget() {
    var size = 200, fov = 450, s = fov / size;
    T.setStructures([]);
    for (var k = 0; k < 36; k++) {
      var ang = k * 2.39996, rad = 190 * Math.sqrt(k);
      var c = [Math.cos(ang) * rad, Math.sin(ang) * rad];
      var px = T.idMap(c, s, size);
      var got = analyse(px, size, c, s);
      if (got) return got;
    }
    return { center: [0, 0], anchors: null };
  }
  function analyse(px, size, c, s) {
    var mins = [7, 12, 60];
    var comps = [[], [], []];
    var seen = new Uint8Array(size * size);
    for (var ch = 0; ch < 3; ch++) {
      seen.fill(0);
      for (var j = 0; j < size; j++) for (var i = 0; i < size; i++) {
        var idx = j * size + i;
        if (seen[idx] || px[idx * 4 + ch] < 128) continue;
        var stack = [idx], n = 0, sx = 0, sy = 0;
        seen[idx] = 1;
        while (stack.length) {
          var q = stack.pop(), qi = q % size, qj = (q / size) | 0;
          n++; sx += qi; sy += qj;
          var nb = [q - 1, q + 1, q - size, q + size];
          for (var b = 0; b < 4; b++) {
            var r = nb[b];
            if (r < 0 || r >= size * size || seen[r]) continue;
            if ((b === 0 && qi === 0) || (b === 1 && qi === size - 1)) continue;
            if (px[r * 4 + ch] < 128) continue;
            seen[r] = 1; stack.push(r);
          }
        }
        if (n < mins[ch]) continue;
        var ci = sx / n, cj = sy / n;
        var wx = c[0] + (ci + 0.5 - size / 2) * s, wy = c[1] - (cj + 0.5 - size / 2) * s;
        if (Math.hypot(wx - c[0], wy - c[1]) > 150) continue;
        comps[ch].push([wx, wy, n]);
      }
    }
    var best = null, bestScore = 1e9;
    comps[2].forEach(function (m) {
      comps[1].forEach(function (t2) {
        comps[0].forEach(function (t1) {
          var d12 = Math.hypot(t1[0] - t2[0], t1[1] - t2[1]);
          var d1m = Math.hypot(t1[0] - m[0], t1[1] - m[1]);
          var d2m = Math.hypot(t2[0] - m[0], t2[1] - m[1]);
          if (d12 < 80 || d1m < 80 || d2m < 80) return;
          var cx = (t1[0] + t2[0] + m[0]) / 3, cy = (t1[1] + t2[1] + m[1]) / 3;
          var spread = Math.max(Math.hypot(t1[0] - cx, t1[1] - cy), Math.hypot(t2[0] - cx, t2[1] - cy), Math.hypot(m[0] - cx, m[1] - cy));
          if (spread > 150) return;
          var score = spread + Math.abs(d12 - 130) * 0.3;
          if (score < bestScore) { bestScore = score; best = { center: [cx, cy], anchors: { t1: t1, t2: t2, mac: m } }; }
        });
      });
    });
    return best;
  }

  // =================================================================== HERO
  var hero = {
    act: actFor('.ff-hero'),
    copy: $('.ff-hero__copy'),
    slide: $('.ff-hero__slide'),
    face: $('.ff-hero__slide .ff-slide__face'),
    shadow: $('.ff-hero__shadow'),
    wrap: $('.ff-hero__slidewrap'),
    room: $('.ff-room'),
    tx: 0, ty: 0, px: 0, py: 0
  };
  var HERO_D = { rx: [36, 11], ry: [-26, -8], rz: [-15, -5], tx: [0, 6], ty: [0, -10], s: [1, 1.1] };
  var HERO_M = { rx: [40, 18], ry: [-16, -6], rz: [-19, -8], tx: [13, 4], ty: [0, -5], s: [1, 1.06] };

  on(fineMQ, function () {});
  function on(mq, fn) { if (mq.addEventListener) mq.addEventListener('change', fn); }
  if (!reduce) {
    addEventListener('pointermove', function (e) {
      if (!fineMQ.matches) return;
      hero.tx = (e.clientX / vw) * 2 - 1;
      hero.ty = (e.clientY / vh) * 2 - 1;
    }, { passive: true });
  }

  function heroFrame(now) {
    var a = hero.act; if (!a || !onScreen(a)) return;
    var P = smallMQ.matches ? HERO_M : HERO_D;
    var p = reduce ? 0.32 : pinnedP(a);
    var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    hero.px += (hero.tx - hero.px) * 0.06;
    hero.py += (hero.ty - hero.py) * 0.06;
    var fl = reduce ? 0 : Math.sin(now / 3100) * 0.7, fl2 = reduce ? 0 : Math.cos(now / 4300) * 0.5;
    var rx = lerp(P.rx[0], P.rx[1], e) + hero.py * 3 + fl;
    var ry = lerp(P.ry[0], P.ry[1], e) + hero.px * 4;
    var rz = lerp(P.rz[0], P.rz[1], e) + fl2;
    var tx = lerp(P.tx[0], P.tx[1], e), ty = lerp(P.ty[0], P.ty[1], e), sc = lerp(P.s[0], P.s[1], e);
    hero.slide.style.transform = 'translate3d(' + tx.toFixed(2) + 'vw,' + ty.toFixed(2) + 'vh,0) rotateX(' + rx.toFixed(2) +
      'deg) rotateY(' + ry.toFixed(2) + 'deg) rotateZ(' + rz.toFixed(2) + 'deg) scale(' + sc.toFixed(4) + ')';
    hero.face.style.setProperty('--sheen', (34 + (ry + 26) * 1.6 + (rx - 11) * 0.6).toFixed(1) + '%');
    hero.slide.setAttribute('data-sc-verify-state', Math.round(rx) + ',' + Math.round(tx * 2));
    // shadow on the lightbox, further and softer as the slide lifts
    var wr = hero.wrap.getBoundingClientRect();
    var cx = wr.left + wr.width / 2 + tx * vw / 100, cy = wr.top + wr.height / 2 + ty * vh / 100;
    var sw = Math.min(vw * 0.46, 800) * sc;
    if (smallMQ.matches) sw = vw * 1.32 * sc;
    hero.shadow.style.setProperty('--shx', (cx + vw * 0.03 + e * vw * 0.02).toFixed(1) + 'px');
    hero.shadow.style.setProperty('--shy', (cy + vh * (0.17 + 0.05 * e)).toFixed(1) + 'px');
    hero.shadow.style.setProperty('--shw', (sw * (0.86 - 0.1 * Math.abs(ry) / 30)).toFixed(1) + 'px');
    hero.shadow.style.setProperty('--shr', rz.toFixed(2) + 'deg');
    hero.shadow.style.setProperty('--sho', (0.85 - 0.35 * e).toFixed(3));
    if (!reduce) {
      hero.copy.style.transform = 'scale(' + (1 - 0.04 * e).toFixed(4) + ')';
      hero.room.style.transform = 'scale(' + (1 + 0.06 * p).toFixed(4) + ')';
    }
  }

  // ------------------------------------------------------------------ motes
  var motes = { c: $('.ff-motes'), g: null, parts: [], sprite: null, w: 0, h: 0, drawnStatic: false };
  (function () {
    var sp = document.createElement('canvas'); sp.width = sp.height = 64;
    var g = sp.getContext('2d');
    var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(236,246,242,1)'); rg.addColorStop(0.25, 'rgba(226,240,236,.55)'); rg.addColorStop(1, 'rgba(220,236,232,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    motes.sprite = sp;
    motes.g = motes.c.getContext('2d');
    var seed = 77;
    var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (var i = 0; i < 70; i++) {
      var near = rnd() < 0.12;
      motes.parts.push({
        x: 0.35 + rnd() * 0.65, y: rnd(), z: near ? 1 : 0.2 + rnd() * 0.6,
        r: near ? 5 + rnd() * 9 : 0.6 + rnd() * 1.7,
        vx: (rnd() - 0.5) * 0.000006, vy: -0.000004 - rnd() * 0.000008, ph: rnd() * 6.28
      });
    }
  })();
  function sizeCanvas(c, dprCap) {
    var r = c.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, dprCap || 2);
    var w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; return true; }
    return false;
  }
  function motesFrame(now, dt) {
    var a = hero.act; if (!a || !onScreen(a)) return;
    if (reduce && motes.drawnStatic) return;
    sizeCanvas(motes.c, 1.5);
    var g = motes.g, W = motes.c.width, H = motes.c.height;
    g.clearRect(0, 0, W, H);
    var mob = smallMQ.matches;
    var bx = mob ? 0.5 : 0.7, by = mob ? 0.8 : 0.72;
    var p = reduce ? 0 : pinnedP(a);
    for (var i = 0; i < motes.parts.length; i++) {
      var m = motes.parts[i];
      if (!reduce) {
        m.x += m.vx * dt + Math.sin(now / 2400 + m.ph) * 0.000012 * dt;
        m.y += m.vy * dt;
        if (m.y < -0.05) m.y = 1.05;
        if (m.x < 0.25) m.x = 1; if (m.x > 1.02) m.x = 0.3;
      }
      var x = (mob ? m.x * 1.4 - 0.4 : m.x), y = m.y - p * 0.18 * m.z;
      var dx = (x - bx) / (mob ? 0.7 : 0.42), dy = (y - by) / 0.75;
      var beam = Math.exp(-(dx * dx + dy * dy) * 1.6);
      var tw = 0.65 + 0.35 * Math.sin(now / 900 + m.ph * 3);
      var alpha = m.r > 4 ? 0.07 * beam : beam * tw * 0.75;
      if (alpha < 0.01) continue;
      var s = m.r * 2 * (W / 1440) * (mob ? 2 : 1) * (m.r > 4 ? 1 : 2.2);
      g.globalAlpha = alpha;
      g.drawImage(motes.sprite, x * W - s / 2, ((y % 1 + 1) % 1) * H - s / 2, s, s);
    }
    g.globalAlpha = 1;
    motes.drawnStatic = true;
  }

  // ================================================================= WEIGHT
  var GROUPS = [8, 20, 9, 14, 14, 14, 11, 20, 10, 16, 6, 14, 9, 7, 7, 18];
  var drawer = { act: actFor('.ff-weight'), c: $('.ff-drawer'), g: null, key: '' };
  drawer.g = drawer.c.getContext('2d');
  function drawerFrame() {
    var a = drawer.act; if (!a || !onScreen(a)) return;
    var resized = sizeCanvas(drawer.c, 2);
    var fill = reduce ? 1 : smooth(clamp01((lifeP(a) - 0.12) / 0.74));
    var count = fill * 197;
    var drift = reduce ? 0.5 : lifeP(a);
    var key = count.toFixed(2) + '|' + drift.toFixed(3) + '|' + drawer.c.width;
    if (key === drawer.key && !resized) return;
    drawer.key = key;
    drawer.c.setAttribute('data-sc-verify-state', Math.round(count) + '');
    var g = drawer.g, W = drawer.c.width, H = drawer.c.height, d = W / drawer.c.getBoundingClientRect().width;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    var mob = smallMQ.matches;
    var f = mob ? H * 0.95 : H * 1.12;
    var VPx = W * (mob ? 0.30 : 0.56), VPy = H * (mob ? 0.50 : 0.30);
    var camX = (mob ? -4 : -22) - drift * 8, camY = mob ? 40 : 50;
    var th = (mob ? 30 : 36) * Math.PI / 180, ct = Math.cos(th), st = Math.sin(th);
    var zNear = mob ? 78 : 96, step = 3.15, gap = 7.5;
    function P(u, v, z0) {
      var x = u * ct, z = z0 + u * st;
      return [VPx + f * (x - camX) / z, VPy - f * (v - camY) / z];
    }
    // z of each slide, near (0) to far (196), with a gap between subjects
    var zs = [], groupOf = [], gi = 0, inG = 0, z = zNear, dividers = [];
    for (var i = 0; i < 197; i++) {
      zs.push(z); groupOf.push(gi);
      inG++;
      z += step;
      if (inG === GROUPS[gi] && gi < GROUPS.length - 1) { dividers.push(z + gap * 0.35); z += gap; gi++; inG = 0; }
    }
    var lw = Math.max(1, d * 0.9);
    function quad(pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]); g.closePath(); }
    // floor of the drawer
    g.globalAlpha = 1;
    var fl0 = P(-6, 0, zNear - 6), fl1 = P(82, 0, zNear - 6), fl2 = P(82, 0, zs[196] + 20), fl3 = P(-6, 0, zs[196] + 20);
    var fg = g.createLinearGradient(fl0[0], fl0[1], fl3[0], fl3[1]);
    fg.addColorStop(0, 'rgba(40,52,54,.55)'); fg.addColorStop(1, 'rgba(40,52,54,0)');
    g.fillStyle = fg; quad([fl0, fl1, fl2, fl3]); g.fill();
    var di = dividers.length - 1;
    for (var j = 196; j >= 0; j--) {
      var zz = zs[j];
      // a subject divider sits behind each group's last slide
      while (di >= 0 && dividers[di] > zz) {
        var dz = dividers[di], dfog = Math.exp(-(dz - zNear) / 380);
        var shown = clamp01(count - (196 - j) + 1);
        if (shown > 0) {
          var a0 = P(-2, 0, dz), a1 = P(77, 0, dz), a2 = P(77, 30, dz), a3 = P(18, 30, dz), a4 = P(16, 35, dz), a5 = P(4, 35, dz), a6 = P(2, 30, dz), a7 = P(-2, 30, dz);
          g.globalAlpha = 0.95 * dfog * shown;
          g.fillStyle = '#1A2224'; quad([a0, a1, a2, a3, a4, a5, a6, a7]); g.fill();
          g.strokeStyle = 'rgba(238,231,218,.22)'; g.lineWidth = lw; g.beginPath(); g.moveTo(a7[0], a7[1]); g.lineTo(a6[0], a6[1]); g.lineTo(a5[0], a5[1]); g.lineTo(a4[0], a4[1]); g.lineTo(a3[0], a3[1]); g.lineTo(a2[0], a2[1]); g.stroke();
        }
        di--;
      }
      var k = 196 - j;
      var aIn = smooth(count - k);
      if (aIn <= 0.001) continue;
      var fog = Math.exp(-(zz - zNear) / 380);
      var lift = (1 - aIn) * 22;
      var c00 = P(0, lift, zz), c10 = P(75, lift, zz), c11 = P(75, 25 + lift, zz), c01 = P(0, 25 + lift, zz);
      var al = aIn * fog;
      g.globalAlpha = al;
      g.fillStyle = 'rgba(176,206,200,.10)'; quad([c00, c10, c11, c01]); g.fill();
      // frosted label end
      var l10 = P(20, lift, zz), l11 = P(20, 25 + lift, zz);
      g.fillStyle = 'rgba(214,209,198,.62)'; quad([c00, l10, l11, c01]); g.fill();
      // the section on the glass
      if (macro && fog > 0.08) {
        var t0 = P(31, 22 + lift, zz), t1 = P(58, 22 + lift, zz), t2 = P(31, 3 + lift, zz);
        g.save();
        g.globalAlpha = al * 0.92;
        g.setTransform((t1[0] - t0[0]) / macro.width, (t1[1] - t0[1]) / macro.width, (t2[0] - t0[0]) / macro.height, (t2[1] - t0[1]) / macro.height, t0[0], t0[1]);
        g.drawImage(macro, 0, 0);
        g.restore();
        g.globalAlpha = al;
      }
      // edges catch the light
      g.lineWidth = lw;
      g.strokeStyle = 'rgba(232,246,242,.75)';
      g.beginPath(); g.moveTo(c01[0], c01[1]); g.lineTo(c11[0], c11[1]); g.stroke();
      g.strokeStyle = 'rgba(160,212,198,.42)';
      g.beginPath(); g.moveTo(c00[0], c00[1]); g.lineTo(c01[0], c01[1]); g.stroke();
      g.beginPath(); g.moveTo(c10[0], c10[1]); g.lineTo(c11[0], c11[1]); g.stroke();
    }
    g.globalAlpha = 1;
    // fade toward the copy side so the type keeps a clean ground
    if (!mob) {
      var sh = g.createLinearGradient(0, 0, W * 0.5, 0);
      sh.addColorStop(0, 'rgba(12,16,17,.9)'); sh.addColorStop(1, 'rgba(12,16,17,0)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = sh; g.fillRect(0, 0, W * 0.5, H);
      g.globalCompositeOperation = 'source-over';
    } else {
      var sv = g.createLinearGradient(0, 0, 0, H * 0.5);
      sv.addColorStop(0, 'rgba(12,16,17,1)'); sv.addColorStop(0.75, 'rgba(12,16,17,.6)'); sv.addColorStop(1, 'rgba(12,16,17,0)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = sv; g.fillRect(0, 0, W, H * 0.5);
      g.globalCompositeOperation = 'source-over';
    }
  }

  // =================================================================== PEAK
  var peak = {
    act: actFor('.ff-peak'),
    scope: $('.ff-scope'), field: $('.ff-scope__field'), rim: $('.ff-scope__rim'),
    leaders: $('.ff-scope__leaders'), knob: $('.ff-knob'), dial: $('.ff-knob__dial'),
    tags: $$('.ff-tag'),
    D: 0, dpr: 1, key: '', hiStale: false, blur: -1, mix: -1, srcKey: '',
    defocus: 0, target: 0, manual: 0, lastMove: -1e9, labelled: false
  };
  var MAGS = [4, 10, 40];
  var ease = function (x) { return smooth(x); };
  function magAt(p) {
    if (p < 0.10) return 4;
    if (p < 0.38) return 4 * Math.pow(2.5, ease((p - 0.10) / 0.28));
    if (p < 0.46) return 10;
    if (p < 0.72) return 10 * Math.pow(4, ease((p - 0.46) / 0.26));
    return 40;
  }
  function centerAt(m) {
    if (!target) return [0, 0];
    var s = Math.pow(clamp01(Math.log(m / 4) / Math.log(10)), 0.85);
    return [lerp(C4[0], target.center[0], s), lerp(C4[1], target.center[1], s)];
  }
  // reduced motion: three still frames that crossfade at the stops
  function stillsAt(p) {
    if (p < 0.30) return [0, 0, 0];
    if (p < 0.38) return [0, 1, smooth((p - 0.30) / 0.08)];
    if (p < 0.62) return [1, 1, 0];
    if (p < 0.70) return [1, 2, smooth((p - 0.62) / 0.08)];
    return [2, 2, 0];
  }

  // rim: a log scale from 4x to 40x on the upper arc
  var RIM_R = 446, ANG0 = -152, ANG1 = -28;
  function magAngle(m) { return ANG0 + (ANG1 - ANG0) * Math.log(m / 4) / Math.log(10); }
  (function buildRim() {
    var NS = 'http://www.w3.org/2000/svg';
    var h = '<defs><linearGradient id="ffBezel" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#3b4547"/><stop offset=".35" stop-color="#1a2022"/><stop offset=".7" stop-color="#0e1213"/><stop offset="1" stop-color="#2a3234"/></linearGradient></defs>';
    h += '<circle cx="500" cy="500" r="415" fill="none" stroke="url(#ffBezel)" stroke-width="26"/>';
    h += '<circle cx="500" cy="500" r="428.5" fill="none" stroke="rgba(238,231,218,.16)" stroke-width="1"/>';
    h += '<circle cx="500" cy="500" r="402" fill="none" stroke="rgba(0,0,0,.7)" stroke-width="2"/>';
    var ticks = [4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30, 35, 40];
    ticks.forEach(function (m) {
      var a = magAngle(m) * Math.PI / 180, major = m === 4 || m === 10 || m === 40;
      var r0 = RIM_R, r1 = RIM_R + (major ? 22 : 11);
      h += '<line x1="' + (500 + Math.cos(a) * r0).toFixed(1) + '" y1="' + (500 + Math.sin(a) * r0).toFixed(1) +
        '" x2="' + (500 + Math.cos(a) * r1).toFixed(1) + '" y2="' + (500 + Math.sin(a) * r1).toFixed(1) +
        '" stroke="rgba(238,231,218,' + (major ? '.7' : '.32') + ')" stroke-width="' + (major ? 2 : 1.3) + '"/>';
    });
    MAGS.forEach(function (m, i) {
      var a = magAngle(m) * Math.PI / 180, r = RIM_R + 50;
      h += '<text class="ff-rim__mag" data-i="' + i + '" x="' + (500 + Math.cos(a) * r).toFixed(1) + '" y="' + (500 + Math.sin(a) * r + 9).toFixed(1) +
        '" text-anchor="middle" fill="#A29E94" font-family="Geist, system-ui, sans-serif" font-size="27" font-weight="500" letter-spacing="1">' + m + '×</text>';
    });
    h += '<g class="ff-rim__needle"><path d="M0 -6 L13 0 L0 6 Z" fill="#E5553B"/></g>';
    peak.rim.innerHTML = h;
    peak.needle = peak.rim.querySelector('.ff-rim__needle');
    peak.magText = $$('.ff-rim__mag', peak.rim);
    // knob: knurled dial
    var k = '<circle cx="50" cy="50" r="43" fill="#161C1E" stroke="rgba(238,231,218,.22)" stroke-width="1.2"/>';
    for (var i = 0; i < 40; i++) {
      var a = i / 40 * Math.PI * 2;
      k += '<line x1="' + (50 + Math.cos(a) * 37).toFixed(2) + '" y1="' + (50 + Math.sin(a) * 37).toFixed(2) + '" x2="' + (50 + Math.cos(a) * 43).toFixed(2) + '" y2="' + (50 + Math.sin(a) * 43).toFixed(2) + '" stroke="rgba(238,231,218,.34)" stroke-width="1"/>';
    }
    k += '<circle cx="50" cy="50" r="31" fill="url(#ffKnob)" stroke="rgba(0,0,0,.6)"/>';
    k += '<circle cx="50" cy="50" r="31" fill="none" stroke="rgba(238,231,218,.14)" stroke-width="1" stroke-dasharray="40 160" transform="rotate(200 50 50)"/>';
    k += '<line x1="50" y1="24" x2="50" y2="36" stroke="#EEE7DA" stroke-width="2.6" stroke-linecap="round"/>';
    peak.dial.innerHTML = k;
    var defs = document.createElementNS(NS, 'defs');
    defs.innerHTML = '<radialGradient id="ffKnob" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#2c3638"/><stop offset="1" stop-color="#0f1415"/></radialGradient>';
    peak.knob.querySelector('svg').insertBefore(defs, peak.dial);
  })();

  // leader lines and rings for the three labels
  var LABELS = [
    { key: 't1', ring: 10, dir: [0.82, -0.58] },
    { key: 't2', ring: 13, dir: [-0.9, 0.42] },
    { key: 'mac', ring: 20, dir: [0.55, 0.84] }
  ];
  (function buildLeaders() {
    var h = '';
    LABELS.forEach(function (L) {
      h += '<g data-k="' + L.key + '"><circle class="ld-ring-under" r="1"/><circle class="ld-ring" r="1"/>' +
        '<line class="ld ld-under" pathLength="200"/><line class="ld ld-line" pathLength="200"/></g>';
    });
    peak.leaders.innerHTML = h;
  })();

  function layoutScope() {
    var r = peak.field.getBoundingClientRect();
    peak.D = r.width;
    var cap = Math.min(devicePixelRatio || 1, 2);
    var maxPx = T && T.software && !/[?&]hq\b/.test(location.search) ? 640 : 1500;
    if (peak.D * cap > maxPx) cap = maxPx / peak.D;
    peak.dpr = cap;
    if (T) {
      if (T.resize(peak.D * cap, peak.D * cap)) { peak.key = ''; peak.blur = -1; peak.stills = false; }
    }
    peak.leaders.setAttribute('viewBox', '0 0 ' + peak.D.toFixed(1) + ' ' + peak.D.toFixed(1));
    placeLabels();
  }

  function placeLabels() {
    if (!target || !target.anchors) { peak.tags.forEach(function (t) { t.style.display = 'none'; }); return; }
    var D = peak.D, c = target.center, s = D / FOV(40), mob = smallMQ.matches;
    LABELS.forEach(function (L, i) {
      var A = target.anchors[L.key];
      var ax = D / 2 + (A[0] - c[0]) * s, ay = D / 2 + (A[1] - c[1]) * s;
      var vx = ax - D / 2, vy = ay - D / 2, vl = Math.hypot(vx, vy);
      var dx = vl > D * 0.12 ? vx / vl : L.dir[0], dy = vl > D * 0.12 ? vy / vl : L.dir[1];
      var ring = L.ring * s;
      var tag = peak.tags[i];
      var tw = tag.offsetWidth, th = tag.offsetHeight;
      var dist = D * (mob ? 0.13 : 0.15);
      var tx = ax + dx * (ring + dist), ty = ay + dy * (ring + dist);
      // keep the tag inside the field
      var rr = Math.hypot(tx - D / 2, ty - D / 2), lim = D * 0.47 - Math.max(tw, th) * 0.5;
      if (rr > lim) { tx = D / 2 + (tx - D / 2) * lim / rr; ty = D / 2 + (ty - D / 2) * lim / rr; }
      var left = clamp(tx - tw / 2, D * 0.04, D * 0.96 - tw), top = clamp(ty - th / 2, D * 0.05, D * 0.95 - th);
      tag.style.setProperty('--tx', left.toFixed(1) + 'px');
      tag.style.setProperty('--ty', top.toFixed(1) + 'px');
      // leader from the ring to the nearest point of the tag box
      var ex = clamp(ax, left, left + tw), ey = clamp(ay, top, top + th);
      var lx = ex - ax, ly = ey - ay, ll = Math.hypot(lx, ly) || 1;
      var sx = ax + lx / ll * (ring + 2), sy = ay + ly / ll * (ring + 2);
      var g = peak.leaders.querySelector('[data-k="' + L.key + '"]');
      g.querySelectorAll('circle').forEach(function (ci) { ci.setAttribute('cx', ax.toFixed(1)); ci.setAttribute('cy', ay.toFixed(1)); ci.setAttribute('r', ring.toFixed(1)); });
      g.querySelectorAll('line').forEach(function (ln) { ln.setAttribute('x1', sx.toFixed(1)); ln.setAttribute('y1', sy.toFixed(1)); ln.setAttribute('x2', ex.toFixed(1)); ln.setAttribute('y2', ey.toFixed(1)); });
    });
  }

  // scroll velocity drives the defocus; a still hand lets it settle
  var lastY = scrollY, lastScrollT = performance.now();
  addEventListener('scroll', function () {
    var now = performance.now(), y = scrollY;
    var dy = Math.abs(y - lastY), dt = Math.max(now - lastScrollT, 8);
    var teleport = dy > vh * 0.45 && dt > 120;
    if (!teleport && dy > 0) {
      var v = dy / dt;
      peak.target = Math.max(peak.target, clamp(v / 1.3, 0.3, 1));
      peak.lastMove = now;
      if (peak.manual !== 0) { peak.manual = 0; syncKnob(); }
    }
    lastY = y; lastScrollT = now;
  }, { passive: true });

  function syncKnob() {
    var m = Math.round(peak.manual);
    peak.knob.setAttribute('aria-valuenow', String(m));
    peak.knob.setAttribute('aria-valuetext', m === 0 ? 'In focus' : (Math.abs(m) <= 2 ? 'Nearly in focus' : 'Out of focus'));
  }
  peak.knob.addEventListener('keydown', function (e) {
    var d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 3, PageDown: -3 }[e.key];
    if (e.key === 'Home') { peak.manual = 0; }
    else if (e.key === 'End') { peak.manual = 10; }
    else if (d) { peak.manual = clamp(Math.round(peak.manual) + d, -10, 10); }
    else return;
    e.preventDefault();
    syncKnob();
  });
  peak.knob.addEventListener('focus', function () {
    var a = peak.act; if (!a) return;
    var p = pinnedP(a);
    if (p < 0.72) scrollTo({ top: Math.round(a.top + (a.height - vh) * 0.86), behavior: 'instant' });
  });
  (function drag() {
    var y0 = null, m0 = 0;
    peak.knob.addEventListener('pointerdown', function (e) { y0 = e.clientY; m0 = peak.manual; try { peak.knob.setPointerCapture(e.pointerId); } catch (_) {} });
    addEventListener('pointermove', function (e) {
      if (y0 === null) return;
      peak.manual = clamp(m0 + (y0 - e.clientY) / 14, -10, 10);
      syncKnob();
    });
    addEventListener('pointerup', function () { if (y0 !== null) { y0 = null; peak.manual = Math.round(peak.manual); syncKnob(); } });
  })();

  function peakFrame(now, dt) {
    var a = peak.act; if (!a || !onScreen(a)) return;
    if (!peak.D) layoutScope();
    var p = pinnedP(a);
    var mag;
    // focus: rises fast with the hand, settles once the hand has been still
    if (now - peak.lastMove > 260) peak.target = 0;
    var tau = peak.target > peak.defocus ? 70 : 190;
    peak.defocus += (peak.target - peak.defocus) * (1 - Math.exp(-dt / tau));
    if (peak.defocus < 0.004 && peak.target === 0) peak.defocus = 0;
    var df = reduce ? 0 : peak.defocus;
    var blurCss = df * 15 + Math.abs(peak.manual) * 1.7;
    var Dpx = peak.D * peak.dpr;

    if (reduce) {
      peak.field.style.opacity = smooth(p / 0.1).toFixed(3);
      var st = stillsAt(p);
      mag = MAGS[st[2] > 0.5 ? st[1] : st[0]];
      if (T) {
        if (!peak.stills) {
          MAGS.forEach(function (m, i) { T.renderStill(i, centerAt(m), FOV(m) / Dpx); });
          peak.stills = true; peak.blur = -1;
        }
        var sk = st.join(',') + '|' + blurCss.toFixed(2);
        if (sk !== peak.srcKey) { T.composite(blurCss * peak.dpr, st[0], st[1], st[2], 0, 1); peak.srcKey = sk; }
      }
    } else {
      mag = magAt(p);
      if (T) {
        var key = mag.toFixed(3) + '|' + Dpx.toFixed(0);
        var low = df > 0.3;
        var dirty = false;
        if (key !== peak.key) {
          T.renderLive(centerAt(mag), FOV(mag) / Dpx, low);
          peak.key = key; peak.hiStale = low; dirty = true;
        } else if (peak.hiStale && !low) {
          T.renderLive(centerAt(mag), FOV(mag) / Dpx, false);
          peak.hiStale = false; dirty = true;
        }
        if (dirty || Math.abs(blurCss - peak.blur) > 0.02) {
          T.composite(blurCss * peak.dpr, null, null, 0, 0, 1 + 0.014 * df);
          peak.blur = blurCss;
        }
      }
    }

    // rim needle and the lit stop
    var ang = magAngle(mag) * Math.PI / 180;
    peak.needle.setAttribute('transform', 'translate(' + (500 + Math.cos(ang) * (RIM_R - 16)).toFixed(1) + ' ' + (500 + Math.sin(ang) * (RIM_R - 16)).toFixed(1) + ') rotate(' + (magAngle(mag) + 180).toFixed(1) + ')');
    peak.magText.forEach(function (t, i) {
      var on = Math.abs(Math.log(mag / MAGS[i])) < 0.08;
      t.setAttribute('fill', on ? '#EEE7DA' : '#A29E94');
    });
    // the fine-focus knob turns with the blur
    var rot = -df * 150 + peak.manual * 16 + p * 200;
    peak.dial.setAttribute('transform', 'rotate(' + rot.toFixed(1) + ' 50 50)');

    var sharp = mag > 38 && blurCss < 1.2 && (reduce || p > 0.72);
    if (sharp !== peak.labelled) {
      peak.labelled = sharp;
      peak.scope.classList.toggle('is-labelled', sharp);
    }
    peak.scope.setAttribute('data-sc-verify-state', mag.toFixed(1) + (sharp ? ':L' : ''));
  }

  // ================================================================== RANGE
  var range = { act: actFor('.ff-range'), rail: $('.ff-rail'), row1: $('.ff-row--organ'), row2: $('.ff-row--science'), cards1: [], cards2: [] };
  range.cards1 = $$('.ff-card', range.row1);
  range.cards2 = $$('.ff-card', range.row2);
  function rangeFrame() {
    var a = range.act; if (!a || !onScreen(a) || reduce) return;
    var p = pinnedP(a);
    var g = parseFloat(getComputedStyle(range.rail).paddingLeft) || 0;
    // Travel comes from row one's own box: a transform on row two must never
    // feed back into the rail's scrollWidth, which the engine reads each frame.
    var w1 = range.row1.offsetWidth, w2 = range.row2.offsetWidth;
    var ex = 1 + (parseFloat(range.rail.getAttribute('data-sc-pan')) || 0);
    var T = Math.max(0, w1 + 2 * g - vw) * ex;
    var T2 = Math.max(0, w2 + 2 * g - vw) * ex;
    var Tr = -T * p;
    // the sciences run beneath at their own, slower pace and land with row one
    var X2 = clamp((T - T2) * p, 0, Math.max(0, w1 - w2));
    var L2 = g + Tr + X2;
    range.row2.style.transform = 'translate3d(' + X2.toFixed(1) + 'px,0,0)';
    // cards settle as they arrive from the right edge
    range.cards1.forEach(function (c) {
      var x = c.offsetLeft - range.row1.offsetLeft + g + Tr;
      c.style.setProperty('--settle', (0.55 + 0.45 * smooth((vw - x) / (vw * 0.28))).toFixed(3));
    });
    range.cards2.forEach(function (c) {
      var x = c.offsetLeft - range.row2.offsetLeft + L2;
      c.style.setProperty('--settle', (0.55 + 0.45 * smooth((vw - x) / (vw * 0.28))).toFixed(3));
    });
  }

  // =================================================================== LOOP
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(now - last, 100); last = now;
    heroFrame(now);
    motesFrame(now, dt);
    drawerFrame();
    peakFrame(now, dt);
    rangeFrame();
    requestAnimationFrame(frame);
  }
  addEventListener('resize', function () {
    vh = innerHeight; vw = innerWidth;
    peak.D = 0; drawer.key = ''; motes.drawnStatic = false;
  }, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { peak.D = 0; });

  // Focus that lands on a control whose cue has already faded (shift-tabbing
  // back up into the hero from the end of the page, say) scrolls the act to
  // where that cue is fully present.
  addEventListener('focusin', function (e) {
    var el = e.target, cue = el && el.closest && el.closest('[data-sc-cue]');
    var act = cue && cue.closest('[data-sc-act]');
    if (!act || ['pin', 'pan', 'scrub'].indexOf(act.getAttribute('data-sc-act')) < 0) return;
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      if (document.activeElement !== el || parseFloat(getComputedStyle(cue).opacity) >= 0.85) return;
      var v = (cue.getAttribute('data-sc-cue') || '0 1').split(/\s+/).map(parseFloat);
      var from = v[0] || 0, to = v.length > 1 ? v[1] : 1, rin = v[2] || 0, rout = v[3] || 0;
      var pp = clamp((from + rin + (to - rout)) / 2, 0, 1);
      if (to >= 1 && rout > 0) pp = Math.min(pp, Math.max(from + rin, 0.02));
      var top = act.getBoundingClientRect().top + scrollY;
      scrollTo({ top: Math.round(top + (act.offsetHeight - innerHeight) * pp), behavior: 'instant' });
    }); });
  });
  requestAnimationFrame(frame);
})();
