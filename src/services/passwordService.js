/**
 * Passwords: logins kept scrambled in the synced `secrets` table. Two kinds of row:
 *   { id: 'vault', kind: 'vault', record }  the vault key, wrapped by the master password and by the recovery key
 *   { id, kind: 'login', box }              one login ({ name, url, username, password, notes, folderId, updatedAt }), sealed
 *   { id, kind: 'id', box }                 one ID number ({ name, number, notes, folderId, updatedAt }), sealed
 *   { id, kind: 'pw-folder', box }          a folder ({ name, parentId }), sealed too, so even folder names stay private
 * Unlocking opens the vault key in memory only; locking forgets it and every opened login. Nothing readable is
 * ever written to the database, the cloud or a backup.
 */
import { db } from '../db/database';
import { recordTombstone } from '../sync/tracking';
import { syncConfigured } from '../sync/supabase';
import { newId } from '../utils/cx';
import { sameLogin } from '../utils/passwords';
import {
  createVault,
  keyFromRaw,
  openWithPassword,
  openWithRecoveryKey,
  PASSWORD_ROUNDS,
  rawKey,
  rewrapForPassword,
  seal,
  unseal,
} from './vaultCrypto';

export const MIN_MASTER_LENGTH = 10;
const VAULT_ID = 'vault';
const CHECK = 'onedesk-vault';

// What is open right now, in memory only.
let key = null;
let state = { unlocked: false };
const subscribers = new Set();
function set(patch) {
  state = { ...state, ...patch };
  if (patch.unlocked) watchForLock();
  else if (patch.unlocked === false) clearTimeout(idleTimer);
  subscribers.forEach((fn) => fn());
}

// Locking by itself: after some minutes without a tap or key press, and after a minute away from the app.
const LOCK_KEY = 'onedesk-vault-lock-minutes';
export const LOCK_CHOICES = [1, 5, 15, 60];
export function lockMinutes() {
  const n = Number(globalThis.localStorage?.getItem(LOCK_KEY));
  return LOCK_CHOICES.includes(n) ? n : 5;
}
export function setLockMinutes(n) {
  globalThis.localStorage?.setItem(LOCK_KEY, String(n));
  restartIdle();
  subscribers.forEach((fn) => fn());
}
const AWAY_MS = 60 * 1000;
let idleTimer = null;
let hiddenAt = null;
let watching = false;
function restartIdle() {
  clearTimeout(idleTimer);
  if (key) idleTimer = setTimeout(lock, lockMinutes() * 60 * 1000);
}
function watchForLock() {
  restartIdle();
  if (watching || typeof window === 'undefined') return;
  watching = true;
  for (const name of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(name, () => key && restartIdle(), { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) lock();
    if (document.visibilityState === 'visible') hiddenAt = null;
  });
}
export const getVaultState = () => state;
export function subscribeVault(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

let rounds = PASSWORD_ROUNDS;
/** Tests only: fewer rounds, so they run fast. */
export const setRoundsForTests = (n) => {
  rounds = n;
};

export async function vaultRecord(store = db) {
  return (await store.secrets.get(VAULT_ID))?.record || null;
}

function checkMaster(password) {
  if ((password || '').length < MIN_MASTER_LENGTH) throw new Error(`Use at least ${MIN_MASTER_LENGTH} characters.`);
}

/** Sets up Passwords with a master password. Returns the recovery key, to show once. */
export async function setUpVault(masterPassword) {
  checkMaster(masterPassword);
  if (await vaultRecord()) throw new Error('Passwords are already set up. Unlock them with your master password.');
  const made = await createVault(masterPassword, { rounds });
  // A sealed word lets a key from the fingerprint store prove it is this vault's.
  const record = { ...made.record, check: await seal(made.key, CHECK) };
  await db.secrets.put({ id: VAULT_ID, kind: 'vault', record });
  key = made.key;
  set({ unlocked: true });
  return made.recoveryKey;
}

/** Opens Passwords. False when the password is wrong. */
export async function unlock(masterPassword) {
  const record = await vaultRecord();
  if (!record) throw new Error('Passwords are not set up yet.');
  const opened = await openWithPassword(record, masterPassword);
  if (!opened) return false;
  key = opened;
  set({ unlocked: true });
  return true;
}

/** Opens Passwords with the key the phone's fingerprint store gave back. */
export async function unlockWithRawKey(b64) {
  const record = await vaultRecord();
  let candidate;
  try {
    candidate = await keyFromRaw(b64);
  } catch {
    return false;
  }
  // A fingerprint copy from before a master password was recovered on another vault doesn't count.
  if (!record || !(await isVaultKey(record, candidate))) return false;
  key = candidate;
  set({ unlocked: true });
  return true;
}

async function isVaultKey(record, candidate) {
  if (record.check) return (await unseal(candidate, record.check)) === CHECK;
  const first = await db.secrets.filter((r) => r.kind === 'login').first();
  return !first || (await unseal(candidate, first.box)) !== null;
}

export function lock() {
  key = null;
  if (state.unlocked) set({ unlocked: false });
}

/** The raw vault key, for the phone's fingerprint store. Asks for the master password again. */
export async function rawKeyFor(masterPassword) {
  const opened = await openWithPassword(await vaultRecord(), masterPassword, true);
  if (!opened) throw new Error("That isn't your master password.");
  return rawKey(opened);
}

/** Chooses a new master password, with the current one. */
export async function changeMasterPassword(current, next) {
  checkMaster(next);
  const record = await vaultRecord();
  const opened = await openWithPassword(record, current, true);
  if (!opened) throw new Error("That isn't your current master password.");
  await db.secrets.put({ id: VAULT_ID, kind: 'vault', record: await rewrapForPassword(record, opened, next, { rounds }) });
}

/** Sets a new master password with the recovery key, and unlocks. */
export async function recover(recoveryKey, next) {
  checkMaster(next);
  const record = await vaultRecord();
  const opened = await openWithRecoveryKey(record, recoveryKey);
  if (!opened) throw new Error("That recovery key doesn't open these passwords. Check it and try again.");
  await db.secrets.put({ id: VAULT_ID, kind: 'vault', record: await rewrapForPassword(record, opened, next, { rounds }) });
  key = await keyFromRaw(await rawKey(opened));
  set({ unlocked: true });
}

function needKey() {
  if (!key) throw new Error('Passwords are locked. Unlock them first.');
  return key;
}

/**
 * Every login, opened: [{ id, name, url, username, password, notes, updatedAt }], by name. `unreadable` counts
 * rows this key can't open (made with another vault, on a device set up separately before syncing).
 */
export async function openLogins() {
  const k = needKey();
  const rows = await db.secrets.filter((r) => r.kind === 'login').toArray();
  const logins = [];
  let unreadable = 0;
  for (const r of rows) {
    const value = await unseal(k, r.box);
    if (value) logins.push({ ...value, id: r.id });
    else unreadable += 1;
  }
  logins.sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }));
  return { logins, unreadable };
}

