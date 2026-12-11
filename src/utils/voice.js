import { compareTasks, defaultReminderFor, isOpen, isOverdue, todaysPlan } from './taskLogic';
import { formatTime, relativeDay } from './date';
import { parseQuickTask } from './quickParse';

export const WAKE_PHRASE = 'Hey Sivi';

/*
 * Speech recognisers don't know the name "Sivi", so they write down whatever it
 * sounds like. These are the spellings seen for it; "Siri" is left out on purpose
 * so an iPhone nearby never wakes Daybook.
 */
const NAME = '(?:(?:s|c|sh)(?:ee|ea|ie|i|e|y)\\s?vv?(?:ee|ie|ey|i|y)|civic)';
const WAKE = new RegExp(`(?:^|\\b)(?:hey|hay|hi|okay|ok|a)[\\s,]+${NAME}\\b[\\s,.!?]*(.*)$`, 'i');

const ADD = /^(?:please\s+)?(?:add(?:\s+a)?(?:\s+task)?|new\s+task|create(?:\s+a)?\s+task|remind\s+me\s+to)[\s,:]+(.+)$/i;

/**
 * Finds the wake phrase in a transcript and works out what was asked after it.
 * Returns null when the phrase isn't there.
 *   "hey sivi"                        -> { action: 'today' }
 *   "hey sivi what do I have today"   -> { action: 'today' }
 *   "hey sivi add call mom at 5pm"    -> { action: 'add', text: 'call mom at 5pm' }
 */
export function parseVoiceCommand(transcript) {
  const match = WAKE.exec((transcript || '').trim());
  if (!match) return null;
  const rest = match[1].trim().replace(/[.!?]+$/, '');
  const add = ADD.exec(rest);
  if (add && add[1].trim()) return { action: 'add', text: add[1].trim() };
  return { action: 'today' };
}

/**
 * Turns a spoken task into the quick-add shorthand: recognisers write "5 p.m.",
 * and nobody says "!high" out loud.
 */
export function spokenToQuickText(text) {
  return ` ${text} `
    .replace(/(\d)\s*([ap])\.?\s?m\.?(?=[\s,.!?])/gi, (_, d, ap) => `${d}${ap.toLowerCase()}m`)
    .replace(/\s(?:with\s+)?(high|medium|low)\s+priority\b/gi, (_, p) => ` !${p.toLowerCase()}`)
    .replace(/\spriority\s+(high|medium|low)\b/gi, (_, p) => ` !${p.toLowerCase()}`)
    .replace(/[.!?]+\s*$/, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The task a spoken "add ..." command creates. With no day mentioned it goes on today. */
export function voiceTaskDraft(text, { todayKey, settings }) {
  const parsed = parseQuickTask(spokenToQuickText(text), { todayKey, categories: settings.categories || [] });
  const dueDate = parsed.dueDate ?? todayKey;
  return {
    title: parsed.title,
    dueDate,
    dueTime: parsed.dueTime,
    priority: parsed.priority || 'medium',
    category: parsed.category,
    recurrence: parsed.recurrence || 'none',
    reminder: defaultReminderFor(settings, dueDate),
  };
}

/** What Sivi says after adding a task. */
export function describeAdded(draft, todayKey) {
  const day = relativeDay(draft.dueDate, todayKey);
  const when = day === 'Today' || day === 'Tomorrow' ? day.toLowerCase() : day;
  return `Added ${draft.title} for ${when}${draft.dueTime ? ` at ${formatTime(draft.dueTime)}` : ''}.`;
}

const MAX_READ = 8;

function describeTask(task, now) {
  const parts = [task.title.trim()];
  if (isOverdue(task, now)) parts.push('overdue');
  else if (task.dueTime) parts.push(`at ${formatTime(task.dueTime)}`);
  if (task.priority === 'high') parts.push('high priority');
  const subtasksLeft = (task.subtasks || []).filter((s) => !s.done).length;
  if (subtasksLeft) parts.push(`${subtasksLeft} ${subtasksLeft === 1 ? 'subtask' : 'subtasks'} left`);
  return parts.join(', ');
}

const count = (n, word) => `${n === 1 ? 'one' : n} ${word}${n === 1 ? '' : 's'}`;

/** What Sivi says when asked about today: the open tasks in order, overdue ones called out. */
export function describeToday(tasks, todayKey, { now = new Date(), name = '' } = {}) {
  const plan = todaysPlan(tasks, todayKey);
  const open = plan.filter(isOpen).sort((a, b) => compareTasks(a, b, 'due'));
  const done = plan.length - open.length;
  const hello = name.trim() ? `Hi ${name.trim()}. ` : '';

  if (plan.length === 0) return `${hello}You have nothing planned for today.`;
  if (open.length === 0) return `${hello}All ${count(done, 'task')} for today ${done === 1 ? 'is' : 'are'} done. Nice work.`;

  const overdue = open.filter((t) => isOverdue(t, now)).length;
  let speech = `${hello}You have ${count(open.length, 'task')} left today`;
  if (overdue && open.length === 1) speech += `, and it's overdue`;
  else if (overdue && overdue === open.length) speech += ', all of them overdue';
  else if (overdue) speech += `, ${overdue === 1 ? 'one' : overdue} of them overdue`;
  speech += '.';

  const read = open.slice(0, MAX_READ).map((t) => describeTask(t, now));
  speech += read.map((line) => ` ${line}.`).join('');
  if (open.length > MAX_READ) speech += ` And ${count(open.length - MAX_READ, 'more task')}.`;
  if (done) speech += ` ${capitalize(count(done, 'task'))} already done.`;
  return speech;
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
