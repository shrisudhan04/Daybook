/**
 * The Onedesk Fill browser add-on (browser-extension/) asks this for the logins of the site it is on.
 *
 * It listens on 127.0.0.1 only, answers only browser add-ons (never web pages), and only an add-on paired with a
 * code shown in Onedesk (Passwords > Fill in your browser). Only a hash of each pairing is kept. The logins come
 * from the page, where the vault is unlocked: when it is locked, Onedesk comes up on Passwords and the add-on
 * waits until it is unlocked. Only the logins of the site asked about are given.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const PORT = 47811;
const CODE_LIFE_MS = 10 * 60 * 1000;
const CODE_TRIES = 5;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WAIT_FOR_PAGE_MS = 15 * 1000;
const WAIT_FOR_UNLOCK_MS = 2 * 60 * 1000;
const MAX_BODY = 4096;
const EXTENSION = /^chrome-extension:\/\/[a-p]{32}$/;

const hash = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

/**
 * ipcMain: Electron's (or a stand-in in tests). folder: where pairings are kept. send(channel, ...args) talks to
 * the page; show() brings Onedesk up. Returns { close, port } once listening.
 */
function setUpBrowserFill({ ipcMain, folder, send, show, addOnFolder, openFolder, port = PORT }) {
  const listFile = path.join(folder, 'browser-fill.json');
  let paired = [];
  try {
    paired = JSON.parse(fs.readFileSync(listFile, 'utf8')).filter((p) => p && typeof p.hash === 'string');
  } catch {
    // none yet
  }
  const keep = () => fs.writeFileSync(listFile, JSON.stringify(paired));
  let code = null; // { value, until, tries }
  let pageReady = false;
  const waitingForPage = [];
  const pending = new Map();
  let nextId = 1;
  let problem = '';

  const findPairing = (token, origin) => {
    const h = hash(token);
    return paired.find((p) => crypto.timingSafeEqual(Buffer.from(p.hash), Buffer.from(h)) && p.origin === origin);
  };

  function whenPageReady() {
    if (pageReady) return Promise.resolve(true);
    show();
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), WAIT_FOR_PAGE_MS);
      waitingForPage.push(() => {
        clearTimeout(timer);
        resolve(true);
      });
    });
  }

  async function loginsFor(url) {
    if (!(await whenPageReady())) return { status: 'locked' };
    const id = nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve({ status: 'locked' });
      }, WAIT_FOR_UNLOCK_MS + 5000);
      pending.set(id, (out) => {
        clearTimeout(timer);
        pending.delete(id);
        resolve(out);
      });
      send('fill:request', id, url, WAIT_FOR_UNLOCK_MS);
    });
  }

  ipcMain.on('fill:ready', () => {
    pageReady = true;
    for (const go of waitingForPage.splice(0)) go();
  });
  ipcMain.on('fill:show', () => show());
  ipcMain.on('fill:reply', (_event, id, out) => {
    const done = pending.get(id);
    if (!done) return;
    if (out?.status === 'ok' && Array.isArray(out.logins)) {
      done({
        status: 'ok',
        logins: out.logins.slice(0, 20).map((l) => ({
          name: String(l?.name || '').slice(0, 200),
          username: String(l?.username || '').slice(0, 500),
          password: String(l?.password || '').slice(0, 1000),
        })),
      });
    } else done({ status: 'locked' });
  });
  ipcMain.handle('fill:new-code', () => {
    const bytes = crypto.randomBytes(8);
    const value = [...bytes].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join('');
    code = { value, until: Date.now() + CODE_LIFE_MS, tries: 0 };
    return `${value.slice(0, 4)}-${value.slice(4)}`;
  });
  ipcMain.handle('fill:info', () => ({ paired: paired.map(({ browser, at }) => ({ browser, at })), problem }));
  ipcMain.handle('fill:unpair-all', () => {
    paired = [];
    keep();
  });
  ipcMain.handle('fill:show-add-on', () => openFolder(addOnFolder));

  function reply(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Connection: 'close' });
    res.end(JSON.stringify(body));
  }

  const server = http.createServer((req, res) => {
    const origin = req.headers.origin || '';
    // Only a browser add-on, only by this address: never a web page, or a site pretending to be this one.
    if (req.method !== 'POST' || !EXTENSION.test(origin) || req.headers.host !== `127.0.0.1:${port}`) {
      return reply(res, 403, { error: 'Not allowed.' });
    }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) req.destroy();
    });
    req.on('end', async () => {
      let data;
      try {
        data = JSON.parse(body || '{}');
      } catch {
        return reply(res, 400, { error: 'Bad request.' });
      }
      const token = (req.headers.authorization || '').replace(/^Bearer /, '');

      if (req.url === '/pair') {
        const typed = String(data.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!code || Date.now() > code.until) return reply(res, 403, { error: 'Get a new code in Onedesk: this one has run out.' });
        if (typed !== code.value) {
          code.tries += 1;
          if (code.tries >= CODE_TRIES) code = null;
          return reply(res, 403, { error: "That code isn't right. Check it in Onedesk." });
        }
        code = null;
        const fresh = crypto.randomBytes(32).toString('hex');
        const ua = String(req.headers['user-agent'] || '');
        paired.push({ hash: hash(fresh), origin, browser: /Edg\//.test(ua) ? 'Edge' : 'Chrome', at: new Date().toISOString() });
        keep();
        send('fill:paired');
        return reply(res, 200, { token: fresh });
      }

      const pairing = token && findPairing(token, origin);
      if (!pairing) return reply(res, 401, { error: 'Pair the add-on with Onedesk.' });

      if (req.url === '/unpair') {
        paired = paired.filter((p) => p !== pairing);
        keep();
        return reply(res, 200, { status: 'ok' });
      }
      if (req.url === '/logins') {
        const url = String(data.url || '');
        if (!/^https?:\/\//i.test(url)) return reply(res, 400, { error: 'Bad request.' });
        return reply(res, 200, await loginsFor(url));
      }
      return reply(res, 404, { error: 'Not found.' });
    });
  });

  const ready = new Promise((resolve) => {
    server.once('error', (err) => {
      problem = err.code === 'EADDRINUSE' ? `Another program is using port ${port}.` : String(err.message || err);
      resolve();
    });
    server.listen(port, '127.0.0.1', () => resolve());
  });

  return {
    ready,
    /** The page reloaded or closed: wait for it to listen again. */
    pageGone() {
      pageReady = false;
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

module.exports = { setUpBrowserFill, PORT };
