/**
 * The scrambling behind Passwords, with the browser's own Web Crypto and nothing else.
 *
 * - A random 256-bit vault key scrambles every saved login with AES-GCM (a fresh random iv each time).
 * - The vault key itself is kept only scrambled ("wrapped"): once with a key made from the master password
 *   (PBKDF2-SHA-256, 600,000 rounds, random salt) and once with a key made from the recovery key.
 * - Neither the master password, the recovery key nor the vault key is ever stored or synced. A wrong
 *   password fails AES-GCM's own check, so there is nothing to compare against either.
 */

const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export const PASSWORD_ROUNDS = 600000;
const RECOVERY_ROUNDS = 100000; // the recovery key is random already; the rounds only slow guessing further

export const toB64 = (bytes) => {
  let s = '';
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 1) s += String.fromCharCode(view[i]);
  return btoa(s);
};
export const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const randomBytes = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

async function keyFrom(secret, salt, rounds) {
  const base = await subtle().importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}

async function wrap(vaultKey, secret, rounds) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const wrapper = await keyFrom(secret, salt, rounds);
  const data = await subtle().wrapKey('raw', vaultKey, wrapper, { name: 'AES-GCM', iv });
  return { salt: toB64(salt), iv: toB64(iv), data: toB64(data), rounds };
}

/** The vault key, or null when the secret is wrong. `extractable` only to hand it to the phone's fingerprint store. */
async function unwrap(box, secret, extractable = false) {
  try {
    const wrapper = await keyFrom(secret, fromB64(box.salt), box.rounds);
    return await subtle().unwrapKey(
      'raw',
      fromB64(box.data),
      wrapper,
      { name: 'AES-GCM', iv: fromB64(box.iv) },
      { name: 'AES-GCM', length: 256 },
      extractable,
      ['encrypt', 'decrypt'],
    );
  } catch {
    return null;
  }
}

// Letters and digits that can't be mixed up when written down (no 0/O, 1/I/L).
const RECOVERY_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
/** 25 characters in groups of five: about 124 bits. */
export function makeRecoveryKey() {
  const chars = [];
  while (chars.length < 25) {
    const [b] = randomBytes(1);
    if (b < 248) chars.push(RECOVERY_LETTERS[b % 31]); // 248 = 31 × 8: no letter more likely than another
  }
  return chars.join('').replace(/(.{5})(?=.)/g, '$1-');
}
/** The recovery key as typed: any case, spaces or dashes. */
export const tidyRecoveryKey = (text) => (text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{5})(?=.)/g, '$1-');

/** A new vault: its key, the record to save (no secrets in it) and the recovery key to show once. */
export async function createVault(masterPassword, { rounds = PASSWORD_ROUNDS } = {}) {
  const vaultKey = await subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const recoveryKey = makeRecoveryKey();
  const record = {
    version: 1,
    byPassword: await wrap(vaultKey, masterPassword, rounds),
    byRecovery: await wrap(vaultKey, recoveryKey, Math.min(rounds, RECOVERY_ROUNDS)),
  };
  return { record, recoveryKey, key: await lockedCopy(vaultKey) };
}

/** The same key, no longer exportable. */
async function lockedCopy(key) {
  const raw = await subtle().exportKey('raw', key);
  return subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export const openWithPassword = (record, password, extractable) => unwrap(record.byPassword, password, extractable);
export const openWithRecoveryKey = (record, recoveryKey) => unwrap(record.byRecovery, tidyRecoveryKey(recoveryKey), true);

/** The record after choosing a new master password. Needs the key as opened with the old one (or the recovery key). */
export async function rewrapForPassword(record, extractableKey, newPassword, { rounds = PASSWORD_ROUNDS } = {}) {
  return { ...record, byPassword: await wrap(extractableKey, newPassword, rounds) };
}

/** The raw vault key, for the phone's fingerprint store. */
export const rawKey = async (extractableKey) => toB64(await subtle().exportKey('raw', extractableKey));
/** A vault key handed back by the fingerprint store. */
export const keyFromRaw = (b64) => subtle().importKey('raw', fromB64(b64), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function seal(key, value) {
  const iv = randomBytes(12);
  const data = await subtle().encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value)));
  return { iv: toB64(iv), data: toB64(data) };
}

/** The value, or null when this key didn't seal it. */
export async function unseal(key, box) {
  try {
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.data));
    return JSON.parse(dec.decode(plain));
  } catch {
    return null;
  }
}
