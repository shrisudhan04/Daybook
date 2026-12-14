/**
 * Reads a Word document (.docx, .docm) for a meeting: its title, the questions in it with their
 * answers, and the rest as minutes. Pictures, comments, headers and footers are left out, and
 * tables become lines of text, because the minutes have no tables.
 */
import { strFromU8, unzipSync } from 'fflate';
import { parseXml } from './xlsx';

const MAX_FILE = 25 * 1024 * 1024;
const MAX_UNPACKED = 100 * 1024 * 1024;
const NOT_WORD = "This file isn't a Word document. Choose a .docx file.";
const QUESTION_LENGTH = 2000;
const ANSWER_LENGTH = 20000;

const child = (node, name) => node?.children.find((c) => c.name === name);
const all = (node, name) => node?.children.filter((c) => c.name === name) || [];
const val = (node, name) => child(node, name)?.attrs.val;
/** A setting such as <w:b/> is on unless it says otherwise. */
const isOn = (node, name) => {
  const found = child(node, name);
  return !!found && !['0', 'false', 'none', 'off'].includes(found.attrs.val);
};
const runsText = (runs) => runs.map((r) => r.t).join('');

/** What paragraph styles mean: { heading, title, toc, numPr }, following the styles they are based on. */
function readStyles(root) {
  const byId = new Map(all(child(root, 'styles'), 'style').map((s) => [s.attrs.styleId, s]));
  return (id) => {
    const out = {};
    const seen = new Set();
    for (let s = byId.get(id); s && !seen.has(s); s = byId.get(val(s, 'basedOn'))) {
      seen.add(s);
      const name = val(s, 'name') || '';
      const level = /^heading (\d)$/i.exec(name)?.[1];
      if (level && !out.heading) out.heading = Number(level);
      if (/^title$/i.test(name)) out.title = true;
      if (/^toc \d$/i.test(name)) out.toc = true;
      out.numPr ||= child(child(s, 'pPr'), 'numPr');
    }
    return out;
  };
}

/** The number format of a list level, such as 'bullet' or 'decimal'. */
function readNumbering(root) {
  const numbering = child(root, 'numbering');
  const kinds = new Map(all(numbering, 'abstractNum').map((n) => [n.attrs.abstractNumId, n]));
  const lists = new Map(all(numbering, 'num').map((n) => [n.attrs.numId, kinds.get(val(n, 'abstractNumId'))]));
  return (numId, level) => val(all(lists.get(numId), 'lvl').find((l) => Number(l.attrs.ilvl) === level), 'numFmt') || 'decimal';
}

/**
 * The paragraphs and table rows of the document, in order:
 * { kind: 'title' | 'heading' | 'text' | 'item' | 'row', runs, level, list, depth, number, checked, cells, head }
 */