const clean = (l) => ({
  name: (l.name || '').trim().slice(0, 200) || 'Login',
  url: (l.url || '').trim().slice(0, 2000),
  username: (l.username || '').trim().slice(0, 500),
  password: (l.password || '').slice(0, 1000),
  notes: (l.notes || '').slice(0, 10000),
  folderId: l.folderId || null,
});

/** Adds or changes a login. Returns its id. */
export async function saveLogin(login) {
  const k = needKey();
  const id = login.id || newId();
  await db.secrets.put({ id, kind: 'login', box: await seal(k, { ...clean(login), updatedAt: new Date().toISOString() }) });
  return id;
}

/** Deletes a login for good, on every device. */
export function deleteLogin(id) {
  return db.transaction('rw', db.secrets, db.tombstones, async () => {
    await db.secrets.delete(id);
    await recordTombstone(db, 'secrets', id);
  });
}

/** Adds logins, skipping the ones already saved. Returns how many were added. */
export async function addLogins(list) {
  const { logins } = await openLogins();
  let added = 0;
  for (const l of list) {
    const login = clean(l);
    if (logins.some((have) => sameLogin(have, login))) continue;
    await saveLogin(login);
    logins.push(login);
    added += 1;
  }
  return added;
}

// ID numbers (Aadhaar, PAN, passport...): kept like logins, scrambled with the same vault key.
const cleanId = (i) => ({
  name: (i.name || '').trim().slice(0, 200) || 'ID',
  number: (i.number || '').trim().slice(0, 200),
  notes: (i.notes || '').slice(0, 10000),
  folderId: i.folderId || null,
});

/** Every ID, opened: [{ id, name, number, notes, updatedAt }], by name, and how many this key can't open. */
export async function openIds() {
  const k = needKey();
  const ids = [];
  let unreadable = 0;
  for (const r of await db.secrets.filter((row) => row.kind === 'id').toArray()) {
    const value = await unseal(k, r.box);
    if (value) ids.push({ ...value, id: r.id });
    else unreadable += 1;
  }
  ids.sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base', numeric: true }));
  return { ids, unreadable };
}

