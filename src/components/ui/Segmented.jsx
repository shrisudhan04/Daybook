import { cx } from '../../utils/cx';

export function Segmented({ value, onChange, options, label, size = 'md', className }) {
  const onKeyDown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === value);
    const next = options[(i + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length];
    onChange(next.value);
    e.currentTarget.querySelector(`[data-value="${next.value}"]`)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={cx('segmented', `segmented--${size}`, className)} onKeyDown={onKeyDown}>
      {options.map((o) => {
        const active = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            data-value={o.value}
            className={cx('segmented__opt', active && 'is-active', o.tone && `is-${o.tone}`, o.colour && `is-coloured status--${o.colour}`)}
            onClick={() => onChange(o.value)}
          >
            {Icon && <Icon size={14} aria-hidden />}
            <span>{o.label}</span>
            {o.count != null && <span className="segmented__count">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
