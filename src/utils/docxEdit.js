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

// ---------------------------------------------------------------------------------------------------------------
// Formatting and pictures. Word is strict about the order of the settings inside a run or a paragraph, so each one
// is put where Word expects it.

export const NS = {
  w: W,
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
  rel: 'http://schemas.openxmlformats.org/package/2006/relationships',
  ct: 'http://schemas.openxmlformats.org/package/2006/content-types',
};

const RPR_ORDER = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'];
const PPR_ORDER = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange'];

/** Word's highlighter colours, by name. */
export const HIGHLIGHTS = {
  yellow: 'FFFF00',
  green: '00FF00',
  cyan: '00FFFF',
  magenta: 'FF00FF',
  blue: '0000FF',
  red: 'FF0000',
  darkBlue: '000080',
  darkCyan: '008080',
  darkGreen: '008000',
  darkMagenta: '800080',
  darkRed: '800000',
  darkYellow: '808000',
  darkGray: '808080',
  lightGray: 'C0C0C0',
  black: '000000',
  white: 'FFFFFF',
};

const child = (el, name) => [...el.childNodes].find((c) => isW(c, name));

// The settings element of a run or paragraph (rPr / pPr), made when missing.
function props(el, name) {
  let pr = child(el, name);
  if (!pr) {
    pr = el.ownerDocument.createElementNS(W, `w:${name}`);
    el.insertBefore(pr, el.firstChild);
  }
  return pr;
}

// Sets (or, with no attributes, takes away) one setting, in its place in the order.
function setting(pr, order, name, attrs) {
  [...pr.childNodes].filter((c) => isW(c, name)).forEach((c) => pr.removeChild(c));
  if (attrs === null || attrs === undefined) return null;
  const el = pr.ownerDocument.createElementNS(W, `w:${name}`);
  for (const [k, v] of Object.entries(attrs)) el.setAttributeNS(W, `w:${k}`, String(v));
  const at = order.indexOf(name);
  const before = [...pr.childNodes].find((c) => c.nodeType === 1 && c.namespaceURI === W && order.indexOf(c.localName) > at);
  pr.insertBefore(el, before || null);
  return el;
}

/**
 * Changes a run's formatting. `change` holds only what changed: b, i, u, s (true, false, or undefined to take the
 * run's own setting away), color and bg (hex like "C00000", or undefined), font (a name), size (points), va.
 */
export function formatRun(run, change) {
  const pr = props(run, 'rPr');
  const set = (name, attrs) => setting(pr, RPR_ORDER, name, attrs);
  const toggle = (names, on) => names.forEach((n) => set(n, on === undefined ? null : on ? {} : { val: 0 }));
  if ('b' in change) toggle(['b', 'bCs'], change.b);
  if ('i' in change) toggle(['i', 'iCs'], change.i);
  if ('s' in change) toggle(['strike'], change.s);
  if ('u' in change) set('u', change.u === undefined ? null : { val: change.u ? 'single' : 'none' });
  if ('color' in change) set('color', change.color ? { val: change.color } : null);
  if ('bg' in change) {
    const name = change.bg && Object.keys(HIGHLIGHTS).find((k) => HIGHLIGHTS[k] === change.bg.toUpperCase());
    set('highlight', name ? { val: name } : null);
    set('shd', change.bg && !name ? { val: 'clear', color: 'auto', fill: change.bg } : null);
  }
  if ('font' in change) set('rFonts', change.font ? { ascii: change.font, hAnsi: change.font, cs: change.font, eastAsia: change.font } : null);
  if ('size' in change) {
    const half = change.size ? Math.max(2, Math.round(change.size * 2)) : null;
    set('sz', half ? { val: half } : null);
    set('szCs', half ? { val: half } : null);
  }
  if ('va' in change) set('vertAlign', change.va ? { val: change.va === 'sub' ? 'subscript' : 'superscript' } : null);
  if ('box' in change) set('bdr', change.box ? { val: 'single', sz: 4, space: 0, color: change.box } : null);
  if ('rStyle' in change) set('rStyle', change.rStyle ? { val: change.rStyle } : null);
  if (!pr.childNodes.length) run.removeChild(pr);
}

