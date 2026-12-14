import { useCallback, useLayoutEffect, useRef } from 'react';
import { reducedMotion, rowChanges } from '../utils/motion';

const EASE = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
const FIRST_SCREEN = 14; // rows that slide in, at most
const WAIT = 3000; // a change that takes longer than this just appears

const play = (el, frames, options) => !reducedMotion() && el.animate?.(frames, { duration: 300, easing: EASE, fill: 'backwards', ...options });

const places = (body) => new Map([...body.rows].map((tr) => [tr.dataset.row, tr.offsetTop]));

const inView = (tr) => {
  const { top, bottom } = tr.getBoundingClientRect();
  return bottom > 0 && top < window.innerHeight;
};

/**
 * Moves the rows of a module table: they slide in when it opens, and glide to their new place after
 * `expect(kind)`, called right before 'move', 'add', 'remove' or 'import'. Any other change, such as
 * sorting, filtering or a sync, shows at once. The rows need `data-row`; `ref` goes on their tbody.
 */
export function useRowMotion(rows, { slideIn }) {
  const ref = useRef(null);
  const expected = useRef(null); // { kind, at, before }

  const expect = useCallback((kind) => {
    expected.current = { kind, at: Date.now(), before: ref.current ? places(ref.current) : new Map() };
  }, []);

  /** Fades a row away before it is deleted. */
  const fadeOut = useCallback(
    (rowId) => [...(ref.current?.rows || [])].find((tr) => tr.dataset.row === rowId)?.animate?.({ opacity: 0 }, { duration: 140, fill: 'forwards' }),
    [],
  );

  useLayoutEffect(() => {
    if (!slideIn || !ref.current) return;
    [...ref.current.rows].slice(0, FIRST_SCREEN).forEach((tr, i) => play(tr, [{ opacity: 0, transform: 'translateY(10px)' }, {}], { delay: i * 35 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const { kind, at, before } = expected.current || {};
    if (!kind || !ref.current) return;
    if (Date.now() - at > WAIT) {
      expected.current = null;
      return;
    }
    const after = places(ref.current);
    const change = rowChanges(before, after);
    if (!change) return; // not saved yet
    expected.current = null;
    let n = 0;
    for (const tr of [...ref.current.rows].filter(inView)) {
      const id = tr.dataset.row;
      if (change.added.has(id)) {
        if (kind === 'import' && n >= FIRST_SCREEN) continue;
        const from = kind === 'import' ? '-16px' : '-8px';
        play(tr, [{ opacity: 0, transform: `translateY(${from})` }, {}], { delay: kind === 'import' ? 150 + n * 50 : 0 });
        n += 1;
      } else if (change.glide && before.get(id) !== after.get(id)) {
        play(tr, [{ transform: `translateY(${before.get(id) - after.get(id)}px)` }, {}]);
      }
    }
  }, [rows]);

  return { ref, expect, fadeOut };
}
