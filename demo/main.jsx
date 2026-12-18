// The Onedesk demo the manual embeds: the real app, with no cloud. Readers sign in with an email (no password, nothing
// sent); each email has its own database in this browser, filled with made-up sample data the first time.
// Built by `npm run demo:build` into manual/public/demo.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import Dexie from 'dexie';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/onest';
import '../src/styles/index.css';
import './demo.css';
import { DemoSignIn } from './SignIn';

const BASE = '/demo';
const USER = 'onedesk-demo-user';
const USERS = 'onedesk-demo-users';
const dbName = (email) => `onedesk-demo:${email}`;
const seededKey = (email) => `onedesk-demo-seeded:${email}`;
const recent = () => JSON.parse(localStorage.getItem(USERS) || '[]');

// The manual opens the demo at /demo/index.html?to=/tasks: the page it should start on.
const to = new URLSearchParams(window.location.search).get('to');
if (to && to.startsWith('/') && !to.startsWith('//')) window.history.replaceState(null, '', BASE + to);
else if (!window.location.pathname.startsWith(`${BASE}/`) || window.location.pathname.endsWith('/index.html')) window.history.replaceState(null, '', `${BASE}/`);

const here = () => window.location.pathname.slice(BASE.length) + window.location.search + window.location.hash || '/';
const reload = (path) => window.location.replace(`${BASE}/index.html?to=${encodeURIComponent(path || here())}`);
/** Tells the manual page around the demo (if any) who is signed in. */
const tell = (user) => window.parent !== window && window.parent.postMessage({ type: 'onedesk-demo', user }, window.location.origin);

function signIn(email) {
  localStorage.setItem(USER, email);
  localStorage.setItem(USERS, JSON.stringify([email, ...recent().filter((e) => e !== email)].slice(0, 6)));
  reload();
}

function signOut() {
  localStorage.removeItem(USER);
  reload();
}

/** Forget an email: its demo data goes too. */
async function forget(email) {
  await Dexie.delete(dbName(email));
  localStorage.removeItem(seededKey(email));
  localStorage.setItem(USERS, JSON.stringify(recent().filter((e) => e !== email)));
  reload();
}

const root = createRoot(document.getElementById('root'));

async function start() {
  const user = localStorage.getItem(USER);
  if (!user) {
    window.onedeskDemo = { ready: false, user: null };
    tell(null);
    root.render(<DemoSignIn recent={recent()} onSignIn={signIn} onForget={forget} />);
    return;
  }

  // The app's database is named before any of the app loads (src/db/database.js reads it).
  globalThis.__ONEDESK_DB__ = dbName(user);
  const [{ BrowserRouter }, { default: App }, { db }, { seedDemo }] = await Promise.all([
    import('react-router-dom'),
    import('../src/App'),
    import('../src/db/database'),
    import('./seed'),
  ]);
  if (!localStorage.getItem(seededKey(user))) {
    try {
      await seedDemo(user);
    } catch (error) {
      console.error('The demo data could not be made', error);
    }
    localStorage.setItem(seededKey(user), '1');
  }

  /** Back to the sample data for this email; other emails' data stays. */
  async function reset(path) {
    db.close();
    await Dexie.delete(db.name);
    localStorage.removeItem(seededKey(user));
    sessionStorage.clear();
    reload(path);
  }

  window.onedeskDemo = { ready: true, user, reset, signOut };
  tell(user);
  root.render(
    <StrictMode>
      <BrowserRouter basename={BASE}>
        <App />
      </BrowserRouter>
      {window.parent === window && (
        <div className="demo-user">
          Demo: {user} ·{' '}
          <button type="button" onClick={signOut}>
            Sign out
          </button>
        </div>
      )}
    </StrictMode>,
  );
}

start();
