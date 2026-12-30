import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { indexByDay } from '../src/components/calendar/CalendarItems';
import { db } from '../src/db/database';
import { deleteRenewal, restoreRenewal, saveRenewal } from '../src/services/renewalService';
import { catchUp, saveReminder, setReminderOn } from '../src/services/reminderService';
import { setTaskDone } from '../src/services/taskService';
import { parseQuickTask } from '../src/utils/quickParse';
import { nextOccurrence } from '../src/utils/recurrence';
import { leadLabel, nextRing, repeatDaysIn, repeatLabel, splitLead } from '../src/utils/reminders';
import { upcomingAlerts } from '../src/utils/alerts';
import { leftLabel, leftTone } from '../src/utils/renewals';

// Monday 4 March 2030, 8:00
const now = new Date(2030, 2, 4, 8, 0);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now });
  await Promise.all(db.tables.map((t) => t.clear()));
});
afterEach(() => vi.useRealTimers());

const base = (over) => ({ title: 'Call', dueTime: '09:00', recurrence: 'none', repeatDays: [], alarm: false, ...over });

describe('repeating every year', () => {
  it('rings on the same date each year, and keeps 29 February', () => {
    const row = base({ dueDate: '2028-02-29', repeatFrom: '2028-02-29', recurrence: 'yearly' });
    expect(nextRing(row, new Date(2028, 2, 1))).toBe('2029-02-28');
    expect(nextRing(row, new Date(2031, 5, 1))).toBe('2032-02-29');
    expect(repeatLabel(row)).toBe('Every year');
  });

  it('starts with the next birthday when the date given is long ago', async () => {
    const r = await saveReminder(null, base({ dueDate: '1990-08-15', recurrence: 'yearly' }));
    expect(r.dueDate).toBe('2030-08-15');
    vi.setSystemTime(new Date(2030, 7, 15, 9, 5));
    await setTaskDone(r.id, true);
    expect(await db.tasks.get(r.id)).toMatchObject({ status: 'open', dueDate: '2031-08-15' });
  });

  it('works for tasks and in quick add', () => {
    expect(nextOccurrence('2029-05-10', 'yearly', '2030-03-04')).toBe('2030-05-10');
    expect(parseQuickTask('Pay tax every year', { todayKey: '2030-03-04' })).toMatchObject({ title: 'Pay tax', recurrence: 'yearly' });
  });
});

describe('repeating reminders in the Calendar', () => {
  const days = (over, from = '2030-03-01', to = '2030-03-31') => repeatDaysIn(base({ dueDate: '2030-03-05', repeatFrom: '2030-03-05', ...over }), from, to);

  it('lists the days it rings after the next one', () => {
    expect(days({ recurrence: 'daily' })).toHaveLength(26);
    expect(days({ recurrence: 'weekly' })).toEqual(['2030-03-12', '2030-03-19', '2030-03-26']);
    expect(days({ recurrence: 'days', repeatDays: [1, 5] })).toEqual(['2030-03-08', '2030-03-11', '2030-03-15', '2030-03-18', '2030-03-22', '2030-03-25', '2030-03-29']);
    expect(days({ recurrence: 'none' })).toEqual([]);
  });

  it('reaches months far ahead', () => {
    expect(days({ recurrence: 'monthly', dueDate: '2030-03-31', repeatFrom: '2030-01-31' }, '2031-02-01', '2031-04-30')).toEqual(['2031-02-28', '2031-03-31', '2031-04-30']);
    expect(days({ recurrence: 'yearly' }, '2039-12-26', '2040-03-31')).toEqual(['2040-03-05']);
    expect(days({ recurrence: 'weekly' }, '2050-03-01', '2050-03-31')).toHaveLength(5);
    expect(days({ recurrence: 'daily' }, '2030-01-01', '2030-02-28')).toEqual([]);
  });

  it('shows a repeating one on each of its days, once per day, and one switched off only on its own', () => {
    const row = { id: 'r', kind: 'reminder', status: 'open', reminder: { mode: 'offset', offsetMin: 0 }, ...base({ dueDate: '2030-03-05', repeatFrom: '2030-03-05', recurrence: 'weekly' }) };
    const range = { from: '2030-02-25', to: '2030-04-07' };
    const { reminders } = indexByDay([], [row], [], range);
    expect([...reminders.keys()]).toEqual(['2030-03-05', '2030-03-12', '2030-03-19', '2030-03-26', '2030-04-02']);
    expect(reminders.get('2030-03-12')[0].at).toEqual(new Date(2030, 2, 12, 9, 0));
    const snoozed = { ...row, reminder: { ...row.reminder, snoozedUntil: new Date(2030, 2, 12, 7).toISOString() } };
    expect(indexByDay([], [snoozed], [], range).reminders.get('2030-03-12')).toHaveLength(1);
    expect(indexByDay([], [{ ...row, status: 'done' }], [], range).reminders.size).toBe(1);
  });
});

