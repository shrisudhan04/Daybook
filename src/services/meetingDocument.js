import { activeQuestions, answerOf, meetingTitle } from '../utils/meetings';
import { questionRuns, trimFormatted } from '../utils/questionFormat';
import { formatTime, fullDate } from '../utils/date';

/** The app's text colours on white paper (the same mix as .q-color in meetings.css). */
const COLORS = { 1: '236BBE', 2: 'C86231', 3: '059A81', 4: 'C78C0B', 5: 'C36D95', 6: '05751D', 7: '5A44C0', 8: 'C23F44' };
const GREY = '5F6B7E';
const INDENT = 440;

/** The questions that go in the document: all of them, or only those without an answer. */
export const questionsToExport = (m, includeAnswered) => activeQuestions(m).filter((q) => includeAnswered || !q.answered);

/** A Word document (Blob) with the meeting's questions, and their answers when `includeAnswered` is on. */
export async function questionsDocument(m, { includeAnswered = false } = {}) {
  // Only loaded when a document is made: it is a large library.
  const { AlignmentType, Document, HeadingLevel, LevelFormat, Packer, Paragraph, TextRun } = await import('docx');

  const runs = (value, { bold }) =>
    questionRuns(trimFormatted(value)).flatMap((r) =>
      r.t.split('\n').map(
        (text, i) =>
          new TextRun({
            text,
            break: i ? 1 : undefined,
            bold: bold ? !r.light : Boolean(r.bold),
            italics: r.italic,
            underline: r.underline ? {} : undefined,
            color: COLORS[r.color],
          }),
      ),
    );
  const line = (children, after = 60) => new Paragraph({ children, indent: { left: INDENT }, spacing: { after } });
  const note = (text) => new TextRun({ text, color: GREY, italics: true });
  const label = (text) => new TextRun({ text: `${text} `, bold: true, color: GREY });

  const { date, time, attendees = [] } = m.meeting || {};
  const details = [
    [date && fullDate(date), time && formatTime(time)].filter(Boolean).join(', '),
    attendees.length && `Attendees: ${attendees.join(', ')}`,
  ].filter(Boolean);

  const questions = questionsToExport(m, includeAnswered).flatMap((q) => {
    const below = [];
    const answer = answerOf(q);
    if (answer.text.trim()) below.push([label(q.answered ? 'Answer:' : 'Notes so far:'), ...runs(answer, { bold: false })]);
    else if (q.answered) below.push([note('Answered, nothing written down')]);
    else if (includeAnswered) below.push([note('Not answered yet')]);
    if (!q.answered && q.carriedTo) below.push([note('Moved to a later meeting')]);
    else if (!q.answered && q.waitingFor) below.push([note(`Waiting for ${q.waitingFor}`)]);
    return [
      new Paragraph({
        children: runs(q, { bold: true }),
        numbering: { reference: 'questions', level: 0 },
        spacing: { before: 200, after: below.length ? 80 : 120 },
        keepNext: below.length > 0,
      }),
      ...below.map((children, i) => line(children, i === below.length - 1 ? 120 : 60)),
    ];
  });

  return Packer.toBlob(
    new Document({
      title: meetingTitle(m),
      creator: 'Daybook',
      styles: { default: { document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { line: 276 } } } } },
      numbering: {
        config: [
          {
            reference: 'questions',
            levels: [
              {
                level: 0,
                format: LevelFormat.DECIMAL,
                text: '%1.',
                alignment: AlignmentType.LEFT,
                style: { run: { bold: true }, paragraph: { indent: { left: INDENT, hanging: INDENT } } },
              },
            ],
          },
        ],
      },
      sections: [
        {
          children: [
            new Paragraph({
              heading: HeadingLevel.TITLE,
              children: [new TextRun({ text: meetingTitle(m), bold: true, size: 36, font: 'Calibri' })],
              spacing: { after: 80 },
            }),
            ...details.map((text) => new Paragraph({ children: [new TextRun({ text, color: GREY })], spacing: { after: 40 } })),
            new Paragraph({
              heading: HeadingLevel.HEADING_1,
              children: [
                new TextRun({ text: includeAnswered ? 'Questions and answers' : 'Open questions', bold: true, size: 26, font: 'Calibri', color: '236BBE' }),
              ],
              spacing: { before: 280, after: 80 },
            }),
            ...questions,
          ],
        },
      ],
    }),
  );
}
