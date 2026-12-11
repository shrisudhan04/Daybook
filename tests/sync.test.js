import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, db as phone } from '../src/db/database';
import { syncOnce, markAllDirty } from '../src/sync/engine';
import { mergeReminder, resolveConflict, toRemote } from '../src/sync/merge';
import {
  createTask, updateTask, setTaskDone, softDeleteTask, purgeTask, markReminderFired, dismissReminder, occurrenceId,
} from '../src/services/taskService';
import { createNote, updateNote } from '../src/services/noteService';
import { addCategory, updateSettings, getSettings } from '../src/services/settingsService';
import { nextOccurrence } from '../src/utils/recurrence';
import { addDaysKey, toDayKey } from '../src/utils/date';
import { createFakeCloud } from './fakeCloud';

// The services write to the app's database, which plays the phone. The laptop is a second database.
const laptop = createDatabase('daybook-laptop');
const today = toDayKey();
let cloud;

const sync = (device) => syncOnce(device, cloud.transport);
const syncAll = async () => {
  await sync(phone);
  await sync(laptop);
  await sync(phone);
};
const tick = () => new Promise((r) => setTimeout(r, 5));

beforeEach(async () => {
  await Promise.all([...phone.tables, ...laptop.tables].map((t) => t.clear()));
  cloud = createFakeCloud();
});

