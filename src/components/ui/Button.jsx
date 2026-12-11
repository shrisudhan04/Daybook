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

export const IconButton = forwardRef(function IconButton(
  { icon: Icon, label, size = 16, className, active, tone, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={cx('icon-btn', active && 'is-active', tone && `icon-btn--${tone}`, className)}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon size={size} aria-hidden />
    </button>
  );
});
