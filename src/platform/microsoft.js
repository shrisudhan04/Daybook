/**
 * Signing in to Microsoft, for tables linked to Excel files online (services/onlineExcelService). One Microsoft
 * account per device; its tokens stay on this device (db.meta, never synced) and go when Onedesk signs out.
 *
 *  - Windows: the sign-in page opens in the browser and comes back to the desktop app (electron/microsoft.cjs).
 *  - Android: it opens in the phone's browser and comes back to app.daybook.planner://ms-auth.
 *  - Web: it opens in a small window that comes back to /ms-auth.html.
 *
 * Needs a Microsoft app ID (an app registration in the Azure portal): VITE_MS_CLIENT_ID, or one saved in Settings.
 */
import { App } from '@capacitor/app';
import { CapacitorHttp, registerPlugin } from '@capacitor/core';
import { db } from '../db/database';
import { getSettings } from '../services/settingsService';
import { platform } from './alerts';

const AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';
export const MS_SCOPE = 'Files.ReadWrite.All offline_access openid profile';
const KEY = 'ms-auth';
const WAIT_MS = 5 * 60 * 1000;
const ANDROID_REDIRECT = 'app.daybook.planner://ms-auth';
const desktop = typeof window !== 'undefined' ? window.daybookDesktop?.microsoft : undefined;
const files = platform === 'android' ? registerPlugin('DaybookFiles') : null;

/** The address each kind of device comes back to, to register in the Azure portal. */
export const REDIRECTS = {
  windows: 'http://localhost',
  android: ANDROID_REDIRECT,
  web: typeof window !== 'undefined' ? `${window.location.origin}/ms-auth.html` : '',
};

/** Thrown when this device has to sign in to Microsoft (again). */
export class MicrosoftSignInNeeded extends Error {
  constructor(message = 'Sign in with Microsoft on this device to keep it up to date.') {
    super(message);
    this.code = 'ms-sign-in';
  }
}

export async function microsoftAppId() {
  return (import.meta.env?.VITE_MS_CLIENT_ID || (await getSettings()).msAppId || '').trim();
}

/** The Microsoft account signed in on this device: { name, email }, or null. */
export async function microsoftAccount() {
  return (await db.meta.get(KEY))?.value?.account || null;
}

export async function signOutMicrosoft() {
  await db.meta.delete(KEY);
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n) => base64url(crypto.getRandomValues(new Uint8Array(n)));

async function pkce() {
  const verifier = random(48);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return { verifier, challenge: base64url(digest), state: random(16) };
}

const authorizeUrl = (clientId, redirect, challenge, state) =>
  `${AUTHORITY}/authorize?${new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirect,
    scope: MS_SCOPE,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    prompt: 'select_account',
  })}`;

function accountFrom(idToken) {
  try {
    const part = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(decodeURIComponent(escape(atob(part))));
    return { name: claims.name || '', email: claims.preferred_username || claims.email || '' };
  } catch {
    return null;
  }
}

