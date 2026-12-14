import { differenceInCalendarDays } from 'date-fns';
import { db } from '../db/database';
import { newId } from '../utils/cx';
import { fromDayKey, toDayKey } from '../utils/date';
import { nextOccurrence } from '../utils/recurrence';
import { isReminder } from '../utils/reminders';
import { ValidationError, validateTask } from '../utils/validation';
import { logActivity } from './activityService';
import { finishReminder, setReminderOn } from './reminderService';
import { recordTombstone } from '../sync/tracking';

/**
 * The next occurrence of a repeating task gets an id made from its series and date,
 * so two devices completing the same task offline create the same next task, not two.
 */
export const occurrenceId = (seriesId, dueDate) => `${seriesId}~${dueDate}`;

const nowIso = () => new Date().toISOString();

// alarm: true makes the reminder ring like an alarm clock (Android and Windows apps).
const withAlarm = (r, alarm) => (alarm ? { ...r, alarm: true } : r);

function normalizeReminder(reminder) {
  if (!reminder || reminder.mode === 'none') return { mode: 'none' };
  if (reminder.mode === 'offset') return withAlarm({ mode: 'offset', offsetMin: Number(reminder.offsetMin) || 0 }, reminder.alarm);
  return withAlarm({ mode: 'custom', customAt: new Date(reminder.customAt).toISOString() }, reminder.alarm);
}

const reminderConfig = (r) => JSON.stringify({ mode: r?.mode, offsetMin: r?.offsetMin, customAt: r?.customAt });

function normalize(draft) {
  const dueDate = draft.dueDate || null;
  return {
    title: draft.title.trim(),
    description: (draft.description || '').trim(),
    dueDate,
    dueTime: dueDate ? draft.dueTime || null : null,
    priority: draft.priority,
    category: draft.category || null,
    subtasks: (draft.subtasks || []).map((s) => ({ id: s.id || newId(), title: s.title.trim(), done: !!s.done })),
    recurrence: draft.recurrence || 'none',
    reminder: normalizeReminder(draft.reminder),
  };
}

function check(draft) {
  const errors = validateTask(draft);
  if (Object.keys(errors).length) throw new ValidationError(errors);
}

export async function createTask(draft) {
  const full = { priority: 'medium', ...draft };
  check(full);
  const now = nowIso();
  const fields = normalize(full);
  const task = {
    id: newId(),
    ...fields,
    status: 'open',
    completedAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    seriesId: fields.recurrence !== 'none' ? newId() : null,
    spawnedNextId: null,
    carriedOver: false,
    deadlineNotifiedFor: null,
  };
  await db.transaction('rw', db.tasks, db.activity, async () => {
    await db.tasks.add(task);
    await logActivity('task_created', task);
  });
  return task;
}

export async function updateTask(id, draft) {
  check(draft);
  return db.transaction('rw', db.tasks, db.activity, async () => {
    const existing = await db.tasks.get(id);
    if (!existing) throw new Error('This task no longer exists.');
    const next = normalize(draft);
    const dueChanged = existing.dueDate !== next.dueDate || existing.dueTime !== next.dueTime;
    // Keep snooze/dismiss state unless the reminder itself or the due time moved.
    if (!dueChanged && reminderConfig(existing.reminder) === reminderConfig(next.reminder)) {
      const { alarm: _old, ...kept } = existing.reminder;
      next.reminder = withAlarm(kept, next.reminder.alarm);
    }
    const patch = { ...next, updatedAt: nowIso() };
    if (dueChanged) {
      patch.deadlineNotifiedFor = null;
      patch.carriedOver = false;
    }
    if (next.recurrence !== 'none' && !existing.seriesId) patch.seriesId = newId();
    await db.tasks.update(id, patch);
    await logActivity('task_updated', { ...existing, ...patch });
    return { ...existing, ...patch };
  });
}

function shiftReminder(reminder, fromDate, toDate) {
  if (!reminder || reminder.mode === 'none') return { mode: 'none' };
  if (reminder.mode === 'offset') return withAlarm({ mode: 'offset', offsetMin: reminder.offsetMin }, reminder.alarm);
  const days = differenceInCalendarDays(fromDayKey(toDate), fromDayKey(fromDate));
  const at = new Date(reminder.customAt);
  at.setDate(at.getDate() + days);
  return withAlarm({ mode: 'custom', customAt: at.toISOString() }, reminder.alarm);
}

/**
 * Completing a repeating task schedules its next occurrence; reopening it takes that back.
 * `at` is when it was ticked, for ticks made while Daybook was closed.
 */
