/** The keys for everything in the side menu. `to` is the page it opens; the others add something. */
export const MENU_SHORTCUTS = [
  { id: 'task', label: 'New task', key: 't' },
  { id: 'note', label: 'Quick note', key: 'n' },
  { id: 'dashboard', label: 'Dashboard', to: '/', key: 'd' },
  { id: 'tasks', label: 'My Tasks', to: '/tasks', key: 'k' },
  { id: 'notes', label: 'Notes', to: '/notes', key: 'o' },
  { id: 'meetings', label: 'Meetings', to: '/meetings', key: 'm' },
  { id: 'modules', label: 'Modules', to: '/modules', key: 'u' },
  { id: 'passwords', label: 'Passwords', to: '/passwords', key: 'p' },
  { id: 'calendar', label: 'Calendar', to: '/calendar', key: 'c' },
  { id: 'reminders', label: 'Reminders', to: '/reminders', key: 'r' },
  { id: 'tickets', label: 'Tickets', to: '/tickets', key: 'i' },
  { id: 'settings', label: 'Settings', to: '/settings', key: 's' },
];

const isKey = (k) => typeof k === 'string' && /^[a-z0-9]$/.test(k);

/** { id: key } for the whole menu: your own choices (settings.shortcuts, '' for no key) over the standard keys. */
export function menuKeys(chosen) {
  const own = (id) => isKey(chosen?.[id]) || chosen?.[id] === '';
  const taken = MENU_SHORTCUTS.filter((s) => own(s.id)).map((s) => chosen[s.id]);
  // A page added later gets no key when you already use its standard one for something else.
  return Object.fromEntries(MENU_SHORTCUTS.map(({ id, key }) => [id, own(id) ? chosen[id] : taken.includes(key) ? '' : key]));
}

/** The choices after giving one menu item another key ('' for none). Throws when the key can't be used. */
export function chooseKey(chosen, id, pressed) {
  const keys = menuKeys(chosen);
  const key = pressed.toLowerCase();
  if (key && !isKey(key)) throw new Error('Choose a letter or a number.');
  const other = key && MENU_SHORTCUTS.find((s) => s.id !== id && keys[s.id] === key);
  if (other) throw new Error(`${key.toUpperCase()} is already the key for ${other.label}.`);
  return { ...keys, [id]: key };
}
