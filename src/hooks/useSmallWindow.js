import { useEffect, useRef, useState } from 'react';
import { smallWindowData } from '../utils/smallWindow';

const small = typeof window !== 'undefined' ? window.daybookDesktop?.small : undefined;

/** Only the Windows app has the small window (electron/small.cjs). */
export const hasSmallWindow = !!small;

/** Whether the small window is open, and a function that opens or closes it. */
export function useSmallWindowOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!small) return undefined;
    small.isOpen().then(setOpen);
    return small.onChange(setOpen);
  }, []);
  return [open, (value) => small?.set(value)];
}

/** Sends the small window its tasks and next reminder, whenever they change or a time passes. */
export function useSmallWindow(tasks, reminders, settings, todayKey, now) {
  const sent = useRef('');
  useEffect(() => {
    if (!small || !tasks || !settings.loaded) return;
    const data = { ...smallWindowData(tasks, reminders, todayKey, now), theme: settings.theme };
    const text = JSON.stringify(data);
    if (text === sent.current) return;
    sent.current = text;
    small.update(data);
  }, [tasks, reminders, settings, todayKey, now]);
}