describe('sync between two devices', () => {
  it('copies a new task to the other device and leaves both clean', async () => {
    const t = await createTask({ title: 'Buy milk', dueDate: today });
    expect((await phone.tasks.get(t.id))._dirty).toBe(1);
    await syncAll();
    const there = await laptop.tasks.get(t.id);
    expect(there).toMatchObject({ title: 'Buy milk', dueDate: today, _dirty: 0 });
    expect((await phone.tasks.get(t.id))._dirty).toBe(0);
    // History travels too.
    expect(await laptop.activity.where('entityId').equals(t.id).count()).toBe(1);
  });

  it('copies edits back the other way', async () => {
    const t = await createTask({ title: 'Draft' });
    await syncAll();
    await laptop.tasks.update(t.id, { title: 'Final', updatedAt: new Date().toISOString() });
    await sync(laptop);
    await sync(phone);
    expect((await phone.tasks.get(t.id)).title).toBe('Final');
    expect((await phone.tasks.get(t.id))._dirty).toBe(0);
  });

  it('keeps unsent changes while offline and sends them later', async () => {
    cloud.transport.online = false;
    const t = await createTask({ title: 'Offline task' });
    await expect(sync(phone)).rejects.toThrow('offline');
    expect((await phone.tasks.get(t.id))._dirty).toBe(1);
    cloud.transport.online = true;
    await syncAll();
    expect(await laptop.tasks.get(t.id)).toBeTruthy();
  });

  it('lets the later edit win, while keeping reminder state from both sides', async () => {
    const t = await createTask({ title: 'Call', dueDate: today, dueTime: '10:00', reminder: { mode: 'offset', offsetMin: 10 } });
    await syncAll();
    // Offline on both: the laptop dismisses the reminder, then the phone renames the task.
    const r = (await laptop.tasks.get(t.id)).reminder;
    await laptop.tasks.update(t.id, { reminder: { ...r, dismissedAt: new Date().toISOString() } });
    await tick();
    await updateTask(t.id, { ...t, title: 'Call the bank' });
    await syncAll();
    await sync(laptop);
    for (const device of [phone, laptop]) {
      const row = await device.tasks.get(t.id);
      expect(row.title).toBe('Call the bank');
      expect(row.reminder.dismissedAt).toBeTruthy();
    }
  });

  it('does not repeat a reminder that already fired on the other device', async () => {
    const t = await createTask({ title: 'Pills', dueDate: today, dueTime: '08:00', reminder: { mode: 'offset', offsetMin: 0 } });
    await syncAll();
    await markReminderFired(t.id, '2030-01-01T08:00:00.000Z');
    await syncAll();
    expect((await laptop.tasks.get(t.id)).reminder.firedFor).toBe('2030-01-01T08:00:00.000Z');
  });

  it('keeps both versions of a note edited on both devices', async () => {
    const n = await createNote({ title: 'Plan', content: '<p>v1</p>' });
    await syncAll();
    await laptop.notes.update(n.id, { content: '<p>laptop</p>', updatedAt: new Date().toISOString() });
    await tick();
    await updateNote(n.id, { content: '<p>phone</p>' });
    await syncAll();
    await sync(laptop);
    for (const device of [phone, laptop]) {
      const notes = await device.notes.toArray();
      expect(notes).toHaveLength(2);
      expect(notes.find((x) => x.id === n.id).content).toBe('<p>phone</p>');
      expect(notes.find((x) => x.id !== n.id)).toMatchObject({ title: 'Plan (conflicted copy)', content: '<p>laptop</p>' });
    }
  });

  it('syncs the trash, and permanent deletes', async () => {
    const t = await createTask({ title: 'Old' });
    await syncAll();
    await softDeleteTask(t.id);
    await syncAll();
    expect((await laptop.tasks.get(t.id)).deletedAt).toBeTruthy();
    await purgeTask(t.id);
    await syncAll();
    expect(await laptop.tasks.get(t.id)).toBeUndefined();
    expect(await phone.tombstones.count()).toBe(0);
  });

  it('keeps a task edited on one device after it was deleted on the other', async () => {
    const t = await createTask({ title: 'Keep me' });
    await syncAll();
    await purgeTask(t.id);
    await tick();
    await laptop.tasks.update(t.id, { title: 'Keep me, edited' });
    await sync(phone); // the delete reaches the cloud first
    await sync(laptop); // the later edit beats it
    await sync(phone);
    expect((await phone.tasks.get(t.id))?.title).toBe('Keep me, edited');
    expect((await laptop.tasks.get(t.id))?.title).toBe('Keep me, edited');
  });

  it('makes one next occurrence when both devices complete the same repeating task', async () => {
    const t = await createTask({ title: 'Water plants', dueDate: today, recurrence: 'daily' });
    await syncAll();
    // Offline: the laptop completes it the way setTaskDone does...
    const row = await laptop.tasks.get(t.id);
    const nextDue = nextOccurrence(row.dueDate, row.recurrence, today);
    const nextId = occurrenceId(row.seriesId, nextDue);
    await laptop.tasks.add({ ...row, id: nextId, dueDate: nextDue, status: 'open', completedAt: null, spawnedNextId: null });
    await laptop.tasks.update(t.id, { status: 'done', completedAt: new Date().toISOString(), spawnedNextId: nextId });
    // ...and so does the phone.
    const { spawned } = await setTaskDone(t.id, true);
    expect(spawned.id).toBe(nextId);
    await syncAll();
    await sync(laptop);
    for (const device of [phone, laptop]) {
      const open = (await device.tasks.toArray()).filter((x) => x.status === 'open');
      expect(open.map((x) => x.dueDate)).toEqual([addDaysKey(today, 1)]);
    }
  });

  it('merges settings field by field and keeps device-only ones local', async () => {
    await updateSettings({ name: 'Sudhan', theme: 'dark' });
    await syncAll();
    expect((await laptop.settings.get('prefs')).value.name).toBe('Sudhan');
    expect((await laptop.settings.get('prefs')).value.theme).toBeUndefined();
    // Offline: a category added on the phone, the name changed on the laptop.
    await addCategory('Errands');
    const prefs = await laptop.settings.get('prefs');
    await tick();
    await laptop.settings.put({
      key: 'prefs',
      value: { ...prefs.value, theme: 'light', name: 'Shri', _fieldMods: { ...prefs.value._fieldMods, name: new Date().toISOString() } },
    });
    await syncAll();
    await sync(laptop);
    const mine = await getSettings();
    const theirs = (await laptop.settings.get('prefs')).value;
    expect(mine.name).toBe('Shri');
    expect(theirs.categories.map((c) => c.name)).toContain('Errands');
    expect(mine.theme).toBe('dark');
    expect(theirs.theme).toBe('light');
  });

  it('gives a fresh device the account settings instead of its defaults', async () => {
    await addCategory('Gym');
    await syncAll();
    const fresh = createDatabase('daybook-fresh');
    await fresh.settings.put({ key: 'prefs', value: { name: '', categories: [], lastRolloverDay: today } });
    await sync(fresh);
    expect((await fresh.settings.get('prefs')).value.categories.map((c) => c.name)).toContain('Gym');
    await fresh.delete();
  });

  it('re-sends everything when signing in to an account', async () => {
    const t = await createTask({ title: 'Before sign-in' });
    await syncAll();
    cloud = createFakeCloud(); // a new, empty account
    await markAllDirty(phone);
    await sync(phone);
    expect(cloud.rows.has(`task:${t.id}`)).toBe(true);
  });
});

