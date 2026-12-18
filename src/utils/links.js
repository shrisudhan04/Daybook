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
