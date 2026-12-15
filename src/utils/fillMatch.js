/**
 * Which saved logins belong to a website, for filling them in the browser (the Onedesk Fill add-on). The phone
 * follows the same rules in android/.../vault/FillMatch.java.
 */

/** Second-level names under a country ending, as in example.co.uk or example.com.au. */
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'or', 'ne', 'go', 'gen', 'nic', 'res']);

/** The host of a web address, without www. or m.: "https://www.mail.google.com/x" gives "mail.google.com". */
export function host(url = '') {
  let s = String(url).trim().toLowerCase();
  const scheme = s.indexOf('://');
  if (scheme >= 0) s = s.slice(scheme + 3);
  s = s.split(/[/?#]/)[0];
  s = s.slice(s.lastIndexOf('@') + 1).split(':')[0];
  while (s.startsWith('www.') || s.startsWith('m.')) s = s.slice(s.indexOf('.') + 1);
  return s;
}

/** The name a site is registered under: "accounts.google.com" gives "google.com", "a.example.co.uk" "example.co.uk". */
export function site(h = '') {
  const parts = h.split('.');
  const n = parts.length;
  if (n <= 2) return h;
  const country = parts[n - 1].length === 2 && SECOND_LEVEL.has(parts[n - 2]);
  return parts.slice(n - (country ? 3 : 2)).join('.');
}

/** True when the login's website is the same site as the page (any part of it). */
export function sameSite(loginUrl, pageUrl) {
  const a = host(loginUrl);
  const b = host(pageUrl);
  return !!a && !!b && site(a) === site(b);
}

const EMAIL = /[^\s/|,;()<>]+@[^\s/|,;()<>]+\.[a-z]{2,}/i;

/** What goes in the username box: the saved username, or only the email when it holds more, as in "shri or shri@mail.com". */
export function fillUsername(username = '') {
  const u = String(username).trim();
  const email = u.match(EMAIL);
  return email && email[0] !== u ? email[0] : u;
}

/** The logins for the page, by name, as the add-on gets them: only those of that site. */
export function loginsForPage(logins, pageUrl) {
  return logins
    .filter((l) => sameSite(l.url, pageUrl))
    .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }))
    .slice(0, 20)
    .map((l) => ({ name: l.name || site(host(l.url)), username: fillUsername(l.username), password: l.password || '' }));
}
