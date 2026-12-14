import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import {
  createTask, rolloverTasks, setTaskDone, softDeleteTask, restoreTask, updateTask, snoozeReminder, dismissReminder,
} from '../src/services/taskService';
import { createNote, discardIfEmpty, updateNote, linkNoteToTask } from '../src/services/noteService';
import { addCategory, renameCategory, getSettings } from '../src/services/settingsService';
import { exportBackup, importBackup } from '../src/services/backupService';
import { toDayKey, addDaysKey } from '../src/utils/date';

const today = toDayKey();

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('taskService', () => {
  it('creates, validates and logs tasks', async () => {
    await expect(createTask({ title: '' })).rejects.toMatchObject({ errors: { title: expect.any(String) } });
    const t = await createTask({ title: ' Write report ', dueDate: today, priority: 'high' });
    expect(t).toMatchObject({ title: 'Write report', status: 'open', priority: 'high' });
    expect(await db.activity.where('type').equals('task_created').count()).toBe(1);
  });

  it('schedules the next repeat on completion and withdraws it on reopen', async () => {
    const t = await createTask({ title: 'Water plants', dueDate: today, recurrence: 'daily', subtasks: [{ title: 'Balcony', done: true }] });
    const { spawned } = await setTaskDone(t.id, true);
    expect(spawned.dueDate).toBe(addDaysKey(today, 1));
    expect(spawned.subtasks[0].done).toBe(false);
    expect((await db.tasks.get(t.id)).spawnedNextId).toBe(spawned.id);
    await setTaskDone(t.id, false);
    expect(await db.tasks.get(spawned.id)).toBeUndefined();
    expect((await db.tasks.get(t.id)).status).toBe('open');
  });

  it('flags unfinished earlier tasks as carried over, once', async () => {
    await createTask({ title: 'Old', dueDate: addDaysKey(today, -2) });
    await createTask({ title: 'Done old', dueDate: addDaysKey(today, -2) }).then((t) => setTaskDone(t.id, true));
    expect(await rolloverTasks(today)).toBe(1);
    expect(await rolloverTasks(today)).toBe(0);
  });

  it('keeps reminder state across unrelated edits and resets it when the due time moves', async () => {
    const t = await createTask({ title: 'Call', dueDate: today, dueTime: '10:00', reminder: { mode: 'offset', offsetMin: 10 } });
    await snoozeReminder(t.id, new Date(Date.now() + 60000));
    await updateTask(t.id, { ...t, title: 'Call bank' });
    expect((await db.tasks.get(t.id)).reminder.snoozedUntil).toBeTruthy();
    await updateTask(t.id, { ...t, dueTime: '11:00' });
    expect((await db.tasks.get(t.id)).reminder.snoozedUntil).toBeUndefined();
    await dismissReminder(t.id);
    expect((await db.tasks.get(t.id)).reminder.dismissedAt).toBeTruthy();
  });

  it('soft-deletes and restores', async () => {
    const t = await createTask({ title: 'Temp' });
    await softDeleteTask(t.id);
    expect((await db.tasks.get(t.id)).deletedAt).toBeTruthy();
    await restoreTask(t.id);
    expect((await db.tasks.get(t.id)).deletedAt).toBeNull();
  });
});

describe('noteService and settings', () => {
  it('saves notes, links tasks and logs one edit per day', async () => {
    const n = await createNote({ title: 'Ideas', tags: ['#Work', 'work', 'plans'] });
    expect(n.tags).toEqual(['Work', 'plans']);
    await updateNote(n.id, { title: 'Ideas 2' });
    await updateNote(n.id, { title: 'Ideas 3' });
    expect(await db.activity.where('entityId').equals(n.id).count()).toBe(1);
    const t = await createTask({ title: 'T' });
    await linkNoteToTask(n.id, t.id);
    expect(await db.notes.where('linkedTaskIds').equals(t.id).count()).toBe(1);
  });

  it('removes a note left empty with its history, and keeps a written one', async () => {
    const empty = await createNote({ id: 'new-1', title: 'Plan', category: 'Work' });
    expect(empty.id).toBe('new-1');
    await updateNote(empty.id, { title: ' ', content: '<ul><li><p></p></li></ul>', contentText: '\n' });
    const written = await createNote({ contentText: 'Milk' });
    await discardIfEmpty(empty.id);
    await discardIfEmpty(written.id);
    expect((await db.notes.toArray()).map((n) => n.id)).toEqual([written.id]);
    expect(await db.activity.where('entityId').equals(empty.id).count()).toBe(0);
    expect((await db.tombstones.toArray()).map((t) => t.kind).sort()).toEqual(['activity', 'note']);
  });

  it('renames categories everywhere they are used', async () => {
    await addCategory('Errands');
    const t = await createTask({ title: 'Post office', category: 'Errands' });
    await renameCategory('Errands', 'Chores');
    expect((await db.tasks.get(t.id)).category).toBe('Chores');
    expect((await getSettings()).categories.some((c) => c.name === 'Chores')).toBe(true);
    await expect(addCategory('chores')).rejects.toThrow(/already exists/);
  });

  it('round-trips a backup', async () => {
    await createTask({ title: 'Keep me' });
    const backup = await exportBackup();
    await Promise.all(db.tables.map((t) => t.clear()));
    await importBackup(backup, 'replace');
    expect(await db.tasks.count()).toBe(1);
    await expect(importBackup({ foo: 1 })).rejects.toThrow(/isn't a Daybook backup/);
  });
});

describe('alarm reminders', () => {
  it('keeps the alarm setting through edits and onto the next repeat', async () => {
    const t = await createTask({ title: 'Take medicine', dueDate: today, dueTime: '09:00', recurrence: 'daily', reminder: { mode: 'offset', offsetMin: 0, alarm: true } });
    expect(t.reminder).toEqual({ mode: 'offset', offsetMin: 0, alarm: true });
    // Snoozing, then turning the alarm off, keeps the snooze but drops the alarm.
    await snoozeReminder(t.id, new Date(Date.now() + 600000));
    const draft = { ...t, reminder: { mode: 'offset', offsetMin: 0, alarm: false } };
    const edited = await updateTask(t.id, draft);
    expect(edited.reminder.alarm).toBeUndefined();
    expect(edited.reminder.snoozedUntil).toBeTruthy();
    await updateTask(t.id, { ...draft, reminder: { mode: 'offset', offsetMin: 0, alarm: true } });
    const { spawned } = await setTaskDone(t.id, true);
    expect(spawned.reminder).toEqual({ mode: 'offset', offsetMin: 0, alarm: true });
  });
});
