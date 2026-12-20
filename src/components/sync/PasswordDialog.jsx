import { useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { useToast } from '../../context/ToastContext';
import { setPassword } from '../../sync/supabase';
import { friendlyAuthError } from '../../sync/authErrors';
import { PasswordStrength, passwordProblem } from './PasswordStrength';

/** Settings › Sync: sets a password for this account (made with a code) or changes it. */
export function PasswordDialog({ email, onClose }) {
  const toast = useToast();
  const [password, setText] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    e?.preventDefault();
    const problem = passwordProblem(password, repeat, email);
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      await setPassword(password);
      toast.success('Password saved. Sign in with it on any device, or keep using a code.');
      onClose();
    } catch (err) {
      setError(friendlyAuthError(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Set or change your password"
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save password'}
          </Button>
        </>
      }
    >
      <form className="auth-form-inline" onSubmit={save} noValidate>
        <p className="hint">For {email}. Codes by email keep working too.</p>
        <label className="auth-field">
          <span>New password</span>
          <span className="auth-password">
            <input type={show ? 'text' : 'password'} aria-label="New password" autoComplete="new-password" value={password} onChange={(e) => setText(e.target.value)} autoFocus disabled={busy} />
            <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show}>
              {show ? 'Hide' : 'Show'}
            </button>
          </span>
          <PasswordStrength password={password} email={email} />
        </label>
        <label className="auth-field">
          <span>Repeat the password</span>
          <input type={show ? 'text' : 'password'} aria-label="Repeat the password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} disabled={busy} />
          {repeat && repeat !== password && <small className="auth-warn">Not the same yet</small>}
        </label>
        {error && (
          <p className="auth-message is-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
