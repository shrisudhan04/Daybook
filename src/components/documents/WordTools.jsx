import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AArrowDown,
  AArrowUp,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Bold,
  Check,
  ChevronDown,
  Crop,
  ExternalLink,
  Highlighter,
  ImagePlus,
  Italic,
  Link,
  List,
  ListOrdered,
  MessageSquare,
  MessageSquarePlus,
  Paintbrush,
  Pencil,
  Redo2,
  Shapes,
  Strikethrough,
  Table,
  Tag,
  Trash2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { cx } from '../../utils/cx';
import { formatOf, paintPicture, pointsOf } from './wordEditing';

const FONTS = ['Calibri', 'Aptos', 'Arial', 'Cambria', 'Candara', 'Century Gothic', 'Consolas', 'Courier New', 'Garamond', 'Georgia', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
const TEXT_COLOURS = ['000000', '404040', '7F7F7F', 'C00000', 'FF0000', 'FFC000', 'FFFF00', '92D050', '00B050', '00B0F0', '0070C0', '002060', '7030A0', '2F55D4', 'E36C09', '943634'];
const HIGHLIGHT_COLOURS = ['FFFF00', '00FF00', '00FFFF', 'FF00FF', '0000FF', 'FF0000', '000080', '008080', '008000', '800080', '800000', '808000', '808080', 'C0C0C0', '000000'];
const LABELS = [
  ['2F55D4', 'FFFFFF'],
  ['1E8E3E', 'FFFFFF'],
  ['C5221F', 'FFFFFF'],
  ['E37400', 'FFFFFF'],
  ['7B1FA2', 'FFFFFF'],
  ['5F6368', 'FFFFFF'],
  ['DCE6FB', '1A3C9E'],
  ['E6F4EA', '0D652D'],
  ['FCE8E6', 'A50E0E'],
  ['FEF7E0', '8A5A00'],
];
const SHAPES = [
  ['rect', 'Rectangle', 200, 120],
  ['round', 'Rounded rectangle', 200, 120],
  ['oval', 'Oval', 180, 120],
  ['triangle', 'Triangle', 160, 140],
  ['diamond', 'Diamond', 150, 150],
  ['arrow', 'Arrow', 200, 100],
  ['star', 'Star', 160, 160],
  ['callout', 'Speech bubble', 200, 140],
  ['line', 'Line', 240, 8],
];
const SHAPE_COLOURS = ['2F55D4', '1E8E3E', 'C5221F', 'E37400', '7B1FA2', 'FFC000', '00B0F0', '404040'];

/** Draws a shape as a picture (twice the size, so it stays sharp). */
function shapePicture(kind, fill, w, h) {
  const c = document.createElement('canvas');
  c.width = w * 2;
  c.height = h * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  g.fillStyle = `#${fill}`;
  const p = new Path2D();
  const m = 1;
  if (kind === 'rect') p.rect(m, m, w - 2 * m, h - 2 * m);
  else if (kind === 'round') p.roundRect(m, m, w - 2 * m, h - 2 * m, 18);
  else if (kind === 'oval') p.ellipse(w / 2, h / 2, w / 2 - m, h / 2 - m, 0, 0, Math.PI * 2);
  else if (kind === 'triangle') {
    p.moveTo(w / 2, m);
    p.lineTo(w - m, h - m);
    p.lineTo(m, h - m);
  } else if (kind === 'diamond') {
    p.moveTo(w / 2, m);
    p.lineTo(w - m, h / 2);
    p.lineTo(w / 2, h - m);
    p.lineTo(m, h / 2);
  } else if (kind === 'arrow') {
    const t = h * 0.28;
    const head = w * 0.35;
    p.moveTo(m, t);
    p.lineTo(w - head, t);
    p.lineTo(w - head, m);
    p.lineTo(w - m, h / 2);
    p.lineTo(w - head, h - m);
    p.lineTo(w - head, h - t);
    p.lineTo(m, h - t);
  } else if (kind === 'star') {
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 ? w * 0.2 : w / 2 - m;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      p.lineTo(w / 2 + r * Math.cos(a), h / 2 + 0.06 * h + r * Math.sin(a));
    }
  } else if (kind === 'callout') {
    p.roundRect(m, m, w - 2 * m, h * 0.72, 16);
    p.moveTo(w * 0.22, h * 0.72);
    p.lineTo(w * 0.14, h - m);
    p.lineTo(w * 0.4, h * 0.72);
  } else if (kind === 'line') p.roundRect(m, m, w - 2 * m, h - 2 * m, (h - 2 * m) / 2);
  p.closePath();
  g.fill(p);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}

function ShapeIcon({ kind }) {
  const d = {
    rect: 'M3 6h18v12H3z',
    round: 'M7 6h10a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z',
    oval: 'M12 6c5 0 9 2.7 9 6s-4 6-9 6-9-2.7-9-6 4-6 9-6z',
    triangle: 'M12 4l9 16H3z',
    diamond: 'M12 3l9 9-9 9-9-9z',
    arrow: 'M3 9h11V5l7 7-7 7v-4H3z',
    star: 'M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 17l-5.6 3 1.3-6.2L3 9.5l6.3-.7z',
    callout: 'M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    line: 'M3 11h18v2H3z',
  }[kind];
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
      <path d={d} fill="currentColor" />
    </svg>
  );
}

const cellsOfRow = (tr) => [...tr.cells].filter((td) => !td.dataset.ph);
const blankCell = (like) => {
  const td = like.cloneNode(false);
  td.removeAttribute('rowspan');
  td.colSpan = 1;
  td.style.display = '';
  delete td.dataset.ph;
  td.setAttribute('contenteditable', 'true');
  const p = document.createElement('p');
  const first = like.querySelector('p');
  if (first) p.className = first.className.split(/\s+/).filter((c) => c && !/^d[pr]-/.test(c)).join(' ');
  p.innerHTML = '<br>';
  td.appendChild(p);
  return td;
};
const caretInto = (el) => {
  const p = el?.querySelector('p') || el;
  if (!p) return;
  (p.closest('[contenteditable="true"]') || p).focus({ preventScroll: true });
  const r = document.createRange();
  r.selectNodeContents(p);
  r.collapse(true);
  const s = window.getSelection();
  s.removeAllRanges();
  s.addRange(r);
};
const shortDate = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

const escapeClass = (id) => id.replace(/[ .]+/g, '-').replace(/[&]+/g, 'and').toLowerCase();
const IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif' };

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

/**
 * The tools for editing a Word file: a bar that floats over selected words (font, size, colours, lists, styles…),
 * a strip with undo, redo and Add picture, and handles on a chosen picture to size, crop, align or remove it.
 */
