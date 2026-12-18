// The live Onedesk demo (public/demo): the real app, with made-up data kept in the reader's browser.

/** The page each module opens on in the demo. Modules with no entry only exist in the installed apps. */
const MODULE_PATHS = {
  dashboard: '/',
  tasks: '/tasks',
  notes: '/notes',
  meetings: '/meetings',
  modules: '/modules',
  documents: '/modules?view=documents',
  passwords: '/passwords',
  calendar: '/calendar',
  reminders: '/reminders',
  tickets: '/tickets',
  settings: '/settings',
};

/** Guides about things the demo cannot do: the cloud, the installed apps, Excel and the browser add-on. */
const NOT_IN_DEMO = new Set(['sign-in-sync', 'claim-data', 'sign-out', 'phone-autofill', 'browser-fill', 'excel-link', 'excel-panel', 'two-vaults']);

/** Where a guide's demo starts, or null when the demo can't show it. */
export function demoPathFor(feature) {
  if (!feature || NOT_IN_DEMO.has(feature.id)) return null;
  if (feature.tryPath !== undefined) return feature.tryPath;
  return MODULE_PATHS[feature.module] ?? null;
}

export const modulePath = (id) => MODULE_PATHS[id] ?? null;

/** The demo's address, opening on `path` (an Onedesk page such as /tasks). */
export const demoUrl = (path = '/') => `/demo/index.html?to=${encodeURIComponent(path)}`;
