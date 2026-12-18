import { ChevronDown, Download, FileDown, Home, Images, Keyboard, LifeBuoy, PlayCircle, Wrench, CircleHelp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { GETTING_STARTED, MODULES, featuresOf, MANUALS } from '../content';
import { Icon } from '../lib/icons';

function Group({ title, id, children, defaultOpen = true }) {
  const key = `manual-nav-${id}`;
  const [open, setOpen] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? defaultOpen : v === '1';
    } catch {
      return defaultOpen;
    }
  });
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(key, open ? '0' : '1');
    } catch {}
  };
  return (
    <div className="sidebar__group">
      <button type="button" className="sidebar__heading" aria-expanded={open} aria-controls={`nav-${id}`} onClick={toggle}>
        {title} <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && <ul id={`nav-${id}`}>{children}</ul>}
    </div>
  );
}

const Item = ({ to, icon: I, children, end }) => (
  <li>
    <NavLink to={to} end={end} className={({ isActive }) => `side-link${isActive ? ' active' : ''}`}>
      {I && <I size={16} aria-hidden="true" />}
      {children}
    </NavLink>
  </li>
);

/** The documentation menu: on a computer always beside the page, on a phone a drawer from the left. */
export function Sidebar({ open, onClose }) {
  const { pathname } = useLocation();
  const current = pathname.split('/')[2];
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const pdf = (platform) => MANUALS.find((m) => m.id === `${platform}-manual`);
  return (
    <>
      {open && <div className="scrim" onClick={onClose} aria-hidden="true" />}
      <nav className={`sidebar no-print${open ? ' open' : ''}`} aria-label="Documentation" id="sidebar">
        <ul>
          <Item to="/" icon={Home} end>
            Home
          </Item>
        </ul>
        <Group title="Getting started" id="start">
          {GETTING_STARTED.map((g) => (
            <Item key={g.id} to={`/getting-started/${g.id}`} icon={() => <Icon name={g.icon} size={16} />}>
              {g.title}
            </Item>
          ))}
        </Group>
        <Group title="Application features" id="features">
          {MODULES.map((m) => (
            <li key={m.id}>
              <NavLink to={`/features/${m.id}`} end className={({ isActive }) => `side-link${isActive ? ' active' : ''}`}>
                <Icon name={m.icon} size={16} />
                {m.title}
              </NavLink>
              {current === m.id && pathname.startsWith('/features/') && (
                <ul className="side-sub">
                  {featuresOf(m.id).map((f) => (
                    <Item key={f.id} to={`/features/${m.id}/${f.id}`}>
                      {f.title}
                    </Item>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </Group>
        <Group title="Learn" id="learn">
          <Item to="/videos" icon={PlayCircle}>Video tutorials</Item>
          <Item to="/gallery" icon={Images}>Screenshot gallery</Item>
          <Item to="/shortcuts" icon={Keyboard}>Keyboard shortcuts</Item>
        </Group>
        <Group title="Download user manuals" id="downloads">
          <Item to="/downloads" icon={Download} end>Download center</Item>
          {['desktop', 'phone'].map((p) => {
            const m = pdf(p);
            const label = p === 'desktop' ? 'Desktop manual (PDF)' : 'Mobile manual (PDF)';
            return (
              <li key={p}>
                {m?.file ? (
                  <a className="side-link" href={m.file} download={m.fileName}>
                    <FileDown size={16} aria-hidden="true" /> {label}
                  </a>
                ) : (
                  <NavLink className="side-link" to="/downloads">
                    <FileDown size={16} aria-hidden="true" /> {label}
                  </NavLink>
                )}
              </li>
            );
          })}
        </Group>
        <Group title="Help" id="help">
          <Item to="/faq" icon={CircleHelp}>Frequently asked questions</Item>
          <Item to="/troubleshooting" icon={Wrench}>Troubleshooting</Item>
          <Item to="/support" icon={LifeBuoy}>Contact support</Item>
        </Group>
      </nav>
    </>
  );
}
