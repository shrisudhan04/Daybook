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
