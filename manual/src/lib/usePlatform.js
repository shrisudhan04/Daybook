import { useSyncExternalStore } from 'react';

const KEY = 'manual-platform';
const listeners = new Set();
const guess = () => (typeof matchMedia !== 'undefined' && matchMedia('(max-width: 720px)').matches ? 'phone' : 'desktop');
let value = (() => {
  try {
    return localStorage.getItem(KEY) || guess();
  } catch {
    return 'desktop';
  }
})();

/** Which instructions the reader wants: 'desktop' (Windows app, or a browser on a computer) or 'phone'. */
export function usePlatform() {
  const current = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => value,
  );
  const set = (v) => {
    value = v;
    try {
      localStorage.setItem(KEY, v);
    } catch {}
    listeners.forEach((fn) => fn());
  };
  return [current, set];
}
