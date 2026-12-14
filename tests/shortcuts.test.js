import { describe, expect, it } from 'vitest';
import { chooseKey, MENU_SHORTCUTS, menuKeys } from '../src/utils/shortcuts';

describe('menu keys', () => {
  it('gives every menu item its own standard key', () => {
    const keys = Object.values(menuKeys());
    expect(keys).toHaveLength(MENU_SHORTCUTS.length);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('uses your own keys, and ignores what is not a key', () => {
    expect(menuKeys({ notes: '3', meetings: '', calendar: 'F5', other: 'x' })).toMatchObject({ notes: '3', meetings: '', calendar: 'c' });
  });

  it('leaves a later page without a key when you already use it', () => {
    expect(menuKeys({ notes: 'r' })).toMatchObject({ notes: 'r', reminders: '' });
  });

  it('changes or removes a key', () => {
    expect(menuKeys(chooseKey({}, 'notes', 'J')).notes).toBe('j');
    expect(menuKeys(chooseKey({ notes: 'j' }, 'notes', '')).notes).toBe('');
  });

  it('refuses a key that is taken or is not a letter or number', () => {
    expect(() => chooseKey({}, 'notes', 'm')).toThrow('M is already the key for Meetings.');
    expect(() => chooseKey({}, 'notes', 'Enter')).toThrow('letter or a number');
    expect(chooseKey({ meetings: '1' }, 'notes', 'm').notes).toBe('m');
  });
});
