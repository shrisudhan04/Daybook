/** Password tools with no storage: making one, judging one, spotting reuse, and reading other apps' exports. */

const SETS = {
  upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
  lower: 'abcdefghijkmnopqrstuvwxyz',
  digits: '23456789',
  symbols: '!@#$%^&*-_=+?',
};
export const GENERATOR_DEFAULTS = { length: 20, upper: true, lower: true, digits: true, symbols: true };

/** A random number below `n`, with no number more likely than another. */
function below(n) {
  const limit = Math.floor(0x100000000 / n) * n;
  const box = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(box);
  while (box[0] >= limit);
  return box[0] % n;
}

/** A random password with at least one of each kind of character chosen. */
export function makePassword(options = GENERATOR_DEFAULTS) {
  const kinds = Object.keys(SETS).filter((k) => options[k]);
  if (!kinds.length) kinds.push('lower');
  const length = Math.max(kinds.length, Math.min(64, Math.round(options.length) || 20));
  const all = kinds.map((k) => SETS[k]).join('');
  const chars = kinds.map((k) => SETS[k][below(SETS[k].length)]);
  while (chars.length < length) chars.push(all[below(all.length)]);
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = below(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

const COMMON = [
  'password', 'passw0rd', '123456', '12345678', '123456789', 'qwerty', 'qwertyuiop', 'abc123', 'letmein', 'welcome',
  'admin', 'iloveyou', 'monkey', 'dragon', 'football', 'baseball', 'sunshine', 'princess', 'master', 'shadow',
  '111111', '000000', '1q2w3e4r', 'asdfgh', 'zxcvbn', 'trustno1', 'login', 'secret',
];

/**
 * How hard a password is to guess, from 0 to 4, with a word for it. A rough guide from its length, the kinds of
 * characters in it and well-known weak patterns; not a promise.
 */
export function passwordStrength(password = '') {
  if (!password) return { score: 0, label: '' };
  const lower = password.toLowerCase();
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/[0-9]/.test(password)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(password)) pool += 32;
  let bits = password.length * Math.log2(pool || 1);
  if (COMMON.some((w) => lower.includes(w))) bits = Math.min(bits, 20);
  if (/^(.)\1+$/.test(password)) bits = Math.min(bits, 10);
  if (/(012|123|234|345|456|567|678|789|abc|bcd|cde|qwe|wer|asd)/.test(lower)) bits -= 10;
  if (new Set(password).size <= password.length / 3) bits -= 15;
  const score = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { score, label: ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'][score] };
}
export const isWeak = (password) => !!password && passwordStrength(password).score < 2;

/** The ids of logins that share their password with another one. */
export function reusedIds(logins) {
  const byPassword = new Map();
  for (const l of logins) {
    if (!l.password) continue;
    byPassword.set(l.password, [...(byPassword.get(l.password) || []), l.id]);
  }
  return new Set([...byPassword.values()].filter((ids) => ids.length > 1).flat());
}

/** "github.com" from "https://www.github.com/login". */
export function siteName(url = '') {
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`).hostname;
    return host.replace(/^www\./, '');
  } catch {
    return url.trim();
  }
}
/** A link that opens, from what was typed. */
export const siteLink = (url = '') => (/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);

/** Rows of a CSV file: quoted fields, commas and line breaks inside quotes, "" for a quote. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim()));
}

// Column names in Chrome, Edge, Brave, Opera, Safari, Firefox, Bitwarden, 1Password and LastPass exports.
const COLUMNS = {
  name: ['name', 'title'],
  url: ['url', 'login_uri', 'website', 'web site', 'origin_url'],
  username: ['username', 'login_username', 'user name', 'login', 'email'],
  password: ['password', 'login_password'],
  notes: ['note', 'notes', 'extra', 'comments'],
};

/** Logins from a password export: [{ name, url, username, password, notes }]. Throws when it isn't one. */
export function loginsFromCsv(text) {
  const [head, ...rows] = parseCsv(text);
  const names = (head || []).map((h) => h.trim().toLowerCase());
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, options]) => [k, names.findIndex((n) => options.includes(n))]));
  if (at.password < 0) throw new Error("This file has no password column. Export your passwords as a CSV file from your browser or password app.");
  return rows
    .map((r) => {
      const get = (k) => (at[k] >= 0 ? (r[at[k]] || '').trim() : '');
      const url = get('url');
      return { name: get('name') || siteName(url) || get('username') || 'Login', url, username: get('username'), password: r[at.password] || '', notes: get('notes') };
    })
    .filter((l) => l.password || l.username);
}

/** True when two logins are the same one (so importing twice adds nothing). */
export const sameLogin = (a, b) => siteName(a.url) === siteName(b.url) && (a.username || '') === (b.username || '') && (a.password || '') === (b.password || '');
