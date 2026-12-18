/**
 * Runs sync in the background while someone is signed in: on start, when the
 * device comes back online or the app comes to the front, a couple of seconds
 * after any local change, straight away when another device writes, and every
 * few minutes as a fallback. Errors back off and retry; the app never waits on it.
 */
import { db } from '../db/database';
import { getMeta, markAllDirty, setMeta, syncOnce } from './engine';
import { onLocalChange } from './tracking';
import { signOut as supabaseSignOut, supabase, supabaseFiles, supabaseTransport, syncConfigured, watchRemoteChanges } from './supabase';
import { SYNCED_TABLES } from './tracking';
import { pendingFileCount, uploadPendingFiles } from '../services/documentService';
import { scheduleAlerts } from '../platform/alerts';
import { stopFilling, turnOffFingerprint } from '../platform/vault';

const EVERY_MS = 5 * 60 * 1000;
const AFTER_LOCAL_CHANGE_MS = 2000;
const AFTER_REMOTE_CHANGE_MS = 500;

let state = {
  configured: syncConfigured,
  ready: !syncConfigured, // false until the saved sign-in (if any) has been read
  claim: null, // { email, count }: first sign-in on a device that already has data, waiting for "keep it or not"
  user: null, // { id, email }
  status: syncConfigured ? 'signed-out' : 'off', // off | signed-out | syncing | synced | offline | error
  lastSyncedAt: null,
  error: null,
  fileError: null, // why Documents files couldn't be sent to the cloud, if they couldn't
  passwordsHeld: false, // the cloud doesn't take Passwords yet (supabase/schema.sql not run again)
};
const subscribers = new Set();
function set(patch) {
  state = { ...state, ...patch };
  subscribers.forEach((fn) => fn());
}
export const getSyncState = () => state;

let homePage = '/';
/** Where Onedesk goes after signing out and emptying the device: its start, or the Excel panel's page. */
export const setHomePage = (url) => {
  homePage = url;
};
export function subscribeSync(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

let started = false;
let running = null;
let again = false;
let timer = null;
let failures = 0;
let activeUserId = null;
const cleanups = [];

function schedule(ms) {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(), ms);
}

export async function syncNow() {
  if (!state.user) return;
  if (running) {
    again = true;
    return running;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    set({ status: 'offline' });
    return undefined;
  }
  set({ status: 'syncing', error: null });
  running = (async () => {
    try {
      const { passwordsHeld } = await syncOnce(db, supabaseTransport);
      if (passwordsHeld !== state.passwordsHeld) set({ passwordsHeld });
      // Files go up after the rows, so other devices already know their names. A problem here doesn't stop sync.
      try {
        await uploadPendingFiles(supabaseFiles);
        if (state.fileError) set({ fileError: null });
      } catch (err) {
        set({ fileError: err.message });
      }
      failures = 0;
      const at = new Date().toISOString();
      await setMeta(db, 'lastSyncedAt', at);
      set({ status: 'synced', lastSyncedAt: at });
      schedule(EVERY_MS);
    } catch (err) {
      failures += 1;
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      set({ status: offline ? 'offline' : 'error', error: offline ? null : err.message });
      schedule(Math.min(EVERY_MS, 5000 * 2 ** failures));
    } finally {
      running = null;
      if (again) {
        again = false;
        schedule(0);
      }
    }
  })();
  return running;
}

async function begin(user) {
  if (activeUserId === user.id) return; // getSession and the auth event both report the same sign-in
  activeUserId = user.id;
  stopWatching();
  const previous = await getMeta(db, 'accountId');
  if (previous && previous !== user.id) {
    // What is on this device belongs to another account: it goes, and this account's data comes down instead.
    await clearLocalData();
    await setMeta(db, 'accountId', user.id);
  } else if (previous !== user.id) {
    // The first sign-in on this device. Data from before accounts may be someone else's: ask before it joins.
    const count = await localItemCount();
    if (count) {
      claiming = user;
      set({ claim: { email: user.email, count } });
      return;
    }
    await setMeta(db, 'accountId', user.id);
  }
  connect(user);
}

let claiming = null;
/** Tasks, notes, meetings, tables and logins on this device. */
async function localItemCount() {
  const live = (row) => !row.deletedAt;
  return (await db.tasks.filter(live).count()) + (await db.notes.filter(live).count()) + (await db.secrets.count());
}

/**
 * The answer to the first-sign-in question: 'keep' sends what is on this device to the account that signed in,
 * 'remove' empties the device first, so it shows only that account's data.
 */
