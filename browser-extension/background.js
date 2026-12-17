/**
 * Onedesk Fill: talks to the Onedesk app on this computer (electron/browser-fill.cjs), at 127.0.0.1 only.
 * The logins asked for are always those of the page asking: the address comes from the browser, never from
 * the page. Onedesk answers only this add-on, once paired with a code shown in Onedesk.
 */
const ONEDESK = 'http://127.0.0.1:47811';

async function call(path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(ONEDESK + path, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch {
    return { status: 'offline' };
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    await chrome.storage.local.remove('token');
    return { status: 'unpaired' };
  }
  if (!res.ok) return { status: 'error', error: data.error || "Onedesk couldn't do that." };
  return data;
}

async function savedToken() {
  return (await chrome.storage.local.get('token')).token || null;
}

async function handle(msg, sender) {
  // The add-on's own page: its toolbar pop-up, or the same page opened in a tab (when the toolbar icon can't be
  // used, e.g. in a browser an organisation manages). No website can be or open one, so pairing stays safe.
  const ownPage = (sender.url || '').startsWith(chrome.runtime.getURL(''));
  const fromPopup = sender.id === chrome.runtime.id && (!sender.tab || ownPage);
  if (msg.type === 'logins') {
    const url = fromPopup ? msg.url : sender.url;
    if (!/^https?:/i.test(url || '')) return { status: 'none' };
    const token = await savedToken();
    if (!token) return { status: 'unpaired' };
    return call('/logins', { url }, token);
  }
  if (!fromPopup) return { status: 'error', error: 'Not allowed.' };
  if (msg.type === 'status') return { paired: !!(await savedToken()) };
  if (msg.type === 'pair') {
    const out = await call('/pair', { code: String(msg.code || '') });
    if (out.token) {
      await chrome.storage.local.set({ token: out.token });
      return { status: 'ok' };
    }
    return out;
  }
  if (msg.type === 'unpair') {
    const token = await savedToken();
    if (token) await call('/unpair', {}, token);
    await chrome.storage.local.remove('token');
    return { status: 'ok' };
  }
  return { status: 'error', error: 'Unknown request.' };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  handle(msg || {}, sender).then(reply, (err) => reply({ status: 'error', error: String(err?.message || err) }));
  return true;
});
