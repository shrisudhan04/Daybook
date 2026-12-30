import { useEffect, useRef } from 'react';

/**
 * Ctrl+N makes a new one of whatever the open page is about: a meeting on Meetings, a note on Notes. A page says what
 * with useNewKey(fn); pages that don't get a new task (PlannerContext listens). `null` keeps the key quiet for now,
 * `undefined` leaves it to others. In a browser the key belongs to the browser itself, so this is for the Windows app.
 */
const pages = [];

export function useNewKey(make) {
  const ref = useRef(make);
  ref.current = make;
  useEffect(() => {
    pages.push(ref);
    return () => {
      pages.splice(pages.indexOf(ref), 1);
    };
  }, []);
}

/** What Ctrl+N does now, or null for nothing. */
export function newKeyAction(fallback) {
  const page = pages.findLast((ref) => ref.current !== undefined);
  return page ? page.current : fallback;
}

/** Listens for Ctrl+N; `fallback` is for pages without something of their own. Once in the app. */
export function useNewKeyListener(fallback) {
  const ref = useRef(fallback);
  ref.current = fallback;
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'n' || e.defaultPrevented) return;
      e.preventDefault();
      if (e.repeat || document.querySelector('[role="dialog"], [data-popup]')) return;
      const make = newKeyAction(ref.current);
      if (!make) return;
      // What is being typed is saved as if its field was left with a click.
      if (document.activeElement !== document.body) document.activeElement?.blur?.();
      make();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
