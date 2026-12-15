// Editing the words of a Word (.docx) file in place. Only the text changes: every paragraph keeps its style, each
// run its formatting, and pictures, tables, headers and the rest of the file stay exactly as they were.

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
export const TAB = ' '; // how the viewer draws a tab
const SKIP_TAGS = new Set(['STYLE', 'SCRIPT', 'TEMPLATE']);

/** What changed between two versions of a paragraph's text: the part replaced, or null when nothing did. */
export function textChange(before, after) {
  if (before === after) return null;
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  return { start, end: endBefore, insert: after.slice(start, endAfter) };
}

/** Text typed or pasted into a paragraph, as one line of plain text. */
export function oneLine(text) {
  return String(text ?? '')
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\t/g, TAB);
}

const isW = (node, name) => node.nodeType === 1 && node.namespaceURI === W && node.localName === name;

// The pieces of a paragraph that hold its text, in order: words, tabs, line breaks and symbols. Paragraphs inside it
// (in a text box) are their own.
function pieces(p) {
  const out = [];
  const walk = (node) => {
    for (const c of node.childNodes) {
      if (c.nodeType !== 1) continue;
      if (isW(c, 'p') || isW(c, 'pPr') || isW(c, 'rPr') || isW(c, 'del') || c.localName === 'Fallback') continue;
      if (c.localName === 'AlternateContent') {
        // The viewer shows the first choice; its text belongs to text boxes, which are their own paragraphs.
        continue;
      }
      const inRun = c.parentNode && isW(c.parentNode, 'r');
      if (inRun && isW(c, 't')) out.push({ node: c, kind: 't', text: c.textContent });
      else if (inRun && isW(c, 'tab')) out.push({ node: c, kind: 'tab', text: TAB });
      else if (inRun && (isW(c, 'br') || isW(c, 'cr'))) {
        const type = c.getAttributeNS(W, 'type');
        if (!type || type === 'textWrapping') out.push({ node: c, kind: 'br', text: '\n' });
      } else if (inRun && isW(c, 'sym')) {
        const code = parseInt(c.getAttributeNS(W, 'char') || '', 16);
        out.push({ node: c, kind: 'sym', text: Number.isFinite(code) ? String.fromCharCode(code) : '' });
      } else if (inRun && isW(c, 'noBreakHyphen')) {
        out.push({ node: c, kind: 'sym', text: '' });
      } else walk(c);
    }
  };
  walk(p);
  return out;
}

/** The text of a paragraph in a Word file, the way the viewer shows it. */
export function paragraphText(p) {
  return pieces(p)
    .map((x) => x.text)
    .join('');
}

/** The paragraphs of a Word file's body, in order. */
export function bodyParagraphs(xml) {
  const body = xml.getElementsByTagNameNS(W, 'body')[0];
  if (!body) return [];
  return [...body.getElementsByTagNameNS(W, 'p')].filter((p) => {
    for (let n = p.parentNode; n && n !== body; n = n.parentNode) if (n.localName === 'Fallback') return false;
    return true;
  });
}

function setText(t, text) {
  t.textContent = text;
  t.setAttributeNS(XML_NS, 'xml:space', 'preserve');
}

// A new run for typed words, with the formatting of the run next to them.
function newRun(doc, like, text) {
  const r = doc.createElementNS(W, 'w:r');
  const style = like && [...like.childNodes].find((c) => isW(c, 'rPr'));
  if (style) r.appendChild(style.cloneNode(true));
  const t = doc.createElementNS(W, 'w:t');
  setText(t, text);
  r.appendChild(t);
  return r;
}

/** Puts `change` (from textChange) into a paragraph of the file, keeping the formatting around it. */
export function applyChange(p, change) {
  const doc = p.ownerDocument;
  const list = pieces(p);
  let at = 0;
  for (const x of list) {
    x.start = at;
    at += x.text.length;
    x.end = at;
  }
  const { start, end, insert } = change;
  // The words that take the typing: the run just before the change, or else the one just after it.
  let host = list.find((x) => x.kind === 't' && x.start < start && start <= x.end) || list.find((x) => x.kind === 't' && x.start <= start && start < x.end);
  if (!host && start === 0) host = list.find((x) => x.kind === 't' && x.start === 0);
  if (!host) host = list.find((x) => x.kind === 't' && x.end === start);
  let inserted = !insert;
  if (host) {
    const t = host.text;
    const cutTo = Math.min(end, host.end);
    setText(host.node, t.slice(0, start - host.start) + insert + t.slice(Math.max(cutTo - host.start, start - host.start)));
    inserted = true;
  }
  for (const x of list) {
    if (x === host || x.end <= start || x.start >= end) continue;
    if (x.kind === 't') {
      const keep = x.text.slice(0, Math.max(0, start - x.start)) + x.text.slice(Math.max(0, end - x.start));
      setText(x.node, keep);
    } else if (x.start >= start && x.end <= end) {
      x.node.parentNode.removeChild(x.node);
    }
  }
  if (!inserted) {
    // Typed where no words were (an empty paragraph, or next to a tab): a run of its own beside its neighbour.
    const before = [...list].reverse().find((x) => x.end <= start);
    const after = list.find((x) => x.start >= end);
    const near = before || after;
    const nearRun = near?.node.parentNode;
    const run = newRun(doc, nearRun, insert);
    if (before) nearRun.parentNode.insertBefore(run, nearRun.nextSibling);
    else if (after) nearRun.parentNode.insertBefore(run, nearRun);
    else {
      const styleRun = [...p.getElementsByTagNameNS(W, 'r')][0];
      p.appendChild(styleRun ? newRun(doc, styleRun, insert) : run);
    }
  }
}

/** A new paragraph after `after`, styled like `like`, holding `text`. Returns it. */
export function addParagraph(after, like, text) {
  const doc = after.ownerDocument;
  const p = doc.createElementNS(W, 'w:p');
  const props = [...like.childNodes].find((c) => isW(c, 'pPr'));
  if (props) {
    const copy = props.cloneNode(true);
    // A section ends only once, where it did.
    [...copy.childNodes].filter((c) => isW(c, 'sectPr')).forEach((c) => copy.removeChild(c));
    p.appendChild(copy);
  }
  const firstRun = [...like.getElementsByTagNameNS(W, 'r')].pop();
  if (text) p.appendChild(newRun(doc, firstRun, text));
  after.parentNode.insertBefore(p, after.nextSibling);
  return p;
}

/** The text the viewer shows for a paragraph it drew, leaving out paragraphs inside it and what can't be edited. */
export function shownText(el) {
  let out = '';
  const walk = (node) => {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) out += c.data;
      else if (c.nodeType === 1) {
        if (c.tagName === 'BR') out += '\n';
        else if (SKIP_TAGS.has(c.tagName) || c.dataset?.para || c.getAttribute('contenteditable') === 'false') continue;
        else walk(c);
      }
    }
  };
  walk(el);
  return out;
}

/** The file again, with the changed words. */
export function writeXml(xml) {
  const text = new XMLSerializer().serializeToString(xml);
  return text.startsWith('<?xml') ? text : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n${text}`;
}
