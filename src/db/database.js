import Dexie from 'dexie';
import { installSyncTracking, untracked } from '../sync/tracking';
import { DEVICE_ONLY_SETTINGS } from '../sync/merge';

/**
 * Onedesk keeps everything in an IndexedDB database on the device, so data
 * survives refreshes, restarts and going offline. Dexie gives it a schema,
 * transactions and live queries that re-render the UI when data changes.
 *
 * The UI only ever reads this local store. Sync (src/sync) copies changes to and
 * from the cloud in the background; `_dirty` marks rows it still has to send.
 *
 * The app opens one database; tests open a second to play another device.
 */
export function createDatabase(name) {
  const db = new Dexie(name);

  db.version(1).stores({
    tasks: 'id, status, dueDate, category, completedAt, createdAt, deletedAt, seriesId',
    notes: 'id, category, createdAt, updatedAt, deletedAt, *tags, *linkedTaskIds',
    activity: '++id, at, day, type, entityId',
    settings: 'key',
  });

  // History entries had auto-numbered ids, which two devices would both hand out.
  // They move to random string ids; Dexie can't change a primary key in place, so
  // the rows go through a temporary table.
  db.version(2)
    .stores({ activity: null, activityMove: 'id' })
    .upgrade(async (tx) => {
      const rows = await tx.table('activity').toArray();
      await tx
        .table('activityMove')
        .bulkAdd(rows.map(({ id, ...rest }) => ({ ...rest, id: `a${id}-${Math.random().toString(36).slice(2, 10)}` })));
    });

  db.version(3)
    .stores({
      tasks: 'id, status, dueDate, category, completedAt, createdAt, deletedAt, seriesId, _dirty',
      notes: 'id, category, createdAt, updatedAt, deletedAt, *tags, *linkedTaskIds, _dirty',
      activity: 'id, at, day, type, entityId, _dirty',
      settings: 'key, _dirty',
      activityMove: null,
      tombstones: 'key',
      meta: 'key',
    })
    .upgrade((tx) =>
      untracked(async () => {
        await tx.table('activity').bulkAdd(await tx.table('activityMove').toArray());
        // Everything that existed before sync still has to be sent once.
        const stamp = new Date().toISOString();
        for (const name of ['tasks', 'notes', 'activity', 'settings']) {
          await tx
            .table(name)
            .toCollection()
            .modify((row) => {
              row._dirty = 1;
              row._mod = row._mod || row.updatedAt || row.at || stamp;
            });
        }
        // Settings chosen before sync count as real choices, not defaults, when merging.
        await tx
          .table('settings')
          .toCollection()
          .modify((row) => {
            if (!row.value || row.value._fieldMods) return;
            row.value._fieldMods = Object.fromEntries(
              Object.keys(row.value)
                .filter((k) => !DEVICE_ONLY_SETTINGS.includes(k))
                .map((k) => [k, stamp]),
            );
          });
      }),
    );

  // Files added under Documents stay on this device: the table never syncs (see services/documentService.js).
  db.version(4).stores({ files: 'id' });

  // Passwords: only scrambled logins and the scrambled vault key (see services/passwordService.js). Synced.
  db.version(5).stores({ secrets: 'id, _dirty' });

  installSyncTracking(db);
  return db;
}

// The manual's demo (demo/main.jsx) names a database per signed-in email before the app loads.
export const db = createDatabase(globalThis.__ONEDESK_DB__ || 'daybook');
