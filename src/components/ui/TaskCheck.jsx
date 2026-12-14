import { useState } from 'react';
import { Check } from 'lucide-react';
import { cx } from '../../utils/cx';

const DOTS = [1, 2, 4, 3, 5, 7];

/** Round checkbox for tasks (square for subtasks). Rendered as a button with checkbox semantics. */
export function TaskCheck({ checked, onChange, label, priority, square = false, disabled }) {
  const [ticks, setTicks] = useState(0); // a new key plays the dots again
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cx('task-check', square && 'task-check--square', checked && 'is-checked', priority && `prio-${priority}`)}
      onClick={(e) => {
        if (!checked && !square) setTicks((n) => n + 1);
        onChange(e);
      }}
    >
      <Check size={square ? 11 : 12} strokeWidth={3} aria-hidden />
      {checked && ticks > 0 && (
        <span key={ticks} className="task-check__dots" aria-hidden>
          {DOTS.map((slot, i) => (
            <i key={slot} style={{ '--i': i, '--c': `var(--cat-${slot})` }} />
          ))}
        </span>
      )}
    </button>
  );
}
