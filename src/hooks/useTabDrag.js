import { useRef, useState } from 'react';

/**
 * Reordering tabs in a row by drag and drop, as the cards do (useGroups): a mouse drags once it moves 6px; a finger
 * holds first, and letting go without moving opens the tab's menu. A tab is found by its data-tab attribute.
 *
 * `onMove(item, to)` gets the place it was dropped at, `onMenu(item, x, y)` where to open its menu.
 * Gives `tab(item, id)`, the props for a tab, and `mark(id)`, the class it shows while dragging.
 */
export function useTabDrag({ onMove, onMenu }) {
  const [drag, setDrag] = useState(null); // { id, at: { id, after } | null }
  const press = useRef(null);
  const fired = useRef(false); // the press became a drag or a hold: the click after it doesn't count

  const start = (e, item, id) => {
    if (e.button !== 0) return;
    const row = e.currentTarget.parentElement;
    const touch = e.pointerType !== 'mouse';
    const p = { x: e.clientX, y: e.clientY, touch, live: false, moved: false, timer: null };
    press.current = p;
    fired.current = false;

    // The gap under the pointer, 0 to the number of tabs, and the place that gives the tab (null: where it is).
    const spot = (x) => {
      const tabs = [...row.querySelectorAll('[data-tab]')];
      const from = tabs.findIndex((t) => t.dataset.tab === id);
      const gap = tabs.filter((t) => {
        const r = t.getBoundingClientRect();
        return x > r.left + r.width / 2;
      }).length;
      const to = gap > from ? gap - 1 : gap;
      if (from < 0 || to === from) return null;
      const after = gap === tabs.length;
      return { to, id: tabs[after ? gap - 1 : gap].dataset.tab, after };
    };
    const begin = () => {
      p.live = true;
      fired.current = true;
      setDrag({ id, at: null });
    };
    function end() {
      clearTimeout(p.timer);
      press.current = null;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('touchmove', noScroll);
    }
    function move(ev) {
      const far = Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 6;
      if (!p.live) {
        if (!far) return;
        if (touch) return end(); // moved before the hold ended: the row scrolls as usual
        begin();
      }
      if (far) p.moved = true;
      // Near an end of the row, the tabs out of sight come in.
      const r = row.getBoundingClientRect();
      if (ev.clientX > r.right - 32) row.scrollLeft += 12;
      else if (ev.clientX < r.left + 32) row.scrollLeft -= 12;
      setDrag({ id, at: p.moved ? spot(ev.clientX) : null });
    }
    function up(ev) {
      end();
      if (!p.live) return;
      setDrag(null);
      if (!p.moved) return onMenu(item, p.x, p.y);
      const at = spot(ev.clientX);
      if (at) onMove(item, at.to);
    }
    function cancel() {
      end();
      setDrag(null);
    }
    function key(ev) {
      if (ev.key !== 'Escape' || !p.live) return;
      ev.preventDefault();
      ev.stopPropagation(); // Esc gives up the drag, not the full screen
      cancel();
    }
    function noScroll(ev) {
      if (p.live && ev.cancelable) ev.preventDefault();
    }
    if (touch) {
      p.timer = setTimeout(() => {
        navigator.vibrate?.(15);
        begin();
      }, 450);
    }
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('keydown', key, true);
    document.addEventListener('touchmove', noScroll, { passive: false });
  };

  const tab = (item, id) => ({
    'data-tab': id,
    onPointerDown: (e) => start(e, item, id),
    onContextMenu: (e) => {
      e.preventDefault();
      if (e.nativeEvent.pointerType === 'touch' || press.current?.touch) return; // a held finger: its menu opens on letting go
      onMenu(item, e.clientX, e.clientY);
    },
    onDragStart: (e) => e.preventDefault(),
    onClickCapture: (e) => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  });

  const mark = (id) => (!drag ? '' : drag.id === id ? 'is-dragged' : drag.at?.id === id ? `is-drop-${drag.at.after ? 'after' : 'before'}` : '');

  return { tab, mark };
}
