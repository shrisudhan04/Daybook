/**
 * Change tracking for sync. Every write to a synced table is stamped here, so
 * the services never have to remember to do it:
 *   _dirty  1 while the row still has to be sent to the cloud, 0 once it has
 *   _mod    when the row last changed on any device (the last-writer-wins clock)
 * Writes that come *from* the cloud carry `_sync: true`; they keep the cloud's
 * _mod and are stored clean.
 *
 * Permanent deletes leave a tombstone (see recordTombstone) so other devices
 * delete the row too.
 */

export const SYNCED_TABLES = { tasks: 'task', notes: 'note', activity: 'activity', settings: 'settings', secrets: 'secret' };
export const TABLE_FOR_KIND = Object.fromEntries(Object.entries(SYNCED_TABLES).map(([t, k]) => [k, t]));

let last = 0;
/** An ISO timestamp that never repeats or goes backwards on this device. */
export function stamp() {
  last = Math.max(Date.now(), last + 1);
  return new Date(last).toISOString();
}

const listeners = new Set();
/** Called (asynchronously) after any local change that sync will have to send. */
export function onLocalChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
let pending = false;
function announce() {
  if (pending) return;
  pending = true;
  setTimeout(() => {
    pending = false;
    listeners.forEach((fn) => fn());
  }, 0);
}

// Database upgrades set the bookkeeping themselves.
let paused = 0;
const upgrading = () => paused > 0;

/** Runs a database upgrade step without stamping the rows it rewrites. */
export async function untracked(fn) {
  paused += 1;
  try {
    return await fn();
  } finally {
    paused -= 1;
  }
}

export function installSyncTracking(db) {
  for (const name of Object.keys(SYNCED_TABLES)) {
    const table = db.table(name);
    table.hook('creating', (_key, obj) => {
      if (upgrading()) return;
      if (obj._sync) {
        delete obj._sync;
        obj._dirty = 0;
      } else {
        obj._dirty = 1;
        obj._mod = stamp();
        announce();
      }
    });
    table.hook('updating', (mods) => {
      if (upgrading()) return undefined;
      if (mods._sync) return { _sync: undefined, _dirty: 0 };
      if (Object.keys(mods).every((k) => k === '_dirty' || k === '_syncedMod')) return undefined;
      announce();
      return { _dirty: 1, _mod: stamp() };
    });
  }
}

/** Remembers a permanent delete so it reaches the other devices. Call inside a transaction that includes db.tombstones. */
export function recordTombstone(db, table, id) {
  const kind = SYNCED_TABLES[table];
  announce();
  return db.tombstones.put({ key: `${kind}:${id}`, kind, id, at: stamp() });
}
