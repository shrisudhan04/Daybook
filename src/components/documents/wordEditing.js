// Editing a Word file drawn by docx-preview, and writing the changes back into the same file. Every paragraph and
// run drawn carries its number (data-para, data-run), so what is typed, formatted or moved can be put back in the
// right place: untouched paragraphs stay exactly as they were, changed ones keep each run's own formatting and get
// only what was changed.

const TAB = ' ';
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const REL_IMAGE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const REL_NUMBERING = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering';
const NUMBERING_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml';
const REL_LINK = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink';
const REL_COMMENTS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments';
const COMMENTS_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml';
const IMAGE_TYPES = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif' };

let paint2d = null;
/** A CSS colour as Word's hex ("C00000"), or undefined for none. */
export function hexOf(css) {
  if (!css || css === 'transparent' || css === 'inherit' || css === 'initial') return undefined;
  if (typeof document === 'undefined') return undefined;
  paint2d = paint2d || document.createElement('canvas').getContext('2d');
  paint2d.fillStyle = '#000';
  paint2d.fillStyle = css;
  const v = paint2d.fillStyle;
  if (v.startsWith('#')) return v.slice(1).toUpperCase();
  const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(v);
  if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return undefined;
  return [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Points from a CSS font size ("11pt", "14.67px"), or undefined. */
export function pointsOf(css) {
  const m = /^([\d.]+)(pt|px)$/.exec(String(css || '').trim());
  if (!m) return undefined;
  const v = m[2] === 'pt' ? Number(m[1]) : Number(m[1]) * 0.75;
  return Math.round(v * 2) / 2;
}

/**
 * The formatting given to a piece of text by the elements around it, up to its paragraph: only what is written on
 * them (inline styles and tags), so it compares the same before and after editing, whatever the zoom.
 */
export function formatOf(node, stop) {
  const f = {};
  const put = (k, v) => {
    if (!(k in f) && v !== undefined) f[k] = v;
  };
  for (let el = node.nodeType === 3 ? node.parentElement : node; el && el !== stop; el = el.parentElement) {
    const tag = el.tagName;
    if (tag === 'B' || tag === 'STRONG') put('b', true);
    if (tag === 'I' || tag === 'EM') put('i', true);
    if (tag === 'U') put('u', true);
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') put('s', true);
    if (tag === 'SUP') put('va', 'super');
    if (tag === 'SUB') put('va', 'sub');
    if (tag === 'FONT') {
      if (el.getAttribute('color')) put('color', hexOf(el.getAttribute('color')));
      if (el.getAttribute('face')) put('font', el.getAttribute('face').split(',')[0].replace(/["']/g, '').trim());
    }
    if (el.dataset?.label) put('box', el.dataset.label);
    const s = el.style;
    if (!s) continue;
    if (s.fontWeight) put('b', /bold|[6-9]00/.test(s.fontWeight));
    if (s.fontStyle) put('i', s.fontStyle === 'italic' || s.fontStyle === 'oblique');
    const deco = s.textDecorationLine || s.textDecoration;
    if (deco) {
      if (deco.includes('underline')) put('u', true);
      if (deco.includes('line-through')) put('s', true);
      if (deco.includes('none')) {
        put('u', false);
        put('s', false);
      }
    }
    if (s.color) put('color', hexOf(s.color));
    if (s.backgroundColor) {
      const bg = hexOf(s.backgroundColor);
      if (bg) put('bg', bg);
      else if (!('bg' in f)) f.bg = undefined;
    }
    if (s.fontFamily) put('font', s.fontFamily.split(',')[0].replace(/["']/g, '').trim());
    if (s.fontSize) put('size', pointsOf(s.fontSize));
    if (s.verticalAlign === 'super' || s.verticalAlign === 'sub') put('va', s.verticalAlign);
  }
  return f;
}

const PROPS = ['b', 'i', 'u', 's', 'color', 'bg', 'font', 'size', 'va', 'box'];
const sameFormat = (a = {}, b = {}) => PROPS.every((k) => a[k] === b[k]);
function changed(before = {}, now = {}) {
  const out = {};
  for (const k of PROPS) if (before[k] !== now[k]) out[k] = now[k];
  return out;
}

/** Draws a picture at its size and crop (data-w, data-h, data-crop on its box). */
export function paintPicture(box) {
  const img = box.querySelector('img');
  const w = Number(box.dataset.w);
  const h = Number(box.dataset.h);
  if (!img || !w || !h) return;
  const [l, t, r, b] = (box.dataset.crop || '0,0,0,0').split(',').map(Number);
  const fullW = w / Math.max(0.05, 1 - l - r);
  const fullH = h / Math.max(0.05, 1 - t - b);
  Object.assign(box.style, { display: 'inline-block', position: 'relative', overflow: 'hidden', width: `${w}px`, height: `${h}px`, verticalAlign: 'bottom' });
  Object.assign(img.style, {
    position: 'absolute',
    left: `${-l * fullW}px`,
    top: `${-t * fullH}px`,
    width: `${fullW}px`,
    height: `${fullH}px`,
    maxWidth: 'none',
    transform: 'none',
    clipPath: 'none',
  });
}

/**
 * Starts editing the drawn file in `node`. `meta` is what was numbered while drawing it: the runs of each paragraph
 * and their words. Returns the controller: save() gives the changed file; images holds pictures added while editing.
 */
/** The rows of a drawn table and their cells, leaving out the blank cells drawn for a row's indent. */
function cellsOf(tr) {
  return [...tr.cells].filter((td) => !td.dataset.ph);
}

/**
 * Starts editing the drawn file in `node`. `meta` is what was numbered while drawing it: the runs of each paragraph
 * and their words. Returns the controller: save() gives the changed file.
 */
export async function startEditing({ node, blob, meta }) {
  const [{ default: JSZip }, X] = await Promise.all([import('jszip'), import('../../utils/docxEdit')]);
  const zip = await JSZip.loadAsync(blob);
  const read = async (name) => {
    const f = zip.file(name);
    return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null;
  };
  const xml = await read('word/document.xml');
  const stylesXml = await read('word/styles.xml');
  let commentsXml = await read('word/comments.xml');
  const paras = X.bodyParagraphs(xml);
  const texts = paras.map(X.paragraphText);
  const outside = (el) => !!el.closest('header, footer');
  const pieces = (n) => [...node.querySelectorAll(`[data-para="${n}"]`)].filter((el) => !outside(el));
  const xmlBody = xml.getElementsByTagNameNS(X.NS.w, 'body')[0];
  const isW = (el, name) => el && el.nodeType === 1 && el.namespaceURI === X.NS.w && el.localName === name;
  const up = (el, name) => {
    let e = el;
    while (e && !isW(e, name)) e = e.parentNode;
    return e;
  };

  // Which drawn paragraph is which paragraph of the file, and which drawn run is which run.
  const links = new Map(); // n -> { p, text, plain, runs }
  const runXml = new Map(); // run number -> its w:r
  const runPara = new Map(); // run number -> paragraph number
  const paraOfXml = new Map(); // w:p -> n
  let j = 0;
  for (let n = 0; n < meta.runsOf.length; n += 1) {
    const els = pieces(n);
    if (!els.length) continue;
    const shown = els.map(X.shownText).join('');
    for (let k = j; k < Math.min(paras.length, j + 25); k += 1) {
      if (texts[k] !== shown) continue;
      const p = paras[k];
      const xr = X.paragraphRuns(p);
      const ks = meta.runsOf[n] || [];
      const runsMatch = xr.length === ks.length && ks.every((rk, i) => meta.runText[rk] === X.runText(xr[i]));
      if (runsMatch) {
        ks.forEach((rk, i) => {
          runXml.set(rk, xr[i]);
          runPara.set(rk, n);
        });
      }
      links.set(n, { p, text: shown, plain: runsMatch && X.isPlain(p), runs: runsMatch ? ks : [] });
      paraOfXml.set(p, n);
      j = k + 1;
      break;
    }
  }

  // How everything looked before editing, to tell what changed.
  const before = new Map(); // run number -> format
  for (const span of node.querySelectorAll('[data-run]')) {
    const k = Number(span.dataset.run);
    if (before.has(k) || outside(span)) continue;
    const p = span.closest('[data-para]');
    const first = document.createTreeWalker(span, NodeFilter.SHOW_TEXT).nextNode() || span;
    before.set(k, formatOf(first, p));
  }
  const alignBefore = new Map();
  for (const n of links.keys()) alignBefore.set(n, pieces(n)[0]?.style.textAlign || '');

  // Links: each drawn one knows the link of the file it came from, and where it went.
  const linkOf = new WeakMap();
  for (const a of node.querySelectorAll('a')) {
    if (outside(a)) continue;
    a.dataset.orig = a.getAttribute('href') || '';
    const k = a.querySelector('[data-run]')?.dataset.run;
    const xr = k != null ? runXml.get(Number(k)) : null;
    if (xr && isW(xr.parentNode, 'hyperlink')) linkOf.set(a, xr.parentNode);
  }

  // Pictures: each knows its run, size and crop; those in paragraphs that can be written again can be moved.
  for (const span of node.querySelectorAll('[data-run]')) {
    const k = Number(span.dataset.run);
    const xr = runXml.get(k);
    span.querySelectorAll('img').forEach((img) => {
      const box = img.parentElement === span ? null : img.parentElement;
      if (!box || box.dataset.drawing) return;
      box.dataset.drawing = String(k);
      box.setAttribute('contenteditable', 'false');
      img.draggable = false;
      if (!xr) return;
      const pic = X.pictureOf(xr);
      if (pic.inline && pic.w && pic.h) {
        box.dataset.w = String(pic.w);
        box.dataset.h = String(pic.h);
        box.dataset.crop = pic.crop.join(',');
        if (links.get(runPara.get(k))?.plain) box.dataset.movable = '1';
      } else box.dataset.anchor = '1';
    });
  }

  // Tables: each drawn one knows its table of the file, row by row and cell by cell, when they line up.
  const tblOf = new Map(); // drawn table -> w:tbl
  const contOf = new WeakMap(); // the rest of a table carried onto the next page -> its w:tbl
  const trOf = new WeakMap();
  const tcOf = new WeakMap();
  for (const table of node.querySelectorAll('article table')) {
    if (outside(table)) continue;
    const ps = [...table.querySelectorAll('[data-para]')].filter((p) => p.closest('table') === table);
    const xp = ps.map((p) => links.get(Number(p.dataset.para))?.p).find(Boolean);
    const tbl = xp && up(xp, 'tbl');
    if (!tbl || [...tblOf.values()].includes(tbl)) {
      if (tbl) {
        table.dataset.cont = '1';
        contOf.set(table, tbl);
      }
      table.dataset.locked = '1';
      continue;
    }
    tblOf.set(table, tbl);
    const trs = [...tbl.childNodes].filter((c) => isW(c, 'tr'));
    const rows = [...table.rows];
    let fits = X.plainTable(tbl) && trs.length === rows.length;
    rows.forEach((tr, r) => {
      const xtr = trs[r];
      if (!xtr) return;
      const pr = [...xtr.childNodes].find((c) => isW(c, 'trPr'));
      const grid = (name) => Number([...(pr?.childNodes || [])].find((c) => isW(c, name))?.getAttributeNS(X.NS.w, 'val')) || 0;
      const tds = [...tr.cells];
      if (grid('gridBefore')) tds[0].dataset.ph = '1';
      if (grid('gridAfter')) tds[tds.length - 1].dataset.ph = '1';
      const tcs = [...xtr.childNodes].filter((c) => isW(c, 'tc'));
      const cells = cellsOf(tr);
      if (cells.length !== tcs.length) fits = false;
      trOf.set(tr, xtr);
      cells.forEach((td, c) => tcs[c] && tcOf.set(td, tcs[c]));
    });
    if (!fits) table.dataset.locked = '1';
  }

  // Where typing can go: each page, and each table cell (a table itself can't be broken by a selection).
  const hosts = [];
  node.querySelectorAll('article').forEach((a) => {
    if (outside(a)) return;
    a.setAttribute('contenteditable', 'true');
    hosts.push(a);
  });
  node.querySelectorAll('article table').forEach((t) => t.setAttribute('contenteditable', 'false'));
  node.querySelectorAll('article td, article th').forEach((c) => {
    if (c.dataset.ph) return;
    c.setAttribute('contenteditable', 'true');
    hosts.push(c);
  });
  node.querySelectorAll('article [data-para]').forEach((p) => {
    if (!links.has(Number(p.dataset.para))) p.setAttribute('contenteditable', 'false');
  });
  node.classList.add('is-editing');

  const images = new Map(); // id -> { blob, ext }
  const styles = X.paragraphStyles(stylesXml);
  const charStyles = X.styleIds(stylesXml, 'character');
  const tableStyles = X.styleIds(stylesXml, 'table');

  // Comments: those of the file (which can be removed), and new ones (marked in the page until saved).
  const comments = X.readComments(commentsXml, xml).map((c) => ({ ...c, n: c.p ? paraOfXml.get(c.p) : undefined }));
  const removedComments = new Set();
  const newComments = new Map(); // id -> { text, author, date }
  let commentId = Math.max(
    -1,
    ...comments.map((c) => Number(c.id) || 0),
    ...[...xml.getElementsByTagNameNS(X.NS.w, 'commentRangeStart')].map((c) => Number(c.getAttributeNS(X.NS.w, 'id')) || 0),
  );

  /** Whether a paragraph can take a picture or comment (one written again on saving). */
  const canHold = (p) => {
    if (!p || !p.isContentEditable) return false;
    if (p.dataset.para == null) return true;
    const n = Number(p.dataset.para);
    const home = pieces(n)[0];
    return home !== p || !!links.get(n)?.plain;
  };

  function itemsOf(els) {
    const items = [];
    const srcOf = (c) => {
      const s = (c.nodeType === 3 ? c.parentElement : c)?.closest('[data-run]');
      return s ? Number(s.dataset.run) : null;
    };
    const walk = (parent, p) => {
      for (const c of parent.childNodes) {
        const a = (c.nodeType === 3 ? c.parentElement : c)?.closest('a');
        const inP = a && p.contains(a) ? a : null;
        if (c.nodeType === 3) {
          for (const part of c.data.split(/(\u2003)/)) {
            if (!part) continue;
            if (part === TAB) items.push({ t: 'tab', k: srcOf(c), a: inP });
            else items.push({ t: 'text', text: part, k: srcOf(c), fmt: formatOf(c, p), a: inP });
          }
        } else if (c.nodeType === 1) {
          if (c.dataset.cmark) items.push({ t: c.dataset.cmark, id: c.dataset.cid });
          else if (c.dataset.drawing != null) items.push({ t: 'pic', k: Number(c.dataset.drawing), el: c, a: inP });
          else if (c.dataset.newImg) items.push({ t: 'newpic', el: c, a: inP });
          else if (c.tagName === 'BR') items.push({ t: 'br', k: srcOf(c), a: inP });
          else if ((c.dataset.para != null && c !== p) || ['STYLE', 'SCRIPT', 'TABLE'].includes(c.tagName)) continue;
          else walk(c, p);
        }
      }
    };
    els.forEach((el) => walk(el, el));
    while (items.length && items[items.length - 1].t === 'br') items.pop(); // the browser's stand-in for an empty line
    // Words typed where no run was take the formatting of their neighbours.
    const hasK = (it) => it.t !== 'cstart' && it.t !== 'cend';
    let last = null;
    for (const it of items) if (hasK(it)) if (it.k == null) it.k = last;
    else last = it.k;
    last = null;
    for (let i = items.length - 1; i >= 0; i -= 1) if (hasK(items[i])) if (items[i].k == null) items[i].k = last;
    else last = items[i].k;
    return items;
  }

  const textOf = (items) => items.map((it) => (it.t === 'text' ? it.text : it.t === 'tab' ? TAB : it.t === 'br' ? '\n' : '')).join('');
  const xmlLink = (k) => {
    const xr = k != null ? runXml.get(k) : null;
    return xr && isW(xr.parentNode, 'hyperlink') ? xr.parentNode : null;
  };
  const linkChanged = (a) => !!a && (!linkOf.get(a) || (a.getAttribute('href') || '') !== a.dataset.orig);

  // Whether a paragraph has to be written again (formatting, pictures, links, comments, or words moved between runs).
  function needsRewrite(items, n) {
    const link = links.get(n);
    let at = -1;
    const pics = link.runs.filter((k) => runXml.get(k)?.getElementsByTagNameNS(X.NS.w, 'drawing').length);
    const seen = [];
    for (const it of items) {
      if (it.t === 'newpic' || it.t === 'cstart' || it.t === 'cend') return true;
      if (it.t === 'pic') {
        if (it.el.dataset.edited) return true;
        seen.push(it.k);
      }
      if (it.k == null || runPara.get(it.k) !== n) return true;
      if (it.t === 'text' && !sameFormat(it.fmt, before.get(it.k))) return true;
      if (linkChanged(it.a) || (it.a ? linkOf.get(it.a) : null) !== xmlLink(it.k)) return true;
      const i = link.runs.indexOf(it.k);
      if (i < at) return true;
      at = i;
    }
    return seen.length !== pics.length;
  }

  async function save() {
    let rels = null;
    let types = null;
    let numbering = null;
    let lists = null;
    let pictureId = X.nextPictureId(xml);
    const writtenComments = new Set();
    const relsOf = async () => (rels = rels || (await read('word/_rels/document.xml.rels')));
    const typesOf = async () => (types = types || (await read('[Content_Types].xml')));
    const listIds = async () => {
      if (lists) return lists;
      numbering = await read('word/numbering.xml');
      if (!numbering) {
        numbering = new DOMParser().parseFromString(X.EMPTY_NUMBERING, 'application/xml');
        X.addRelationship(await relsOf(), REL_NUMBERING, 'numbering.xml');
        X.addContentType(await typesOf(), { part: '/word/numbering.xml', type: NUMBERING_TYPE });
      }
      lists = X.addLists(numbering);
      return lists;
    };
    const pictureState = (box) => ({ w: Number(box.dataset.w), h: Number(box.dataset.h), crop: (box.dataset.crop || '0,0,0,0').split(',').map(Number) });
    const addPicture = async (box) => {
      const img = images.get(box.dataset.newImg);
      if (!img) return null;
      const name = `onedesk-${Date.now().toString(36)}-${pictureId}.${img.ext}`;
      zip.file(`word/media/${name}`, img.blob, { createFolders: false });
      X.addContentType(await typesOf(), { ext: img.ext, type: IMAGE_TYPES[img.ext] });
      const rId = X.addRelationship(await relsOf(), REL_IMAGE, `media/${name}`);
      const run = X.pictureRun(xml, { rId, id: pictureId, name, ...pictureState(box) });
      pictureId += 1;
      return run;
    };
    // The link of the file for a drawn link: kept when unchanged, otherwise a new one.
    const linkFor = async (a) => {
      const was = linkOf.get(a);
      if (was && !linkChanged(a)) return was.cloneNode(false);
      const href = a.getAttribute('href') || '';
      if (href.startsWith('#')) return X.newLink(xml, { anchor: href.slice(1) });
      const rels2 = await relsOf();
      const rId = X.addRelationship(rels2, REL_LINK, href);
      [...rels2.documentElement.childNodes].find((r) => r.nodeType === 1 && r.getAttribute('Id') === rId)?.setAttribute('TargetMode', 'External');
      return X.newLink(xml, { rId });
    };

    // Writes a paragraph's runs from what is on the screen.
    const rewrite = async (p, items, fallback) => {
      const out = [];
      let cur = null;
      let curKey = null;
      let wrapA = null;
      let wrapTo = null;
      const push = async (run, a) => {
        if (a && a === wrapA) wrapTo.appendChild(run);
        else if (a) {
          wrapA = a;
          wrapTo = await linkFor(a);
          wrapTo.appendChild(run);
          out.push(wrapTo);
        } else {
          wrapA = null;
          out.push(run);
        }
      };
      for (const it of items) {
        if (it.t === 'cstart' || it.t === 'cend') {
          if (!newComments.has(it.id)) continue;
          out.push(X.commentMark(xml, it.t === 'cstart' ? 'commentRangeStart' : 'commentRangeEnd', it.id));
          if (it.t === 'cend') {
            out.push(X.commentRefRun(xml, it.id, charStyles.has('CommentReference') ? 'CommentReference' : null));
            writtenComments.add(it.id);
          }
          wrapA = null;
          cur = null;
          continue;
        }
        const xr = it.k != null ? runXml.get(it.k) : null;
        if (it.t === 'pic') {
          if (!xr) continue;
          const run = xr.cloneNode(true);
          [...run.childNodes].filter((c) => c.nodeType === 1 && ['t', 'tab', 'br', 'cr'].includes(c.localName)).forEach((c) => run.removeChild(c));
          if (it.el.dataset.edited && it.el.dataset.w) X.sizePicture(run, pictureState(it.el));
          await push(run, it.a);
          cur = null;
          continue;
        }
        if (it.t === 'newpic') {
          const run = await addPicture(it.el);
          if (run) await push(run, it.a);
          cur = null;
          continue;
        }
        const fmtKey = it.t === 'text' ? JSON.stringify(it.fmt) : curKey?.split('|')[1];
        const key = `${it.k}|${fmtKey}`;
        if (!cur || wrapA !== it.a || (it.t === 'text' && key !== curKey) || (it.t !== 'text' && !curKey?.startsWith(`${it.k}|`))) {
          cur = X.emptyRunLike(xml, xr || fallback);
          const ch = it.t === 'text' ? changed(before.get(it.k) || {}, it.fmt) : {};
          const style = cur.getElementsByTagNameNS(X.NS.w, 'rStyle')[0]?.getAttributeNS(X.NS.w, 'val');
          if (!it.a && style === 'Hyperlink') ch.rStyle = undefined;
          if (it.a && linkChanged(it.a) && style !== 'Hyperlink') {
            if (charStyles.has('Hyperlink')) ch.rStyle = 'Hyperlink';
            else {
              if (!('color' in ch)) ch.color = '0563C1';
              if (!('u' in ch)) ch.u = true;
            }
          }
          X.formatRun(cur, ch);
          await push(cur, it.a);
          curKey = key;
        }
        X.addText(cur, it.t === 'text' ? it.text : it.t === 'tab' ? TAB : '\n');
      }
      X.replaceRuns(p, out);
    };

    const ALIGN = { left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', justify: 'both' };
    const paragraphChange = async (el, n) => {
      const ch = {};
      const align = el.style.textAlign || '';
      if (align !== (alignBefore.get(n) ?? '')) ch.align = ALIGN[align] || null;
      if (el.dataset.style !== undefined) ch.style = el.dataset.style || null;
      if (el.dataset.list !== undefined) ch.list = el.dataset.list === 'none' ? 0 : (await listIds())[el.dataset.list];
      return ch;
    };

    // The blocks of a page or a cell, in order: paragraphs and tables (looking through other wrappers).
    const blocksOf = (el) => {
      const out = [];
      for (const c of el.children) {
        if (c.tagName === 'P') out.push(c);
        else if (c.tagName === 'TABLE') out.push(c);
        else if (!['STYLE', 'SCRIPT', 'HEADER', 'FOOTER'].includes(c.tagName) && !c.dataset.drawing && !c.dataset.newImg) out.push(...blocksOf(c));
      }
      return out;
    };

    const seen = new Set();
    const seenTables = new Set();
    const gridStyle = tableStyles.has('TableGrid') ? 'TableGrid' : null;

    // Writes a run of blocks (a whole body, or one cell) into `container` of the file.
    const syncBlocks = async (blocks, container) => {
      let prevXml = null;
      let lastN = null;
      let lastHost = null;
      let home = null; // the step a page-split continuation joins
      const steps = [];
      for (const el of blocks) {
        if (el.tagName === 'TABLE') {
          steps.push({ kind: 'table', el });
          lastN = null;
          continue;
        }
        if (!el.isContentEditable && !(el.dataset.para != null && links.has(Number(el.dataset.para)))) continue;
        const n = el.dataset.para != null ? Number(el.dataset.para) : null;
        const host = el.closest('td, th, article');
        if (n != null && links.has(n) && !seen.has(n)) {
          seen.add(n);
          home = { kind: 'home', n, els: [el] };
          steps.push(home);
        } else if (n != null && n === lastN && host !== lastHost && home?.n === n) home.els.push(el);
        else steps.push({ kind: 'new', els: [el], like: n ?? lastN });
        lastN = n;
        lastHost = host;
      }
      // Leaves a block where it is unless it is out of order (so parts the page doesn't show stay put).
      const settle = (el) => {
        const cell = el.parentNode ? up(el.parentNode, 'tc') : null;
        const home = el.parentNode && (container === xmlBody ? !cell : cell === container);
        const early = prevXml && el.parentNode === prevXml.parentNode && prevXml.compareDocumentPosition(el) & 2;
        if (!home || early) place(el);
      };
      const place = (p) => {
        if (prevXml) prevXml.parentNode.insertBefore(p, prevXml.nextSibling);
        else {
          const first = [...container.childNodes].find((c) => c.nodeType === 1 && !isW(c, 'tcPr'));
          container.insertBefore(p, first || null);
        }
      };
      for (const step of steps) {
        if (step.kind === 'table') {
          prevXml = (await syncTable(step.el, place, settle)) || prevXml;
          continue;
        }
        if (!step.els[0].isContentEditable) {
          prevXml = links.get(step.n)?.p || prevXml;
          continue;
        }
        const items = itemsOf(step.els);
        if (step.kind === 'home') {
          const link = links.get(step.n);
          // A paragraph whose table cell is gone, or moved: it goes where it now is.
          settle(link.p);
          X.formatParagraph(link.p, await paragraphChange(step.els[0], step.n));
          if (link.plain && needsRewrite(items, step.n)) await rewrite(link.p, items, null);
          else {
            const change = X.textChange(link.text, X.oneLine(textOf(items)));
            if (change) X.applyChange(link.p, change);
          }
          prevXml = link.p;
        } else {
          const likeP = links.get(step.like)?.p || prevXml || null;
          const p = X.newParagraphAt(container, isW(likeP, 'p') ? likeP : null);
          container.removeChild(p);
          place(p);
          X.formatParagraph(p, await paragraphChange(step.els[0], step.like));
          await rewrite(p, items, (isW(likeP, 'p') && X.paragraphRuns(likeP)[0]) || null);
          prevXml = p;
        }
      }
    };

    const cellBlocks = (td) => blocksOf(td);
    async function syncTable(table, place, settle) {
      let tbl = tblOf.get(table);
      if (table.dataset.cont) return contOf.get(table) || null;
      if (!tbl) {
        // A new table.
        const rows = [...table.rows];
        const cols = Math.max(1, ...rows.map((r) => cellsOf(r).length));
        const made = X.newTable(xml, rows.length, cols, { width: X.textWidth(xml), gridStyle });
        tbl = made.tbl;
        rows.forEach((tr, r) => cellsOf(tr).forEach((td, c) => tcOf.set(td, made.cells[r][c])));
        place(tbl);
      } else {
        seenTables.add(tbl);
        if (table.dataset.changed && !table.dataset.locked) {
          const trs = [...tbl.childNodes].filter((c) => isW(c, 'tr'));
          const rows = [...table.rows].map((tr) => {
            const near = trOf.get(tr) || trs[0];
            const xtr = trOf.get(tr) || X.emptyLike(near);
            const nearCells = [...near.childNodes].filter((c) => isW(c, 'tc'));
            const cells = cellsOf(tr).map((td, c) => {
              let tc = tcOf.get(td);
              if (!tc) {
                tc = X.emptyLike(nearCells[Math.min(c, nearCells.length - 1)] || xml.createElementNS(X.NS.w, 'w:tc'));
                tcOf.set(td, tc);
              }
              return tc;
            });
            return { tr: xtr, cells };
          });
          if (rows.length) X.rebuildTable(tbl, rows);
        }
        settle(tbl);
      }
      for (const tr of table.rows) {
        for (const td of cellsOf(tr)) {
          const tc = tcOf.get(td);
          if (!tc || td.dataset.ph) continue;
          if (td.isContentEditable) await syncBlocks(cellBlocks(td), tc);
          X.fillCell(tc);
        }
      }
      return tbl;
    }

    const bodyBlocks = [];
    node.querySelectorAll('article').forEach((a) => {
      if (!outside(a)) bodyBlocks.push(...blocksOf(a));
    });
    await syncBlocks(bodyBlocks, xmlBody);
    // Tables taken out.
    for (const tbl of tblOf.values()) {
      if (seenTables.has(tbl) || !tbl.parentNode) continue;
      const parent = tbl.parentNode;
      parent.removeChild(tbl);
      if (isW(parent, 'tc')) X.fillCell(parent);
    }
    // Paragraphs taken out (joined to another with Backspace, or selected and deleted).
    for (const [n, link] of links) if (!seen.has(n) && !pieces(n).length && link.p.parentNode) X.removeParagraph(link.p);
    // The body must end with its section settings.
    const sect = [...xmlBody.childNodes].find((c) => isW(c, 'sectPr'));
    if (sect) xmlBody.appendChild(sect);

    // Comments.
    let commentsChanged = false;
    const extra = {};
    if (removedComments.size) {
      const paraIds = new Set();
      for (const id of removedComments) X.removeComment(xml, commentsXml, id).forEach((x) => paraIds.add(x));
      extra.extended = await read('word/commentsExtended.xml');
      extra.ids = await read('word/commentsIds.xml');
      extra.extensible = await read('word/commentsExtensible.xml');
      X.pruneCommentParts(extra, paraIds);
      commentsChanged = true;
    }
    const added = [...newComments].filter(([id]) => writtenComments.has(id));
    if (added.length) {
      if (!commentsXml) {
        commentsXml = new DOMParser().parseFromString(X.EMPTY_COMMENTS, 'application/xml');
        X.addRelationship(await relsOf(), REL_COMMENTS, 'comments.xml');
        X.addContentType(await typesOf(), { part: '/word/comments.xml', type: COMMENTS_TYPE });
      }
      for (const [id, c] of added) X.addComment(commentsXml, { id, ...c });
      commentsChanged = true;
    }

    const write = (name, doc) => zip.file(name, X.writeXml(doc), { createFolders: false });
    write('word/document.xml', xml);
    if (rels) write('word/_rels/document.xml.rels', rels);
    if (types) write('[Content_Types].xml', types);
    if (numbering) write('word/numbering.xml', numbering);
    if (commentsChanged && commentsXml) write('word/comments.xml', commentsXml);
    if (extra.extended) write('word/commentsExtended.xml', extra.extended);
    if (extra.ids) write('word/commentsIds.xml', extra.ids);
    if (extra.extensible) write('word/commentsExtensible.xml', extra.extensible);
    return zip.generateAsync({ type: 'blob', mimeType: DOCX_TYPE, compression: 'DEFLATE' });
  }

  function stop() {
    node.classList.remove('is-editing');
    node.querySelectorAll('[contenteditable]').forEach((el) => el.removeAttribute('contenteditable'));
  }

  return {
    save,
    stop,
    images,
    styles,
    hosts,
    canHold,
    comments,
    removedComments,
    newComments,
    nextCommentId: () => String((commentId += 1)),
  };
}