/** Adds or changes an ID. Returns its id. */
export async function saveId(item) {
  const k = needKey();
  const value = cleanId(item);
  if (!value.number) throw new Error('Type the ID number.');
  const id = item.id || newId();
  await db.secrets.put({ id, kind: 'id', box: await seal(k, { ...value, updatedAt: new Date().toISOString() }) });
  return id;
}

/** Deletes an ID for good, on every device. */
export const deleteId = deleteLogin;

const sameId = (a, b) => a.name.toLowerCase() === b.name.toLowerCase() && a.number.replace(/\s/g, '') === b.number.replace(/\s/g, '');

/** Adds IDs, skipping the ones already saved. Returns how many were added. */
async function addIds(list) {
  const { ids } = await openIds();
  let added = 0;
  for (const i of list) {
    const item = cleanId(i);
    if (!item.number || ids.some((have) => sameId(have, item))) continue;
    await saveId(item);
    ids.push(item);
    added += 1;
  }
  return added;
}

/** "•••• •••• 4821": only the last four characters show, in the number's own groups. */
export function hiddenNumber(number = '') {
  const n = number.trim();
  let left = n.replace(/\s/g, '').length - 4;
  return [...n].map((c) => (/\s/.test(c) ? c : left-- > 0 ? '•' : c)).join('');
}

const EXPORT_APP = 'onedesk-passwords';

/** A file of every login, still scrambled: it opens only with the master password at the time of export. */
export async function exportVault() {
  needKey();
  const record = await vaultRecord();
  const items = (await db.secrets.filter((r) => r.kind === 'login').toArray()).map((r) => r.box);
  const ids = (await db.secrets.filter((r) => r.kind === 'id').toArray()).map((r) => r.box);
  const folders = (await db.secrets.filter((r) => r.kind === 'pw-folder').toArray()).map((r) => ({ id: r.id, box: r.box }));
  return JSON.stringify({ app: EXPORT_APP, version: 1, exportedAt: new Date().toISOString(), record, items, ids, folders });
}

export const isVaultExport = (text) => {
  try {
    return JSON.parse(text)?.app === EXPORT_APP;
  } catch {
    return false;
  }
};

/** Adds the logins of an exported file, opened with that file's master password. Returns how many were added. */
export async function importVaultExport(text, password) {
  const file = JSON.parse(text);
  if (file?.app !== EXPORT_APP) throw new Error("This isn't a Onedesk passwords file.");
  const fileKey = await openWithPassword(file.record, password);
  if (!fileKey) throw new Error("That password doesn't open this file. Use the master password it was saved with.");
  const list = [];
  for (const box of file.items || []) {
    const value = await unseal(fileKey, box);
    if (value) list.push(value);
  }
  const idList = [];
  for (const box of file.ids || []) {
    const value = await unseal(fileKey, box);
    if (value) idList.push(value);
  }
  // The file's folders come along (by their own ids), so what was in them lands in them here too.
  for (const { id, box } of file.folders || []) {
    const value = await unseal(fileKey, box);
    if (value && !(await db.secrets.get(id))) await saveFolder({ id, name: value.name, parentId: value.parentId });
  }
  return (await addLogins(list)) + (await addIds(idList));
}

/** True when other vaults (set up separately on another device) are kept here, whose logins could be moved across. */
export async function hasOtherVaults() {
  return (await db.secrets.filter((r) => r.kind === 'old-vault').count()) > 0;
}

/**
 * Opens the logins this vault can't, with the master password (or recovery key) of the vault they were made in,
 * and seals them again with this one. Returns how many were moved. Throws when that password opens no other vault.
 */
export async function adoptLogins(secret) {
  needKey();
  const others = await db.secrets.filter((r) => r.kind === 'old-vault').toArray();
  const keys = [];
  for (const o of others) {
    const k = (await openWithPassword(o.record, secret)) || (await openWithRecoveryKey(o.record, secret));
    if (k) keys.push(k);
  }
  if (!others.length) {
    throw new Error("This device doesn't have the other vault. On the device where these logins open, choose ⋯ > Export, then Import that file here.");
  }
  if (!keys.length) throw new Error("That doesn't open the other device's passwords. Use the master password (or recovery key) you set up there.");
  let moved = 0;
  for (const r of await db.secrets.filter((row) => row.kind === 'login' || row.kind === 'id').toArray()) {
    if ((await unseal(key, r.box)) !== null) continue;
    for (const k of keys) {
      const value = await unseal(k, r.box);
      if (!value) continue;
      await (r.kind === 'id' ? saveId : saveLogin)({ ...value, id: r.id });
      moved += 1;
      break;
    }
  }
  return moved;
}

