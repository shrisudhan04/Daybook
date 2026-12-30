/**
 * Links in text: cells of a table, questions and answers of a meeting, notes.
 * A link is either saved on part of the text (a span or run with `link`), or simply an address written in the text
 * (https://… or www.…), which is shown as a link without saving anything.
 */
import { applyRun, rebaseRuns } from './textRuns';

const ADDRESS = /(?<![\w@./-])(?:https?:\/\/|www\.)[^\s<>"]+/gi;
const OPENS = /^(https?:\/\/|mailto:)/i;

/** The address to open, or null for anything but a web address or an email (never javascript: and the like). */
export function safeHref(href) {
  const value = String(href ?? '').trim();
  if (!OPENS.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'mailto:' || url.hostname ? value : null;
  } catch {
    return null;
  }
}

/** What someone typed as a link's address, made into one that opens: "onedesk.app" → https://onedesk.app. Null if it can't be. */
export function linkAddress(typed) {
  const value = String(typed ?? '').trim();
  if (!value || /\s/.test(value)) return null;
  if (OPENS.test(value)) return safeHref(value);
  if (/^[^@/:]+@[^@/:]+\.[^@/:]+$/.test(value)) return safeHref(`mailto:${value}`);
  if (/^[a-z][a-z\d+.-]*:(?!\d)/i.test(value)) return null; // another kind of address (ftp:, javascript:)
  const href = safeHref(`https://${value}`);
  return href && /^(localhost|.+\..+)$/i.test(new URL(href).hostname) ? href : null;
}

/** The addresses written in a text: [{ from, to, href }]. A full stop or bracket after one isn't part of it. */
export function findLinks(text) {
  const str = String(text ?? '');
  if (!/https?:\/\/|www\./i.test(str)) return [];
  const found = [];
  for (const m of str.matchAll(ADDRESS)) {
    let shown = m[0];
    for (;;) {
      const last = shown[shown.length - 1];
      const open = { ')': '(', ']': '[', '}': '{' }[last];
      const loose = open ? shown.split(open).length < shown.split(last).length : /[.,;:!?'’”*_]/.test(last);
      if (!loose) break;
      shown = shown.slice(0, -1);
    }
    const href = linkAddress(shown);
    if (href) found.push({ from: m.index, to: m.index + shown.length, href });
  }
  return found;
}

/** The address a text is, when it is nothing but one address; otherwise null. */
export function ownLink(text) {
  const [first] = findLinks(text);
  return first && first.from === 0 && first.to === text.length ? first.href : null;
}

/** Whether two addresses open the same page ("https://a.com" and "https://a.com/"). Two empty ones are the same too. */
export function sameHref(a, b) {
  const plain = (href) => {
    try {
      return new URL(href).href;
    } catch {
      return String(href || '');
    }
  };
  return plain(a) === plain(b);
}

/** The spans a cell needs for the one link Excel keeps on it: none when its text already is, or starts with, that address. */
export function linkSpans(text, href) {
  if (!text || !href || sameHref(findLinks(text)[0]?.href, href)) return null;
  return [{ from: 0, to: text.length, link: href }];
}

/** The spans to show: the saved ones, and the addresses in the text that have no saved link on them. */
export function linkedSpans(text, spans) {
  let all = spans || [];
  for (const l of findLinks(text)) {
    if (all.some((s) => s.link && s.from < l.to && s.to > l.from)) continue;
    all = applyRun(all, text.length, l.from, l.to, { link: l.href });
  }
  return all;
}

/** Every link of a text, in order, parts with their own style joined: [{ from, to, href }]. */
export function linksIn(text, spans) {
  const out = [];
  for (const s of linkedSpans(String(text ?? ''), spans)) {
    const href = safeHref(s.link);
    if (!href) continue;
    const last = out[out.length - 1];
    if (last && last.to === s.from && last.href === href) last.to = s.to;
    else out.push({ from: s.from, to: s.to, href });
  }
  return out;
}

/**
 * Puts a link on a piece of a text: `range` { from, to } becomes `shown`, linked to `href` (null takes the link off).
 * Gives the new { text, spans }.
 */
export function withLink(text, spans, range, shown, href) {
  const next = text.slice(0, range.from) + shown + text.slice(range.to);
  const to = range.from + shown.length;
  // An address that is its own text needs nothing saved: it keeps opening what it says, however it is edited.
  const plain = ownLink(shown) === href;
  return { text: next, spans: applyRun(rebaseRuns(spans || [], text, next), next.length, range.from, to, { link: plain ? null : href }) };
}

/**
 * The spans after typing: a link stays on its own words, and what is typed before, after or on a line under it is plain
 * text. `before` and `old` are the text and spans just before; `caret` is where the typing ended, when known.
 */
export function settleLinks(text, spans, before, old, caret) {
  const was = Array(before.length).fill(null);
  for (const s of old || []) if (s.link) was.fill(s.link, s.from, s.to);
  let from = 0;
  let end = 0; // how much of the end is as it was
  const typed = text.length - before.length;
  if (typed > 0 && caret >= typed && text.slice(0, caret - typed) + text.slice(caret) === before) {
    from = caret - typed;
    end = text.length - caret;
  } else {
    while (from < before.length && from < text.length && before[from] === text[from]) from += 1;
    while (end < before.length - from && end < text.length - from && before[before.length - 1 - end] === text[text.length - 1 - end]) end += 1;
  }
  const gone = was.slice(from, before.length - end);
  const left = was[from - 1] || null;
  const right = was[before.length - end] || null;
  // Typing inside a link, or over part of its words, changes the words it shows.
  const link = gone.length ? gone.every((l) => l && l === gone[0]) && [left, right].includes(gone[0]) && gone[0] : left === right && left;
  const now = [...was.slice(0, from), ...Array(text.length - from - end).fill(link || null), ...was.slice(before.length - end)];
  let next = applyRun(spans, text.length, 0, text.length, { link: null });
  for (let i = 0; i < now.length; ) {
    let to = i + 1;
    while (to < now.length && now[to] === now[i]) to += 1;
    if (now[i]) next = applyRun(next, text.length, i, to, { link: now[i] });
    i = to;
  }
  return next;
}

/**
 * What a new link goes on when no words are selected: the link or the word at the caret (nothing there: a new link is put
 * in at the caret); without a caret, the cell's first link or its first line. The rest of the cell stays as it is.
 */
export function linkPlace(text, spans, caret = null) {
  const links = linksIn(text, spans);
  if (caret === null) {
    if (links[0]) return { from: links[0].from, to: links[0].to };
    const from = text.length - text.trimStart().length;
    const line = text.slice(from).split('\n')[0].trimEnd();
    return { from, to: from + line.length };
  }
  const at = links.find((l) => l.from <= caret && l.to >= caret);
  if (at) return { from: at.from, to: at.to };
  return { from: caret - text.slice(0, caret).match(/\S*$/)[0].length, to: caret + text.slice(caret).match(/^\S*/)[0].length };
}
