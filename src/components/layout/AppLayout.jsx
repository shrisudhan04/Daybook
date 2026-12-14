import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useMemo } from 'react';
import {
  AlarmClock, CalendarDays, LayoutDashboard, ListTodo, Mic, Moon, NotebookPen, PanelLeftClose, PanelLeftOpen, Plus, Settings, StickyNote, Sun, Table2, Users,
} from 'lucide-react';
import { WAKE_PHRASE } from '../../utils/voice';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { updateSettings } from '../../services/settingsService';
import { useSidebar } from '../../hooks/useSidebar';
import { resolveTheme } from '../../hooks/useTheme';
import { isOpen, todaysPlan } from '../../utils/taskLogic';
import { cx } from '../../utils/cx';
import { MENU_SHORTCUTS, menuKeys } from '../../utils/shortcuts';
import { IconButton } from '../ui/Button';
import { MobileNav } from './MobileNav';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/tasks', label: 'My Tasks', icon: ListTodo },
  { to: '/notes', label: 'Notes', icon: NotebookPen },
  { to: '/meetings', label: 'Meetings', icon: Users },
  { to: '/modules', label: 'Modules', icon: Table2 },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/reminders', label: 'Reminders', icon: AlarmClock },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const ID_OF = Object.fromEntries(MENU_SHORTCUTS.filter((s) => s.to).map((s) => [s.to, s.id]));

/** The key of a menu item, as on a keyboard. */
const Key = ({ name }) => name && <kbd aria-hidden>{name.toUpperCase()}</kbd>;

const TITLES = {
  '/': 'Dashboard',
  '/tasks': 'My Tasks',
  '/notes': 'Notes',
  '/meetings': 'Meetings',
  '/modules': 'Modules',
  '/calendar': 'Calendar',
  '/reminders': 'Reminders',
  '/history': 'History',
  '/settings': 'Settings',
};

export function AppLayout() {
  const { tasks, settings, openQuickAdd, voice } = usePlanner();
  const { todayKey } = useClock();
  const { pathname } = useLocation();
  const { closed, toggle } = useSidebar();
  /** With only icons showing, each gets a tooltip. */
  const named = (label) => (closed ? { 'aria-label': label } : {});

  const openToday = useMemo(() => todaysPlan(tasks, todayKey).filter(isOpen).length, [tasks, todayKey]);
  const keys = menuKeys(settings.shortcuts);
  const isDark = resolveTheme(settings.theme) === 'dark';

  useEffect(() => {
    document.title = `${TITLES[pathname] || 'Daybook'} | Daybook`;
  }, [pathname]);

  const toggleTheme = () => updateSettings({ theme: isDark ? 'light' : 'dark' });

  return (
    <div className={cx('app', closed && 'has-small-sidebar')}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar__brand">
          <span className="brand-mark" aria-hidden>
            <svg viewBox="0 0 64 64" width="26" height="26">
              <rect width="64" height="64" rx="16" fill="var(--accent-soft)" />
              <path d="M30 19h20M30 32h14" fill="none" stroke="var(--accent-text)" strokeWidth="6.5" strokeLinecap="round" />
              <circle cx="18" cy="19" r="5.5" fill="currentColor" />
              <circle cx="18" cy="32" r="5.5" fill="currentColor" />
              <g fill="none" stroke="currentColor" opacity="0.55">
                <path d="M30 45h18" strokeWidth="6.5" strokeLinecap="round" />
                <circle cx="18" cy="45" r="4" strokeWidth="3" />
              </g>
            </svg>
          </span>
          <span className="brand-name">Daybook</span>
          <IconButton
            tip
            className={cx('sidebar__toggle', closed && 'tip--right')}
            icon={closed ? PanelLeftOpen : PanelLeftClose}
            size={18}
            label={closed ? 'Open menu' : 'Close menu'}
            aria-expanded={!closed}
            onClick={toggle}
          />
        </div>

        <div className="sidebar__actions">
          <button type="button" className={cx('btn btn--primary btn--md sidebar__new', closed && 'tip tip--right')} {...named('New task')} aria-keyshortcuts={keys.task || undefined} onClick={() => openQuickAdd('task')}>
            <Plus size={16} aria-hidden />
            <span>New task</span>
            <Key name={keys.task} />
          </button>
          <button type="button" className={cx('btn btn--ghost btn--md sidebar__new', closed && 'tip tip--right')} {...named('Quick note')} aria-keyshortcuts={keys.note || undefined} onClick={() => openQuickAdd('note')}>
            <StickyNote size={16} aria-hidden />
            <span>Quick note</span>
            <Key name={keys.note} />
          </button>
        </div>

        <nav className="sidebar__nav">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cx('nav-link', isActive && 'is-active', closed && 'tip tip--right')} {...named(label)} aria-keyshortcuts={keys[ID_OF[to]] || undefined}>
              <Icon size={18} aria-hidden />
              <span className="nav-link__label">{label}</span>
              {to === '/tasks' && openToday > 0 && (
                <span className="nav-link__count" aria-label={`${openToday} open today`}>
                  {openToday}
                </span>
              )}
              <Key name={keys[ID_OF[to]]} />
            </NavLink>
          ))}
        </nav>

        <div className="sidebar__footer">
          {(voice.status === 'listening' || voice.status === 'speaking') && (
            <button
              type="button"
              className={cx('voice-status', voice.status === 'speaking' && 'is-speaking')}
              onClick={voice.readToday}
              title={`Listening for “${WAKE_PHRASE}”. Click to hear today's tasks.`}
            >
              <Mic size={16} aria-hidden />
              <span>{voice.status === 'speaking' ? 'Speaking…' : `Say “${WAKE_PHRASE}”`}</span>
            </button>
          )}
          <button type="button" className={cx('theme-toggle', closed && 'tip tip--right')} onClick={toggleTheme} aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}>
            {isDark ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
            <span>{isDark ? 'Light theme' : 'Dark theme'}</span>
          </button>
          {settings.theme === 'system' && <p className="sidebar__hint">Following your system theme</p>}
        </div>
      </aside>

      <main id="main" className="main" tabIndex={-1}>
        <Outlet />
      </main>

      <MobileNav items={NAV} onAdd={() => openQuickAdd('task')} />
    </div>
  );
}
