import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { getVaultState, openLogins, subscribeVault } from '../services/passwordService';
import { host, loginsForPage } from '../utils/fillMatch';

/** Resolves true once Passwords are unlocked, or false after `ms`. */
function whenUnlocked(ms) {
  return new Promise((resolve) => {
    if (getVaultState().unlocked) return resolve(true);
    let timer = null;
    const stop = subscribeVault(() => {
      if (!getVaultState().unlocked) return;
      stop();
      clearTimeout(timer);
      resolve(true);
    });
    timer = setTimeout(() => {
      stop();
      resolve(false);
    }, ms);
    return undefined;
  });
}

/**
 * Windows: answers the Onedesk Fill browser add-on (electron/browser-fill.cjs) with the logins of the site it is on.
 * When Passwords are locked, Onedesk comes up on Passwords and the add-on waits until they are unlocked.
 */
export function useBrowserFill(toast) {
  const navigate = useNavigate();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  useEffect(() => {
    const fill = window.daybookDesktop?.fill;
    if (!fill) return undefined;
    return fill.onRequest(async (id, url, waitMs) => {
      try {
        if (!getVaultState().unlocked) {
          fill.show();
          navigate('/passwords');
          toastRef.current?.push({ message: `Unlock Passwords to fill your login on ${host(url)}.`, duration: 8000 });
          if (!(await whenUnlocked(waitMs))) return fill.reply(id, { status: 'locked' });
        }
        const { logins } = await openLogins();
        return fill.reply(id, { status: 'ok', logins: loginsForPage(logins, url) });
      } catch {
        return fill.reply(id, { status: 'locked' });
      }
    });
  }, [navigate]);
}
