import { Fragment, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { applyRun, pieces, RUN_KEYS, toggleRun } from '../../utils/textRuns';
import { FILL_COLORS, TEXT_COLORS } from '../../utils/cellStyle';
import { linkedSpans, safeHref, settleLinks } from '../../utils/textLinks';
import { splitMatches } from '../../utils/tableView';
import { cx } from '../../utils/cx';

/**
 * The cell being typed in, when part of its text can be styled: select a line or a word, then Bold, Italic,
 * Underline, Strike, Font colour or Highlight in the ribbon (or Ctrl+B/I/U) style just that. The ribbon finds the
 * open editor here; with nothing selected in it, the ribbon styles whole cells as before.
 */
export const richEditing = { current: null };

/** Where the selection is in the cell being typed in, with its styles: { spans, length, from, to }, or null. */
let selected = null;
const watchers = new Set();
const tell = (next) => {
  if (JSON.stringify(next) === JSON.stringify(selected)) return;
  selected = next;
  watchers.forEach((w) => w());
};
const watch = (w) => {
  watchers.add(w);
  return () => watchers.delete(w);
};
/** The selected words of the open editor, for the ribbon to show their colours. */
export const useSelectedText = () => useSyncExternalStore(watch, () => selected);

/** The CSS of a styled piece of text. */
export function runCss(style) {
  const css = {};
  if (style.b) css.fontWeight = 700;
  if (style.i) css.fontStyle = 'italic';
  if (style.link) css.color = 'var(--accent-text)';
  const lines = [(style.u || style.link) && 'underline', style.s && 'line-through'].filter(Boolean);
  if (lines.length) css.textDecoration = lines.join(' ');
  if (style.color && TEXT_COLORS[style.color]) css.color = TEXT_COLORS[style.color];
  if (style.fill && FILL_COLORS[style.fill]) {
    css.background = FILL_COLORS[style.fill];
    css.borderRadius = '3px';
    css.boxDecorationBreak = 'clone';
    css.WebkitBoxDecorationBreak = 'clone';
  }
  return css;
}

/** Shows a cell's text with the styles and links on its parts, and what is searched for marked. */
export function RichText({ text, spans, search }) {
  let at = 0;
  // Each stretch of the search with where it starts and ends.
  const marks = (search ? splitMatches(text, search.find, search) : []).map((m) => ({ match: m.match, from: at, to: (at += m.text.length) }));
  at = 0;
  return pieces(text, linkedSpans(text, spans)).map((p, i) => {
    const from = at;
    const to = (at += p.text.length);
    const shown = marks.length
      ? marks.map((m, n) => {
          if (m.to <= from || m.from >= to) return null;
          const part = text.slice(Math.max(from, m.from), Math.min(to, m.to));
          return m.match ? <mark key={n}>{part}</mark> : <Fragment key={n}>{part}</Fragment>;
        })
      : p.text;
    const href = safeHref(p.style.link);
    // The table opens it (useTableSelection), as it decides what a click on a cell does.
    if (href)
      return (
        <a key={i} className="text-link" href={href} title={href} tabIndex={-1} draggable={false} style={runCss(p.style)}>
          {shown}
        </a>
      );
    return Object.keys(p.style).length ? (
      <span key={i} style={runCss(p.style)}>
        {shown}
      </span>
    ) : (
      <Fragment key={i}>{shown}</Fragment>
    );
  });
}

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cssText = (style) =>
  Object.entries(runCss(style))
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`).replace(/^webkit/, '-webkit')}:${v}`)
    .join(';');

function html(text, spans) {
  const parts = pieces(text, spans).map((p) => {
    if (!Object.keys(p.style).length) return esc(p.text);
    // A link is a real one, so the browser itself keeps what is typed next to it out of it.
    const href = safeHref(p.style.link);
    const tag = href ? 'a' : 'span';
    return `<${tag}${href ? ` href="${esc(href)}"` : ''} data-run='${esc(JSON.stringify(p.style))}' style="${cssText(p.style)}">${esc(p.text)}</${tag}>`;
  });
  // The caret can only stand on an empty last line when a line break follows it (read() leaves that one out).
  return parts.join('') + (text.endsWith('\n') ? '<br>' : '');
}

