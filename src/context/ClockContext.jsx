import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { toDayKey } from '../utils/date';

const ClockContext = createContext({ now: new Date(), todayKey: toDayKey() });

/**
 * One shared clock for the whole app. It ticks every 20 seconds and on returning
 * to the tab, so "today", overdue states and the day rollover update by themselves
 * when the date changes while the page is open.
 */
export function ClockProvider({ children }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = setInterval(tick, 20000);
    const onVisible = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', tick);
    };
  }, []);

  const value = useMemo(() => ({ now, todayKey: toDayKey(now) }), [now]);
  return <ClockContext.Provider value={value}>{children}</ClockContext.Provider>;
}

export const useClock = () => useContext(ClockContext);
