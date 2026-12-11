import { registerPlugin } from '@capacitor/core';
import { platform } from './alerts';
import { releaseInfo } from '../utils/version';

/** Daybook's releases are published on GitHub (scripts/release-android.mjs). */
export const RELEASES_PAGE = 'https://github.com/shrisudhan04/Daybook/releases';
const LATEST = 'https://api.github.com/repos/shrisudhan04/Daybook/releases/latest';

/** Daybook's own Android plugin (android/.../update) that installs a downloaded release. */
const updater = platform === 'android' ? registerPlugin('DaybookUpdate') : null;

/** The phone app updates itself; the web app is always current, and Windows has its installer. */
export const updatesInApp = !!updater;

export async function currentVersion() {
  if (updater) return (await updater.info()).version;
  return __APP_VERSION__;
}

/** Debug builds may read releases from elsewhere, for testing (localStorage "daybook.updateFeed"). */
async function feedUrl() {
  const override = localStorage.getItem('daybook.updateFeed');
  if (override && updater && (await updater.info()).debug) return override;
  return LATEST;
}

/** The newest published release, or null when there is none yet. */
export async function latestRelease() {
  const response = await fetch(await feedUrl(), { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
  return releaseInfo(await response.json());
}

/** Downloads the release and opens Android's installer; onProgress gets 0–100 (or -1 when unknown). */
export async function installUpdate(url, onProgress) {
  const handle = await updater.addListener('downloadProgress', (e) => onProgress?.(e.percent));
  try {
    await updater.install({ url });
  } finally {
    handle.remove();
  }
}