describe('merge rules', () => {
  it('keeps the latest reminder state only while the reminder is the same', () => {
    const base = { mode: 'offset', offsetMin: 10 };
    expect(mergeReminder({ ...base, firedFor: 'b' }, { ...base, firedFor: 'a', dismissedAt: 'x' })).toEqual({
      ...base, firedFor: 'b', dismissedAt: 'x',
    });
    expect(mergeReminder({ mode: 'offset', offsetMin: 30 }, { ...base, dismissedAt: 'x' })).toEqual({ mode: 'offset', offsetMin: 30 });
  });

  it('never sends device-only settings or sync bookkeeping', () => {
    const remote = toRemote('settings', { key: 'prefs', value: { theme: 'dark', name: 'A' }, _dirty: 1, _mod: 't' });
    expect(remote).toEqual({ kind: 'settings', id: 'prefs', data: { value: { name: 'A' } }, modified_at: 't', deleted: false });
    expect(toRemote('tasks', { id: 'x', title: 'T', _dirty: 1, _mod: 't', _syncedMod: 's' }).data).toEqual({ id: 'x', title: 'T' });
  });

  it('only sends a resolved row back when it differs from the cloud', () => {
    const remote = { kind: 'task', id: 'x', data: { id: 'x', title: 'B', reminder: { mode: 'none' } }, modified_at: '2030-01-02T00:00:00.000Z' };
    const local = { id: 'x', title: 'A', reminder: { mode: 'none' }, _mod: '2030-01-01T00:00:00.000Z', _dirty: 1 };
    expect(resolveConflict('tasks', local, remote).push).toBe(false);
    expect(resolveConflict('tasks', { ...local, _mod: '2030-01-03T00:00:00.000Z' }, remote).push).toBe(true);
  });
});

describe('upgrading an existing database', () => {
  it('moves history to string ids and queues everything for the first sync', async () => {
    const old = new Dexie('daybook-upgrade');
    old.version(1).stores({ tasks: 'id', notes: 'id', activity: '++id, at, day, type, entityId', settings: 'key' });
    await old.open();
    await old.tasks.add({ id: 't1', title: 'Old', updatedAt: '2026-01-01T00:00:00.000Z' });
    await old.activity.add({ type: 'task_created', entityId: 't1', at: '2026-01-01T00:00:00.000Z', day: '2026-01-01' });
    await old.settings.put({ key: 'prefs', value: { name: 'Me', theme: 'dark' } });
    old.close();

    const upgraded = createDatabase('daybook-upgrade');
    const [entry] = await upgraded.activity.toArray();
    expect(typeof entry.id).toBe('string');
    expect(entry).toMatchObject({ entityId: 't1', _dirty: 1 });
    expect(await upgraded.tasks.get('t1')).toMatchObject({ _dirty: 1, _mod: '2026-01-01T00:00:00.000Z' });
    expect(Object.keys((await upgraded.settings.get('prefs')).value._fieldMods)).toEqual(['name']);
    await upgraded.delete();
  });
});