function readBlocks(body, { styleOf, formatOf, linkOf }) {
  const counters = new Map();
  let pictures = 0;

  const readRuns = (node, href, out) => {
    for (const c of node.children) {
      if (c.name === 'r') {
        const look = child(c, 'rPr');
        if (isOn(look, 'vanish')) continue;
        let t = '';
        for (const part of c.children) {
          if (part.name === 't') t += part.text;
          else if (part.name === 'tab') t += ' ';
          else if (part.name === 'noBreakHyphen') t += '-';
          else if (part.name === 'cr' || (part.name === 'br' && !['page', 'column'].includes(part.attrs.type))) t += '\n';
          else if (['drawing', 'pict', 'object', 'AlternateContent'].includes(part.name)) pictures += 1;
        }
        if (t) {
          out.push({
            t,
            href,
            bold: isOn(look, 'b'),
            italic: isOn(look, 'i'),
            underline: isOn(look, 'u') && !href,
            strike: isOn(look, 'strike'),
          });
        }
      } else if (c.name === 'hyperlink') readRuns(c, linkOf(c.attrs.id), out);
      else if (['ins', 'moveTo', 'smartTag', 'fldSimple', 'sdt', 'sdtContent', 'customXml'].includes(c.name)) readRuns(c, href, out);
    }
    return out;
  };

  const paragraph = (p) => {
    const props = child(p, 'pPr');
    const style = styleOf(val(props, 'pStyle'));
    const runs = readRuns(p, null, []);
    if (style.toc || !runsText(runs).trim()) return [];
    if (style.title) return [{ kind: 'title', runs }];
    const heading = style.heading || (child(props, 'outlineLvl') && Number(val(props, 'outlineLvl')) + 1);
    if (heading && heading < 10) return [{ kind: 'heading', level: Math.min(heading, 3), runs }];
    const numPr = child(props, 'numPr') || style.numPr;
    const numId = val(numPr, 'numId') || val(style.numPr, 'numId');
    const depth = Number(val(numPr, 'ilvl') || 0);
    const format = numId && numId !== '0' ? formatOf(numId, depth) : 'none';
    // Word writes a checklist as paragraphs that start with a box.
    const box = /^\s*([☐☑☒])\s*/.exec(runs[0].t);
    if (box) {
      runs[0] = { ...runs[0], t: runs[0].t.slice(box[0].length) };
      return runsText(runs).trim() ? [{ kind: 'item', list: 'task', checked: box[1] !== '☐', depth, runs }] : [];
    }
    if (format === 'none') return [{ kind: 'text', runs }];
    if (format === 'bullet') return [{ kind: 'item', list: 'bullet', depth, runs }];
    const counts = counters.get(numId) || [];
    counts[depth] = (counts[depth] || 0) + 1;
    counters.set(numId, counts.slice(0, depth + 1));
    return [{ kind: 'item', list: 'number', number: counts[depth], depth, runs }];
  };

  const table = (tbl, at) => {
    const rows = [];
    const collect = (node) => {
      for (const c of node.children) {
        if (c.name === 'tr') {
          const cells = [];
          const cellsOf = (n) => n.children.forEach((x) => (x.name === 'tc' ? cells.push(read(x).map((b) => blockText(b)).join('\n')) : ['sdt', 'sdtContent'].includes(x.name) && cellsOf(x)));
          cellsOf(c);
          if (cells.some((t) => t.trim())) rows.push(cells.map((t) => t.trim()));
        } else if (['sdt', 'sdtContent', 'ins'].includes(c.name)) collect(c);
      }
    };
    collect(tbl);
    return rows.map((cells, i) => ({ kind: 'row', table: at, head: i === 0 && rows.length > 1, cells }));
  };

  let tables = 0;
  const read = (node) =>
    node.children.flatMap((c) => {
      if (c.name === 'p') return paragraph(c);
      if (c.name === 'tbl') return table(c, (tables += 1));
      return ['sdt', 'sdtContent', 'ins', 'moveTo', 'customXml'].includes(c.name) ? read(c) : [];
    });

  return { blocks: read(body), pictures };
}

const blockText = (b) => (b.kind === 'row' ? b.cells.filter(Boolean).join(' | ') : runsText(b.runs).trim());

/* ---- Finding the questions ---- */

const ASKS = /[?؟]["')\]]*$/;
const ABOUT_QUESTIONS = /\b(questions?|quer(y|ies)|clarifications?)\b/i;
const ANSWER = /^(?:(?:answer|ans|response|reply|notes so far)\s*[:.–-]|a\s*:)\s*/i;
/** A number or label typed in front of a question: "Q1.", "Question 2:", "3)". */
const LABEL = /^(?:q(?:uestion)?\s*\d*\s*[:.)–-]|\d+\s*[.)])\s+/i;

const asQuestion = (text) => text.replace(LABEL, '').trim();

