import { describe, expect, it } from 'vitest';
import { fillUsername, host, loginsForPage, sameSite, site } from '../src/utils/fillMatch';

describe('fillMatch', () => {
  it('finds the host and the site', () => {
    expect(host('https://www.mail.google.com/u/0?x=1')).toBe('mail.google.com');
    expect(host('http://user@m.example.com:8080/login')).toBe('example.com');
    expect(site('accounts.google.com')).toBe('google.com');
    expect(site('login.example.co.uk')).toBe('example.co.uk');
  });

  it('matches only the same site', () => {
    expect(sameSite('mail.google.com', 'https://accounts.google.com/signin')).toBe(true);
    expect(sameSite('https://www.mybank.co.in/', 'https://netbanking.mybank.co.in/')).toBe(true);
    expect(sameSite('mail.google.com', 'https://google.evil.com/')).toBe(false);
    expect(sameSite('', 'https://example.com/')).toBe(false);
  });

  it('fills only the email when the username holds more', () => {
    expect(fillUsername('made.up@example.com')).toBe('made.up@example.com');
    expect(fillUsername('madeup or made.up@example.com')).toBe('made.up@example.com');
    expect(fillUsername('madeup / made.up@example.com')).toBe('made.up@example.com');
    expect(fillUsername('madeup')).toBe('madeup');
    expect(fillUsername(' madeup ')).toBe('madeup');
  });

  it('gives the page only its own logins, by name', () => {
    const logins = [
      { name: 'Zoho', url: 'zoho.com', username: 'z', password: 'p1' },
      { name: 'Work Google', url: 'accounts.google.com', username: 'w or w@example.com', password: 'p2' },
      { name: 'Gmail', url: 'mail.google.com', username: 'g', password: 'p3' },
    ];
    expect(loginsForPage(logins, 'https://accounts.google.com/x')).toEqual([
      { name: 'Gmail', username: 'g', password: 'p3' },
      { name: 'Work Google', username: 'w@example.com', password: 'p2' },
    ]);
    expect(loginsForPage(logins, 'https://unknown.example/')).toEqual([]);
  });
});
