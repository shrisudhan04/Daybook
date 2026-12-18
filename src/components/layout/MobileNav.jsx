import { NavLink, matchPath, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, LogOut, Menu, Plus } from 'lucide-react';
import { cx } from '../../utils/cx';
import { Popup } from '../ui/Popup';
import { openManual } from '../../utils/links';
import { PremiumBadge } from '../../premium/PremiumUI';
import { SignOutDialogs, useSyncState } from '../sync/SyncPanel';

const IN_BAR = ['/', '/tasks', '/modules'];
const SHORT = { 'My Tasks': 'Tasks', Dashboard: 'Today' };

const Item = ({ to, label, icon: Icon, end, premium: needsPremium, locked, ...rest }) => (
  <NavLink to={to} end={end} className={({ isActive }) => cx('mobile-nav__link', isActive && 'is-active')} {...rest}>
    <Icon size={22} aria-hidden />
    {needsPremium && locked && <PremiumBadge compact />}
    <span>{SHORT[label] || label}</span>
  </NavLink>
);

/** The bottom menu on a phone: three pages, the add button, and the other pages under More, in one row that scrolls sideways. */
export function MobileNav({ items, onAdd, premium = true }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const sync = useSyncState();
  const [signingOut, setSigningOut] = useState(false);
  const bar = useRef(null);
  const more = useRef(null);
  const sheet = useRef(null);
  const [today, tasks, modules] = IN_BAR.map((to) => items.find((n) => n.to === to));
  const others = items.filter((n) => !IN_BAR.includes(n.to));
  // More is marked while one of its pages is open, but always stays More.
  const here = others.find((n) => matchPath({ path: n.to, end: false }, pathname));

  useEffect(() => setOpen(false), [pathname]);
  // A fade at each end of the row that has more to scroll to.
  const edges = () => {
    const row = sheet.current;
    if (!row) return;
    row.classList.toggle('more-left', row.scrollLeft > 2);
    row.classList.toggle('more-right', row.scrollLeft + row.clientWidth < row.scrollWidth - 2);
  };
  useEffect(() => {
    if (!open) return undefined;
    // The popup can't take the focus until it has been placed; the open page scrolls into sight.
    const id = setTimeout(() => {
      const row = sheet.current;
      if (!row) return;
      const active = row.querySelector('.is-active');
      if (active) row.scrollLeft = Math.max(0, active.offsetLeft - (row.clientWidth - active.clientWidth) / 2);
      edges();
      (active || row.querySelector('a'))?.focus({ preventScroll: true });
    });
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
        aria-label={here ? `More pages, ${here.label} is open` : 'More pages'}
        onClick={() => setOpen(true)}
      >
        <Menu size={22} aria-hidden />
        <span>More</span>
      </button>
      {open && (
        <Popup anchor={bar} className="more-pages" onClose={close}>
          <nav ref={sheet} aria-label="More pages" className="more-pages__row" onScroll={edges}>
            {others.map((n) => (
              <Item key={n.to} {...n} locked={!premium} onClick={() => setOpen(false)} />
            ))}
            <button
              type="button"
              className="mobile-nav__link"
              aria-label="User manual (opens in the browser)"
              onClick={() => {
                setOpen(false);
                openManual();
              }}
            >
              <BookOpen size={22} aria-hidden />
              <span>Manual</span>
            </button>
            {sync.user && (
              <button
                type="button"
                className="mobile-nav__link"
                aria-label={`Sign out (${sync.user.email})`}
                onClick={() => {
                  setOpen(false);
                  setSigningOut(true);
                }}
              >
                <LogOut size={22} aria-hidden />
                <span>Sign out</span>
              </button>
            )}
          </nav>
        </Popup>
      )}
      {signingOut && <SignOutDialogs onClose={() => setSigningOut(false)} />}
    </nav>
  );
}
