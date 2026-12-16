// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFakeCloud } from './fakeCloud';

// A stand-in for Supabase: made-up accounts, signed in and out by hand, with the in-memory cloud behind it.
// Each account sees only its own rows in the real cloud; here each gets its own fake one.
const clouds = new Map();
const auth = { session: null, listener: null, signedOut: 0 };
const cloudOf = (id) => {
  if (!clouds.has(id)) clouds.set(id, createFakeCloud());
  return clouds.get(id);
};
const cloud = {
  transport: {
    online: true,
    pull: (...a) => (cloud.transport.online ? cloudOf(auth.session.user.id).transport.pull(...a) : Promise.reject(new Error('offline'))),
    push: (...a) => (cloud.transport.online ? cloudOf(auth.session.user.id).transport.push(...a) : Promise.reject(new Error('offline'))),
  },
};
const signIn = (id, email) => {
  auth.session = { user: { id, email } };
  auth.listener?.('SIGNED_IN', auth.session);
};
vi.mock('../src/sync/supabase', () => ({
  syncConfigured: true,
  supabase: () => ({
    auth: {
      onAuthStateChange: (fn) => {
        auth.listener = fn;
      },
      getSession: async () => ({ data: { session: auth.session } }),
    },
  }),
  signOut: async () => {
    auth.signedOut += 1;
    auth.session = null;
  },
  supabaseTransport: cloud.transport,
  supabaseFiles: { upload: async () => {}, download: async () => null, removeAll: async () => {} },
  watchRemoteChanges: () => () => {},
}));
vi.mock('../src/platform/alerts', () => ({ scheduleAlerts: vi.fn(async () => {}) }));
vi.mock('../src/platform/vault', () => ({ stopFilling: vi.fn(async () => {}), turnOffFingerprint: vi.fn(async () => {}) }));

// Like a browser's localStorage: keys are its own properties, and the methods aren't listed.
const methods = {
  getItem: (k) => (Object.hasOwn(globalThis.localStorage, k) ? globalThis.localStorage[k] : null),
  setItem: (k, v) => {
    globalThis.localStorage[k] = String(v);
  },
  removeItem: (k) => delete globalThis.localStorage[k],
};
globalThis.localStorage = Object.create(methods);
const replaced = [];
globalThis.window = { location: { replace: (to) => replaced.push(to) }, addEventListener: () => {}, removeEventListener: () => {} };
globalThis.document = { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} };

let db;
let sync;
let tasks;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check) => {
  for (let i = 0; i < 100 && !(await check()); i += 1) await wait(20);
};

beforeAll(async () => {
  ({ db } = await import('../src/db/database'));
  tasks = await import('../src/services/taskService');
  sync = await import('../src/sync/syncService');
}, 60000);

afterAll(() => {
  delete globalThis.window;
  delete globalThis.document;
});

describe('Onedesk with accounts', () => {
  it('keeps what was here before the first sign-in, empties the device on sign-out, and brings it back on sign-in', async () => {
    const before = await tasks.createTask({ title: 'Made-up task from before accounts' });
    await sync.startSync();
    expect(sync.getSyncState()).toMatchObject({ ready: true, user: null });

    // First sign-in: the task already here goes up to the account.
    signIn('account-a', 'a@example.com');
    await until(async () => sync.getSyncState().status === 'synced' && !(await sync.unsentCount()));
    expect(await sync.unsentCount()).toBe(0);

    // Offline with a change not sent yet: signing out waits and says why.
    cloud.transport.online = false;
    await tasks.createTask({ title: 'Made-up task written offline' });
    const waited = await sync.signOutAndClear().catch((err) => err);
    expect(waited.unsent).toBeGreaterThan(0); // the task and its history entry
    expect(waited.message).toMatch(/haven't reached your account/);
    expect(await db.tasks.count()).toBe(2);
    expect(auth.signedOut).toBe(0);

    // Back online: everything is saved, then the device is emptied (theme and layout stay).
    cloud.transport.online = true;
    localStorage.setItem('daybook-table-view-x', '{}');
    localStorage.setItem('daybook-theme', 'dark');
    await sync.signOutAndClear();
    expect(auth.signedOut).toBe(1);
    expect(await db.tasks.count()).toBe(0);
    expect(await db.meta.count()).toBe(0);
    expect(localStorage.getItem('daybook-table-view-x')).toBe(null);
    expect(localStorage.getItem('daybook-theme')).toBe('dark');
    expect(replaced).toEqual(['/']);

    // Signing in again (as on another device): it all comes back from the account.
    signIn('account-a', 'a@example.com');
    await until(async () => (await db.tasks.count()) === 2);
    expect((await db.tasks.toArray()).map((t) => t.title).sort()).toEqual(['Made-up task from before accounts', 'Made-up task written offline']);
    expect((await db.tasks.get(before.id)).title).toBe('Made-up task from before accounts');
  });

  it("never sends one account's data to another", async () => {
    // Account A's tasks are on this device; account B signs in without A signing out first.
    expect(await db.tasks.count()).toBe(2);
    auth.listener('SIGNED_OUT', null);
    await wait(20);
    signIn('account-b', 'b@example.com');
    await until(async () => sync.getSyncState().user?.id === 'account-b' && sync.getSyncState().status === 'synced');
    expect(await db.tasks.count()).toBe(0);
    // Nothing of A's reached B's account, and A's rows are still in A's.
    expect((await cloudOf('account-b').transport.pull(null, 100)).filter((r) => r.kind === 'task').length).toBe(0);
    expect((await cloudOf('account-a').transport.pull(null, 100)).filter((r) => r.kind === 'task').length).toBe(2);
  });
});
