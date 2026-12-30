import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ClipboardPaste, MessageSquareText, Columns3, Copy, Eraser, ExternalLink, EyeOff, Grid2x2Plus, Heading, ImagePlus, Link2, Pencil, TableCellsMerge, TableCellsSplit, Rows3, Scissors, TableColumnsSplit, TableRowsSplit } from 'lucide-react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Popup } from '../ui/Popup';
import { cx } from '../../utils/cx';
import { isSection } from '../../utils/tables';
import {
  addColumns,
  addRows,
  clearCells,
  copyText,
  deleteColumns,
  deleteRows,
  fillCells,
  headingsToRows,
  mergeCells,
  rowsToHeadings,
  unmergeCells,
  parseClipboard,
  pasteGrid,
  restoreTable,
  shiftDown,
  shiftLeft,
  shiftRight,
  shiftUp,
} from '../../utils/tableEdits';
import { editTable } from '../../services/moduleService';
import { allHave, pasteStyle, styleCells } from '../../utils/cellStyle';
import { storeImages, withImages } from '../../services/cellImageService';
import { MenuIcon } from '../ui/MenuIcon';
import { formulaPick } from './formulaInput';
import { isFormula } from '../../utils/formulas';
import { linksIn } from '../../utils/textLinks';
import { runsOf } from '../../utils/textRuns';
import { openLink } from '../../platform/files';
import { followDrag } from '../../utils/dragScroll';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const mod = (e) => e.ctrlKey || e.metaKey;
// Where someone is typing: clicks, drags, copy and paste in there belong to the text, not to the cells.
const TYPING = 'textarea, input, [contenteditable="true"]';

/**
 * Excel's way of working in a Onedesk table, without changing how it looks.
 * A click selects a cell (a second click, a double-click, Enter, F2 or typing edits it); drag or Shift for a range;
 * a column's name selects the column, the space at a row's end selects the row; Ctrl+A everything.
 * Delete clears, Ctrl+C / X / V copy, cut and paste (with Excel too), Ctrl+− and Ctrl++ ask what to delete or insert,
 * A click on a link in a cell opens it; Ctrl+K puts one there (`onLink`). Ctrl+Z / Ctrl+Y undo and redo. Right-click (or hold on a phone) opens the same as a menu.
 *
 * `rows`: the rows as shown; `onEdit(rowId, colId, seed)` opens a cell for typing (seed: the key typed, or null;
 * a fourth argument { x, y } is where it was clicked, so the caret starts there).
 * `hidden`: the indexes of hidden columns, which the arrow keys step over; `onHide(colIds)` hides columns.
 */
const NONE = new Set();

