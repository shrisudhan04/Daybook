/**
 * Styles on part of a cell's text (a line, a word), like Excel's rich text in a cell.
 *   row.runs = { [columnId]: { text, spans: [{ from, to, b, i, u, s, color, fill, link }] } }
 * The spans count characters of `text`. They apply only while the cell still holds that exact text: when the text
 * changes elsewhere (Excel, a paste, another device) they are left out rather than landing on the wrong words.
 * Editing in Onedesk moves them along with the text (rebase).
 */
export const RUN_KEYS = ['b', 'i', 'u', 's', 'color', 'fill', 'link'];

const clean = (style) => {
  const out = {};
  for (const k of RUN_KEYS) if (style?.[k]) out[k] = style[k];
  return out;
};
const same = (a, b) => RUN_KEYS.every((k) => (a[k] || null) === (b[k] || null));

/** One style per character. */
function perChar(spans = [], length) {
  const chars = Array.from({ length }, () => ({}));
  for (const s of spans) {
    for (let i = Math.max(0, s.from); i < Math.min(length, s.to); i += 1) chars[i] = { ...chars[i], ...clean(s) };
  }
  return chars;
}

/** Back from one style per character to spans (plain stretches left out). */
function toSpans(chars) {
  const spans = [];
  let start = 0;
  for (let i = 1; i <= chars.length; i += 1) {
    if (i < chars.length && same(chars[i], chars[start])) continue;
    const style = clean(chars[start]);
    if (Object.keys(style).length) spans.push({ from: start, to: i, ...style });
    start = i;
  }
  return spans;
}

/** The spans with `patch` laid on characters from..to; a null value takes that style off. */
export function applyRun(spans, length, from, to, patch) {
  const chars = perChar(spans, length);
  for (let i = Math.max(0, from); i < Math.min(length, to); i += 1) {
    const next = { ...chars[i] };
    for (const [k, v] of Object.entries(patch)) {
      if (v) next[k] = v;
      else delete next[k];
    }
    chars[i] = next;
  }
  return toSpans(chars);
}

/** True when every character from..to has `key` (so Bold takes it off again, as in Excel). */
export function allRun(spans, length, from, to, key) {
  if (to <= from) return false;
  const chars = perChar(spans, length);
  for (let i = from; i < Math.min(length, to); i += 1) if (!chars[i][key]) return false;
  return true;
}

/**
 * What the characters from..to look like, on top of the cell's own style `base`: a key only when all of them share its
 * value. With nothing selected (from === to) it is the character before the caret, which typing goes on with.
 */
export function lookOf(spans, length, from, to, base = {}) {
  const chars = perChar(spans, length);
  const some = to > from ? chars.slice(from, to) : chars.slice(Math.max(0, from - 1), Math.max(1, from));
  const out = {};
  for (const k of RUN_KEYS) {
    if (k === 'link') continue;
    const first = some.length ? some[0][k] || base[k] : base[k];
    if (first && some.every((c) => (c[k] || base[k]) === first)) out[k] = first;
  }
  return out;
}

export const toggleRun = (spans, length, from, to, key) => applyRun(spans, length, from, to, { [key]: allRun(spans, length, from, to, key) ? null : true });

/**
 * The spans moved along when `before` became `after`: what is kept at the start and the end keeps its style, and
 * typed text takes the style of the character before it.
 */
export function rebaseRuns(spans, before, after) {
  if (!spans?.length || before === after) return spans || [];
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  const old = perChar(spans, before.length);
  const typed = after.length - start - end;
  const carry = start > 0 ? old[start - 1] : old[start] || {};
  const chars = [...old.slice(0, start), ...Array.from({ length: typed }, () => ({ ...carry })), ...old.slice(before.length - end)];
  return toSpans(chars);
}

/** The spans of a row's cell, when they still belong to its text. */
export function runsOf(row, columnId, text) {
  const saved = row?.runs?.[columnId];
  return saved && saved.text === String(text ?? '') && saved.spans?.length ? saved.spans : null;
}

/** The row with the cell's spans saved for `text` (or taken away when there are none). */
export function withRuns(row, columnId, text, spans) {
  const runs = { ...(row.runs || {}) };
  if (spans?.length) runs[columnId] = { text: String(text), spans };
  else delete runs[columnId];
  const next = { ...row, runs };
  if (!Object.keys(runs).length) delete next.runs;
  return next;
}

/** The text cut into pieces with their own style, for showing: [{ text, style }]. */
export function pieces(text, spans) {
  const str = String(text ?? '');
  if (!spans?.length) return [{ text: str, style: {} }];
  const chars = perChar(spans, str.length);
  const out = [];
  let start = 0;
  for (let i = 1; i <= str.length; i += 1) {
    if (i < str.length && same(chars[i], chars[start])) continue;
    out.push({ text: str.slice(start, i), style: clean(chars[start]) });
    start = i;
  }
  return out;
}
