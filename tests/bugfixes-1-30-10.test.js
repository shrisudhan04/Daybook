import { describe, expect, it } from 'vitest';
import { sameSite, site } from '../src/utils/fillMatch';
import { findDates } from '../src/utils/tickets';

describe('Browser Fill keeps sites apart', () => {
  it('treats each name on a shared hosting address as its own site', () => {
    expect(site('alice.github.io')).toBe('alice.github.io');
    expect(site('docs.alice.github.io')).toBe('alice.github.io');
    expect(sameSite('https://alice.github.io/', 'https://attacker.github.io/login')).toBe(false);
    expect(sameSite('https://alice.github.io/', 'https://alice.github.io/login')).toBe(true);
    expect(sameSite('https://x.vercel.app', 'https://y.vercel.app')).toBe(false);
    expect(sameSite('https://mail.google.com', 'https://accounts.google.com')).toBe(true);
  });

  it('does not give an https login to an http page', () => {
    expect(sameSite('https://bank.com/', 'http://bank.com/login')).toBe(false);
    expect(sameSite('https://bank.com/', 'https://bank.com/login')).toBe(true);
    expect(sameSite('bank.com', 'http://bank.com/login')).toBe(true);
  });
});

describe('ticket dates', () => {
  it('leaves out dates that do not exist', () => {
    expect(findDates('31/02/2026 and 28/02/2026').map((d) => d.key)).toEqual(['2026-02-28']);
    expect(findDates('2026-04-31').map((d) => d.key)).toEqual([]);
  });
});

describe('note previews', () => {
  it('show checkboxes and bullets instead of their typed marks', async () => {
    const { noteExcerpt } = await import('../src/utils/notes');
    expect(noteExcerpt({ contentText: '- eggs\n[ ] bread\n[x] milk\n- [ ] jam\nplain text' })).toBe('• eggs ☐ bread ☑ milk ☐ jam plain text');
  });
});
