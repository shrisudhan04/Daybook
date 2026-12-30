import { registerPlugin } from '@capacitor/core';
import { platform } from './alerts';

/** Onedesk's own Android plugin (android/.../home): the home screen widgets and Share to Onedesk. */
const home = platform === 'android' ? registerPlugin('DaybookHome') : null;

export const hasHomeScreen = !!home;

/** Gives the widget the tasks it shows (utils/homeScreen.js widgetTasks). */
export async function setWidgetTasks(tasks) {
  await home?.setWidgetTasks({ tasks });
}

/** Gives the other widgets what they show (utils/homeScreen.js widgetLists). */
export async function setWidgetLists(lists) {
  await home?.setWidgetLists(lists);
}

/** Asks the phone to add a widget ('today', 'reminders', 'renewals' or 'log') to the home screen. False when the launcher can't. */
export async function pinWidget(widget = 'today') {
  if (!home) return false;
  const { asked } = await home.pinWidget({ widget });
  return asked;
}

/** Ticks made on the widget that Onedesk has not saved yet: [{taskId, done, at}]. */
export async function takeWidgetTicks() {
  if (!home) return [];
  const { ticks } = await home.takeWidgetTicks();
  return ticks || [];
}

/**
 * Listens for the widget and the share sheet: onTicks when the widget was ticked while Onedesk
 * runs, onQuickAdd for the widget's + button, onOpenPage(path) for a widget that opens a page, onShared({text, subject}) for shared text.
 */
export function onHomeScreen({ onTicks, onQuickAdd, onOpenPage, onShared }) {
  if (!home) return () => {};
  const handles = [];
  let gone = false;
  const keep = (h) => (gone ? h.remove() : handles.push(h));
  home.addListener('widgetTicked', () => onTicks()).then(keep);
  home.addListener('launchAction', (e) => (e.action === 'quickAdd' ? onQuickAdd() : e.action?.startsWith('open:/') && onOpenPage(e.action.slice(5)))).then(keep);
  home.addListener('shared', (e) => onShared({ text: e.text || '', subject: e.subject || '' })).then(keep);
  return () => {
    gone = true;
    handles.forEach((h) => h.remove());
  };
}
