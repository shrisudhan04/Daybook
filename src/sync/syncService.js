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
import { uploadPendingFiles } from '../services/documentService';

const EVERY_MS = 5 * 60 * 1000;
const AFTER_LOCAL_CHANGE_MS = 2000;
const AFTER_REMOTE_CHANGE_MS = 500;

let state = {
  configured: syncConfigured,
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
  // Signing in to a different account than last time: send everything on this device to it.
  const previous = await getMeta(db, 'accountId');
  if (previous !== user.id) {
    await markAllDirty(db);
    await setMeta(db, 'accountId', user.id);
  }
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
        stopWatching();
        set({ user: null, status: 'signed-out', error: null });
      }
    }, 0);
  });
  const { data } = await client.auth.getSession();
  if (data.session?.user) await begin(data.session.user);
}

/** Signs out on this device. Local data stays; it just stops syncing. */
export async function signOutOfSync() {
  activeUserId = null;
  stopWatching();
  await supabaseSignOut();
  set({ user: null, status: 'signed-out', error: null });
}