// Folders, shared by logins and IDs, as deep as you like. Personal and Commercial come first, with the same ids on
// every device so two devices starting at once make them only once. Deleting a folder never deletes a password: what
// was in it moves up to the folder it was in.
export const START_FOLDERS = [
  { id: 'pw-folder-personal', name: 'Personal' },
  { id: 'pw-folder-commercial', name: 'Commercial' },
];
const STARTED_KEY = 'pw-folders-started';
const cleanFolderName = (name) => {
  const v = (name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!v) throw new Error('Give the folder a name.');
  return v;
};

/** Every folder, opened: [{ id, name, parentId }], by name. */
export async function openFolders() {
  const k = needKey();
  const folders = [];
  for (const r of await db.secrets.filter((row) => row.kind === 'pw-folder').toArray()) {
    const value = await unseal(k, r.box);
    if (value) folders.push({ name: value.name, parentId: value.parentId || null, id: r.id });
  }
  folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }));
  return folders;
}

/** Makes Personal and Commercial once, unless they were deleted (here or on another device). */
export async function startFolders() {
  needKey();
  if ((await db.meta.get(STARTED_KEY))?.value) return;
  // Signed in: wait for the first sync, which brings any delete of these folders from another device.
  if (syncConfigured && !(await db.meta.get('lastSyncedAt'))?.value) return;
  for (const f of START_FOLDERS) {
    if (await db.secrets.get(f.id)) continue;
    if (await db.tombstones.get(`secret:${f.id}`)) continue;
    await saveFolder({ id: f.id, name: f.name, parentId: null });
  }
  await db.meta.put({ key: STARTED_KEY, value: new Date().toISOString() });
}

/** Adds a folder (inside `parentId`, or at the top) or renames one. Returns its id. */
export async function saveFolder({ id, name, parentId = null }) {
  const k = needKey();
  const folderId = id || newId();
  await db.secrets.put({ id: folderId, kind: 'pw-folder', box: await seal(k, { name: cleanFolderName(name), parentId: parentId || null }) });
  return folderId;
}

/** The folder and every folder inside it. */
function withInside(id, folders) {
  const all = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of folders) if (f.parentId && all.has(f.parentId) && !all.has(f.id)) all.add(f.id), (grew = true);
  }
  return all;
}

/** Moves a folder into `targetId` (null: the top). Never into itself or a folder inside it. False when already there. */
export async function movePasswordFolder(id, targetId = null) {
  const folders = await openFolders();
  const folder = folders.find((f) => f.id === id);
  if (!folder) throw new Error('This folder no longer exists.');
  if ((folder.parentId || null) === (targetId || null)) return false;
  if (targetId && withInside(id, folders).has(targetId)) throw new Error(`"${folder.name}" can't go into itself or a folder inside it.`);
  if (targetId && !folders.some((f) => f.id === targetId)) throw new Error('That folder no longer exists.');
  await saveFolder({ ...folder, parentId: targetId });
  return true;
}

/** Moves a login or an ID into a folder (null: the top). False when already there. */
export async function moveToFolder(item, kind, folderId = null) {
  if ((item.folderId || null) === (folderId || null)) return false;
  await (kind === 'id' ? saveId : saveLogin)({ ...item, folderId });
  return true;
}

/**
 * Deletes a folder and the folders inside it. The logins and IDs in them move up to the folder it was in, so no
 * password is ever lost with a folder. Returns how many moved.
 */
export async function deletePasswordFolder(id) {
  const folders = await openFolders();
  const folder = folders.find((f) => f.id === id);
  if (!folder) return 0;
  const gone = withInside(id, folders);
  const [{ logins }, { ids }] = await Promise.all([openLogins(), openIds()]);
  let moved = 0;
  for (const l of logins) if (gone.has(l.folderId)) await saveLogin({ ...l, folderId: folder.parentId }), (moved += 1);
  for (const i of ids) if (gone.has(i.folderId)) await saveId({ ...i, folderId: folder.parentId }), (moved += 1);
  for (const f of gone) await deleteLogin(f);
  return moved;
}
