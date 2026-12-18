import { useEffect, useRef } from 'react';

/**
 * Multi-select starts from a row itself: a right click on a computer, or holding a finger on it for half a second
 * on a phone, calls `onHold(id)` (which ticks that row and turns the tick boxes on). The tap that ends a long press
 * doesn't also open the row. Spread `holdProps(id)` on the row's button.
 */
export function useHoldToSelect(onHold) {
  const timer = useRef(null);
  const held = useRef(false);
  const start = useRef(null);
  const latest = useRef(onHold);
  latest.current = onHold;
  useEffect(() => () => clearTimeout(timer.current), []);
  const stop = () => clearTimeout(timer.current);

  return (id) => ({
    onContextMenu: (e) => {
      e.preventDefault();
      latest.current(id);
    },
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse') return;
      held.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      stop();
      timer.current = setTimeout(() => {
        held.current = true;
        navigator.vibrate?.(15);
        latest.current(id);
      }, 500);
    },
    // A finger that slides (scrolling the list) isn't holding.
    onPointerMove: (e) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8) stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onClickCapture: (e) => {
      if (!held.current) return;
      held.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  });
}
