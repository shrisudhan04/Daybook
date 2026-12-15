import { registerPlugin } from '@capacitor/core';
import { platform } from './alerts';

/**
 * The phone side of Passwords (android/.../vault/VaultPlugin.java): fingerprint unlock through the Android
 * Keystore, blocking screenshots, and a clipboard that marks passwords as sensitive and can clear them.
 */
const vault = platform === 'android' ? registerPlugin('DaybookVault') : null;

/** True when this device can unlock Passwords with a fingerprint (or face) that the phone checks. */
export async function canUseFingerprint() {
  if (!vault) return false;
  try {
    const { available } = await vault.available();
    return !!available;
  } catch {
    return false;
  }
}

/** True when fingerprint unlock is turned on here. */
export async function fingerprintIsOn() {
  if (!vault) return false;
  try {
    const { on } = await vault.isOn();
    return !!on;
  } catch {
    return false;
  }
}

/** Keeps the vault key behind the fingerprint. Asks for the fingerprint once. False when it was cancelled. */
export async function turnOnFingerprint(rawKeyB64) {
  try {
    await vault.enable({ key: rawKeyB64 });
    return true;
  } catch (err) {
    if (err?.code === 'CANCELLED') return false;
    throw new Error(err?.message || "Couldn't turn on fingerprint unlock.");
  }
}

/** The vault key after a fingerprint check, or null when cancelled. Throws when fingerprints changed since. */
export async function keyFromFingerprint() {
  try {
    const { key } = await vault.unlock();
    return key;
  } catch (err) {
    if (err?.code === 'CANCELLED') return null;
    if (err?.code === 'CHANGED') throw new Error('Your fingerprints changed, so fingerprint unlock was turned off. Use your master password, then turn it on again.');
    throw new Error(err?.message || "Couldn't unlock with your fingerprint.");
  }
}

export async function turnOffFingerprint() {
  await vault?.disable();
}

/** Blocks screenshots and blanks Onedesk in the recent-apps view while Passwords are on screen. */
export function blockScreenshots(on) {
  vault?.setSecure({ on }).catch(() => {});
}

let lastCopy = 0;
/** Copies text; a password is cleared from the clipboard after `clearAfterMs` unless something else was copied since. */
export async function copySecret(text, { clearAfterMs = 30000 } = {}) {
  const mine = ++lastCopy;
  if (vault) await vault.copy({ text, sensitive: true });
  else await navigator.clipboard.writeText(text);
  if (clearAfterMs) {
    setTimeout(() => {
      if (mine !== lastCopy) return;
      if (vault) vault.clearCopy({ text }).catch(() => {});
      else navigator.clipboard.writeText('').catch(() => {});
    }, clearAfterMs);
  }
}

/** Copies text that isn't secret (a username). */
export async function copyText(text) {
  lastCopy += 1; // a password copied before stays: it isn't on the clipboard any more
  if (vault) await vault.copy({ text, sensitive: false });
  else await navigator.clipboard.writeText(text);
}

// Filling logins in Chrome and other apps on the phone (vault/FillService.java).

/** { supported, enabled, saved }: the phone can fill, Onedesk is its autofill service, logins are kept for it. */
export async function fillStatus() {
  if (!vault) return { supported: false, enabled: false, saved: false };
  try {
    return await vault.fillStatus();
  } catch {
    return { supported: false, enabled: false, saved: false };
  }
}

/** Opens Android's choice of autofill service. Resolves 'choice', or 'settings' where the phone has no such page. */
export async function openFillSettings() {
  const { opened } = await vault.openFillSettings();
  return opened;
}

/** Keeps the logins, scrambled behind the fingerprint, for filling. Replaces the ones kept before. */
export async function keepLoginsForFilling(logins) {
  if (!vault) return;
  await vault.setFillLogins({
    logins: logins.map((l) => ({ name: l.name || '', url: l.url || '', username: l.username || '', password: l.password || '' })),
  });
}

/** Removes the logins kept for filling. */
export async function stopFilling() {
  await vault?.clearFillLogins();
}
