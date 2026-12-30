import { useEffect, useRef, useState } from 'react';

/**
 * Delete shows on a long press (phone) or a right click (computer), and hides again on a tap anywhere else.
 * The tap that ends a long press doesn't open the reminder.
 */
export function useHoldToShow() {
  const [shown, setShown] = useState(false);
  const row = useRef(null);
  const timer = useRef(null);
  const held = useRef(false);
  useEffect(() => {
    if (!shown) return undefined;
    const away = (e) => !row.current?.contains(e.target) && setShown(false);
    const esc = (e) => e.key === 'Escape' && setShown(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [shown]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const stop = () => clearTimeout(timer.current);
  return {
    shown,
    rowProps: {
      ref: row,
      onContextMenu: (e) => {
        e.preventDefault();
        setShown(true);
      },
      onPointerDown: (e) => {
        if (e.pointerType === 'mouse') return;
        held.current = false;
        stop();
        timer.current = setTimeout(() => {
          held.current = true;
          setShown(true);
          navigator.vibrate?.(15);
        }, 500);
      },
      onPointerUp: stop,
      onPointerMove: stop,
      onPointerCancel: stop,
      onClickCapture: (e) => {
        if (!held.current) return;
        held.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}
