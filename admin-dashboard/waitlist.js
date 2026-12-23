/* Waitlist (order 34, Part B). window.Step1AdminWaitlist = { mount(root, client), unmount() }, built like payments.js.
   Reads and writes go through waitlist_admin and manage_access, which check the owner on the server. The site sends nothing:
   the owner copies the emails and the code. Its words are here, in English and Arabic. */
(() => {
  'use strict';
  // THE SWITCH. The same as `waitlistForm` in next.config.ts: false until Ahmad says yes to the database file, the function and
  // the Privacy line. While it is false this file does nothing: the console shows no Waitlist and calls nothing.
  const WAITLIST_ON = false;
  if (!WAITLIST_ON) return;

  const I = window.Step1AdminI18n || { t: text => text };
  const AR = {
    'Waitlist': 'قائمة الانتظار', 'Refresh': 'تحديث', 'Total': 'المجموع', 'Waiting': 'بالانتظار', 'Let in': 'تم إدخالهم', 'Account made': 'أنشؤوا حسابًا',
    'Nobody has joined yet.': 'لم ينضم أحد بعد.', 'Could not load the waitlist.': 'تعذّر تحميل قائمة الانتظار.', 'The waitlist is not installed on this database yet.': 'لم تُثبَّت قائمة الانتظار على قاعدة البيانات بعد.', 'Retry': 'إعادة المحاولة',
    'Email': 'البريد الإلكتروني', 'Joined': 'تاريخ الانضمام', 'Language': 'اللغة', 'Status': 'الحالة', 'Action': 'إجراء', 'Arabic': 'العربية', 'English': 'الإنجليزية',
    'Choose {email}': 'اختر {email}', 'Tick the next 20': 'حدّد التالين (20)', 'Clear ticks': 'ألغِ التحديد', '{n} ticked': 'المحدّد: {n}',
    'Days of access': 'أيام الوصول', 'Let this batch in': 'أدخل هذه الدفعة', 'Tick at least one email.': 'حدّد بريدًا واحدًا على الأقل.', 'Enter the days, from 1 to 36500.': 'أدخل عدد الأيام، من 1 إلى 36500.',
    'This makes one code for the ticked emails. Nothing is sent: you copy the emails and the code.': 'يُنشأ رمز واحد للعناوين المحددة. لا يُرسل شيء: أنت تنسخ العناوين والرمز.',
    '{label}: the code is ready': '{label}: الرمز جاهز', 'It works {n} times and gives {days} days.': 'يعمل {n} مرة ويمنح {days} يومًا.',
    'The code was made, but the list was not updated. Keep this code and try again.': 'أُنشئ الرمز، لكن القائمة لم تُحدَّث. احتفظ بهذا الرمز وحاول مرة أخرى.', 'Try again': 'حاول مرة أخرى',
    'The code could not be made. Nobody was let in.': 'تعذّر إنشاء الرمز. لم يُدخَل أحد.', 'It is not sure whether the code was made. Look under Access before you try again.': 'ليس مؤكدًا أن الرمز أُنشئ. راجع قسم الوصول قبل المحاولة مرة أخرى.',
    'Copy emails': 'انسخ العناوين', 'Copy code': 'انسخ الرمز', 'Copied': 'تم النسخ', 'Could not copy. Select the text and copy it.': 'تعذّر النسخ. حدّد النص وانسخه.',
    'Undo': 'تراجع', 'Undo this batch': 'تراجع عن هذه الدفعة', 'Back on the waiting list. The code still works: turn it off under Access.': 'عادوا إلى قائمة الانتظار. ما زال الرمز يعمل: أوقفه من قسم الوصول.',
    'Remove': 'إزالة', 'Remove {email} for good?': 'هل تريد إزالة {email} نهائيًا؟', 'Yes, remove': 'نعم، أزل', 'Keep': 'أبقِ', 'Removed.': 'تمت الإزالة.', 'Could not save. Try again.': 'تعذّر الحفظ. حاول مرة أخرى.', 'Code': 'الرمز',
  };
  const T = text => document.documentElement.lang === 'ar' && AR[text] ? AR[text] : I.t(text);
  const F = (template, values) => T(template).replace(/\{(\w+)\}/g, (_, key) => String(values?.[key] ?? ''));
  const FEATURES = ['planning', 'resources', 'exams', 'flashcards', 'avatar', 'team']; // the same as a new Step 1 code under Access
  const NEXT = 20;
  let root = null, client = null, generation = 0, signups = null, ticked = new Set(), batch = null, asking = '', message = '', days = '', busy = false, styleNode = null;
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
  const button = (label, onclick, kind = '', more = {}) => h('button', { class: `btn btn--small ${kind}`, type: 'button', onclick, disabled: busy, ...more, text: label });
  const day = value => new Date(value).toLocaleDateString(document.documentElement.lang === 'ar' ? 'ar-JO' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const waiting = () => signups.filter(row => !row.invitedAt);

  async function rpc(name, args) {
    const { data, error } = await client.rpc(name, args);
    if (error) throw error;
    return data;
  }
  /** One call at a time; an answer for a closed or reloaded section is dropped. Returns false when it failed. */
  async function run(work) {
    if (busy) return false;
    const mine = generation; busy = true; message = ''; render();
    try { await work(() => mine === generation && !!root); return true; }
    catch { if (mine === generation && !message) message = T('Could not save. Try again.'); return false; }
    finally { if (mine === generation && root) { busy = false; render(); } }
  }
  function take(result) {
    if (!Array.isArray(result?.signups)) throw new Error('Unexpected answer');
    signups = result.signups;
    ticked = new Set(waiting().map(row => row.id).filter(id => ticked.has(id)));
  }
  async function change(action, data) { const result = await rpc('waitlist_admin', { p_action: action, p_data: data }); if (root) take(result); }

  async function load() {
    const mine = ++generation; busy = false;
    try {
      const result = await rpc('waitlist_admin', { p_action: 'list', p_data: {} });
      if (mine !== generation || !root) return;
      take(result); render();
    } catch (error) {
      if (mine !== generation || !root) return;
      const missing = /PGRST202|42883|could not find the function/i.test(`${error?.code} ${error?.message}`);
      root.replaceChildren(head(), h('div', { class: 'notice', role: 'alert' }, h('p', { text: T(missing ? 'The waitlist is not installed on this database yet.' : 'Could not load the waitlist.') }), missing ? null : button(T('Retry'), () => void load())));
    }
  }

  function newCode() {
    // No letters or numbers that look alike.
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', bytes = crypto.getRandomValues(new Uint8Array(12));
    return [...bytes].map((byte, i) => (i && i % 4 === 0 ? '-' : '') + letters[byte % 32]).join('');
  }
  async function letIn() {
    const people = waiting().filter(row => ticked.has(row.id)), length = Number(days);
    if (!people.length) { message = T('Tick at least one email.'); render(); return; }
    if (!Number.isInteger(length) || length < 1 || length > 36500) { message = T('Enter the days, from 1 to 36500.'); render(); root.querySelector('[name="days"]')?.focus(); return; }
    await run(async open => {
      let codes, tried = false;
      const code = newCode();
      try {
        const before = await rpc('manage_access', { p_action: 'list', p_data: {} });
        const last = Math.max(0, ...(before.codes || []).map(item => Number(/^Waitlist batch (\d+)$/.exec(item.label || '')?.[1] || 0)));
        const label = `Waitlist batch ${last + 1}`;
        tried = true;
        codes = (await rpc('manage_access', { p_action: 'create', p_data: { code, label, maxUses: people.length, durationDays: length, unlimitedUses: false, unlimitedDuration: false, features: FEATURES } })).codes || [];
        const made = codes.find(item => item.code_value === code) || codes.find(item => item.label === label);
        batch = { label, code, days: length, codeId: made?.id, ids: people.map(row => row.id), emails: people.map(row => row.email), saved: false };
      } catch (error) {
        // An answer from the server says it did not happen. No answer leaves it open.
        message = T(tried && !error?.code ? 'It is not sure whether the code was made. Look under Access before you try again.' : 'The code could not be made. Nobody was let in.');
        throw error;
      }
      if (!open()) return;
      render(); // the code is on screen before the second call
      await save();
    });
  }
  /** The second half of a batch: marks the emails with the code. The code stays on screen if this fails. */
  async function save() {
    await change('let_in', { ids: batch.ids, codeId: batch.codeId });
    batch.saved = true;
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); message = T('Copied'); } catch { message = T('Could not copy. Select the text and copy it.'); }
    if (root) render();
  }

  function head() { return h('div', { class: 'panel-head' }, h('h2', { text: T('Waitlist') }), button(T('Refresh'), () => void load(), 'btn--ghost')); }
  function counts() {
    const all = signups.length, open = waiting().length;
    return h('dl', { class: 'wait-counts' }, [['Total', all], ['Waiting', open], ['Let in', all - open], ['Account made', signups.filter(row => row.hasAccount).length]].map(([label, n]) => h('div', {}, h('dt', { class: 'muted small', text: T(label) }), h('dd', { class: 'num', text: String(n) }))));
  }
  function result() {
    if (!batch) return null;
    return h('section', { class: 'wait-batch', 'aria-label': batch.label },
      h('h3', { text: F('{label}: the code is ready', batch) }),
      h('p', { class: 'wait-code' }, h('bdi', { dir: 'ltr', text: batch.code })),
      h('p', { class: 'small', text: F('It works {n} times and gives {days} days.', { n: batch.ids.length, days: batch.days }) }),
      batch.saved ? null : busy ? null : h('div', { class: 'notice', role: 'alert' }, h('p', { text: T('The code was made, but the list was not updated. Keep this code and try again.') }), button(T('Try again'), () => void run(save), 'btn--primary')),
      h('div', { class: 'form-actions' },
        button(T('Copy emails'), () => void copy(batch.emails.join('\n'))), button(T('Copy code'), () => void copy(batch.code)),
        batch.saved ? button(T('Undo this batch'), () => void run(async () => { await change('undo', { ids: batch.ids }); batch = null; message = T('Back on the waiting list. The code still works: turn it off under Access.'); }), 'btn--ghost') : null),
      h('p', { class: 'wait-emails small', dir: 'ltr', text: batch.emails.join(', ') }));
  }
  function tools() {
    const open = waiting();
    if (!open.length) return null;
    return h('form', { class: 'wait-tools', onsubmit: event => { event.preventDefault(); void letIn(); } },
      h('div', { class: 'form-actions' },
        button(T('Tick the next 20'), () => { ticked = new Set(open.slice(0, NEXT).map(row => row.id)); message = ''; render(); }),
        ticked.size ? button(T('Clear ticks'), () => { ticked.clear(); render(); }, 'btn--ghost') : null,
        h('span', { class: 'small num', role: 'status', text: F('{n} ticked', { n: ticked.size }) })),
      h('div', { class: 'form-actions' },
        h('label', { class: 'wait-days' }, h('span', { text: T('Days of access') }), h('input', { name: 'days', type: 'number', min: 1, max: 36500, step: 1, inputmode: 'numeric', value: days, oninput: event => { days = event.target.value; } })),
        h('button', { class: 'btn btn--primary', type: 'submit', disabled: busy, 'aria-busy': busy ? 'true' : undefined, text: T('Let this batch in') })),
      h('p', { class: 'muted small', text: T('This makes one code for the ticked emails. Nothing is sent: you copy the emails and the code.') }));
  }
  function person(row) {
    const sure = asking === row.id;
    return h('tr', {},
      h('td', {}, row.invitedAt ? null : h('input', { type: 'checkbox', checked: ticked.has(row.id), disabled: busy, 'aria-label': F('Choose {email}', row), 'data-tick': row.id,
        onchange: event => { if (event.target.checked) ticked.add(row.id); else ticked.delete(row.id); message = ''; render(); root.querySelector(`[data-tick="${row.id}"]`)?.focus(); } })),
      h('td', { class: 'cell-lead' }, h('bdi', { dir: 'ltr', text: row.email })),
      h('td', { class: 'nowrap', 'data-label': T('Joined'), text: day(row.createdAt) }),
      h('td', { 'data-label': T('Language'), text: T(row.language === 'ar' ? 'Arabic' : 'English') }),
      h('td', { class: 'cell-status' }, h('span', { class: 'pill', 'data-tone': row.hasAccount ? 'ok' : row.invitedAt ? undefined : 'warn', text: T(row.hasAccount ? 'Account made' : row.invitedAt ? 'Let in' : 'Waiting') })),
      h('td', { class: 'cell-action' }, sure
        ? h('div', { class: 'form-actions', role: 'group', 'aria-label': F('Remove {email} for good?', row) }, h('span', { class: 'small', text: F('Remove {email} for good?', row) }),
          button(T('Yes, remove'), () => void run(async () => { await change('remove', { ids: [row.id] }); asking = ''; message = T('Removed.'); }), 'btn--danger', { 'data-sure': '' }), button(T('Keep'), () => { asking = ''; render(); }, 'btn--ghost'))
        : h('div', { class: 'form-actions' },
          row.invitedAt && !row.hasAccount ? button(T('Undo'), () => void run(async () => { await change('undo', { ids: [row.id] }); message = T('Back on the waiting list. The code still works: turn it off under Access.'); }), 'btn--ghost', { 'aria-label': `${T('Undo')}: ${row.email}` }) : null,
          button(T('Remove'), () => { asking = row.id; render(); root.querySelector('[data-sure]')?.focus(); }, 'btn--ghost', { 'aria-label': `${T('Remove')}: ${row.email}` }))));
  }
  function list() {
    if (!signups.length) return h('p', { class: 'muted', text: T('Nobody has joined yet.') });
    return h('div', { class: 'table-wrap' }, h('table', { class: 'data cards' },
      h('thead', {}, h('tr', {}, ['', 'Email', 'Joined', 'Language', 'Status', 'Action'].map(label => h('th', { scope: 'col', text: label ? T(label) : '' })))),
      h('tbody', {}, signups.map(person))));
  }
  function render() {
    if (!root || !signups) return;
    root.replaceChildren(...[head(), counts(), result(), tools(), h('p', { class: 'small', role: 'status', 'data-wait-message': '', text: message }), list()].filter(Boolean));
  }

  window.Step1AdminWaitlist = {
    mount(target, supabase) {
      root = target; client = supabase;
      if (!styleNode) { styleNode = h('link', { rel: 'stylesheet', href: new URL('waitlist.css', SRC || location.href).href }); document.head.append(styleNode); }
      root.replaceChildren(head(), h('p', { class: 'muted', 'aria-busy': 'true', text: '…' }));
      void load();
    },
    unmount() {
      generation++;
      root?.replaceChildren();
      root = null; client = null; signups = null; ticked = new Set(); batch = null; asking = ''; message = ''; days = ''; busy = false;
    },
  };
})();
