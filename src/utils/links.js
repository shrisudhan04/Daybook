/** The Onedesk user manual (manual/ in this repo, published on Vercel). */
export const MANUAL_URL = 'https://onedesk-manual.vercel.app';

/** Opens the manual (or one page of it) in the browser: Windows and Android hand it to the system browser. */
export function openManual(path = '') {
  window.open(`${MANUAL_URL}${path}`, '_blank', 'noopener');
}