/** The text and the style of each character, read back from what is in the editor. */
function read(root) {
  let text = '';
  const styles = [];
  const walk = (node, style) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const t = child.data.replace(/\u00a0/g, ' ');
        text += t;
        for (let i = 0; i < t.length; i += 1) styles.push(style);
      } else if (child.nodeName === 'BR') {
        // A line break the browser added at the very end only keeps the caret on an empty last line.
        if (child.nextSibling || child.parentNode !== root) {
          text += '\n';
          styles.push({});
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const block = child.nodeName === 'DIV' || child.nodeName === 'P';
        if (block && text && !text.endsWith('\n')) {
          text += '\n';
          styles.push({});
        }
        let own = style;
        if (child.dataset?.run) {
          try {
            own = { ...style, ...JSON.parse(child.dataset.run) };
          } catch {
            // not one of ours
          }
        }
        walk(child, own);
      }
    }
  };
  walk(root, {});
  let spans = [];
  for (const key of RUN_KEYS) {
    let start = -1;
    for (let i = 0; i <= styles.length; i += 1) {
      const v = i < styles.length ? styles[i][key] : undefined;
      const prev = start >= 0 ? styles[start][key] : undefined;
      if (start >= 0 && v !== prev) {
        spans = applyRun(spans, text.length, start, i, { [key]: prev });
        start = -1;
      }
      if (start < 0 && v) start = i;
    }
  }
  return { text, spans };
}

/** Where a point in the editor is, counted in characters of its text. */
function offsetOf(root, node, offset) {
  const range = document.createRange();
  range.setStart(root, 0);
  range.setEnd(node, offset);
  const box = document.createElement('div');
  box.appendChild(range.cloneContents());
  return read(box).text.length;
}

/** The character at a point of the screen, or null when the point isn't on the editor. */
function offsetFromPoint(root, { x, y }) {
  const pos = document.caretPositionFromPoint?.(x, y);
  const range = pos ? null : document.caretRangeFromPoint?.(x, y);
  const node = pos ? pos.offsetNode : range?.startContainer;
  return node && root.contains(node) ? offsetOf(root, node, pos ? pos.offset : range.startOffset) : null;
}

/** The node and offset at a character of the editor's text. */
function pointAt(root, index) {
  let left = index;
  let last = { node: root, offset: 0 };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) {
      if (left <= n.data.length) return { node: n, offset: left };
      left -= n.data.length;
      last = { node: n, offset: n.data.length };
    } else if (n.nodeName === 'BR') {
      if (left === 0) return { node: n.parentNode, offset: [...n.parentNode.childNodes].indexOf(n) };
      left -= 1;
      last = { node: n.parentNode, offset: [...n.parentNode.childNodes].indexOf(n) + 1 };
    }
  }
  return last;
}

/**
 * Typing in a text cell with styles on parts of it. Enter saves, Shift+Enter starts a new line, Escape cancels;
 * clicking outside the cell (but not on the ribbon) saves too. `onSave(text, spans)`. `cell` says which cell it is, and
 * `onLink` asks for a link (Ctrl+K). `at` ({ x, y }) is where the cell was clicked: the caret starts there, else at the end.
 */