/** Questions in a table with a question column: one for each row. */
function tableQuestions(rows) {
  const [head, ...body] = rows;
  if (!head?.block.head) return [];
  const names = head.block.cells;
  const q = names.findIndex((n) => ABOUT_QUESTIONS.test(n));
  if (q < 0) return [];
  const a = names.findIndex((n, i) => i !== q && /\b(answers?|response|reply|replies)\b/i.test(n));
  const isCount = (n) => /^(#|no\.?|s\.?\s*no\.?|sl\.?\s*no\.?|sno\.?|id|nr\.?)$/i.test(n.trim());
  // Other columns have no place in a question, so such a table also stays in the minutes.
  const whole = names.every((n, i) => i === q || i === a || isCount(n));
  return body.flatMap(({ block, index }) => {
    const text = asQuestion(block.cells[q] || '');
    const answer = (a >= 0 && block.cells[a]) || '';
    if (!text || text.length > QUESTION_LENGTH || answer.length > ANSWER_LENGTH) return [];
    return [{ text, answer, from: whole ? [index] : [], head: whole ? head.index : null }];
  });
}

/** [{ text, answer, from }], where `from` are the places of the blocks it was made of. */
function findQuestions(blocks) {
  const found = [];
  let asking = false; // below a heading such as "Open questions"
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b.kind === 'row') {
      const rows = [];
      for (; blocks[i]?.table === b.table; i += 1) rows.push({ block: blocks[i], index: i });
      i -= 1;
      found.push(...tableQuestions(rows));
      continue;
    }
    const text = blockText(b);
    if (b.kind === 'title') continue;
    const asks = ASKS.test(text);
    if (b.kind === 'heading' && !asks) {
      asking = ABOUT_QUESTIONS.test(text);
      continue;
    }
    const listed = asking && b.kind === 'item' && b.list !== 'task' && b.depth === 0;
    if ((!asks && !listed) || ANSWER.test(text) || text.length > QUESTION_LENGTH || !asQuestion(text)) continue;

    const question = { text: asQuestion(text), answer: '', from: [i] };
    found.push(question);
    // Points listed below a question belong to it.
    while (b.kind === 'item' && blocks[i + 1]?.kind === 'item' && blocks[i + 1].depth > b.depth) {
      const point = blockText(blocks[i + 1]);
      const longer = `${question.text}\n- ${point}`;
      if (ASKS.test(point) || ANSWER.test(point) || longer.length > QUESTION_LENGTH) break;
      question.text = longer;
      question.from.push((i += 1));
    }
    const next = blocks[i + 1];
    if (!next || next.kind === 'row') continue;
    const reply = blockText(next);
    if (reply === 'Not answered yet') {
      question.from.push((i += 1));
    } else if (ANSWER.test(reply)) {
      const answer = reply.replace(ANSWER, '').trim();
      const after = blocks[i + 2];
      // "Answer:" on a line of its own, with the answer below it.
      const below = !answer && after && ['text', 'item'].includes(after.kind) && !ASKS.test(blockText(after)) ? blockText(after) : '';
      if ((answer || below).length > ANSWER_LENGTH) continue;
      question.answer = answer || below;
      question.from.push((i += 1));
      if (below) question.from.push((i += 1));
    }
  }
  return found;
}

