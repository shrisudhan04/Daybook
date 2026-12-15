import { useState, useSyncExternalStore } from 'react';
import { Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react';
import { formatDistanceToNowStrict } from 'date-fns';
import { Panel } from '../ui/misc';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { useToast } from '../../context/ToastContext';
import { getSyncState, signOutOfSync, subscribeSync, syncNow } from '../../sync/syncService';
import { sendSignInCode, verifySignInCode } from '../../sync/supabase';

export const useSyncState = () => useSyncExternalStore(subscribeSync, getSyncState);

function statusLine(s) {
  if (s.status === 'syncing') return 'Syncing…';
  if (s.status === 'offline') return 'Offline. Changes are saved here and sync when you are back online.';
  if (s.status === 'error') return `Sync failed: ${s.error}. Onedesk keeps retrying.`;
  if (s.lastSyncedAt) return `Synced ${formatDistanceToNowStrict(new Date(s.lastSyncedAt), { addSuffix: true })}.`;
  return 'Waiting to sync.';
}

export function SyncPanel() {
  const sync = useSyncState();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!sync.configured) {
    return (
      <Panel id="sync" title="Sync between devices" icon={RefreshCw} tone={2}>
        <p className="hint">
          <CloudOff size={12} aria-hidden /> This build has no cloud set up, so your data stays on this device. See the README
          to connect a Supabase project.
        </p>
      </Panel>
    );
  }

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
    toast.success('Signed in. Your tasks and notes will sync to your other devices.');
  });

  if (sync.user) {
    return (
      <Panel id="sync" title="Sync between devices" icon={RefreshCw} tone={2}>
        <div className="settings-row settings-row--split">
          <div>
            <p className="settings-row__title">
              <Cloud size={14} aria-hidden /> {sync.user.email}
            </p>
            <p className="hint" aria-live="polite">
              {statusLine(sync)}
            </p>
            {sync.passwordsHeld && (
              <p className="hint">
                Passwords aren't syncing yet: the cloud doesn't take them. Run supabase/schema.sql again in Supabase, then press Sync now.
              </p>
            )}
            {sync.fileError && (
              <p className="hint">
                Documents files couldn't be sent to the cloud: {sync.fileError}. If the file store isn't set up yet, run supabase/schema.sql again in Supabase.
              </p>
            )}
          </div>
          <div className="settings-row__actions">
            <Button size="sm" icon={RefreshCw} onClick={() => syncNow()} disabled={sync.status === 'syncing'}>
              Sync now
            </Button>
            <Button size="sm" variant="ghost" icon={LogOut} onClick={run(signOutOfSync)} disabled={busy}>
              Sign out
            </Button>
          </div>
        </div>
        <p className="hint">
          Tasks, notes, categories and history sync. Theme and notification switches stay per device. Signing out keeps
          everything on this device.
        </p>
      </Panel>
    );
  }

  return (
    <Panel id="sync" title="Sync between devices" icon={RefreshCw} tone={2}>
      {!sentTo ? (
        <form className="settings-row" onSubmit={send}>
          <Field
            label="Email"
            hint="We email you a sign-in code. No password needed."
            error={error}
            addon={
              <Button type="submit" variant="primary" disabled={busy}>
                Send code
              </Button>
            }
          >
            <input
              className="input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </Field>
        </form>
      ) : (
        <form className="settings-row" onSubmit={verify}>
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
      )}
      <p className="hint">
        Sign in with the same email on your phone and laptop to see the same tasks, notes and categories on both. What is
        already on this device is added to your account.
      </p>
    </Panel>
  );
}
