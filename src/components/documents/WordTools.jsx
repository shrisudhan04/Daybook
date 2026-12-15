import { useEffect, useRef, useState } from 'react';
import {
  AArrowDown,
  AArrowUp,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Check,
  ChevronDown,
  Crop,
  Highlighter,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Paintbrush,
  Redo2,
  Strikethrough,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import { cx } from '../../utils/cx';
import { formatOf, paintPicture, pointsOf } from './wordEditing';

const FONTS = ['Calibri', 'Aptos', 'Arial', 'Cambria', 'Candara', 'Century Gothic', 'Consolas', 'Courier New', 'Garamond', 'Georgia', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
const TEXT_COLOURS = ['000000', '404040', '7F7F7F', 'C00000', 'FF0000', 'FFC000', 'FFFF00', '92D050', '00B050', '00B0F0', '0070C0', '002060', '7030A0', '2F55D4', 'E36C09', '943634'];
const HIGHLIGHT_COLOURS = ['FFFF00', '00FF00', '00FFFF', 'FF00FF', '0000FF', 'FF0000', '000080', '008080', '008000', '800080', '800000', '808000', '808080', 'C0C0C0', '000000'];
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
      keep();
      if (dragging.current) return;
      const s = window.getSelection();
      if (painter.current && s.rangeCount && !s.isCollapsed && editableAt(s.anchorNode)) return;
      place();
    };
    const onDown = (e) => {
      if (e.button !== 0) return;
      dragging.current = true;
      if (!e.target.closest?.('.word-bar')) setOpen(null);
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
    const onKey = (e) => {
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
    window.addEventListener('mouseup', onUp);
    node.addEventListener('touchstart', onTouch, { passive: true });
    node.addEventListener('paste', onPaste);
    node.addEventListener('drop', onDrop);
    node.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('selectionchange', onSelection);
      node.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      node.removeEventListener('touchstart', onTouch);
      node.removeEventListener('paste', onPaste);
      node.removeEventListener('drop', onDrop);
      node.removeEventListener('keydown', onKey, true);
    };
  });

  // The picture's handles follow it as the page scrolls or zooms.
  useEffect(() => {
    if (!pic) return undefined;
    let frame = 0;
    const tick = () => {
      redraw((n) => n + 1);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [pic]);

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

  async function addPicture(file) {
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
      const w = Math.round(Math.min(img.naturalWidth, Math.max(80, room || 600)));
      const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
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
      holder.innerHTML = `<span class="ve-img" contenteditable="false" data-new-img="${id}" data-w="${w}" data-h="${h}" data-crop="0,0,0,0"><img src="${url}" alt=""></span>`;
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

  const noBlur = (e) => {
    if (e.target.tagName !== 'INPUT') e.preventDefault();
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

  return (
    <div ref={wrap} className="word-tools">
      <div className="word-strip" onMouseDown={noBlur}>
        <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={() => exec('undo')}>
          <Undo2 size={17} aria-hidden />
        </button>
        <button type="button" title="Redo (Ctrl+Y)" aria-label="Redo" onClick={() => exec('redo')}>
          <Redo2 size={17} aria-hidden />
        </button>
        <span className="word-strip__gap" />
        <button type="button" className="word-strip__wide" onClick={() => fileInput.current?.click()}>
          <ImagePlus size={17} aria-hidden />
          <span>Picture</span>
        </button>
        <span className="word-strip__hint">Select words to format them.</span>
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
    </div>
  );
}
