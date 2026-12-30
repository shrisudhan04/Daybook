import { Bell, Bus, Plane, Repeat, Ticket, TrainFront } from 'lucide-react';
import { atTime, formatTime, toDayKey } from '../../utils/date';
import { isOpen, isOverdue, nextReminderAt, reminderTarget } from '../../utils/taskLogic';
import { leadMinutes, repeatDaysIn, repeats, ringsAt } from '../../utils/reminders';
import { cx } from '../../utils/cx';

export const DRAG_TYPE = 'application/x-daybook-task';

/**
 * Indexes tasks by due day, and reminders by the day they go off when that differs from the due day. Reminders of
 * their own (the Reminders page, tickets) show as reminders only: on the day they ring next, or rang,
 * and a repeating one on every later day it rings between the days of `range` ({ from, to }).
 */
export function indexByDay(tasks, ownReminders = [], tickets = [], range = null) {
  const byDay = new Map();
  const reminders = new Map();
  // Tickets show as plain text on the day they leave; their own reminder rings but isn't shown twice.
  const trips = new Map();
  const ticketReminders = new Set();
  for (const n of tickets) {
    if (n.deletedAt || !n.ticket?.date) continue;
    if (n.reminderId) ticketReminders.add(n.reminderId);
    if (!trips.has(n.ticket.date)) trips.set(n.ticket.date, []);
    trips.get(n.ticket.date).push(n);
  }
  for (const list of trips.values()) list.sort((a, b) => (a.ticket.time || '').localeCompare(b.ticket.time || ''));
  for (const t of tasks) {
    if (t.dueDate) {
      if (!byDay.has(t.dueDate)) byDay.set(t.dueDate, []);
      byDay.get(t.dueDate).push(t);
    }
    const at = isOpen(t) ? reminderTarget(t) : null;
    if (at) {
      const day = toDayKey(at);
      if (day !== t.dueDate) {
        if (!reminders.has(day)) reminders.set(day, []);
        reminders.get(day).push({ task: t, at });
      }
    }
  }
  for (const r of ownReminders) {
    if (r.deletedAt || !r.dueDate || !r.dueTime || ticketReminders.has(r.id)) continue;
    // One that rings before its time shows at its time, not at the ring.
    const at = leadMinutes(r) ? atTime(r.dueDate, r.dueTime) : nextReminderAt(r) || ringsAt(r);
    const day = toDayKey(at);
    if (!reminders.has(day)) reminders.set(day, []);
    reminders.get(day).push({ task: r, at });
    if (!range || !isOpen(r) || !repeats(r)) continue;
    for (const later of repeatDaysIn(r, range.from, range.to)) {
      if (later === day) continue; // snoozed onto a day it rings anyway
      if (!reminders.has(later)) reminders.set(later, []);
      reminders.get(later).push({ task: r, at: atTime(later, r.dueTime) });
    }
  }
  for (const list of reminders.values()) list.sort((a, b) => a.at - b.at);
  for (const list of byDay.values()) {
    list.sort((a, b) => Number(!isOpen(a)) - Number(!isOpen(b)) || (a.dueTime || '99').localeCompare(b.dueTime || '99'));
  }
  return { byDay, reminders, trips };
}

export function CalendarTask({ task, now, onOpen, showTime = true, draggable = true }) {
  const done = !isOpen(task);
  const overdue = isOverdue(task, now);
  return (
    <button
      type="button"
      className={cx('cal-task', `cal-task--${task.priority}`, done && 'is-done', overdue && 'is-overdue')}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(task);
      }}
      draggable={draggable && !done}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, task.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      title={`${task.title}${task.dueTime ? ` at ${formatTime(task.dueTime)}` : ''}${overdue ? ' (overdue)' : ''}`}
    >
      {showTime && task.dueTime && <span className="cal-task__time">{formatTime(task.dueTime).replace(':00', '')}</span>}
      <span className="cal-task__title">{task.title}</span>
      {task.recurrence !== 'none' && <Repeat size={11} aria-label="Repeats" />}
    </button>
  );
}

export function CalendarReminder({ item, onOpen }) {
  return (
    <button
      type="button"
      className="cal-reminder"
      onClick={(e) => {
        e.stopPropagation();
        onOpen(item.task);
      }}
      title={`Reminder: ${item.task.title}`}
    >
      <Bell size={11} aria-hidden />
      <span className="cal-task__time">{formatTime(`${String(item.at.getHours()).padStart(2, '0')}:${String(item.at.getMinutes()).padStart(2, '0')}`).replace(':00', '')}</span>
      <span className="cal-task__title">{item.task.title}</span>
      {repeats(item.task) && <Repeat size={11} aria-label="Repeats" />}
    </button>
  );
}

/** Props that turn an element into a drop target for rescheduling. */
export function dropTarget(onDropTask, setOver, key) {
  return {
    onDragOver: (e) => {
      if (![...e.dataTransfer.types].includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setOver(key);
    },
    onDragLeave: () => setOver((k) => (k === key ? null : k)),
    onDrop: (e) => {
      const id = e.dataTransfer.getData(DRAG_TYPE);
      setOver(null);
      if (id) {
        e.preventDefault();
        onDropTask(id, key);
      }
    },
  };
}

const TRIP_ICONS = { bus: Bus, train: TrainFront, flight: Plane };

/** A ticket's trip, as plain text: the kind of ticket, the time it leaves and the route. Not a task. */
/** A trip as a badge. `compact` (the month grid): only its icon and departure time; the route is in its tooltip. */
export function CalendarTrip({ note, showTime = true, compact = false }) {
  const t = note.ticket;
  const Icon = TRIP_ICONS[t.mode] || Ticket;
  const route = [t.from, t.to].filter(Boolean).join(' → ');
  return (
    <span className={`cal-trip is-${t.mode || 'other'}${compact ? ' is-compact' : ''}`} title={`${route}${t.time ? ` at ${formatTime(t.time)}` : ''}`} aria-label={compact ? `${route}${t.time ? ` at ${formatTime(t.time)}` : ''}` : undefined}>
      <Icon size={12} aria-hidden />
      {showTime && t.time && <span className="cal-task__time">{formatTime(t.time).replace(':00', '')}</span>}
      {!compact && <span className="cal-task__title">{route}</span>}
    </span>
  );
}