export async function resolveClaim(choice) {
  const user = claiming;
  if (!user) return;
  claiming = null;
  if (choice === 'remove') await clearLocalData();
  else await markAllDirty(db);
  await setMeta(db, 'accountId', user.id);
  set({ claim: null });
  connect(user);
}

/** Leaves the first-sign-in question unanswered: signs out and keeps this device's data as it is. */
export async function cancelClaim() {
  claiming = null;
  activeUserId = null;
  await supabaseSignOut().catch(() => {});
  set({ claim: null, user: null, status: 'signed-out' });
}

async function connect(user) {
  set({ user: { id: user.id, email: user.email }, lastSyncedAt: await getMeta(db, 'lastSyncedAt') });

  const soon = (ms) => () => schedule(ms);
  cleanups.push(onLocalChange(soon(AFTER_LOCAL_CHANGE_MS)));
  cleanups.push(watchRemoteChanges(user.id, soon(AFTER_REMOTE_CHANGE_MS)));
  if (typeof window !== 'undefined') {
    const online = soon(0);
    const offline = () => set({ status: 'offline' });
    const visible = () => document.visibilityState === 'visible' && schedule(0);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visible);
    cleanups.push(() => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visible);
    });
  }
  schedule(0);
}

function stopWatching() {
  clearTimeout(timer);
  while (cleanups.length) cleanups.pop()();
}

/** The cloud's file store for Documents while signed in to sync; null otherwise. */
export const cloudFiles = () => (state.user ? supabaseFiles : null);

/** Starts listening for sign-in; call once at app start. */
export async function startSync() {
  if (started || !syncConfigured) return;
  started = true;
  const client = supabase();
  client.auth.onAuthStateChange((event, session) => {
    // Supabase asks for no awaiting inside this callback.
    setTimeout(() => {
      if (session?.user) begin(session.user);
      else if (activeUserId) {
        activeUserId = null;
        claiming = null;
        if (state.claim) set({ claim: null });
        stopWatching();
        set({ user: null, status: 'signed-out', error: null });
      }
    }, 0);
  });
  try {
    const { data } = await client.auth.getSession();
    if (data.session?.user) await begin(data.session.user);
  } finally {
    set({ ready: true });
  }
}

/** What on this device hasn't reached the account yet: changed rows, deletes and Documents files. */
export async function unsentCount() {
  let n = await db.tombstones.count();
  for (const table of Object.keys(SYNCED_TABLES)) n += await db.table(table).where('_dirty').equals(1).count();
  return n + (await pendingFileCount());
}

/** Empties this device's data (not its theme or layout), without telling the cloud: nothing is deleted there. */
async function clearLocalData() {
  await Promise.all(db.tables.map((t) => t.clear()));
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('daybook-table-view-') || key === 'onedesk-vault-lock-minutes') localStorage.removeItem(key);
  }
}

/**
 * Signs out and empties this device, so the next person to sign in here sees only their own data. Everything is
 * sent to the account first; if something can't be (offline, say), it throws with `unsent` set and changes nothing,
 * unless `force` is given. Reloads the app at the end.
 */
export async function signOutAndClear({ force = false } = {}) {
  if (state.user && !force) {
    await syncNow();
    while (running) await running;
    const unsent = await unsentCount();
    if (unsent || state.status === 'error' || state.status === 'offline') {
      const err = new Error(
        unsent
          ? `${unsent === 1 ? '1 change hasn\'t' : `${unsent} changes haven't`} reached your account yet. Connect to the internet and try again.`
          : "Couldn't reach your account to save the last changes. Connect to the internet and try again.",
      );
      err.unsent = unsent;
      throw err;
    }
  }
  activeUserId = null;
  stopWatching();
  // A sync under way could write the old account's rows after the device is emptied: let it end first.
  if (running) await Promise.race([running.catch(() => {}), new Promise((done) => setTimeout(done, 5000))]);
  // What the phone keeps outside the database: alarms, the fingerprint key and logins for filling.
  await scheduleAlerts([]).catch(() => {});
  await stopFilling().catch(() => {});
  await turnOffFingerprint().catch(() => {});
  await supabaseSignOut().catch(() => {});
  await clearLocalData();
  claiming = null;
  set({ user: null, claim: null, status: 'signed-out', error: null, lastSyncedAt: null });
  window.location.replace(homePage);
}

/** Signs out on this device without emptying it (kept for tests and tools; the app uses signOutAndClear). */
export async function signOutOfSync() {
  activeUserId = null;
  stopWatching();
  await supabaseSignOut();
  set({ user: null, status: 'signed-out', error: null });
}
