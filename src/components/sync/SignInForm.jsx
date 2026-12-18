import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { sendSignInCode, verifySignInCode } from '../../sync/supabase';

/**
 * Sign-in by emailed code: an email, then the code from the email. `onSignedIn` runs once the code is right.
 * `link` ({ email, code }, from the email's Sign in button) fills both in and signs in straight away.
 */
export function SignInForm({ onSignedIn, autoFocus = false, link = null }) {
  const [email, setEmail] = useState(link?.email || '');
  const [code, setCode] = useState(link?.code || '');
  const [sentTo, setSentTo] = useState(link?.email || null);
  const [busy, setBusy] = useState(!!link);
  const [error, setError] = useState('');
  const tried = useRef(false);

  useEffect(() => {
    if (!link || tried.current) return;
    tried.current = true;
    verifySignInCode(link.email, link.code)
      .then(() => {
        setSentTo(null);
        onSignedIn?.();
      })
      .catch(() => setError('This sign-in link has expired or was already used. Ask for a new code.'))
      .finally(() => setBusy(false));
  }, [link, onSignedIn]);

  const run = (fn) => async (e) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const send = run(async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw new Error('Enter the email address to sign in with.');
    await sendSignInCode(email);
    setSentTo(email.trim());
    setCode('');
  });

  const verify = run(async () => {
    if (!/^\d{6,10}$/.test(code.trim())) throw new Error('Enter the code from the email.');
    await verifySignInCode(sentTo, code);
    setSentTo(null);
    onSignedIn?.();
  });

  if (!sentTo) {
    return (
      <form className="settings-row sign-in-form" onSubmit={send}>
        <Field
          label="Email"
          hint="We email you a sign-in code. No password needed."
          error={error}
          addon={
            <Button type="submit" variant="primary" disabled={busy}>
              Email me a code
            </Button>
          }
        >
          <input
            className="input"
            type="email"
            autoComplete="email"
            autoFocus={autoFocus}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </Field>
      </form>
    );
  }
  return (
    <form className="settings-row sign-in-form" onSubmit={verify}>
      <Field
        label={`Code sent to ${sentTo}`}
        hint="Check your inbox, then enter the code here."
        error={error}
        addon={
          <Button type="submit" variant="primary" disabled={busy}>
            Sign in
          </Button>
        }
      >
        <input
          className="input"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="123456"
          maxLength={10}
        />
      </Field>
      <Button variant="ghost" onClick={() => setSentTo(null)} disabled={busy}>
        Use another email
      </Button>
    </form>
  );
}
