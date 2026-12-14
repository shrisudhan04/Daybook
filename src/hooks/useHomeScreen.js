import { useCallback, useEffect, useRef, useState } from 'react';
import { hasHomeScreen, onHomeScreen, setWidgetTasks, takeWidgetTicks } from '../platform/home';
import { setTaskDone } from '../services/taskService';
import { upcomingAlerts } from '../utils/alerts';
import { widgetTasks } from '../utils/homeScreen';

/**
 * Android's home screen: keeps the Today widget up to date, saves the ticks made on it, opens
 * quick add for its + button, and returns text shared to Daybook from another app.
 */
export function useHomeScreen(tasks, settings, todayKey, { openQuickAdd, toast }) {
  const [shared, setShared] = useState(null);
  const applying = useRef(Promise.resolve());

  // Ticks wait on the phone until Daybook runs; they are saved one after another.
  const applyTicks = useCallback(() => {
    applying.current = applying.current.then(async () => {
      const ticks = await takeWidgetTicks();
      for (const tick of ticks) {
        try {
          await setTaskDone(tick.taskId, tick.done, tick.at ? new Date(tick.at) : undefined);
        } catch {
          // The task was deleted meanwhile: nothing to tick.
        }
      }
    });
    return applying.current.catch((err) => toast.error(`Couldn't save the widget's ticks: ${err.message}`));
  }, [toast]);

  useEffect(() => {
    if (!hasHomeScreen) return undefined;
    applyTicks();
    const visible = () => document.visibilityState === 'visible' && applyTicks();
    document.addEventListener('visibilitychange', visible);
    const stop = onHomeScreen({ onTicks: applyTicks, onQuickAdd: openQuickAdd, onShared: setShared });
    return () => {
      document.removeEventListener('visibilitychange', visible);
      stop();
    };
  }, [applyTicks, openQuickAdd]);

  useEffect(() => {
    if (!hasHomeScreen || !tasks || !settings.loaded) return undefined;
    const timer = setTimeout(() => {
      const list = widgetTasks(tasks, todayKey, upcomingAlerts(tasks, settings, new Date()));
      setWidgetTasks(list).catch(() => {});
    }, 300);
    return () => clearTimeout(timer);
  }, [tasks, settings, todayKey]);

  return [shared, useCallback(() => setShared(null), [])];
}
