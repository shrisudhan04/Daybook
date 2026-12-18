import { useEffect, useRef, useState } from 'react';

/**
 * Swiping sideways with a finger: the element follows the finger, and a swipe far or fast enough calls
 * `onSwipe(1)` (swiped left: what comes next) or `onSwipe(-1)` (swiped right: what came before). The old content
 * slides out, `onSwipe` changes it, and the new one slides in from the other side. Up-and-down scrolling is left alone.
 */
export function useSwipe(onSwipe, enabled = true) {
  // A ref that hears when its element changes (the calendar swaps it between month, week and day).
  const [el, ref] = useState(null);
  const handler = useRef(onSwipe);
  handler.current = onSwipe;
  useEffect(() => {
    if (!el || !enabled) return undefined;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let start = null; // { x, y, at }
    let sideways = null; // decided after the first few pixels: true sideways, false up and down
    let dx = 0;
    let timer = null;
    const move = (x, ms) => {
      el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.2,1), opacity ${ms}ms ease` : 'none';
      el.style.transform = x ? `translateX(${x}px)` : '';
      el.style.opacity = x ? String(Math.max(0.35, 1 - Math.abs(x) / (el.offsetWidth * 1.4))) : '';
    };
    const onStart = (e) => {
      if (e.touches.length !== 1) {
        start = null;
        return;
      }
      clearTimeout(timer);
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, at: Date.now() };
      sideways = null;
      dx = 0;
    };
    const onMove = (e) => {
      if (!start || e.touches.length !== 1) return;
      const t = e.touches[0];
      const ddx = t.clientX - start.x;
      const ddy = t.clientY - start.y;
      if (sideways === null) {
        if (Math.abs(ddx) < 8 && Math.abs(ddy) < 8) return;
        sideways = Math.abs(ddx) > Math.abs(ddy) * 1.2;
      }
      if (!sideways) return;
      if (e.cancelable) e.preventDefault();
      dx = ddx;
      move(dx, 0);
    };
    const onEnd = () => {
      if (!start || !sideways) {
        start = null;
        return;
      }
      const fast = Math.abs(dx) / Math.max(1, Date.now() - start.at) > 0.45;
      start = null;
      const width = el.offsetWidth || 320;
      if (Math.abs(dx) < Math.min(80, width * 0.22) && !(fast && Math.abs(dx) > 24)) {
        move(0, 200);
        return;
      }
      const dir = dx < 0 ? 1 : -1;
      if (still) {
        move(0, 0);
        handler.current(dir);
        return;
      }
      move(-dir * width, 160);
      timer = setTimeout(() => {
        handler.current(dir);
        move(dir * width * 0.6, 0);
        requestAnimationFrame(() => requestAnimationFrame(() => move(0, 220)));
      }, 160);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      clearTimeout(timer);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.style.transform = '';
      el.style.opacity = '';
      el.style.transition = '';
    };
  }, [enabled, el]);
  return ref;
}
