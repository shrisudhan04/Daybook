import { findLinks, ownLink, safeHref } from './textLinks';

/**
 * Formatting for a question's text and its answer. The plain text stays in `question.text`, so search,
 * copying, tasks and older versions of the app keep working. `question.format` holds the
 * same text cut into runs, or null when nothing is formatted:
 *
 *   [{ t: 'text', light, bold, italic, underline: true when set, color: 1 to 8, link: address }]
 *
 * Answers work the same, in `answer` and `answerFormat`. Questions are bold unless a run is
 * `light`; answers are not, unless a run is `bold`. If the text was edited somewhere that doesn't
 * know about formatting, the runs no longer spell it out and are ignored.
 */

const FLAGS = ['light', 'bold', 'italic', 'underline'];

/** The colours offered, by their slot in the app's palette. */
export const QUESTION_COLORS = [
  { slot: 8, label: 'Red' },
  { slot: 2, label: 'Orange' },
  { slot: 6, label: 'Green' },
  { slot: 1, label: 'Blue' },
  { slot: 7, label: 'Purple' },
];

const isColor = (c) => Number.isInteger(c) && c >= 1 && c <= 8;
const isFormatted = (r) => FLAGS.some((f) => r[f]) || isColor(r.color) || !!r.link;
const sameLook = (a, b) => FLAGS.every((f) => Boolean(a[f]) === Boolean(b[f])) && (a.color || 0) === (b.color || 0) && (a.link || '') === (b.link || '');
const runsText = (runs) => runs.map((r) => r.t).join('');

/** Joins neighbours that look the same and drops everything but known formatting. */
function tidy(runs) {
  const out = [];
  for (const r of runs) {
    if (!r.t) continue;
    const run = { t: r.t };
    for (const f of FLAGS) if (r[f]) run[f] = true;
    if (isColor(r.color)) run.color = r.color;
    if (safeHref(r.link)) run.link = safeHref(r.link);
    const last = out[out.length - 1];
    // Line breaks have no look of their own.
    if (last && (sameLook(last, run) || /^\n+$/.test(run.t))) last.t += run.t;
    else out.push(run);
  }
  return out;
}

/** { text, format } for saving, without the spaces around it ('start' keeps those at the end, for typing). */
export function fromRuns(runs, trim = 'start') {
  const list = tidy(runs);
  while (list.length && !(list[0].t = list[0].t.trimStart())) list.shift();
  while (trim === 'both' && list.length && !(list[list.length - 1].t = list[list.length - 1].t.trimEnd())) list.pop();
  return { text: runsText(list), format: list.some(isFormatted) ? list : null };
}

/** The runs to show for a question: its formatting if that still matches the text, otherwise the plain text. */
export function questionRuns({ text = '', format }) {
  const valid = Array.isArray(format) && format.every((r) => typeof r?.t === 'string') && runsText(format) === text;
  return valid ? format : text ? [{ t: text }] : [];
}

/** The runs to show, with the addresses written in the text as links too (https://… needs no formatting saved). */
export function linkedRuns(question) {
  const runs = questionRuns(question);
  const found = findLinks(runsText(runs));
  if (!found.length) return runs;
  const starts = [];
  runs.reduce((at, r, i) => ((starts[i] = at), at + r.t.length), 0);
  const free = found.filter((l) => !runs.some((r, i) => r.link && starts[i] < l.to && starts[i] + r.t.length > l.from));
  return runs.flatMap((r, i) => {
    const from = starts[i];
    const cuts = [0, r.t.length, ...free.flatMap((l) => [l.from - from, l.to - from]).filter((c) => c > 0 && c < r.t.length)];
    const at = [...new Set(cuts)].sort((a, b) => a - b);
    return at.slice(1).map((end, n) => {
      const link = free.find((l) => l.from <= from + at[n] && l.to >= from + end)?.href;
      return { ...r, t: r.t.slice(at[n], end), ...(link ? { link } : {}) };
    });
  });
}

/** { text, format } without the spaces around it, for showing. */
export const trimFormatted = (value) => fromRuns(questionRuns(value), 'both');

/* ---- To and from the editor's document: one paragraph per line ---- */

export function toDoc(question) {
  const lines = [[]];
  for (const r of linkedRuns(question)) {
    const marks = FLAGS.filter((f) => r[f]).map((type) => ({ type }));
    if (isColor(r.color)) marks.push({ type: 'questionColor', attrs: { slot: r.color } });
    if (safeHref(r.link)) marks.push({ type: 'link', attrs: { href: safeHref(r.link) } });
    r.t.split('\n').forEach((text, i) => {
      if (i) lines.push([]);
      if (text) lines[lines.length - 1].push({ type: 'text', text, marks });
    });
  }
  return { type: 'doc', content: lines.map((content) => ({ type: 'paragraph', content })) };
}

export function fromDoc(doc) {
  const runs = [];
  (doc.content || []).forEach((paragraph, i) => {
    if (i) runs.push({ t: '\n' });
    for (const node of paragraph.content || []) {
      if (node.type === 'hardBreak') runs.push({ t: '\n' });
      else if (node.type === 'text') {
        const run = { t: node.text };
        for (const m of node.marks || []) {
          if (m.type === 'questionColor') run.color = m.attrs.slot;
          else if (m.type === 'link') {
            // An address that opens itself needs nothing saved.
            if (m.attrs.href !== ownLink(node.text)) run.link = m.attrs.href;
          }
          else if (FLAGS.includes(m.type)) run[m.type] = true;
        }
        runs.push(run);
      }
    }
  });
  return fromRuns(runs);
}
