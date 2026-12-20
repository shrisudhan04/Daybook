import { useEffect, useRef, useState } from 'react';
import { platform } from '../platform/alerts';
import { RELEASES_PAGE } from '../platform/updates';
import { MANUAL_URL, LEGAL_PAGES, SITE_URL, takeSignInLink } from '../utils/links';
import { sendCode, signInWithPassword, verifyCodeAndSetPassword, verifySignInCode } from '../sync/supabase';
import { codeAlreadySent, friendlyAuthError, isRateLimit, lastEmail, rememberEmail, waitSeconds } from '../sync/authErrors';
import { PasswordStrength, passwordProblem } from '../components/sync/PasswordStrength';

const COPY = {
  signin: { title: 'Welcome back', lead: 'Sign in to pick up your tasks, notes and plans where you left off.', submit: 'Sign in', busy: 'Signing in…' },
  signup: { title: 'Create your account', lead: 'One account keeps Onedesk in step on your computer, phone and browser.', submit: 'Create account', busy: 'Sending…' },
  code: { title: 'Sign in with a code', lead: 'No password needed: we email you a code. A new email gets an account straight away.', submit: 'Email me a code', busy: 'Sending…' },
  forgot: { title: 'Choose a new password', lead: "Enter your email and the new password. We'll email you a code to confirm it's you.", submit: 'Email me a code', busy: 'Sending…' },
  enter: { title: 'Enter your code', lead: '', submit: 'Sign in', busy: 'Signing in…' },
  link: { title: 'Signing you in…', lead: 'One moment.', submit: '', busy: '' },
};

const WAIT_SECONDS = 60; // after "too many attempts", and before a new code can be sent

/**
 * Shown instead of the app until someone signs in, in the same look as Deutschly's: one card with email and password,
 * or a code by email. A new account and a forgotten password both go through an emailed code, then the password
 * typed on the form is saved. After sign-in the person's own data comes down from their account.
 */