export function WordTools({ root, api, onChange }) {
  const wrap = useRef(null);
  const saved = useRef(null); // the selection, kept while a tool is used
  const dragging = useRef(false);
  const painter = useRef(null);
  const [bar, setBar] = useState(null); // { x, y, below, state }
  const [open, setOpen] = useState(null); // which list in the bar is open
  const [sizeText, setSizeText] = useState('');
  const [pic, setPic] = useState(null); // the chosen picture's box
  const [cropping, setCropping] = useState(false);
  const [, redraw] = useState(0);
  const fileInput = useRef(null);
  const [cell, setCell] = useState(null); // the table cell the cursor is in
  const [linkAt, setLinkAt] = useState(null); // the link the cursor is in
  const [linkEdit, setLinkEdit] = useState(null); // the address being typed for a link
  const [commentText, setCommentText] = useState('');
  const [panel, setPanel] = useState(false);
  const [note, setNote] = useState('');
  const [shapeColour, setShapeColour] = useState(SHAPE_COLOURS[0]);
  const [moving, setMoving] = useState(null); // { x, y, w, h, src, drop }
  const [, tick] = useState(0);

  const editableAt = (node) => {
    const el = node?.nodeType === 3 ? node.parentElement : node;
    return !!el && root.current?.contains(el) && el.isContentEditable;
  };
  const restore = () => {
    const r = saved.current;
    if (!r) return false;
    const host = (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer)?.closest('[contenteditable="true"]');
    host?.focus({ preventScroll: true });
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
    return true;
  };
  const keep = () => {
    const s = window.getSelection();
    if (s.rangeCount && editableAt(s.anchorNode)) saved.current = s.getRangeAt(0).cloneRange();
  };

  const stateNow = () => {
    const s = window.getSelection();
    const node = s.anchorNode;
    const el = node?.nodeType === 3 ? node.parentElement : node;
    const p = el?.closest('[data-para], p');
    const f = el ? formatOf(node, p) : {};
    const size = f.size || (el ? pointsOf(getComputedStyle(el).fontSize) : undefined);
    const shownFont = el ? getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim() : '';
    const appFont = getComputedStyle(document.body).fontFamily.split(',')[0].replace(/["']/g, '').trim();
    const font = f.font || (shownFont && shownFont !== appFont ? shownFont : 'Default');
    const styleId = p?.dataset.style ?? (/(?:^|\s)viewer-docx_(\S+)/.exec(p?.className || '') || [])[1] ?? '';
    return {
      b: document.queryCommandState('bold'),
      i: document.queryCommandState('italic'),
      u: document.queryCommandState('underline'),
      s: document.queryCommandState('strikeThrough'),
      color: f.color,
      bg: f.bg,
      font,
      size,
      styleId,
      align: p?.style.textAlign || '',
      list: p?.dataset.list ?? (/viewer-docx-num-/.test(p?.className || '') ? 'number' : 'none'),
    };
  };

  // Where the bar goes: over the selection (under it on a touch screen, clear of the phone's own menu).
  const place = () => {
    const s = window.getSelection();
    if (!s.rangeCount || s.isCollapsed || !editableAt(s.anchorNode) || !wrap.current) {
      if (!open) setBar(null);
      return;
    }
    const r = s.getRangeAt(0).getBoundingClientRect();
    const w = wrap.current.getBoundingClientRect();
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    const below = touch || r.top - w.top < 110;
    setBar({ x: r.left + r.width / 2 - w.left, y: below ? r.bottom - w.top + 10 : r.top - w.top - 8, below, state: stateNow() });
    setSizeText('');
  };

  useEffect(() => {
    const node = root.current;
    if (!node) return undefined;
    const onSelection = () => {
      // Typing in one of the tools' own boxes (a link address, a comment) leaves everything as it was.
      if (wrap.current?.contains(document.activeElement) || document.activeElement?.closest?.('.word-panel')) return;
      keep();
      const sel = window.getSelection();
      const at = sel.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel.anchorNode;
      const inside = at && node.contains(at) && at.isContentEditable;
      const td = inside ? at.closest('td, th') : null;
      setCell(td && node.contains(td) ? td : null);
      const a = inside && sel.isCollapsed ? at.closest('a') : null;
      setLinkAt((was) => {
        if (was !== a) setLinkEdit(null);
        return a && node.contains(a) ? a : null;
      });
      if (dragging.current) return;
      const s = window.getSelection();
      if (painter.current && s.rangeCount && !s.isCollapsed && editableAt(s.anchorNode)) return;
      place();
    };
    const onDown = (e) => {
      if (e.button !== 0) return;
      dragging.current = true;
      if (!e.target.closest?.('.word-bar, .word-top')) setOpen(null);
      const box = e.target.closest?.('[data-drawing], [data-new-img]');
      setPic(box && node.contains(box) ? box : null);
      setCropping(false);
    };
    const onUp = () => {
      if (!dragging.current) return;
      dragging.current = false;
      keep();
      const s = window.getSelection();
      if (painter.current && s.rangeCount && !s.isCollapsed && editableAt(s.anchorNode)) {
        const f = painter.current;
        painter.current = null;
        applyFormat(f);
      }
      place();
    };
    const onTouch = (e) => {
      const box = e.target.closest?.('[data-drawing], [data-new-img]');
      setPic(box && node.contains(box) ? box : null);
      setCropping(false);
    };
    const onPaste = (e) => {
      const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
      e.preventDefault();
      if (file) {
        keep();
        addPicture(file);
        return;
      }
      // Pasted words come in plain, taking the formatting where they go.
      const text = e.clipboardData?.getData('text/plain') || '';
      if (text) document.execCommand('insertText', false, text);
    };
    const onDrop = (e) => {
      const file = [...(e.dataTransfer?.files || [])].find((f) => f.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      const r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
      if (r && editableAt(r.startContainer)) saved.current = r;
      addPicture(file);
    };
    const onPointer = (e) => {
      const box = e.target.closest?.('[data-drawing], [data-new-img]');
      if (!box || !node.contains(box) || e.button !== 0) return;
      if (!box.dataset.movable && !box.dataset.newImg) return;
      if (e.pointerType !== 'mouse' && pic !== box) return;
      e.preventDefault();
      const x0 = e.clientX;
      const y0 = e.clientY;
      let on = false;
      let drop = null;
      const move = (ev) => {
        if (!on && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        on = true;
        const w = wrap.current.getBoundingClientRect();
        const r = box.getBoundingClientRect();
        drop = null;
        const range = document.caretRangeFromPoint?.(ev.clientX, ev.clientY);
        const el = range && (range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer);
        const p = el?.closest('p');
        let at = null;
        if (range && p && node.contains(p) && !box.contains(el) && api.canHold(p)) {
          drop = range;
          const c = range.getClientRects()[0] || el.getBoundingClientRect();
          at = { left: c.left - w.left, top: c.top - w.top, height: c.height || 18 };
        }
        const scale = Math.min(1, 160 / r.width);
        setMoving({ x: ev.clientX - w.left, y: ev.clientY - w.top, w: r.width * scale, h: r.height * scale, src: box.querySelector('img')?.src, at });
      };
      const end = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        setMoving(null);
        if (!on || !drop) return;
        drop.insertNode(box);
        setPic(box);
        onChange();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    };
    const onKey = (e) => {
      if (e.key === 'Escape' && (open || panel || linkEdit !== null)) {
        e.stopPropagation();
        if (!open && linkEdit === null) setPanel(false);
        setOpen(null);
        setLinkEdit(null);
        return;
      }
      if (pic && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        removePicture();
      } else if (pic && e.key === 'Escape') {
        e.stopPropagation();
        setPic(null);
      }
    };
    document.addEventListener('selectionchange', onSelection);
    node.addEventListener('mousedown', onDown);
    node.addEventListener('pointerdown', onPointer);
    window.addEventListener('mouseup', onUp);
    node.addEventListener('touchstart', onTouch, { passive: true });
    node.addEventListener('paste', onPaste);
    node.addEventListener('drop', onDrop);
    node.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('selectionchange', onSelection);
      node.removeEventListener('mousedown', onDown);
      node.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('mouseup', onUp);
      node.removeEventListener('touchstart', onTouch);
      node.removeEventListener('paste', onPaste);
      node.removeEventListener('drop', onDrop);
      node.removeEventListener('keydown', onKey, true);
    };
  });

  // The picture's handles, the table tools and the link box follow the page as it scrolls or zooms.
  useEffect(() => {
    if (!pic && !cell && !linkAt) return undefined;
    let frame = 0;
    const tick = () => {
      redraw((n) => n + 1);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [pic, cell, linkAt]);

  // New comments are shaded, like Word's.
  useEffect(() => {
    if (!globalThis.CSS?.highlights || typeof Highlight === 'undefined') return undefined;
    const ranges = [];
    for (const id of api.newComments.keys()) {
      const a = root.current?.querySelector(`[data-cmark="cstart"][data-cid="${id}"]`);
      const b = root.current?.querySelector(`[data-cmark="cend"][data-cid="${id}"]`);
      if (!a || !b) continue;
      const r = document.createRange();
      r.setStartAfter(a);
      r.setEndBefore(b);
      ranges.push(r);
    }
    CSS.highlights.set('ve-comment', new Highlight(...ranges));
    return () => CSS.highlights.delete('ve-comment');
  });

  const done = () => {
    keep();
    onChange();
    place();
  };
  const exec = (cmd, value) => {
    restore();
    document.execCommand('styleWithCSS', false, true);
    document.execCommand(cmd, false, value);
    done();
  };
  const setSize = (pt) => {
    if (!pt || pt < 1 || pt > 1638) return;
    restore();
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('fontSize', false, '7');
    root.current.querySelectorAll('font[size="7"]').forEach((f) => {
      const span = document.createElement('span');
      span.style.fontSize = `${pt}pt`;
      span.append(...f.childNodes);
      f.replaceWith(span);
    });
    root.current.querySelectorAll('[style*="xxx-large"]').forEach((el) => {
      el.style.fontSize = `${pt}pt`;
    });
    done();
  };
  const stepSize = (by) => {
    const now = bar?.state.size || 11;
    const next = by > 0 ? SIZES.find((x) => x > now) || now + 4 : [...SIZES].reverse().find((x) => x < now) || Math.max(1, now - 1);
    setSize(next);
  };
  function applyFormat(f) {
    restore();
    document.execCommand('styleWithCSS', false, true);
    [
      ['bold', f.b],
      ['italic', f.i],
      ['underline', f.u],
      ['strikeThrough', f.s],
    ].forEach(([cmd, want]) => {
      if (document.queryCommandState(cmd) !== !!want) document.execCommand(cmd, false);
    });
    document.execCommand('foreColor', false, f.color ? `#${f.color}` : '#000000');
    document.execCommand('hiliteColor', false, f.bg ? `#${f.bg}` : 'transparent');
    if (f.font) document.execCommand('fontName', false, f.font);
    if (f.size) setSize(f.size);
    else done();
  }
  const paragraphsInSelection = () => {
    const r = saved.current;
    if (!r) return [];
    const all = [...root.current.querySelectorAll('[data-para], article p, td p')].filter((p) => p.isContentEditable && p.tagName === 'P');
    const hit = all.filter((p) => r.intersectsNode(p));
    if (hit.length) return hit;
    const el = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer;
    const p = el?.closest('p');
    return p ? [p] : [];
  };
  const setList = (kind) => {
    const ps = paragraphsInSelection();
    const off = ps.every((p) => p.dataset.list === kind || (p.dataset.list === undefined && kind === 'number' && /viewer-docx-num-/.test(p.className)));
    ps.forEach((p) => {
      p.dataset.list = off ? 'none' : kind;
      p.className = p.className
        .split(/\s+/)
        .filter((c) => !c.startsWith('viewer-docx-num-'))
        .join(' ');
    });
    done();
  };
  const setStyle = (id) => {
    paragraphsInSelection().forEach((p) => {
      p.dataset.style = id;
      p.className = [
        ...p.className.split(/\s+/).filter((c) => c && !c.startsWith('viewer-docx_')),
        `viewer-docx_${escapeClass(id)}`,
      ].join(' ');
    });
    setOpen(null);
    done();
  };

  async function addPicture(file, size) {
    let blob = file;
    let ext = IMAGE_EXT[file.type];
    const url0 = URL.createObjectURL(file);
    try {
      const img = await loadImage(url0);
      if (!ext) {
        // Other kinds (WebP, HEIC…) become PNG, which every Word opens.
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext('2d').drawImage(img, 0, 0);
        blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
        ext = 'png';
      }
      const section = root.current.querySelector('section.viewer-docx');
      const st = section ? getComputedStyle(section) : null;
      const room = section ? section.offsetWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) : 600;
      const w = size ? size.w : Math.round(Math.min(img.naturalWidth, Math.max(80, room || 600)));
      const h = size ? size.h : Math.round((w * img.naturalHeight) / img.naturalWidth);
      const id = `p${Date.now().toString(36)}`;
      api.images.set(id, { blob, ext });
      const url = blob === file ? url0 : URL.createObjectURL(blob);
      if (!restore()) {
        const first = root.current.querySelector('article [data-para]');
        if (!first) return;
        first.closest('[contenteditable="true"]')?.focus();
        const r = document.createRange();
        r.selectNodeContents(first);
        r.collapse(false);
        saved.current = r;
        restore();
      }
      // Put in by hand: the browser's own insert can drop it between paragraphs, where it would be lost on saving.
      const range = saved.current;
      let at = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer;
      let para = at?.closest('p');
      const holder = document.createElement('span');
      holder.innerHTML = `<span class="ve-img" contenteditable="false" data-new-img="${id}" data-w="${w}" data-h="${h}" data-crop="0,0,0,0"><img src="${url}" alt="" draggable="false"></span>`;
      const made = holder.firstChild;
      if (para && root.current.contains(para)) {
        range.deleteContents();
        range.insertNode(made);
      } else {
        para = [...root.current.querySelectorAll('article p')].filter((x) => x.isContentEditable).pop();
        if (!para) return;
        para.appendChild(made);
      }
      const after = document.createRange();
      after.setStartAfter(made);
      after.collapse(true);
      saved.current = after;
      restore();
      const box = root.current.querySelector(`[data-new-img="${id}"]`);
      if (box) {
        paintPicture(box);
        setPic(box);
      }
      onChange();
    } catch {
      URL.revokeObjectURL(url0);
    }
  }

  function removePicture() {
    if (!pic) return;
    pic.remove();
    setPic(null);
    setCropping(false);
    onChange();
  }
  const alignPicture = (align) => {
    const p = pic?.closest('p');
    if (p) p.style.textAlign = align;
    onChange();
  };

  // Dragging a corner sizes the picture (keeping its shape); in crop mode, dragging a side trims it.
  const drag = (e, handle) => {
    e.preventDefault();
    e.stopPropagation();
    const el = pic;
    if (!el?.dataset.w) return;
    const w0 = Number(el.dataset.w);
    const h0 = Number(el.dataset.h);
    const [l0, t0, r0, b0] = (el.dataset.crop || '0,0,0,0').split(',').map(Number);
    const fullW = w0 / (1 - l0 - r0);
    const fullH = h0 / (1 - t0 - b0);
    const factor = el.getBoundingClientRect().width / w0 || 1;
    const x0 = e.clientX;
    const y0 = e.clientY;
    if (!el.dataset.edited) paintPicture(el);
    const move = (ev) => {
      const dx = (ev.clientX - x0) / factor;
      const dy = (ev.clientY - y0) / factor;
      let crop = [l0, t0, r0, b0];
      let w = w0;
      let h = h0;
      if (handle.length === 2) {
        const sx = handle.includes('e') ? 1 : -1;
        w = Math.max(16, w0 + sx * dx);
        h = (w * h0) / w0;
      } else if (handle === 'w') {
        const l = Math.min(Math.max(0, l0 + dx / fullW), 0.95 - r0);
        crop = [l, t0, r0, b0];
        w = fullW * (1 - l - r0);
      } else if (handle === 'e') {
        const r = Math.min(Math.max(0, r0 - dx / fullW), 0.95 - l0);
        crop = [l0, t0, r, b0];
        w = fullW * (1 - l0 - r);
      } else if (handle === 'n') {
        const t = Math.min(Math.max(0, t0 + dy / fullH), 0.95 - b0);
        crop = [l0, t, r0, b0];
        h = fullH * (1 - t - b0);
      } else if (handle === 's') {
        const b = Math.min(Math.max(0, b0 - dy / fullH), 0.95 - t0);
        crop = [l0, t0, r0, b];
        h = fullH * (1 - t0 - b);
      }
      el.dataset.w = String(Math.round(w * 100) / 100);
      el.dataset.h = String(Math.round(h * 100) / 100);
      el.dataset.crop = crop.map((x) => Math.round(x * 10000) / 10000).join(',');
      el.dataset.edited = '1';
      paintPicture(el);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onChange();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // ----- Tables -----
  const blockAtCaret = () => {
    const r = saved.current;
    const el = r && (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer);
    let p = el && root.current.contains(el) ? el.closest('p') : null;
    if (!p) p = [...root.current.querySelectorAll('article p')].filter((x) => x.isContentEditable).pop();
    while (p && p.parentElement && !p.parentElement.matches('article, td, th')) p = p.parentElement;
    return p;
  };
  const insertTable = (rows, cols) => {
    setOpen(null);
    const after = blockAtCaret();
    if (!after) return;
    const t = document.createElement('table');
    t.className = 've-table';
    t.dataset.changed = '1';
    t.setAttribute('contenteditable', 'false');
    const body = document.createElement('tbody');
    for (let r = 0; r < rows; r += 1) {
      const tr = document.createElement('tr');
      for (let c = 0; c < cols; c += 1) {
        const td = document.createElement('td');
        td.setAttribute('contenteditable', 'true');
        td.innerHTML = '<p><br></p>';
        tr.appendChild(td);
      }
      body.appendChild(tr);
    }
    t.appendChild(body);
    after.after(t);
    if (!t.nextElementSibling) {
      const p = document.createElement('p');
      p.innerHTML = '<br>';
      t.after(p);
    }
    caretInto(t.rows[0].cells[0]);
    onChange();
  };
  const tableOf = (td) => td?.closest('table');
  const changeTable = (fn) => {
    const td = cell;
    const table = tableOf(td);
    if (!td || !table) return;
    const next = fn(td, table);
    table.dataset.changed = '1';
    if (next?.isConnected) caretInto(next);
    else setCell(null);
    onChange();
  };
  const addRow = (below) =>
    changeTable((td) => {
      const tr = td.parentElement;
      const row = tr.cloneNode(false);
      cellsOfRow(tr).forEach((c) => row.appendChild(blankCell(c)));
      [...tr.cells].filter((c) => c.dataset.ph).forEach((c, i) => (i === 0 ? row.prepend(c.cloneNode(false)) : row.append(c.cloneNode(false))));
      if (below) tr.after(row);
      else tr.before(row);
      return cellsOfRow(row)[cellsOfRow(tr).indexOf(td)] || row.cells[0];
    });
  const addColumn = (right) =>
    changeTable((td, table) => {
      const at = cellsOfRow(td.parentElement).indexOf(td);
      let mine = null;
      for (const tr of table.rows) {
        if (tr.closest('table') !== table) continue;
        const cells = cellsOfRow(tr);
        const ref = cells[Math.min(at, cells.length - 1)];
        if (!ref) continue;
        const made = blankCell(ref);
        if (right) ref.after(made);
        else ref.before(made);
        if (tr === td.parentElement) mine = made;
      }
      return mine;
    });
  const removeTable = () =>
    changeTable((td, table) => {
      const next = table.nextElementSibling || table.previousElementSibling;
      table.remove();
      return next;
    });
  const removeRow = () =>
    changeTable((td, table) => {
      const tr = td.parentElement;
      if (table.rows.length < 2) {
        const next = table.nextElementSibling || table.previousElementSibling;
        table.remove();
        return next;
      }
      const next = tr.nextElementSibling || tr.previousElementSibling;
      tr.remove();
      return next && cellsOfRow(next)[0];
    });
  const removeColumn = () =>
    changeTable((td, table) => {
      const at = cellsOfRow(td.parentElement).indexOf(td);
      const row = td.parentElement;
      for (const tr of [...table.rows]) {
        cellsOfRow(tr)[at]?.remove();
        if (!cellsOfRow(tr).length) tr.remove();
      }
      if (!table.rows.length) {
        const next = table.nextElementSibling || table.previousElementSibling;
        table.remove();
        return next;
      }
      return row.isConnected ? cellsOfRow(row)[Math.max(0, at - 1)] : table.rows[0] && cellsOfRow(table.rows[0])[0];
    });

  // ----- Links -----
  const toAddress = (text) => {
    const t = text.trim();
    if (!t) return '';
    if (/^(https?:|mailto:|tel:|#)/i.test(t)) return t;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return `mailto:${t}`;
    return `https://${t}`;
  };
  const saveLink = () => {
    const href = toAddress(linkEdit || '');
    if (!href) return;
    if (linkAt && open !== 'link') linkAt.setAttribute('href', href);
    else {
      restore();
      document.execCommand('createLink', false, href);
    }
    setLinkEdit(null);
    setOpen(null);
    done();
  };
  const removeLink = (a) => {
    if (!a) return;
    a.replaceWith(...a.childNodes);
    setLinkAt(null);
    setLinkEdit(null);
    onChange();
  };

  // ----- Labels -----
  const setLabel = (pair) => {
    setOpen(null);
    restore();
    const r = saved.current;
    if (!r || r.collapsed) return;
    document.execCommand('styleWithCSS', false, true);
    if (!pair) {
      root.current.querySelectorAll('[data-label]').forEach((el) => {
        if (!r.intersectsNode(el)) return;
        el.style.backgroundColor = '';
        el.style.color = '';
        el.style.border = '';
        el.classList.remove('ve-label');
        delete el.dataset.label;
      });
      done();
      return;
    }
    const [bg, fg] = pair;
    document.execCommand('hiliteColor', false, `#${bg}`);
    document.execCommand('foreColor', false, `#${fg}`);
    const want = `#${bg}`.toLowerCase();
    const probe = document.createElement('span');
    probe.style.backgroundColor = want;
    const css = probe.style.backgroundColor;
    root.current.querySelectorAll('span').forEach((el) => {
      if (el.style.backgroundColor === css && !el.dataset.label && window.getSelection().containsNode(el, true)) {
        el.dataset.label = bg;
        el.classList.add('ve-label');
      }
    });
    done();
  };

  // ----- Comments -----
  const addComment = () => {
    const text = commentText.trim();
    const r = saved.current;
    if (!text || !r || r.collapsed) return;
    const at = (n) => (n.nodeType === 3 ? n.parentElement : n)?.closest('p');
    if (!api.canHold(at(r.startContainer)) || !api.canHold(at(r.endContainer))) {
      setNote('A comment can’t go on this part of the file.');
      return;
    }
    const id = api.nextCommentId();
    const mark = (kind) => {
      const m = document.createElement('span');
      m.dataset.cmark = kind;
      m.dataset.cid = id;
      m.className = 've-cmark';
      m.setAttribute('contenteditable', 'false');
      return m;
    };
    const end = r.cloneRange();
    end.collapse(false);
    end.insertNode(mark('cend'));
    const start = r.cloneRange();
    start.collapse(true);
    start.insertNode(mark('cstart'));
    api.newComments.set(id, { text, author: 'Onedesk', initials: 'O', date: new Date().toISOString().replace(/\.\d+Z$/, 'Z') });
    setCommentText('');
    setOpen(null);
    setPanel(true);
    setNote('');
    onChange();
  };
  const commentList = [
    ...api.comments.filter((c) => !api.removedComments.has(c.id)).map((c) => ({ ...c, mine: false })),
    ...[...api.newComments].map(([id, c]) => {
      const a = root.current?.querySelector(`[data-cmark="cstart"][data-cid="${id}"]`);
      const b = root.current?.querySelector(`[data-cmark="cend"][data-cid="${id}"]`);
      let quote = '';
      if (a && b) {
        const r = document.createRange();
        r.setStartAfter(a);
        r.setEndBefore(b);
        quote = r.toString();
      }
      return { id, ...c, quote, mine: true };
    }),
  ];
  const showComment = (c) => {
    const el = c.mine ? root.current?.querySelector(`[data-cmark="cstart"][data-cid="${c.id}"]`)?.closest('p') : root.current?.querySelector(`[data-para="${c.n}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('ve-flash');
    void el.offsetWidth;
    el.classList.add('ve-flash');
  };
  const deleteComment = (c) => {
    if (c.mine) {
      root.current?.querySelectorAll(`[data-cid="${c.id}"]`).forEach((m) => m.remove());
      api.newComments.delete(c.id);
    } else api.removedComments.add(c.id);
    tick((n) => n + 1);
    onChange();
  };

  // ----- Shapes -----
  const addShape = async ([kind, name, w, h]) => {
    setOpen(null);
    const blob = await shapePicture(kind, shapeColour, w, h);
    if (blob) await addPicture(new File([blob], `${name}.png`, { type: 'image/png' }), { w, h });
  };

  const noBlur = (e) => {
    if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') e.preventDefault();
  };
  const st = bar?.state || {};
  const styles = api.styles || [];
  const styleName = styles.find((s) => escapeClass(s.id) === st.styleId || s.id === st.styleId)?.name || 'Styles';

  let picBox = null;
  if (pic && pic.isConnected && wrap.current) {
    const r = pic.getBoundingClientRect();
    const w = wrap.current.getBoundingClientRect();
    picBox = { left: r.left - w.left, top: r.top - w.top, width: r.width, height: r.height };
  }
  const sizable = !!pic?.dataset.w && !pic?.dataset.anchor;
  const at = (el) => {
    if (!el?.isConnected || !wrap.current) return null;
    const r = el.getBoundingClientRect();
    const w = wrap.current.getBoundingClientRect();
    return { left: r.left - w.left, top: r.top - w.top, width: r.width, height: r.height };
  };
  const table = tableOf(cell);
  const tableBox = table && !moving ? at(table) : null;
  const shaped = table && !table.dataset.locked && !table.dataset.cont;
  const linkBox = linkAt && !bar && !moving ? at(linkAt) : null;
  const sheet = root.current?.closest('.file-viewer');
  const linkForm = (
    <form
      className="word-link-form"
      onSubmit={(e) => {
        e.preventDefault();
        saveLink();
      }}
    >
      <input autoFocus value={linkEdit ?? ''} placeholder="Web address or email" aria-label="Link address" onChange={(e) => setLinkEdit(e.target.value)} />
      <button type="submit" className="is-primary">
        {linkAt && open !== 'link' ? 'Save' : 'Add'}
      </button>
    </form>
  );

  return (
    <div ref={wrap} className="word-tools">
      <div className="word-top" onMouseDown={noBlur}>
        <div className="word-strip">
          <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={() => exec('undo')}>
            <Undo2 size={17} aria-hidden />
          </button>
          <button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" onClick={() => exec('redo')}>
            <Redo2 size={17} aria-hidden />
          </button>
          <span className="word-strip__gap" />
          <button type="button" className="word-strip__wide" title="Add a picture" onClick={() => fileInput.current?.click()}>
            <ImagePlus size={17} aria-hidden />
            <span>Picture</span>
          </button>
          <button type="button" className={cx('word-strip__wide', open === 'table' && 'is-on')} title="Add a table" onClick={() => setOpen(open === 'table' ? null : 'table')}>
            <Table size={17} aria-hidden />
            <span>Table</span>
          </button>
          <button type="button" className={cx('word-strip__wide', open === 'shapes' && 'is-on')} title="Add a shape" onClick={() => setOpen(open === 'shapes' ? null : 'shapes')}>
            <Shapes size={17} aria-hidden />
            <span>Shapes</span>
          </button>
          <span className="word-strip__gap" />
          <button type="button" className={cx('word-strip__wide', panel && 'is-on')} title="Comments" onClick={() => setPanel((v) => !v)}>
            <MessageSquare size={17} aria-hidden />
            <span>Comments</span>
            {commentList.length > 0 && <b className="word-strip__count">{commentList.length}</b>}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) addPicture(f);
            }}
          />
        </div>
        {open === 'table' && <TableGrid onPick={insertTable} />}
        {open === 'shapes' && (
          <div className="word-menu word-shapes">
            <div className="word-shapes__grid">
              {SHAPES.map((sh) => (
                <button key={sh[0]} type="button" title={sh[1]} aria-label={sh[1]} style={{ color: `#${shapeColour}` }} onClick={() => addShape(sh)}>
                  <ShapeIcon kind={sh[0]} />
                </button>
              ))}
            </div>
            <div className="word-shapes__colours">
              {SHAPE_COLOURS.map((c) => (
                <button key={c} type="button" aria-label={`Shape colour #${c}`} className={cx(c === shapeColour && 'is-on')} style={{ background: `#${c}` }} onClick={() => setShapeColour(c)} />
              ))}
            </div>
          </div>
        )}
      </div>

      {bar && (
        <div className={cx('word-bar', bar.below && 'is-below')} style={{ left: bar.x, top: bar.y }} onMouseDown={noBlur} role="toolbar" aria-label="Format">
          <div className="word-bar__row">
            <div className="word-pick">
              <button type="button" className="word-pick__btn word-pick__btn--font" onClick={() => setOpen(open === 'font' ? null : 'font')} style={{ fontFamily: st.font }}>
                <span>{st.font || 'Font'}</span>
                <ChevronDown size={14} aria-hidden />
              </button>
              {open === 'font' && (
                <ul className="word-list" role="listbox">
                  {FONTS.map((f) => (
                    <li key={f}>
                      <button type="button" style={{ fontFamily: f }} className={cx(f === st.font && 'is-on')} onClick={() => (setOpen(null), exec('fontName', f))}>
                        {f}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="word-pick">
              <span className="word-size">
                <input
                  value={sizeText || (st.size ? String(st.size) : '')}
                  aria-label="Font size"
                  inputMode="decimal"
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setSizeText(e.target.value.replace(/[^\d.]/g, '').slice(0, 5))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setSize(Number(sizeText));
                    }
                  }}
                />
                <button type="button" aria-label="Choose a size" onClick={() => setOpen(open === 'size' ? null : 'size')}>
                  <ChevronDown size={14} aria-hidden />
                </button>
              </span>
              {open === 'size' && (
                <ul className="word-list word-list--narrow" role="listbox">
                  {SIZES.map((n) => (
                    <li key={n}>
                      <button type="button" className={cx(n === st.size && 'is-on')} onClick={() => (setOpen(null), setSize(n))}>
                        {n}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button type="button" title="Bigger" aria-label="Bigger" onClick={() => stepSize(1)}>
              <AArrowUp size={17} aria-hidden />
            </button>
            <button type="button" title="Smaller" aria-label="Smaller" onClick={() => stepSize(-1)}>
              <AArrowDown size={17} aria-hidden />
            </button>
            <button
              type="button"
              title="Copy this formatting, then select other words"
              aria-label="Format painter"
              className={cx(painter.current && 'is-on')}
              onClick={() => {
                restore();
                painter.current = stateNow();
                setBar(null);
              }}
            >
              <Paintbrush size={17} aria-hidden />
            </button>
            <div className="word-pick">
              <button type="button" className="word-pick__btn" onClick={() => setOpen(open === 'style' ? null : 'style')}>
                <span>{styleName}</span>
                <ChevronDown size={14} aria-hidden />
              </button>
              {open === 'style' && (
                <ul className="word-list word-list--right" role="listbox">
                  {styles.length ? (
                    styles.map((s) => (
                      <li key={s.id}>
                        <button type="button" className={cx(escapeClass(s.id) === st.styleId && 'is-on')} onClick={() => setStyle(s.id)}>
                          {s.name}
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="word-list__note">This file has no styles of its own.</li>
                  )}
                </ul>
              )}
            </div>
          </div>
          <div className="word-bar__row">
            <button type="button" title="Bold (Ctrl+B)" aria-label="Bold" className={cx(st.b && 'is-on')} onClick={() => exec('bold')}>
              <Bold size={17} aria-hidden />
            </button>
            <button type="button" title="Italic (Ctrl+I)" aria-label="Italic" className={cx(st.i && 'is-on')} onClick={() => exec('italic')}>
              <Italic size={17} aria-hidden />
            </button>
            <button type="button" title="Underline (Ctrl+U)" aria-label="Underline" className={cx(st.u && 'is-on')} onClick={() => exec('underline')}>
              <Underline size={17} aria-hidden />
            </button>
            <button type="button" title="Strikethrough" aria-label="Strikethrough" className={cx(st.s && 'is-on')} onClick={() => exec('strikeThrough')}>
              <Strikethrough size={17} aria-hidden />
            </button>
            <div className="word-pick">
              <button type="button" className="word-colour" title="Highlight" aria-label="Highlight colour" onClick={() => setOpen(open === 'bg' ? null : 'bg')}>
                <Highlighter size={17} aria-hidden />
                <i style={{ background: st.bg ? `#${st.bg}` : '#FFFF00' }} />
              </button>
              {open === 'bg' && (
                <div className="word-swatches">
                  {HIGHLIGHT_COLOURS.map((c) => (
                    <button key={c} type="button" aria-label={`Highlight #${c}`} style={{ background: `#${c}` }} onClick={() => (setOpen(null), exec('hiliteColor', `#${c}`))} />
                  ))}
                  <button type="button" className="word-swatches__none" onClick={() => (setOpen(null), exec('hiliteColor', 'transparent'))}>
                    No highlight
                  </button>
                </div>
              )}
            </div>
            <div className="word-pick">
              <button type="button" className="word-colour" title="Font colour" aria-label="Font colour" onClick={() => setOpen(open === 'color' ? null : 'color')}>
                <Baseline size={17} aria-hidden />
                <i style={{ background: st.color ? `#${st.color}` : '#C00000' }} />
              </button>
              {open === 'color' && (
                <div className="word-swatches">
                  {TEXT_COLOURS.map((c) => (
                    <button key={c} type="button" aria-label={`Colour #${c}`} style={{ background: `#${c}` }} onClick={() => (setOpen(null), exec('foreColor', `#${c}`))} />
                  ))}
                  <button type="button" className="word-swatches__none" onClick={() => (setOpen(null), exec('foreColor', '#000000'))}>
                    Automatic
                  </button>
                </div>
              )}
            </div>
            <button type="button" title="Bullets" aria-label="Bullets" className={cx(st.list === 'bullet' && 'is-on')} onClick={() => setList('bullet')}>
              <List size={17} aria-hidden />
            </button>
            <button type="button" title="Numbering" aria-label="Numbering" className={cx(st.list === 'number' && 'is-on')} onClick={() => setList('number')}>
              <ListOrdered size={17} aria-hidden />
            </button>
            <button type="button" title="Align left" aria-label="Align left" className={cx(['left', 'start'].includes(st.align) && 'is-on')} onClick={() => exec('justifyLeft')}>
              <AlignLeft size={17} aria-hidden />
            </button>
            <button type="button" title="Centre" aria-label="Centre" className={cx(st.align === 'center' && 'is-on')} onClick={() => exec('justifyCenter')}>
              <AlignCenter size={17} aria-hidden />
            </button>
            <button type="button" title="Align right" aria-label="Align right" className={cx(['right', 'end'].includes(st.align) && 'is-on')} onClick={() => exec('justifyRight')}>
              <AlignRight size={17} aria-hidden />
            </button>
            <button type="button" title="Justify" aria-label="Justify" className={cx(st.align === 'justify' && 'is-on')} onClick={() => exec('justifyFull')}>
              <AlignJustify size={17} aria-hidden />
            </button>
            <span className="word-bar__gap" />
            <div className="word-pick">
              <button
                type="button"
                title="Link"
                aria-label="Link"
                className={cx(open === 'link' && 'is-on')}
                onClick={() => {
                  setLinkEdit('');
                  setOpen(open === 'link' ? null : 'link');
                }}
              >
                <Link size={17} aria-hidden />
              </button>
              {open === 'link' && <div className="word-menu word-menu--right">{linkForm}</div>}
            </div>
            <div className="word-pick">
              <button type="button" title="Label" aria-label="Label" className={cx(open === 'label' && 'is-on')} onClick={() => setOpen(open === 'label' ? null : 'label')}>
                <Tag size={17} aria-hidden />
              </button>
              {open === 'label' && (
                <div className="word-menu word-menu--right word-labels">
                  {LABELS.map((pair) => (
                    <button key={pair[0]} type="button" style={{ background: `#${pair[0]}`, color: `#${pair[1]}` }} onClick={() => setLabel(pair)}>
                      Label
                    </button>
                  ))}
                  <button type="button" className="word-labels__none" onClick={() => setLabel(null)}>
                    No label
                  </button>
                </div>
              )}
            </div>
            <div className="word-pick">
              <button
                type="button"
                title="New comment"
                aria-label="New comment"
                className={cx(open === 'comment' && 'is-on')}
                onClick={() => {
                  setNote('');
                  setOpen(open === 'comment' ? null : 'comment');
                }}
              >
                <MessageSquarePlus size={17} aria-hidden />
              </button>
              {open === 'comment' && (
                <form
                  className="word-menu word-menu--right word-comment-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addComment();
                  }}
                >
                  <textarea
                    autoFocus
                    rows={3}
                    value={commentText}
                    placeholder="Write a comment"
                    aria-label="Comment"
                    onChange={(e) => setCommentText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        addComment();
                      }
                    }}
                  />
                  {note && <p className="word-note">{note}</p>}
                  <button type="submit" className="is-primary" disabled={!commentText.trim()}>
                    Add comment
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {picBox && (
        <div className={cx('word-pic', cropping && 'is-cropping')} style={picBox}>
          {sizable && !cropping && ['nw', 'ne', 'sw', 'se'].map((h) => <span key={h} className={`word-pic__corner word-pic__corner--${h}`} onPointerDown={(e) => drag(e, h)} />)}
          {sizable && cropping && ['n', 's', 'w', 'e'].map((h) => <span key={h} className={`word-pic__side word-pic__side--${h}`} onPointerDown={(e) => drag(e, h)} />)}
          <div className="word-pic__bar" onMouseDown={noBlur}>
            {sizable && (
              <button type="button" className={cx(cropping && 'is-on')} onClick={() => setCropping((c) => !c)}>
                {cropping ? <Check size={15} aria-hidden /> : <Crop size={15} aria-hidden />}
                <span>{cropping ? 'Done' : 'Crop'}</span>
              </button>
            )}
            {sizable && (
              <>
                <button type="button" aria-label="Picture on the left" onClick={() => alignPicture('left')}>
                  <AlignLeft size={15} aria-hidden />
                </button>
                <button type="button" aria-label="Picture in the centre" onClick={() => alignPicture('center')}>
                  <AlignCenter size={15} aria-hidden />
                </button>
                <button type="button" aria-label="Picture on the right" onClick={() => alignPicture('right')}>
                  <AlignRight size={15} aria-hidden />
                </button>
              </>
            )}
            <button type="button" aria-label="Remove picture" onClick={removePicture}>
              <Trash2 size={15} aria-hidden />
            </button>
          </div>
        </div>
      )}

      {tableBox && (
        <div className="word-table-bar" style={{ left: tableBox.left + tableBox.width / 2, top: tableBox.top }} onMouseDown={noBlur} role="toolbar" aria-label="Table">
          {shaped ? (
            <>
              <button type="button" title="Row above" aria-label="Add a row above" onClick={() => addRow(false)}>
                <BetweenHorizontalStart size={16} aria-hidden />
              </button>
              <button type="button" title="Row below" aria-label="Add a row below" onClick={() => addRow(true)}>
                <BetweenHorizontalEnd size={16} aria-hidden />
              </button>
              <button type="button" title="Column left" aria-label="Add a column on the left" onClick={() => addColumn(false)}>
                <BetweenVerticalStart size={16} aria-hidden />
              </button>
              <button type="button" title="Column right" aria-label="Add a column on the right" onClick={() => addColumn(true)}>
                <BetweenVerticalEnd size={16} aria-hidden />
              </button>
              <span className="word-bar__gap" />
              <button type="button" onClick={removeRow}>
                Delete row
              </button>
              <button type="button" onClick={removeColumn}>
                Delete column
              </button>
            </>
          ) : (
            <span className="word-table-bar__note">This table’s shape can’t be changed here.</span>
          )}
          <button type="button" aria-label="Delete table" title="Delete table" onClick={removeTable}>
            <Trash2 size={16} aria-hidden />
          </button>
        </div>
      )}

      {linkBox && (
        <div className="word-link-pop" style={{ left: linkBox.left, top: linkBox.top + linkBox.height + 6 }} onMouseDown={noBlur}>
          {linkEdit !== null ? (
            linkForm
          ) : (
            <>
              <span className="word-link-pop__url" title={linkAt.getAttribute('href') || ''}>
                {linkAt.getAttribute('href') || 'No address'}
              </span>
              <button type="button" aria-label="Open link" title="Open" onClick={() => window.open(linkAt.href, '_blank', 'noopener')}>
                <ExternalLink size={15} aria-hidden />
              </button>
              <button type="button" aria-label="Change link" title="Change" onClick={() => setLinkEdit(linkAt.getAttribute('href') || '')}>
                <Pencil size={15} aria-hidden />
              </button>
              <button type="button" aria-label="Remove link" title="Remove link" onClick={() => removeLink(linkAt)}>
                <X size={15} aria-hidden />
              </button>
            </>
          )}
        </div>
      )}

      {moving && (
        <>
          {moving.at && <span className="word-drop" style={{ left: moving.at.left, top: moving.at.top, height: moving.at.height }} />}
          <img className="word-ghost" src={moving.src} alt="" style={{ left: moving.x + 12, top: moving.y + 12, width: moving.w, height: moving.h }} />
        </>
      )}

      {panel &&
        sheet &&
        createPortal(
          <aside className="word-panel" aria-label="Comments" onMouseDown={noBlur}>
            <header>
              <h3>Comments</h3>
              <button type="button" className="close-x" aria-label="Close comments" onClick={() => setPanel(false)}>
                <X size={16} aria-hidden />
              </button>
            </header>
            {commentList.length ? (
              <ul>
                {commentList.map((c) => (
                  <li key={`${c.mine ? 'n' : 'o'}${c.id}`}>
                    <button type="button" className="word-panel__card" onClick={() => showComment(c)}>
                      <span className="word-panel__who">
                        <b>{c.author || 'Someone'}</b>
                        <span>{shortDate(c.date)}</span>
                      </span>
                      {c.quote && <q>{c.quote.length > 90 ? `${c.quote.slice(0, 90)}…` : c.quote}</q>}
                      <span className="word-panel__text">{c.text}</span>
                    </button>
                    <button type="button" className="word-panel__del" aria-label="Delete comment" title="Delete comment" onClick={() => deleteComment(c)}>
                      <Trash2 size={15} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="word-panel__empty">No comments yet. Select words, then use the comment button in the bar.</p>
            )}
          </aside>,
          sheet,
        )}
    </div>
  );
}

/** Choose a table's size by moving over a grid, like Word's. */
function TableGrid({ onPick }) {
  const [hover, setHover] = useState([1, 1]);
  const [rows, setRows] = useState('3');
  const [cols, setCols] = useState('3');
  return (
    <div className="word-menu word-table-grid">
      <div className="word-table-grid__cells" onMouseLeave={() => setHover([1, 1])}>
        {Array.from({ length: 8 * 10 }, (_, i) => {
          const r = Math.floor(i / 10) + 1;
          const c = (i % 10) + 1;
          return (
            <button
              key={i}
              type="button"
              aria-label={`${r} by ${c} table`}
              className={cx(r <= hover[0] && c <= hover[1] && 'is-on')}
              onMouseEnter={() => setHover([r, c])}
              onClick={() => onPick(r, c)}
            />
          );
        })}
      </div>
      <p className="word-table-grid__size">
        {hover[0]} × {hover[1]} table
      </p>
      <form
        className="word-table-grid__exact"
        onSubmit={(e) => {
          e.preventDefault();
          const r = Math.min(60, Math.max(1, Number(rows) || 1));
          const c = Math.min(20, Math.max(1, Number(cols) || 1));
          onPick(r, c);
        }}
      >
        <input inputMode="numeric" value={rows} aria-label="Rows" onChange={(e) => setRows(e.target.value.replace(/\D/g, '').slice(0, 2))} />
        <span>rows ×</span>
        <input inputMode="numeric" value={cols} aria-label="Columns" onChange={(e) => setCols(e.target.value.replace(/\D/g, '').slice(0, 2))} />
        <span>columns</span>
        <button type="submit" className="is-primary">
          Add
        </button>
      </form>
    </div>
  );
}
