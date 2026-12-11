import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, db as phone } from '../src/db/database';
import { syncOnce } from '../src/sync/engine';
import {
  addQuestion, carryOverOpenQuestions, createMeeting, moveQuestion, questionToTask, removeQuestion, restoreQuestion,
  updateMeetingDetails, updateQuestion,
} from '../src/services/meetingService';
import { softDeleteNote, updateNote } from '../src/services/noteService';
import {
  activeQuestions, editQuestion, matchesMeeting, meetingAsText, mergeQuestions, newQuestion, openQuestionsByMeeting,
  questionCounts, splitMeetings,
} from '../src/utils/meetings';
import { addDaysKey, toDayKey } from '../src/utils/date';
import { createFakeCloud } from './fakeCloud';

const today = toDayKey();
const tick = () => new Promise((r) => setTimeout(r, 5));
const texts = (m) => activeQuestions(m).map((q) => q.text);

beforeEach(async () => {
  await Promise.all(phone.tables.map((t) => t.clear()));
});

describe('question rules', () => {
  const q = newQuestion('q1', ' Who signs off? ', '2026-01-01T00:00:00.000Z');

  it('marks a question answered when the first answer is written, and open again when it is cleared', () => {
    expect(q.text).toBe('Who signs off?');
    const answered = editQuestion(q, { answer: 'Priya' });
    expect(answered.answered).toBe(true);
    expect(editQuestion(answered, { answer: 'Priya, by Friday' }).answered).toBe(true);
    expect(editQuestion(answered, { answer: '  ' }).answered).toBe(false);
    // An explicit choice wins over the automatic one.
    expect(editQuestion(q, { answer: 'Maybe', answered: false }).answered).toBe(false);
  });

  it('merges two copies of a question list question by question', () => {
    const a = editQuestion(q, { answer: 'Priya' }, '2026-01-02T00:00:00.000Z');
    const b = { ...q, text: 'Who signs off on the budget?', updatedAt: '2026-01-03T00:00:00.000Z' };
    const extra = newQuestion('q2', 'Launch date?', '2026-01-01T01:00:00.000Z');
    const merged = mergeQuestions([a], [b, extra]);
    expect(merged.map((x) => x.id)).toEqual(['q1', 'q2']);
    // Per question, the later edit wins as a whole.
    expect(merged[0].text).toBe('Who signs off on the budget?');
  });

  it('counts open, answered and moved questions, ignoring removed ones', () => {
    const m = {
      meeting: {
        questions: [
          { ...q, id: 'a', answered: true },
          { ...q, id: 'b' },
          { ...q, id: 'c', carriedTo: 'm2' },
          { ...q, id: 'd', deletedAt: '2026-01-01T00:00:00.000Z' },
        ],
      },
    };
    expect(questionCounts(m)).toEqual({ total: 3, answered: 1, open: 1, carried: 1 });
  });

  it('splits meetings into upcoming (soonest first) and past (latest first)', () => {
    const at = (id, date, time = null) => ({ id, meeting: { date, time, questions: [] } });
    const list = [at('old', addDaysKey(today, -5)), at('later', today, '15:00'), at('soon', today, '09:00'), at('yday', addDaysKey(today, -1))];
    const { upcoming, past } = splitMeetings(list, today);
    expect(upcoming.map((m) => m.id)).toEqual(['soon', 'later']);
    expect(past.map((m) => m.id)).toEqual(['yday', 'old']);
  });

  it('finds meetings by attendee, question or answer', () => {
    const m = {
      title: 'Vendor call',
      contentText: '',
      meeting: { attendees: ['Ravi'], questions: [{ ...q, answer: 'Net 30 terms' }] },
    };
    expect(matchesMeeting(m, 'ravi')).toBe(true);
    expect(matchesMeeting(m, 'signs off')).toBe(true);
    expect(matchesMeeting(m, 'net 30')).toBe(true);
    expect(matchesMeeting(m, 'invoice')).toBe(false);
  });
});

