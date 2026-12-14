import { useEffect, useRef, useState } from 'react';

/**
 * Put a list in another order by dragging a handle, or with the arrow keys on it.
 * Give `listRef` to the element that holds the items and `handle(i)` to the handle of item i. `onChange(list)` gets the new order.
 */
export function useReorder(list, onChange) {
  const listRef = useRef(null);
  const latest = useRef({});
  latest.current = { list, onChange };
  const stop = useRef(null);
  const [dragging, setDragging] = useState(null); // the id of the item
  useEffect(() => () => stop.current?.(), []);

  const move = (from, to) => {
    const { list: items, onChange: change } = latest.current;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next);
  };

  const start = (e, i) => {
    if (e.button !== 0 || stop.current) return;
    e.preventDefault();
    const { id } = list[i];
    setDragging(id);
    const onMove = (ev) => {
      if (ev.pointerId !== e.pointerId || !listRef.current) return;
      const { list: items } = latest.current;
      const at = items.findIndex((x) => x.id === id);
      const middle = (j) => {
        const box = listRef.current.children[j].getBoundingClientRect();
        return box.top + box.height / 2;
      };
      if (at > 0 && ev.clientY < middle(at - 1)) move(at, at - 1);
      else if (at < items.length - 1 && ev.clientY > middle(at + 1)) move(at, at + 1);
    };
    const onEnd = (ev) => ev.pointerId === e.pointerId && stop.current();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    stop.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      stop.current = null;
      setDragging(null);
    };
  };

  const handle = (i) => ({
    onPointerDown: (e) => start(e, i),
    onKeyDown: (e) => {
      const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (!by) return;
      e.preventDefault();
      const el = e.currentTarget;
      move(i, i + by);
      requestAnimationFrame(() => el.focus()); // moving it in the page can lose the focus
    },
  });
  return { listRef, handle, dragging };
}
