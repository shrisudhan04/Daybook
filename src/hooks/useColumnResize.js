import { useEffect, useRef, useState } from 'react';
import { clampWidth } from '../utils/tables';

const STEP = 20; // px per arrow key
const DEFAULT_WIDTH = 160; // a column hidden before it was ever seen, when the table first gets fixed widths

/**
 * Change column widths by dragging the edge of a heading, or with the arrow keys on it.
 * `saved` is a width per column, or null while the table sizes itself; `onSave(widths)` gets the new ones.
 * The first change fixes every column where it is, so only the dragged one moves.
 * `ids`: the columns' ids in order; a hidden one (no heading with its data-col) keeps the width it last had.
 */
export function useColumnResize(saved, onSave, ids) {
  const headRef = useRef(null); // the row of headings
  const stop = useRef(null);
  // The width each column was last seen at (by id), so one hidden since keeps it when the widths get fixed.
  const seen = useRef(new Map());
  const watcher = useRef(null);
  useEffect(() => {
    const row = headRef.current;
    if (!row || typeof ResizeObserver === 'undefined') return;
    watcher.current ||= new ResizeObserver((entries) => {
      for (const e of entries) if (e.target.dataset.id && e.target.isConnected) seen.current.set(e.target.dataset.id, Math.round(e.target.offsetWidth));
    });
    for (const th of row.cells) if (th.dataset.id) watcher.current.observe(th); // watching one twice changes nothing
  });
  useEffect(() => () => watcher.current?.disconnect(), []);
  const [draft, setDraft] = useState(null);
  useEffect(() => () => stop.current?.(), []);
  // Keep showing the new widths until the saved ones arrive.
  const key = saved?.join();
  useEffect(() => setDraft(null), [key]);

  const measure = () => {
    const cells = [...headRef.current.cells].slice(0, -1);
    if (!ids?.length || cells.every((th) => th.dataset.col === undefined)) return cells.map((th) => Math.round(th.offsetWidth));
    const widths = ids.map((id) => seen.current.get(id) || DEFAULT_WIDTH);
    for (const th of cells) if (th.dataset.col !== undefined) widths[Number(th.dataset.col)] = Math.round(th.offsetWidth);
    return widths;
  };
  const current = () => draft || saved || measure();
  const changed = (from, i, by) => from.map((w, j) => (j === i ? clampWidth(w + by) : w));

  const start = (e, i) => {
    if (e.button !== 0 || stop.current) return;
    e.preventDefault();
    const from = current();
    const startX = e.clientX;
    let widths = from;
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      widths = changed(from, i, ev.clientX - startX);
      setDraft(widths);
    };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      stop.current();
      if (ev.type === 'pointerup' && widths[i] !== from[i]) onSave(widths);
      else setDraft(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    document.body.classList.add('is-resizing');
    stop.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      document.body.classList.remove('is-resizing');
      stop.current = null;
    };
  };

  const onKeyDown = (e, i) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const from = current();
    const next = changed(from, i, e.key === 'ArrowRight' ? STEP : -STEP);
    if (next[i] === from[i]) return;
    setDraft(next);
    onSave(next);
  };

  return { headRef, widths: draft || saved, start, onKeyDown };
}
