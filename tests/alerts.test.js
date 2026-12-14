import { describe, expect, it } from 'vitest';
import { alertNumber, upcomingAlerts, MAX_ALERTS } from '../src/utils/alerts';

const day = '2030-03-04';
const now = new Date(2030, 2, 4, 8, 0);
const settings = { deadlineWarningMin: 60 };
const task = (over = {}) => ({
  id: 't1',
  title: 'Send invoice',
  description: '',
  dueDate: day,
  dueTime: '15:00',
  status: 'open',
  deletedAt: null,
  reminder: { mode: 'offset', offsetMin: 30 },
  ...over,
});

describe('upcomingAlerts', () => {
  it('lists the reminder and the deadline warning with stable numeric ids', () => {
    const alerts = upcomingAlerts([task()], settings, now);
    expect(alerts).toEqual([
      expect.objectContaining({ kind: 'deadline', at: new Date(2030, 2, 4, 14, 0).toISOString(), title: 'Due in 1 hour: Send invoice', body: 'Deadline at 3:00 PM' }),
      expect.objectContaining({ kind: 'reminder', at: new Date(2030, 2, 4, 14, 30).toISOString(), title: 'Reminder: Send invoice', body: 'Due 3:00 PM' }),
    ]);
    expect(alerts[1].id).toBe(alertNumber('r:t1'));
    expect(alerts.every((a) => Number.isInteger(a.id) && a.id > 0 && a.id < 2 ** 31)).toBe(true);
  });

  it('skips what already fired, is done, deleted, past or too far ahead', () => {
    const at = new Date(2030, 2, 4, 14, 30).toISOString();
    const due = new Date(2030, 2, 4, 15, 0).toISOString();
    expect(upcomingAlerts([task({ reminder: { mode: 'offset', offsetMin: 30, firedFor: at }, deadlineNotifiedFor: due })], settings, now)).toEqual([]);
    expect(upcomingAlerts([task({ status: 'done' })], settings, now)).toEqual([]);
    expect(upcomingAlerts([task({ deletedAt: '2030-03-01T00:00:00Z' })], settings, now)).toEqual([]);
    expect(upcomingAlerts([task({ dueTime: '07:00' })], settings, now)).toEqual([]);
    expect(upcomingAlerts([task({ dueDate: '2030-06-01' })], settings, now)).toEqual([]);
  });

  it('follows snoozes and leaves out dismissed reminders and disabled warnings', () => {
    const snoozed = upcomingAlerts([task({ reminder: { mode: 'offset', offsetMin: 30, snoozedUntil: new Date(2030, 2, 4, 9, 0).toISOString() } })], { deadlineWarningMin: 0 }, now);
    expect(snoozed).toEqual([expect.objectContaining({ kind: 'reminder', at: new Date(2030, 2, 4, 9, 0).toISOString() })]);
    expect(upcomingAlerts([task({ reminder: { mode: 'offset', offsetMin: 30, dismissedAt: 'x' } })], { deadlineWarningMin: 0 }, now)).toEqual([]);
  });

  it('keeps within the number of notifications a phone will hold', () => {
    const many = Array.from({ length: 100 }, (_, i) => task({ id: `t${i}`, dueTime: null, reminder: { mode: 'custom', customAt: new Date(now.getTime() + (i + 1) * 60000).toISOString() } }));
    const alerts = upcomingAlerts(many, settings, now);
    expect(alerts).toHaveLength(MAX_ALERTS);
    expect(alerts[0].taskId).toBe('t0');
  });
});

describe('alarms', () => {
  it('marks reminders set to ring as alarms, never deadline warnings', () => {
    const alerts = upcomingAlerts([task({ reminder: { mode: 'offset', offsetMin: 30, alarm: true } })], settings, now);
    expect(alerts.find((a) => a.kind === 'reminder')).toMatchObject({ alarm: true, taskTitle: 'Send invoice' });
    expect(alerts.find((a) => a.kind === 'deadline').alarm).toBeUndefined();
    expect(upcomingAlerts([task()], settings, now).find((a) => a.kind === 'reminder').alarm).toBe(false);
  });
});

describe('reminder cards', () => {
  it('say what they are and how important the task is', () => {
    const find = (over, kind) => upcomingAlerts([task({ priority: 'high', ...over })], settings, now).find((a) => a.kind === kind);
    expect(find({}, 'reminder')).toMatchObject({ label: 'Reminder', priority: 'high' });
    expect(find({ reminder: { mode: 'offset', offsetMin: 30, alarm: true } }, 'reminder').label).toBe('Alarm');
    expect(find({}, 'deadline')).toMatchObject({ label: 'Due in 1 hour', priority: 'high' });
  });
});
