import { platform } from './alerts';
import { RELEASES_PAGE } from './updates';
import { SITE_URL } from '../utils/links';

/** Always the newest phone app: GitHub sends this address to the latest release's file. */
export const PHONE_APP_FILE = `${RELEASES_PAGE}/latest/download/Daybook-android.apk`;
/** The same file through Onedesk's own site (vercel.json redirects it), for the QR code a phone scans. */
export const PHONE_APP_URL = `${SITE_URL}/android.apk`;

/** The phone app download is offered everywhere but on the phone itself. */
export const offersPhoneApp = platform !== 'android' && platform !== 'ios';

/**
 * Downloads the Android app, nothing else: on the PC app it is saved into Downloads and shown there; in a browser
 * the file downloads and the page stays. Resolves with a line to show, or throws with what went wrong.
 */
export async function downloadPhoneApp() {
  const desktop = typeof window !== 'undefined' ? window.daybookDesktop : null;
  if (desktop?.downloadPhoneApp) {
    const { file, error } = await desktop.downloadPhoneApp();
    if (error) throw new Error(error);
    return `Saved to Downloads as ${file.split(/[\\/]/).pop()}. Copy it to the phone, or scan the QR code in Settings.`;
  }
  const link = document.createElement('a');
  link.href = PHONE_APP_FILE;
  link.download = 'Onedesk-android.apk';
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  return 'Downloading the Android app…';
}