export function RichCellEditor({ value, spans, label, className, cell, at, onSave, onClose, onLink }) {
  const ref = useRef(null);
  const model = useRef({ text: value, spans: spans || [] });
  const range = useRef(null); // the last selection in the editor: { from, to }
  const done = useRef(false);

  const render = (text, next, select) => {
    const el = ref.current;
    el.innerHTML = html(text, next) || '';
    model.current = { text, spans: next };
    if (select) {
      const sel = window.getSelection();
      const a = pointAt(el, select.from);
      const b = pointAt(el, select.to);
      const r = document.createRange();
      r.setStart(a.node, a.offset);
      r.setEnd(b.node, b.offset);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  };

  /** What is typed so far. Text typed next to a link is taken out of it (not halfway through a word a keyboard is still suggesting). */
  const sync = ({ show = false, undo = false } = {}) => {
    const el = ref.current;
    const { text, spans: typed } = read(el);
    const old = model.current;
    if (undo) {
      model.current = { text, spans: typed };
      return model.current;
    }
    const sel = window.getSelection();
    const caret = sel.rangeCount && el.contains(sel.focusNode) ? offsetOf(el, sel.focusNode, sel.focusOffset) : undefined;
    const next = settleLinks(text, typed, old.text, old.spans, caret);
    model.current = { text, spans: next };
    const links = (list) => JSON.stringify(list.filter((s) => s.link).map((s) => [s.from, s.to, s.link]));
    if (show && caret !== undefined && links(next) !== links(typed)) render(text, next, { from: caret, to: caret });
    return model.current;
  };

  const finish = (save, enter = false) => {
    if (done.current) return;
    done.current = true;
    tell(null);
    richEditing.current = null;
    if (save) {
      const { text, spans: next } = sync();
      if (text !== value || JSON.stringify(next) !== JSON.stringify(spans || [])) onSave(text, next);
    }
    onClose?.(enter);
  };

  useLayoutEffect(() => {
    const el = ref.current;
    render(value, spans || []);
    const start = (at && offsetFromPoint(el, at)) ?? value.length; // before focus, which may scroll
    el.focus();
    render(value, spans || [], { from: start, to: start });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = ref.current;
    const remember = () => {
      const sel = window.getSelection();
      if (!sel.rangeCount || !el.contains(sel.anchorNode)) return;
      const r = sel.getRangeAt(0);
      const a = offsetOf(el, r.startContainer, r.startOffset);
      const b = offsetOf(el, r.endContainer, r.endOffset);
      range.current = { from: Math.min(a, b), to: Math.max(a, b) };
      const { text, spans: now } = read(el);
      tell({ spans: now, length: text.length, ...range.current });
    };
    // Styling the selection, for the ribbon (and Ctrl+B/I/U).
    const style = (change) => {
      const sel = range.current;
      if (!sel || sel.to <= sel.from) return false;
      const { text, spans: now } = read(el);
      render(text, change(now, text.length, sel.from, sel.to), sel);
      el.focus();
      remember();
      return true;
    };
    richEditing.current = {
      cell,
      /** What is typed so far and the words selected in it (or where the caret is), then saves and closes: for the link dialog. */
      take: () => {
        remember(); // the browser tells of a moved caret a moment late
        const now = sync();
        const sel = range.current;
        finish(true);
        const caret = sel ? Math.min(sel.to, now.text.length) : now.text.length;
        // Just opened, nothing typed: the same as only choosing the cell.
        const fresh = now.text === value && caret === value.length && !/\s$/.test(value);
        return { ...now, range: sel && sel.to > sel.from ? sel : null, caret: fresh ? null : caret };
      },
      hasRange: () => !!range.current && range.current.to > range.current.from,
      apply: (patch) => style((now, n, from, to) => applyRun(now, n, from, to, patch)),
      toggle: (key) => style((now, n, from, to) => toggleRun(now, n, from, to, key)),
    };
    // A click anywhere but the editor, the ribbon or a pop-up saves and closes it.
    const outside = (e) => {
      if (el.contains(e.target) || e.target.closest?.('.ribbon, [data-popup], .popup')) return;
      finish(true);
    };
    remember();
    document.addEventListener('selectionchange', remember);
    document.addEventListener('pointerdown', outside, true);
    return () => {
      document.removeEventListener('selectionchange', remember);
      document.removeEventListener('pointerdown', outside, true);
      if (richEditing.current?.hasRange && !done.current) {
        richEditing.current = null;
        tell(null);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={ref}
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      className={cx('cell-input cell-rich', className)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          return finish(false);
        }
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (e.shiftKey) {
            document.execCommand('insertLineBreak');
            return undefined;
          }
          return finish(true, true);
        }
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k' && onLink) {
          e.preventDefault();
          return onLink();
        }
        const key = { b: 'b', i: 'i', u: 'u' }[(e.ctrlKey || e.metaKey) && !e.altKey ? e.key.toLowerCase() : ''];
        if (key) {
          e.preventDefault();
          richEditing.current?.toggle(key);
        }
        return undefined;
      }}
      onPaste={(e) => {
        // Plain text only: styles come from the ribbon, not from what was copied.
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      }}
      onInput={(e) => sync({ show: !e.nativeEvent.isComposing, undo: /^history/.test(e.nativeEvent.inputType) })}
      onCompositionEnd={() => sync({ show: true })}
      onBlur={() => {
        // The ribbon keeps the focus where it is; anything else that takes it ends the editing.
        setTimeout(() => {
          const a = document.activeElement;
          if (done.current || ref.current?.contains(a) || a?.closest?.('.ribbon, [data-popup], .popup')) return;
          finish(true);
        }, 0);
      }}
    />
  );
}
