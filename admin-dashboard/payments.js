/* Payments > Payment review (CONTRACTS section 3).
   window.Step1AdminPayments = { mount(root, client), unmount() }. Renders only
   inside `root`. Every read and write goes through the billing_admin_* RPCs,
   which check the owner on the server. Receipt images are downloaded through the
   authenticated Storage API (owner-only read policy). No AI and no outside service reads a receipt. Text goes through
   the console's Step1AdminI18n; strings it does not know yet fall back to the
   small Arabic table below (see docs/redesign-2026-12-09/payments.md). */
(() => {
  'use strict';
  const I = window.Step1AdminI18n || { t: text => text };
  const AR = {
    'Payment review': 'مراجعة المدفوعات', 'Payments are off': 'المدفوعات متوقفة', 'Payments are on': 'المدفوعات مفعّلة',
    'Students see nothing about paying. You can test every step yourself; your orders are marked as tests.':
      'لا يرى الطلاب شيئًا عن الدفع. يمكنك تجربة كل خطوة بنفسك، وتُعلَّم طلباتك كتجربة.',
    'Students can buy passes.': 'يستطيع الطلاب شراء الاشتراكات.',
    'To review': 'للمراجعة', 'Nothing to review': 'لا شيء للمراجعة', 'Settings': 'الإعدادات', 'Prices': 'الأسعار', 'Ledger': 'السجل',
    'Turn payments on': 'تفعيل المدفوعات', 'CliQ transfers': 'تحويلات كليك', 'Card checkout (Dodo)': 'الدفع بالبطاقة (Dodo)',
    'CliQ alias': 'الاسم المستعار في كليك', 'Beneficiary name students see': 'اسم المستفيد الذي يراه الطلاب',
    'Your own name (a sender with this name is flagged)': 'اسمك (يُعلَّم المرسل الذي يحمل هذا الاسم)',
    'Save settings': 'حفظ الإعدادات', 'Saved': 'تم الحفظ', 'Could not save': 'تعذّر الحفظ', 'Retry': 'إعادة المحاولة',
    'Could not load payments.': 'تعذّر تحميل المدفوعات.', 'Payments are not installed on this database yet.': 'لم تُثبَّت المدفوعات على قاعدة البيانات بعد.',
    'Approve': 'موافقة', 'Reject': 'رفض', 'Confirm rejection': 'تأكيد الرفض', 'Cancel': 'إلغاء', 'Show receipt': 'عرض الإيصال',
    'Hide receipt': 'إخفاء الإيصال', 'Bank reference (optional)': 'مرجع البنك (اختياري)', 'Reason': 'السبب',
    'No matching transfer received': 'لم يصل تحويل مطابق', 'Amount does not match': 'المبلغ غير مطابق', 'Duplicate receipt': 'إيصال مكرر',
    'Unreadable receipt': 'إيصال غير مقروء', 'Other': 'أخرى', 'Write the reason the student will see': 'اكتب السبب الذي سيراه الطالب',
    'Amount matches': 'المبلغ مطابق', 'Amount differs': 'المبلغ مختلف', 'Time in window': 'الوقت ضمن المدة', 'Time outside window': 'الوقت خارج المدة',
    'New reference': 'مرجع جديد', 'Reference used before': 'مرجع مستخدم سابقًا', 'New image': 'صورة جديدة', 'Exact copy of an earlier receipt': 'نسخة مطابقة لإيصال سابق',
    'Not similar to earlier receipts': 'لا يشبه إيصالات سابقة', 'Looks like an earlier receipt': 'يشبه إيصالًا سابقًا', 'File type and size fine': 'نوع الملف وحجمه مقبولان',
    'File type or size wrong': 'نوع الملف أو حجمه غير مقبول', 'Sender is not you': 'المرسل ليس أنت', 'Sender name is yours': 'اسم المرسل هو اسمك',
    'Waiting for transfer': 'بانتظار التحويل', 'In review': 'قيد المراجعة', '24-hour access given': 'مُنح وصول 24 ساعة',
    'No provisional access': 'دون وصول مؤقت', 'Possible duplicates': 'تكرارات محتملة', 'Typed amount': 'المبلغ المكتوب',
    'Transfer time': 'وقت التحويل', 'Reference': 'المرجع', 'Bank': 'البنك', 'Sender': 'المرسل', 'Code': 'الرمز', 'Pass': 'الاشتراك',
    'Earlier orders': 'طلبات سابقة', 'approved': 'مقبولة', 'rejected': 'مرفوضة', 'Test': 'تجربة',
    'Label': 'الاسم', 'Price (JD)': 'السعر (د.أ)', 'Days': 'الأيام', 'Limit': 'الحد', 'Sold': 'المباع', 'Dodo product': 'منتج Dodo',
    'On sale': 'معروض', 'Save': 'حفظ', 'When': 'الوقت', 'Event': 'الحدث', 'Order': 'الطلب', 'Account': 'الحساب', 'Amount': 'المبلغ',
    'No events yet': 'لا أحداث بعد', 'Refresh': 'تحديث', 'Removed {n} receipts older than 90 days.': 'حُذف {n} إيصال أقدم من 90 يومًا.',
    'Add the CliQ alias before turning payments on': 'أضف الاسم المستعار في كليك قبل تفعيل المدفوعات',
    'Approved': 'تمت الموافقة', 'Rejected': 'تم الرفض', 'Could not open the receipt': 'تعذّر فتح الإيصال', 'Receipt removed': 'حُذف الإيصال',
    'Search the bank app for this exact amount, then approve or reject.': 'ابحث في تطبيق البنك عن هذا المبلغ بالضبط، ثم وافق أو ارفض.',
  };
  const T = text => {
    const value = I.t(text);
    return value === text && document.documentElement.lang === 'ar' && AR[text] ? AR[text] : value;
  };
  const F = (template, vars) => T(template).replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? ''));
  const REASONS = ['No matching transfer received', 'Amount does not match', 'Duplicate receipt', 'Unreadable receipt', 'Other'];
  const CHECKS = [
    ['amount', 'Amount matches', 'Amount differs'], ['time', 'Time in window', 'Time outside window'],
    ['reference', 'New reference', 'Reference used before'], ['image', 'New image', 'Exact copy of an earlier receipt'],
    ['similar', 'Not similar to earlier receipts', 'Looks like an earlier receipt'], ['file', 'File type and size fine', 'File type or size wrong'],
    ['name', 'Sender is not you', 'Sender name is yours'],
  ];

  let root = null, client = null, data = null, generation = 0, styleNode = null;
  // Styles live in payments.css next to this file (the console CSP allows only 'self' styles).
  const SRC = document.currentScript?.src || '';

  /** Small element builder. Text is always set as text, never parsed as HTML. */
  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of children.flat()) if (child !== null && child !== undefined && child !== false) node.append(child);
    return node;
  }
  const jd = value => 'JD ' + Number(value).toFixed(Number(value) % 1 === 0 ? 0 : 3);
  const when = value => value ? new Date(value).toLocaleString(document.documentElement.lang === 'ar' ? 'ar-JO' : 'en-GB',
    { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const bdi = text => h('bdi', { text: String(text ?? '') });

  async function rpc(name, args) {
    const { data: result, error } = await client.rpc(name, args);
    if (error) throw error;
    return result;
  }

  function setBusy(button, busy) {
    button.disabled = busy;
    if (busy) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
  }

  async function load() {
    const mine = ++generation;
    try {
      const result = await rpc('billing_admin_overview');
      if (mine !== generation || !root) return;
      data = result;
      render();
      void purgeOld(result.expiredReceipts || []);
    } catch (error) {
      if (mine !== generation || !root) return;
      const missing = /PGRST202|42883|could not find the function/i.test(String(error?.code) + ' ' + String(error?.message));
      root.replaceChildren(head(), h('div', { class: 'notice', role: 'alert' },
        h('p', { text: T(missing ? 'Payments are not installed on this database yet.' : 'Could not load payments.') }),
        missing ? null : h('button', { class: 'btn btn--small', type: 'button', onclick: () => void load(), text: T('Retry') })));
    }
  }

  async function purgeOld(paths) {
    if (!paths.length) return;
    try {
      const { error } = await client.storage.from('payment-receipts').remove(paths.slice(0, 100));
      if (error) return;
      const removed = await rpc('billing_admin_mark_purged', { p_paths: paths.slice(0, 100) });
      if (removed && root) root.querySelector('[data-pay-status]')?.append(h('p', { class: 'muted small', text: F('Removed {n} receipts older than 90 days.', { n: removed }) }));
    } catch { /* Retried on the next visit. */ }
  }

  function head() {
    return h('div', { class: 'panel-head' },
      h('h2', { text: T('Payment review') }),
      h('button', { class: 'btn btn--ghost btn--small', type: 'button', onclick: () => void load(), text: T('Refresh') }));
  }

  function render() {
    const s = data.settings;
    const status = h('div', { class: 'pay-status', 'data-pay-status': '' },
      h('span', { class: 'pill', 'data-tone': s.enabled ? 'ok' : 'warn', text: T(s.enabled ? 'Payments are on' : 'Payments are off') }),
      h('p', { class: 'muted', text: T(s.enabled ? 'Students can buy passes.' : 'Students see nothing about paying. You can test every step yourself; your orders are marked as tests.') }));
    root.replaceChildren(head(), status, queue(), settings(), prices(), ledger());
  }

  function section(title, count, ...body) {
    return h('section', { class: 'pay-section', 'aria-label': T(title) },
      h('h3', {}, T(title), count === undefined ? null : h('span', { class: 'pay-count num', text: String(count) })), ...body);
  }

  function queue() {
    const items = data.queue || [];
    const review = items.filter(item => item.status === 'in_review');
    const waiting = items.filter(item => item.status === 'awaiting_payment');
    return section('To review', review.length,
      review.length === 0 && waiting.length === 0 ? h('p', { class: 'muted', text: T('Nothing to review') }) : null,
      review.length ? h('p', { class: 'muted small', text: T('Search the bank app for this exact amount, then approve or reject.') }) : null,
      ...review.map(card), ...waiting.map(card));
  }

  function card(item) {
    const r = item.receipt;
    const body = h('article', { class: 'pay-card', 'data-order': item.id },
      h('div', { class: 'pay-card-head' },
        h('div', {},
          h('p', { class: 'pay-amount num', dir: 'ltr', text: jd(item.amount) }),
          h('p', { class: 'muted small' }, bdi(item.email), ' · ', T('Code'), ' ', h('bdi', { class: 'pay-mono', text: item.code }),
            ' · ', bdi(item.pass), item.testMode ? ' · ' + T('Test') : '')),
        h('span', { class: 'pill', 'data-tone': item.status === 'in_review' ? (r?.passed ? 'ok' : 'warn') : undefined,
          text: T(item.status === 'in_review' ? 'In review' : 'Waiting for transfer') })));
    if (r) {
      body.append(
        h('dl', { class: 'pay-fields' },
          field('Typed amount', jd(r.typedAmount)), field('Transfer time', when(r.transferAt)),
          field('Reference', r.reference), field('Bank', r.bank), field('Sender', r.sender),
          field('Earlier orders', `${item.history?.approved ?? 0} ${T('approved')} · ${item.history?.rejected ?? 0} ${T('rejected')}`)),
        h('ul', { class: 'pay-checks' }, CHECKS.map(([key, good, bad]) => {
          const ok = r.checks?.[key] !== false;
          return h('li', {}, h('span', { class: 'pill', 'data-tone': ok ? 'ok' : 'danger', text: T(ok ? good : bad) }));
        })),
        h('p', { class: 'small', text: T(r.provisional ? '24-hour access given' : 'No provisional access') }));
      if (r.duplicates?.length) {
        body.append(h('div', { class: 'notice pay-dupes', role: 'note' },
          h('strong', { text: T('Possible duplicates') }),
          h('ul', {}, r.duplicates.map(d => h('li', {}, h('bdi', { class: 'pay-mono', text: d.code }), ' · ', bdi(d.email), ' · ', bdi(d.reference))))));
      }
      const viewer = h('div', { class: 'pay-receipt' });
      const toggle = h('button', { class: 'btn btn--small', type: 'button', 'aria-expanded': 'false', text: T('Show receipt'), disabled: !r.path,
        onclick: async () => {
          if (viewer.childElementCount) { viewer.replaceChildren(); toggle.textContent = T('Show receipt'); toggle.setAttribute('aria-expanded', 'false'); return; }
          // The console CSP allows images from 'self' and data: only, so the file is
          // downloaded through the authenticated Storage API and shown as a data URL.
          setBusy(toggle, true);
          const { data: blob, error } = await client.storage.from('payment-receipts').download(r.path);
          const src = blob && !error ? await new Promise(resolve => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' && /^data:image\/(png|jpeg|webp);/.test(reader.result) ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          }) : null;
          setBusy(toggle, false);
          if (!src) { viewer.replaceChildren(h('p', { class: 'muted', text: T('Could not open the receipt') })); return; }
          viewer.replaceChildren(h('img', { src, alt: T('Show receipt') }));
          toggle.textContent = T('Hide receipt'); toggle.setAttribute('aria-expanded', 'true');
        } });
      if (!r.path) toggle.textContent = T('Receipt removed');
      body.append(h('div', { class: 'form-actions' }, toggle), viewer);
    }
    body.append(decision(item));
    return body;
  }

  function field(label, value) {
    return h('div', {}, h('dt', { class: 'muted small', text: T(label) }), h('dd', {}, bdi(value)));
  }

  function decision(item) {
    const bankRef = h('input', { type: 'text', maxlength: 80, autocomplete: 'off', dir: 'ltr' });
    const status = h('p', { class: 'small', role: 'status' });
    const approve = h('button', { class: 'btn btn--primary', type: 'button', text: T('Approve'),
      onclick: () => void decide(item, 'approve', null, bankRef.value, approve, status) });
    const reason = h('select', {}, REASONS.map(value => h('option', { value, text: T(value) })));
    const other = h('input', { type: 'text', maxlength: 300, hidden: true, 'aria-label': T('Write the reason the student will see'), placeholder: T('Write the reason the student will see') });
    reason.addEventListener('change', () => { other.hidden = reason.value !== 'Other'; if (!other.hidden) other.focus(); });
    const confirm = h('button', { class: 'btn btn--danger', type: 'button', text: T('Confirm rejection'),
      onclick: () => void decide(item, 'reject', reason.value === 'Other' ? other.value : T(reason.value), null, confirm, status) });
    const cancel = h('button', { class: 'btn btn--ghost', type: 'button', text: T('Cancel'), onclick: () => { rejectBox.hidden = true; rejectButton.hidden = false; rejectButton.focus(); } });
    const rejectBox = h('div', { class: 'pay-reject', hidden: true },
      h('label', {}, h('span', { text: T('Reason') }), reason), other, h('div', { class: 'form-actions' }, confirm, cancel));
    const rejectButton = h('button', { class: 'btn', type: 'button', text: T('Reject'),
      onclick: () => { rejectBox.hidden = false; rejectButton.hidden = true; reason.focus(); } });
    return h('div', { class: 'pay-decide' },
      h('div', { class: 'form-actions' }, h('label', { class: 'pay-inline' }, h('span', { text: T('Bank reference (optional)') }), bankRef), approve, rejectButton),
      rejectBox, status);
  }

  async function decide(item, action, reason, bankReference, button, status) {
    if (action === 'reject' && String(reason || '').trim().length < 3) { status.textContent = T('Write the reason the student will see'); return; }
    setBusy(button, true);
    try {
      await rpc('billing_admin_decide', { p_order: item.id, p_action: action, p_reason: reason, p_bank_reference: bankReference || null });
      status.textContent = T(action === 'approve' ? 'Approved' : 'Rejected');
      await load();
    } catch (error) {
      status.textContent = T('Could not save') + (error?.message ? ': ' + error.message : '');
      setBusy(button, false);
    }
  }

  function settings() {
    const s = data.settings;
    const sw = (name, label, checked) => h('label', { class: 'pay-switch' },
      h('input', { type: 'checkbox', role: 'switch', name, checked: checked || undefined }), h('span', { text: T(label) }));
    const text = (name, label, value) => h('label', {}, h('span', { text: T(label) }), h('input', { type: 'text', name, value: value || '', maxlength: 80, autocomplete: 'off' }));
    const status = h('p', { class: 'small', role: 'status' });
    const save = h('button', { class: 'btn btn--primary', type: 'submit', text: T('Save settings') });
    const form = h('form', { class: 'form' },
      sw('enabled', 'Turn payments on', s.enabled), sw('cliq_enabled', 'CliQ transfers', s.cliq_enabled), sw('card_enabled', 'Card checkout (Dodo)', s.card_enabled),
      h('div', { class: 'field-row' }, text('cliq_alias', 'CliQ alias', s.cliq_alias), text('cliq_beneficiary', 'Beneficiary name students see', s.cliq_beneficiary),
        text('owner_name', 'Your own name (a sender with this name is flagged)', s.owner_name)),
      h('div', { class: 'form-actions' }, save, status));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const patch = {};
      for (const name of ['enabled', 'cliq_enabled', 'card_enabled']) patch[name] = form.elements[name].checked;
      for (const name of ['cliq_alias', 'cliq_beneficiary', 'owner_name']) patch[name] = form.elements[name].value.trim();
      setBusy(save, true);
      try { await rpc('billing_admin_settings', { p_patch: patch }); status.textContent = T('Saved'); await load(); }
      catch (error) { status.textContent = /alias/i.test(error?.message || '') ? T('Add the CliQ alias before turning payments on') : T('Could not save'); setBusy(save, false); }
    });
    return section('Settings', undefined, form);
  }

  function prices() {
    const rows = (data.prices || []).map(p => {
      const input = (name, value, attrs) => h('input', { name, value: value ?? '', 'aria-label': T(attrs.label), ...attrs, label: undefined });
      const status = h('span', { class: 'small', role: 'status' });
      const save = h('button', { class: 'btn btn--small', type: 'button', text: T('Save') });
      const row = h('tr', {},
        h('td', {}, input('label', p.label, { label: 'Label', required: true, maxlength: 60 })),
        h('td', {}, input('amount', p.amount, { label: 'Price (JD)', type: 'number', required: true, min: 1, max: 500, step: '0.01', class: 'num' })),
        h('td', {}, input('days', p.days, { label: 'Days', type: 'number', required: true, min: 1, max: 400, class: 'num' })),
        h('td', {}, input('maxSales', p.maxSales, { label: 'Limit', type: 'number', min: 0, class: 'num' })),
        h('td', { class: 'num', text: String(p.sold) }),
        h('td', {}, input('dodoProductId', p.dodoProductId, { label: 'Dodo product', maxlength: 80, dir: 'ltr' })),
        h('td', {}, h('input', { type: 'checkbox', role: 'switch', name: 'active', checked: p.active || undefined, 'aria-label': T('On sale') })),
        h('td', {}, save, ' ', status));
      save.addEventListener('click', async () => {
        const get = name => row.querySelector(`[name="${name}"]`);
        // The database's own limits are on the fields: the first wrong one says what is wrong.
        status.textContent = '';
        get('label').value = get('label').value.trim();
        if ([...row.querySelectorAll('input')].some(field => !field.reportValidity())) return;
        const patch = { label: get('label').value, amount: Number(get('amount').value), days: Number(get('days').value),
          maxSales: Number(get('maxSales').value || 0), dodoProductId: get('dodoProductId').value.trim(), active: get('active').checked };
        setBusy(save, true);
        try { await rpc('billing_admin_price', { p_pass: p.pass, p_patch: patch }); status.textContent = T('Saved'); }
        catch { status.textContent = T('Could not save'); }
        finally { setBusy(save, false); }
      });
      return row;
    });
    const header = ['Label', 'Price (JD)', 'Days', 'Limit', 'Sold', 'Dodo product', 'On sale', ''].map(label => h('th', { scope: 'col', text: label ? T(label) : '' }));
    return section('Prices', undefined, h('div', { class: 'table-wrap' }, h('table', { class: 'pay-table' }, h('thead', {}, h('tr', {}, header)), h('tbody', {}, rows))));
  }

  function ledger() {
    const rows = (data.ledger || []).map(e => h('tr', {},
      h('td', { class: 'nowrap', text: when(e.at) }), h('td', {}, bdi(e.action)), h('td', {}, h('bdi', { class: 'pay-mono', text: e.code || '' })),
      h('td', {}, bdi(e.email || '')), h('td', { class: 'num', text: e.amount ? jd(e.amount) : '' }), h('td', { text: e.testMode ? T('Test') : '' })));
    const header = ['When', 'Event', 'Order', 'Account', 'Amount', ''].map(label => h('th', { scope: 'col', text: label ? T(label) : '' }));
    return section('Ledger', undefined, rows.length
      ? h('div', { class: 'table-wrap' }, h('table', { class: 'pay-table' }, h('thead', {}, h('tr', {}, header)), h('tbody', {}, rows)))
      : h('p', { class: 'muted', text: T('No events yet') }));
  }

  window.Step1AdminPayments = {
    mount(target, supabase) {
      root = target; client = supabase;
      if (!styleNode) {
        styleNode = h('link', { rel: 'stylesheet', href: new URL('payments.css', SRC || location.href).href });
        document.head.append(styleNode);
      }
      root.replaceChildren(head(), h('p', { class: 'muted', 'aria-busy': 'true', text: '…' }));
      void load();
    },
    unmount() {
      generation++;
      root?.replaceChildren();
      root = null; client = null; data = null;
    },
  };
})();