export default function SignIn() {
  // Opened from the Sign in button in the code email: sign in at once.
  const [link] = useState(takeSignInLink);
  const [view, setView] = useState(link ? 'link' : 'signin');
  const [email, setEmail] = useState(link?.email || lastEmail);
  const [password, setPasswordText] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(null); // { from: 'signup' | 'forgot' | 'code', password }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [waitUntil, setWaitUntil] = useState(0);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [hasCode, setHasCode] = useState(false); // a code went out moments ago: it can be typed in
  const tried = useRef(false);

  const copy = COPY[view];
  const choosing = view === 'signup' || view === 'forgot';
  const waiting = Math.max(0, Math.ceil((waitUntil - now) / 1000));
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const web = platform === 'web';
  const icon = `${import.meta.env.BASE_URL}icon-192.png`;

  // A clock for the countdowns, only while one runs.
  useEffect(() => {
    if (!waiting && !resendIn) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waiting, resendIn]);

  // The email's Sign in button: the code comes with it.
  useEffect(() => {
    if (!link || tried.current) return;
    tried.current = true;
    rememberEmail(link.email);
    verifySignInCode(link.email, link.code).catch(() => {
      setView('code');
      setError('This sign-in link has expired or was already used. Ask for a new code.');
    });
  }, [link]);

  const switchTo = (next) => {
    setView(next);
    setHasCode(false);
    setError('');
    setNotice('');
    setPasswordText('');
    setRepeat('');
    setCode('');
  };

  const fail = (problem) => {
    setError(friendlyAuthError(problem));
    if (isRateLimit(problem)) {
      setWaitUntil(Date.now() + waitSeconds(problem) * 1000);
      setNow(Date.now());
    }
    setHasCode(codeAlreadySent(problem));
  };

  const emailCode = async (address, from) => {
    // A forgotten password only for an account that exists; a code or a new account makes one if needed.
    await sendCode(address, from !== 'forgot');
    setResendAt(Date.now() + WAIT_SECONDS * 1000);
    setNow(Date.now());
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const address = email.trim();
    if (view !== 'enter' && !/^\S+@\S+\.\S+$/.test(address)) return setError('Enter the email address to sign in with.');
    if (view === 'signin' && !password) return setError('Enter your password, or sign in with a code instead.');
    if (choosing) {
      const problem = passwordProblem(password, repeat, address);
      if (problem) return setError(problem);
    }
    setBusy(true);
    try {
      rememberEmail(address);
      if (view === 'signin') await signInWithPassword(address, password);
      if (view === 'code' || choosing) {
        await emailCode(address, view);
        setPending({ from: view, password: choosing ? password : '' });
        switchTo('enter');
        setNotice(
          view === 'signup'
            ? `We sent a code to ${address}. Enter it to finish making your account.`
            : view === 'forgot'
              ? `We sent a code to ${address}. Enter it and your new password is saved.`
              : `We sent a code to ${address}. It works for a few minutes.`,
        );
      }
      if (view === 'enter') {
        const digits = code.replace(/\s/g, '');
        if (!/^\d{6,10}$/.test(digits)) throw new Error('Enter the code from the email: only its digits.');
        await verifyCodeAndSetPassword(address, digits, pending?.password || '');
      }
    } catch (problem) {
      fail(problem);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError('');
    setBusy(true);
    try {
      await emailCode(email.trim(), pending?.from);
      setNotice(`A new code is on its way to ${email.trim()}.`);
    } catch (problem) {
      fail(problem);
    } finally {
      setBusy(false);
    }
  };

  const noticeCaps = (e) => setCapsLock(Boolean(e.getModifierState?.('CapsLock')));
  const back = pending?.from === 'signup' ? 'signup' : pending?.from === 'forgot' ? 'forgot' : 'code';

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <img src={icon} alt="" width="40" height="40" />
          <span>Onedesk</span>
        </div>

        <h1 id="auth-title">{copy.title}</h1>
        <p className="auth-lead">
          {view === 'enter' ? (
            <>
              Check the inbox of <strong>{email.trim()}</strong> and type the code here.
            </>
          ) : (
            copy.lead
          )}
        </p>

        {view !== 'link' && (
          <form onSubmit={submit} noValidate>
            {view === 'enter' ? (
              <label className="auth-field">
                <span>Code</span>
                <input
                  type="text"
                  name="code"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={12}
                  className="auth-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  disabled={busy}
                  autoFocus
                />
              </label>
            ) : (
              <label className="auth-field">
                <span>Email</span>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  autoFocus={!email}
                />
              </label>
            )}

            {(view === 'signin' || choosing) && (
              <label className="auth-field">
                <span>{view === 'forgot' ? 'New password' : 'Password'}</span>
                <span className="auth-password">
                  <input
                    type={show ? 'text' : 'password'}
                    name="password"
                    aria-label={view === 'forgot' ? 'New password' : 'Password'}
                    autoComplete={view === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPasswordText(e.target.value)}
                    onKeyDown={noticeCaps}
                    onKeyUp={noticeCaps}
                    onBlur={() => setCapsLock(false)}
                    disabled={busy}
                    autoFocus={view === 'signin' && !!email}
                  />
                  <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show}>
                    {show ? 'Hide' : 'Show'}
                  </button>
                </span>
                {capsLock && (
                  <small className="auth-warn" role="status">
                    Caps Lock is on
                  </small>
                )}
                {choosing && <PasswordStrength password={password} email={email} />}
              </label>
            )}

            {choosing && (
              <label className="auth-field">
                <span>Repeat the password</span>
                <input
                  type={show ? 'text' : 'password'}
                  name="repeat-password"
                  aria-label="Repeat the password"
                  autoComplete="new-password"
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                  disabled={busy}
                />
                {repeat && repeat !== password && <small className="auth-warn">Not the same yet</small>}
              </label>
            )}

            {error && (
              <p className="auth-message is-error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="auth-message" role="status">
                {notice}
              </p>
            )}

            <button type="submit" className="btn btn--primary btn--md auth-submit" disabled={busy || waiting > 0}>
              {waiting > 0 ? `Try again in ${waiting} s` : busy ? copy.busy : copy.submit}
            </button>
          </form>
        )}

        <div className="auth-links">
          {hasCode && (view === 'code' || choosing) && (
            <button
              type="button"
              onClick={() => {
                setPending({ from: view, password: choosing ? password : '' });
                setResendAt(waitUntil);
                switchTo('enter');
              }}
            >
              Enter the code I got
            </button>
          )}
          {view === 'signin' && (
            <>
              <button type="button" onClick={() => switchTo('code')}>
                Sign in with a code instead
              </button>
              <button type="button" onClick={() => switchTo('forgot')}>
                Forgot password?
              </button>
              <button type="button" onClick={() => switchTo('signup')}>
                Create an account
              </button>
            </>
          )}
          {view === 'enter' && (
            <>
              <button type="button" disabled={busy || resendIn > 0} onClick={resend}>
                {resendIn > 0 ? `Send a new code in ${resendIn} s` : 'Send a new code'}
              </button>
              <button type="button" disabled={busy} onClick={() => switchTo(back)}>
                Use another email
              </button>
            </>
          )}
          {view !== 'signin' && view !== 'link' && (
            <button type="button" onClick={() => switchTo('signin')}>
              Sign in with a password
            </button>
          )}
        </div>
      </section>

      <footer className="auth-foot">
        <p>
          <a href={MANUAL_URL} target="_blank" rel="noopener noreferrer">
            User manual
          </a>
          {web && (
            <>
              {' · '}
              <a href={RELEASES_PAGE} target="_blank" rel="noopener noreferrer">
                Windows and Android apps
              </a>
            </>
          )}
        </p>
        <nav aria-label="About Onedesk">
          {LEGAL_PAGES.map((p) => (
            <a key={p.path} href={`${SITE_URL}${p.path}`} target="_blank" rel="noopener noreferrer">
              {p.label}
            </a>
          ))}
        </nav>
      </footer>
    </main>
  );
}
