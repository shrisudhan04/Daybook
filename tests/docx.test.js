import 'fake-indexeddb/auto';
import { Document, ExternalHyperlink, HeadingLevel, LevelFormat, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from 'docx';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { questionsDocument } from '../src/services/meetingDocument';
import { createMeeting, importIntoMeeting, undoMeetingImport, updateMeetingDetails } from '../src/services/meetingService';
import { updateNote } from '../src/services/noteService';
import { activeQuestions } from '../src/utils/meetings';
import { minutesOf, readDate, readDocument, readTime } from '../src/utils/docx';

const p = (text, options = {}) => new Paragraph({ children: [new TextRun(text)], ...options });
const bullet = (text, level = 0) => p(text, { bullet: { level } });
const numbered = (text, level = 0) => p(text, { numbering: { reference: 'n', level } });
const heading = (text, level = 1) => p(text, { heading: HeadingLevel[`HEADING_${level}`] });
const table = (rows) =>
  new Table({ rows: rows.map((cells) => new TableRow({ children: cells.map((c) => new TableCell({ children: [p(c)] })) })) });

async function read(children) {
  const doc = new Document({
    numbering: { config: [{ reference: 'n', levels: [0, 1].map((level) => ({ level, format: LevelFormat.DECIMAL, text: `%${level + 1}.` })) }] },
    sections: [{ children }],
  });
  return readDocument(new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer()));
}
const asked = (doc) => doc.questions.map(({ text, answer }) => [text, answer]);

