import { NavLink, useLocation } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { Plus } from 'lucide-react';
import { cx } from '../../utils/cx';

const FIXED = ['/', '/tasks'];
const FIRST_IN_STRIP = '/modules';
const SHORT = { 'My Tasks': 'Tasks', Dashboard: 'Today' };

const Item = ({ to, label, icon: Icon, end, ...rest }) => (
  <NavLink to={to} end={end} className={({ isActive }) => cx('mobile-nav__link', isActive && 'is-active')} {...rest}>
    <Icon size={22} aria-hidden />
    <span>{SHORT[label] || label}</span>
  </NavLink>
);

/** The bottom menu on a phone: Today, Tasks and the add button, then every other page in a strip that scrolls sideways. */
export function MobileNav({ items, onAdd }) {
  const { pathname } = useLocation();
  const strip = useRef(null);
  const [today, tasks] = FIXED.map((to) => items.find((n) => n.to === to));
  const rest = items.filter((n) => !FIXED.includes(n.to));
  const others = [...rest.filter((n) => n.to === FIRST_IN_STRIP), ...rest.filter((n) => n.to !== FIRST_IN_STRIP)];

  // A fade at each end that has more to scroll to.
  const edges = () => {
    const box = strip.current;
    if (!box) return;
    box.classList.toggle('more-left', box.scrollLeft > 2);
    box.classList.toggle('more-right', box.scrollLeft + box.clientWidth < box.scrollWidth - 2);
  };
  useEffect(edges);

  // The open page's icon scrolls into sight in the strip.
  useEffect(() => {
    const active = strip.current?.querySelector('.is-active');
    if (!active) return;
    const box = strip.current;
    const left = active.offsetLeft - (box.clientWidth - active.clientWidth) / 2;
    box.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [pathname]);

  return (
    <nav className="mobile-nav" aria-label="Main navigation">
      <Item {...today} />
      <Item {...tasks} />
      <button type="button" className="mobile-nav__add" aria-label="Add a task" onClick={onAdd}>
        <Plus size={24} aria-hidden />
      </button>
      <div className="mobile-nav__strip" ref={strip} onScroll={edges}>
        {others.map((n) => (
          <Item key={n.to} {...n} />
        ))}
      </div>
    </nav>
  );
}
