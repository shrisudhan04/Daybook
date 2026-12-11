import Dexie from 'dexie';

/**
 * Daybook keeps everything in an IndexedDB database in the browser, so data
 * survives refreshes, restarts and going offline. Dexie gives it a schema,
 * transactions and live queries that re-render the UI when data changes.
 */
export const db = new Dexie('daybook');

db.version(1).stores({
  tasks: 'id, status, dueDate, category, completedAt, createdAt, deletedAt, seriesId',
  notes: 'id, category, createdAt, updatedAt, deletedAt, *tags, *linkedTaskIds',
  activity: '++id, at, day, type, entityId',
  settings: 'key',
});
