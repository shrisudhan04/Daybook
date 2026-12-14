import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db/database';
import { catchUp, saveReminder, setReminderOn } from '../src/services/reminderService';
import { rolloverTasks, setTaskDone, snoozeReminder, softDeleteTask } from '../src/services/taskService';
import { resolveConflict, toRemote } from '../src/sync/merge';
import { upcomingAlerts } from '../src/utils/alerts';
import { dayFor, firstRing, nextRing, repeatLabel, timeUntil } from '../src/utils/reminders';

// Monday 4 March 2030, 8:00
const now = new Date(2030, 2, 4, 8, 0);
const draft = (over = {}) => ({ title: 'Take the medicine', dueDate: '2030-03-04', dueTime: '09:00', recurrence: 'none', alarm: true, ...over });
const at = (day, h, m = 0) => new Date(2030, 2, day, h, m);
const alertsFor = async (when = now) => upcomingAlerts(await db.tasks.toArray(), { deadlineWarningMin: 60 }, when);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now });
  await Promise.all(db.tables.map((t) => t.clear()));
});
afterEach(() => vi.useRealTimers());

describe('reminders of their own', () => {
  it('rings once, as an alarm, and never warns about a deadline', async () => {
    const r = await saveReminder(null, draft());
    const alerts = await alertsFor();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ key: `r:${r.id}`, alarm: true, repeats: false, label: 'Alarm', at: at(4, 9).toISOString(), body: '9:00 AM' });
    expect(await db.activity.count()).toBe(0);
  });

  it('refuses a missing title and a time that has passed', async () => {
    await expect(saveReminder(null, draft({ title: ' ' }))).rejects.toMatchObject({ errors: { title: expect.any(String) } });
    await expect(saveReminder(null, draft({ dueTime: '07:00' }))).rejects.toMatchObject({ errors: { dueTime: 'This time has already passed.' } });
  });

  it('hands over every day of a repeating one, each with its own id', async () => {
    const r = await saveReminder(null, draft({ recurrence: 'daily', dueTime: '07:00' }));
    expect(r.dueDate).toBe('2030-03-05'); // 7:00 has gone today
    const alerts = await alertsFor();
    expect(alerts.length).toBeGreaterThanOrEqual(13);
    expect(new Set(alerts.map((a) => a.id)).size).toBe(alerts.length);
    expect(alerts[0]).toMatchObject({ key: `r:${r.id}@2030-03-05`, repeats: true, body: '7:00 AM · Every day' });
    expect(alerts[1].at).toBe(at(6, 7).toISOString());
  });

  it('moves a repeating one on when it is done, and ignores a late Done from an earlier day', async () => {
    const r = await saveReminder(null, draft({ recurrence: 'daily' }));
    vi.setSystemTime(at(4, 9, 5));
    await setTaskDone(r.id, true);
    expect(await db.tasks.get(r.id)).toMatchObject({ status: 'open', dueDate: '2030-03-05' });
    vi.setSystemTime(at(5, 9, 5));
    await setTaskDone(r.id, true, at(4, 9, 6));
    expect((await db.tasks.get(r.id)).dueDate).toBe('2030-03-05');
    expect(await db.tasks.count()).toBe(1);
  });

  it('moves an unanswered one to its latest time, without its old snooze', async () => {
    const r = await saveReminder(null, draft({ recurrence: 'daily' }));
    await snoozeReminder(r.id, at(4, 9, 30));
    expect((await alertsFor(at(4, 9, 10)))[0]).toMatchObject({ key: `r:${r.id}@2030-03-04`, at: at(4, 9, 30).toISOString() });
    await catchUp(r.id, at(6, 10));
    const row = await db.tasks.get(r.id);
    expect(row.dueDate).toBe('2030-03-06');
    expect(row.reminder).toEqual({ mode: 'offset', offsetMin: 0, alarm: true });
  });

  it('switches off and on again for the next time', async () => {
    const r = await saveReminder(null, draft());
    await setReminderOn(r.id, false);
    expect(await alertsFor()).toEqual([]);
    vi.setSystemTime(at(4, 12));
    await setReminderOn(r.id, true);
    expect((await db.tasks.get(r.id)).dueDate).toBe('2030-03-05');
  });

  it('rings only on the chosen days', async () => {
    await expect(saveReminder(null, draft({ recurrence: 'days', repeatDays: [] }))).rejects.toMatchObject({ errors: { repeatDays: 'Pick at least one day.' } });
    const r = await saveReminder(null, draft({ recurrence: 'days', repeatDays: [3, 6] }));
    expect(r.dueDate).toBe('2030-03-06'); // Wednesday
    const days = (await alertsFor()).map((a) => new Date(a.at).getDay());
    expect(days).toEqual([3, 6, 3, 6]);
    expect(repeatLabel(r)).toBe('Wed, Sat');
    expect(repeatLabel({ recurrence: 'days', repeatDays: [1, 2, 3, 4, 5] })).toBe('Monday to Friday');
    expect(repeatLabel({ recurrence: 'days', repeatDays: [0, 1, 2, 3, 4, 5, 6] })).toBe('Every day');
  });

  it('keeps the 31st', () => {
    expect(nextRing(draft({ recurrence: 'monthly', repeatFrom: '2030-01-31', dueDate: '2030-02-28' }), new Date(2030, 1, 28, 10))).toBe('2030-03-31');
  });

  it('is not carried over like a task, and deletes without history', async () => {
    const r = await saveReminder(null, draft());
    expect(await rolloverTasks('2030-03-06')).toBe(0);
    await softDeleteTask(r.id);
    expect(await db.activity.count()).toBe(0);
    expect(await alertsFor()).toEqual([]);
  });

  it('keeps the newer time when two devices changed it', async () => {
    const r = await saveReminder(null, draft({ recurrence: 'daily' }));
    const row = await db.tasks.get(r.id);
    const phone = { ...row, _mod: '2030-03-04T05:10:00.000Z', reminder: { ...row.reminder, snoozedUntil: at(4, 9, 10).toISOString() } };
    const pc = { ...row, _mod: '2030-03-04T05:11:00.000Z', dueDate: '2030-03-05' };
    const merged = resolveConflict('tasks', pc, { ...toRemote('tasks', phone), modified_at: phone._mod }, { makeId: () => 'x' });
    expect(merged.row).toMatchObject({ dueDate: '2030-03-05' });
    expect(merged.row.reminder.snoozedUntil).toBeUndefined();
  });

  it('follows the time of day: today, or tomorrow once it has passed', () => {
    const late = at(4, 23, 10);
    expect(dayFor('23:40', late)).toBe('2030-03-04');
    expect(dayFor('07:00', late)).toBe('2030-03-05');
  });

  it('says how long it still takes', () => {
    expect(timeUntil(at(4, 10, 5), now)).toBe('2 hours 5 minutes');
    expect(timeUntil(at(6, 9), now)).toBe('2 days 1 hour');
    expect(timeUntil(at(4, 8, 1), now)).toBe('1 minute');
  });
});
