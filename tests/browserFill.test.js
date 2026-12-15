import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { setUpBrowserFill } = require('../electron/browser-fill.cjs');

const PORT = 47899;
const ORIGIN = `chrome-extension://${'a'.repeat(32)}`;

/** A stand-in for Electron's ipcMain and for the page, which answers with made-up logins. */
function fakeApp({ unlocked = true } = {}) {
  const on = {};
  const handle = {};
  const ipcMain = { on: (c, fn) => (on[c] = fn), handle: (c, fn) => (handle[c] = fn) };
  const sent = [];
  const send = (channel, ...args) => {
    sent.push(channel);
    if (channel === 'fill:request') {
      const [id, url] = args;
      setTimeout(() => {
        if (!unlocked) return on['fill:reply'](null, id, { status: 'locked' });
        const logins = url.includes('example.com') ? [{ name: 'Made-up mail', username: 'made.up@example.com', password: 'made-up' }] : [];
        on['fill:reply'](null, id, { status: 'ok', logins });
      }, 5);
    }
  };
  return { ipcMain, on, handle, sent, send };
}

const post = (route, body, { origin = ORIGIN, token } = {}) =>
  fetch(`http://127.0.0.1:${PORT}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  }).then(async (r) => ({ status: r.status, body: await r.json() }));

let fill;
let folder;
async function start(opts) {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'onedesk-fill-'));
  const app = fakeApp(opts);
  fill = setUpBrowserFill({ ipcMain: app.ipcMain, folder, send: app.send, show: () => {}, addOnFolder: folder, openFolder: () => '', port: PORT });
  await fill.ready;
  app.on['fill:ready']();
  return app;
}
afterEach(async () => {
  await fill?.close();
  fill = null;
});

describe('browser fill', () => {
  it('pairs only with the code shown in Onedesk, then gives only that site’s logins', async () => {
    const app = await start();
    expect((await post('/logins', { url: 'https://mail.example.com/' })).status).toBe(401);
    expect((await post('/pair', { code: 'WRONG-CODE' })).status).toBe(403);
    const code = await app.handle['fill:new-code']();
    const paired = await post('/pair', { code: code.toLowerCase() });
    expect(paired.status).toBe(200);
    const token = paired.body.token;
    expect(fs.readFileSync(path.join(folder, 'browser-fill.json'), 'utf8')).not.toContain(token);
    expect((await post('/pair', { code })).status).toBe(403); // a code works once

    const mail = await post('/logins', { url: 'https://mail.example.com/' }, { token });
    expect(mail.body).toEqual({ status: 'ok', logins: [{ name: 'Made-up mail', username: 'made.up@example.com', password: 'made-up' }] });
    const other = await post('/logins', { url: 'https://other.example.org/' }, { token });
    expect(other.body.logins).toEqual([]);

    // Another add-on can't use the pairing, and a web page can't ask at all.
    expect((await post('/logins', { url: 'https://mail.example.com/' }, { token, origin: `chrome-extension://${'b'.repeat(32)}` })).status).toBe(401);
    expect((await post('/logins', { url: 'https://mail.example.com/' }, { token, origin: 'https://evil.example' })).status).toBe(403);

    await post('/unpair', {}, { token });
    expect((await post('/logins', { url: 'https://mail.example.com/' }, { token })).status).toBe(401);
  });

  it('stops a code after five wrong tries', async () => {
    const app = await start();
    const code = await app.handle['fill:new-code']();
    for (let i = 0; i < 5; i += 1) await post('/pair', { code: 'AAAA-AAAA' });
    expect((await post('/pair', { code })).status).toBe(403);
  });

  it('says locked when Passwords stay locked', async () => {
    const app = await start({ unlocked: false });
    const { body } = await post('/pair', { code: await app.handle['fill:new-code']() });
    const out = await post('/logins', { url: 'https://mail.example.com/' }, { token: body.token });
    expect(out.body).toEqual({ status: 'locked' });
  });
});
