import 'fake-indexeddb/auto';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { safeFileName } from '../src/platform/files';
import { questionsDocument } from '../src/services/meetingDocument';
import { addQuestion, createMeeting, setWaitingFor, updateQuestion } from '../src/services/meetingService';
import { activeQuestions } from '../src/utils/meetings';

/** The document's XML, one string per paragraph. */
async function paragraphs(id, options) {
  const blob = await questionsDocument(await db.notes.get(id), options);
  const xml = new TextDecoder().decode(unzipSync(new Uint8Array(await blob.arrayBuffer()))['word/document.xml']);
  return xml.match(/<w:p>.*?<\/w:p>/gs);
}
const textOf = (p) => p.replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function meeting() {
  const m = await createMeeting({ title: 'Exemption', date: '2026-12-07', attendees: ['Priya'] });
  const a = await addQuestion(m.id, 'Who signs?\n\na) us', [{ t: 'Who ' }, { t: 'signs?\n\na) us', light: true, underline: true }]);
  await updateQuestion(m.id, a.id, { answer: 'The board & us', answerFormat: [{ t: 'The ' }, { t: 'board', bold: true, color: 8 }, { t: ' & us' }] });
  const b = await addQuestion(m.id, 'When?');
  await setWaitingFor(m.id, b.id, 'Priya');
  return m;
}

describe('the Word document', () => {
  it('has only unanswered questions unless answered ones are included', async () => {
    const { id } = await meeting();
    const text = (await paragraphs(id)).map(textOf);
    expect(text).toEqual(['Exemption', expect.stringContaining('2026'), 'Attendees: Priya', 'Open questions', 'When?', 'Waiting for Priya']);
  });

  it('has every question with its formatted answer when they are', async () => {
    const { id } = await meeting();
    const list = await paragraphs(id, { includeAnswered: true });
    expect(list.map(textOf).slice(3)).toEqual([
      'Questions and answers', 'Who signs?\n\na) us', 'Answer: The board & us', 'When?', 'Not answered yet', 'Waiting for Priya',
    ]);
    const runs = list[5].match(/<w:r>.*?<\/w:r>/gs);
    expect(runs.find((r) => r.includes('board'))).toMatch(/<w:b\/>.*C23F44/);
    expect(runs.find((r) => r.includes('The '))).not.toContain('<w:b/>');
  });
});

describe('answers', () => {
  it('keep their formatting until the text changes without it', async () => {
    const { id } = await meeting();
    const first = async () => activeQuestions(await db.notes.get(id))[0];
    const q = await first();
    expect(q).toMatchObject({ answer: 'The board & us', answered: true });
    expect(q.answerFormat).toHaveLength(3);
    await updateQuestion(id, q.id, { text: 'Who?' });
    expect((await first()).answerFormat).toHaveLength(3);
    await updateQuestion(id, q.id, { answer: 'Us' });
    expect(await first()).toMatchObject({ answer: 'Us', answerFormat: null });
    await updateQuestion(id, q.id, { answer: '' });
    expect(await first()).toMatchObject({ answer: '', answered: false });
  });
});

it('makes file names every system accepts', () => {
  expect(safeFileName('Q1/Q2: "plan"? ')).toBe('Q1 Q2 plan');
  expect(safeFileName('???')).toBe('Daybook');
});
