import { useEffect, useState } from 'react';

/**
 * Lets a part of a page fill the whole window. It turns off when `open` turns false (nothing left to show), and Esc
 * leaves it unless a pop-up, menu or field is using Esc first.
 */
export function useFullScreen(open = true) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!open) setFull(false);
  }, [open]);
  useEffect(() => {
    if (!full) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('.modal-backdrop, .popup-layer, .menu')) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      setFull(false);
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('has-full-view');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('has-full-view');
    };
  }, [full]);
  return [full, setFull];
}
