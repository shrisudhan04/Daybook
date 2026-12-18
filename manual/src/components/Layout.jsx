import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { SITE } from '../content';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';

/** The frame every page sits in. Moving to a new page closes the phone menu and goes to the top (or the #part). */
export function Layout() {
  const [menu, setMenu] = useState(false);
  const { pathname, hash } = useLocation();
  useEffect(() => {
    setMenu(false);
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) {
        requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
        if (el.tagName === 'DETAILS') el.open = true;
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return (
    <>
      <a href="#main" className="skip-link">Skip to the content</a>
      <Navbar onMenu={() => setMenu(true)} menuOpen={menu} />
      <div className="shell">
        <Sidebar open={menu} onClose={() => setMenu(false)} />
        <main className="main" id="main" tabIndex={-1}>
          <Outlet />
          <footer className="footer no-print">
            Onedesk User Manual · for Onedesk {SITE.version} · {SITE.platforms}
          </footer>
        </main>
      </div>
    </>
  );
}
