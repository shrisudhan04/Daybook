import { useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { IconButton } from './Button';
import { Popup } from './Popup';
import { cx } from '../../utils/cx';
import { MenuIcon } from './MenuIcon';

/**
 * One "…" menu of actions in place of a row of icon buttons in a header.
 * `items`: { icon, label, onClick, danger, disabled, hidden } in order; '-' draws a line between groups.
 * Lines at the start or end, or two in a row (after hidden items), are left out.
 */
export function ActionsMenu({ items, label = 'Actions', className }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const shown = items.filter((x) => x && (x === '-' || !x.hidden));
  const tidy = shown.filter((x, i) => x !== '-' || (i > 0 && i < shown.length - 1 && shown[i - 1] !== '-'));
  if (!tidy.some((x) => x !== '-')) return null;
  return (
    <>
      <IconButton
        ref={ref}
        tip
        size={18}
        icon={MoreHorizontal}
        label={label}
        className={cx('actions-menu', className)}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list" role="menu">
          {tidy.map((x, i) =>
            x === '-' ? (
              <hr key={`line-${i}`} className="actions-menu__line" />
            ) : (
              <button
                key={x.label}
                type="button"
                role="menuitem"
                disabled={x.disabled}
                className={cx('option row-menu__item', x.danger && 'is-danger')}
                onClick={() => {
                  setOpen(false);
                  x.onClick();
                }}
              >
                <MenuIcon icon={x.icon} label={x.label} danger={x.danger} tone={x.tone} />
                <span className="option__label">{x.label}</span>
              </button>
            ),
          )}
        </Popup>
      )}
    </>
  );
}
