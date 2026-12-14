import { db } from '../db/database';
import { LIMITS, validateCategoryName } from '../utils/validation';
import { DEVICE_ONLY_SETTINGS } from '../sync/merge';
import { stamp } from '../sync/tracking';

/** Category colours come from a fixed, colour-blind-checked palette, assigned slot by slot. */
export const CATEGORY_SLOTS = 8;

export const DEFAULT_CATEGORIES = [
  { name: 'Work', slot: 1 },
  { name: 'Personal', slot: 2 },
  { name: 'Learning', slot: 3 },
  { name: 'Projects', slot: 7 },
  { name: 'Health', slot: 6 },
];

export const DEFAULT_SETTINGS = {
  name: '',
  theme: 'system',
  weekStartsOn: 1,
  browserNotifications: false,
  voiceAssistant: false,
  deadlineWarningMin: 60,
  defaultReminder: 'none',
  categories: DEFAULT_CATEGORIES,
  lastRolloverDay: null,
  shortcuts: {}, // your own keys for the side menu: utils/shortcuts.js
};

const KEY = 'prefs';

export async function getSettings() {
  const row = await db.settings.get(KEY);
  return { ...DEFAULT_SETTINGS, ...(row?.value || {}) };
}

export async function updateSettings(patch) {
  if (patch.name !== undefined && patch.name.length > LIMITS.name)
    throw new Error(`Keep your name under ${LIMITS.name} characters.`);
  return db.transaction('rw', db.settings, async () => {
    const current = await getSettings();
    const next = { ...current, ...patch };
    // When each synced setting last changed, so two devices merge field by field.
    const changed = Object.keys(patch).filter((k) => !DEVICE_ONLY_SETTINGS.includes(k));
    if (changed.length) {
      const at = stamp();
      next._fieldMods = { ...(current._fieldMods || {}) };
      for (const k of changed) next._fieldMods[k] = at;
    }
    await db.settings.put({ key: KEY, value: next });
    return next;
  });
}

function freeSlot(categories) {
  for (let slot = 1; slot <= CATEGORY_SLOTS; slot += 1) {
    if (!categories.some((c) => c.slot === slot)) return slot;
  }
  return 0; // past eight categories the colour falls back to neutral; the label still identifies it
}

export async function addCategory(name) {
  const settings = await getSettings();
  const error = validateCategoryName(name, settings.categories);
  if (error) throw new Error(error);
  const category = { name: name.trim(), slot: freeSlot(settings.categories) };
  await updateSettings({ categories: [...settings.categories, category] });
  return category;
}

export async function renameCategory(oldName, newName) {
  const settings = await getSettings();
  const error = validateCategoryName(newName, settings.categories, oldName);
  if (error) throw new Error(error);
  const name = newName.trim();
  await db.transaction('rw', db.settings, db.tasks, db.notes, async () => {
    await updateSettings({
      categories: settings.categories.map((c) => (c.name === oldName ? { ...c, name } : c)),
    });
    await db.tasks.where('category').equals(oldName).modify({ category: name });
    await db.notes.where('category').equals(oldName).modify({ category: name });
  });
}

export async function removeCategory(name) {
  const settings = await getSettings();
  await db.transaction('rw', db.settings, db.tasks, db.notes, async () => {
    await updateSettings({ categories: settings.categories.filter((c) => c.name !== name) });
    await db.tasks.where('category').equals(name).modify({ category: null });
    await db.notes.where('category').equals(name).modify({ category: null });
  });
}
