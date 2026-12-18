import { useEffect, useState } from 'react';
import { Ban, Megaphone, X } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { SignOutDialogs } from '../components/sync/SyncPanel';
import { loadAnnouncements } from './premiumService';
import { usePremium } from './usePremium';
import { MANUAL_URL } from '../utils/links';

const DISMISSED = 'onedesk-announcements-dismissed';
const dismissed = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISSED) || '[]'));
  } catch {
    return new Set();
  }
};

/** The admin's announcements, at the top of every page until closed (each one once per device). */
export function AnnouncementBar() {
  const { premium, loading } = usePremium();
  const [items, setItems] = useState([]);
  const [hidden, setHidden] = useState(dismissed);

  useEffect(() => {
    if (loading) return undefined;
    let live = true;
    const load = () => loadAnnouncements().then((list) => live && setItems(list));
    load();
    const onShow = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [premium, loading]);

  const shown = items.filter((a) => !hidden.has(a.id));
  if (!shown.length) return null;
  const close = (id) => {
    const next = new Set(hidden).add(id);
    localStorage.setItem(DISMISSED, JSON.stringify([...next].slice(-50)));
    setHidden(next);
  };
  return (
    <div className="announce-stack">
      {shown.map((a) => (
        <div key={a.id} className="announce" role="status">
          <Megaphone size={16} aria-hidden />
          <p>
            {a.message}
            {a.link && (
              <>
                {' '}
                <a href={a.link} target="_blank" rel="noopener noreferrer">
                  Learn more
                </a>
              </>
            )}
          </p>
          <button type="button" className="announce__close" aria-label="Close this announcement" onClick={() => close(a.id)}>
            <X size={15} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}

/** In place of every page when the admin has blocked this account. */
export function BlockedScreen() {
  const [signingOut, setSigningOut] = useState(false);
  return (
    <div className="page">
      <section className="premium-lock blocked">
        <span className="premium-lock__icon blocked__icon">
          <Ban size={30} aria-hidden />
        </span>
        <h2>This account is blocked</h2>
        <p>It can't be used right now. If you think this is a mistake, write to onedesk.supportteam@gmail.com from this account's email.</p>
        <div className="blocked__actions">
          <Button onClick={() => setSigningOut(true)}>Sign out</Button>
          <Button variant="ghost" onClick={() => window.open(`${MANUAL_URL}`, '_blank', 'noopener')}>
            User manual
          </Button>
        </div>
      </section>
      {signingOut && <SignOutDialogs onClose={() => setSigningOut(false)} />}
    </div>
  );
}