export function useTableSelection({ entry, rows, hidden = NONE, onHide, onEdit, onLink, onComment, onError, onDone }) {
  const { id, table } = entry;
  const columns = table.columns;
  const [sel, setSel] = useState(null); // { a: [r, c], f: [r, c], kind: 'cells' | 'rows' | 'cols' }
  const [menu, setMenu] = useState(null); // { x, y }
  const [ask, setAsk] = useState(null); // 'delete' | 'insert'
  const grid = useRef(null);
  const drag = useRef(false);
  const tap = useRef(null); // a finger put on a cell: [r, c], until it is held (menu) or lifted (edit)
  const held = useRef(false); // the finger was held on a cell: letting go opens no link
  const history = useRef({ undo: [], redo: [] });
  const painter = useRef(null); // { style, armed }: armed once the click that picked it up is over
  const [painting, setPainting] = useState(false);
  const pickedRef = useRef(null);
  const filling = useRef(null); // the fill handle being dragged: { from: rect }
  const [fill, setFillState] = useState(null); // while dragging: { dir, r0, r1, c0, c1 } (the new cells)
  const fillNow = useRef(null);
  const setFill = (v) => {
    fillNow.current = v;
    setFillState(v);
  };
  const [lastFill, setLastFill] = useState(null); // after: { source, target, dir, mode, before, at: [r, c] }
  const latest = useRef(table);
  latest.current = table;

  const lastRow = rows.length - 1;
  const lastCol = columns.length - 1;
  const rect = sel && {
    r0: sel.kind === 'cols' ? 0 : clamp(Math.min(sel.a[0], sel.f[0]), 0, lastRow),
    r1: sel.kind === 'cols' ? lastRow : clamp(Math.max(sel.a[0], sel.f[0]), 0, lastRow),
    c0: sel.kind === 'rows' ? 0 : clamp(Math.min(sel.a[1], sel.f[1]), 0, lastCol),
    c1: sel.kind === 'rows' ? lastCol : clamp(Math.max(sel.a[1], sel.f[1]), 0, lastCol),
  };
  // Columns picked one by one with Ctrl+click on their names (sel.cols): they need not sit side by side.
  const colPicks = sel?.kind === 'cols' && sel.cols?.length ? new Set(sel.cols.filter((c) => c <= lastCol)) : null;
  const inCols = (c) => (colPicks ? colPicks.has(c) : !!rect && c >= rect.c0 && c <= rect.c1);
  const picked =
    rect && rows.length
      ? {
          rows: rows.slice(rect.r0, rect.r1 + 1).map((r) => r.id),
          cols: colPicks ? columns.filter((_, i) => colPicks.has(i)).map((c) => c.id) : columns.slice(rect.c0, rect.c1 + 1).map((c) => c.id),
        }
      : null;
  pickedRef.current = picked;
  const active = sel && rows.length ? [clamp(sel.a[0], 0, lastRow), clamp(sel.a[1], 0, lastCol)] : null;

  // Clicking anywhere outside the table ends the selection, as leaving a sheet does.
  useEffect(() => {
    if (!sel) return undefined;
    const away = (e) => {
      if (grid.current?.contains(e.target) || e.target.closest?.('[data-popup], [role="dialog"], [data-keeps-selection]')) return;
      setSel(null);
    };
    const up = () => {
      drag.current = false;
      // The format painter puts its style on what you just selected.
      const paint = painter.current;
      if (paint && paint.armed && pickedRef.current) {
        painter.current = null;
        setPainting(false);
        const target = pickedRef.current;
        perform((t, now) => pasteStyle(t, target, paint.style, now));
      } else if (paint) paint.armed = true;
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('pointerup', up);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('pointerup', up);
    };
  }, [!!sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const commentActive = () => active && !isSection(rows[active[0]]) && onComment(rows[active[0]].id, columns[active[1]].id);
  const focusGrid = () => grid.current?.focus({ preventScroll: true });

  // Dragging the fill handle: the cell it has reached (mouse or finger) says how far, and which way, to fill.
  const fillTo = (r, c) => {
    const from = filling.current?.from;
    if (!from) return;
    const below = r - from.r1;
    const above = from.r0 - r;
    const right = c - from.c1;
    const left = from.c0 - c;
    const v = Math.max(below, above);
    const h = Math.max(right, left);
    if (v <= 0 && h <= 0) setFill({ dir: null });
    else if (v >= h) setFill(below > 0 ? { dir: 'down', r0: from.r1 + 1, r1: r, c0: from.c0, c1: from.c1 } : { dir: 'up', r0: r, r1: from.r0 - 1, c0: from.c0, c1: from.c1 });
    else setFill(right > 0 ? { dir: 'right', r0: from.r0, r1: from.r1, c0: from.c1 + 1, c1: c } : { dir: 'left', r0: from.r0, r1: from.r1, c0: c, c1: from.c0 - 1 });
  };
  useEffect(() => {
    if (!fill && !filling.current) return undefined;
    const up = () => {
      const from = filling.current?.from;
      filling.current = null;
      const f = fillNow.current;
      setFill(null);
      {
        if (from && f?.dir) {
          const area = (q) => ({ rows: rows.slice(q.r0, q.r1 + 1).map((x) => x.id), cols: columns.slice(q.c0, q.c1 + 1).map((x) => x.id) });
          const source = area(from);
          const target = area(f);
          const before = latest.current;
          perform((t, now) => fillCells(t, source, target, f.dir, 'auto', now));
          // Which of Excel's options that was: a copy, or a series.
          const copied = JSON.stringify(fillCells(before, source, target, f.dir, 'copy', 'x').rows) === JSON.stringify(fillCells(before, source, target, f.dir, 'auto', 'x').rows);
          const all = { r0: Math.min(from.r0, f.r0), r1: Math.max(from.r1, f.r1), c0: Math.min(from.c0, f.c0), c1: Math.max(from.c1, f.c1) };
          setSel({ a: [from.r0, from.c0], f: [all.r1, all.c1], kind: 'cells' });
          setLastFill({ source, target, dir: f.dir, mode: copied ? 'copy' : 'series', before, at: [all.r1, all.c1] });
        }
      }
    };
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    return () => {
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
    };
  }, [!!fill]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Fill options, as Excel's button after a fill: does it again from the table as it was, as one undo step. */
  const refill = (mode) => {
    if (!lastFill) return;
    const { source, target, dir, before } = lastFill;
    perform((t, now) => fillCells(restoreTable(t, before, now), source, target, dir, mode, now), null, { replace: true });
    setLastFill({ ...lastFill, mode });
    focusGrid();
  };

  /** Pictures into the active cell (pasted, dropped or chosen). */
  const addImages = async (files) => {
    if (!active) return;
    const row = rows[active[0]];
    if (isSection(row)) {
      onError(new Error('Pick a cell, not a heading, for the picture.'));
      return;
    }
    const col = columns[active[1]];
    try {
      const images = await storeImages(id, files);
      await perform((t, now) => withImages(t, row.id, col.id, images, now), images.length === 1 ? 'Picture added. Its icon opens it.' : `${images.length} pictures added. The icon opens them.`);
    } catch (err) {
      onError(err);
    }
  };
  const chooseImages = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = true;
    input.onchange = () => input.files?.length && addImages(input.files);
    input.click();
  };

  /** Runs an action as one step that Ctrl+Z can take back. */
  const perform = async (change, message, { replace = false } = {}) => {
    const before = latest.current;
    try {
      await editTable(id, (t) => change(t, new Date().toISOString()));
      if (!replace) history.current.undo.push(before); // a redone fill keeps the one undo step it had
      history.current.redo = [];
      if (message) onDone?.(message);
    } catch (err) {
      onError(err);
    }
  };
  /** For edits made in a cell itself (typing, a status), so Ctrl+Z takes them back too. */
  const remember = () => {
    history.current.undo.push(latest.current);
    history.current.redo = [];
  };
  const undo = async (redo = false) => {
    const from = redo ? history.current.redo : history.current.undo;
    const to = redo ? history.current.undo : history.current.redo;
    const target = from.pop();
    if (!target) return;
    const now = latest.current;
    try {
      await editTable(id, (t) => restoreTable(t, target, new Date().toISOString()));
      to.push(now);
    } catch (err) {
      from.push(target);
      onError(err);
    }
  };

  const shownIds = () => rows.map((r) => r.id);

  const copy = async (cut = false) => {
    if (!picked) return;
    const text = copyText(latest.current, picked);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      onError(new Error('Copying needs the clipboard, which this window refused.'));
      return;
    }
    if (cut) perform((t, now) => clearCells(t, picked, now));
  };
  const paste = async (text) => {
    if (!active) return;
    let got = text;
    if (got == null) {
      try {
        got = await navigator.clipboard.readText();
      } catch {
        onError(new Error('Use Ctrl+V to paste here: this window may not read the clipboard from a menu.'));
        return;
      }
    }
    if (!got) return;
    const cells = parseClipboard(got);
    const start = rows[active[0]];
    const startRow = isSection(start) ? rows.slice(active[0]).find((r) => !isSection(r)) : start;
    let skipped = 0;
    await perform((t, now) => {
      const done = pasteGrid(t, cells, startRow?.id ?? null, columns[active[1]].id, shownIds(), now);
      skipped = done.skipped;
      return done.table;
    });
    setSel({ a: active, f: [active[0] + cells.length - 1, active[1] + Math.max(...cells.map((r) => r.length)) - 1], kind: 'cells' });
    if (skipped) onError(new Error(`${skipped === 1 ? '1 cell was' : `${skipped} cells were`} left out: the column doesn't take that value.`));
  };

  const doDelete = (how) => {
    if (!picked) return;
    setAsk(null);
    if (how === 'up') perform((t, now) => shiftUp(t, picked, shownIds(), now));
    if (how === 'left') perform((t, now) => shiftLeft(t, picked, now));
    if (how === 'row') perform((t, now) => deleteRows(t, picked.rows, now), picked.rows.length === 1 ? 'Row deleted. Ctrl+Z brings it back.' : `${picked.rows.length} rows deleted. Ctrl+Z brings them back.`);
    if (how === 'col') perform((t, now) => deleteColumns(t, picked.cols, now), picked.cols.length === 1 ? 'Column deleted. Ctrl+Z brings it back.' : `${picked.cols.length} columns deleted. Ctrl+Z brings them back.`);
    focusGrid(); // the selection stays where it was, on what moved into its place
  };
  const doInsert = (how) => {
    if (!picked) return;
    setAsk(null);
    const above = rect.r0 > 0 ? rows[rect.r0 - 1].id : null;
    if (how === 'down') perform((t, now) => shiftDown(t, picked, shownIds(), now));
    if (how === 'right') perform((t, now) => shiftRight(t, picked, now));
    if (how === 'row') perform((t, now) => addRows(t, above, picked.rows.length, now).table);
    if (how === 'col') perform((t, now) => addColumns(t, colPicks ? Math.min(...colPicks) : rect.c0, picked.cols.length, now).table);
    focusGrid();
  };
  // Whole rows or columns selected: Ctrl+− and Ctrl++ act at once, as in Excel.
  const askDelete = () => (sel?.kind === 'rows' ? doDelete('row') : sel?.kind === 'cols' ? doDelete('col') : setAsk('delete'));
  const askInsert = () => (sel?.kind === 'rows' ? doInsert('row') : sel?.kind === 'cols' ? doInsert('col') : setAsk('insert'));

  const editActive = (seed = null, at = null) => {
    if (!active) return;
    const row = rows[active[0]];
    if (isSection(row)) return;
    onEdit(row.id, columns[active[1]].id, seed, at);
  };

  // The nearest shown column from c, looking the way you move first.
  const shownCol = (c, step) => {
    for (let x = c; x >= 0 && x <= lastCol; x += step) if (!hidden.has(x)) return x;
    for (let x = c; x >= 0 && x <= lastCol; x -= step) if (!hidden.has(x)) return x;
    return c;
  };
  // Hiding columns that hold the selection moves it to the nearest shown cell, so keys never act on what you can't see.
  const hiddenKey = [...hidden].sort((x, y) => x - y).join();
  useEffect(() => {
    if (!sel || !hidden.size || !rect) return;
    const cols = colPicks ? [...colPicks] : Array.from({ length: rect.c1 - rect.c0 + 1 }, (_, i) => rect.c0 + i);
    if (!cols.some((c) => hidden.has(c)) && !hidden.has(sel.a[1])) return;
    const left = cols.filter((c) => !hidden.has(c));
    if (sel.kind === 'cols' && left.length) {
      setSel({ a: [0, left[0]], f: [lastRow, left[0]], kind: 'cols', cols: left.length > 1 ? left : undefined });
      return;
    }
    const at = [sel.a[0], shownCol(sel.a[1], 1)];
    setSel({ a: at, f: at, kind: 'cells' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hiddenKey]);
  const move = (dr, dc, extend) => {
    if (!sel) return;
    const base = extend ? sel.f : sel.a;
    const next = [clamp(base[0] + dr, 0, lastRow), shownCol(clamp(base[1] + dc, 0, lastCol), dc < 0 ? -1 : 1)];
    setSel(extend ? { ...sel, f: next, cols: undefined, kind: sel.kind === 'cells' ? 'cells' : sel.kind } : { a: next, f: next, kind: 'cells' });
    requestAnimationFrame(() => grid.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  };

  const onKeyDown = (e) => {
    if (e.target.closest(`${TYPING}, [data-popup]`) || document.body.classList.contains('has-modal')) return;
    const k = e.key;
    if (!['Control', 'Shift', 'Meta', 'Alt'].includes(k)) setLastFill(null);
    const handled = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    // Undo works with or without a selection, as long as the table has the keyboard.
    if (mod(e) && k.toLowerCase() === 'z') return handled(), undo(e.shiftKey);
    if (mod(e) && k.toLowerCase() === 'y') return handled(), undo(true);
    if (!sel) return undefined;
    if (mod(e) && !e.shiftKey && ['b', 'i', 'u'].includes(k.toLowerCase()) && picked) {
      const key = k.toLowerCase();
      const on = allHave(latest.current, picked, key);
      return handled(), perform((t, now) => styleCells(t, picked, { [key]: on ? null : true }, now));
    }
    if (mod(e) && !e.shiftKey && k.toLowerCase() === 'k' && onLink) return handled(), onLink();
    if (mod(e) && k.toLowerCase() === 'a') return handled(), setSel({ a: [0, shownCol(0, 1)], f: [lastRow, lastCol], kind: 'cells' });
    if (mod(e) && (k === '-' || k === '_')) return handled(), askDelete();
    if (mod(e) && (k === '+' || k === '=')) return handled(), askInsert();
    if (mod(e) && k === ' ') return handled(), setSel({ ...sel, kind: 'cols' });
    if (e.shiftKey && k === ' ' && !mod(e)) return handled(), setSel({ ...sel, kind: 'rows' });
    if (k === 'ArrowDown') return handled(), move(mod(e) ? lastRow : 1, 0, e.shiftKey);
    if (k === 'ArrowUp') return handled(), move(mod(e) ? -lastRow : -1, 0, e.shiftKey);
    if (k === 'ArrowRight') return handled(), move(0, mod(e) ? lastCol : 1, e.shiftKey);
    if (k === 'ArrowLeft') return handled(), move(0, mod(e) ? -lastCol : -1, e.shiftKey);
    if (k === 'Tab') return handled(), move(0, e.shiftKey ? -1 : 1, false);
    if (k === 'F2' && e.shiftKey && onComment) return handled(), commentActive();
    if (k === 'Enter' || k === 'F2') return handled(), editActive();
    if (k === 'Escape') return handled(), setSel(null);
    if (k === 'Delete' || k === 'Backspace') return handled(), picked && perform((t, now) => clearCells(t, picked, now));
    if (k.length === 1 && !mod(e) && !e.altKey) return handled(), editActive(k);
    return undefined;
  };

  /** Props for a cell's <td>. */
  const cellProps = (r, c) => {
    const isSel = !!rect && r >= rect.r0 && r <= rect.r1 && inCols(c);
    const isActive = !!active && active[0] === r && active[1] === c;
    const timer = { t: null };
    return {
      'data-cell': `${r}:${c}`,
      className: cx(isSel && 'is-sel', isActive && 'is-active', fill?.dir && r >= fill.r0 && r <= fill.r1 && c >= fill.c0 && c <= fill.c1 && 'is-fill'),
      onMouseDown: (e) => {
        if (formulaPick.current) e.preventDefault(); // keeps the formula bar in focus
      },
      onPointerDown: (e) => {
        // Typing a formula in the formula bar: the click adds this cell's name to it.
        if (formulaPick.current && e.button === 0) {
          e.preventDefault();
          formulaPick.current(r, c, e.shiftKey);
          return;
        }
        if (e.button !== 0 && e.button !== 2) return;
        // Pop-ups opened from a cell pass their clicks up to it (React does that through portals): not a cell click.
        if (!e.currentTarget.contains(e.target) || e.target.closest(`${TYPING}, .mtable__resize, .fill-handle, .fill-options, .cell-img, [data-popup]`)) return;
        setLastFill(null);
        held.current = false;
        if (e.pointerType === 'touch') {
          // A tap edits as before; holding selects the cell and opens the menu.
          const { clientX: x, clientY: y } = e;
          tap.current = [r, c];
          clearTimeout(timer.t);
          timer.t = setTimeout(() => {
            tap.current = null;
            held.current = true;
            setSel({ a: [r, c], f: [r, c], kind: 'cells' });
            setMenu({ x, y });
            navigator.vibrate?.(15);
          }, 500);
          const stop = () => clearTimeout(timer.t);
          const moved = () => {
            stop();
            tap.current = null; // scrolling, not tapping
          };
          e.currentTarget.addEventListener('pointerup', stop, { once: true });
          e.currentTarget.addEventListener('pointercancel', moved, { once: true });
          return;
        }
        if (e.button === 2) {
          // Right-click inside the selection keeps it; elsewhere it selects that cell first, as Excel does.
          if (!isSel) setSel({ a: [r, c], f: [r, c], kind: 'cells' });
          return;
        }
        const wasActive = isActive && rect.r0 === rect.r1 && rect.c0 === rect.c1;
        if (e.shiftKey && sel) setSel({ ...sel, f: [r, c], kind: 'cells' });
        else setSel({ a: [r, c], f: [r, c], kind: 'cells' });
        drag.current = !e.shiftKey;
        // Past the table's edge it scrolls that way, and the selection goes on.
        if (drag.current) followDrag(grid.current, e, (fr, fc) => drag.current && setSel((s) => (!s || (s.kind === 'cells' && s.f[0] === fr && s.f[1] === fc) ? s : { ...s, f: [fr, fc], kind: 'cells' })));
        const interactive = e.target.closest('button, [role="combobox"], .status-pick, .cell-date');
        if (!interactive) {
          e.preventDefault(); // no text selection while dragging over cells
          focusGrid();
          if (wasActive && !e.shiftKey && !e.target.closest('a.text-link')) editActive(null, { x: e.clientX, y: e.clientY });
        }
      },
      onClick: (e) => {
        const t = tap.current;
        tap.current = null;
        const link = e.target.closest('a.text-link');
        if (link) {
          e.preventDefault(); // opened here, in the default browser, never inside Onedesk
          if (!formulaPick.current && !held.current && !e.shiftKey) openLink(link.getAttribute('href')).catch(onError);
          return;
        }
        if (!t || t[0] !== r || t[1] !== c || e.target.closest(`button, ${TYPING}`)) return;
        const row = rows[r];
        if (!isSection(row)) onEdit(row.id, columns[c].id, null, { x: e.clientX, y: e.clientY });
      },
      onPointerEnter: () => {
        if (drag.current && sel) setSel((s) => s && { ...s, f: [r, c], kind: 'cells' });
      },
      onDoubleClick: (e) => {
        if (e.target.closest(`button, a.text-link, ${TYPING}`)) return;
        setSel({ a: [r, c], f: [r, c], kind: 'cells' });
        const row = rows[r];
        if (!isSection(row)) onEdit(row.id, columns[c].id, null, { x: e.clientX, y: e.clientY });
      },
      onContextMenu: (e) => {
        if (!e.currentTarget.contains(e.target) || e.target.closest(TYPING)) return;
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      },
    };
  };

  /** Props for the space at the end of a row (beside its ⋯): selects the whole row. */
  const rowHeadProps = (r) => ({
    className: cx(sel?.kind === 'rows' && rect && r >= rect.r0 && r <= rect.r1 && 'is-sel'),
    onPointerDown: (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      focusGrid();
      if (e.shiftKey && sel) setSel({ ...sel, f: [r, sel.f[1]], kind: 'rows' });
      else setSel({ a: [r, 0], f: [r, lastCol], kind: 'rows' });
    },
    onContextMenu: (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      if (!(sel?.kind === 'rows' && r >= rect.r0 && r <= rect.r1)) setSel({ a: [r, 0], f: [r, lastCol], kind: 'rows' });
      setMenu({ x: e.clientX, y: e.clientY });
    },
  });

  /** Props for a column's name in the header: selects the whole column; Ctrl+click adds or takes away one more. */
  const colHeadProps = (c) => ({
    className: cx('mtable__pick', sel?.kind === 'cols' && rect && inCols(c) && 'is-sel'),
    onPointerDown: (e) => {
      if (e.button === 2 && sel?.kind === 'cols' && inCols(c)) return;
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      focusGrid();
      if ((e.ctrlKey || e.metaKey) && e.button === 0 && sel?.kind === 'cols') {
        const now = new Set(colPicks || Array.from({ length: rect.c1 - rect.c0 + 1 }, (_, i) => rect.c0 + i));
        if (now.has(c)) {
          if (now.size === 1) return;
          now.delete(c);
        } else now.add(c);
        const at = now.has(c) ? c : Math.min(...now);
        setSel({ a: [0, at], f: [lastRow, at], kind: 'cols', cols: [...now].sort((x, y) => x - y) });
      } else if (e.shiftKey && sel) setSel({ ...sel, f: [sel.f[0], c], cols: undefined, kind: 'cols' });
      else setSel({ a: [0, c], f: [lastRow, c], kind: 'cols' });
    },
    onContextMenu: (e) => {
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY });
    },
  });

  const gridProps = {
    ref: grid,
    tabIndex: -1,
    onKeyDown,
    onCopy: (e) => {
      if (!picked || e.target.closest(TYPING)) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', copyText(latest.current, picked));
    },
    onCut: (e) => {
      if (!picked || e.target.closest(TYPING)) return;
      e.preventDefault();
      e.clipboardData.setData('text/plain', copyText(latest.current, picked));
      perform((t, now) => clearCells(t, picked, now));
    },
    onPaste: (e) => {
      if (!active || e.target.closest(TYPING)) return;
      e.preventDefault();
      const text = e.clipboardData.getData('text/plain');
      // A picture, and no text with it: copied cells from Excel come with a picture of themselves, and text.
      const images = [...(e.clipboardData.files || [])].filter((x) => x.type.startsWith('image/'));
      if (images.length && !text.trim()) {
        addImages(images);
        return;
      }
      paste(text);
    },
  };

  const many = picked && (picked.rows.length > 1 || picked.cols.length > 1);
  const merged = !!picked && rows.some((r) => r.merge && Object.values(r.merge).some((m) => m.rows.some((x) => picked.rows.includes(x)) && m.cols.some((x) => picked.cols.includes(x))));
  const pickedRows = picked ? rows.filter((r) => picked.rows.includes(r.id)) : [];
  // The one cell picked, when it can hold a link, and the first link in it.
  const linkRow = !many && active && !isSection(rows[active[0]]) && columns[active[1]].type === 'text' ? rows[active[0]] : null;
  const linkText = linkRow ? String(linkRow.cells[columns[active[1]].id] ?? '') : '';
  const canLink = !!linkRow && !!onLink && !isFormula(linkText);
  const firstLink = canLink ? linksIn(linkText, runsOf(linkRow, columns[active[1]].id, linkText))[0] : null;
  const allHeadings = pickedRows.length > 0 && pickedRows.every(isSection);
  const merge = () => picked && perform((t, now) => mergeCells(t, picked, now), 'Cells merged.');
  const unmerge = () => picked && perform((t, now) => unmergeCells(t, picked, now), 'Cells unmerged.');
  const toHeading = () => picked && perform((t, now) => rowsToHeadings(t, picked.rows, now), picked.rows.length > 1 ? 'Rows turned into headings.' : 'Row turned into a heading.');
  const toRow = () => picked && perform((t, now) => headingsToRows(t, picked.rows, now), 'Turned back into a row.');
  const ui = (
    <>
      {menu && picked && (
        <CellMenu
          at={menu}
          onClose={() => setMenu(null)}
          quick={[
            { icon: Scissors, label: 'Cut', keys: 'Ctrl+X', onClick: () => copy(true) },
            { icon: Copy, label: 'Copy', keys: 'Ctrl+C', onClick: () => copy() },
            { icon: ClipboardPaste, label: 'Paste', keys: 'Ctrl+V', onClick: () => paste() },
          ]}
          title={picked.rows.length * picked.cols.length > 1 ? `${picked.rows.length} × ${picked.cols.length} cells` : null}
          items={[
            // A tap on the phone opens a link, so changing its text is here.
            ...(firstLink
              ? [
                  { icon: ExternalLink, label: 'Open link', onClick: () => openLink(firstLink.href).catch(onError) },
                  { icon: Pencil, label: 'Edit text', keys: 'F2', onClick: () => editActive() },
                ]
              : []),
            ...(canLink ? [{ icon: Link2, label: firstLink ? 'Change link…' : 'Add link…', keys: 'Ctrl+K', onClick: onLink }, '-'] : []),
            { icon: TableRowsSplit, label: 'Insert…', keys: 'Ctrl++', onClick: askInsert },
            { icon: ImagePlus, label: 'Insert picture…', onClick: chooseImages },
            ...(onComment && !many && active && !isSection(rows[active[0]])
              ? [{ icon: MessageSquareText, label: rows[active[0]].comments?.[columns[active[1]].id]?.length ? 'Open comments' : 'Add comment…', tone: 'orange', keys: 'Shift+F2', onClick: commentActive }]
              : []),
            { icon: TableColumnsSplit, label: 'Delete…', keys: 'Ctrl+−', danger: true, onClick: askDelete },
            { icon: Eraser, label: many ? 'Clear contents' : 'Clear', keys: 'Del', onClick: () => perform((t, now) => clearCells(t, picked, now)) },
            '-',
            merged
              ? { icon: TableCellsSplit, label: 'Unmerge cells', onClick: unmerge }
              : { icon: TableCellsMerge, label: 'Merge cells', disabled: !many || allHeadings || !!colPicks, onClick: merge },
            allHeadings
              ? { icon: Heading, label: pickedRows.length > 1 ? 'Turn back into rows' : 'Turn back into a row', onClick: toRow }
              : { icon: Heading, label: pickedRows.length > 1 ? 'Turn into headings' : 'Turn into heading', onClick: toHeading },
            '-',
            { icon: Rows3, label: picked.rows.length > 1 ? 'Select rows' : 'Select row', keys: 'Shift+Space', onClick: () => setSel({ ...sel, kind: 'rows' }) },
            { icon: Columns3, label: picked.cols.length > 1 ? 'Select columns' : 'Select column', keys: 'Ctrl+Space', onClick: () => setSel({ ...sel, kind: 'cols' }) },
            ...(onHide && sel.kind !== 'rows' ? [{ icon: EyeOff, label: picked.cols.length > 1 ? 'Hide columns' : 'Hide column', onClick: () => onHide(picked.cols) }] : []),
          ]}
        />
      )}
      {ask && (
        <ShiftDialog
          kind={ask}
          onPick={(how) => (ask === 'delete' ? doDelete(how) : doInsert(how))}
          onClose={() => {
            setAsk(null);
            focusGrid();
          }}
        />
      )}
    </>
  );

  /** Format painter: picks up the active cell's style; the next cells you select get it. */
  const startPainting = (style) => {
    painter.current = style ? { style, armed: false } : null;
    setPainting(!!style);
    focusGrid();
  };
  /** What sits in a cell's corner: the fill handle on the selection's last cell, then Excel's fill options button. */
  const corner = (r, c) => {
    if (lastFill && !fill && lastFill.at[0] === r && lastFill.at[1] === c) return <FillOptions mode={lastFill.mode} onPick={refill} />;
    if (!rect || fill || colPicks || r !== rect.r1 || c !== rect.c1) return null;
    return (
      <span
        className="fill-handle"
        title="Drag to fill"
        aria-hidden
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setLastFill(null);
          filling.current = { from: rect };
          setFill({ dir: null });
          followDrag(grid.current, e, fillTo);
        }}
      />
    );
  };
  const selectAll = () => setSel({ a: [0, shownCol(0, 1)], f: [lastRow, lastCol], kind: 'cells' });

  return {
    cellProps, rowHeadProps, colHeadProps, gridProps, ui, remember, active, picked, kind: sel?.kind, selecting: !!sel,
    clear: () => setSel(null), move, perform, clearCells: () => picked && perform((t, now) => clearCells(t, picked, now)), corner, chooseImages, addImages, undo, copy, paste, askInsert, askDelete, doInsert, focusGrid, startPainting, painting, selectAll, merge, unmerge, merged, toHeading, toRow, allHeadings,
    canUndo: () => history.current.undo.length > 0, canRedo: () => history.current.redo.length > 0,
  };
}

