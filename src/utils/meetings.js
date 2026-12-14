/**
 * Meetings are stored as notes with kind: 'meeting', so they sync, go to the
 * trash and back up like any note. The meeting-only parts live in note.meeting:
 *
 *   { date: 'YYYY-MM-DD', time: 'HH:MM' | null, duration: minutes, attendees: string[],
 *     startedAt, endedAt: ISO times set when the meeting is run with "Start meeting",
 *     questions: [{ id, text, answer, answered, taskId, carriedTo, createdAt, updatedAt, deletedAt }] }
 *
 * Removed questions stay in the list with deletedAt set, so a removal made on one
 * device isn't undone by the other device's copy when the two are merged.
 */

import { addDaysKey, atTime, formatTime, fromDayKey, relativeDay, toDayKey } from './date';

/** Meetings saved before durations existed count as half an hour. */
export const DEFAULT_DURATION = 30;

export const isMeeting = (note) => note?.kind === 'meeting';

export const meetingTitle = (m) => m.title?.trim() || 'Untitled meeting';

export function emptyMeeting(date, time = null, duration = DEFAULT_DURATION) {
  return { date, time, duration, attendees: [], questions: [], startedAt: null, endedAt: null };
}

export function newQuestion(id, text, now = new Date().toISOString()) {
  return {
    id,
    text: text.trim(),
    answer: '',
    answered: false,
    taskId: null,
    carriedTo: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

/** The questions shown in the meeting, in the order they were added. */
export const activeQuestions = (m) => (m.meeting?.questions || []).filter((q) => !q.deletedAt);

/** Open: not answered, and not moved on to a later meeting. */
export const isOpenQuestion = (q) => !q.deletedAt && !q.answered && !q.carriedTo;

export function questionCounts(m) {
  const qs = activeQuestions(m);
  return {
    total: qs.length,
    answered: qs.filter((q) => q.answered).length,
    open: qs.filter(isOpenQuestion).length,
    carried: qs.filter((q) => !q.answered && q.carriedTo).length,
  };
}

/**
 * Applies an edit to one question. Writing the first answer marks it answered;
 * clearing the answer reopens it, unless `answered` is set in the same edit.
 */
export function editQuestion(q, patch, now = new Date().toISOString()) {
  const next = { ...q, ...patch, updatedAt: now };
  if ('answer' in patch && !('answered' in patch)) {
    const had = Boolean(q.answer?.trim());
    const has = Boolean(next.answer?.trim());
    if (!had && has) next.answered = true;
    if (had && !has) next.answered = false;
  }
  if ('text' in patch) next.text = next.text.trimStart();
  return next;
}

/** Combines two copies of a question list: each question keeps its most recent edit. */
export function mergeQuestions(a = [], b = []) {
  const byId = new Map();
  const order = [];
  for (const q of [...a, ...b]) {
    const seen = byId.get(q.id);
    if (!seen) order.push(q.id);
    if (!seen || (q.updatedAt || '') > (seen.updatedAt || '')) byId.set(q.id, q);
  }
  return order.map((id) => byId.get(id)).sort((x, y) => (x.createdAt || '').localeCompare(y.createdAt || ''));
}

/**
 * Settles a meeting edited on two devices: the later edit wins for the title,
 * date, attendees and minutes, and the question lists are merged question by question.
 */
export function mergeMeeting(winner, loser) {
  const questions = mergeQuestions(winner.meeting?.questions, loser.meeting?.questions);
  const linkedTaskIds = [...new Set([...(winner.linkedTaskIds || []), ...(loser.linkedTaskIds || [])])];
  return { ...winner, linkedTaskIds, meeting: { ...winner.meeting, questions } };
}

/** When the meeting is, for sorting: date then time (untimed meetings sort first in their day). */
export const meetingMoment = (m) => `${m.meeting?.date || ''}T${m.meeting?.time || '00:00'}`;

export function splitMeetings(meetings, todayKey) {
  const upcoming = meetings
    .filter((m) => (m.meeting?.date || '') >= todayKey)
    .sort((a, b) => meetingMoment(a).localeCompare(meetingMoment(b)));
  const past = meetings
    .filter((m) => (m.meeting?.date || '') < todayKey)
    .sort((a, b) => meetingMoment(b).localeCompare(meetingMoment(a)));
  return { upcoming, past };
}

/** Every open question across meetings, grouped by meeting, soonest meeting first. */
export function openQuestionsByMeeting(meetings) {
  return meetings
    .map((m) => ({ meeting: m, questions: activeQuestions(m).filter(isOpenQuestion) }))
    .filter((g) => g.questions.length)
    .sort((a, b) => meetingMoment(a.meeting).localeCompare(meetingMoment(b.meeting)));
}

export function matchesMeeting(m, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const parts = [m.title, m.contentText, ...(m.meeting?.attendees || [])];
  for (const question of activeQuestions(m)) parts.push(question.text, question.answer);
  return parts.filter(Boolean).join(' ').toLowerCase().includes(q);
}

/** Plain-text copy of a meeting (for sharing or pasting into an email). */
export function meetingAsText(m, { formatDate = (d) => d, tasks = [] } = {}) {
  const lines = [meetingTitle(m)];
  const when = [m.meeting?.date && formatDate(m.meeting.date), m.meeting?.time].filter(Boolean).join(', ');
  if (when) lines.push(when);
  if (m.meeting?.attendees?.length) lines.push(`Attendees: ${m.meeting.attendees.join(', ')}`);
  const qs = activeQuestions(m);
  if (qs.length) {
    lines.push('', 'Questions');
    qs.forEach((q, i) => {
      const state = q.answered ? '' : q.carriedTo ? ' (moved to a later meeting)' : ' (open)';
      lines.push(`${i + 1}. ${q.text}${state}`);
      if (q.answer?.trim()) lines.push(`   Answer: ${q.answer.trim()}`);
    });
  }
  if (tasks.length) {
    lines.push('', 'Action items');
    for (const t of tasks) {
      lines.push(`- ${t.title}${t.dueDate ? ` (due ${formatDate(t.dueDate)})` : ''}${t.status === 'done' ? ' (done)' : ''}`);
    }
  }
  if (m.contentText?.trim()) lines.push('', 'Minutes', m.contentText.trim());
  return lines.join('\n');
}

/* ---- When a meeting is, relative to now ---- */

const MINUTE = 60000;
/** A meeting someone forgot to end stops counting as running after this long. */
const FORGOTTEN_MS = 12 * 60 * MINUTE;

export const meetingDuration = (m) => Number(m.meeting?.duration) || DEFAULT_DURATION;

/** The planned start, or null when the meeting has no time. */
export const meetingStart = (m) => (m.meeting?.date && m.meeting.time ? atTime(m.meeting.date, m.meeting.time) : null);

export const meetingEnd = (m) => {
  const start = meetingStart(m);
  return start && new Date(start.getTime() + meetingDuration(m) * MINUTE);
};

/** Started with "Start meeting" and not ended yet. */
export function isRunning(m, now = new Date()) {
  const { startedAt, endedAt } = m.meeting || {};
  return Boolean(startedAt && !endedAt && now - new Date(startedAt) < FORGOTTEN_MS);
}

/** 'live' (running, or its time is now), 'upcoming' or 'done'. */
export function meetingPhase(m, now = new Date()) {
  if (m.meeting?.endedAt) return 'done';
  if (isRunning(m, now)) return 'live';
  const start = meetingStart(m);
  if (start) {
    if (now < start) return 'upcoming';
    return now < meetingEnd(m) ? 'live' : 'done';
  }
  return (m.meeting?.date || '') >= toDayKey(now) ? 'upcoming' : 'done';
}

/** It can be started today or early, and late on the day itself, but not once it is over for good. */
export const canStart = (m, now = new Date()) =>
  !m.meeting?.endedAt && !isRunning(m, now) && (m.meeting?.date || '') >= toDayKey(now);

/** How long the meeting really took, in whole minutes, or null if it wasn't run with "Start meeting". */
export function minutesTaken(m) {
  const { startedAt, endedAt } = m.meeting || {};
  if (!startedAt || !endedAt) return null;
  return Math.max(1, Math.round((new Date(endedAt) - new Date(startedAt)) / MINUTE));
}

export function durationLabel(minutes) {
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  return [h && `${h} h`, (min || !h) && `${min} min`].filter(Boolean).join(' ');
}

/** "In 25 min", "Happening now", "Tomorrow, 10:00 AM". */
export function countdownLabel(m, now = new Date()) {
  const phase = meetingPhase(m, now);
  if (phase === 'live') return isRunning(m, now) ? 'In progress' : 'Happening now';
  const date = m.meeting?.date;
  if (!date) return '';
  const day = relativeDay(date, toDayKey(now));
  const start = meetingStart(m);
  if (phase === 'upcoming' && start) {
    const minutes = Math.ceil((start - now) / MINUTE);
    if (minutes < 60) return `In ${minutes} min`;
    if (date === toDayKey(now)) return `In ${durationLabel(minutes)}`;
  }
  return start ? `${day}, ${formatTime(m.meeting.time)}` : day;
}

/** The meeting to show first: one that is on now, otherwise the soonest to come. */
export function nextMeeting(meetings, now = new Date()) {
  const byTime = (a, b) => meetingMoment(a).localeCompare(meetingMoment(b));
  const inPhase = (phase) => meetings.filter((m) => meetingPhase(m, now) === phase).sort(byTime);
  const live = inPhase('live');
  return live.find((m) => isRunning(m, now)) || live[0] || inPhase('upcoming')[0] || null;
}

/** The list, in labelled groups. Meetings already over today count as past. */
export function groupMeetings(meetings, now = new Date()) {
  const today = toDayKey(now);
  const tomorrow = addDaysKey(today, 1);
  const weekEnd = addDaysKey(today, 6);
  const weekStart = addDaysKey(today, -6);
  const ahead = { Now: [], Today: [], Tomorrow: [], 'Next 7 days': [], Later: [] };
  const behind = { 'Earlier today': [], 'Last 7 days': [], Older: [] };
  for (const m of meetings) {
    const date = m.meeting?.date || '';
    const phase = meetingPhase(m, now);
    if (phase === 'live') ahead.Now.push(m);
    else if (phase === 'upcoming') {
      const label = date === today ? 'Today' : date === tomorrow ? 'Tomorrow' : date <= weekEnd ? 'Next 7 days' : 'Later';
      ahead[label].push(m);
    } else behind[date >= today ? 'Earlier today' : date >= weekStart ? 'Last 7 days' : 'Older'].push(m);
  }
  const order = (groups, sign) =>
    Object.entries(groups)
      .filter(([, list]) => list.length)
      .map(([label, list]) => ({
        label,
        meetings: list.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || sign * meetingMoment(a).localeCompare(meetingMoment(b))),
      }));
  return { upcoming: order(ahead, 1), past: order(behind, -1) };
}

/* ---- People ---- */

/** Everyone you have met with, most frequent first. */
export function frequentPeople(meetings) {
  const count = new Map();
  for (const m of meetings) for (const name of m.meeting?.attendees || []) count.set(name, (count.get(name) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

export function initials(name) {
  const words = name.trim().split(/\s+/);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => [...w][0] || '').join('').toUpperCase();
}

/** The same colour slot (1 to 8) for a person everywhere. */
export function personSlot(name) {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return (h % 8) + 1;
}

/* ---- Starting points for a new meeting ---- */

export const MEETING_TEMPLATES = [
  { id: 'blank', label: 'Blank', title: '', duration: 30, questions: [] },
  {
    id: 'one-to-one', label: 'One-to-one', title: 'One-to-one', duration: 30,
    questions: ['How are things going?', 'What is in your way?', 'What should we do before we next talk?'],
  },
  {
    id: 'team', label: 'Team sync', title: 'Team sync', duration: 15,
    questions: ['What did we finish?', 'What is next?', 'Is anyone blocked?'],
  },
  {
    id: 'client', label: 'Client call', title: 'Client call', duration: 45,
    questions: ['What does the client need most?', 'Are the dates and budget still right?', 'Who does what next?'],
  },
  {
    id: 'decision', label: 'Decision', title: 'Decision meeting', duration: 30,
    questions: ['What are we deciding?', 'What are the options?', 'Who decides, and by when?'],
  },
  {
    id: 'review', label: 'Look back', title: 'Look back', duration: 60,
    questions: ['What went well?', 'What was harder than it should be?', 'What will we change?'],
  },
];

/** The next full or half hour, for a meeting today; null when the day is nearly over. */
export function nextHalfHour(now = new Date()) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const next = (Math.floor(minutes / 30) + 1) * 30;
  if (next >= 24 * 60) return null;
  return `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
}

export const dayNumber = (key) => (key ? String(fromDayKey(key).getDate()) : '');