describe('ringing before its time', () => {
  it('rings that long before, and repeats that way', async () => {
    const r = await saveReminder(null, base({ dueDate: '2030-03-05', dueTime: '10:00', recurrence: 'weekly', offsetMin: 30 }));
    const alerts = upcomingAlerts(await db.tasks.toArray(), {}, now);
    expect(alerts.map((a) => a.at)).toEqual([new Date(2030, 2, 5, 9, 30).toISOString(), new Date(2030, 2, 12, 9, 30).toISOString()]);
    expect(alerts[0].body).toBe('10:00 AM, in 30 minutes · Every week');
    vi.setSystemTime(new Date(2030, 2, 5, 9, 31));
    await setTaskDone(r.id, true); // before its own time, after the ring
    expect(await db.tasks.get(r.id)).toMatchObject({ dueDate: '2030-03-12', reminder: { offsetMin: 30 } });
    await catchUp(r.id, new Date(2030, 2, 19, 9, 45));
    expect(await db.tasks.get(r.id)).toMatchObject({ dueDate: '2030-03-19', reminder: { offsetMin: 30 } });
  });

  it('refuses one whose ring has passed, or that is not a whole number', async () => {
    const soon = base({ dueDate: '2030-03-04', dueTime: '10:00' });
    await expect(saveReminder(null, { ...soon, offsetMin: 1440 })).rejects.toMatchObject({ errors: { offsetMin: 'That long before has already passed.' } });
    await expect(saveReminder(null, { ...soon, offsetMin: NaN })).rejects.toMatchObject({ errors: { offsetMin: expect.any(String) } });
    await expect(saveReminder(null, { ...soon, offsetMin: 1.5 })).rejects.toMatchObject({ errors: { offsetMin: expect.any(String) } });
  });

  it('shows in the Calendar at its own time, and never comes back on already ringing', async () => {
    const r = await saveReminder(null, base({ dueDate: '2030-03-08', dueTime: '10:00', offsetMin: 2880 }));
    expect(indexByDay([], [r]).reminders.get('2030-03-08')[0].at).toEqual(new Date(2030, 2, 8, 10, 0));
    await setReminderOn(r.id, false);
    vi.setSystemTime(new Date(2030, 2, 10, 8, 0));
    expect((await setReminderOn(r.id, true)).dueDate).toBe('2030-03-12');
  });

  it('says how long in its largest unit', () => {
    expect([5, 60, 90, 2880, 10080].map(leadLabel)).toEqual(['5 minutes', '1 hour', '90 minutes', '2 days', '1 week']);
    expect(splitLead(180)).toEqual({ count: 3, unit: '60' });
  });
});

describe('renewals', () => {
  const passport = { kind: 'passport', name: 'Asha', date: '2030-12-31', remind: [60, 30, 7] };
  const rows = async () => (await db.tasks.toArray()).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  it('reminds 60, 30 and 7 days before', async () => {
    const note = await saveRenewal(null, passport);
    expect(note).toMatchObject({ kind: 'renewal', title: 'Asha' });
    expect((await rows()).map((r) => [r.dueDate, r.dueTime, r.before, r.renewal])).toEqual([
      ['2030-11-01', '09:00', 60, note.id],
      ['2030-12-01', '09:00', 30, note.id],
      ['2030-12-24', '09:00', 7, note.id],
    ]);
    expect((await rows())[0].title).toBe('Passport (Asha) expires on Dec 31, 2030');
  });

  it('takes your own days and time', async () => {
    const note = await saveRenewal(null, { ...passport, remind: [14, 60, 14, 0, 999], time: '18:30' });
    expect(note.renewal.remind).toEqual([60, 14]);
    expect((await rows()).map((r) => [r.dueDate, r.dueTime])).toEqual([['2030-11-01', '18:30'], ['2030-12-17', '18:30']]);
    await saveRenewal(note.id, { ...note.renewal, time: '08:00' });
    expect((await rows()).map((r) => r.dueTime)).toEqual(['08:00', '08:00']);
    await expect(saveRenewal(null, { ...passport, time: '' })).rejects.toMatchObject({ errors: { time: 'Pick a time.' } });
  });

  it('leaves out reminders whose day has gone', async () => {
    await saveRenewal(null, { ...passport, date: '2030-03-25' });
    expect((await rows()).map((r) => r.before)).toEqual([7]);
    await saveRenewal(null, { ...passport, date: '2029-01-01' });
    expect(await db.tasks.count()).toBe(1);
  });

  it('moves the reminders with a new date, and drops the ones switched off', async () => {
    const note = await saveRenewal(null, passport);
    vi.setSystemTime(new Date(2030, 10, 1, 9, 5));
    await setTaskDone((await rows())[0].id, true);
    await saveRenewal(note.id, { ...passport, date: '2040-12-31', remind: [60, 7] });
    expect((await rows()).map((r) => [r.dueDate, r.status])).toEqual([['2040-11-01', 'open'], ['2040-12-24', 'open']]);
  });

  it('takes its reminders to the trash and makes them again when restored', async () => {
    const note = await saveRenewal(null, passport);
    await deleteRenewal(note.id);
    expect(await db.tasks.count()).toBe(0);
    await restoreRenewal(note.id);
    expect(await db.tasks.count()).toBe(3);
  });

  it('checks what was typed', async () => {
    await expect(saveRenewal(null, { ...passport, date: '' })).rejects.toMatchObject({ errors: { date: 'Pick the date.' } });
    await expect(saveRenewal(null, { ...passport, kind: 'other', name: ' ' })).rejects.toMatchObject({ errors: { name: 'Say what it is.' } });
    expect(await db.notes.count()).toBe(0);
  });

  it('says how long is left', () => {
    expect([-1, 0, 1, 45].map(leftLabel)).toEqual(['Expired', 'Today', '1 day left', '45 days left']);
    expect([-1, 7, 30, 60, 61].map(leftTone)).toEqual(['red', 'red', 'amber', 'blue', 'green']);
  });
});
