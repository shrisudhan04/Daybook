import { useCallback, useEffect, useRef } from 'react';

/** Returns [debounced, flush]: flush runs any pending call immediately (used before leaving a note). */
export function useDebouncedCallback(fn, delay) {
  const fnRef = useRef(fn);
  const timer = useRef(null);
  const pending = useRef(null);
  fnRef.current = fn;

  const flush = useCallback(() => {
    if (!pending.current) return;
    clearTimeout(timer.current);
    const args = pending.current;
    pending.current = null;
    fnRef.current(...args);
  }, []);

  const debounced = useCallback(
    (...args) => {
      pending.current = args;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [delay, flush],
  );

  useEffect(() => flush, [flush]);
  return [debounced, flush];
}