/** The right-click menu, opened where you clicked: Cut, Copy and Paste as tiles, then the rest as a short list. */
function CellMenu({ at, quick, title, items, onClose }) {
  const anchor = useRef(null);
  const pickThen = (fn) => () => {
    onClose();
    fn();
  };
  return (
    <>
      <span ref={anchor} className="cell-menu__anchor" style={{ left: at.x, top: at.y }} aria-hidden />
      <Popup anchor={anchor} onClose={onClose} className="cell-menu" role="menu">
        <div className="cell-menu__quick">
          {quick.map((x) => (
            <button key={x.label} type="button" role="menuitem" className="cell-menu__tile" title={`${x.label} (${x.keys})`} onClick={pickThen(x.onClick)}>
              <x.icon size={17} aria-hidden />
              <span>{x.label}</span>
            </button>
          ))}
        </div>
        {title && <div className="cell-menu__title">{title}</div>}
        {items.map((x, i) =>
          x === '-' ? (
            <hr key={`line-${i}`} className="cell-menu__line" />
          ) : (
            <button
              key={x.label}
              type="button"
              role="menuitem"
              className={cx('cell-menu__item', x.danger && 'is-danger')}
              disabled={x.disabled}
              onClick={pickThen(x.onClick)}
            >
              <MenuIcon icon={x.icon} label={x.label} danger={x.danger} tone={x.tone} />
              <span>{x.label}</span>
              {x.keys && <span className="cell-menu__keys">{x.keys}</span>}
            </button>
          ),
        )}
      </Popup>
    </>
  );
}

