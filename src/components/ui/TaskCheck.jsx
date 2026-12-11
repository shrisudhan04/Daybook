import { Check } from 'lucide-react';
import { cx } from '../../utils/cx';

/** Round checkbox for tasks (square for subtasks). Rendered as a button with checkbox semantics. */
export function TaskCheck({ checked, onChange, label, priority, square = false, disabled }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={cx('task-check', square && 'task-check--square', checked && 'is-checked', priority && `prio-${priority}`)}
      onClick={onChange}
    >
      <Check size={square ? 11 : 12} strokeWidth={3} aria-hidden />
    </button>
  );
}
