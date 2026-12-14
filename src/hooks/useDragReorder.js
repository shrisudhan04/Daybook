import { useEffect, useRef, useState } from 'react';

const EDGE = 70; // px from the top or bottom of the scroll area where dragging scrolls it
const STEP = 12;

function scrollParent(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}

/**
 * Drag to reorder the items of a list by a handle, with mouse, pen or finger.
 * `onMove(id, index)` gets the item's new place. The items must be the list's only children.
 */
export function useDragReorder(onMove) {
  const listRef = useRef(null);
  const stop = useRef(null);
  const [drag, setDrag] = useState(null); // { id, from, to, offset }
  useEffect(() => () => stop.current?.(), []);

  const start = (e, id, from) => {
    if (e.button !== 0 || stop.current) return;
    e.preventDefault();
    const list = listRef.current;
    const scroller = scrollParent(list);
    const isPage = scroller === document.scrollingElement;
    const startY = e.clientY;
    const startTop = list.getBoundingClientRect().top;
    const pointer = e.pointerId;
    let y = startY;
    let to = from;
    let frame = 0;

    const update = () => {
      const others = [...list.children].filter((_, i) => i !== from);
      to = others.filter((el) => {
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2 < y;
      }).length;
      // The list moves under the pointer while scrolling, so count that in.
      setDrag({ id, from, to, offset: y - startY + (startTop - list.getBoundingClientRect().top) });
    };
    const tick = () => {
      const box = isPage ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect();
      const by = y < box.top + EDGE ? -STEP : y > box.bottom - EDGE ? STEP : 0;
      if (by) {
        const before = scroller.scrollTop;
        scroller.scrollTop += by;
        if (scroller.scrollTop !== before) update();
      }
      frame = requestAnimationFrame(tick);
    };
    const move = (ev) => {
      if (ev.pointerId !== pointer) return;
      y = ev.clientY;
      update();
    };
    const end = (ev) => {
      if (ev.pointerId !== pointer) return;
      stop.current();
      if (ev.type === 'pointerup' && to !== from) onMove(id, to);
    };
    const key = (ev) => {
      if (ev.key === 'Escape') stop.current();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', key);
    stop.current = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', key);
      stop.current = null;
      setDrag(null);
    };
    setDrag({ id, from, to, offset: 0 });
    frame = requestAnimationFrame(tick);
  };

  /** Class and style for the item at `index`: lifted while dragged, or marked where it would land. */
  const itemProps = (index) => {
    if (!drag) return {};
    if (index === drag.from) return { className: 'is-dragging', style: { transform: `translateY(${drag.offset}px)` } };
    if (drag.to === drag.from) return {};
    if (index !== drag.to) return {};
    return { className: drag.to < drag.from ? 'is-drop-before' : 'is-drop-after' };
  };

  return { listRef, start, itemProps };
}
