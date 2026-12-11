import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { currentVersion, installUpdate, latestRelease, updatesInApp } from '../platform/updates';
import { isNewer } from '../utils/version';

const CHECKED_KEY = 'daybook.updateCheckedAt';
const SKIPPED_KEY = 'daybook.updateSkipped';
const CHECK_EVERY_MS = 12 * 3600 * 1000;

/**
 * The phone app's updates: looks for a newer release on GitHub when Daybook opens (at most twice a
 * day), offers it once per version, and installs it on request.
 * status: idle | checking | current | available | downloading | installing | error
 */
export function useAppUpdate() {
  const [state, setState] = useState({ status: 'idle', current: __APP_VERSION__, latest: null, progress: -1, error: null, offer: false });
  const busy = useRef(false);

  const check = useCallback(async ({ quiet = false } = {}) => {
    if (busy.current) return;
    busy.current = true;
    setState((s) => ({ ...s, status: 'checking', error: null }));
    try {
      const [current, latest] = await Promise.all([currentVersion(), latestRelease()]);
      localStorage.setItem(CHECKED_KEY, String(Date.now()));
      const available = !!latest?.androidUrl && isNewer(latest.version, current);
      const skipped = localStorage.getItem(SKIPPED_KEY) === latest?.version;
      setState((s) => ({
        ...s,
        current,
        latest,
        status: available ? 'available' : 'current',
        offer: available && !(quiet && skipped),
      }));
    } catch (err) {
      setState((s) => ({ ...s, status: quiet ? 'idle' : 'error', error: `Couldn't check for updates: ${err.message}` }));
    } finally {
      busy.current = false;
    }
  }, []);

  const install = useCallback(async () => {
    const url = state.latest?.androidUrl;
    if (!url) return;
    setState((s) => ({ ...s, status: 'downloading', progress: 0, error: null }));
    try {
      await installUpdate(url, (progress) => setState((s) => ({ ...s, progress })));
      // Android's installer is open now; Daybook restarts on the new version once it's done.
      setState((s) => ({ ...s, status: 'installing' }));
    } catch (err) {
      setState((s) => ({ ...s, status: 'available', error: err.message }));
    }
  }, [state.latest]);

  /** "Later": not offered again on its own for this version (Settings still shows it). */
  const later = useCallback(() => {
    if (state.latest) localStorage.setItem(SKIPPED_KEY, state.latest.version);
    setState((s) => ({ ...s, offer: false }));
  }, [state.latest]);

  const show = useCallback(() => setState((s) => ({ ...s, offer: true })), []);

  // Back from Android's installer without updating (an update restarts Daybook instead):
  // offer it again rather than staying on "Installing…".
  useEffect(() => {
    if (state.status !== 'installing') return undefined;
    const handle = App.addListener('resume', () => setState((s) => (s.status === 'installing' ? { ...s, status: 'available' } : s)));
    return () => {
      handle.then((h) => h.remove());
    };
  }, [state.status]);

  useEffect(() => {
    if (!updatesInApp) return;
    currentVersion().then((current) => setState((s) => ({ ...s, current }))).catch(() => {});
    const last = Number(localStorage.getItem(CHECKED_KEY) || 0);
    if (Date.now() - last > CHECK_EVERY_MS) check({ quiet: true });
  }, [check]);

  return useMemo(() => ({ ...state, supported: updatesInApp, check, install, later, show }), [state, check, install, later, show]);
}
