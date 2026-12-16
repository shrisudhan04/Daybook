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

    // First sign-in on a device with data: Onedesk asks before it joins the account. Here it's theirs.
    signIn('account-a', 'a@example.com');
    await until(() => !!sync.getSyncState().claim);
    expect(sync.getSyncState()).toMatchObject({ user: null, claim: { email: 'a@example.com', count: 1 } });
    await sync.resolveClaim('keep');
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

  it('user 1 and user 2 on one device each see only their own tasks', async () => {
    const titles = async () => (await db.tasks.toArray()).filter((t) => !t.deletedAt).map((t) => t.title).sort();
    const settle = (id) => until(async () => sync.getSyncState().user?.id === id && sync.getSyncState().status === 'synced' && !(await sync.unsentCount()));
    const cloudTasks = async (id) => (await cloudOf(id).transport.pull(null, 500)).filter((r) => r.kind === 'task').map((r) => r.data.title).sort();

    // Start clean, signed out.
    await sync.signOutAndClear({ force: true });
    auth.listener('SIGNED_OUT', null);
    await wait(20);

    // 1. User 1 signs in and makes task 1.
    signIn('user-1', 'one@example.com');
    await settle('user-1');
    await tasks.createTask({ title: 'Made-up task 1' });
    await settle('user-1');
    expect(await titles()).toEqual(['Made-up task 1']);
    await sync.signOutAndClear();
    auth.listener('SIGNED_OUT', null);
    await wait(20);
    expect(await titles()).toEqual([]);

    // 2. User 2 signs in on the same device: sees nothing of user 1's, makes task 2.
    signIn('user-2', 'two@example.com');
    await settle('user-2');
    expect(await titles()).toEqual([]);
    await tasks.createTask({ title: 'Made-up task 2' });
    await settle('user-2');
    expect(await titles()).toEqual(['Made-up task 2']);
    expect(await cloudTasks('user-2')).toEqual(['Made-up task 2']);
    expect(await cloudTasks('user-1')).toEqual(['Made-up task 1']);
    await sync.signOutAndClear();
    auth.listener('SIGNED_OUT', null);
    await wait(20);

    // User 1 again: only task 1.
    signIn('user-1', 'one@example.com');
    await until(async () => (await titles()).length > 0);
    await settle('user-1');
    expect(await titles()).toEqual(['Made-up task 1']);
  });

  it("asks at a first sign-in, and leaves someone else's data out of the account", async () => {
    await sync.signOutAndClear({ force: true });
    auth.listener('SIGNED_OUT', null);
    await wait(20);
    // Data from before accounts, as on a device nobody signed in on yet.
    await tasks.createTask({ title: "Made-up task of the device's owner" });
    await db.meta.clear();

    signIn('user-3', 'three@example.com');
    await until(() => !!sync.getSyncState().claim);
    expect(sync.getSyncState().user).toBe(null); // the app stays closed until it's answered
    await sync.resolveClaim('remove');
    await until(async () => sync.getSyncState().user?.id === 'user-3' && sync.getSyncState().status === 'synced');
    expect(await db.tasks.count()).toBe(0);
    expect((await cloudOf('user-3').transport.pull(null, 100)).filter((r) => r.kind === 'task')).toEqual([]);
  });

  it('cancelling the question signs out and keeps the data where it is', async () => {
    await sync.signOutAndClear({ force: true });
    auth.listener('SIGNED_OUT', null);
    await wait(20);
    await tasks.createTask({ title: 'Made-up task kept on the device' });
    await db.meta.clear();
    signIn('user-4', 'four@example.com');
    await until(() => !!sync.getSyncState().claim);
    await sync.cancelClaim();
    expect(sync.getSyncState()).toMatchObject({ user: null, claim: null });
    expect(await db.tasks.count()).toBe(1);
    expect(cloudOf('user-4').transport.online).toBe(true);
    expect((await cloudOf('user-4').transport.pull(null, 100)).length).toBe(0);
  });
});
