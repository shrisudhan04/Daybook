import { useEffect, useState } from 'react';
import { Ban, CalendarClock, Megaphone, RefreshCw, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { SignOutDialogs } from '../components/sync/SyncPanel';
import { formatPrice, loadAnnouncements } from './premiumService';
import { openUpgrade, usePremium } from './usePremium';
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
          <button type="button" className="announce__close close-x" aria-label="Close this announcement" onClick={() => close(a.id)}>
            <X size={15} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}

const REMINDER_SEEN = 'onedesk-premium-reminder-closed';
const DAY = 864e5;

/**
 * What to remind this account of, if anything: Premium ending soon (paid once, stopped renewing, given until a date,
 * or a trial) or an AutoPay renewal coming up, within the days the admin chose.
 */
export function premiumReminder(p, now = Date.now()) {
  if (!p || p.loading || p.admin || !p.premium || !p.currentEnd) return null;
  const end = new Date(p.currentEnd).getTime();
  const left = Math.ceil((end - now) / DAY);
  if (!(end > now)) return null;
  const date = new Date(end).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
  const when = left <= 1 ? 'tomorrow' : `in ${left} days`;
  if (p.status === 'active') {
    if (!p.autopayDays || left > p.autopayDays) return null;
    const amount = p.renewAmount ? `${formatPrice(p.renewAmount)} ` : '';
    return { kind: 'autopay', key: `autopay:${p.currentEnd}`, text: `Your ${p.plan === 'yearly' ? 'yearly' : 'monthly'} Premium renews ${when} (${date}): AutoPay will charge ${amount}then. Keep enough in your account, or stop renewing in Settings.` };
  }
  if (!['paid', 'cancelling', 'granted', 'trial'].includes(p.status)) return null;
  if (!p.reminderDays || left > p.reminderDays) return null;
  const what = p.status === 'trial' ? 'Your free trial' : 'Your Premium';
  return { kind: 'ending', key: `ending:${p.currentEnd}:${left}`, text: `${what} ends ${when} (${date}). Meetings, Tickets and the Excel features lock after that; nothing you made is deleted.` };
}

/** Reminds the account that Premium ends soon, or that AutoPay will charge soon; closing it hides it for a day. */
export function PremiumReminderBar() {
  const premium = usePremium();
  const navigate = useNavigate();
  const [closed, setClosed] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(REMINDER_SEEN) || 'null');
    } catch {
      return null;
    }
  });
  const reminder = premiumReminder(premium);
  if (!reminder) return null;
  if (closed && closed.key === reminder.key && Date.now() - closed.at < DAY) return null;
  const close = () => {
    const next = { key: reminder.key, at: Date.now() };
    localStorage.setItem(REMINDER_SEEN, JSON.stringify(next));
    setClosed(next);
  };
  const Icon = reminder.kind === 'autopay' ? RefreshCw : CalendarClock;
  return (
    <div className="announce-stack">
      <div className={`announce announce--${reminder.kind}`} role="status">
        <Icon size={16} aria-hidden />
        <p>
          {reminder.text}{' '}
          {reminder.kind === 'ending' ? (
            <button type="button" className="announce__act" onClick={() => openUpgrade()}>
              {premium.status === 'trial' ? 'Get Premium' : 'Add more time'}
            </button>
          ) : (
            <button type="button" className="announce__act" onClick={() => navigate('/settings#premium')}>
              Manage
            </button>
          )}
        </p>
        <button type="button" className="announce__close close-x" aria-label="Close this reminder for today" onClick={close}>
          <X size={15} aria-hidden />
        </button>
      </div>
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
