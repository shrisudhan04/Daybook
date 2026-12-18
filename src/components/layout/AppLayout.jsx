import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock, BookOpen, CalendarDays, KeyRound, LayoutDashboard, ListTodo, LogOut, Mic, Moon, NotebookPen, PanelLeftClose, PanelLeftOpen, Plus, Settings, StickyNote, Sun, Table2, Ticket, Users, ShieldCheck } from 'lucide-react';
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
import { openManual } from '../../utils/links';
import { PremiumBadge, UpgradeHost } from '../../premium/PremiumUI';
import { usePremium } from '../../premium/usePremium';
import { AnnouncementBar, BlockedScreen, PremiumReminderBar } from '../../premium/AccountNotices';
import { ButtonLocks } from '../../premium/ButtonLocks';
import { isUnlocked } from '../../premium/premiumService';
import { SignOutDialogs, useSyncState } from '../sync/SyncPanel';

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/tasks', label: 'My Tasks', icon: ListTodo },
  { to: '/notes', label: 'Notes', icon: NotebookPen },
  { to: '/meetings', label: 'Meetings', icon: Users, feature: 'meetings' },
  { to: '/modules', label: 'Modules', icon: Table2 },
  { to: '/passwords', label: 'Passwords', icon: KeyRound },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/reminders', label: 'Reminders', icon: AlarmClock },
  { to: '/tickets', label: 'Tickets', icon: Ticket, feature: 'tickets' },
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
  '/passwords': 'Passwords',
  '/calendar': 'Calendar',
  '/reminders': 'Reminders',
  '/tickets': 'Tickets',
  '/history': 'History',
  '/settings': 'Settings',
  '/admin': 'Admin',
};

export function AppLayout() {
  const { tasks, settings, openQuickAdd, voice } = usePlanner();
  const { todayKey } = useClock();
  const { pathname } = useLocation();
  const { closed, toggle } = useSidebar();
  const sync = useSyncState();
  const premium = usePremium();
  const nav = premium.admin ? [...NAV, { to: '/admin', label: 'Admin', icon: ShieldCheck }] : NAV;
  const [signingOut, setSigningOut] = useState(false);
  /** With only icons showing, each gets a tooltip. */
  const named = (label) => (closed ? { 'aria-label': label } : {});

  const openToday = useMemo(() => todaysPlan(tasks, todayKey).filter(isOpen).length, [tasks, todayKey]);
  const keys = menuKeys(settings.shortcuts);
  const isDark = resolveTheme(settings.theme) === 'dark';

  useEffect(() => {
    document.title = `${TITLES[pathname] || 'Onedesk'} | Onedesk`;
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
              <rect width="64" height="64" rx="16" fill="currentColor" />
              <rect x="25" y="10" width="26" height="20" rx="4" fill="#fff" opacity="0.5" />
              <rect x="21" y="17" width="30" height="22" rx="4" fill="#fff" opacity="0.75" />
              <rect x="17" y="25" width="34" height="26" rx="5" fill="#fff" />
              <rect x="23" y="33" width="18" height="4.5" rx="2.25" fill="currentColor" />
              <rect x="23" y="41" width="12" height="4.5" rx="2.25" fill="currentColor" />
            </svg>
          </span>
          <span className="brand-name">Onedesk</span>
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
          {nav.map(({ to, label, icon: Icon, end, feature }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cx('nav-link', isActive && 'is-active', closed && 'tip tip--right')} {...named(label)} aria-keyshortcuts={keys[ID_OF[to]] || undefined}>
              <Icon size={18} aria-hidden />
              <span className="nav-link__label">{label}</span>
              {to === '/tasks' && openToday > 0 && (
                <span className="nav-link__count" aria-label={`${openToday} open today`}>
                  {openToday}
                </span>
              )}
              {feature && !isUnlocked(feature, premium) && <PremiumBadge compact />}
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
          <button type="button" className={cx('theme-toggle', closed && 'tip tip--right')} onClick={() => openManual()} aria-label="User manual (opens in the browser)">
            <BookOpen size={16} aria-hidden />
            <span>User manual</span>
          </button>
          <button type="button" className={cx('theme-toggle', closed && 'tip tip--right')} onClick={toggleTheme} aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}>
            {isDark ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
            <span>{isDark ? 'Light theme' : 'Dark theme'}</span>
          </button>
          {settings.theme === 'system' && <p className="sidebar__hint">Following your system theme</p>}
          {sync.user && (
            <button
              type="button"
              className={cx('theme-toggle sidebar__sign-out', closed && 'tip tip--right')}
              onClick={() => setSigningOut(true)}
              aria-label={`Sign out (${sync.user.email})`}
              title={closed ? undefined : `Signed in as ${sync.user.email}`}
            >
              <LogOut size={16} aria-hidden />
              <span>Sign out</span>
            </button>
          )}
          {signingOut && <SignOutDialogs onClose={() => setSigningOut(false)} />}
        </div>
      </aside>

      <main id="main" className="main" tabIndex={-1}>
        <AnnouncementBar />
        {!premium.blocked && <PremiumReminderBar />}
        {premium.blocked ? <BlockedScreen /> : <Outlet />}
        <UpgradeHost />
        <ButtonLocks />
      </main>

      <MobileNav items={nav} isLocked={(feature) => !!feature && !isUnlocked(feature, premium)} onAdd={() => openQuickAdd('task')} />
    </div>
  );
}
