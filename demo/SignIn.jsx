import { useState } from 'react';
import { Button } from '../src/components/ui/Button';
import { Field } from '../src/components/ui/Field';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The demo's sign-in: an email, no password and no code. Each email gets its own demo data in this browser; nothing
 * is sent anywhere. It looks like the app's own sign-in page (src/pages/SignIn.jsx), which emails a code.
 */
export function DemoSignIn({ recent, onSignIn, onForget }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const value = email.trim().toLowerCase();
    if (!EMAIL.test(value)) return setError('Type an email address, like you@example.com.');
    onSignIn(value);
  };
  return (
    <main className="sign-in">
      <section className="sign-in__card" aria-labelledby="sign-in-title">
        <img className="sign-in__logo" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width="48" height="48" />
        <h1 id="sign-in-title" className="sign-in__title">
          Onedesk demo
        </h1>
        <p className="sign-in__lead">Sign in with an email to see your own demo tasks, notes, meetings and tables.</p>
        <form className="settings-row sign-in-form" onSubmit={submit} noValidate>
          <Field
            label="Email"
            hint="Practice sign-in: no password and no email is sent. Each email has its own demo data."
            error={error}
            addon={
              <Button type="submit" variant="primary">
                Sign in
              </Button>
            }
          >
            <input
              className="input"
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError('');
              }}
              placeholder="you@example.com"
            />
          </Field>
        </form>
        {recent.length > 0 && (
          <div className="demo-recent">
            <p className="hint">Signed in on this browser before:</p>
            <ul>
              {recent.map((r) => (
                <li key={r}>
                  <Button variant="secondary" size="sm" onClick={() => onSignIn(r)}>
                    {r}
                  </Button>
                  <button type="button" className="demo-recent__forget" onClick={() => onForget(r)} aria-label={`Forget ${r} and delete its demo data`} title="Forget this email and delete its demo data">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="hint sign-in__note">The data stays in this browser only. A new email starts with fresh sample data.</p>
      </section>
    </main>
  );
}
