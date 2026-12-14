/**
 * A meeting's questions as an Excel sheet, and the answers back from it. The sheet has a hidden column
 * with each question's id, so importing the same file again finds the same questions and adds nothing twice.
 */
import { activeQuestions, meetingTitle } from './meetings';

const ID = 'Daybook ID';
const QUESTION_LENGTH = 2000;
const ANSWER_LENGTH = 20000;

const words = (text) => (text || '').replace(/\s+/g, ' ').trim();
const same = (a, b) => words(a).toLowerCase() === words(b).toLowerCase();

/** { title, subtitle, table } for services/excelExport.js. */
export function questionSheet(meeting, questions) {
  const columns = [
    { id: 'no', name: 'No.', type: 'number', width: 60 },
    { id: 'question', name: 'Question', type: 'text', width: 420 },
    { id: 'answer', name: 'Answer', type: 'text', width: 420 },
    { id: 'id', name: ID, type: 'text', width: 400, hidden: true }, // wide, so the ids don't make the rows taller
  ];
  return {
    title: meetingTitle(meeting),
    subtitle: 'Write in the Answer column, then import this file into the meeting again.',
    table: {
      columns,
      rows: questions.map((q, i) => ({ id: q.id, order: i + 1, cells: { no: String(i + 1), question: q.text, answer: q.answer || '', id: q.id } })),
    },
  };
}

const isQuestion = (t) => /\b(questions?|quer(y|ies))\b/i.test(t) && !/\b(no|nr|number|id|type|status|date)\b|#/i.test(t);
const isAnswer = (t) => /\b(answers?|responses?|reply|replies)\b/i.test(t) && !/\b(by|date|status)\b/i.test(t);

/** Where the questions and answers are in a sheet, or null when it has no column for questions. */
function findColumns(sheet) {
  let best = null;
  sheet.rows.slice(0, 25).forEach((row, at) => {
    if (!row) return;
    const cells = row.flatMap((c, i) => (c?.text && c.text.length <= 60 ? [{ i, text: c.text }] : []));
    const question = cells.find((c) => /^(questions?|quer(y|ies))$/i.test(words(c.text))) || cells.find((c) => isQuestion(c.text));
    if (!question) return;
    const answer = cells.find((c) => c.i !== question.i && isAnswer(c.text));
    const id = cells.find((c) => same(c.text, ID));
    // A title such as "Open questions" also names questions, but stands alone.
    const score = (answer ? 2 : 0) + (cells.length > 1 ? 1 : 0);
    if (!best || score > best.score) best = { at, score, question: question.i, answer: answer?.i, id: id?.i };
  });
  return best;
}

/** [{ id, text, answer }] of every sheet with a column for questions. */
export function readQuestionRows(sheets) {
  const found = sheets.filter((s) => !s.hidden).flatMap((sheet) => {
    const columns = findColumns(sheet);
    return columns ? [{ sheet, columns }] : [];
  });
  if (!found.length) throw new Error('No column named "Question" was found in this file.');
  const rows = found.flatMap(({ sheet, columns }) =>
    sheet.rows.slice(columns.at + 1).flatMap((row) => {
      const at = (i) => (i === undefined ? '' : row?.[i]?.text || '');
      const text = at(columns.question);
      return text ? [{ text, answer: at(columns.answer), id: at(columns.id) }] : [];
    }),
  );
  if (!rows.length) throw new Error('There are no questions in this file.');
  return rows;
}

/**
 * What importing the rows changes in a meeting: { changes, same, tooLong }, where a change is
 * { id, text, answer, old } for a question that is there, and { text, answer, removed } for a new one or
 * one that was removed from the meeting.
 * An empty answer changes nothing, and the wording of a question stays as it is in the meeting.
 */
export function compareQuestions(meeting, rows) {
  const there = activeQuestions(meeting);
  const deleted = (meeting.meeting?.questions || []).filter((q) => q.deletedAt);
  const taken = new Set();
  const byPlace = new Map(); // a question of the meeting, or the text of a new one → its change
  const out = { same: 0, tooLong: 0 };

  const match = (row) => {
    // A copied row has the id of the row it was copied from, with other words in it.
    const twins = row.id ? rows.filter((r) => r.id === row.id) : [];
    const owner = twins.find((r) => there.some((q) => q.id === r.id && same(q.text, r.text))) || twins[0];
    const byId = owner === row && there.find((q) => q.id === row.id);
    return byId || there.find((q) => !taken.has(q.id) && same(q.text, row.text)) || there.find((q) => same(q.text, row.text));
  };

  for (const row of rows) {
    const question = match(row);
    if (question) taken.add(question.id);
    if (row.answer.length > ANSWER_LENGTH || (!question && row.text.length > QUESTION_LENGTH)) {
      out.tooLong += 1;
      continue;
    }
    const place = question?.id || `new ${words(row.text).toLowerCase()}`;
    const earlier = byPlace.get(place);
    if (!question) {
      if (earlier) earlier.answer = row.answer || earlier.answer;
      else byPlace.set(place, { text: row.text, answer: row.answer, removed: deleted.some((q) => same(q.text, row.text)) });
    } else if (row.answer && words(row.answer) !== words(question.answer)) {
      byPlace.set(place, { id: question.id, text: question.text, answer: row.answer, old: question.answer || '' });
    } else if (!earlier) out.same += 1;
  }
  return { ...out, changes: [...byPlace.values()] };
}
