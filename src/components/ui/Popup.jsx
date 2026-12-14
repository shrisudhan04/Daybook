import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../../utils/cx';

const GAP = 4;
const EDGE = 8;

/**
 * A small panel attached to a field: the base of every dropdown, suggestion list and date picker,
 * so they all look like Daybook instead of the browser or phone. The field keeps the keyboard
 * focus; `onKey` sees every key first while this is open (return true when handled).
 * With `modal`, a tap anywhere else only closes it.
 */
export function Popup({ anchor, onClose, onKey, modal = true, matchWidth = false, className, children, ...rest }) {
  const ref = useRef(null);
  const handlers = useRef({});
  handlers.current = { onClose, onKey };
  const [place, setPlace] = useState({ visibility: 'hidden' });

  useLayoutEffect(() => {
    const move = (e) => {
      const el = ref.current;
      if (!el || !anchor.current || (e?.type === 'scroll' && el.contains(e.target))) return;
      const a = anchor.current.getBoundingClientRect();
      const below = window.innerHeight - a.bottom - GAP - EDGE;
      const above = a.top - GAP - EDGE;
      const up = el.scrollHeight > below && above > below;
      const width = Math.max(matchWidth ? a.width : 0, el.offsetWidth);
      setPlace({
        left: Math.max(EDGE, Math.min(a.left, window.innerWidth - width - EDGE)),
        ...(up ? { bottom: window.innerHeight - a.top + GAP } : { top: a.bottom + GAP }),
        minWidth: matchWidth ? a.width : undefined,
        '--popup-room': `${Math.max(120, up ? above : below)}px`,
      });
    };
    move();
    window.addEventListener('resize', move);
    window.addEventListener('scroll', move, true);
    return () => {
      window.removeEventListener('resize', move);
      window.removeEventListener('scroll', move, true);
    };
  }, [anchor, matchWidth]);

  // Before anything else on the page, so Escape closes this and not the dialog it is in.
  useEffect(() => {
    const onKeyDown = (e) => {
      // With a dropdown open inside a popup, only the dropdown gets the keys.
      if ([...document.querySelectorAll('[data-popup]')].at(-1) !== ref.current?.parentNode) return;
      const handled = e.key === 'Escape' ? (handlers.current.onClose(), true) : handlers.current.onKey?.(e);
      if (!handled) return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const keep = (e) => {
    e.preventDefault(); // the field keeps the focus
    e.stopPropagation();
  };
  return createPortal(
    <div className="popup-layer" data-popup onMouseDown={keep} onClick={(e) => e.stopPropagation()}>
      {modal && <div className="popup-backdrop" onClick={onClose} onWheel={onClose} />}
      <div ref={ref} className={cx('popup', className)} style={place} {...rest}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