/** Changes a paragraph's alignment ("left", "center", "right", "both"), style id, or list (numId, 0 for none). */
export function formatParagraph(p, change) {
  const pr = props(p, 'pPr');
  const set = (name, attrs) => setting(pr, PPR_ORDER, name, attrs);
  if ('align' in change) set('jc', change.align ? { val: change.align } : null);
  if ('style' in change) set('pStyle', change.style ? { val: change.style } : null);
  if ('list' in change) {
    [...pr.childNodes].filter((c) => isW(c, 'numPr')).forEach((c) => pr.removeChild(c));
    if (change.list) {
      const num = set('numPr', {});
      const lvl = pr.ownerDocument.createElementNS(W, 'w:ilvl');
      lvl.setAttributeNS(W, 'w:val', String(change.level || 0));
      const id = pr.ownerDocument.createElementNS(W, 'w:numId');
      id.setAttributeNS(W, 'w:val', String(change.list));
      num.append(lvl, id);
    }
  }
  if (!pr.childNodes.length) p.removeChild(pr);
}

/** The runs a paragraph shows, in order (not those of a text box inside it). */
export function paragraphRuns(p) {
  const out = [];
  const walk = (node) => {
    for (const c of node.childNodes) {
      if (c.nodeType !== 1 || isW(c, 'p') || c.localName === 'Fallback') continue;
      if (isW(c, 'r')) out.push(c);
      else walk(c);
    }
  };
  walk(p);
  return out;
}

/** The words of one run. */
export function runText(run) {
  return [...run.childNodes]
    .filter((c) => isW(c, 't'))
    .map((c) => c.textContent)
    .join('');
}

const PLAIN_PARTS = new Set(['pPr', 'r', 'hyperlink', 'bookmarkStart', 'bookmarkEnd', 'proofErr', 'permStart', 'permEnd']);
const PLAIN_RUN_PARTS = new Set(['rPr', 't', 'tab', 'br', 'cr', 'drawing', 'sym', 'noBreakHyphen', 'softHyphen', 'lastRenderedPageBreak']);

/** Whether a paragraph holds only words, tabs, links and pictures, so it can be written again from scratch. */
export function isPlain(p) {
  for (const c of p.childNodes) {
    if (c.nodeType !== 1) continue;
    if (c.namespaceURI !== W || !PLAIN_PARTS.has(c.localName)) return false;
    if (isW(c, 'hyperlink') && [...c.childNodes].some((r) => r.nodeType === 1 && !isW(r, 'r'))) return false;
  }
  return paragraphRuns(p).every((r) => [...r.childNodes].every((c) => c.nodeType !== 1 || (c.namespaceURI === W && PLAIN_RUN_PARTS.has(c.localName))));
}

/** A run with the formatting of `like` (or none) and no content yet. */
export function emptyRunLike(doc, like) {
  const r = doc.createElementNS(W, 'w:r');
  const pr = like && child(like, 'rPr');
  if (pr) r.appendChild(pr.cloneNode(true));
  return r;
}

/** Adds words to a run, as Word keeps them: text, tabs and line breaks. */
export function addText(run, text) {
  const doc = run.ownerDocument;
  const parts = String(text).split(/(\n| )/);
  for (const part of parts) {
    if (!part) continue;
    if (part === '\n') run.appendChild(doc.createElementNS(W, 'w:br'));
    else if (part === TAB) run.appendChild(doc.createElementNS(W, 'w:tab'));
    else {
      const t = doc.createElementNS(W, 'w:t');
      setText(t, part);
      run.appendChild(t);
    }
  }
}

/** Puts new runs in place of a paragraph's, keeping its settings and bookmarks. */
export function replaceRuns(p, nodes) {
  const keepStart = [];
  const keepEnd = [];
  for (const c of [...p.childNodes]) {
    if (isW(c, 'pPr')) continue;
    if (isW(c, 'bookmarkStart')) keepStart.push(c);
    else if (isW(c, 'bookmarkEnd')) keepEnd.push(c);
    p.removeChild(c);
  }
  p.append(...keepStart, ...nodes, ...keepEnd);
}