describe('meetingService', () => {
  it('creates a meeting that is a note of kind meeting, logged as a meeting', async () => {
    const m = await createMeeting({ title: 'Kick-off', date: today, time: '10:00', attendees: ['Asha', 'asha ', 'Ben'], questions: ['Scope?', ' '] });
    expect(m).toMatchObject({ kind: 'meeting', title: 'Kick-off', meeting: { date: today, time: '10:00', attendees: ['Asha', 'Ben'] } });
    expect(texts(m)).toEqual(['Scope?']);
    expect(await phone.activity.where('type').equals('meeting_created').count()).toBe(1);
    await updateNote(m.id, { title: 'Kick-off meeting' });
    expect(await phone.activity.where('type').equals('meeting_updated').count()).toBe(0); // one entry per day: created counts
    await softDeleteNote(m.id);
    expect(await phone.activity.where('type').equals('meeting_deleted').count()).toBe(1);
  });

  it('adds, answers, removes, restores and reorders questions', async () => {
    const m = await createMeeting({ title: 'Weekly' });
    await expect(addQuestion(m.id, '  ')).rejects.toThrow();
    const a = await addQuestion(m.id, 'Budget approved?');
    await tick();
    const b = await addQuestion(m.id, 'Who owns QA?');
    await updateQuestion(m.id, a.id, { answer: 'Yes, 40k' });
    let row = await phone.notes.get(m.id);
    expect(activeQuestions(row)[0]).toMatchObject({ answer: 'Yes, 40k', answered: true });

    await moveQuestion(m.id, b.id, -1);
    expect(texts(await phone.notes.get(m.id))).toEqual(['Who owns QA?', 'Budget approved?']);

    await removeQuestion(m.id, b.id);
    row = await phone.notes.get(m.id);
    expect(texts(row)).toEqual(['Budget approved?']);
    expect(row.meeting.questions).toHaveLength(2); // kept, marked removed, so sync can't bring it back
    await restoreQuestion(m.id, b.id);
    expect(texts(await phone.notes.get(m.id))).toHaveLength(2);
  });

  it('updates the date, time and attendees', async () => {
    const m = await createMeeting({ title: 'Review' });
    await updateMeetingDetails(m.id, { date: addDaysKey(today, 2), time: '', attendees: ['Kim', 'Kim'] });
    expect((await phone.notes.get(m.id)).meeting).toMatchObject({ date: addDaysKey(today, 2), time: null, attendees: ['Kim'] });
  });

  it('turns a question into a follow-up task linked to the meeting', async () => {
    const m = await createMeeting({ title: 'Planning', questions: ['Send the revised quote'] });
    const qid = m.meeting.questions[0].id;
    const task = await questionToTask(m.id, qid);
    expect(task.title).toBe('Send the revised quote');
    const row = await phone.notes.get(m.id);
    expect(row.linkedTaskIds).toEqual([task.id]);
    expect(row.meeting.questions[0].taskId).toBe(task.id);
  });

  it('carries open questions to a follow-up meeting, so each is open in one place', async () => {
    const m = await createMeeting({ title: 'Sprint review', attendees: ['Asha'], questions: ['A?', 'B?', 'C?'] });
    const [a] = m.meeting.questions;
    await updateQuestion(m.id, a.id, { answer: 'Done' });
    const next = await carryOverOpenQuestions(m.id, { date: addDaysKey(today, 7), time: '11:00' });
    expect(next).toMatchObject({ title: 'Sprint review', meeting: { date: addDaysKey(today, 7), time: '11:00', attendees: ['Asha'] } });
    expect(texts(next)).toEqual(['B?', 'C?']);

    const old = await phone.notes.get(m.id);
    expect(questionCounts(old)).toMatchObject({ answered: 1, open: 0, carried: 2 });
    const groups = openQuestionsByMeeting([old, await phone.notes.get(next.id)]);
    expect(groups.map((g) => g.meeting.id)).toEqual([next.id]);
  });

  it('copies a meeting as plain text', async () => {
    const m = await createMeeting({ title: 'Client sync', date: '2026-03-04', attendees: ['Lee'], questions: ['Price?'] });
    await updateQuestion(m.id, m.meeting.questions[0].id, { answer: '120 per seat' });
    const text = meetingAsText(await phone.notes.get(m.id));
    expect(text).toContain('Client sync');
    expect(text).toContain('Attendees: Lee');
    expect(text).toContain('1. Price?');
    expect(text).toContain('Answer: 120 per seat');
  });
});

describe('meetings and sync', () => {
  const laptop = createDatabase('daybook-meetings-laptop');
  let cloud;
  const sync = (device) => syncOnce(device, cloud.transport);

  beforeEach(async () => {
    await Promise.all(laptop.tables.map((t) => t.clear()));
    cloud = createFakeCloud();
  });

  it('merges questions and answers written on both devices before they synced', async () => {
    const m = await createMeeting({ title: 'Board prep', questions: ['Q1 numbers?'] });
    await sync(phone);
    await sync(laptop);

    // Laptop (offline) answers the first question...
    const onLaptop = await laptop.notes.get(m.id);
    const q1 = onLaptop.meeting.questions[0];
    await laptop.notes.update(m.id, {
      meeting: { ...onLaptop.meeting, questions: [editQuestion(q1, { answer: 'Up 12%' })] },
      updatedAt: new Date().toISOString(),
    });
    await tick();
    // ...while the phone adds a second question.
    await addQuestion(m.id, 'Hiring plan?');

    await sync(laptop);
    await sync(phone);
    await sync(laptop);

    for (const device of [phone, laptop]) {
      const row = await device.notes.get(m.id);
      expect(texts(row)).toEqual(['Q1 numbers?', 'Hiring plan?']);
      expect(activeQuestions(row)[0]).toMatchObject({ answer: 'Up 12%', answered: true });
      expect(row._dirty).toBe(0);
    }
    // No conflicted copy: the minutes were not edited on both sides.
    expect(await phone.notes.count()).toBe(1);
  });

  it('does not bring back a question removed on one device', async () => {
    const m = await createMeeting({ title: 'Retro', questions: ['Keep?', 'Drop?'] });
    await sync(phone);
    await sync(laptop);
    await removeQuestion(m.id, m.meeting.questions[1].id);
    await tick();
    const onLaptop = await laptop.notes.get(m.id);
    await laptop.notes.update(m.id, {
      meeting: { ...onLaptop.meeting, questions: [editQuestion(onLaptop.meeting.questions[0], { answer: 'Yes' }), onLaptop.meeting.questions[1]] },
    });
    await sync(phone);
    await sync(laptop);
    await sync(phone);
    for (const device of [phone, laptop]) expect(texts(await device.notes.get(m.id))).toEqual(['Keep?']);
  });
});
