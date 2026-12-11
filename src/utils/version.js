/** "v1.2.3" or "1.2.3" as [1, 2, 3]; null when it isn't a version. */
export function parseVersion(text) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(text || '').trim());
  return match ? match.slice(1).map(Number) : null;
}

/** True when `candidate` is a later version than `current`. */
export function isNewer(candidate, current) {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

export const ANDROID_ASSET = 'Daybook-android.apk';

/** The parts of a GitHub release (api.github.com …/releases/latest) that an update needs. */
export function releaseInfo(release) {
  if (!release || release.draft || release.prerelease) return null;
  const version = parseVersion(release.tag_name)?.join('.');
  if (!version) return null;
  const apk = (release.assets || []).find((a) => a.name === ANDROID_ASSET);
  return {
    version,
    notes: (release.body || '').trim(),
    page: release.html_url,
    publishedAt: release.published_at,
    androidUrl: apk?.browser_download_url || null,
    androidSize: apk?.size || null,
  };
}
