import { forwardRef } from 'react';
import { cx } from '../../utils/cx';

export const Button = forwardRef(function Button(
  { variant = 'secondary', size = 'md', icon: Icon, children, className, ...rest },
  ref,
) {
  return (
    <button ref={ref} type="button" className={cx('btn', `btn--${variant}`, `btn--${size}`, className)} {...rest}>
      {Icon && <Icon size={size === 'sm' ? 14 : 16} aria-hidden />}
      {children != null && <span>{children}</span>}
    </button>
  );
});

/** A button with only an icon. With `tip`, its label shows in Daybook's own tooltip instead of the browser's. */
export const IconButton = forwardRef(function IconButton(
  { icon: Icon, label, size = 16, className, active, tone, tip = false, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={cx('icon-btn', active && 'is-active', tone && `icon-btn--${tone}`, tip && 'tip', className)}
      aria-label={label}
      title={tip ? undefined : label}
      {...rest}
    >
      <Icon size={size} aria-hidden />
    </button>
  );
});
