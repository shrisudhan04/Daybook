/**
 * Onedesk Fill on web pages: a small "Fill with Onedesk" list under username and password boxes. Logins come
 * from Onedesk only when one is picked here, and only those saved for this site.
 */
(() => {
  if (window.__onedeskFill) return;
  window.__onedeskFill = true;

  const USERNAME = /user|e-?mail|login|identifier|account|signin|sign_in|phone or|mobile or/i;
  const NOT_A_LOGIN = /search|query|otp|one-time|one_time|captcha|coupon|promo|card|cvv|cvc/i;
  const TEXT_TYPES = new Set(['', 'text', 'email', 'tel']);

  const visible = (el) => {
    if (!el.isConnected || el.disabled || el.readOnly) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 30 || r.height < 12) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  const words = (el) =>
    [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), el.getAttribute('autocomplete'), el.labels?.[0]?.textContent]
      .filter(Boolean)
      .join(' ');
  const isPassword = (el) => el instanceof HTMLInputElement && el.type === 'password';
  const isText = (el) => el instanceof HTMLInputElement && TEXT_TYPES.has(el.type);
  const isUsername = (el) => {
    if (!isText(el) || NOT_A_LOGIN.test(words(el))) return false;
    const auto = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (auto.includes('one-time-code')) return false;
    return el.type === 'email' || auto.includes('username') || auto.includes('email') || USERNAME.test(words(el));
  };
  const scopeOf = (el) => el.form || el.closest('form, [role="form"], dialog, [role="dialog"]') || document;
  const inputs = (scope) => [...scope.querySelectorAll('input')].filter(visible);

  /** The username and password boxes that go with the box that was clicked. */
  function boxesFor(el) {
    const all = inputs(scopeOf(el));
    const passwords = all.filter(isPassword);
    let username = all.find(isUsername) || null;
    if (!username && passwords.length) {
      // No box marked as a username: the text box just before the password is.
      const before = all.slice(0, all.indexOf(passwords[0])).filter(isText);
      username = before[before.length - 1] || null;
    }
    return { username, password: passwords[0] || null };
  }

  /** True when the box is one a login goes in. */
  function isLoginBox(el) {
    if (!(el instanceof HTMLInputElement) || !visible(el)) return false;
    if (isPassword(el)) return (el.getAttribute('autocomplete') || '') !== 'new-password' || !!boxesFor(el).username;
    if (isUsername(el)) return true;
    return isText(el) && boxesFor(el).username === el && !!boxesFor(el).password;
  }

  /** Puts text in a box the way typing would, so the page's own code sees it. */
  function type(el, text) {
    if (!el || !text) return;
    el.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, text);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function fill(login, near) {
    const target = near && near.isConnected ? near : document.activeElement;
    const start = target instanceof HTMLInputElement ? target : inputs(document).find((i) => isPassword(i) || isUsername(i));
    if (!start) return false;
    const { username, password } = boxesFor(start);
    type(username, login.username);
    type(password, login.password);
    (password || username)?.focus();
    return !!(username || password);
  }

  // The list under the box, in its own shadow so the page's styles leave it alone.
  let host = null;
  let panel = null;
  let anchor = null;
  function close() {
    host?.remove();
    host = null;
    panel = null;
    anchor = null;
  }
  function place() {
    if (!host || !anchor) return;
    const r = anchor.getBoundingClientRect();
    host.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - 300))}px`;
    host.style.top = `${r.bottom + 4}px`;
  }
  function open(el) {
    if (anchor === el && host) return;
    close();
    anchor = el;
    host = document.createElement('onedesk-fill');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      .box{font:13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1f2533;background:#fff;border:1px solid #d6dbe6;
        border-radius:10px;box-shadow:0 8px 24px rgba(20,30,60,.18);width:280px;overflow:hidden}
      button{all:unset;box-sizing:border-box;display:flex;flex-direction:column;width:100%;padding:9px 12px;cursor:pointer}
      button:hover,button:focus-visible{background:#eef2fd}
      .head{flex-direction:row;align-items:center;gap:8px;font-weight:600;color:#2f55d4}
      .name{font-weight:600}.user{color:#5b6476;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .note{padding:9px 12px;color:#5b6476}
      .key{width:16px;height:16px;flex:none}
      @media (prefers-color-scheme: dark){.box{background:#1d2130;color:#e8ebf3;border-color:#343a4d}
        button:hover,button:focus-visible{background:#262c40}.head{color:#7f97f8}.user,.note{color:#a3abbd}}
    </style><div class="box" role="listbox" aria-label="Onedesk"></div>`;
    panel = root.querySelector('.box');
    const ask = document.createElement('button');
    ask.className = 'head';
    ask.innerHTML = `<svg class="key" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M17 6l3 3M15 8l2 2"/></svg><span>Fill with Onedesk</span>`;
    ask.addEventListener('mousedown', (e) => e.preventDefault());
    ask.addEventListener('click', () => askOnedesk());
    panel.append(ask);
    document.documentElement.append(host);
    place();
  }
  function note(text) {
    if (!panel) return;
    panel.replaceChildren(Object.assign(document.createElement('div'), { className: 'note', textContent: text }));
  }

  const SAY = {
    offline: 'Onedesk isn’t running on this computer. Open it, then try again.',
    unpaired: 'Pair this add-on first: click the Onedesk icon in the browser toolbar.',
    locked: 'Unlock Passwords in Onedesk, then try again.',
    none: 'No login is saved in Onedesk for this site.',
  };

  function askOnedesk() {
    const near = anchor;
    note('Asking Onedesk… If Passwords are locked, unlock them in Onedesk.');
    chrome.runtime.sendMessage({ type: 'logins' }, (out) => {
      if (!panel || anchor !== near) return;
      if (chrome.runtime.lastError || !out) return note('Onedesk couldn’t be reached.');
      if (out.status !== 'ok') return note(SAY[out.status] || out.error || 'Onedesk couldn’t fill this.');
      if (!out.logins?.length) return note(SAY.none);
      panel.replaceChildren(
        ...out.logins.map((login) => {
          const b = document.createElement('button');
          b.setAttribute('role', 'option');
          b.append(
            Object.assign(document.createElement('span'), { className: 'name', textContent: login.name }),
            Object.assign(document.createElement('span'), { className: 'user', textContent: login.username || 'No username' }),
          );
          b.addEventListener('mousedown', (e) => e.preventDefault());
          b.addEventListener('click', () => {
            fill(login, near);
            close();
          });
          return b;
        }),
      );
    });
  }

  document.addEventListener(
    'focusin',
    (e) => {
      const el = e.composedPath()[0];
      if (host && e.composedPath().includes(host)) return;
      if (isLoginBox(el)) open(el);
      else close();
    },
    true,
  );
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (host && !e.composedPath().includes(host) && e.composedPath()[0] !== anchor) close();
    },
    true,
  );
  document.addEventListener('keydown', (e) => e.key === 'Escape' && close(), true);
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);

  // "Fill" in the toolbar pop-up fills the box that has focus, or the first login form on the page.
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type !== 'fill' || window !== window.top) return undefined;
    reply({ filled: fill(msg.login, anchor) });
    return undefined;
  });
})();
