/**
 * One sync pass: pull what changed in the cloud, merge it into the local store,
 * then push what changed here. The transport does the network part:
 *   pull(since, limit) -> cloud rows changed at or after `since`, oldest first
 *   push(rows)         -> the cloud's current row for every row it refused
 *                         because it already held a newer one
 * Cloud rows look like { kind, id, data, modified_at, deleted, server_updated_at }.
 */
import { newId } from '../utils/cx';
import { fromRemote, normalizeTime, resolveConflict, toRemote } from './merge';
import { SYNCED_TABLES, TABLE_FOR_KIND } from './tracking';

/** Passwords' Personal and Commercial folders (passwordService START_FOLDERS). */
const START_FOLDER_IDS = new Set(['pw-folder-personal', 'pw-folder-commercial']);

const PAGE = 500;
// Rows committed a little out of order are caught by re-reading a short overlap.
const OVERLAP_MS = 60 * 1000;

const keyOf = (r) => r.key ?? r.id;

export async function getMeta(db, key, fallback = null) {
  return (await db.meta.get(key))?.value ?? fallback;
}
export const setMeta = (db, key, value) => db.meta.put({ key, value });

/**
 * Passwords set up separately on two devices make two vaults, and one replaces the other. The replaced one is kept
 * (still scrambled) so its logins can be opened with its own master password and moved across
 * (services/passwordService.js adoptLogins). A vault is known by its recovery salt, which a new master password
 * doesn't change.
 */
async function keepReplacedVault(store, table, local, remote) {
  if (table !== 'secrets' || remote.id !== 'vault' || remote.deleted) return;
  const mine = local?.record?.byRecovery?.salt;
  const theirs = remote.data?.record?.byRecovery?.salt;
  if (!mine || !theirs || mine === theirs) return;
  const id = `old-vault-${mine}`;
  if (!(await store.get(id))) await store.put({ id, kind: 'old-vault', record: local.record });
}

/** Merges one cloud row into the local store. */
export async function applyRemote(db, remote) {
  const table = TABLE_FOR_KIND[remote.kind];
  if (!table) return;
  const mod = normalizeTime(remote.modified_at);
  const tKey = `${remote.kind}:${remote.id}`;
  const store = db.table(table);

  await db.transaction('rw', store, db.tombstones, db.notes, db.files, db.meta, async () => {
    const local = await store.get(remote.id);
    const tomb = await db.tombstones.get(tKey);
    await keepReplacedVault(store, table, local, remote);

    if (remote.deleted) {
      if (local && local._dirty && (local._mod || '') > mod) return; // edited here after the delete: it comes back
      if (local) await store.delete(remote.id);
      if (tomb) await db.tombstones.delete(tKey);
      // A document's file is kept apart from its row: it goes with it.
      if (table === 'notes') await db.files.delete(remote.id);
      // Personal and Commercial deleted on another device: don't make them again here.
      if (table === 'secrets' && START_FOLDER_IDS.has(remote.id)) await db.meta.put({ key: 'pw-folders-started', value: mod });
      return;
    }

    if (tomb) {
      if (tomb.at >= mod) return; // deleted here after this change: the delete wins
      await db.tombstones.delete(tKey);
    }

    if (local && local._mod === mod) {
      if (local._dirty) await store.update(remote.id, { _sync: true, _syncedMod: mod });
      return;
    }
    // The cloud still has the version this device last synced: only the local side changed.
    if (local && local._dirty && local._syncedMod === mod) return;

    if (!local || !local._dirty) {
      await store.put({ ...fromRemote(table, remote, local), _sync: true, _mod: mod, _syncedMod: mod });
      return;
    }

    // Changed on both sides since the last sync.
    const { row, push, extra } = resolveConflict(table, local, remote, { makeId: newId });
    if (push) await store.put(row); // stays dirty, gets a fresh _mod, goes back up
    else await store.put({ ...row, _sync: true, _mod: mod, _syncedMod: mod });
    for (const copy of extra) await db.notes.add(copy);
  });
}

