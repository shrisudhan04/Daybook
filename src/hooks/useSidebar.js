import { useEffect, useState } from 'react';

const KEY = 'daybook-sidebar';
const SMALL = '(max-width: 1080px)';

/** Whether the side menu shows only icons: what you chose on this device, or else what suits the window. */
export function useSidebar() {
  const [choice, setChoice] = useState(() => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  });
  const [small, setSmall] = useState(() => window.matchMedia(SMALL).matches);
  useEffect(() => {
    const media = window.matchMedia(SMALL);
    const update = () => setSmall(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const closed = choice ? choice === 'closed' : small;
  const toggle = () => {
    const next = closed ? 'open' : 'closed';
    setChoice(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // It still works until the app closes.
    }
  };
  return { closed, toggle };
}
