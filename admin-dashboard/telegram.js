/* Messages > Announcement: Telegram status, recent campaigns and the send form.
   Runtime text goes through Step1AdminI18n; numbers sit in <bdi> so Arabic
   lines keep their order. Each adminStatus answer is reported to the console's
   System > Functions list (event `step1admin:function`). */
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const I = window.Step1AdminI18n || { t: text => text, f: (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => (vars?.[k] ?? '')) };
  const T = text => I.t(text);
  const F = (template, vars) => I.f(template, vars);

  let client = null;
  let version = 0;
  let data = null;
  let requestId = null;
  let pending = false;
  const form = el('telegram-announcement-form');

  /** Fill `node` with a translated template; each {slot} becomes an isolated <bdi>. */
  function fill(node, template, vars) {
    const parts = T(template).split(/\{(\w+)\}/);
    node.replaceChildren(...parts.map((part, i) => {
      if (i % 2 === 0) return document.createTextNode(part);
      const bdi = document.createElement('bdi');
      bdi.textContent = String(vars[part] ?? '');
      return bdi;
    }));
    return node;
  }
  const count = value => new Intl.NumberFormat(document.documentElement.lang === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB').format(Number(value) || 0);
  const say = text => { el('telegram-message').textContent = text; };
  const report = (ok, error) => document.dispatchEvent(new CustomEvent('step1admin:function', { detail: { name: 'telegram', ok, error } }));

  async function call(body) {
    const result = await client.functions.invoke('telegram', { body });
    if (result.error) {
      let message = T('Telegram is unavailable. Try again.');
      try { message = (await result.error.context.json()).error || message; } catch { /* Fixed fallback. */ }
      const error = new Error(message);
      error.status = Number(result.error.context?.status) || 0;
      throw error;
    }
    if (result.data?.error) throw new Error(result.data.error);
    return result.data;
  }

  function audience() {
    const type = el('telegram-audience').value;
    el('telegram-target-label').hidden = type === 'all';
    el('telegram-target').required = type !== 'all';
    el('telegram-groups').disabled = type === 'user';
    if (type === 'user') el('telegram-groups').checked = false;
    const choices = type === 'team' ? data?.teams ?? [] : data?.users ?? [];
    el('telegram-target').replaceChildren(...choices.map(item => {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.name ?? item.email;
      return option;
    }));
  }

  function clear() {
    version++;
    client = null;
    data = null;
    pending = false;
    requestId = null;
    form.reset();
    say('');
    el('telegram-campaigns').replaceChildren();
    el('telegram-send').disabled = true;
    el('telegram-health').textContent = '';
    audience();
  }

  async function load(nextClient) {
    client = nextClient;
    const current = ++version;
    try {
      const result = await call({ action: 'adminStatus' });
      if (current !== version) return;
      data = result;
      report(true);
      const health = el('telegram-health');
      if (result.health?.webhookRegistered) fill(health, 'Telegram ready · {bot}', { bot: `@${result.health.botUsername ?? ''}` });
      else health.textContent = T('Telegram backend needs setup.');
      el('telegram-send').disabled = pending;
      audience();
      el('telegram-campaigns').replaceChildren(...(result.campaigns || []).map(c => {
        const li = document.createElement('li');
        return fill(li, '{title}: {sent} sent · {pending} queued · {failed} failed · {skipped} skipped', {
          title: c.title, sent: count(c.sent), pending: count(c.pending), failed: count(c.failed), skipped: count(c.skipped ?? 0),
        });
      }));
    } catch (error) {
      if (current !== version) return;
      report(false, error.status ? F('HTTP {status}', { status: error.status }) : String(error.message || '').slice(0, 120));
      say(error.message);
    }
  }

  el('telegram-audience').addEventListener('change', audience);
  form.addEventListener('input', () => { requestId = null; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!client || pending) return;
    // Only spaces is empty: the field itself says so, before anything is asked or sent.
    for (const field of [el('telegram-title'), el('telegram-text')]) {
      field.value = field.value.trim();
      if (!field.reportValidity()) return;
    }
    const current = version;
    const target = el('telegram-audience').value;
    const body = {
      action: 'announce', requestId: requestId ?? crypto.randomUUID(), audience: target,
      target: target === 'all' ? null : el('telegram-target').value,
      title: el('telegram-title').value, text: el('telegram-text').value,
      inbox: el('telegram-inbox').checked, private: el('telegram-private').checked, groups: el('telegram-groups').checked,
    };
    if (!body.inbox && !body.private && !body.groups) { say(T('Choose at least one delivery channel.')); return; }
    if (body.audience === 'all' && window.Step1AdminConfirm && !(await window.Step1AdminConfirm({
      title: T('Send to all students?'),
      body: F('“{title}” goes to every student through the channels you chose. It cannot be recalled once sent.', { title: body.title }),
      action: T('Send to everyone'), typed: 'send',
    }))) return;
    if (current !== version) return;
    requestId = body.requestId;
    pending = true;
    el('telegram-send').disabled = true;
    say(T('Sending…'));
    try {
      const result = await call(body);
      if (current !== version) return;
      if (result.alreadyQueued) say(T('This announcement was already queued.'));
      else fill(el('telegram-message'), '{inbox} inbox messages delivered · {telegram} Telegram messages queued. Allow about one minute.', { inbox: count(result.inbox), telegram: count(result.telegram) });
      form.reset();
      requestId = null;
      audience();
    } catch (error) {
      if (current === version) say(error.message);
    } finally {
      if (current === version) { pending = false; el('telegram-send').disabled = false; }
    }
  });
  el('telegram-refresh').addEventListener('click', () => { if (client) void load(client); });
  window.TelegramAdmin = { load, clear };
})();