/** A new, empty paragraph after `after`, with the settings of `like`. */
export function newParagraph(after, like) {
  const doc = after.ownerDocument;
  const p = doc.createElementNS(W, 'w:p');
  const pr = like && child(like, 'pPr');
  if (pr) {
    const copy = pr.cloneNode(true);
    [...copy.childNodes].filter((c) => isW(c, 'sectPr')).forEach((c) => copy.removeChild(c));
    p.appendChild(copy);
  }
  after.parentNode.insertBefore(p, after.nextSibling);
  return p;
}

/** Takes a paragraph out, or only empties it where Word needs one to stay (the last in a table cell, a section end). */
export function removeParagraph(p) {
  const pr = child(p, 'pPr');
  const lastInCell = isW(p.parentNode, 'tc') && [...p.parentNode.childNodes].filter((c) => isW(c, 'p')).length < 2;
  if (lastInCell || (pr && child(pr, 'sectPr'))) {
    replaceRuns(p, []);
    return;
  }
  p.parentNode.removeChild(p);
}

const EMU = 9525; // per CSS pixel

/** Sets a picture's size (CSS pixels) and crop (fractions taken off each side) in its run. */
export function sizePicture(run, { w, h, crop }) {
  const cx = String(Math.max(1, Math.round(w * EMU)));
  const cy = String(Math.max(1, Math.round(h * EMU)));
  for (const ext of run.getElementsByTagNameNS(NS.wp, 'extent')) {
    ext.setAttribute('cx', cx);
    ext.setAttribute('cy', cy);
  }
  for (const xfrm of run.getElementsByTagNameNS(NS.a, 'xfrm')) {
    const ext = [...xfrm.childNodes].find((c) => c.localName === 'ext');
    if (ext) {
      ext.setAttribute('cx', cx);
      ext.setAttribute('cy', cy);
    }
  }
  for (const fill of run.getElementsByTagNameNS(NS.pic, 'blipFill')) {
    [...fill.childNodes].filter((c) => c.localName === 'srcRect').forEach((c) => fill.removeChild(c));
    const [l, t, r, b] = crop || [0, 0, 0, 0];
    if (l || t || r || b) {
      const rect = run.ownerDocument.createElementNS(NS.a, 'a:srcRect');
      const pct = (x) => String(Math.round(x * 100000));
      if (l) rect.setAttribute('l', pct(l));
      if (t) rect.setAttribute('t', pct(t));
      if (r) rect.setAttribute('r', pct(r));
      if (b) rect.setAttribute('b', pct(b));
      const blip = [...fill.childNodes].find((c) => c.localName === 'blip');
      fill.insertBefore(rect, blip ? blip.nextSibling : fill.firstChild);
    }
  }
}

/** A picture's size (CSS pixels) and crop, as the file has them. */
export function pictureOf(run) {
  const ext = run.getElementsByTagNameNS(NS.wp, 'extent')[0];
  const rect = run.getElementsByTagNameNS(NS.a, 'srcRect')[0];
  const f = (n) => (rect && rect.getAttribute(n) ? Number(rect.getAttribute(n)) / 100000 : 0);
  return {
    w: ext ? Number(ext.getAttribute('cx')) / EMU : 0,
    h: ext ? Number(ext.getAttribute('cy')) / EMU : 0,
    crop: [f('l'), f('t'), f('r'), f('b')],
    inline: !!run.getElementsByTagNameNS(NS.wp, 'inline')[0],
  };
}

