/**
 * Finding words in the file viewer (Ctrl+F): the places in a piece of the page where the words are, as ranges,
 * shown with the browser's highlights. Text split over several boxes (as in a PDF) is still found.
 */

const SKIP = new Set(['STYLE', 'SCRIPT', 'NOSCRIPT', 'TEMPLATE']);

/** The text boxes under `root`, with where each starts in all its text put together. */
function textOf(root) {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeValue && !SKIP.has(n.parentNode?.nodeName) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const nodes = [];
  let text = '';
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    nodes.push({ node: n, start: text.length });
    text += n.nodeValue;
  }
  return { nodes, text };
}

/** Where in which box the character at `at` is. */
function pointAt(nodes, at) {
  let lo = 0;
  let hi = nodes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (nodes[mid].start <= at) lo = mid;
    else hi = mid - 1;
  }
  return { node: nodes[lo].node, offset: at - nodes[lo].start };
}

/** Ranges for every place the words are under `root`, in reading order; capitals don't matter. At most `max`. */
export function findRanges(root, query, max = 1000) {
  const words = query.trim().toLowerCase();
  if (!root || !words) return [];
  const { nodes, text } = textOf(root);
  const lower = text.toLowerCase();
  const out = [];
  for (let at = lower.indexOf(words); at >= 0 && out.length < max; at = lower.indexOf(words, at + words.length)) {
    const a = pointAt(nodes, at);
    const b = pointAt(nodes, at + words.length - 1);
    const range = root.ownerDocument.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset + 1);
    out.push(range);
  }
  return out;
}

/** True when the words are in the text: for sheets not on screen. */
export const hasWords = (text, query) => !!query.trim() && String(text).toLowerCase().includes(query.trim().toLowerCase());

/** Shows the ranges, the one at `current` more strongly. Does nothing where the browser can't. */
export function showFound(ranges, current) {
  // eslint-disable-next-line consistent-return
  const highlights = globalThis.CSS?.highlights;
  if (!highlights || typeof Highlight === 'undefined') return;
  if (!ranges.length) return clearFound();
  highlights.set('viewer-find', new Highlight(...ranges.filter((_, i) => i !== current)));
  if (ranges[current]) highlights.set('viewer-find-current', new Highlight(ranges[current]));
  else highlights.delete('viewer-find-current');
}

export function clearFound() {
  globalThis.CSS?.highlights?.delete('viewer-find');
  globalThis.CSS?.highlights?.delete('viewer-find-current');
}

/** Scrolls `box` so the range is in sight, a third of the way down. */
export function scrollToRange(box, range) {
  if (!box || !range) return;
  const r = range.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (r.top < b.top + 8 || r.bottom > b.bottom - 8) box.scrollTop += r.top - b.top - box.clientHeight / 3;
  if (r.left < b.left + 8 || r.right > b.right - 8) box.scrollLeft += r.left - b.left - box.clientWidth / 3;
}
