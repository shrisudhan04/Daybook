// Editing a Word file drawn by docx-preview, and writing the changes back into the same file. Every paragraph and
// run drawn carries its number (data-para, data-run), so what is typed, formatted or moved can be put back in the
// right place: untouched paragraphs stay exactly as they were, changed ones keep each run's own formatting and get
// only what was changed.

const TAB = ' ';
const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const REL_IMAGE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image';
const REL_NUMBERING = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering';
const NUMBERING_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml';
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

const PROPS = ['b', 'i', 'u', 's', 'color', 'bg', 'font', 'size', 'va'];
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
export async function startEditing({ node, blob, meta }) {
  const [{ default: JSZip }, X] = await Promise.all([import('jszip'), import('../../utils/docxEdit')]);
  const zip = await JSZip.loadAsync(blob);
  const read = async (name) => {
    const f = zip.file(name);
    return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null;
  };
  const xml = await read('word/document.xml');
  const stylesXml = await read('word/styles.xml');
  const paras = X.bodyParagraphs(xml);
  const texts = paras.map(X.paragraphText);
  const outside = (el) => !!el.closest('header, footer');
  const pieces = (n) => [...node.querySelectorAll(`[data-para="${n}"]`)].filter((el) => !outside(el));

  // Which drawn paragraph is which paragraph of the file, and which drawn run is which run.
  const links = new Map(); // n -> { p, text, plain }
  const runXml = new Map(); // run number -> its w:r
  const runPara = new Map(); // run number -> paragraph number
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

  // Pictures: each knows its run, size and crop.
  for (const span of node.querySelectorAll('[data-run]')) {
    const k = Number(span.dataset.run);
    const xr = runXml.get(k);
    span.querySelectorAll('img').forEach((img) => {
      const box = img.parentElement === span ? null : img.parentElement;
      if (!box || box.dataset.drawing) return;
      box.dataset.drawing = String(k);
      box.setAttribute('contenteditable', 'false');
      if (!xr) return;
      const pic = X.pictureOf(xr);
      if (pic.inline && pic.w && pic.h) {
        box.dataset.w = String(pic.w);
        box.dataset.h = String(pic.h);
        box.dataset.crop = pic.crop.join(',');
      } else box.dataset.anchor = '1';
    });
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
    c.setAttribute('contenteditable', 'true');
    hosts.push(c);
  });
  node.querySelectorAll('article [data-para]').forEach((p) => {
    if (!links.has(Number(p.dataset.para))) p.setAttribute('contenteditable', 'false');
  });
  node.classList.add('is-editing');

  const images = new Map(); // id -> { blob, ext }
  const styles = X.paragraphStyles(stylesXml);

  function itemsOf(els) {
    const items = [];
    const srcOf = (c) => {
      const s = (c.nodeType === 3 ? c.parentElement : c)?.closest('[data-run]');
      return s ? Number(s.dataset.run) : null;
    };
    const walk = (parent, p) => {
      for (const c of parent.childNodes) {
        if (c.nodeType === 3) {
          for (const part of c.data.split(/( )/)) {
            if (!part) continue;
            if (part === TAB) items.push({ t: 'tab', k: srcOf(c) });
            else items.push({ t: 'text', text: part, k: srcOf(c), fmt: formatOf(c, p) });
          }
        } else if (c.nodeType === 1) {
          if (c.dataset.drawing != null) items.push({ t: 'pic', k: Number(c.dataset.drawing), el: c });
          else if (c.dataset.newImg) items.push({ t: 'newpic', el: c });
          else if (c.tagName === 'BR') items.push({ t: 'br', k: srcOf(c) });
          else if ((c.dataset.para != null && c !== p) || c.tagName === 'STYLE' || c.tagName === 'SCRIPT') continue;
          else walk(c, p);
        }
      }
    };
    els.forEach((el) => walk(el, el));
    while (items.length && items[items.length - 1].t === 'br') items.pop(); // the browser's stand-in for an empty line
    // Words typed where no run was take the formatting of their neighbours.
    let last = null;
    for (const it of items) if (it.k == null) it.k = last;
    else last = it.k;
    last = null;
    for (let i = items.length - 1; i >= 0; i -= 1) if (items[i].k == null) items[i].k = last;
    else last = items[i].k;
    return items;
  }

  const textOf = (items) => items.map((it) => (it.t === 'text' ? it.text : it.t === 'tab' ? TAB : it.t === 'br' ? '\n' : '')).join('');

  // Whether a paragraph has to be written again (formatting, pictures, or words moved between runs).
  function needsRewrite(items, n) {
    const link = links.get(n);
    let at = -1;
    const pics = link.runs.filter((k) => runXml.get(k)?.getElementsByTagNameNS(X.NS.w, 'drawing').length);
    const seen = [];
    for (const it of items) {
      if (it.t === 'newpic') return true;
      if (it.t === 'pic') {
        if (it.el.dataset.edited) return true;
        seen.push(it.k);
      }
      if (it.k == null || runPara.get(it.k) !== n) return true;
      if (it.t === 'text' && !sameFormat(it.fmt, before.get(it.k))) return true;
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
    const pictureState = (box) => ({ w: Number(box.dataset.w), h: Number(box.dataset.h), crop: (box.dataset.crop || '0,0,0,0').split(',').map(Number) });

    // Writes a paragraph's runs from what is on the screen.
    const rewrite = async (p, items, fallback) => {
      const out = [];
      let cur = null;
      let curKey = null;
      let wrapFrom = null;
      let wrapTo = null;
      const push = (run, xr) => {
        const link = xr && X.NS.w === xr.parentNode?.namespaceURI && xr.parentNode.localName === 'hyperlink' ? xr.parentNode : null;
        if (link && link === wrapFrom) wrapTo.appendChild(run);
        else if (link) {
          wrapFrom = link;
          wrapTo = link.cloneNode(false);
          wrapTo.appendChild(run);
          out.push(wrapTo);
        } else {
          wrapFrom = null;
          out.push(run);
        }
      };
      for (const it of items) {
        const xr = it.k != null ? runXml.get(it.k) : null;
        if (it.t === 'pic') {
          if (!xr) continue;
          const run = xr.cloneNode(true);
          [...run.childNodes].filter((c) => c.nodeType === 1 && ['t', 'tab', 'br', 'cr'].includes(c.localName)).forEach((c) => run.removeChild(c));
          if (it.el.dataset.edited && it.el.dataset.w) X.sizePicture(run, pictureState(it.el));
          push(run, xr);
          cur = null;
          continue;
        }
        if (it.t === 'newpic') {
          const run = await addPicture(it.el);
          if (run) push(run, null);
          cur = null;
          continue;
        }
        const key = `${it.k}|${it.t === 'text' ? JSON.stringify(it.fmt) : curKey?.split('|')[1]}`;
        if (!cur || (it.t === 'text' && key !== curKey) || (it.t !== 'text' && !curKey?.startsWith(`${it.k}|`))) {
          cur = X.emptyRunLike(xml, xr || fallback);
          if (it.t === 'text') X.formatRun(cur, changed(before.get(it.k) || {}, it.fmt));
          push(cur, xr);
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

    // The paragraphs on the screen, in order: each file paragraph once (with the pieces it was split into across
    // pages), and new ones (Enter, or pasted) after the one they came from.
    const all = [...node.querySelectorAll('p')].filter((el) => !outside(el) && el.isContentEditable && !el.closest('[data-drawing]'));
    const plan = [];
    const seen = new Set();
    let lastN = null;
    let lastHost = null;
    for (const el of all) {
      const n = el.dataset.para != null ? Number(el.dataset.para) : null;
      const host = el.closest('td, th, article');
      const prev = plan[plan.length - 1];
      if (n != null && links.has(n) && !seen.has(n)) {
        seen.add(n);
        plan.push({ kind: 'home', n, els: [el] });
      } else if (n != null && n === lastN && host !== lastHost && prev?.kind === 'home' && prev.n === n) prev.els.push(el);
      else plan.push({ kind: 'new', els: [el], like: n ?? lastN });
      lastN = n;
      lastHost = host;
    }

    let prevXml = null;
    const firstXml = plan.find((x) => x.kind === 'home') ? links.get(plan.find((x) => x.kind === 'home').n).p : paras[0];
    for (const step of plan) {
      const items = itemsOf(step.els);
      if (step.kind === 'home') {
        const link = links.get(step.n);
        X.formatParagraph(link.p, await paragraphChange(step.els[0], step.n));
        if (link.plain && needsRewrite(items, step.n)) await rewrite(link.p, items, null);
        else {
          const change = X.textChange(link.text, X.oneLine(textOf(items)));
          if (change) X.applyChange(link.p, change);
        }
        prevXml = link.p;
      } else {
        const likeP = links.get(step.like)?.p || prevXml || firstXml;
        let p;
        if (prevXml) p = X.newParagraph(prevXml, likeP);
        else {
          p = X.newParagraph(firstXml, likeP);
          firstXml.parentNode.insertBefore(p, firstXml);
        }
        X.formatParagraph(p, await paragraphChange(step.els[0], step.like));
        await rewrite(p, items, X.paragraphRuns(likeP)[0] || null);
        prevXml = p;
      }
    }
    // Paragraphs taken out (joined to another with Backspace, or selected and deleted).
    for (const [n, link] of links) if (!seen.has(n) && !pieces(n).length) X.removeParagraph(link.p);

    const write = (name, doc) => zip.file(name, X.writeXml(doc), { createFolders: false });
    write('word/document.xml', xml);
    if (rels) write('word/_rels/document.xml.rels', rels);
    if (types) write('[Content_Types].xml', types);
    if (numbering) write('word/numbering.xml', numbering);
    return zip.generateAsync({ type: 'blob', mimeType: DOCX_TYPE, compression: 'DEFLATE' });
  }

  function stop() {
    node.classList.remove('is-editing');
    node.querySelectorAll('[contenteditable]').forEach((el) => el.removeAttribute('contenteditable'));
  }

  return { save, stop, images, styles, hosts };
}