describe('reading a Word document', () => {
  let doc;
  beforeAll(async () => {
    doc = await read([
      p('Weekly review', { heading: HeadingLevel.TITLE }),
      p('Date: 14-12-2026'),
      p('Time: 2:30 PM - 3:30 PM'),
      p('Attendees: Priya, Ravi and Tom'),
      heading('Discussion'),
      new Paragraph({
        children: [
          new TextRun({ text: 'Agreed', bold: true }),
          new TextRun(' on <b> & "c", see '),
          new ExternalHyperlink({ link: 'https://example.com/', children: [new TextRun('the plan')] }),
        ],
      }),
      bullet('First'),
      bullet('Inside', 1),
      bullet('Second'),
      p('☒ Done thing'),
      p('Who signs the form?'),
      p('Answer: The school'),
      heading('Open queries', 2),
      numbered('Final upload limit'),
      numbered('Type of file', 1),
      numbered('Q2. When do we go live?'),
      p('Ans:'),
      p('In January'),
      heading('Next steps', 2),
      p('Send the plan.'),
    ]);
  });

  it('finds the title, date, time and attendees', () => {
    expect(doc.title).toBe('Weekly review');
    expect(doc.details).toEqual({ date: '2026-12-14', time: '14:30', attendees: ['Priya', 'Ravi', 'Tom'] });
  });

  it('finds questions with their answers', () => {
    expect(asked(doc)).toEqual([
      ['Who signs the form?', 'The school'],
      ['Final upload limit\n- Type of file', ''],
      ['When do we go live?', 'In January'],
    ]);
  });

  it('puts the rest in the minutes, formatted and escaped', () => {
    const { content } = minutesOf(doc, { questions: doc.questions, withoutTitle: true });
    expect(content).toBe(
      '<p>Date: 14-12-2026</p><p>Time: 2:30 PM - 3:30 PM</p><p>Attendees: Priya, Ravi and Tom</p><h1>Discussion</h1>' +
        '<p><strong>Agreed</strong> on &lt;b&gt; &amp; &quot;c&quot;, see <a href="https://example.com/">the plan</a></p>' +
        '<ul><li><p>First</p><ul><li><p>Inside</p></li></ul></li><li><p>Second</p></li></ul>' +
        '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Done thing</p></li></ul>' +
        '<h2>Next steps</h2><p>Send the plan.</p>',
    );
  });

  it('keeps questions that are not chosen in the minutes', () => {
    const { contentText } = minutesOf(doc, { questions: doc.questions.slice(0, 1) });
    expect(contentText).toContain('Weekly review');
    expect(contentText).toContain('When do we go live?\nAns:\nIn January');
    expect(contentText).not.toContain('Who signs');
  });

  it('reads question tables, and keeps a table with other columns', async () => {
    const plain = await read([table([['No.', 'Question', 'Answer'], ['1', 'Who pays', 'KH'], ['2', 'How much?', '']])]);
    expect(asked(plain)).toEqual([['Who pays', 'KH'], ['How much?', '']]);
    expect(minutesOf(plain, { questions: plain.questions }).content).toBe('');
    expect(minutesOf(plain, { questions: plain.questions.slice(0, 1) }).contentText).toBe('No. | Question | Answer\n2 | How much?');
    const wide = await read([table([['Query', 'Owner'], ['Who pays', 'Ravi']])]);
    expect(asked(wide)).toEqual([['Who pays', '']]);
    expect(minutesOf(wide, { questions: wide.questions }).contentText).toBe('Query | Owner\nWho pays | Ravi');
  });

  it('reads details from a table and names from a list', async () => {
    const found = await read([table([['Date', '3rd March 2026'], ['Time', '10.00 am']]), heading('Participants'), bullet('Priya'), bullet('Ravi')]);
    expect(found.details).toEqual({ date: '2026-03-03', time: '10:00', attendees: ['Priya', 'Ravi'] });
  });

  it('understands dates and times, and refuses impossible ones', () => {
    expect(['2026-12-14', '14/12/2026', 'Monday, 14 December 2026', 'Dec 14, 2026', '31-02-2026', 'soon'].map(readDate)).toEqual([
      '2026-12-14', '2026-12-14', '2026-12-14', '2026-12-14', null, null,
    ]);
    expect(['14:30', '2 pm', '12:15 AM', '2:00 - 3:30 PM', '11 to 12', '25:00'].map(readTime)).toEqual(['14:30', '14:00', '00:15', '14:00', null, null]);
  });

  it('refuses other files', () => {
    expect(() => readDocument(new TextEncoder().encode('hello'))).toThrow(/isn't a Word document/);
    expect(() => readDocument(new Uint8Array([0xd0, 0xcf, 0x11]))).toThrow(/old or password-protected/);
  });

  it('reads back what Download Word makes', async () => {
    const { id } = await createMeeting({ title: 'Plan', questions: [{ text: 'Who signs', answer: 'Priya' }, 'When?'] });
    const blob = await questionsDocument(await db.notes.get(id), { includeAnswered: true });
    const back = readDocument(new Uint8Array(await blob.arrayBuffer()));
    expect(back.title).toBe('Plan');
    expect(asked(back)).toEqual([['Who signs', 'Priya'], ['When?', '']]);
    expect(minutesOf(back, { questions: back.questions, withoutTitle: true }).content).toBe('');
  });
});

describe('importing into a meeting', () => {
  it('adds to what is there, and can be undone without losing later edits', async () => {
    const { id } = await createMeeting({ title: 'Old', date: '2026-01-01', attendees: ['Priya'], questions: ['First?'] });
    const done = await importIntoMeeting(id, {
      date: '2026-12-14', attendees: ['priya', 'Ravi'], questions: [{ text: 'Second?', answer: 'Yes' }], content: '<p>New</p>', contentText: 'New',
    });
    expect(done.after.meeting).toMatchObject({ date: '2026-12-14', time: null, attendees: ['Priya', 'Ravi'] });
    expect(activeQuestions(done.after).map((q) => [q.text, q.answered])).toEqual([['First?', false], ['Second?', true]]);

    await updateNote(id, { content: '<p>New and more</p>', contentText: 'New and more' });
    await updateMeetingDetails(id, { time: '09:00' });
    const back = await undoMeetingImport(id, done);
    expect(back.content).toBe('<p>New and more</p>');
    expect(back.meeting).toMatchObject({ date: '2026-01-01', time: '09:00', attendees: ['Priya'] });
    expect(activeQuestions(back).map((q) => q.text)).toEqual(['First?']);
  });
});
