import { useCallback, useMemo, useState } from 'react';

const KEY = 'onedesk-settings-open';

function read(fallback) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) return new Set(saved);
  } catch {
    /* nothing saved yet */
  }
  return new Set(fallback);
}

/**
 * Which folds of an accordion are open, kept on this device. `ids` are all the folds (for Open all / Close all);
 * `start` are the ones open the first time. A link to #<id> opens that fold.
 */
export function usePanelFolds(ids, start = []) {
  const [open, setOpen] = useState(() => {
    const set = read(start);
    const hash = typeof location !== 'undefined' ? decodeURIComponent(location.hash.slice(1)) : '';
    if (hash) set.add(hash);
    return set;
  });
  const save = (next) => {
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]));
    } catch {
      /* private mode: folds just aren't remembered */
    }
    return next;
  };
  const toggle = useCallback((id) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return save(next);
    });
  }, []);
  const anyOpen = ids.some((id) => open.has(id));
  const setAll = useCallback((value) => setOpen(save(new Set(value ? ids : []))), [ids]);
  return useMemo(() => ({ isOpen: (id) => open.has(id), toggle, anyOpen, setAll }), [open, toggle, anyOpen, setAll]);
}
