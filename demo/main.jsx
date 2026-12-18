// The Onedesk demo the manual embeds: the real app, with no cloud, filled with made-up data that stays in the
// reader's browser. Built by `npm run demo:build` into manual/public/demo.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import Dexie from 'dexie';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/onest';
import '../src/styles/index.css';
import App from '../src/App';
import { db } from '../src/db/database';
import { seedDemo } from './seed';

const BASE = '/demo';
const SEEDED = 'onedesk-demo-seeded';

// The manual opens the demo at /demo/index.html?to=/tasks: the page it should start on.
const to = new URLSearchParams(window.location.search).get('to');
if (to && to.startsWith('/') && !to.startsWith('//')) window.history.replaceState(null, '', BASE + to);
else if (!window.location.pathname.startsWith(`${BASE}/`) || window.location.pathname.endsWith('/index.html')) window.history.replaceState(null, '', `${BASE}/`);

/** Back to the sample data: the demo's database and settings go, the manual's own settings stay. */
async function reset(path) {
  db.close();
  await Dexie.delete(db.name);
  for (const key of Object.keys(localStorage)) if (!key.startsWith('manual-')) localStorage.removeItem(key);
  sessionStorage.clear();
  const here = path || window.location.pathname.slice(BASE.length) + window.location.hash;
  window.location.replace(`${BASE}/index.html?to=${encodeURIComponent(here || '/')}`);
}

async function start() {
  if (!localStorage.getItem(SEEDED)) {
    try {
      await seedDemo();
    } catch (error) {
      console.error('The demo data could not be made', error);
    }
    localStorage.setItem(SEEDED, '1');
  }
  window.onedeskDemo = { ready: true, reset };
  window.dispatchEvent(new Event('onedesk-demo-ready'));
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <BrowserRouter basename={BASE}>
        <App />
      </BrowserRouter>
    </StrictMode>,
  );
}

start();
