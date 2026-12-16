// Microsoft sign-in for Excel files online. Runs here and not in the page: Microsoft gives long-lived sign-ins to
// desktop apps only when the code is swapped for tokens outside a web page.
//
// The sign-in page opens in the default browser and comes back to a one-time address on this PC (http://localhost
// with a free port), which hands the code over and closes.
const http = require('node:http');
const crypto = require('node:crypto');

const AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const WAIT_MS = 5 * 60 * 1000;

const base64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function tokens(form) {
  const res = await fetch(`${AUTHORITY}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) return { error: out.error_description || out.error || `Microsoft answered ${res.status}` };
  return out;
}

function setUpMicrosoft({ ipcMain, shell }) {
  let pending = null;

  ipcMain.handle('ms:sign-in', async (_event, clientId, scope) => {
    pending?.close();
    const verifier = base64url(crypto.randomBytes(48));
    const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
    const state = base64url(crypto.randomBytes(16));
    const server = http.createServer();
    pending = server;
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const redirect = `http://localhost:${server.address().port}`;
    try {
      const code = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('The Microsoft sign-in took too long. Try again.')), WAIT_MS);
        server.on('close', () => {
          clearTimeout(timer);
          reject(new Error('cancelled'));
        });
        server.on('request', (req, res) => {
          const url = new URL(req.url, redirect);
          if (url.pathname !== '/') {
            res.writeHead(404).end();
            return;
          }
          const ok = url.searchParams.get('state') === state && url.searchParams.get('code');
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            `<!doctype html><meta charset="utf-8"><title>Onedesk</title><body style="font:16px system-ui;padding:48px;text-align:center">` +
              (ok ? 'Signed in. You can close this tab and go back to Onedesk.' : 'The sign-in didn’t finish. Go back to Onedesk and try again.') +
              '</body>',
          );
          clearTimeout(timer);
          if (ok) resolve(url.searchParams.get('code'));
          else reject(new Error(url.searchParams.get('error_description') || 'The Microsoft sign-in didn’t finish.'));
        });
        const query = new URLSearchParams({
          client_id: clientId,
          response_type: 'code',
          redirect_uri: redirect,
          scope,
          code_challenge: challenge,
          code_challenge_method: 'S256',
          state,
          prompt: 'select_account',
        });
        shell.openExternal(`${AUTHORITY}/authorize?${query}`);
      });
      return await tokens({ client_id: clientId, grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier, scope });
    } catch (err) {
      return { error: err.message };
    } finally {
      server.close();
      if (pending === server) pending = null;
    }
  });

  ipcMain.handle('ms:refresh', (_event, clientId, scope, refreshToken) =>
    tokens({ client_id: clientId, grant_type: 'refresh_token', refresh_token: refreshToken, scope }).catch((err) => ({ error: err.message })),
  );
}

module.exports = { setUpMicrosoft };