/** A run holding a new picture, already added to the file as `rId`. */
export function pictureRun(doc, { rId, id, name, w, h, crop }) {
  const xml = `<w:r xmlns:w="${W}"><w:drawing><wp:inline xmlns:wp="${NS.wp}" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="1" cy="1"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="Picture ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${NS.a}" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="${NS.a}"><a:graphicData uri="${NS.pic}"><pic:pic xmlns:pic="${NS.pic}"><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="${NS.r}" r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1" cy="1"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  const run = doc.importNode(new DOMParser().parseFromString(xml, 'application/xml').documentElement, true);
  sizePicture(run, { w, h, crop });
  return run;
}

/** The next free picture number in a document. */
export function nextPictureId(xml) {
  let max = 0;
  for (const el of xml.getElementsByTagNameNS(NS.wp, 'docPr')) max = Math.max(max, Number(el.getAttribute('id')) || 0);
  return max + 1;
}

/** Adds a relationship to a .rels file; returns its id. */
export function addRelationship(rels, type, target) {
  const root = rels.documentElement;
  const ids = new Set([...root.getElementsByTagNameNS(NS.rel, 'Relationship')].map((r) => r.getAttribute('Id')));
  let n = ids.size + 1;
  while (ids.has(`rId${n}`)) n += 1;
  const rel = rels.createElementNS(NS.rel, 'Relationship');
  rel.setAttribute('Id', `rId${n}`);
  rel.setAttribute('Type', type);
  rel.setAttribute('Target', target);
  root.appendChild(rel);
  return `rId${n}`;
}

/** Makes sure [Content_Types].xml knows a file ending, or a part. */
export function addContentType(types, { ext, part, type }) {
  const root = types.documentElement;
  if (ext) {
    const has = [...root.getElementsByTagNameNS(NS.ct, 'Default')].some((d) => (d.getAttribute('Extension') || '').toLowerCase() === ext);
    if (has) return;
    const d = types.createElementNS(NS.ct, 'Default');
    d.setAttribute('Extension', ext);
    d.setAttribute('ContentType', type);
    root.insertBefore(d, root.firstChild);
  } else if (part) {
    const has = [...root.getElementsByTagNameNS(NS.ct, 'Override')].some((d) => d.getAttribute('PartName') === part);
    if (has) return;
    const o = types.createElementNS(NS.ct, 'Override');
    o.setAttribute('PartName', part);
    o.setAttribute('ContentType', type);
    root.appendChild(o);
  }
}

/** Adds a bullet list and a numbered list to numbering.xml (made when missing); returns their numIds. */
export function addLists(numbering) {
  const root = numbering.documentElement;
  const abstracts = [...root.getElementsByTagNameNS(W, 'abstractNum')];
  const nums = [...root.getElementsByTagNameNS(W, 'num')];
  let aid = Math.max(-1, ...abstracts.map((a) => Number(a.getAttributeNS(W, 'abstractNumId')) || 0)) + 1;
  let nid = Math.max(0, ...nums.map((n) => Number(n.getAttributeNS(W, 'numId')) || 0)) + 1;
  const make = (kind) => {
    const levels = Array.from({ length: 9 }, (_, i) => {
      const text = kind === 'bullet' ? ['•', 'o', '▪'][i % 3] : `%${i + 1}.`;
      const fmt = kind === 'bullet' ? 'bullet' : ['decimal', 'lowerLetter', 'lowerRoman'][i % 3];
      return `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
    }).join('');
    const abs = numbering.importNode(
      new DOMParser().parseFromString(`<w:abstractNum xmlns:w="${W}" w:abstractNumId="${aid}"><w:multiLevelType w:val="hybridMultilevel"/>${levels}</w:abstractNum>`, 'application/xml').documentElement,
      true,
    );
    const num = numbering.importNode(new DOMParser().parseFromString(`<w:num xmlns:w="${W}" w:numId="${nid}"><w:abstractNumId w:val="${aid}"/></w:num>`, 'application/xml').documentElement, true);
    const firstNum = root.getElementsByTagNameNS(W, 'num')[0];
    root.insertBefore(abs, firstNum || null);
    root.appendChild(num);
    aid += 1;
    nid += 1;
    return nid - 1;
  };
  return { bullet: make('bullet'), number: make('number') };
}

/** The paragraph styles a document has, by id and name, as Word lists them. */
export function paragraphStyles(styles) {
  if (!styles) return [];
  return [...styles.getElementsByTagNameNS(W, 'style')]
    .filter((s) => s.getAttributeNS(W, 'type') === 'paragraph')
    .filter((s) => !child(s, 'semiHidden') || child(s, 'unhideWhenUsed'))
    .map((s) => ({ id: s.getAttributeNS(W, 'styleId'), name: child(s, 'name')?.getAttributeNS(W, 'val') || s.getAttributeNS(W, 'styleId') }))
    .filter((s) => s.id);
}

