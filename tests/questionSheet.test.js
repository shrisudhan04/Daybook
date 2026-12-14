import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { tablesWorkbook } from '../src/services/excelExport';
import { addQuestion, createMeeting, importIntoMeeting, removeQuestion, undoMeetingImport, updateQuestion } from '../src/services/meetingService';
import { activeQuestions } from '../src/utils/meetings';
import { compareQuestions, questionSheet, readQuestionRows } from '../src/utils/questionSheet';
import { readWorkbook } from '../src/utils/xlsx';

const get = (id) => db.notes.get(id);
const exported = (m) => readQuestionRows(readWorkbook(tablesWorkbook([questionSheet(m, activeQuestions(m))])));
const sheet = (...rows) => ({ rows: rows.map((r) => r.map((text) => (text ? { text, kind: 'text' } : undefined))) });
const apply = async (id, rows) => {
  const { changes } = compareQuestions(await get(id), rows);
  return importIntoMeeting(id, { answers: changes.filter((c) => c.id), questions: changes.filter((c) => !c.id) });
};
const shown = async (id) => activeQuestions(await get(id)).map((q) => [q.text, q.answer, q.answered]);

describe('answers through Excel', () => {
  it('updates the same questions, however often the file is imported', async () => {
    const { id } = await createMeeting({ title: 'Open questions', questions: ['Who <signs>?\nAnd when?', 'How much?', 'Where?'] });
    const rows = exported(await get(id));
    expect(rows.map((r) => [r.text, r.answer])).toEqual([['Who <signs>?\nAnd when?', ''], ['How much?', ''], ['Where?', '']]);
    expect(compareQuestions(await get(id), rows)).toMatchObject({ changes: [], same: 3 });

    rows[0].answer = 'Priya';
    rows[1].answer = '500';
    rows.push({ text: 'Added in Excel?', answer: 'Yes', id: '' });
    const done = await apply(id, rows);
    const after = [['Who <signs>?\nAnd when?', 'Priya', true], ['How much?', '500', true], ['Where?', '', false], ['Added in Excel?', 'Yes', true]];
    expect(await shown(id)).toEqual(after);

    expect(compareQuestions(await get(id), rows)).toMatchObject({ changes: [], same: 4 });
    await apply(id, rows);
    expect(await shown(id)).toEqual(after);

    rows[1].answer = '600';
    expect(compareQuestions(await get(id), rows).changes).toEqual([{ id: rows[1].id, text: 'How much?', answer: '600', old: '500' }]);

    await undoMeetingImport(id, done);
    expect(await shown(id)).toEqual([['Who <signs>?\nAnd when?', '', false], ['How much?', '', false], ['Where?', '', false]]);
  });

  it('finds a question whose words changed on either side, and keeps the words of the meeting', async () => {
    const { id } = await createMeeting({ questions: ['First?', 'Second?'] });
    const rows = exported(await get(id));
    await updateQuestion(id, rows[0].id, { text: 'First, reworded?' });
    rows[0].answer = 'A';
    rows[1] = { ...rows[1], text: 'Second in Excel?', answer: 'B' };
    await apply(id, rows);
    expect(await shown(id)).toEqual([['First, reworded?', 'A', true], ['Second?', 'B', true]]);
  });

  it('never clears an answer, and undo keeps an answer written since', async () => {
    const { id } = await createMeeting({ questions: [{ text: 'One?', answer: 'Kept' }, 'Two?'] });
    const rows = exported(await get(id));
    rows[0].answer = '';
    rows[1].answer = 'From Excel';
    const done = await apply(id, rows);
    await new Promise((r) => setTimeout(r, 5));
    await updateQuestion(id, rows[1].id, { answer: 'Typed later' });
    await undoMeetingImport(id, done);
    expect(await shown(id)).toEqual([['One?', 'Kept', true], ['Two?', 'Typed later', true]]);
  });

  it('marks removed questions, and takes a copied row with other words as a new one', async () => {
    const { id } = await createMeeting({ questions: ['Stay?', 'Go?'] });
    const rows = exported(await get(id));
    await removeQuestion(id, rows[1].id);
    rows[1].answer = 'x';
    rows.push({ ...rows[0], text: 'Copied row?' });
    expect(compareQuestions(await get(id), rows)).toEqual({
      same: 1, tooLong: 0, changes: [{ text: 'Go?', answer: 'x', removed: true }, { text: 'Copied row?', answer: '', removed: false }],
    });
  });

  it('matches by text in any other Excel file, and adds a repeated row once', async () => {
    const { id } = await createMeeting({});
    await addQuestion(id, 'Who pays?');
    const rows = readQuestionRows([
      { rows: sheet(['Notes', 'More']).rows },
      sheet(['Open questions'], ['Question no.', 'Query', 'Response'], ['1', ' who  pays?', 'KH'], ['2', 'New one?', ''], ['3', 'New one?', 'Yes']),
    ]);
    expect(compareQuestions(await get(id), rows).changes).toEqual([
      { id: expect.any(String), text: 'Who pays?', answer: 'KH', old: '' },
      { text: 'New one?', answer: 'Yes', removed: false },
    ]);
  });

  it('says so when there is no question column', () => {
    expect(() => readQuestionRows([sheet(['Name', 'Age'], ['A', '1'])])).toThrow('No column named "Question"');
    expect(() => readQuestionRows([sheet(['Question', 'Answer'])])).toThrow('no questions');
  });
});
