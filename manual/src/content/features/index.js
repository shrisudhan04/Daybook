import { DASHBOARD } from './dashboard.js';
import { TASKS } from './tasks.js';
import { NOTES } from './notes.js';
import { MEETINGS } from './meetings.js';
import { MODULE_FEATURES } from './modules.js';
import { DOCUMENTS } from './documents.js';
import { PASSWORDS } from './passwords.js';
import { CALENDAR } from './calendar.js';
import { REMINDERS } from './reminders.js';
import { TICKETS } from './tickets.js';
import { SETTINGS } from './settings.js';
import { APPS } from './apps.js';

/**
 * Every feature guide. Fields (all but id, module, title and summary are optional):
 *   id, module            the address: /features/<module>/<id>
 *   title, summary        the heading and the one line under it
 *   purpose               what it does and why (a paragraph or a list of them)
 *   where                 how to get to it
 *   platforms             ['desktop', 'phone']: where it exists
 *   steps                 { all: [...] } or { desktop: [...], phone: [...] }; a step is text or { text, shot, note }
 *   extra                 more sections: [{ heading, body, list, steps }]
 *   shots, video          screenshot ids and a video id (made by scripts/capture.mjs)
 *   notes, warnings       short notes; warnings are shown first, in orange
 *   shortcuts             [{ keys, action }]
 *   issues                [{ problem, message, cause, fix: [...] }]
 *   related               ids of other features
 *   keywords              words people search with that aren't in the text
 *   updated               the date the guide last changed (yyyy-mm-dd)
 * Text can use [[Button]], {{Key}}, **bold** and (link)(/path).
 */
export const FEATURES = [...DASHBOARD, ...TASKS, ...NOTES, ...MEETINGS, ...MODULE_FEATURES, ...DOCUMENTS, ...PASSWORDS, ...CALENDAR, ...REMINDERS, ...TICKETS, ...SETTINGS, ...APPS];
