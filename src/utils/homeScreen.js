import { addDaysKey, formatTime } from './date';
import { PRIORITY_RANK, completedDay, dueAt, isOpen, compareTasks } from './taskLogic';
import { LIMITS } from './validation';

const WIDGET_DAYS = 7;
const WIDGET_MAX = 80;
const SHARED_TITLE_MAX = 120;

/**
 * The tasks the Android Today widget is given: open ones due up to a week ahead (so it stays
 * right across midnight while Onedesk is closed) and the ones finished today. alertIds lets the
 * widget cancel a task's reminders when it is ticked off there.
 */
export function widgetTasks(tasks, todayKey, alerts = []) {
  const alertIds = new Map();
  for (const a of alerts) alertIds.set(a.taskId, [...(alertIds.get(a.taskId) || []), a.id]);
  const until = addDaysKey(todayKey, WIDGET_DAYS);
  return tasks
    .filter((t) => !t.deletedAt && t.dueDate)
    .filter((t) => (isOpen(t) ? t.dueDate <= until : completedDay(t) === todayKey || (t.dueDate >= todayKey && t.dueDate <= until)))
    .sort((a, b) => compareTasks(a, b, 'due'))
    .slice(0, WIDGET_MAX)
    .map((t) => ({
      id: t.id,
      title: t.title,
      dueDate: t.dueDate,
      time: formatTime(t.dueTime),
      dueAt: dueAt(t).getTime(),
      priority: t.priority,
      rank: PRIORITY_RANK[t.priority] ?? 1,
      done: !isOpen(t),
      completedDay: completedDay(t),
      alertIds: alertIds.get(t.id) || [],
    }));
}

function clip(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Text shared from another app, as a task: the subject (a page title, an email subject) or the
 * first line becomes the title; the full text goes in the description when there is more to it.
 */
export function taskFromShared({ text = '', subject = '' }) {
  const body = text.replace(/\r\n/g, '\n').trim();
  const firstLine = body.split('\n').find((l) => l.trim())?.trim() || '';
  const raw = subject.trim() || firstLine;
  const title = clip(raw.replace(/\s+/g, ' '), SHARED_TITLE_MAX);
  const description = body && (body !== title) ? body.slice(0, LIMITS.taskDescription) : '';
  return { title, description };
}

/** Text shared from another app, as plain text for a note (its first line becomes the title). */
export function noteTextFromShared({ text = '', subject = '' }) {
  const body = text.replace(/\r\n/g, '\n').trim();
  const head = subject.trim();
  return head && !body.startsWith(head) ? `${head}\n${body}` : body || head;
}
