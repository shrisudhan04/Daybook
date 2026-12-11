import { db } from '../db/database';
import { newId } from '../utils/cx';
import { recordTombstone } from '../sync/tracking';

// Sync bookkeeping stays out of backups.
const clean = (rows) => rows.map(({ _dirty, _mod, _syncedMod, ...rest }) => rest);

const APP = 'daybook';

export async function exportBackup() {
  const [tasks, notes, activity, settings] = await Promise.all([
    db.tasks.toArray(),
    db.notes.toArray(),
    db.activity.toArray(),
    db.settings.toArray(),
  ]);
  return {
    app: APP,
    version: 1,
    exportedAt: new Date().toISOString(),
    tasks: clean(tasks),
    notes: clean(notes),
    activity: clean(activity),
    settings: clean(settings),
  };
}

export function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function assertBackup(data) {
  const ok =
    data &&
    data.app === APP &&
    Array.isArray(data.tasks) &&
    Array.isArray(data.notes) &&
    data.tasks.every((t) => typeof t.id === 'string' && typeof t.title === 'string') &&
    data.notes.every((n) => typeof n.id === 'string');
  if (!ok) throw new Error("This file isn't a Daybook backup. Choose a file exported from Settings.");
}

/** "merge" adds and updates records by id; "replace" clears everything first. */
export async function importBackup(data, mode = 'merge') {
  assertBackup(data);
  await db.transaction('rw', db.tasks, db.notes, db.activity, db.settings, db.tombstones, async () => {
    if (mode === 'replace') {
      // Replacing also removes these from your other devices; rows that come back in the file are kept.
      for (const table of ['tasks', 'notes', 'activity']) {
        for (const id of await db.table(table).toCollection().primaryKeys()) await recordTombstone(db, table, id);
      }
      await Promise.all([db.tasks.clear(), db.notes.clear(), db.activity.clear(), db.settings.clear()]);
    }
    await db.tasks.bulkPut(data.tasks);
    await db.notes.bulkPut(data.notes);
    const activity = Array.isArray(data.activity) ? data.activity : [];
    // Older backups numbered their history entries; ids are strings now.
    await db.activity.bulkPut(
      activity.map(({ id, ...rest }) => ({ ...rest, id: mode === 'replace' && typeof id === 'string' ? id : newId() })),
    );
    if (Array.isArray(data.settings) && (mode === 'replace' || !(await db.settings.count()))) {
      await db.settings.bulkPut(data.settings);
    }
  });
  return { tasks: data.tasks.length, notes: data.notes.length };
}