async function pull(db, transport) {
  const cursor = await getMeta(db, 'cursor');
  let since = cursor ? new Date(new Date(cursor).getTime() - OVERLAP_MS).toISOString() : null;
  let newest = cursor;
  let pulled = 0;
  const seen = new Set();

  for (;;) {
    const rows = await transport.pull(since, PAGE);
    let fresh = 0;
    for (const row of rows) {
      const id = `${row.kind}:${row.id}:${row.server_updated_at}`;
      if (seen.has(id)) continue;
      seen.add(id);
      fresh += 1;
      await applyRemote(db, row);
      newest = row.server_updated_at > (newest || '') ? row.server_updated_at : newest;
    }
    pulled += fresh;
    if (rows.length < PAGE || fresh === 0) break;
    since = rows[rows.length - 1].server_updated_at;
  }
  if (newest && newest !== cursor) await setMeta(db, 'cursor', newest);
  return pulled;
}

async function push(db, transport) {
  const batch = [];
  for (const table of Object.keys(SYNCED_TABLES)) {
    const dirty = await db.table(table).where('_dirty').equals(1).toArray();
    for (const row of dirty) batch.push({ table, row, remote: toRemote(table, row) });
  }
  const tombs = [];
  for (const t of await db.tombstones.toArray()) {
    const table = TABLE_FOR_KIND[t.kind];
    if (await db.table(table).get(t.id)) {
      await db.tombstones.delete(t.key); // re-created since (an import, say)
      continue;
    }
    tombs.push(t);
  }
  if (!batch.length && !tombs.length) return 0;

  const rows = [
    ...batch.map((b) => b.remote),
    ...tombs.map((t) => ({ kind: t.kind, id: t.id, data: null, modified_at: t.at, deleted: true })),
  ];
  const rejected = [];
  const held = []; // passwords the cloud doesn't take yet: they stay to be sent once it does
  for (let i = 0; i < rows.length; i += PAGE) {
    const part = rows.slice(i, i + PAGE);
    try {
      rejected.push(...(await transport.push(part)));
    } catch (err) {
      // A cloud set up before Passwords refuses their kind; everything else still syncs.
      if (!/kind_check|check constraint/i.test(err.message) || !part.some((r) => r.kind === 'secret')) throw err;
      held.push(...part.filter((r) => r.kind === 'secret'));
      const rest = part.filter((r) => r.kind !== 'secret');
      if (rest.length) rejected.push(...(await transport.push(rest)));
    }
  }
  if (held.length) heldSecrets = true;
  const refused = new Set([...rejected, ...held].map((r) => `${r.kind}:${r.id}`));

  // Mark sent rows clean, unless they changed again while the request was out.
  for (const { table, row } of batch) {
    if (refused.has(`${SYNCED_TABLES[table]}:${keyOf(row)}`)) continue;
    await db.transaction('rw', db.table(table), async () => {
      const now = await db.table(table).get(keyOf(row));
      if (now && now._mod === row._mod) await db.table(table).update(keyOf(row), { _sync: true, _syncedMod: row._mod });
    });
  }
  for (const t of tombs) {
    if (refused.has(t.key)) continue;
    const now = await db.tombstones.get(t.key);
    if (now && now.at === t.at) await db.tombstones.delete(t.key);
  }
  // The cloud held something newer: merge it in like a pulled row.
  for (const r of rejected) await applyRemote(db, r);
  return rows.length - rejected.length - held.length;
}

let heldSecrets = false;

/** Pulls, then pushes. Returns counts for the status line. */
export async function syncOnce(db, transport) {
  heldSecrets = false;
  const pulled = await pull(db, transport);
  const pushed = await push(db, transport);
  // A conflict resolved during the push may have left a merged row to send back.
  const again = (await Promise.all(Object.keys(SYNCED_TABLES).filter((t) => !(heldSecrets && t === 'secrets')).map((t) => db.table(t).where('_dirty').equals(1).count()))).some(Boolean);
  const pushedAgain = again ? await push(db, transport) : 0;
  return { pulled, pushed: pushed + pushedAgain, passwordsHeld: heldSecrets };
}

/** Marks every local row to be sent again (after signing in to an account for the first time). */
export async function markAllDirty(db) {
  for (const table of Object.keys(SYNCED_TABLES)) {
    await db.table(table).where('_dirty').equals(0).modify({ _dirty: 1 });
  }
  await setMeta(db, 'cursor', null);
}
