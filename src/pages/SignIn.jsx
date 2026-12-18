import { useState } from 'react';
import { AlarmClock, ArrowRight, BookOpen, KeyRound, ListTodo, LogIn, NotebookPen, ShieldCheck, Smartphone, Table2, Users } from 'lucide-react';
import { SignInForm } from '../components/sync/SignInForm';
import { Modal } from '../components/ui/Modal';
import { platform } from '../platform/alerts';
import { RELEASES_PAGE } from '../platform/updates';
import { MANUAL_URL, LEGAL_PAGES, SITE_URL, takeSignInLink } from '../utils/links';

const FEATURES = [
  { icon: ListTodo, title: 'Tasks', text: 'Type a task in one line: the day, time and priority are read from it.' },
  { icon: NotebookPen, title: 'Notes', text: 'Notes with headings, checklists and pictures, pinned and tagged.' },
  { icon: Users, title: 'Meetings', text: 'Questions to raise, the answers you got and the follow-ups.' },
  { icon: Table2, title: 'Tables', text: 'Excel-like sheets with formulas, linked to your Excel files.' },
  { icon: KeyRound, title: 'Passwords', text: 'A locked vault for your logins, filled in on phone and browser.' },
  { icon: AlarmClock, title: 'Reminders', text: 'Reminders, alarms and travel tickets that remind you in time.' },
];

/**
 * Shown instead of the app until someone signs in: what Onedesk is, and a Sign in button that opens the sign-in
 * pop-up. After sign-in the person's own data comes down from their account; nobody else's is ever shown.
 */
export default function SignIn() {
  // Opened from the Sign in button in the code email: sign in at once.
  const [link] = useState(takeSignInLink);
  const [open, setOpen] = useState(!!link);
  const web = platform === 'web';
  const icon = `${import.meta.env.BASE_URL}icon-192.png`;

  return (
    <div className="welcome">
      <header className="welcome__bar">
        <span className="welcome__brand">
          <img src={icon} alt="" width="32" height="32" /> Onedesk
        </span>
        <button type="button" className="btn btn--primary btn--md" onClick={() => setOpen(true)}>
          <LogIn size={16} aria-hidden /> Sign in
        </button>
      </header>

      <main className="welcome__main">
        <section className="welcome__hero" aria-labelledby="welcome-title">
          <span className="welcome__badge">
            <ShieldCheck size={14} aria-hidden /> Private to your account
          </span>
          <h1 id="welcome-title" className="welcome__title">
            Your day, your notes and your plans, <em>in one place.</em>
          </h1>
          <p className="welcome__lead">
            Tasks, notes, meetings, tables, passwords and reminders, kept in step on your computer, phone and browser. Sign in with your email to see
            your own data.
          </p>
          <div className="welcome__actions">
            <button type="button" className="btn btn--primary btn--md welcome__cta" onClick={() => setOpen(true)}>
              Sign in with email <ArrowRight size={16} aria-hidden />
            </button>
            <a className="btn btn--secondary btn--md" href={MANUAL_URL} target="_blank" rel="noopener noreferrer">
              <BookOpen size={16} aria-hidden /> User manual
            </a>
          </div>
        </section>

        <ul className="welcome__features">
          {FEATURES.map(({ icon: Icon, title, text }, i) => (
            <li key={title} style={{ '--i': i }}>
              <span className="welcome__icon">
                <Icon size={20} aria-hidden />
              </span>
              <strong>{title}</strong>
              <span>{text}</span>
            </li>
          ))}
        </ul>

        {web && (
          <p className="welcome__apps">
            <Smartphone size={15} aria-hidden /> Also on Windows and Android:{' '}
            <a href={RELEASES_PAGE} target="_blank" rel="noopener noreferrer">
              get the apps
            </a>
          </p>
        )}
        <nav className="welcome__legal" aria-label="About Onedesk">
          {LEGAL_PAGES.map((p) => (
            <a key={p.path} href={`${SITE_URL}${p.path}`} target="_blank" rel="noopener noreferrer">
              {p.label}
            </a>
          ))}
        </nav>
      </main>

      {open && (
        <Modal title="Sign in to Onedesk" size="sm" hideHeader onRequestClose={() => setOpen(false)} className="sign-in-pop">
          <img className="sign-in__logo" src={icon} alt="" width="48" height="48" />
          <h2 className="sign-in__title">Sign in to Onedesk</h2>
          <p className="sign-in__lead">Enter your email to see your own tasks, notes and plans.</p>
          <SignInForm autoFocus link={link} />
          <p className="hint sign-in__note">Use the same email on your phone and computer. A new email makes a new account.</p>
          {/* Last, so the email box gets the focus first; it sits in the corner. */}
          <button type="button" className="icon-btn sign-in-pop__close" aria-label="Close" onClick={() => setOpen(false)}>
            ×
          </button>
        </Modal>
      )}
    </div>
  );
}
