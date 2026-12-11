import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { DEFAULT_SETTINGS } from '../services/settingsService';

/** Live settings merged over defaults; `loaded` is false until IndexedDB has answered. */
export function useSettings() {
  const row = useLiveQuery(() => db.settings.get('prefs').then((r) => r ?? null), []);
  return useMemo(() => ({ ...DEFAULT_SETTINGS, ...(row?.value || {}), loaded: row !== undefined }), [row]);
}
