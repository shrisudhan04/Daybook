import { describe, expect, it } from 'vitest';
import { ANDROID_ASSET, isNewer, parseVersion, releaseInfo } from '../src/utils/version';

describe('versions', () => {
  it('reads release tags', () => {
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('1.10.0')).toEqual([1, 10, 0]);
    expect(parseVersion('1.2')).toBeNull();
    expect(parseVersion('latest')).toBeNull();
  });

  it('compares each part as a number', () => {
    expect(isNewer('1.10.0', '1.9.9')).toBe(true);
    expect(isNewer('v2.0.0', '1.99.99')).toBe(true);
    expect(isNewer('1.1.0', '1.1.0')).toBe(false);
    expect(isNewer('1.0.9', '1.1.0')).toBe(false);
    expect(isNewer('nonsense', '1.0.0')).toBe(false);
  });
});

describe('releaseInfo', () => {
  const release = {
    tag_name: 'v1.2.0',
    body: '  Faster sync  ',
    html_url: 'https://github.com/shrisudhan04/Daybook/releases/tag/v1.2.0',
    published_at: '2026-12-20T10:00:00Z',
    assets: [
      { name: 'Daybook Setup 1.2.0.exe', browser_download_url: 'https://github.com/x.exe', size: 1 },
      { name: ANDROID_ASSET, browser_download_url: 'https://github.com/shrisudhan04/Daybook/releases/download/v1.2.0/Daybook-android.apk', size: 6000000 },
    ],
  };

  it('finds the phone app in a release', () => {
    expect(releaseInfo(release)).toEqual({
      version: '1.2.0',
      notes: 'Faster sync',
      page: release.html_url,
      publishedAt: release.published_at,
      androidUrl: release.assets[1].browser_download_url,
      androidSize: 6000000,
    });
  });

  it('ignores drafts, pre-releases and tags that are not versions', () => {
    expect(releaseInfo({ ...release, draft: true })).toBeNull();
    expect(releaseInfo({ ...release, prerelease: true })).toBeNull();
    expect(releaseInfo({ ...release, tag_name: 'nightly' })).toBeNull();
    expect(releaseInfo({ ...release, assets: [] }).androidUrl).toBeNull();
  });
});