export async function setTaskDone(id, done, at = new Date()) {
  return db.transaction('rw', db.tasks, db.activity, db.tombstones, async () => {
    const task = await db.tasks.get(id);
    if (!task) throw new Error('This task no longer exists.');
    if (isReminder(task)) {
      await (done ? finishReminder(task, at) : setReminderOn(id, true));
      return { spawned: null };
    }
    const now = nowIso();
    if (done && task.status !== 'done') {
      const patch = { status: 'done', completedAt: now, updatedAt: now };
      let spawned = null;
      if (task.recurrence !== 'none' && task.dueDate && !task.spawnedNextId) {
        const nextDue = nextOccurrence(task.dueDate, task.recurrence, toDayKey());
        const seriesId = task.seriesId || task.id;
        spawned = {
          ...task,
          id: occurrenceId(seriesId, nextDue),
          dueDate: nextDue,
          status: 'open',
          completedAt: null,
          createdAt: now,
          updatedAt: now,
          subtasks: task.subtasks.map((s) => ({ ...s, id: newId(), done: false })),
          reminder: shiftReminder(task.reminder, task.dueDate, nextDue),
          seriesId,
          spawnedNextId: null,
          carriedOver: false,
          deadlineNotifiedFor: null,
        };
        const existing = await db.tasks.get(spawned.id);
        if (existing) {
          spawned = existing; // already made on another device
        } else {
          await db.tasks.add(spawned);
          await logActivity('task_recurred', spawned, nextDue);
        }
        patch.spawnedNextId = spawned.id;
      }
      await db.tasks.update(id, patch);
      await logActivity('task_completed', task);
      return { spawned };
    }
    if (!done && task.status === 'done') {
      if (task.spawnedNextId) {
        const next = await db.tasks.get(task.spawnedNextId);
        const untouched = next && next.status === 'open' && !next.deletedAt && next.createdAt === next.updatedAt;
        if (untouched) {
          await db.tasks.delete(next.id);
          await recordTombstone(db, 'tasks', next.id);
        }
      }
      await db.tasks.update(id, { status: 'open', completedAt: null, updatedAt: now, spawnedNextId: null });
      await logActivity('task_reopened', task);
    }
    return { spawned: null };
  });
}

async function patchSubtasks(taskId, change) {
  return db.transaction('rw', db.tasks, async () => {
    const task = await db.tasks.get(taskId);
    if (!task) throw new Error('This task no longer exists.');
    await db.tasks.update(taskId, { subtasks: change(task.subtasks), updatedAt: nowIso() });
  });
}

export const toggleSubtask = (taskId, subtaskId) =>
  patchSubtasks(taskId, (list) => list.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s)));

export function addSubtask(taskId, title) {
  const value = title.trim();
  if (!value) return Promise.reject(new Error('Every subtask needs a title.'));
  return patchSubtasks(taskId, (list) => [...list, { id: newId(), title: value, done: false }]);
}

export async function rescheduleTask(id, dueDate, dueTime) {
  return db.transaction('rw', db.tasks, db.activity, async () => {
    const task = await db.tasks.get(id);
    if (!task) throw new Error('This task no longer exists.');
    const patch = {
      dueDate,
      dueTime: dueTime === undefined ? task.dueTime : dueTime,
      carriedOver: false,
      deadlineNotifiedFor: null,
      reminder: shiftReminder(task.reminder, task.dueDate || dueDate, dueDate),
      updatedAt: nowIso(),
    };
    await db.tasks.update(id, patch);
    await logActivity('task_rescheduled', task, dueDate);
  });
}

export async function moveTasksToDay(ids, dueDate) {
  for (const id of ids) await rescheduleTask(id, dueDate);
}

/** Flags unfinished tasks from earlier days as carried over. They stay in Pending until done. */
export async function rolloverTasks(todayKey) {
  return db.transaction('rw', db.tasks, db.activity, async () => {
    const stale = await db.tasks
      .where('dueDate')
      .below(todayKey)
      .filter((t) => t.status !== 'done' && !t.deletedAt && !t.carriedOver && !isReminder(t))
      .toArray();
    for (const task of stale) {
      await db.tasks.update(task.id, { carriedOver: true });
      await logActivity('task_carried', task, task.dueDate);
    }
    return stale.length;
  });
}

export async function softDeleteTask(id) {
  return db.transaction('rw', db.tasks, db.activity, async () => {
    const task = await db.tasks.get(id);
    if (!task) return;
    await db.tasks.update(id, { deletedAt: nowIso() });
    if (!isReminder(task)) await logActivity('task_deleted', task);
  });
}

export async function restoreTask(id) {
  return db.transaction('rw', db.tasks, db.activity, async () => {
    const task = await db.tasks.get(id);
    if (!task) throw new Error('This task was deleted permanently.');
    await db.tasks.update(id, { deletedAt: null });
    if (!isReminder(task)) await logActivity('task_restored', task);
  });
}

export const purgeTask = (id) =>
  db.transaction('rw', db.tasks, db.tombstones, async () => {
    await db.tasks.delete(id);
    await recordTombstone(db, 'tasks', id);
  });

// Reminder state changes deliberately leave updatedAt alone: they are not edits.
async function patchReminder(id, change) {
  const task = await db.tasks.get(id);
  if (!task) return;
  await db.tasks.update(id, { reminder: { ...task.reminder, ...change } });
}

export const snoozeReminder = (id, until) => patchReminder(id, { snoozedUntil: until.toISOString() });
export const dismissReminder = (id) => patchReminder(id, { dismissedAt: nowIso(), snoozedUntil: null });
export const markReminderFired = (id, forIso) => patchReminder(id, { firedFor: forIso });
export const markDeadlineNotified = (id, forIso) => db.tasks.update(id, { deadlineNotifiedFor: forIso });
