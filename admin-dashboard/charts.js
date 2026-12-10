/* Hand-built SVG charts for the owner console. No library, no innerHTML:
   every label is set with textContent. Each chart has a title that states the
   finding, a hover and keyboard read-out (arrow keys), a table view, and calm
   loading, empty and error states. Long series are bucketed to the pixels
   available, so 0, 1 or 10,000 points all render. */
(() => {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const t = text => (window.Step1AdminI18n ? window.Step1AdminI18n.t(text) : text);
  const locale = () => (document.documentElement.lang === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB');
  let uid = 0;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function svg(tag, attrs, parent) {
    const node = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value !== undefined && value !== null) node.setAttribute(key, String(value));
    }
    if (parent) parent.append(node);
    return node;
  }
  function number(value, options) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
    return new Intl.NumberFormat(locale(), options).format(Number(value));
  }
  function compact(value) {
    return Math.abs(value) >= 10000 ? number(value, { notation: 'compact', maximumFractionDigits: 1 }) : number(value, { maximumFractionDigits: 1 });
  }
  function shortDate(value) {
    const date = new Date(`${value}T12:00:00`);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).format(date);
  }
  function niceMax(max) {
    if (!(max > 0)) return 4;
    const exp = Math.pow(10, Math.floor(Math.log10(max)));
    for (const step of [1, 2, 2.5, 5, 10]) {
      if (step * exp >= max) return step * exp;
    }
    return 10 * exp;
  }
  function ticks(max) {
    const top = niceMax(max);
    // Whole-number steps for counts: 5 gets 0-5 in ones, 25 gets fives.
    const lead = top / Math.pow(10, Math.floor(Math.log10(top)));
    const count = top <= 5 && Number.isInteger(top) ? top : lead === 2 ? 4 : 5;
    return Array.from({ length: count + 1 }, (_, i) => (top / count) * i);
  }
  function css(name, fallback) {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return value || fallback;
  }
  /** '#rgb', '#rrggbb' or 'rgb(r g b)' / 'rgb(r, g, b)' to [r, g, b]. */
  function rgb(value) {
    const v = String(value).trim();
    if (v[0] === '#') {
      const h = v.length === 4 ? [...v.slice(1)].map(x => x + x).join('') : v.slice(1, 7);
      return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) || 0);
    }
    const parts = v.match(/[\d.]+/g) || [];
    return [0, 1, 2].map(i => Math.round(Number(parts[i]) || 0));
  }
  function mix(a, b, share) {
    return a.map((x, i) => Math.round(x * share + b[i] * (1 - share)));
  }
  function luminance(c) {
    const [r, g, b] = c.map(x => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  }
  /** Show every Nth axis label so the widest one fits (Arabic month names are long). */
  function labelEvery(n, plotW, labels) {
    const longest = labels.reduce((w, label) => Math.max(w, String(label).length), 0);
    const room = Math.max(90, longest * 6.4 + 20);
    return Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / room))));
  }
  const seriesColor = i => `var(--chart-${(i % 4) + 1})`;

  /** Groups consecutive points so a series never has more points than fit. */
  function bucket(labels, series, maxPoints, mode) {
    const n = labels.length;
    if (n <= maxPoints || maxPoints < 2) return { labels: labels.map(l => [l, l]), series };
    const size = Math.ceil(n / maxPoints);
    const outLabels = [];
    const outSeries = series.map(s => ({ ...s, values: [] }));
    for (let start = 0; start < n; start += size) {
      const end = Math.min(n, start + size);
      outLabels.push([labels[start], labels[end - 1]]);
      series.forEach((s, k) => {
        let sum = 0;
        for (let i = start; i < end; i++) sum += Number(s.values[i]) || 0;
        outSeries[k].values.push(mode === 'mean' ? sum / (end - start) : sum);
      });
    }
    return { labels: outLabels, series: outSeries };
  }
  const labelText = (pair, format) => {
    const f = format || shortDate;
    return pair[0] === pair[1] ? f(pair[0]) : `${f(pair[0])} – ${f(pair[1])}`;
  };

  // ---- Frame: title, legend, plot, read-out, table view ---------------------
  function frame(host, opts) {
    // Keep the space the last drawing took, so a loading or error state that
    // replaces a chart does not collapse the page under the reader.
    const previous = host.querySelector('.chart-plot')?.offsetHeight || 0;
    host.replaceChildren();
    const id = `chart-${++uid}`;
    const root = el('figure', 'chart');
    root.style.margin = '0';
    const head = el('div', 'chart-head');
    const words = el('div');
    // Charts sit directly under the page's h1 unless they live inside a
    // titled panel (the person view passes level 3).
    const title = el(opts.level === 3 ? 'h3' : 'h2', null, opts.title || '');
    title.id = `${id}-title`;
    words.append(title);
    if (opts.subtitle) words.append(el('p', null, opts.subtitle));
    head.append(words);
    const toggle = el('button', 'btn btn--small btn--ghost', t('Table'));
    toggle.type = 'button';
    toggle.setAttribute('aria-pressed', 'false');
    toggle.setAttribute('aria-controls', `${id}-table`);
    head.append(toggle);
    root.append(head);
    if (opts.legend && opts.legend.length > 1) {
      const legend = el('div', 'chart-legend');
      opts.legend.forEach(item => {
        const span = el('span');
        const key = el('i', item.kind === 'line' ? 'line' : '');
        key.style.background = item.color;
        span.append(key, document.createTextNode(item.name));
        legend.append(span);
      });
      root.append(legend);
    }
    const plot = el('div', 'chart-plot');
    plot.tabIndex = 0;
    plot.setAttribute('role', 'group');
    plot.setAttribute('aria-roledescription', t('chart'));
    plot.setAttribute('aria-labelledby', title.id);
    if (opts.summary) plot.setAttribute('aria-description', opts.summary);
    const live = el('p', 'visually-hidden');
    live.setAttribute('aria-live', 'polite');
    const tip = el('div', 'chart-tip');
    tip.hidden = true;
    const tableBox = el('div', 'chart-table');
    tableBox.id = `${id}-table`;
    tableBox.hidden = true;
    root.append(plot, live, tableBox);
    plot.append(tip);
    toggle.addEventListener('click', () => {
      const showTable = toggle.getAttribute('aria-pressed') !== 'true';
      toggle.setAttribute('aria-pressed', String(showTable));
      toggle.textContent = showTable ? t('Chart') : t('Table');
      tableBox.hidden = !showTable;
      plot.hidden = showTable;
    });
    if (opts.table) tableBox.append(dataTable(opts.table));
    else toggle.hidden = true;
    host.append(root);
    return { root, plot, tip, live, previous, width: () => Math.max(240, plot.clientWidth || host.clientWidth - 40 || 560) };
  }

  function dataTable({ columns, rows }) {
    const table = el('table', 'data');
    const head = el('thead');
    const tr = el('tr');
    columns.forEach((c, i) => {
      const th = el('th', i > 0 ? 'num' : null, c);
      th.scope = 'col';
      tr.append(th);
    });
    head.append(tr);
    const body = el('tbody');
    rows.forEach(r => {
      const row = el('tr');
      r.forEach((value, i) => {
        const cell = el(i === 0 ? 'th' : 'td', i > 0 ? 'num' : null, typeof value === 'number' ? number(value) : value ?? '—');
        if (i === 0) cell.scope = 'row';
        row.append(cell);
      });
      body.append(row);
    });
    if (!rows.length) {
      const row = el('tr', 'empty');
      const cell = el('td', null, t('No data yet'));
      cell.colSpan = columns.length;
      row.append(cell);
      body.append(row);
    }
    table.append(head, body);
    return table;
  }

  /** Keyboard and pointer read-out over indexed marks. */
  function readout(f, count, describe, onIndex, orientation) {
    let index = -1;
    const show = (i, anchor) => {
      if (i < 0 || i >= count) return;
      index = i;
      const info = describe(i);
      f.tip.replaceChildren(el('b', null, info.label));
      info.rows.forEach(r => {
        const row = el('div', 'row');
        const key = el('i');
        key.style.background = r.color || 'var(--c-ink-3)';
        row.append(key, el('strong', null, r.value), el('span', null, r.name));
        f.tip.append(row);
      });
      f.tip.hidden = false;
      const box = f.plot.getBoundingClientRect();
      const tipWidth = f.tip.offsetWidth || 160;
      const x = Math.min(Math.max(8, anchor.x + 14), box.width - tipWidth - 4);
      f.tip.style.left = `${x}px`;
      f.tip.style.top = `${Math.max(0, anchor.y - 10)}px`;
      f.live.textContent = `${info.label}: ${info.rows.map(r => `${r.name} ${r.value}`).join(', ')}`;
      onIndex(i);
    };
    const hide = () => { f.tip.hidden = true; index = -1; onIndex(-1); };
    f.plot.addEventListener('keydown', event => {
      const next = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      const rtl = document.documentElement.dir === 'rtl' && orientation !== 'vertical';
      if (next !== undefined) {
        event.preventDefault();
        const step = rtl && (event.key === 'ArrowLeft' || event.key === 'ArrowRight') ? -next : next;
        const i = index < 0 ? (step > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, index + step));
        show(i, f.anchor(i));
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        const i = event.key === 'Home' ? 0 : count - 1;
        show(i, f.anchor(i));
      } else if (event.key === 'Escape') hide();
    });
    f.plot.addEventListener('blur', hide);
    f.plot.addEventListener('pointerleave', hide);
    // A finger that turns into a page scroll cancels the pointer: drop the read-out.
    f.plot.addEventListener('pointercancel', hide);
    return { show, hide };
  }

  // ---- States ---------------------------------------------------------------
  function message(host, opts, text, tone, retry) {
    const f = frame(host, { title: opts.title, subtitle: opts.subtitle, level: opts.level });
    f.plot.removeAttribute('tabindex');
    const box = el('div', 'chart-msg');
    if (tone) box.dataset.tone = tone;
    if (!tone || tone === 'loading') box.append(el('span', 'baseline'));
    box.append(el('span', null, text));
    if (retry) {
      const button = el('button', 'btn btn--small', t('Retry'));
      button.type = 'button';
      button.addEventListener('click', retry);
      box.append(button);
    }
    const reserve = Math.max(f.previous, Number(opts.reserve) || 0);
    if (reserve) box.style.minHeight = `${reserve}px`;
    f.plot.append(box);
    return f;
  }
  const loading = (host, opts) => message(host, opts, t('Loading…'), 'loading');
  const empty = (host, opts, text) => message(host, opts, text || t('Nothing recorded in this range yet.'));
  const failed = (host, opts, retry) => message(host, opts, t('This report could not load.'), 'error', retry);
  function busy(host, on) {
    const root = host.querySelector('.chart');
    if (root) root.dataset.state = on ? 'refreshing' : '';
  }

  // ---- Line / area over time ------------------------------------------------
  function line(host, opts) {
    const raw = opts.labels || [];
    const series = (opts.series || []).map((s, i) => ({ color: seriesColor(i), ...s }));
    const total = series.reduce((sum, s) => sum + s.values.reduce((a, b) => a + (Number(b) || 0), 0), 0);
    if (!raw.length || (total === 0 && !opts.showZero)) return empty(host, opts, opts.emptyText);
    const legend = series.map(s => ({ name: s.name, color: s.color, kind: 'line' }));
    const table = { columns: [t('Day'), ...series.map(s => s.name)], rows: raw.map((label, i) => [shortDate(label), ...series.map(s => Number(s.values[i]) || 0)]) };
    const f = frame(host, { ...opts, legend, table });
    const width = f.width();
    const height = opts.height || 220;
    const data = bucket(raw, series, Math.floor((width - 60) / 4), opts.bucketMode || 'sum');
    const n = data.labels.length;
    const max = Math.max(0, ...data.series.flatMap(s => s.values));
    const yTicks = ticks(max);
    const top = yTicks[yTicks.length - 1] || 1;
    const m = { l: 8 + String(compact(top)).length * 7, r: 14, t: 10, b: 26 };
    const plotW = width - m.l - m.r;
    const plotH = height - m.t - m.b;
    const x = i => m.l + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
    const y = v => m.t + plotH - (v / top) * plotH;
    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, height, 'aria-hidden': 'true', direction: 'ltr' });
    yTicks.forEach(v => {
      svg('line', { class: v === 0 ? 'axis' : 'grid', x1: m.l, x2: width - m.r, y1: Math.round(y(v)) + 0.5, y2: Math.round(y(v)) + 0.5 }, root);
      svg('text', { x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, root).textContent = compact(v);
    });
    const xLabelEvery = labelEvery(n, plotW, data.labels.map(pair => shortDate(pair[1])));
    data.labels.forEach((pair, i) => {
      if (i % xLabelEvery !== 0 && i !== n - 1) return;
      if (i !== n - 1 && n - 1 - i < xLabelEvery * 0.6) return;
      const anchor = n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
      svg('text', { x: x(i), y: height - 6, 'text-anchor': anchor }, root).textContent = shortDate(pair[1]);
    });
    data.series.forEach((s, k) => {
      const points = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
      if (opts.area && k === 0 && n > 1) {
        svg('path', { d: `M${x(0)},${y(0)}L${points.join('L')}L${x(n - 1)},${y(0)}Z`, fill: s.color, 'fill-opacity': 0.1, class: 'mark' }, root);
      }
      if (n > 1) svg('polyline', { points: points.join(' '), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', class: 'mark' }, root);
      const last = s.values[n - 1];
      svg('circle', { cx: x(n - 1), cy: y(last), r: 4, fill: s.color, class: 'dot' }, root);
    });
    if (series.length === 1) {
      const last = data.series[0].values[n - 1];
      const tx = Math.min(width - 2, x(n - 1));
      svg('text', { x: tx, y: Math.max(10, y(last) - 10), 'text-anchor': 'end', class: 'label-strong' }, root).textContent = compact(last);
    }
    const cross = svg('line', { class: 'cross', y1: m.t, y2: m.t + plotH, x1: -10, x2: -10, visibility: 'hidden' }, root);
    const hover = data.series.map(s => svg('circle', { r: 4, fill: s.color, class: 'dot', visibility: 'hidden' }, root));
    const overlay = svg('rect', { class: 'hit', x: m.l, y: 0, width: plotW, height }, root);
    f.plot.prepend(root);
    f.anchor = i => ({ x: x(i), y: Math.min(...data.series.map(s => y(s.values[i]))) });
    const r = readout(f, n, i => ({
      label: labelText(data.labels[i]),
      rows: data.series.map(s => ({ name: s.name, value: number(s.values[i], { maximumFractionDigits: 1 }), color: s.color })),
    }), i => {
      const on = i >= 0;
      cross.setAttribute('visibility', on ? 'visible' : 'hidden');
      if (on) { cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); }
      hover.forEach((dot, k) => {
        dot.setAttribute('visibility', on ? 'visible' : 'hidden');
        if (on) { dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(data.series[k].values[i])); }
      });
    });
    overlay.addEventListener('pointermove', event => {
      const box = root.getBoundingClientRect();
      const px = ((event.clientX - box.left) / box.width) * width;
      const i = n === 1 ? 0 : Math.round(((px - m.l) / plotW) * (n - 1));
      r.show(Math.min(n - 1, Math.max(0, i)), f.anchor(Math.min(n - 1, Math.max(0, i))));
    });
    return f;
  }

  // ---- Columns (one series, or stacked) ------------------------------------
  function columns(host, opts) {
    const raw = opts.labels || [];
    const series = (opts.series || [{ name: opts.name || '', values: opts.values || [] }]).map((s, i) => ({ color: seriesColor(i), ...s }));
    const total = series.reduce((sum, s) => sum + s.values.reduce((a, b) => a + (Number(b) || 0), 0), 0);
    if (!raw.length || total === 0) return empty(host, opts, opts.emptyText);
    const format = opts.labelFormat || shortDate;
    const legend = series.length > 1 ? series.map(s => ({ name: s.name, color: s.color })) : null;
    const table = { columns: [opts.labelHeading || t('Day'), ...series.map(s => s.name)], rows: raw.map((label, i) => [format(label), ...series.map(s => Number(s.values[i]) || 0)]) };
    const f = frame(host, { ...opts, legend, table });
    const width = f.width();
    const height = opts.height || 200;
    const data = bucket(raw, series, Math.max(2, Math.floor((width - 60) / 7)), 'sum');
    const n = data.labels.length;
    const sums = data.labels.map((_, i) => data.series.reduce((s, ser) => s + (Number(ser.values[i]) || 0), 0));
    const yTicks = ticks(Math.max(...sums));
    const top = yTicks[yTicks.length - 1] || 1;
    const m = { l: 8 + String(compact(top)).length * 7, r: 8, t: 14, b: 26 };
    const plotW = width - m.l - m.r;
    const plotH = height - m.t - m.b;
    const band = plotW / n;
    const barW = Math.max(2, Math.min(24, band - 2));
    const y = v => m.t + plotH - (v / top) * plotH;
    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, height, 'aria-hidden': 'true', direction: 'ltr' });
    yTicks.forEach(v => {
      svg('line', { class: v === 0 ? 'axis' : 'grid', x1: m.l, x2: width - m.r, y1: Math.round(y(v)) + 0.5, y2: Math.round(y(v)) + 0.5 }, root);
      svg('text', { x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, root).textContent = compact(v);
    });
    const groups = [];
    const g = svg('g', {}, root);
    for (let i = 0; i < n; i++) {
      const cx = m.l + band * i + band / 2;
      const col = svg('g', { class: 'mark' }, g);
      groups.push(col);
      let base = 0;
      const parts = data.series.map((s, k) => ({ v: Number(s.values[i]) || 0, color: s.color, k })).filter(p => p.v > 0);
      parts.forEach((p, j) => {
        const y0 = y(base);
        const y1 = y(base + p.v);
        const gap = j > 0 ? 2 : 0;
        const h = Math.max(1, y0 - y1 - gap);
        const r = j === parts.length - 1 ? Math.min(4, barW / 2, h) : 0;
        const left = cx - barW / 2;
        const top = y0 - gap - h;
        const d = r > 0
          ? `M${left},${y0 - gap}V${top + r}Q${left},${top} ${left + r},${top}H${left + barW - r}Q${left + barW},${top} ${left + barW},${top + r}V${y0 - gap}Z`
          : `M${left},${y0 - gap}V${top}H${left + barW}V${y0 - gap}Z`;
        svg('path', { d, fill: p.color }, col);
        base += p.v;
      });
    }
    const xLabelEvery = labelEvery(n, plotW, data.labels.map(pair => format(pair[1])));
    data.labels.forEach((pair, i) => {
      if (i % xLabelEvery !== 0 && i !== n - 1) return;
      if (i !== n - 1 && n - 1 - i < xLabelEvery * 0.6) return;
      const cx = m.l + band * i + band / 2;
      const anchor = n === 1 ? 'middle' : i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
      svg('text', { x: anchor === 'start' ? cx - barW / 2 : anchor === 'end' ? cx + barW / 2 : cx, y: height - 6, 'text-anchor': anchor }, root).textContent = format(pair[1]);
    });
    // Label the highest column only (selective direct labels).
    const peak = sums.indexOf(Math.max(...sums));
    if (peak >= 0 && sums[peak] > 0) {
      const cx = m.l + band * peak + band / 2;
      svg('text', { x: Math.min(width - 4, Math.max(m.l + 8, cx)), y: y(sums[peak]) - 5, 'text-anchor': 'middle', class: 'label-strong' }, root).textContent = compact(sums[peak]);
    }
    const overlay = svg('rect', { class: 'hit', x: m.l, y: 0, width: plotW, height }, root);
    f.plot.prepend(root);
    f.anchor = i => ({ x: m.l + band * i + band / 2, y: y(sums[i]) });
    const rd = readout(f, n, i => ({
      label: labelText(data.labels[i], format),
      rows: (data.series.length > 1 ? [...data.series].reverse() : data.series).map(s => ({ name: s.name, value: number(s.values[i]), color: s.color }))
        .concat(data.series.length > 1 ? [{ name: t('Total'), value: number(sums[i]) }] : []),
    }), i => {
      g.classList.toggle('dim', i >= 0);
      groups.forEach((col, k) => col.classList.toggle('on', k === i));
    });
    overlay.addEventListener('pointermove', event => {
      const box = root.getBoundingClientRect();
      const px = ((event.clientX - box.left) / box.width) * width;
      const i = Math.min(n - 1, Math.max(0, Math.floor((px - m.l) / band)));
      rd.show(i, f.anchor(i));
    });
    return f;
  }

  // ---- Horizontal bars (ranked categories) ---------------------------------
  function bars(host, opts) {
    const items = (opts.items || []).filter(item => Number(item.value) > 0);
    if (!items.length) return empty(host, opts, opts.emptyText);
    const table = { columns: [opts.labelHeading || t('Item'), ...(opts.columns || [opts.valueName || t('Value')])], rows: items.map(item => [item.label, ...(item.cells || [Number(item.value)])]) };
    const f = frame(host, { ...opts, table });
    const width = f.width();
    const rowH = opts.rowH || 34;
    const labelW = Math.min(150, Math.max(...items.map(item => item.label.length)) * 7 + 12);
    // Room for the longest value label ("2,210 · 100%"), so it never runs past the plot.
    const valueW = Math.max(44, Math.max(...items.map(item => String(item.display || compact(item.value)).length)) * 6.6 + 12);
    const height = items.length * rowH + 4;
    const max = Math.max(...items.map(item => Number(item.value)));
    const plotW = width - labelW - valueW;
    const rtl = document.documentElement.dir === 'rtl';
    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, height, 'aria-hidden': 'true' });
    const g = svg('g', {}, root);
    const marks = [];
    items.forEach((item, i) => {
      const yTop = i * rowH;
      const w = Math.max(2, (Number(item.value) / max) * plotW);
      const row = svg('g', { class: 'mark' }, g);
      marks.push(row);
      const labelX = rtl ? width : 0;
      svg('text', { x: labelX, y: yTop + rowH / 2 + 4, 'text-anchor': rtl ? 'end' : 'start', class: 'label-strong' }, row).textContent = item.label;
      const bx = rtl ? width - labelW - w : labelW;
      const r = Math.min(4, w / 2);
      const top = yTop + rowH / 2 - 6;
      const d = rtl
        ? `M${bx + w},${top}V${top + 12}H${bx + r}Q${bx},${top + 12} ${bx},${top + 12 - r}V${top + r}Q${bx},${top} ${bx + r},${top}Z`
        : `M${bx},${top}H${bx + w - r}Q${bx + w},${top} ${bx + w},${top + r}V${top + 12 - r}Q${bx + w},${top + 12} ${bx + w - r},${top + 12}H${bx}Z`;
      svg('path', { d, fill: item.color || seriesColor(0) }, row);
      const vx = rtl ? bx - 6 : bx + w + 6;
      svg('text', { x: vx, y: yTop + rowH / 2 + 4, 'text-anchor': rtl ? 'end' : 'start' }, row).textContent = item.display || compact(item.value);
    });
    const overlay = svg('rect', { class: 'hit', x: 0, y: 0, width, height }, root);
    f.plot.prepend(root);
    f.anchor = i => ({ x: labelW + 20, y: i * rowH + rowH });
    const rd = readout(f, items.length, i => ({ label: items[i].label, rows: items[i].read || [{ name: opts.valueName || t('Value'), value: number(items[i].value), color: items[i].color || seriesColor(0) }] }), i => {
      g.classList.toggle('dim', i >= 0);
      marks.forEach((mark, k) => mark.classList.toggle('on', k === i));
    }, 'vertical');
    overlay.addEventListener('pointermove', event => {
      const box = root.getBoundingClientRect();
      const i = Math.min(items.length - 1, Math.max(0, Math.floor(((event.clientY - box.top) / box.height) * items.length)));
      rd.show(i, f.anchor(i));
    });
    return f;
  }

  // ---- Stacked horizontal bars (parts of each row) -------------------------
  function stacked(host, opts) {
    const rows = (opts.rows || []).filter(row => row.parts.some(p => p.value > 0));
    if (!rows.length) return empty(host, opts, opts.emptyText);
    const keys = opts.keys.map((key, i) => ({ color: key.color || seriesColor(i), ...key }));
    const legend = keys.map(k => ({ name: k.name, color: k.color }));
    const table = { columns: [opts.labelHeading || t('Kind'), ...keys.map(k => k.name), t('Total')], rows: rows.map(row => [row.label, ...keys.map(k => row.parts.find(p => p.key === k.key)?.value || 0), row.parts.reduce((s, p) => s + p.value, 0)]) };
    const f = frame(host, { ...opts, legend, table });
    const width = f.width();
    const rowH = 44;
    const labelW = Math.min(130, Math.max(...rows.map(r => r.label.length)) * 7 + 12);
    const valueW = 44;
    const plotW = width - labelW - valueW;
    const height = rows.length * rowH;
    const max = Math.max(...rows.map(row => row.parts.reduce((s, p) => s + p.value, 0)));
    const rtl = document.documentElement.dir === 'rtl';
    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, height, 'aria-hidden': 'true' });
    const g = svg('g', {}, root);
    const marks = [];
    rows.forEach((row, i) => {
      const mid = i * rowH + rowH / 2;
      const group = svg('g', { class: 'mark' }, g);
      marks.push(group);
      svg('text', { x: rtl ? width : 0, y: mid + 4, 'text-anchor': rtl ? 'end' : 'start', class: 'label-strong' }, group).textContent = row.label;
      let offset = 0;
      const sum = row.parts.reduce((s, p) => s + p.value, 0);
      keys.forEach(key => {
        const value = row.parts.find(p => p.key === key.key)?.value || 0;
        if (!value) return;
        const w = Math.max(2, (value / max) * plotW - 2);
        const x0 = rtl ? width - labelW - offset - w : labelW + offset;
        svg('rect', { x: x0, y: mid - 8, width: w, height: 16, rx: 3, fill: key.color }, group);
        offset += w + 2;
      });
      svg('text', { x: rtl ? width - labelW - offset - 6 : labelW + offset + 4, y: mid + 4, 'text-anchor': rtl ? 'end' : 'start' }, group).textContent = compact(sum);
    });
    const overlay = svg('rect', { class: 'hit', x: 0, y: 0, width, height }, root);
    f.plot.prepend(root);
    f.anchor = i => ({ x: labelW + 20, y: i * rowH + rowH - 4 });
    const rd = readout(f, rows.length, i => ({
      label: rows[i].label,
      rows: keys.map(k => ({ name: k.name, value: number(rows[i].parts.find(p => p.key === k.key)?.value || 0), color: k.color })),
    }), i => {
      g.classList.toggle('dim', i >= 0);
      marks.forEach((mark, k) => mark.classList.toggle('on', k === i));
    }, 'vertical');
    overlay.addEventListener('pointermove', event => {
      const box = root.getBoundingClientRect();
      const i = Math.min(rows.length - 1, Math.max(0, Math.floor(((event.clientY - box.top) / box.height) * rows.length)));
      rd.show(i, f.anchor(i));
    });
    return f;
  }

  // ---- Funnel --------------------------------------------------------------
  function funnel(host, opts) {
    const stages = opts.stages || [];
    const first = Number(stages[0]?.value) || 0;
    if (!first) return empty(host, opts, opts.emptyText);
    const pct = (a, b) => (b > 0 ? `${number((a / b) * 100, { maximumFractionDigits: 0 })}%` : '—');
    const items = stages.map((stage, i) => {
      const value = Number(stage.value) || 0;
      const base = Number(stage.base ?? (i > 0 ? stages[i - 1].value : value)) || 0;
      return {
        label: stage.label,
        value: Math.max(value, 0.0001),
        display: `${number(value)} · ${pct(value, first)}`,
        cells: [value, pct(value, first), i === 0 ? '—' : pct(value, base)],
        read: [
          { name: t('accounts'), value: number(value), color: seriesColor(0) },
          { name: t('of sign-ups'), value: pct(value, first) },
          ...(i > 0 ? [{ name: t('from the previous step'), value: pct(value, base) }] : []),
        ],
      };
    });
    return bars(host, { ...opts, items, rowH: 46, labelHeading: t('Step'), columns: [t('Accounts'), t('Of sign-ups'), t('From previous step')] });
  }

  // ---- Retention heat table ------------------------------------------------
  function heat(host, opts) {
    const cohorts = (opts.cohorts || []).filter(c => c.size > 0);
    if (!cohorts.length) return empty(host, opts, opts.emptyText);
    const weeks = Math.max(...cohorts.map(c => c.weeks.length));
    const table = {
      columns: [t('Signed up (week of)'), t('Accounts'), ...Array.from({ length: weeks }, (_, k) => `${t('Week')} ${k}`)],
      rows: cohorts.map(c => [shortDate(c.week), c.size, ...c.weeks.map(v => (v === null || v === undefined ? '—' : `${v} (${number((v / c.size) * 100, { maximumFractionDigits: 0 })}%)`))]),
    };
    const f = frame(host, { ...opts, table });
    f.plot.removeAttribute('tabindex');
    f.plot.removeAttribute('role');
    const wrap = el('div', 'heat-wrap');
    const grid = el('table', 'heat');
    const caption = el('caption', 'visually-hidden', opts.title);
    const head = el('thead');
    const hr = el('tr');
    const corner = el('th', null, t('Week of'));
    corner.scope = 'col';
    hr.append(corner);
    for (let k = 0; k < weeks; k++) {
      const th = el('th', null, `${t('W')}${k}`);
      th.scope = 'col';
      hr.append(th);
    }
    head.append(hr);
    const body = el('tbody');
    const ramp = { hi: rgb(css('--chart-1', '#3d66b0')), lo: rgb(css('--chart-surface', '#ffffff')) };
    cohorts.forEach(c => {
      const tr = el('tr');
      const th = el('th', null, `${shortDate(c.week)} · ${number(c.size)}`);
      th.scope = 'row';
      tr.append(th);
      for (let k = 0; k < weeks; k++) {
        const v = c.weeks[k];
        const td = el('td');
        if (v === null || v === undefined) {
          td.className = 'future';
          td.textContent = '';
        } else {
          const share = c.size ? v / c.size : 0;
          const fill = mix(ramp.hi, ramp.lo, 0.08 + share * 0.92);
          td.style.background = `rgb(${fill.join(' ')})`;
          // Black or white, whichever reads better: one of them always clears 4.5:1.
          if (contrast(fill, [255, 255, 255]) > contrast(fill, [0, 0, 0])) td.classList.add('on-dark');
          else td.classList.add('on-light');
          const shown = `${number(share * 100, { maximumFractionDigits: 0 })}%`;
          const button = el('button', null, shown);
          button.type = 'button';
          // The accessible name starts with the visible text (WCAG 2.5.3).
          const label = `${shown}, ${t('Week of')} ${shortDate(c.week)}, ${t('week')} ${k}: ${number(v)} ${t('of')} ${number(c.size)} ${t('active')}`;
          button.setAttribute('aria-label', label);
          const showTip = () => {
            f.tip.replaceChildren(el('b', null, `${t('Week of')} ${shortDate(c.week)} · ${t('week')} ${k}`));
            const row = el('div', 'row');
            const key = el('i');
            key.style.background = 'var(--chart-1)';
            row.append(key, el('strong', null, `${number(share * 100, { maximumFractionDigits: 0 })}%`), el('span', null, `${number(v)} / ${number(c.size)}`));
            f.tip.append(row);
            f.tip.hidden = false;
            const box = f.plot.getBoundingClientRect();
            const cell = td.getBoundingClientRect();
            f.tip.style.left = `${Math.min(box.width - 170, Math.max(0, cell.left - box.left))}px`;
            f.tip.style.top = `${cell.bottom - box.top + 6}px`;
          };
          button.addEventListener('focus', showTip);
          button.addEventListener('pointerenter', showTip);
          button.addEventListener('blur', () => { f.tip.hidden = true; });
          button.addEventListener('pointerleave', () => { f.tip.hidden = true; });
          td.append(button);
        }
        tr.append(td);
      }
      body.append(tr);
    });
    grid.append(caption, head, body);
    // One tab stop for the whole table, as on the other charts: arrow keys move
    // between cells (rows by Up/Down, weeks by Left/Right, mirrored in RTL),
    // Home/End jump within a row (WCAG 2.1.1 without 36 tab stops).
    const cells = Array.from(body.rows, tr => Array.from(tr.querySelectorAll('button')));
    const all = cells.flat();
    all.forEach((button, i) => { button.tabIndex = i === 0 ? 0 : -1; });
    const place = button => {
      const r = cells.findIndex(row => row.includes(button));
      return [r, cells[r].indexOf(button)];
    };
    body.addEventListener('focusin', event => {
      if (!all.includes(event.target)) return;
      all.forEach(button => { button.tabIndex = button === event.target ? 0 : -1; });
    });
    body.addEventListener('keydown', event => {
      if (!all.includes(event.target)) return;
      const [r, c] = place(event.target);
      const rtl = document.documentElement.dir === 'rtl';
      let next = null;
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        const step = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
        next = cells[r][c + step];
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const row = cells[r + (event.key === 'ArrowDown' ? 1 : -1)];
        // Younger cohorts have fewer weeks: land on the nearest week they have.
        if (row && row.length) next = row[Math.min(c, row.length - 1)];
      } else if (event.key === 'Home') next = cells[r][0];
      else if (event.key === 'End') next = cells[r][cells[r].length - 1];
      else return;
      event.preventDefault();
      if (next) next.focus();
    });
    wrap.append(grid);
    const scale = el('div', 'heat-scale');
    scale.append(el('span', null, '0%'), el('span', 'bar'), el('span', null, '100%'));
    f.plot.prepend(wrap, scale);
    return f;
  }

  // ---- Sparkline (tile decoration; the tile states the number) -------------
  function sparkline(host, values) {
    host.replaceChildren();
    const list = (values || []).map(v => Number(v) || 0);
    if (list.length < 2) return;
    const width = Math.max(80, host.clientWidth || 160);
    const height = 30;
    const data = bucket(list.map((_, i) => i), [{ values: list }], Math.floor(width / 3), 'sum').series[0].values;
    const max = Math.max(1, ...data);
    const x = i => (i * (width - 4)) / (data.length - 1) + 2;
    const y = v => height - 3 - (v / max) * (height - 8);
    const root = svg('svg', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true', preserveAspectRatio: 'none' });
    svg('polyline', { points: data.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), fill: 'none', stroke: 'var(--c-ink-3)', 'stroke-width': 1.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: 0.7 }, root);
    svg('circle', { cx: x(data.length - 1), cy: y(data[data.length - 1]), r: 3, fill: 'var(--chart-1)' }, root);
    host.append(root);
  }

  window.Step1Charts = { line, columns, bars, stacked, funnel, heat, sparkline, loading, empty, failed, busy, number, compact, shortDate, css };
})();
