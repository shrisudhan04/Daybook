import { useSyncExternalStore } from 'react';

const media = () => window.matchMedia('(max-width: 560px)');
const subscribe = (fn) => {
  const m = media();
  m.addEventListener('change', fn);
  return () => m.removeEventListener('change', fn);
};

/** Whether the window is as narrow as a phone, for a layout that styles alone can't make. */
export const usePhone = () => useSyncExternalStore(subscribe, () => media().matches, () => false);
