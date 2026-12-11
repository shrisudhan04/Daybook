import { registerPlugin } from '@capacitor/core';
import { platform } from './alerts';

/** Daybook's own Android plugin (android/.../home): the Today widget and Share to Daybook. */
const home = platform === 'android' ? registerPlugin('DaybookHome') : null;

export const hasHomeScreen = !!home;

/** Gives the widget the tasks it shows (utils/homeScreen.js widgetTasks). */
export async function setWidgetTasks(tasks) {
  await home?.setWidgetTasks({ tasks });
}

/** Asks the phone to add the Today widget to the home screen. False when the launcher can't. */
export async function pinWidget() {
  if (!home) return false;
  const { asked } = await home.pinWidget();
  return asked;
}

/** Ticks made on the widget that Daybook has not saved yet: [{taskId, done, at}]. */
export async function takeWidgetTicks() {
  if (!home) return [];
  const { ticks } = await home.takeWidgetTicks();
  return ticks || [];
}

/**
 * Listens for the widget and the share sheet: onTicks when the widget was ticked while Daybook
 * runs, onQuickAdd for the widget's + button, onShared({text, subject}) for shared text.
 */
export function onHomeScreen({ onTicks, onQuickAdd, onShared }) {
  if (!home) return () => {};
  const handles = [];
  let gone = false;
  const keep = (h) => (gone ? h.remove() : handles.push(h));
  home.addListener('widgetTicked', () => onTicks()).then(keep);
  home.addListener('launchAction', (e) => e.action === 'quickAdd' && onQuickAdd()).then(keep);
  home.addListener('shared', (e) => onShared({ text: e.text || '', subject: e.subject || '' })).then(keep);
  return () => {
    gone = true;
    handles.forEach((h) => h.remove());
  };
}
