import { db } from '../db/database';
import { newId } from '../utils/cx';
import { toDayKey } from '../utils/date';
import { activeQuestions, editQuestion, emptyMeeting, isOpenQuestion, newQuestion } from '../utils/meetings';
import { createNote, linkNoteToTask, updateNote } from './noteService';
import { createTask } from './taskService';

export const QUESTION_MAX = 2000;
export const ANSWER_MAX = 20000;
export const ATTENDEES_MAX = 50;

/** Creates a meeting (a note with kind 'meeting'). */
export function createMeeting({ title = '', date = toDayKey(), time = null, attendees = [], questions = [] } = {}) {
  const now = new Date().toISOString();
  return createNote({
    title,
    kind: 'meeting',
    meeting: {
      ...emptyMeeting(date, time),
      attendees: cleanAttendees(attendees),
      questions: questions.map((text) => newQuestion(newId(), text, now)).filter((q) => q.text),
    },
  });
}

function cleanAttendees(list) {
  const seen = new Set();
  return list
    .map((a) => a.trim())
    .filter((a) => a && !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()))
    .slice(0, ATTENDEES_MAX);
}

/**
 * Reads the meeting fresh and writes back a changed copy of its meeting data,
 * so edits to different questions made in quick succession never undo each other.
 */
async function changeMeeting(id, change) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const note = await db.notes.get(id);
    if (!note || note.kind !== 'meeting') throw new Error('This meeting no longer exists.');
    const meeting = change({ ...note.meeting, questions: [...(note.meeting.questions || [])] });
    return updateNote(id, { meeting });
  });
}

/** Date, time and attendees. */
export function updateMeetingDetails(id, { date, time, attendees }) {
  return changeMeeting(id, (m) => ({
    ...m,
    ...(date !== undefined ? { date } : {}),
    ...(time !== undefined ? { time: time || null } : {}),
    ...(attendees !== undefined ? { attendees: cleanAttendees(attendees) } : {}),
  }));
}

export async function addQuestion(id, text) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('Write the question first.');
  if (trimmed.length > QUESTION_MAX) throw new Error(`Keep a question under ${QUESTION_MAX} characters.`);
  const question = newQuestion(newId(), trimmed);
  await changeMeeting(id, (m) => ({ ...m, questions: [...m.questions, question] }));
  return question;
}

export function updateQuestion(id, questionId, patch) {
  if (patch.text !== undefined && patch.text.length > QUESTION_MAX) {
    return Promise.reject(new Error(`Keep a question under ${QUESTION_MAX} characters.`));
  }
  if (patch.answer !== undefined && patch.answer.length > ANSWER_MAX) {
    return Promise.reject(new Error(`Keep an answer under ${ANSWER_MAX} characters.`));
  }
  return changeMeeting(id, (m) => ({
    ...m,
    questions: m.questions.map((q) => (q.id === questionId ? editQuestion(q, patch) : q)),
  }));
}

export const removeQuestion = (id, questionId) =>
  updateQuestion(id, questionId, { deletedAt: new Date().toISOString() });

export const restoreQuestion = (id, questionId) => updateQuestion(id, questionId, { deletedAt: null });

/** Moves a question up or down one place. */
export function moveQuestion(id, questionId, direction) {
  return changeMeeting(id, (m) => {
    const visible = m.questions.filter((q) => !q.deletedAt);
    const i = visible.findIndex((q) => q.id === questionId);
    const j = i + direction;
    if (i < 0 || j < 0 || j >= visible.length) return m;
    // Swap their creation times: that is the order everywhere, and merging keeps it.
    const a = visible[i];
    const b = visible[j];
    const now = new Date().toISOString();
    return {
      ...m,
      questions: m.questions
        .map((q) => {
          if (q.id === a.id) return { ...q, createdAt: b.createdAt, updatedAt: now };
          if (q.id === b.id) return { ...q, createdAt: a.createdAt, updatedAt: now };
          return q;
        })
        .sort((x, y) => x.createdAt.localeCompare(y.createdAt)),
    };
  });
}

/** Turns a question into a follow-up task, linked to the meeting. */
export async function questionToTask(id, questionId, { dueDate = null } = {}) {
  const note = await db.notes.get(id);
  const question = note?.meeting?.questions.find((q) => q.id === questionId);
  if (!question) throw new Error('This question no longer exists.');
  const title = question.text.length > 200 ? `${question.text.slice(0, 197)}…` : question.text;
  const task = await createTask({
    title,
    description: `From the meeting "${note.title?.trim() || 'Untitled meeting'}".`,
    dueDate,
  });
  await linkNoteToTask(id, task.id);
  await updateQuestion(id, questionId, { taskId: task.id });
  return task;
}

/**
 * Starts a follow-up meeting with every open question, and marks those questions
 * in this meeting as moved, so each one is open in one place only.
 */
export async function carryOverOpenQuestions(id, { date, time = null, title } = {}) {
  const note = await db.notes.get(id);
  if (!note || note.kind !== 'meeting') throw new Error('This meeting no longer exists.');
  const open = activeQuestions(note).filter(isOpenQuestion);
  const next = await createMeeting({
    title: title ?? note.title,
    date: date || toDayKey(),
    time,
    attendees: note.meeting.attendees,
    questions: open.map((q) => q.text),
  });
  const openIds = new Set(open.map((q) => q.id));
  await changeMeeting(id, (m) => ({
    ...m,
    questions: m.questions.map((q) => (openIds.has(q.id) ? editQuestion(q, { carriedTo: next.id }) : q)),
  }));
  return next;
}
