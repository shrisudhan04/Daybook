import { useState, useSyncExternalStore } from 'react';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SignInForm } from './SignInForm';
import { PasswordDialog } from './PasswordDialog';
import { Cloud, CloudOff, KeyRound, LogOut, RefreshCw } from 'lucide-react';
import { formatDistanceToNowStrict } from 'date-fns';
import { Panel } from '../ui/misc';
import { Button } from '../ui/Button';
import { useToast } from '../../context/ToastContext';
import { getSyncState, signOutAndClear, subscribeSync, syncNow } from '../../sync/syncService';

export const useSyncState = () => useSyncExternalStore(subscribeSync, getSyncState);

/**
 * The sign-out questions: are you sure, and (if something hasn't reached the cloud yet) sign out anyway? Used by the
 * Sync panel in Settings and the Sign out button at the bottom of the sidebar.
 */
export function SignOutDialogs({ onClose }) {
  const [busy, setBusy] = useState(false);
  const [unsent, setUnsent] = useState(null); // why signing out had to wait, and how much is waiting
  const signOut = async (force = false) => {
    setBusy(true);
    try {
      await signOutAndClear({ force }); // reloads the app when done
    } catch (err) {
      setUnsent(err.message);
      setBusy(false);
    }
  };
  if (unsent) {
    return (
      <ConfirmDialog
        title="Not everything is saved yet"
        message={`${unsent} If you sign out anyway, what hasn't been saved is lost.`}
        confirmLabel="Sign out anyway"
        busy={busy}
        onConfirm={() => signOut(true)}
        onCancel={onClose}
      />
    );
  }
  return (
    <ConfirmDialog
      title="Sign out of Onedesk?"
      message="Everything is saved in your account. This device will be emptied: sign in again, here or anywhere, to get it all back. Excel file links on this computer will need linking again."
      confirmLabel={busy ? 'Saving…' : 'Sign out'}
      busy={busy}
      onConfirm={() => signOut()}
      onCancel={onClose}
    />
  );
}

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
  const [asking, setAsking] = useState(false);
  const [passwording, setPasswording] = useState(false);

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
            <Button size="sm" variant="ghost" icon={KeyRound} onClick={() => setPasswording(true)}>
              Password
            </Button>
            <Button size="sm" variant="ghost" icon={LogOut} onClick={() => setAsking(true)}>
              Sign out
            </Button>
          </div>
        </div>
        <p className="hint">
          Everything you add is kept in your account. Theme and notification switches stay per device. Signing out empties
          this device; sign in again to get it all back.
        </p>
        {asking && <SignOutDialogs onClose={() => setAsking(false)} />}
        {passwording && <PasswordDialog email={sync.user.email} onClose={() => setPasswording(false)} />}
      </Panel>
    );
  }

  return (
    <Panel id="sync" title="Sync between devices" icon={RefreshCw} tone={2}>
      <SignInForm onSignedIn={() => toast.success('Signed in. Your tasks and notes will sync to your other devices.')} />
      <p className="hint">
        Sign in with the same email on your phone and laptop to see the same tasks, notes and categories on both. What is
        already on this device is added to your account.
      </p>
    </Panel>
  );
}
