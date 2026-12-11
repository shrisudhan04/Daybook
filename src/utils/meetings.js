/**
 * Meetings are stored as notes with kind: 'meeting', so they sync, go to the
 * trash and back up like any note. The meeting-only parts live in note.meeting:
 *
 *   { date: 'YYYY-MM-DD', time: 'HH:MM' | null, attendees: string[],
 *     questions: [{ id, text, answer, answered, taskId, carriedTo, createdAt, updatedAt, deletedAt }] }
 *
 * Removed questions stay in the list with deletedAt set, so a removal made on one
 * device isn't undone by the other device's copy when the two are merged.
 */

export const isMeeting = (note) => note?.kind === 'meeting';

export const meetingTitle = (m) => m.title?.trim() || 'Untitled meeting';

export function emptyMeeting(date, time = null) {
  return { date, time, attendees: [], questions: [] };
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
export function meetingAsText(m, { formatDate = (d) => d } = {}) {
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
  if (m.contentText?.trim()) lines.push('', 'Minutes', m.contentText.trim());
  return lines.join('\n');
}
