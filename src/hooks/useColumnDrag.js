import { useRef, useState } from 'react';

const EDGE = 48; // px from the box's side where dragging scrolls it
const START = 8; // px the mouse moves before a press on a heading becomes a drag

/** Where a column goes when dropped by `id`: before or after the heading under the mouse. */
export function moveColumn(columns, id, overId, after) {
  const moving = columns.find((c) => c.id === id);
  const rest = columns.filter((c) => c.id !== id);
  let at = rest.findIndex((c) => c.id === overId);
  if (!moving || at < 0) return columns;
  if (after) at += 1;
  rest.splice(at, 0, moving);
  return rest.every((c, i) => c === columns[i]) ? columns : rest;
}

/**
 * Drag a column's heading (with the mouse) to put the column somewhere else, as in Excel. `headRef` is the row of
 * headings (each `th` carries `data-id`); `onMove(id, overId, after)` runs on drop. While dragging, `drag` is
 * { id, over, after }, and the box scrolls when the mouse nears its side.
 */
export function useColumnDrag(headRef, onMove) {
  const [drag, setDrag] = useState(null);
  const live = useRef(null);

  const start = (e, id) => {
    if (e.button !== 0 || e.pointerType !== 'mouse' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest('button, input, textarea, [role="separator"]')) return;
    const row = headRef.current;
    if (!row) return;
    const box = row.closest('.mtable-wrap') || row.closest('table')?.parentElement;
    const x0 = e.clientX;
    let x = x0;
    let moving = false;
    let frame = 0;

    const place = () => {
      const cells = [...row.querySelectorAll('th[data-id]')];
      if (!cells.length) return;
      let over = null;
      let after = false;
      for (const c of cells) {
        const r = c.getBoundingClientRect();
        if (x >= r.left && x < r.right) {
          over = c.dataset.id;
          after = x > r.left + r.width / 2;
          break;
        }
      }
      if (!over) {
        const last = cells[cells.length - 1];
        const lastRight = last.getBoundingClientRect().right;
        over = x >= lastRight ? last.dataset.id : cells[0].dataset.id;
        after = x >= lastRight;
      }
      const next = { id, over, after };
      const was = live.current;
      if (!was || was.over !== over || was.after !== after) {
        live.current = next;
        setDrag(next);
      }
    };
    const scroll = () => {
      if (box) {
        const r = box.getBoundingClientRect();
        const step = x < r.left + EDGE ? -Math.ceil((r.left + EDGE - x) / 4) : x > r.right - EDGE ? Math.ceil((x - (r.right - EDGE)) / 4) : 0;
        if (step) {
          box.scrollLeft += step;
          place();
        }
      }
      frame = requestAnimationFrame(scroll);
    };
    const move = (ev) => {
      x = ev.clientX;
      if (!moving) {
        if (Math.abs(x - x0) < START) return;
        moving = true;
        document.body.classList.add('is-dragging-column');
        frame = requestAnimationFrame(scroll);
      }
      ev.preventDefault();
      place();
    };
    const stop = (dropped) => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('keydown', key);
      cancelAnimationFrame(frame);
      document.body.classList.remove('is-dragging-column');
      const last = live.current;
      live.current = null;
      setDrag(null);
      if (dropped && moving && last && last.over !== id) onMove(id, last.over, last.after);
    };
    const up = () => stop(true);
    const cancel = () => stop(false);
    const key = (ev) => ev.key === 'Escape' && stop(false);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('keydown', key);
  };

  return { drag, start };
}
