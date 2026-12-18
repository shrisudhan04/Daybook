import { useEffect, useRef, useState } from 'react';
import { clampWidth } from '../utils/tables';

const STEP = 20; // px per arrow key
const DEFAULT_WIDTH = 160; // a hidden column, when the table first gets fixed widths

/**
 * Change column widths by dragging the edge of a heading, or with the arrow keys on it.
 * `saved` is a width per column, or null while the table sizes itself; `onSave(widths)` gets the new ones.
 * The first change fixes every column where it is, so only the dragged one moves.
 * `count`: how many columns there are; a hidden one (no heading with its data-col) keeps the usual width.
 */
export function useColumnResize(saved, onSave, count) {
  const headRef = useRef(null); // the row of headings
  const stop = useRef(null);
  const [draft, setDraft] = useState(null);
  useEffect(() => () => stop.current?.(), []);
  // Keep showing the new widths until the saved ones arrive.
  const key = saved?.join();
  useEffect(() => setDraft(null), [key]);

  const measure = () => {
    const cells = [...headRef.current.cells].slice(0, -1);
    if (!count || cells.every((th) => th.dataset.col === undefined)) return cells.map((th) => Math.round(th.offsetWidth));
    const widths = Array.from({ length: count }, () => DEFAULT_WIDTH);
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