export const EMPTY_NUMBERING = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:numbering xmlns:w="${W}"></w:numbering>`;

/** A new, empty paragraph at the start of a body or table cell (after the cell's settings). */
export function newParagraphAt(container, like) {
  const doc = container.ownerDocument;
  const p = doc.createElementNS(W, 'w:p');
  const pr = like && child(like, 'pPr');
  if (pr) {
    const copy = pr.cloneNode(true);
    [...copy.childNodes].filter((c) => isW(c, 'sectPr')).forEach((c) => copy.removeChild(c));
    p.appendChild(copy);
  }
  const first = [...container.childNodes].find((c) => c.nodeType === 1 && !isW(c, 'tcPr'));
  container.insertBefore(p, first || null);
  return p;
}

/** The style ids a document has, of one kind ("paragraph", "character", "table"). */
export function styleIds(styles, type) {
  if (!styles) return new Set();
  return new Set([...styles.getElementsByTagNameNS(W, 'style')].filter((s) => s.getAttributeNS(W, 'type') === type).map((s) => s.getAttributeNS(W, 'styleId')));
}

/** The width text can take on a page, in twentieths of a point. */
export function textWidth(xml) {
  const sect = [...xml.getElementsByTagNameNS(W, 'sectPr')].pop();
  const size = sect && child(sect, 'pgSz');
  const mar = sect && child(sect, 'pgMar');
  const n = (el, a) => Number(el?.getAttributeNS(W, a)) || 0;
  const w = n(size, 'w') - n(mar, 'left') - n(mar, 'right');
  return w > 1000 ? w : 9026;
}

const make = (doc, name, attrs = {}, kids = []) => {
  const el = doc.createElementNS(W, `w:${name}`);
  for (const [k, v] of Object.entries(attrs)) el.setAttributeNS(W, `w:${k}`, String(v));
  kids.forEach((k) => el.appendChild(k));
  return el;
};

/** A new table with the given rows and columns, its cells empty (paragraphs are added after). */
export function newTable(doc, rows, cols, { width, gridStyle }) {
  const col = Math.floor(width / cols);
  const pr = make(doc, 'tblPr');
  if (gridStyle) pr.appendChild(make(doc, 'tblStyle', { val: gridStyle }));
  pr.appendChild(make(doc, 'tblW', { w: 0, type: 'auto' }));
  if (!gridStyle) {
    const b = (n) => make(doc, n, { val: 'single', sz: 4, space: 0, color: 'auto' });
    pr.appendChild(make(doc, 'tblBorders', {}, ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b)));
  }
  pr.appendChild(make(doc, 'tblLook', { val: '04A0', firstRow: 1, lastRow: 0, firstColumn: 1, lastColumn: 0, noHBand: 0, noVBand: 1 }));
  const grid = make(doc, 'tblGrid', {}, Array.from({ length: cols }, () => make(doc, 'gridCol', { w: col })));
  const tbl = make(doc, 'tbl', {}, [pr, grid]);
  const cells = [];
  for (let r = 0; r < rows; r += 1) {
    const row = [];
    const tr = make(doc, 'tr');
    for (let c = 0; c < cols; c += 1) {
      const tc = make(doc, 'tc', {}, [make(doc, 'tcPr', {}, [make(doc, 'tcW', { w: col, type: 'dxa' })])]);
      tr.appendChild(tc);
      row.push(tc);
    }
    tbl.appendChild(tr);
    cells.push(row);
  }
  return { tbl, cells };
}

/** A new row or cell shaped like `like`, with no content. */
export function emptyLike(like) {
  const el = like.cloneNode(false);
  for (const c of like.childNodes) {
    if (isW(c, 'trPr') || isW(c, 'tblPrEx')) el.appendChild(c.cloneNode(true));
    if (isW(c, 'tcPr')) {
      const pr = c.cloneNode(true);
      [...pr.childNodes].filter((x) => isW(x, 'vMerge') || isW(x, 'gridSpan') || isW(x, 'hMerge')).forEach((x) => pr.removeChild(x));
      el.appendChild(pr);
    }
  }
  return el;
}

/** Whether a table's rows and cells are plain enough to be rebuilt (no rows or cells wrapped in other things). */
export function plainTable(tbl) {
  const ok = (el, allowed) => [...el.childNodes].every((c) => c.nodeType !== 1 || (c.namespaceURI === W && allowed.includes(c.localName)));
  return ok(tbl, ['tblPr', 'tblGrid', 'tr']) && [...tbl.childNodes].filter((c) => isW(c, 'tr')).every((tr) => ok(tr, ['trPr', 'tblPrEx', 'tc']));
}

/** Puts a table's rows (each with its cells) in the given order, and fits the columns to the old width. */
export function rebuildTable(tbl, rows) {
  const keep = (el, names) => [...el.childNodes].filter((c) => c.nodeType === 1 && names.includes(c.localName));
  for (const c of [...tbl.childNodes]) if (isW(c, 'tr')) tbl.removeChild(c);
  for (const { tr, cells } of rows) {
    const head = keep(tr, ['trPr', 'tblPrEx']);
    [...tr.childNodes].forEach((c) => tr.removeChild(c));
    tr.append(...head, ...cells);
    tbl.appendChild(tr);
  }
  const grid = child(tbl, 'tblGrid');
  if (!grid) return;
  const old = [...grid.childNodes].filter((c) => isW(c, 'gridCol')).map((g) => Number(g.getAttributeNS(W, 'w')) || 0);
  const total = old.reduce((a, b) => a + b, 0) || 9026;
  const span = (tc) => Number(child(child(tc, 'tcPr') || tc, 'gridSpan')?.getAttributeNS(W, 'val')) || 1;
  const widthOf = (tc) => {
    const w = child(child(tc, 'tcPr') || tc, 'tcW');
    return w && w.getAttributeNS(W, 'type') === 'dxa' ? Number(w.getAttributeNS(W, 'w')) || 0 : 0;
  };
  const count = Math.max(1, ...rows.map((r) => r.cells.reduce((a, tc) => a + span(tc), 0)));
  if (count === old.length) return;
  // Each column's width from the first row (or an even share), then all scaled to the table's old width.
  const widths = Array(count).fill(0);
  let at = 0;
  for (const tc of rows[0]?.cells || []) {
    const s = span(tc);
    for (let i = 0; i < s && at + i < count; i += 1) widths[at + i] = widthOf(tc) / s;
    at += s;
  }
  const even = total / count;
  for (let i = 0; i < count; i += 1) if (!widths[i]) widths[i] = old[i] || even;
  const sum = widths.reduce((a, b) => a + b, 0);
  const fit = widths.map((w) => Math.max(200, Math.round((w * total) / sum)));
  [...grid.childNodes].forEach((c) => grid.removeChild(c));
  fit.forEach((w) => grid.appendChild(make(grid.ownerDocument, 'gridCol', { w })));
  for (const { cells } of rows) {
    let c = 0;
    for (const tc of cells) {
      const s = span(tc);
      const w = child(child(tc, 'tcPr') || tc, 'tcW');
      if (w && w.getAttributeNS(W, 'type') === 'dxa') w.setAttributeNS(W, 'w:w', String(fit.slice(c, c + s).reduce((a, b) => a + b, 0)));
      c += s;
    }
  }
}

/** Every cell must end with a paragraph, or Word won't open the file. */
export function fillCell(tc) {
  if (![...tc.childNodes].some((c) => isW(c, 'p'))) tc.appendChild(make(tc.ownerDocument, 'p'));
  const last = [...tc.childNodes].filter((c) => c.nodeType === 1).pop();
  if (!isW(last, 'p')) tc.appendChild(make(tc.ownerDocument, 'p'));
}

/** A link around runs: to a web address (through `rId`) or to a place in the document (`anchor`). */
export function newLink(doc, { rId, anchor }) {
  const el = doc.createElementNS(W, 'w:hyperlink');
  if (rId) el.setAttributeNS(NS.r, 'r:id', rId);
  if (anchor) el.setAttributeNS(W, 'w:anchor', anchor);
  el.setAttributeNS(W, 'w:history', '1');
  return el;
}

export const commentMark = (doc, kind, id) => make(doc, kind, { id });
export function commentRefRun(doc, id, style) {
  const r = make(doc, 'r');
  if (style) r.appendChild(make(doc, 'rPr', {}, [make(doc, 'rStyle', { val: style })]));
  r.appendChild(make(doc, 'commentReference', { id }));
  return r;
}

export const EMPTY_COMMENTS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<w:comments xmlns:w="${W}"></w:comments>`;

