(function () {
  /* Login-CSRF gate for /auth/callback/ (inlined by postbuild.py, CSP-hashed).
     The callback page accepts any access/refresh token pair in the URL fragment,
     so a crafted link could silently sign a visitor into someone else's account.
     Before the app sees such tokens, show which account the link opens and ask.
     PKCE ?code= links are bound to this browser and pass through untouched. */
  var access, refresh, type;
  try {
    if (!location.hash || location.hash.indexOf('access_token=') < 0) return;
    var params = new URLSearchParams(location.hash.slice(1));
    access = params.get('access_token');
    refresh = params.get('refresh_token');
    type = params.get('type') || '';
    if (!access || !refresh) return;
  } catch (e) { return; }

  var KEY = 'step1-auth-link-confirmed';
  var fingerprint = access.slice(-32);
  try {
    if (sessionStorage.getItem(KEY) === fingerprint) { sessionStorage.removeItem(KEY); return; }
  } catch (e) {}

  var fragment = location.hash;
  var here = location.pathname + location.search;
  history.replaceState(null, '', here);
  var root = document.documentElement;
  root.setAttribute('data-step1-auth-gate', '');
  var style = document.createElement('style');
  style.textContent = 'html[data-step1-auth-gate] body>:not(#step1-auth-gate){visibility:hidden!important}';
  (document.head || root).appendChild(style);

  var email = '';
  try {
    var part = access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    var bytes = Uint8Array.from(atob(part), function (c) { return c.charCodeAt(0); });
    email = String(JSON.parse(new TextDecoder().decode(bytes)).email || '').slice(0, 254);
  } catch (e) {}
  var google = new URLSearchParams(location.search).get('intent') === 'google';
  var recovery = type === 'recovery';

  function el(tag, css, text) {
    var node = document.createElement(tag);
    if (css) node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  }

  function render() {
    if (document.getElementById('step1-auth-gate')) return;
    var ar = root.lang === 'ar';
    var t = ar ? {
      title: recovery ? 'إعادة تعيين كلمة المرور؟' : google ? 'المتابعة باستخدام Google؟' : 'تسجيل الدخول من رابط البريد؟',
      body: recovery ? 'يتيح لك هذا الرابط تعيين كلمة مرور جديدة للحساب:' : 'سيُسجَّل دخول هذا المتصفح إلى حساب step1tasks التالي:',
      unknown: 'حساب غير معروف',
      hint: 'تابع فقط إذا كان هذا حسابك وطلبت هذا الرابط بنفسك. إن لم تطلبه، اختر «إلغاء» ولن يتغيّر شيء.',
      go: 'متابعة', cancel: 'إلغاء',
      blocked: 'منع المتصفح حفظ التأكيد. سجّل الدخول بكلمة المرور بدلًا من ذلك.'
    } : {
      title: recovery ? 'Reset your password?' : google ? 'Continue with Google?' : 'Sign in from this email link?',
      body: recovery ? 'This link lets you set a new password for:' : 'This link signs this browser in to the step1tasks account:',
      unknown: 'an unknown account',
      hint: 'Only continue if this is your account and you asked for this link. If you didn’t, choose Cancel and nothing will change.',
      go: 'Continue', cancel: 'Cancel',
      blocked: 'Your browser blocked the confirmation. Sign in with your password instead.'
    };
    var gate = el('section', 'position:fixed;inset:0;z-index:4000;display:grid;place-items:center;padding:20px;box-sizing:border-box;background:var(--background,#f4f7f6);color:var(--text,#15332e);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Arabic",Tahoma,sans-serif');
    gate.id = 'step1-auth-gate';
    gate.setAttribute('role', 'dialog');
    gate.setAttribute('aria-modal', 'true');
    gate.setAttribute('aria-labelledby', 'step1-auth-gate-title');
    var card = el('div', 'width:min(440px,100%);box-sizing:border-box;padding:26px;border:1px solid var(--line,#cbd5d1);border-radius:18px;background:var(--surface-strong,#fff);box-shadow:0 18px 60px rgba(0,0,0,.16)');
    var title = el('h1', 'font-size:21px;line-height:1.3;margin:0 0 10px;outline:none', t.title);
    title.id = 'step1-auth-gate-title';
    title.tabIndex = -1;
    var body = el('p', 'margin:0 0 6px', t.body);
    var who = el('p', 'margin:0 0 14px;font-weight:700;overflow-wrap:anywhere', email || t.unknown);
    who.dir = 'ltr';
    if (ar) who.style.textAlign = 'right';
    var hint = el('p', 'margin:0 0 20px;font-size:14px;color:var(--muted,#55605d)', t.hint);
    var row = el('div', 'display:flex;gap:10px;flex-wrap:wrap');
    var go = el('button', 'min-height:44px;padding:10px 18px;border:0;border-radius:10px;background:var(--green,#087f6b);color:var(--on-accent,#fff);font:inherit;font-weight:600;cursor:pointer', t.go);
    var cancel = el('button', 'min-height:44px;padding:10px 18px;border:1px solid var(--line,#cbd5d1);border-radius:10px;background:transparent;color:inherit;font:inherit;cursor:pointer', t.cancel);
    go.type = cancel.type = 'button';
    function leave() {
      try { sessionStorage.removeItem(KEY); } catch (e) {}
      location.replace('/usmle-study-site/sign-in/');
    }
    go.addEventListener('click', function () {
      try { sessionStorage.setItem(KEY, fingerprint); } catch (e) { hint.textContent = t.blocked; return; }
      history.replaceState(null, '', here + fragment);
      location.reload();
    });
    cancel.addEventListener('click', leave);
    gate.addEventListener('keydown', function (event) { if (event.key === 'Escape') leave(); });
    row.append(go, cancel);
    card.append(title, body, who, hint, row);
    gate.append(card);
    document.body.append(gate);
    title.focus();
  }
  if (document.body) render(); else document.addEventListener('DOMContentLoaded', render);
})();
