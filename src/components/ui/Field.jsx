import { cloneElement, isValidElement, useId } from 'react';
import { cx } from '../../utils/cx';

/** Label + control + hint/error, wired up with ids for screen readers. */
export function Field({ label, hint, error, children, className, inline = false }) {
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
      {control}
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
