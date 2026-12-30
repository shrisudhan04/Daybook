import { addDaysKey, formatTime } from './date';
import { PRIORITY_RANK, completedDay, dueAt, isOpen, compareTasks } from './taskLogic';
import { LIMITS } from './validation';
import { upcomingAlerts } from './alerts';
import { renewalTitle } from './renewals';
import { dayColumn, isLog, subjectColumn } from './rowTools';
import { cellText, isSection, liveRows, mainColumn, tidy } from './tables';

const WIDGET_DAYS = 7;
const WIDGET_MAX = 80;
const LIST_MAX = 20;
const LIST_TEXT_MAX = 120;
const REMINDERS_AHEAD_MS = 60 * 24 * 60 * 60 * 1000;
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

/** The daily log on the widget: the one written in last (`last` is its id), else the one changed last. */
export function widgetLog(tables, modules, last) {
  const live = new Set(modules.map((m) => m.id));
  return tables
    .filter((t) => t.table && live.has(t.moduleId) && isLog(t) && dayColumn(t.table) && subjectColumn(t.table))
    .sort((a, b) => (b.id === last) - (a.id === last) || (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
}

/**
 * What the other widgets are given: the reminders to come (enough to go on while Onedesk is closed), the renewals, and
 * today's rows of the log. `log` holds the log itself, or nothing.
 */
export function widgetLists({ rows, settings, renewals, log, todayKey, now }) {
  const day = log && dayColumn(log.table);
  const subject = log && subjectColumn(log.table);
  const status = log && mainColumn(log.table);
  const today = log ? liveRows(log.table).filter((r) => !isSection(r) && r.cells[day.id] === todayKey) : [];
  return {
    reminders: upcomingAlerts(rows, { ...settings, deadlineWarningMin: 0 }, now, REMINDERS_AHEAD_MS)
      .slice(0, LIST_MAX)
      .map((a) => ({ at: Date.parse(a.at), title: a.taskTitle, taskId: a.taskId })),
    renewals: renewals
      .filter((n) => n.renewal?.date)
      .sort((a, b) => a.renewal.date.localeCompare(b.renewal.date))
      .slice(0, LIST_MAX)
      .map((n) => ({ title: renewalTitle(n.renewal), date: n.renewal.date })),
    log: log ? [{ title: log.title }] : [],
    logRows: today.slice(0, LIST_MAX).map((r) => {
      const option = status?.options.find((o) => o.id === r.cells[status.id]);
      return { day: todayKey, text: clip(tidy(cellText(subject, r.cells[subject.id])) || 'Empty row', LIST_TEXT_MAX), status: option?.label || '', tone: option?.color || 'grey' };
    }),
  };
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
