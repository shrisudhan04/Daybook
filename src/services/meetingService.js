import { db } from '../db/database';
import { newId } from '../utils/cx';
import { toDayKey } from '../utils/date';
import {
  activeQuestions, DEFAULT_DURATION, editQuestion, emptyMeeting, isOpenQuestion, meetingPhase, newQuestion,
} from '../utils/meetings';
import { createNote, linkNoteToTask, updateNote } from './noteService';
import { createTask } from './taskService';

export const QUESTION_MAX = 2000;
export const ANSWER_MAX = 20000;
export const ATTENDEES_MAX = 50;
export const WAITING_MAX = 80;

/** Creates a meeting (a note with kind 'meeting'). A question is its text, or { text, format, waitingFor, waitingSince }. */
export function createMeeting({ title = '', date = toDayKey(), time = null, duration = DEFAULT_DURATION, attendees = [], questions = [], content = '', contentText = '' } = {}) {
  // Questions are ordered by when they were added, so ones added together are a millisecond apart.
  const now = Date.now();
  const at = (i) => new Date(now + i).toISOString();
  return createNote({
    title,
    content,
    contentText,
    kind: 'meeting',
    meeting: {
      ...emptyMeeting(date, time, duration),
      attendees: cleanAttendees(attendees),
      questions: questions
        .map((q) => (typeof q === 'string' ? { text: q } : q))
        .map(({ text, format, answer, waitingFor = null, waitingSince = null }, i) => ({
          ...questionWith({ text, format, answer }, at(i)),
          ...(waitingFor ? { waitingFor, waitingSince } : {}),
        }))
        .filter((q) => q.text),
    },
  });
}

/** A new question, answered already when it comes with an answer. */
function questionWith({ text, format, answer }, at) {
  const question = newQuestion(newId(), text, at, format);
  return answer?.trim() ? editQuestion(question, { answer }, at) : question;
}

/**
 * Adds what was read from a document: questions, answers to questions that are there ({ id, answer }) and attendees,
 * and the date, time, minutes and title if given.
 * Returns what undoMeetingImport needs.
 */
export function importIntoMeeting(id, { questions = [], answers = [], attendees = [], date, time, ...patch }) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const before = await db.notes.get(id);
    if (!before || before.kind !== 'meeting') throw new Error('This meeting no longer exists.');
    const now = Date.now();
    const added = questions.map((q, i) => questionWith(q, new Date(now + i).toISOString()));
    const answerFor = new Map(answers.map((a) => [a.id, a.answer]));
    const answered = (before.meeting.questions || []).map((q) =>
      answerFor.has(q.id) && !q.deletedAt ? editQuestion(q, { answer: answerFor.get(q.id), answered: true }, new Date(now).toISOString()) : q,
    );
    const after = await updateNote(id, {
      ...patch,
      meeting: {
        ...before.meeting,
        ...(date ? { date } : {}),
        ...(time ? { time } : {}),
        attendees: cleanAttendees([...(before.meeting.attendees || []), ...attendees]),
        questions: [...answered, ...added],
      },
    });
    return { before, after, added: added.map((q) => q.id) };
  });
}

/** Takes an import back. Anything edited since then is kept as it is. */
export function undoMeetingImport(id, { before, after, added }) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const note = await db.notes.get(id);
    if (!note) throw new Error('This meeting no longer exists.');
    const now = new Date().toISOString();
    const details = ['date', 'time', 'attendees'].filter((k) => JSON.stringify(note.meeting[k]) === JSON.stringify(after.meeting[k]));
    return updateNote(id, {
      ...(note.content === after.content ? { content: before.content, contentText: before.contentText } : {}),
      ...(note.title === after.title ? { title: before.title } : {}),
      meeting: {
        ...note.meeting,
        ...Object.fromEntries(details.map((k) => [k, before.meeting[k]])),
        questions: note.meeting.questions.map((q) => {
          if (added.includes(q.id)) return { ...q, deletedAt: now, updatedAt: now };
          const old = before.meeting.questions.find((x) => x.id === q.id);
          const imported = after.meeting.questions.find((x) => x.id === q.id);
          return imported && old && imported.updatedAt !== old.updatedAt && imported.updatedAt === q.updatedAt ? { ...old, updatedAt: now } : q;
        }),
      },
    });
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