/* ---- Date, time and attendees ---- */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** 'YYYY-MM-DD' of a written date: 14-12-2026 (day first), 2026-12-14, 14 December 2026 or December 14, 2026. */
export function readDate(text) {
  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text);
  const numbers = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/.exec(text);
  const words = /\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,9})\.?,?[\s-]+(\d{4})\b/i.exec(text);
  const american = /\b([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i.exec(text);
  const month = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  let parts = null;
  if (iso) parts = [iso[1], iso[2], iso[3]];
  else if (numbers) parts = [numbers[3], numbers[2], numbers[1]];
  else if (words) parts = [words[3], month(words[2]), words[1]];
  else if (american) parts = [american[3], month(american[1]), american[2]];
  if (!parts) return null;
  const [y, m, d] = parts.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

/** 'HH:MM' of the first time in the text, such as 14:30, 2.30 PM or 2 pm. */
export function readTime(text) {
  for (const m of text.matchAll(/(?<![\d.:/-])(\d{1,2})(?:[:.](\d{2}))?\s*([ap])?\.?(?:m\b)?/gi)) {
    const half = m[3]?.toLowerCase();
    let hour = Number(m[1]);
    const minute = Number(m[2] || 0);
    if ((!m[2] && !half) || minute > 59 || hour > (half ? 12 : 23) || (half && !hour)) continue;
    // "2 - 3:30 PM" and "2:00 - 3:30 PM" mean both in the afternoon.
    const later = half || (/^\s*(?:-|–|to)\s*\d{1,2}(?:[:.]\d{2})?\s*([ap])/i.exec(text.slice(m.index + m[0].length))?.[1] || '').toLowerCase();
    if (later && hour <= 12) hour = (hour % 12) + (later === 'p' ? 12 : 0);
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }
  return null;
}

const readNames = (text) =>
  text
    .split(/[,;\n|]|\s+and\s+|\s+&\s+/)
    .map((n) => n.replace(/^[\s\-•*\d.)]+/, '').trim())
    .filter((n) => n && n.length <= 60 && !ASKS.test(n));

const DATE = /^(?:meeting\s+)?date(?:\s*(?:&|and|\/)\s*time)?$/i;
const TIME = /^(?:meeting\s+)?(?:start\s+)?time$/i;
const PEOPLE = /^(?:(?:meeting\s+)?(?:attendees?|participants?)|attended by|present|people)(?:\s+names?)?$/i;

/** { date, time, attendees } from lines such as "Date: 14-12-2026", a two-column table, or a list below "Attendees". */
function findDetails(blocks) {
  const out = { date: null, time: null, attendees: [] };
  blocks.forEach((b, i) => {
    let label;
    let value;
    if (b.kind === 'row') [label, value] = [b.cells[0].replace(/\s*:$/, ''), b.cells.slice(1).filter(Boolean).join(', ')];
    else {
      const line = /^([^:\n]{3,30}?)\s*:\s*([\s\S]*)$/.exec(blockText(b));
      [label, value] = line ? [line[1], line[2].trim()] : [blockText(b), ''];
    }
    if (DATE.test(label)) {
      out.date ||= readDate(value);
      if (/time/i.test(label)) {
        const rest = value.replace(/\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/, ' ');
        out.time ||= readTime(rest);
      }
    } else if (TIME.test(label)) out.time ||= readTime(value);
    else if (PEOPLE.test(label) && !out.attendees.length) {
      let names = value;
      if (!names && b.kind !== 'row') {
        const list = [];
        for (let j = i + 1; blocks[j]?.kind === 'item'; j += 1) list.push(blockText(blocks[j]));
        names = list.join('\n');
      }
      out.attendees = [...new Set(readNames(names))].slice(0, 50);
    }
  });
  return out;
}

/* ---- Writing the minutes ---- */

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const inline = (runs, plain = false) =>
  runs
    .map((r) => {
      let out = escape(r.t).replace(/\n/g, '<br>');
      if (r.strike) out = `<s>${out}</s>`;
      if (r.underline) out = `<u>${out}</u>`;
      if (r.italic) out = `<em>${out}</em>`;
      if (r.bold && !plain) out = `<strong>${out}</strong>`;
      return r.href ? `<a href="${escape(r.href)}">${out}</a>` : out;
    })
    .join('');

/** Lists, with deeper items inside the item above them. */
function listHtml(items) {
  let out = '';
  for (let i = 0; i < items.length; ) {
    const { list, number } = items[i];
    out += list === 'task' ? '<ul data-type="taskList">' : list === 'bullet' ? '<ul>' : number > 1 ? `<ol start="${number}">` : '<ol>';
    const depth = items[i].depth;
    while (i < items.length && items[i].list === list && items[i].depth <= depth) {
      const item = items[i];
      const inside = [];
      for (i += 1; i < items.length && items[i].depth > depth; i += 1) inside.push(items[i]);
      const start = list === 'task' ? `<li data-type="taskItem" data-checked="${item.checked}">` : '<li>';
      out += `${start}<p>${inline(item.runs)}</p>${listHtml(inside)}</li>`;
    }
    out += list === 'number' ? '</ol>' : '</ul>';
  }
  return out;
}

function toHtml(blocks) {
  let out = '';
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b.kind === 'item') {
      const items = [];
      for (; blocks[i]?.kind === 'item'; i += 1) items.push(blocks[i]);
      i -= 1;
      out += listHtml(items);
    } else if (b.kind === 'row') {
      const line = escape(blockText(b)).replace(/\n/g, '<br>');
      out += b.head ? `<p><strong>${line}</strong></p>` : `<p>${line}</p>`;
    } else if (b.kind === 'text') out += `<p>${inline(b.runs)}</p>`;
    else out += `<h${b.level || 1}>${inline(b.runs, true)}</h${b.level || 1}>`;
  }
  return out;
}