/** Swaps a code or a refresh token for tokens. Android and web only; Windows does it in the desktop app. */
async function tokens(form) {
  if (platform === 'android') {
    // From the phone itself and not the page: Microsoft refuses page requests for app sign-ins.
    const res = await CapacitorHttp.post({
      url: `${AUTHORITY}/token`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      data: form,
    });
    const out = typeof res.data === 'string' ? JSON.parse(res.data || '{}') : res.data || {};
    return res.status >= 400 ? { error: out.error_description || out.error || `Microsoft answered ${res.status}` } : out;
  }
  const res = await fetch(`${AUTHORITY}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
  const out = await res.json().catch(() => ({}));
  return res.ok ? out : { error: out.error_description || out.error || `Microsoft answered ${res.status}` };
}

async function save(out, previous) {
  if (out.error) throw new Error(out.error);
  const value = {
    access: out.access_token,
    refresh: out.refresh_token || previous?.refresh,
    expiresAt: Date.now() + Math.max(60, (out.expires_in || 3600) - 120) * 1000,
    account: (out.id_token && accountFrom(out.id_token)) || previous?.account || null,
  };
  await db.meta.put({ key: KEY, value });
  return value;
}

/** Waits for the code to come back, by `listen(onBack)` which returns a way to stop listening. */
function waitForCode(state, open, listen) {
  return new Promise((resolve, reject) => {
    let stop = () => {};
    const timer = setTimeout(() => {
      stop();
      reject(new Error('The Microsoft sign-in took too long. Try again.'));
    }, WAIT_MS);
    stop = listen((query) => {
      const params = new URLSearchParams(query);
      if (params.get('state') !== state) return;
      clearTimeout(timer);
      stop();
      if (params.get('code')) resolve(params.get('code'));
      else reject(new Error(params.get('error_description') || 'The Microsoft sign-in didn’t finish.'));
    });
    Promise.resolve(open()).catch((err) => {
      clearTimeout(timer);
      stop();
      reject(err);
    });
  });
}

async function signInHere(clientId) {
  if (desktop) return desktop.signIn(clientId, MS_SCOPE);
  const { verifier, challenge, state } = await pkce();
  if (platform === 'android') {
    const code = await waitForCode(
      state,
      () => files.openLink({ url: authorizeUrl(clientId, ANDROID_REDIRECT, challenge, state) }),
      (onBack) => {
        const handle = App.addListener('appUrlOpen', ({ url }) => {
          if (url.startsWith(ANDROID_REDIRECT)) onBack(url.slice(url.indexOf('?') + 1));
        });
        return () => Promise.resolve(handle).then((h) => h.remove());
      },
    );
    return tokens({ client_id: clientId, grant_type: 'authorization_code', code, redirect_uri: ANDROID_REDIRECT, code_verifier: verifier, scope: MS_SCOPE });
  }
  const code = await waitForCode(
    state,
    () => {
      const popup = window.open(authorizeUrl(clientId, REDIRECTS.web, challenge, state), 'onedesk-ms', 'width=480,height=680');
      if (!popup) throw new Error('Allow pop-ups for Onedesk to sign in with Microsoft.');
    },
    (onBack) => {
      const handler = (event) => {
        if (event.origin === window.location.origin && event.data?.type === 'onedesk-ms-auth') onBack(String(event.data.search || '').replace(/^\?/, ''));
      };
      window.addEventListener('message', handler);
      return () => window.removeEventListener('message', handler);
    },
  );
  return tokens({ client_id: clientId, grant_type: 'authorization_code', code, redirect_uri: REDIRECTS.web, code_verifier: verifier, scope: MS_SCOPE });
}

/** Opens the Microsoft sign-in and keeps the account on this device. Resolves with { name, email }. */
export async function signInMicrosoft() {
  const clientId = await microsoftAppId();
  if (!clientId) throw new Error('Add the Microsoft app ID first.');
  return (await save(await signInHere(clientId), null)).account;
}

let refreshing = null;
async function refresh(saved) {
  const clientId = await microsoftAppId();
  const out = desktop
    ? await desktop.refresh(clientId, MS_SCOPE, saved.refresh)
    : await tokens({ client_id: clientId, grant_type: 'refresh_token', refresh_token: saved.refresh, scope: MS_SCOPE });
  // Only a refused sign-in needs a new one; a dropped connection is just tried again later.
  if (out.error && /invalid_grant|AADSTS(50173|700082|70000|50076|50079|65001)/.test(out.error)) throw new MicrosoftSignInNeeded();
  return save(out, saved);
}

/** A token for Microsoft Graph, renewed when it runs out. Throws MicrosoftSignInNeeded when a sign-in is needed. */
export async function microsoftToken() {
  const saved = (await db.meta.get(KEY))?.value;
  if (!saved) throw new MicrosoftSignInNeeded();
  if (saved.access && saved.expiresAt > Date.now()) return saved.access;
  if (!saved.refresh) throw new MicrosoftSignInNeeded();
  refreshing ||= refresh(saved).finally(() => {
    refreshing = null;
  });
  return (await refreshing).access;
}