/** Date, time, duration and attendees. Moving a finished meeting into the future makes it ready to run again. */
export function updateMeetingDetails(id, { date, time, duration, attendees }) {
  return changeMeeting(id, (m) => {
    const next = {
      ...m,
      ...(date !== undefined ? { date } : {}),
      ...(time !== undefined ? { time: time || null } : {}),
      ...(duration !== undefined ? { duration: Number(duration) || DEFAULT_DURATION } : {}),
      ...(attendees !== undefined ? { attendees: cleanAttendees(attendees) } : {}),
    };
    const moved = next.date !== m.date || next.time !== m.time;
    const unrun = { ...next, startedAt: null, endedAt: null };
    return moved && m.endedAt && meetingPhase({ meeting: unrun }) === 'upcoming' ? unrun : next;
  });
}

/** Starts the clock, or carries on a meeting that was ended too soon. */
export const startMeeting = (id) =>
  changeMeeting(id, (m) => ({ ...m, startedAt: m.startedAt || new Date().toISOString(), endedAt: null }));

export const endMeeting = (id) =>
  changeMeeting(id, (m) => (m.startedAt && !m.endedAt ? { ...m, endedAt: new Date().toISOString() } : m));

/** Adds something to do after the meeting: a normal task, linked to it. */
export async function addActionItem(id, draft) {
  const note = await db.notes.get(id);
  if (!note || note.kind !== 'meeting') throw new Error('This meeting no longer exists.');
  const task = await createTask({ description: fromMeeting(note), ...draft });
  await linkNoteToTask(id, task.id);
  return task;
}

const fromMeeting = (note) => `From the meeting "${note.title?.trim() || 'Untitled meeting'}".`;

export async function addQuestion(id, text, format = null) {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('Write the question first.');
  if (trimmed.length > QUESTION_MAX) throw new Error(`Keep a question under ${QUESTION_MAX} characters.`);
  const question = newQuestion(newId(), text, undefined, format);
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

/** Notes who has to come back on a question, or clears it with null. Choosing the same person keeps the start date. */
export function setWaitingFor(id, questionId, name) {
  const waitingFor = name?.trim().slice(0, WAITING_MAX) || null;
  return changeMeeting(id, (m) => ({
    ...m,
    questions: m.questions.map((q) => {
      if (q.id !== questionId || (q.waitingFor || null) === waitingFor) return q;
      return editQuestion(q, { waitingFor, waitingSince: waitingFor && new Date().toISOString() });
    }),
  }));
}

/** Moves a question up or down one place. */
export const moveQuestion = (id, questionId, direction) => placeQuestion(id, questionId, (i) => i + direction);

/** Moves a question to a place in the list, counting from 0. */
export const moveQuestionTo = (id, questionId, index) => placeQuestion(id, questionId, () => index);

function placeQuestion(id, questionId, placeFrom) {
  return changeMeeting(id, (m) => {
    const visible = m.questions.filter((q) => !q.deletedAt);
    const i = visible.findIndex((q) => q.id === questionId);
    const j = placeFrom(i);
    if (i < 0 || j === i || j < 0 || j >= visible.length) return m;
    // Hand the creation times round: that is the order everywhere, and merging keeps it.
    const order = [...visible];
    order.splice(j, 0, ...order.splice(i, 1));
    // Questions added together can share a time, so keep the times strictly rising.
    const createdAt = new Map();
    let last = -Infinity;
    order.forEach((q, k) => {
      last = Math.max(new Date(visible[k].createdAt).getTime() || 0, last + 1);
      createdAt.set(q.id, new Date(last).toISOString());
    });
    const now = new Date().toISOString();
    return {
      ...m,
      questions: m.questions
        .map((q) =>
          createdAt.has(q.id) && createdAt.get(q.id) !== q.createdAt
            ? { ...q, createdAt: createdAt.get(q.id), updatedAt: now }
            : q,
        )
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
    description: fromMeeting(note),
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
    duration: note.meeting.duration,
    attendees: note.meeting.attendees,
    // Whoever a question was waiting for still owes the answer.
    questions: open.map(({ text, format, waitingFor, waitingSince }) => ({ text, format, waitingFor, waitingSince })),
  });
  const openIds = new Set(open.map((q) => q.id));
  await changeMeeting(id, (m) => ({
    ...m,
    questions: m.questions.map((q) => (openIds.has(q.id) ? editQuestion(q, { carriedTo: next.id }) : q)),
  }));
  return next;
}