/**
 * What goes in the minutes, as { content, contentText }: everything except the questions that are
 * added to the meeting as questions, and the title when the meeting takes it over.
 */
export function minutesOf(doc, { questions = [], withoutTitle = false } = {}) {
  const gone = new Set(questions.flatMap((q) => q.from));
  // The headings of a table go when all of its rows did.
  for (const { head } of questions) {
    if (head == null) continue;
    const { table } = doc.blocks[head];
    if (doc.blocks.every((b, i) => b.table !== table || i === head || gone.has(i))) gone.add(head);
  }
  const title = withoutTitle ? doc.blocks.findIndex((b) => b.kind === 'title') : -1;
  const left = doc.blocks.filter((b, i) => !gone.has(i) && i !== title);
  // A heading with nothing left below it says nothing.
  const kept = left.filter((b, i) => {
    const wasEmptied = b.kind === 'heading' && gone.has(doc.blocks.indexOf(b) + 1);
    const next = left[i + 1];
    return !(wasEmptied && (!next || (next.kind === 'heading' && next.level <= b.level)));
  });
  return { content: toHtml(kept), contentText: kept.map(blockText).join('\n') };
}

/** { title, questions, details, blocks, pictures } of a Word document. */
export function readDocument(bytes) {
  if (bytes.length > MAX_FILE) throw new Error('This file is too big. Choose a Word document under 25 MB.');
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf)
    throw new Error('This is an old or password-protected Word document. In Word, save it as .docx without a password, then import it again.');
  let unpacked = 0;
  let files;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!/^word\/(document\d*|styles|numbering)\.xml$|^word\/_rels\/document\d*\.xml\.rels$/.test(f.name)) return false;
        unpacked += f.originalSize;
        return unpacked <= MAX_UNPACKED;
      },
    });
  } catch {
    throw new Error(NOT_WORD);
  }
  if (unpacked > MAX_UNPACKED) throw new Error('This document is too big to import.');
  const path = Object.keys(files).find((n) => /^word\/document\d*\.xml$/.test(n));
  if (!path) throw new Error(NOT_WORD);
  const part = (name) => (files[name] ? parseXml(strFromU8(files[name])) : null);
  const links = new Map(
    all(child(part(path.replace('word/', 'word/_rels/').concat('.rels')), 'Relationships'), 'Relationship').map((r) => [r.attrs.Id, r.attrs.Target]),
  );
  const linkOf = (id) => {
    const target = links.get(id);
    return target && /^(https?:|mailto:)/i.test(target) ? target : null;
  };
  const body = child(child(part(path), 'document'), 'body');
  if (!body) throw new Error(NOT_WORD);
  const { blocks, pictures } = readBlocks(body, {
    styleOf: readStyles(part('word/styles.xml')),
    formatOf: readNumbering(part('word/numbering.xml')),
    linkOf,
  });
  if (!blocks.length) throw new Error('There is no text in this document.');
  const title = blocks.find((b) => b.kind === 'title');
  return { title: title ? blockText(title).replace(/\s+/g, ' ') : '', questions: findQuestions(blocks), details: findDetails(blocks), blocks, pictures };
}