const CHOICES = {
  delete: [
    ['left', 'Shift cells left'],
    ['up', 'Shift cells up'],
    ['row', 'Entire row'],
    ['col', 'Entire column'],
  ],
  insert: [
    ['right', 'Shift cells right'],
    ['down', 'Shift cells down'],
    ['row', 'Entire row'],
    ['col', 'Entire column'],
  ],
};

/** Excel's Delete… and Insert… questions. */
function ShiftDialog({ kind, onPick, onClose }) {
  const [how, setHow] = useState(kind === 'delete' ? 'up' : 'down');
  return (
    <Modal
      title={kind === 'delete' ? 'Delete' : 'Insert'}
      onRequestClose={onClose}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={kind === 'delete' ? 'danger' : 'primary'} onClick={() => onPick(how)}>
            OK
          </Button>
        </>
      }
    >
      <div className="shift-choices" role="radiogroup" aria-label={kind === 'delete' ? 'Delete' : 'Insert'}>
        {CHOICES[kind].map(([value, label]) => (
          <label key={value} className="shift-choice">
            <input
              type="radio"
              name="shift"
              value={value}
              checked={how === value}
              onChange={() => setHow(value)}
              onKeyDown={(e) => e.key === 'Enter' && onPick(how)}
              autoFocus={how === value}
            />
            {label}
          </label>
        ))}
      </div>
    </Modal>
  );
}

const FILL_MODES = [
  ['copy', 'Copy cells'],
  ['series', 'Fill series'],
  ['formats', 'Fill formatting only'],
  ['values', 'Fill without formatting'],
];

/** Excel's small button after a fill: how the dragged cells were filled, and the other ways. */
function FillOptions({ mode, onPick }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const shown = mode;
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={cx('fill-options', open && 'is-open')}
        aria-label="Fill options"
        title="Fill options"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        <Grid2x2Plus size={14} aria-hidden />
        <ChevronDown size={11} aria-hidden />
      </button>
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="fill-menu" role="menu">
          {FILL_MODES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={shown === value}
              className={cx('fill-menu__item', shown === value && 'is-on')}
              onClick={() => {
                setOpen(false);
                onPick(value);
              }}
            >
              <span className="fill-menu__dot">{shown === value && <Check size={12} strokeWidth={3} aria-hidden />}</span>
              {label}
            </button>
          ))}
        </Popup>
      )}
    </>
  );
}
