import { NavLink, matchPath, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { Menu, Plus } from 'lucide-react';
import { cx } from '../../utils/cx';
import { Popup } from '../ui/Popup';

const IN_BAR = ['/', '/tasks', '/modules'];
const SHORT = { 'My Tasks': 'Tasks', Dashboard: 'Today' };

const Item = ({ to, label, icon: Icon, end, ...rest }) => (
  <NavLink to={to} end={end} className={({ isActive }) => cx('mobile-nav__link', isActive && 'is-active')} {...rest}>
    <Icon size={22} aria-hidden />
    <span>{SHORT[label] || label}</span>
  </NavLink>
);

/** The bottom menu on a phone: three pages, the add button, and the other pages under More. */
export function MobileNav({ items, onAdd }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const bar = useRef(null);
  const more = useRef(null);
  const sheet = useRef(null);
  const [today, tasks, modules] = IN_BAR.map((to) => items.find((n) => n.to === to));
  const others = items.filter((n) => !IN_BAR.includes(n.to));
  // A page opened from More takes its place in the bar, so you can see where you are.
  const here = others.find((n) => matchPath({ path: n.to, end: false }, pathname));
  const MoreIcon = here?.icon || Menu;

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    // The popup can't take the focus until it has been placed.
    const id = setTimeout(() => sheet.current?.querySelector('a')?.focus({ preventScroll: true }));
    return () => clearTimeout(id);
  }, [open]);

  const close = () => {
    setOpen(false);
    more.current?.focus({ preventScroll: true });
  };

  return (
    <nav className="mobile-nav" aria-label="Main navigation" ref={bar}>
      <Item {...today} />
      <Item {...tasks} />
      <button type="button" className="mobile-nav__add" aria-label="Add a task" onClick={onAdd}>
        <Plus size={24} aria-hidden />
      </button>
      <Item {...modules} />
      <button
        ref={more}
        type="button"
        className={cx('mobile-nav__link', here && 'is-active')}
        aria-expanded={open}
        aria-label={here ? `${here.label}, more pages` : 'More pages'}
        onClick={() => setOpen(true)}
      >
        <MoreIcon size={22} aria-hidden />
        <span>{here ? here.label : 'More'}</span>
      </button>
      {open && (
        <Popup anchor={bar} className="more-pages" onClose={close}>
          <nav ref={sheet} aria-label="More pages">
            {others.map((n) => (
              <Item key={n.to} {...n} onClick={() => setOpen(false)} />
            ))}
          </nav>
        </Popup>
      )}
    </nav>
  );
}