/** The comments of a document, with the words each is about. */
export function readComments(comments, xml) {
  if (!comments) return [];
  const quotes = new Map();
  const where = new Map();
  const open = new Set();
  const walk = (node) => {
    for (const c of node.childNodes) {
      if (c.nodeType !== 1) continue;
      if (isW(c, 'commentRangeStart')) {
        const id = c.getAttributeNS(W, 'id');
        open.add(id);
        if (!where.has(id)) where.set(id, c);
      } else if (isW(c, 'commentRangeEnd')) open.delete(c.getAttributeNS(W, 'id'));
      else if (isW(c, 't')) open.forEach((id) => quotes.set(id, (quotes.get(id) || '') + c.textContent));
      else walk(c);
    }
  };
  walk(xml.documentElement);
  return [...comments.getElementsByTagNameNS(W, 'comment')].map((c) => {
    const id = c.getAttributeNS(W, 'id');
    let p = where.get(id);
    while (p && !isW(p, 'p')) p = p.parentNode;
    if (!p) {
      const ref = [...xml.getElementsByTagNameNS(W, 'commentReference')].find((r) => r.getAttributeNS(W, 'id') === id);
      p = ref;
      while (p && !isW(p, 'p')) p = p.parentNode;
    }
    return {
      id,
      author: c.getAttributeNS(W, 'author') || '',
      date: c.getAttributeNS(W, 'date') || '',
      text: [...c.getElementsByTagNameNS(W, 'p')].map((x) => [...x.getElementsByTagNameNS(W, 't')].map((t) => t.textContent).join('')).join('\n'),
      quote: quotes.get(id) || '',
      p: p || null,
    };
  });
}

