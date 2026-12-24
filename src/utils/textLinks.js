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
 * After typing in a cell: what was typed straight after a link isn't part of it. `before` and `old` are the text and
 * spans the typing started from.
 */
export function settleLinks(text, spans, before, old) {
  let next = spans;
  const known = linksIn(before, (old || []).filter((s) => s.link)).map((l) => ({ ...l, text: before.slice(l.from, l.to) }));
  for (const l of linksIn(text, spans.filter((s) => s.link))) {
    const shown = text.slice(l.from, l.to);
    const was = known.find((k) => k.href === l.href && shown.length > k.text.length && shown.startsWith(k.text));
    if (was) next = applyRun(next, text.length, l.from + was.text.length, l.to, { link: null });
  }
  return next;
}
