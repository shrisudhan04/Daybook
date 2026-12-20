import { ArrowLeft, Download, Menu, Moon, Search, SquareArrowOutUpRight, Sun } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SearchBar } from './SearchBar';

function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light');
  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    // Colours blend for a moment instead of flashing.
    const root = document.documentElement;
    root.classList.add('theme-fade');
    window.setTimeout(() => root.classList.remove('theme-fade'), 400);
    root.dataset.theme = next;
    try {
      localStorage.setItem('manual-theme', next);
    } catch {}
    setTheme(next);
  };
  return [theme, toggle];
}

/** Onedesk itself, in the browser. */
const APP_URL = 'https://dailiassist.vercel.app';

/** Top bar: logo, search (a button that opens it on phones), Open Onedesk, downloads and the light/dark switch (light by default). */
export function Navbar({ onMenu, menuOpen }) {
  const [theme, toggle] = useTheme();
  const [searching, setSearching] = useState(false);
  return (
    <header className="topbar no-print">
      <button type="button" className="icon-btn menu-btn" onClick={onMenu} aria-label="Open the documentation menu" aria-expanded={menuOpen} aria-controls="sidebar">
        <Menu size={20} />
      </button>
      <Link to="/" className="brand" aria-label="Onedesk User Manual, home">
        <img src="/icon-192.png" alt="" width="30" height="30" />
        <strong>Onedesk</strong>
        <span>User Manual</span>
      </Link>
      <div className={`topbar__search${searching ? ' mobile-open' : ''}`}>
        {searching && (
          <button type="button" className="icon-btn search-close" onClick={() => setSearching(false)} aria-label="Close search">
            <ArrowLeft size={19} />
          </button>
        )}
        <SearchBar shortcut autoFocus={searching} onDone={() => setSearching(false)} />
      </div>
      <div className="topbar__links">
        <button type="button" className="icon-btn search-toggle" onClick={() => setSearching(true)} aria-label="Search the manual">
          <Search size={19} />
        </button>
        <a href={APP_URL} className="icon-btn has-tip" target="_blank" rel="noopener noreferrer" aria-label="Open Onedesk" data-tip="Open Onedesk">
          <SquareArrowOutUpRight size={18} aria-hidden="true" />
        </a>
        <Link to="/downloads" className="text-btn" aria-label="Download the manuals">
          <Download size={17} aria-hidden="true" /> <span className="label">Downloads</span>
        </Link>
        <button
          type="button"
          role="switch"
          className="theme-switch"
          onClick={toggle}
          aria-checked={theme === 'dark'}
          aria-label="Dark mode"
          title={theme === 'dark' ? 'Dark mode is on: switch to light' : 'Light mode is on: switch to dark'}
        >
          <span className="theme-switch__track" aria-hidden="true">
            <span className="theme-switch__knob">{theme === 'dark' ? <Moon size={13} /> : <Sun size={13} />}</span>
          </span>
        </button>
      </div>
    </header>
  );
}
