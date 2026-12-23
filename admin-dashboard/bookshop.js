/* Bookshelf orders and catalogue for the owner console.
   Uses the console's verified session; database RLS independently enforces owner access.
   Orders come first (they are what needs the owner); each catalogue entry is one
   summary row that opens to edit. Titles are always rendered as text. */
(() => {
  'use strict';
  const root = document.getElementById('bookshop-admin');
  const T = text => window.Step1AdminI18n?.t(text) ?? text;
  const F = (template, vars) => window.Step1AdminI18n?.f(template, vars) ?? template.replace(/\{(\w+)\}/g, (_, key) => vars?.[key] ?? '');
  const STATUSES = ['pending', 'confirmed', 'fulfilled', 'rejected'];
  const STATUS_NAMES = { pending: 'Pending', confirmed: 'Confirmed', fulfilled: 'Fulfilled', rejected: 'Rejected' };
  let generation = 0;
  // Which entries are open, and a message to show in an entry after it reloads.
  const open = new Set();
  let notice = null;
  // Set when an order status was saved: the next load tells the console the new
  // pending count, so "Needs you" and the Content badge follow at once.
  let ordersChanged = false;

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function field(parent, title, name, value = '', type = 'text') {
    const label = el('label', T(title));
    const input = el('input');
    input.name = name;
    input.type = type;
    if (type === 'checkbox') {
      input.checked = Boolean(value);
      label.className = 'check';
      label.prepend(input);
    } else {
      input.value = value ?? '';
      label.append(input);
    }
    parent.append(label);
    return input;
  }
  function submit(parent, title) {
    const node = el('button', T(title), 'btn btn--primary');
    node.type = 'submit';
    parent.append(node);
    return node;
  }
  const lang = () => (document.documentElement.lang === 'ar' ? 'ar' : 'en-GB');
  // Grouped, up to the three decimals the column stores (9,999.999 JD; 0.001 JD).
  const price = value => (value === null || value === undefined || value === '' ? T('No price') : F('{price} JD', { price: Number(value).toLocaleString(lang(), { maximumFractionDigits: 3 }) }));
  // Values joined with " · ", each isolated so an Arabic title or name never
  // reorders the phone number or price beside it (break-ui).
  function joined(tag, values, cls) {
    const node = el(tag, null, cls);
    values.forEach((value, i) => {
      if (i) node.append(' · ');
      node.append(el('bdi', String(value)));
    });
    return node;
  }
  const when = value => new Date(value).toLocaleString(lang(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  // How many orders and entries there were last time, so the loading frame is the
  // size of the answer and nothing below it moves when it lands (fix-layout-shift).
  const ROWS_KEY = 'step1tasks-owner-console-rows-v1';
  function remembered(name, fallback) {
    try { const n = Number(JSON.parse(localStorage.getItem(ROWS_KEY) || '{}')[name]); return Number.isFinite(n) && n >= 0 ? n : fallback; } catch { return fallback; }
  }
  function remember(counts) {
    try { localStorage.setItem(ROWS_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(ROWS_KEY) || '{}'), ...counts })); } catch { /* Not stored. */ }
  }
  function bar() {
    const node = el('span', null, 'bar');
    node.setAttribute('aria-hidden', 'true');
    return node;
  }
  // The same blocks the answer draws, with bars for text; inert, so it is never focused or read.
  function loadingFrame() {
    const head = el('div', null, 'shop-head');
    head.append(el('h2', T('Bookshelf')), el('span', T('Loading orders and books…'), 'visually-hidden'));
    const orders = el('section', null, 'shop-block');
    const orderHead = el('div', null, 'shop-block-head');
    orderHead.append(el('h3', T('Order inbox')));
    orders.append(orderHead);
    const count = Math.min(100, remembered('shop-orders', 0));
    if (!count) orders.append(el('p', '\u00a0', 'muted'));
    for (let i = 0; i < count; i++) {
      const article = el('article', null, 'shop-order');
      const who = el('div', null, 'shop-order-who');
      for (const [tag, cls] of [['h4', ''], ['p', ''], ['p', 'muted small']]) { const line = el(tag, '\u00a0', cls); line.append(bar()); who.append(line); }
      const actions = el('div', null, 'shop-order-actions');
      // Invisible stand-ins with the real labels, so the buttons wrap where the real ones do.
      for (const label of ['Open private receipt', 'Pending', 'Save status']) actions.append(el('span', T(label), 'btn btn--small shop-ghost'));
      article.append(who, actions);
      orders.append(article);
    }
    const catalog = el('section', null, 'shop-block');
    catalog.append(el('h3', T('Books and bundles')));
    const list = el('div', null, 'shop-list');
    // The shipped shelf has five books; then "Add a book", "Create a bundle" and "Payment instructions".
    for (let i = 0; i < remembered('shop-items', 5) + 3; i++) {
      const item = el('div', null, 'shop-item');
      const row = el('div', null, 'shop-summary');
      const title = el('h4', '\u00a0');
      title.append(bar());
      row.append(title);
      item.append(row);
      list.append(item);
    }
    catalog.append(list);
    orders.inert = catalog.inert = true;
    const feedback = el('p', '', 'muted');
    feedback.setAttribute('role', 'status');
    return [head, feedback, orders, catalog];
  }

  function clear() {
    generation++;
    open.clear();
    notice = null;
    ordersChanged = false;
    root.replaceChildren();
  }

  async function load(client) {
    const version = ++generation;
    // A reload after a save keeps the current shelf on screen until the answer replaces it.
    if (root.querySelector('.shop-list')) root.setAttribute('aria-busy', 'true');
    else root.replaceChildren(...loadingFrame());
    const [catalog, settings, orders] = await Promise.all([
      client.from('bookshop_catalog').select('*').order('id'),
      client.from('bookshop_settings').select('payment_instructions').single(),
      client.from('bookshop_orders').select('*').order('created_at', { ascending: false }).limit(100),
    ]);
    if (version !== generation) return;
    root.removeAttribute('aria-busy');
    const head = el('div', null, 'shop-head');
    head.append(el('h2', T('Bookshelf')));
    root.replaceChildren(head);
    const feedback = el('p', '', 'muted');
    feedback.setAttribute('role', 'status');
    root.append(feedback);
    if (catalog.error || settings.error || orders.error) {
      feedback.textContent = T('Could not load books and orders.');
      const retry = el('button', T('Try again'), 'btn');
      retry.type = 'button';
      retry.onclick = () => void load(client);
      root.append(retry);
      return;
    }
    const link = el('a', T('Open customer bookshelf'), 'shop-link');
    link.href = '../bookshelf/';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.append(el('span', ` ${T('(opens in a new tab)')}`, 'visually-hidden'));
    head.append(link);

    // Each form reports in its own status line, next to its button.
    function status(form, key) {
      const line = el('p', '', 'form-status small');
      line.setAttribute('role', 'status');
      if (notice && notice.key === key) {
        line.textContent = notice.text;
        notice = null;
      }
      form.append(line);
      return line;
    }
    async function save(form, line, key, done, action) {
      if (form.dataset.busy) return;
      form.dataset.busy = '1';
      const button = form.querySelector('button[type=submit]');
      button.disabled = true;
      button.dataset.busy = '1';
      line.textContent = T('Saving…');
      try {
        const result = await action();
        if (version !== generation) return;
        if (result.error) throw Error(result.error.message);
        notice = { key, text: T(done) };
        if (key.startsWith('order:')) ordersChanged = true;
        await load(client);
      } catch (error) {
        if (version === generation) line.textContent = F('Could not save: {reason}', { reason: error.message });
      } finally {
        delete form.dataset.busy;
        delete button.dataset.busy;
        button.disabled = false;
      }
    }
    // A collapsible entry: the form holds the summary (its heading) and the fields.
    function entry(parent, key, title, meta) {
      const form = el('form', null, 'shop-item');
      const details = el('details');
      details.open = open.has(key) || Boolean(notice && notice.key === key);
      details.addEventListener('toggle', () => (details.open ? open.add(key) : open.delete(key)));
      const summary = el('summary');
      const heading = el('h4');
      heading.append(el('bdi', title));
      summary.append(heading);
      // The hidden comma keeps the summary's name readable ("Pathoma, 14 JD · On sale").
      if (meta) summary.append(el('span', ', ', 'visually-hidden'), el('span', meta, 'shop-meta'));
      const body = el('div', null, 'shop-fields');
      details.append(summary, body);
      form.append(details);
      parent.append(form);
      return { form, body };
    }

    // ---- Orders -------------------------------------------------------------
    const waiting = orders.data.filter(order => order.status === 'pending').length;
    if (ordersChanged) {
      ordersChanged = false;
      // The list holds at most 100 orders; past that only the server knows the count.
      const detail = { area: 'orders', ...(orders.data.length < 100 ? { pendingOrders: waiting } : {}) };
      document.dispatchEvent(new CustomEvent('step1admin:changed', { detail }));
    }
    const orderBlock = el('section', null, 'shop-block');
    orderBlock.setAttribute('aria-labelledby', 'shop-orders-heading');
    const orderHead = el('div', null, 'shop-block-head');
    const orderTitle = el('h3', T('Order inbox'));
    orderTitle.id = 'shop-orders-heading';
    orderHead.append(orderTitle, el('span', orders.data.length ? F('{count} waiting for review', { count: waiting }) : '', 'muted small'));
    orderBlock.append(orderHead);
    if (!orders.data.length) orderBlock.append(el('p', T('No orders yet.'), 'muted'));
    for (const order of orders.data) {
      const key = `order:${order.id}`;
      const article = el('article', null, 'shop-order');
      article.dataset.status = order.status;
      const who = el('div', null, 'shop-order-who');
      who.append(
        joined('h4', [order.item_title, price(order.price_jd)]),
        joined('p', [order.buyer_name, order.phone]),
        joined('p', [order.id, when(order.created_at)], 'muted small'),
      );
      const form = el('form', null, 'shop-order-actions');
      const receipt = el('button', T('Open private receipt'), 'btn btn--small');
      receipt.type = 'button';
      const label = el('label');
      label.append(el('span', T('Order status'), 'visually-hidden'));
      const select = el('select');
      select.name = 'status';
      select.setAttribute('aria-label', F('Status for {id}', { id: order.id }));
      STATUSES.forEach(value => {
        const option = el('option', T(STATUS_NAMES[value]));
        option.value = value;
        select.append(option);
      });
      select.value = order.status;
      label.append(select);
      form.append(receipt, label);
      submit(form, 'Save status').classList.add('btn--small');
      const line = status(form, key);
      receipt.onclick = async () => {
        receipt.disabled = true;
        try {
          const result = await client.storage.from('bookshop-receipts').createSignedUrl(order.receipt_path, 60);
          if (version !== generation) return;
          if (result.error) throw result.error;
          const a = el('a');
          a.href = result.data.signedUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.click();
        } catch {
          if (version === generation) line.textContent = T('Could not open receipt.');
        } finally {
          receipt.disabled = false;
        }
      };
      form.onsubmit = e => {
        e.preventDefault();
        void save(form, line, key, 'Status saved.', () => client.from('bookshop_orders').update({ status: select.value }).eq('id', order.id).select('id').single());
      };
      article.append(who, form);
      orderBlock.append(article);
    }
    root.append(orderBlock);

    // ---- Catalogue ----------------------------------------------------------
    const books = catalog.data.filter(item => !item.book_ids.length);
    const catalogBlock = el('section', null, 'shop-block');
    catalogBlock.setAttribute('aria-labelledby', 'shop-catalog-heading');
    const catalogTitle = el('h3', T('Books and bundles'));
    catalogTitle.id = 'shop-catalog-heading';
    catalogBlock.append(catalogTitle);
    const list = el('div', null, 'shop-list');
    catalogBlock.append(list);

    function editor(item, kind) {
      const bundle = kind === 'bundle' || Boolean(item?.book_ids.length);
      const key = item ? `item:${item.id}` : `new:${kind}`;
      const title = item ? item.title : T(bundle ? 'Create a bundle' : 'Add a book');
      const meta = item ? `${price(item.price_jd)} · ${T(item.active ? 'On sale' : 'Hidden')}` : '';
      const { form, body } = entry(list, key, title, meta);
      if (!item) form.classList.add('shop-item--new');
      const titleInput = field(body, 'Title', 'title', item?.title);
      titleInput.required = true;
      titleInput.maxLength = 160;
      const description = field(body, 'Description', 'description', item?.description);
      description.maxLength = 500;
      if (bundle) {
        const group = el('fieldset', null, 'features');
        group.append(el('legend', T('Included books')));
        books.forEach(book => { field(group, book.title, 'books', item?.book_ids.includes(book.id), 'checkbox').value = book.id; });
        body.append(group);
      }
      const priceInput = field(body, 'Price (JD)', 'price', item?.price_jd, 'number');
      priceInput.min = '0.001';
      priceInput.max = '10000';
      priceInput.step = '0.001';
      field(body, 'Available for sale', 'active', item?.active, 'checkbox');
      const actions = el('div', null, 'shop-actions');
      body.append(actions);
      submit(actions, item ? 'Save changes' : bundle ? 'Create bundle' : 'Add book');
      const line = status(actions, key);
      form.onsubmit = e => {
        e.preventDefault();
        // Only spaces is no title: the field itself says so.
        titleInput.value = titleInput.value.trim();
        if (!titleInput.reportValidity()) return;
        const data = new FormData(form);
        const included = data.getAll('books');
        if (bundle && included.length < 2) { line.textContent = T('Choose at least two books.'); return; }
        if (data.has('active') && !priceInput.value) { line.textContent = T('Enter a price before enabling orders.'); return; }
        const patch = { title: titleInput.value, description: description.value.trim(), book_ids: included, price_jd: priceInput.value ? Number(priceInput.value) : null, active: data.has('active') };
        if (item) {
          void save(form, line, key, 'Changes saved.', () => client.from('bookshop_catalog').update(patch).eq('id', item.id).select('id').single());
        } else {
          void save(form, line, key, bundle ? 'Bundle created.' : 'Book added.', () => client.from('bookshop_catalog').insert({ id: `${bundle ? 'bundle' : 'book'}-${crypto.randomUUID()}`, ...patch }).select('id').single());
        }
      };
    }
    remember({ 'shop-orders': orders.data.length, 'shop-items': catalog.data.length });
    catalog.data.forEach(item => editor(item));
    editor(null, 'book');
    editor(null, 'bundle');

    // Payment instructions: shown to buyers at checkout.
    const payment = entry(list, 'payment', T('Payment instructions'), '');
    const label = el('label');
    label.append(el('span', T('Payment instructions'), 'visually-hidden'));
    const textarea = el('textarea');
    textarea.name = 'instructions';
    textarea.maxLength = 2000;
    textarea.value = settings.data.payment_instructions;
    label.append(textarea);
    payment.body.append(label);
    const paymentActions = el('div', null, 'shop-actions');
    payment.body.append(paymentActions);
    submit(paymentActions, 'Save payment instructions');
    const paymentLine = status(paymentActions, 'payment');
    payment.form.onsubmit = e => {
      e.preventDefault();
      void save(payment.form, paymentLine, 'payment', 'Payment instructions saved.', () => client.from('bookshop_settings').update({ payment_instructions: textarea.value }).eq('id', true));
    };
    root.append(catalogBlock);
  }
  // A stored owner session opens the console at once (boot.js): show the frame now.
  if (document.documentElement.dataset.consoleView === 'console' && !root.children.length) root.replaceChildren(...loadingFrame());
  window.BookshopAdmin = { load, clear };
})();