/** Adds a comment to comments.xml. */
export function addComment(comments, { id, author, initials, date, text }) {
  const doc = comments;
  const c = make(doc, 'comment', { id, author, date, initials });
  for (const line of String(text).split('\n')) {
    const r = make(doc, 'r');
    const t = make(doc, 't');
    setText(t, line);
    r.appendChild(t);
    c.appendChild(make(doc, 'p', {}, [r]));
  }
  doc.documentElement.appendChild(c);
}

const attrLocal = (el, name) => [...el.attributes].find((a) => a.localName === name)?.value;

/** Takes a comment out of the document and of every comments part; returns the paragraph ids it used. */
export function removeComment(xml, comments, id) {
  for (const name of ['commentRangeStart', 'commentRangeEnd', 'commentReference']) {
    for (const el of [...xml.getElementsByTagNameNS(W, name)]) {
      if (el.getAttributeNS(W, 'id') !== String(id)) continue;
      const run = el.parentNode;
      run.removeChild(el);
      if (isW(run, 'r') && ![...run.childNodes].some((c) => c.nodeType === 1 && !isW(c, 'rPr'))) run.parentNode.removeChild(run);
    }
  }
  const ids = new Set();
  if (comments) {
    for (const c of [...comments.getElementsByTagNameNS(W, 'comment')]) {
      if (c.getAttributeNS(W, 'id') !== String(id)) continue;
      for (const p of c.getElementsByTagNameNS(W, 'p')) {
        const pid = attrLocal(p, 'paraId');
        if (pid) ids.add(pid);
      }
      c.parentNode.removeChild(c);
    }
  }
  return ids;
}

/** Takes out the entries of the newer comment parts (replies, ids) that belonged to removed comments. */
export function pruneCommentParts({ extended, ids, extensible }, paraIds) {
  const durable = new Set();
  const drop = (doc, name, key, set, collect) => {
    if (!doc) return;
    for (const el of [...doc.getElementsByTagName('*')].filter((e) => e.localName === name)) {
      if (!set.has(attrLocal(el, key))) continue;
      if (collect) durable.add(attrLocal(el, 'durableId'));
      el.parentNode.removeChild(el);
    }
  };
  drop(extended, 'commentEx', 'paraId', paraIds);
  drop(ids, 'commentId', 'paraId', paraIds, true);
  drop(extensible, 'commentExtensible', 'durableId', durable);
}
