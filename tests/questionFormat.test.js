import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { addQuestion, carryOverOpenQuestions, createMeeting, updateQuestion } from '../src/services/meetingService';
import { activeQuestions } from '../src/utils/meetings';
import { fromDoc, fromRuns, questionRuns, toDoc } from '../src/utils/questionFormat';

const first = async (id) => activeQuestions(await db.notes.get(id))[0];
const RUNS = [{ t: 'Who ' }, { t: 'signs', underline: true, color: 8 }, { t: ' it?\n\na) us', light: true, italic: true }];
const TEXT = 'Who signs it?\n\na) us';

describe('question formatting', () => {
  it('survives the trip through the editor, line breaks included', () => {
    expect(fromDoc(toDoc({ text: TEXT, format: RUNS }))).toEqual({ text: TEXT, format: RUNS });
    expect(fromDoc(toDoc({ text: ' Plain\ntext ' }))).toEqual({ text: 'Plain\ntext ', format: null });
    expect(fromDoc(toDoc({ text: '' }))).toEqual({ text: '', format: null });
  });

  it('trims the text and its formatting together', () => {
    const { text, format } = fromRuns([{ t: '  ' }, { t: ' Hi', italic: true }, { t: ' there ', light: true }, { t: '\n' }], 'both');
    expect(text).toBe('Hi there');
    expect(format).toEqual([{ t: 'Hi', italic: true }, { t: ' there', light: true }]);
  });

  it('ignores formatting that no longer matches the text, or is damaged', () => {
    expect(questionRuns({ text: 'Changed', format: RUNS })).toEqual([{ t: 'Changed' }]);
    expect(questionRuns({ text: 'x', format: [{ t: null }] })).toEqual([{ t: 'x' }]);
    expect(questionRuns({ text: 'Old question' })).toEqual([{ t: 'Old question' }]);
  });

  it('is saved, kept by other edits, and replaced with the text', async () => {
    const m = await createMeeting({ title: 'Format' });
    const q = await addQuestion(m.id, TEXT, RUNS);
    await updateQuestion(m.id, q.id, { answer: 'Yes' });
    expect(await first(m.id)).toMatchObject({ text: TEXT, format: RUNS, answered: true });
    await updateQuestion(m.id, q.id, { text: 'New words' });
    expect(await first(m.id)).toMatchObject({ text: 'New words', format: null });
  });

  it('goes along to a follow-up meeting, even past an empty question', async () => {
    const m = await createMeeting({ title: 'Format' });
    const empty = await addQuestion(m.id, 'Soon empty');
    await updateQuestion(m.id, empty.id, { text: '' });
    const q = await addQuestion(m.id, TEXT, RUNS);
    await updateQuestion(m.id, q.id, { waitingFor: 'Priya', waitingSince: '2026-12-01T00:00:00.000Z' });
    const next = await carryOverOpenQuestions(m.id, {});
    expect(activeQuestions(await db.notes.get(next.id))).toHaveLength(1);
    expect(await first(next.id)).toMatchObject({ text: TEXT, format: RUNS, waitingFor: 'Priya' });
  });
});
