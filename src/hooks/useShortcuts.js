import { useEffect, useRef } from 'react';

const isTyping = (el) =>
  el && (el.isContentEditable || ['INPUT', 'TEXTAREA'].includes(el.tagName) || el.getAttribute?.('role') === 'combobox');

/**
 * Global single-key shortcuts. Keys are ignored while typing in a field or when a
 * dialog or menu is open, except "mod+k", which works everywhere.
 */
export function useShortcuts(map) {
  const ref = useRef(map);
  ref.current = map;

  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k' && ref.current['mod+k']) {
        e.preventDefault();
        ref.current['mod+k']();
        return;
      }
      if (e.defaultPrevented || mod || e.altKey || e.repeat || isTyping(e.target) || document.querySelector('[role="dialog"], [data-popup]')) return;
      const handler = ref.current[e.key.toLowerCase()];
      if (handler) {
        e.preventDefault();
        handler();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
