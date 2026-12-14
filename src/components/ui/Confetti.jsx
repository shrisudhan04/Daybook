import { cx } from '../../utils/cx';

const PIECES = Array.from({ length: 16 }, (_, i) => i);

export const Confetti = ({ small = false }) => (
  <span className={cx('confetti', small && 'confetti--small')} aria-hidden>
    {PIECES.map((i) => (
      <i key={i} style={{ '--i': i, '--c': `var(--cat-${(i % 8) + 1})` }} />
    ))}
  </span>
);
