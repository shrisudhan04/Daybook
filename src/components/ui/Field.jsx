import { cloneElement, isValidElement, useId } from 'react';
import { cx } from '../../utils/cx';

/**
 * Label + control + hint/error, wired up with ids for screen readers.
 * `addon` (usually a button) sits on the same line as the control. Pass it whenever the field can have one, even when
 * it is empty for now (false, ''), so the control isn't rebuilt, and loses the focus, when it appears.
 */
export function Field({ label, hint, error, children, className, inline = false, addon }) {
  const id = useId();
  const msgId = `${id}-msg`;
  const control = isValidElement(children)
    ? cloneElement(children, {
        id: children.props.id || id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error || hint ? msgId : undefined,
      })
    : children;
  return (
    <div className={cx('field', inline && 'field--inline', error && 'has-error', className)}>
      {label && (
        <label className="field__label" htmlFor={children?.props?.id || id}>
          {label}
        </label>
      )}
      {/* Kept as a row while the addon comes and goes (a copy button shown once there is text, say), so the
          control stays the same element and keeps the focus while typing. */}
      {addon !== undefined ? (
        <div className="field__row">
          {control}
          {addon || null}
        </div>
      ) : (
        control
      )}
      {error ? (
        <p className="field__error" id={msgId} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="field__hint" id={msgId}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
