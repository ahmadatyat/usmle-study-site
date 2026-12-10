/* Messages > Product updates (inbox package).
   window.Step1AdminUpdates = { mount(root, client), unmount() }.
   Sends one in-app inbox item to a chosen audience through the owner-only
   public.inbox_publish_update RPC and lists recent sends from
   public.inbox_recent_updates. Every draft carries its own request id, so a
   second click or a retry after a lost answer never sends twice.
   All text is set with textContent; runtime text goes through Step1AdminI18n. */
(() => {
  'use strict';
  const I = window.Step1AdminI18n || { t: text => text, f: (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => (vars?.[k] ?? '')) };
  const T = text => I.t(text);
  const F = (template, vars) => I.f(template, vars);
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const AUDIENCES = [
    ['all', 'Everyone'],
    ['new', 'Accounts from the last 30 days'],
    ['feature', 'Accounts with a feature'],
    ['team', 'One study team'],
    ['user', 'One account'],
  ];
  const FEATURES = [
    ['planning', 'Planning'], ['resources', 'Resources'], ['exams', 'Exams'],
    ['flashcards', 'Flashcards'], ['avatar', 'Avatar'], ['team', 'Team'],
  ];

  let root = null;
  let client = null;
  let version = 0;
  let requestId = null;
  let sending = false;
  let nodes = {};

  function make(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'text') node.textContent = value;
      else if (key === 'className') node.className = value;
      else if (key in node && typeof node[key] !== 'function' && key !== 'list') node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  }
  // The visible text names the control on its own (a wrapping label would also
  // read out a select's options or the character counter); the hint describes it.
  function field(label, control, hint) {
    const name = make('span', { id: `${control.id}-name`, text: T(label) });
    control.setAttribute('aria-labelledby', name.id);
    if (hint) {
      hint.id = `${control.id}-hint`;
      control.setAttribute('aria-describedby', hint.id);
    }
    return make('label', {}, [name, control, ...(hint ? [hint] : [])]);
  }
  const count = value => new Intl.NumberFormat(document.documentElement.lang === 'ar' ? 'ar-JO-u-nu-latn' : 'en-GB').format(Number(value) || 0);
  const when = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(document.documentElement.lang === 'ar' ? 'ar' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  };
  const newRequest = () => (window.crypto?.randomUUID ? window.crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ (window.crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));
  const report = (ok, error) => document.dispatchEvent(new CustomEvent('step1admin:function', { detail: { name: 'inbox updates', ok, error } }));

  function missing(error) {
    return error && (error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message || ''));
  }
  function denied(error) {
    return error && (error.code === '42501' || /owner access required/i.test(error.message || ''));
  }
  /** Server messages from inbox_publish_update are already written for people; anything else gets a fixed line. */
  function readable(error) {
    if (missing(error)) return T('Product updates are not available on this server yet. Apply the inbox migration first.');
    if (denied(error)) return T('Only the site owner can send product updates.');
    const known = ['Enter a title of 1-120 characters', 'Keep the message under 2000 characters', 'Links must be a path inside step1tasks, such as /plan',
      'Unknown audience', 'Choose a team', 'Choose an account', 'Choose a feature', 'This audience has no confirmed accounts'];
    const hit = known.find(text => (error?.message || '').includes(text));
    return hit ? T(hit) : T('The update could not be sent. Check your connection and try again.');
  }

  function say(text, tone) {
    nodes.message.textContent = text;
    if (tone) nodes.message.dataset.tone = tone; else delete nodes.message.dataset.tone;
  }

  function audienceChanged() {
    const segment = nodes.audience.value;
    nodes.featureLabel.hidden = segment !== 'feature';
    nodes.targetLabel.hidden = segment !== 'team' && segment !== 'user';
    nodes.target.required = !nodes.targetLabel.hidden;
    nodes.targetName.textContent = T(segment === 'team' ? 'Team ID' : 'Account ID');
    draftChanged();
  }

  // Any edit makes a new draft: the next send gets a fresh request id.
  function draftChanged() {
    requestId = null;
    refreshButton();
  }
  function refreshButton() {
    const title = nodes.title.value.trim();
    nodes.titleCount.textContent = F('{n}/120', { n: count(title.length) });
    nodes.send.disabled = sending || !client || !title || nodes.form.dataset.unavailable === 'true';
  }

  function target() {
    const segment = nodes.audience.value;
    if (segment === 'feature') return nodes.feature.value;
    if (segment === 'team' || segment === 'user') return nodes.target.value.trim();
    return null;
  }

  function validate() {
    const title = nodes.title.value.trim();
    const link = nodes.link.value.trim();
    const segment = nodes.audience.value;
    if (!title) return { control: nodes.title, text: T('Enter a title.') };
    if (title.length > 120) return { control: nodes.title, text: T('Enter a title of 1-120 characters') };
    if (nodes.body.value.trim().length > 2000) return { control: nodes.body, text: T('Keep the message under 2000 characters') };
    if (link && (!link.startsWith('/') || link.startsWith('//') || /\s/.test(link))) return { control: nodes.link, text: T('Links must be a path inside step1tasks, such as /plan') };
    if ((segment === 'team' || segment === 'user') && !UUID.test(target() || '')) {
      return { control: nodes.target, text: T(segment === 'team' ? 'Paste the team’s ID (a UUID).' : 'Paste the account’s ID (a UUID).') };
    }
    return null;
  }

  async function send(event) {
    event.preventDefault();
    if (sending || !client) return;
    const problem = validate();
    if (problem) {
      say(problem.text);
      problem.control.setAttribute('aria-invalid', 'true');
      problem.control.focus();
      return;
    }
    for (const control of [nodes.title, nodes.body, nodes.link, nodes.target]) control.removeAttribute('aria-invalid');
    const audienceText = nodes.audience.selectedOptions[0]?.textContent || '';
    const confirm = window.Step1AdminConfirm;
    const question = { title: T('Send this update?'), body: F('“{title}” goes to every inbox in: {audience}. It cannot be unsent.', { title: nodes.title.value.trim(), audience: audienceText }), action: T('Send update') };
    const yes = typeof confirm === 'function' ? await confirm(question) : window.confirm(`${question.title}\n\n${question.body}`);
    if (!yes || !client) return;
    requestId = requestId || newRequest();
    sending = true;
    const current = version;
    nodes.send.disabled = true;
    nodes.send.textContent = T('Sending…');
    say(T('Sending…'), 'info');
    try {
      const { data, error } = await client.rpc('inbox_publish_update', {
        p_request: requestId,
        p_title: nodes.title.value.trim(),
        p_body: nodes.body.value.trim(),
        p_link: nodes.link.value.trim() || null,
        p_segment: nodes.audience.value,
        p_target: target(),
      });
      if (current !== version) return;
      if (error) {
        report(!missing(error) && !denied(error), error.message);
        say(readable(error));
        return;
      }
      report(true);
      say(data?.alreadySent
        ? F('Already sent to {n} accounts. Nothing was sent twice.', { n: count(data?.audience) })
        : F('Sent to {n} accounts.', { n: count(data?.inserted) }), 'info');
      nodes.form.reset();
      audienceChanged();
      void loadRecent();
    } catch {
      if (current === version) say(T('The update could not be sent. Check your connection and try again.'));
    } finally {
      if (current === version) {
        sending = false;
        nodes.send.textContent = T('Send update');
        // Keep the request id: if the answer was lost, a retry of the same
        // draft is recognised by the server and cannot send twice.
        refreshButton();
      }
    }
  }

  async function loadRecent() {
    if (!client) return;
    const current = version;
    nodes.refresh.disabled = true;
    nodes.recentStatus.textContent = T('Loading recent updates…');
    try {
      const { data, error } = await client.rpc('inbox_recent_updates');
      if (current !== version) return;
      if (error) {
        nodes.recent.replaceChildren();
        nodes.recentStatus.textContent = readable(error);
        report(!missing(error), error.message);
        if (missing(error)) { nodes.form.dataset.unavailable = 'true'; refreshButton(); say(readable(error), 'info'); }
        return;
      }
      report(true);
      const rows = Array.isArray(data) ? data : [];
      nodes.recentStatus.textContent = rows.length ? '' : T('No product updates sent yet.');
      nodes.recent.replaceChildren(...rows.map(row => {
        const segment = AUDIENCES.find(([value]) => value === row.segment)?.[1] || row.segment || '';
        return make('li', {}, [
          make('strong', { text: String(row.title || '') , dir: 'auto' }),
          make('span', { className: 'small muted', text: ` · ${T(segment)} · ${when(row.sentAt)} · ${F('{read} of {n} read', { read: count(row.read), n: count(row.recipients) })}` }),
        ]);
      }));
    } catch {
      if (current === version) nodes.recentStatus.textContent = T('Recent updates could not load. Try again.');
    } finally {
      if (current === version) nodes.refresh.disabled = false;
    }
  }

  function build() {
    const id = name => `inbox-updates-${name}`;
    nodes.title = make('input', { id: id('title'), required: true, maxLength: 120, autocomplete: 'off' });
    nodes.titleCount = make('span', { className: 'small muted', 'aria-live': 'off' });
    nodes.body = make('textarea', { id: id('body'), rows: 4, maxLength: 2000 });
    nodes.link = make('input', { id: id('link'), placeholder: '/plan', autocomplete: 'off', spellcheck: false, inputMode: 'url', dir: 'ltr' });
    nodes.audience = make('select', { id: id('audience') }, AUDIENCES.map(([value, label]) => make('option', { value, text: T(label) })));
    nodes.feature = make('select', { id: id('feature') }, FEATURES.map(([value, label]) => make('option', { value, text: T(label) })));
    nodes.targetName = make('span', { id: 'inbox-updates-target-name', text: T('Team ID') });
    nodes.target = make('input', { id: id('target'), autocomplete: 'off', spellcheck: false, dir: 'ltr', placeholder: '00000000-0000-4000-8000-000000000000' });
    nodes.featureLabel = field('Feature', nodes.feature);
    nodes.target.setAttribute('aria-labelledby', 'inbox-updates-target-name');
    nodes.targetLabel = make('label', {}, [nodes.targetName, nodes.target]);
    nodes.send = make('button', { type: 'submit', className: 'btn btn--primary', text: T('Send update'), disabled: true });
    nodes.message = make('p', { className: 'notice', role: 'status' });
    nodes.form = make('form', { className: 'form', noValidate: true }, [
      make('div', { className: 'field-row' }, [field('Audience', nodes.audience), nodes.featureLabel, nodes.targetLabel]),
      field('Title', nodes.title, nodes.titleCount),
      field('Message (optional)', nodes.body),
      field('Link inside step1tasks (optional)', nodes.link, make('span', { className: 'small muted', text: T('A path such as /plan or /flashcards. Students open it from the update.') })),
      make('div', { className: 'form-actions' }, [nodes.send]),
      nodes.message,
    ]);
    nodes.refresh = make('button', { type: 'button', className: 'btn btn--small', text: T('Refresh') });
    nodes.recentStatus = make('p', { className: 'small muted', role: 'status' });
    nodes.recent = make('ul', { className: 'campaigns' });
    const heading = make('h2', { id: id('title-heading'), text: T('Product updates') });
    root.removeAttribute('aria-label');
    root.setAttribute('aria-labelledby', heading.id);
    root.replaceChildren(
      make('div', { className: 'panel-head' }, [make('div', {}, [heading, make('p', { text: T('Sends an in-app update to student inboxes. Push follows each student’s own settings.') })])]),
      nodes.form,
      make('div', { className: 'panel-head panel-head--sub' }, [make('div', {}, [make('h3', { text: T('Recent updates') })]), nodes.refresh]),
      nodes.recentStatus,
      nodes.recent,
    );
    nodes.audience.addEventListener('change', audienceChanged);
    for (const control of [nodes.title, nodes.body, nodes.link, nodes.target, nodes.feature]) {
      control.addEventListener('input', () => { control.removeAttribute('aria-invalid'); draftChanged(); });
    }
    nodes.form.addEventListener('submit', send);
    nodes.refresh.addEventListener('click', () => void loadRecent());
    audienceChanged();
  }

  function mount(nextRoot, nextClient) {
    if (root) unmount();
    root = nextRoot;
    client = nextClient;
    version++;
    sending = false;
    requestId = null;
    build();
    draftChanged();
    void loadRecent();
  }

  function unmount() {
    version++;
    if (root) {
      root.replaceChildren();
      root.removeAttribute('aria-labelledby');
      root.setAttribute('aria-label', T('Product updates'));
    }
    root = null;
    client = null;
    sending = false;
    requestId = null;
    nodes = {};
  }

  window.Step1AdminUpdates = { mount, unmount };
})();
