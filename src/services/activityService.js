import { db } from '../db/database';
import { toDayKey } from '../utils/date';
import { newId } from '../utils/cx';

export const ACTIVITY_LABELS = {
  task_created: 'Added',
  task_completed: 'Completed',
  task_reopened: 'Reopened',
  task_updated: 'Edited',
  task_deleted: 'Moved to trash',
  task_restored: 'Restored',
  task_carried: 'Carried over',
  task_recurred: 'Next repeat scheduled',
  task_rescheduled: 'Rescheduled',
  note_created: 'Wrote note',
  note_updated: 'Edited note',
  note_deleted: 'Moved note to trash',
  note_restored: 'Restored note',
  meeting_created: 'Added meeting',
  meeting_updated: 'Edited meeting',
  meeting_deleted: 'Moved meeting to trash',
  meeting_restored: 'Restored meeting',
  module_created: 'Added module',
  module_updated: 'Edited module',
  module_deleted: 'Moved module to trash',
  module_restored: 'Restored module',
  table_created: 'Added table',
  table_updated: 'Edited table',
  table_deleted: 'Moved table to trash',
  table_restored: 'Restored table',
  folder_created: 'Added folder',
  folder_updated: 'Edited folder',
  folder_deleted: 'Moved folder to trash',
  folder_restored: 'Restored folder',
  document_created: 'Added file',
  document_updated: 'Edited file',
  document_deleted: 'Moved file to trash',
  document_restored: 'Restored file',
  ticket_created: 'Added ticket',
  ticket_updated: 'Edited ticket',
  ticket_deleted: 'Moved ticket to trash',
  ticket_restored: 'Restored ticket',
  renewal_created: 'Added renewal',
  renewal_updated: 'Edited renewal',
  renewal_deleted: 'Moved renewal to trash',
  renewal_restored: 'Restored renewal',
  bill_created: 'Added bill',
  bill_updated: 'Edited bill',
  bill_deleted: 'Moved bill to trash',
  bill_restored: 'Restored bill',
  trip_created: 'Added trip',
  trip_updated: 'Edited trip',
  trip_deleted: 'Moved trip to trash',
  trip_restored: 'Restored trip',
};

/** Appends to the history log. Call inside a transaction that includes db.activity. */
export async function logActivity(type, entity, detail = null) {
  const at = new Date();
  await db.activity.add({
    id: newId(),
    type,
    entityId: entity.id,
    title: entity.title?.trim() || (type.startsWith('note') ? 'Untitled note' : type.startsWith('meeting') ? 'Untitled meeting' : 'Untitled task'),
    detail,
    at: at.toISOString(),
    day: toDayKey(at),
  });
}

export const activityForDay = (day) => db.activity.where('day').equals(day).sortBy('at');
