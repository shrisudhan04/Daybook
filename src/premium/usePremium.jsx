import { useSyncExternalStore } from 'react';
import { getPremiumState, isUnlocked, subscribePremium } from './premiumService';

export const usePremium = () => useSyncExternalStore(subscribePremium, getPremiumState);

/** True when this account can use `feature` ('meetings', 'tickets' or 'excel'). */
export const useUnlocked = (feature) => isUnlocked(feature, usePremium());

// The upgrade pop-up can be opened from anywhere (a locked button, a badge); UpgradeHost shows it.
let upgradeFor = null;
const listeners = new Set();
export function openUpgrade(feature = null) {
  upgradeFor = { feature };
  listeners.forEach((fn) => fn());
}
export function closeUpgrade() {
  upgradeFor = null;
  listeners.forEach((fn) => fn());
}
export const useUpgradeRequest = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => upgradeFor,
  );

/**
 * For a button that needs premium: returns true when premium, otherwise opens the upgrade pop-up and returns false.
 * `if (!requirePremium('excel')) return;`
 */
export function requirePremium(feature) {
  if (isUnlocked(feature)) return true;
  openUpgrade(feature);
  return false;
}
