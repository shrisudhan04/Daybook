/**
 * Categories on a page (Modules, the tables of a module, Meetings): you name them, put items in them, pin items
 * to the top of theirs and drag items between them.
 *   settings.groups = { [scope]: [{ id, name }] }   the categories of a page, in order (synced with settings)
 *   note.groupId, note.pinned                         where an item is, and whether it is pinned (synced with it)
 * A scope is 'modules', 'meetings' or `tables:<moduleId>`.
 */
import { getSettings, updateSettings } from './settingsService';
import { updateNote } from './noteService';
import { newId } from '../utils/cx';

export const GROUP_NAME_LIMIT = 60;

const cleanName = (name) => {
  const text = (name || '').replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('Give the category a name.');
  if (text.length > GROUP_NAME_LIMIT) throw new Error(`Keep the name under ${GROUP_NAME_LIMIT} characters.`);
  return text;
};

async function change(scope, fn) {
  const settings = await getSettings();
  const all = settings.groups || {};
  const next = fn([...(all[scope] || [])]);
  await updateSettings({ groups: { ...all, [scope]: next } });
  return next;
}

/** A new category at the end. Gives it. */
export async function addGroup(scope, name) {
  const text = cleanName(name);
  let made = null;
  await change(scope, (list) => {
    if (list.some((g) => g.name.toLowerCase() === text.toLowerCase())) throw new Error(`There is already a category "${text}".`);
    made = { id: newId(), name: text };
    return [...list, made];
  });
  return made;
}

export const renameGroup = (scope, id, name) => {
  const text = cleanName(name);
  return change(scope, (list) => {
    if (list.some((g) => g.id !== id && g.name.toLowerCase() === text.toLowerCase())) throw new Error(`There is already a category "${text}".`);
    return list.map((g) => (g.id === id ? { ...g, name: text } : g));
  });
};

/** Moves a category up (-1) or down (+1). */
export const moveGroup = (scope, id, by) =>
  change(scope, (list) => {
    const i = list.findIndex((g) => g.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

/** Deletes a category; what was in it goes back to "Other". */
export async function deleteGroup(scope, id, itemIds) {
  await change(scope, (list) => list.filter((g) => g.id !== id));
  await Promise.all(itemIds.map((itemId) => updateNote(itemId, { groupId: null })));
}

export const putInGroup = (itemId, groupId) => updateNote(itemId, { groupId: groupId || null });
export const setPinned = (itemId, pinned) => updateNote(itemId, { pinned: !!pinned });

/**
 * Puts an item at a place in a category: `ids` is that category's items in their new order (the moved one included).
 * Each gets its place (groupRank) and the moved one its category; only what changed is saved.
 */
export async function placeInGroup(itemId, groupId, ids, current) {
  const writes = [];
  ids.forEach((id, i) => {
    const was = current.get(id);
    const patch = {};
    if (was?.groupRank !== i + 1) patch.groupRank = i + 1;
    if (id === itemId && (was?.groupId || null) !== (groupId || null)) patch.groupId = groupId || null;
    if (Object.keys(patch).length) writes.push(updateNote(id, patch));
  });
  await Promise.all(writes);
}
