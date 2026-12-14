import { cx } from '../../utils/cx';

const PIECES = Array.from({ length: 16 }, (_, i) => i);

/** Thrown from its parent, or from the middle of the window with `screen`. */
export const Confetti = ({ small = false, screen = false }) => (
  <span className={cx('confetti', small && 'confetti--small', screen && 'confetti--screen')} aria-hidden>
    {PIECES.map((i) => (
      <i key={i} style={{ '--i': i, '--c': `var(--cat-${(i % 8) + 1})` }} />
    ))}
  </span>
);
