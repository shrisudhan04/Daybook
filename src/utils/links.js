/** The Onedesk user manual (manual/ in this repo, published on Vercel). */
export const MANUAL_URL = 'https://onedesk-manual.vercel.app';

/** Opens the manual (or one page of it) in the browser: Windows and Android hand it to the system browser. */
export function openManual(path = '') {
  window.open(`${MANUAL_URL}${path}`, '_blank', 'noopener');
}

/** The public policy pages (made by legal/build-legal.mjs), on the web app's site so they open without signing in. */
export const SITE_URL = 'https://dailiassist.vercel.app';
export const LEGAL_PAGES = [
  { path: '/pricing', label: 'Pricing' },
  { path: '/terms', label: 'Terms' },
  { path: '/privacy', label: 'Privacy' },
  { path: '/refunds', label: 'Refunds' },
  { path: '/contact', label: 'Contact' },
];

/**
 * The sign-in link in the code email: https://…/#signin=<code>&email=<email>. The part after # never reaches a
 * server. Returns { email, code } once, and takes it out of the address bar straight away.
 */
function readSignInLink() {
  if (typeof window === 'undefined' || !window.location.hash.startsWith('#signin=')) return null;
  // Read by hand, not with URLSearchParams, which turns the + of an address like me+test@gmail.com into a space.
  const params = new Map(
    window.location.hash
      .slice(1)
      .split('&')
      .map((part) => part.split('='))
      .map(([k, v = '']) => {
        try {
          return [k, decodeURIComponent(v)];
        } catch {
          return [k, v];
        }
      }),
  );
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  const code = (params.get('signin') || '').trim();
  const email = (params.get('email') || '').trim();
  return /^\d{6,10}$/.test(code) && /^\S+@\S+\.\S+$/.test(email) ? { email, code } : null;
}

// Read as soon as Onedesk loads, before anything moves to another page (opening on a new note would lose it).
let pendingSignInLink = readSignInLink();
export function takeSignInLink() {
  const link = pendingSignInLink;
  pendingSignInLink = null;
  return link;
}
