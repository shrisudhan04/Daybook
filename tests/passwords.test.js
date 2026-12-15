import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db as phone } from '../src/db/database';
import { syncOnce } from '../src/sync/engine';
import { createTask } from '../src/services/taskService';
import {
  addLogins,
  deleteId,
  hiddenNumber,
  openIds,
  saveId,
  adoptLogins,
  changeMasterPassword,
  deleteLogin,
  exportVault,
  getVaultState,
  importVaultExport,
  isVaultExport,
  lock,
  openLogins,
  rawKeyFor,
  recover,
  saveLogin,
  setRoundsForTests,
  setUpVault,
  unlock,
  unlockWithRawKey,
} from '../src/services/passwordService';
import { makeRecoveryKey, tidyRecoveryKey } from '../src/services/vaultCrypto';
import { isWeak, loginsFromCsv, makePassword, parseCsv, passwordStrength, reusedIds, siteName } from '../src/utils/passwords';
import { createFakeCloud } from './fakeCloud';

const MASTER = 'correct horse battery';
setRoundsForTests(1000); // the real 600,000 rounds would make every test slow

beforeEach(async () => {
  lock();
  await Promise.all(phone.tables.map((t) => t.clear()));
});

/** A fresh device: nothing on it until it syncs. */
async function freshDevice() {
  lock();
  await Promise.all(phone.tables.map((t) => t.clear()));
}

describe('the vault', () => {
  it('sets up, locks and unlocks only with the master password', async () => {
    await expect(setUpVault('short')).rejects.toThrow('at least 10');
    const recoveryKey = await setUpVault(MASTER);
    expect(recoveryKey).toMatch(/^[A-Z2-9]{5}(-[A-Z2-9]{5}){4}$/);
    expect(getVaultState().unlocked).toBe(true);
    await expect(setUpVault(MASTER)).rejects.toThrow('already set up');

    lock();
    expect(getVaultState().unlocked).toBe(false);
    await expect(openLogins()).rejects.toThrow('locked');
    expect(await unlock('wrong password!')).toBe(false);
    expect(await unlock(MASTER)).toBe(true);
  });

  it('never stores a password, name or master password readably', async () => {
    await setUpVault(MASTER);
    await saveLogin({ name: 'Bank', url: 'https://bank.example', username: 'me@example.com', password: 'Tr0ub4dor&3xyz' });
    const stored = JSON.stringify(await phone.secrets.toArray());
    for (const text of ['Bank', 'bank.example', 'me@example.com', 'Tr0ub4dor', MASTER]) expect(stored).not.toContain(text);
    const { logins } = await openLogins();
    expect(logins).toMatchObject([{ name: 'Bank', username: 'me@example.com', password: 'Tr0ub4dor&3xyz' }]);
  });

  it('changes the master password and keeps every login', async () => {
    await setUpVault(MASTER);
    await saveLogin({ name: 'Mail', password: 'one' });
    await expect(changeMasterPassword('not it at all', 'a new long password')).rejects.toThrow("isn't your current");
    await changeMasterPassword(MASTER, 'a new long password');
    lock();
    expect(await unlock(MASTER)).toBe(false);
    expect(await unlock('a new long password')).toBe(true);
    expect((await openLogins()).logins[0].password).toBe('one');
  });

  it('lets the recovery key set a new master password', async () => {
    const recoveryKey = await setUpVault(MASTER);
    await saveLogin({ name: 'Mail', password: 'kept' });
    lock();
    await expect(recover(makeRecoveryKey(), 'brand new password')).rejects.toThrow("doesn't open");
    // Typed in lower case, with spaces instead of dashes.
    await recover(recoveryKey.toLowerCase().replaceAll('-', ' '), 'brand new password');
    expect(getVaultState().unlocked).toBe(true);
    lock();
    expect(await unlock('brand new password')).toBe(true);
    expect((await openLogins()).logins[0].password).toBe('kept');
    expect(tidyRecoveryKey('abcde fghjk')).toBe('ABCDE-FGHJK');
  });

  it('unlocks with the key the fingerprint store keeps, and refuses any other', async () => {
    await setUpVault(MASTER);
    await expect(rawKeyFor('wrong one entirely')).rejects.toThrow("isn't your master password");
    const raw = await rawKeyFor(MASTER);
    lock();
    expect(await unlockWithRawKey(btoa('x'.repeat(32)))).toBe(false);
    expect(await unlockWithRawKey('not base64 at all!')).toBe(false);
    expect(await unlockWithRawKey(raw)).toBe(true);
  });
});

describe('logins', () => {
  it('adds, changes and deletes', async () => {
    await setUpVault(MASTER);
    const id = await saveLogin({ name: '  Gmail ', url: 'mail.google.com', username: 'me', password: 'pw' });
    await saveLogin({ id, name: 'Gmail', url: 'mail.google.com', username: 'me', password: 'changed' });
    let { logins } = await openLogins();
    expect(logins).toHaveLength(1);
    expect(logins[0]).toMatchObject({ id, name: 'Gmail', password: 'changed' });
    await deleteLogin(id);
    ({ logins } = await openLogins());
    expect(logins).toHaveLength(0);
    expect(await phone.tombstones.get(`secret:${id}`)).toBeTruthy();
  });

  it('sync carries them scrambled to another device, which opens them with the same master password', async () => {
    const { transport, rows } = createFakeCloud();
    await setUpVault(MASTER);
    const gone = await saveLogin({ name: 'Old', password: 'x' });
    await saveLogin({ name: 'Netflix', username: 'me', password: 'secret-1' });
    await syncOnce(phone, transport);
    await deleteLogin(gone);
    await syncOnce(phone, transport);
    expect(JSON.stringify([...rows.values()])).not.toContain('secret-1');

    await freshDevice();
    await syncOnce(phone, transport);
    expect(await unlock('another password')).toBe(false);
    expect(await unlock(MASTER)).toBe(true);
    const { logins, unreadable } = await openLogins();
    expect(logins.map((l) => l.name)).toEqual(['Netflix']);
    expect(unreadable).toBe(0);
  });

  it('counts logins from a vault made separately on another device', async () => {
    await setUpVault(MASTER);
    await saveLogin({ name: 'Mine', password: 'a' });
    const other = (await phone.secrets.toArray()).find((r) => r.kind === 'login');
    await freshDevice();
    await setUpVault('a different master');
    await phone.secrets.put(other);
    const { logins, unreadable } = await openLogins();
    expect(logins).toHaveLength(0);
    expect(unreadable).toBe(1);
  });

  it('keeps everything else syncing when the cloud does not take passwords yet', async () => {
    const { transport, rows } = createFakeCloud();
    const push = transport.push;
    transport.push = async (batch) => {
      if (batch.some((r) => r.kind === 'secret')) throw new Error('new row violates check constraint "daybook_records_kind_check"');
      return push(batch);
    };
    await setUpVault(MASTER);
    await saveLogin({ name: 'Bank', password: 'p' });
    await createTask({ title: 'Pay rent' });
    const result = await syncOnce(phone, transport);
    expect(result.passwordsHeld).toBe(true);
    expect([...rows.values()].some((r) => r.kind === 'task')).toBe(true);
    expect([...rows.values()].some((r) => r.kind === 'secret')).toBe(false);
    expect(await phone.secrets.where('_dirty').equals(1).count()).toBe(2); // still waiting to go

    transport.push = push; // the cloud is updated
    expect((await syncOnce(phone, transport)).passwordsHeld).toBe(false);
    expect([...rows.values()].filter((r) => r.kind === 'secret')).toHaveLength(2);
  });
});

describe('two vaults set up separately', () => {
  it('keeps the replaced vault, and its logins move across with its own master password', async () => {
    const { transport } = createFakeCloud();
    // The phone sets up first and syncs.
    await setUpVault('phone master pass');
    await saveLogin({ name: 'Phone login', password: 'p-1' });
    await syncOnce(phone, transport);
    const phoneRows = await phone.secrets.toArray();

    // The PC set up its own vault before it ever synced; its vault is newer, so it wins in the cloud.
    await freshDevice();
    await setUpVault('pc master password');
    await saveLogin({ name: 'PC login', password: 'c-1' });
    await syncOnce(phone, transport);
    expect((await openLogins()).unreadable).toBe(1); // the phone's login arrived

    // Back on the phone: the PC's vault replaces its own, but the old one is kept.
    await freshDevice();
    for (const r of phoneRows) await phone.secrets.put({ ...r, _sync: true });
    await syncOnce(phone, transport);
    expect(await unlock('phone master pass')).toBe(false); // the vault is the PC's now
    expect(await unlock('pc master password')).toBe(true);
    let { logins, unreadable } = await openLogins();
    expect(logins.map((l) => l.name)).toEqual(['PC login']);
    expect(unreadable).toBe(1);

    await expect(adoptLogins('not the phone one')).rejects.toThrow("doesn't open");
    expect(await adoptLogins('phone master pass')).toBe(1);
    ({ logins, unreadable } = await openLogins());
    expect(logins.map((l) => l.name)).toEqual(['PC login', 'Phone login']);
    expect(unreadable).toBe(0);

    // And the PC gets the moved login, readable, from the cloud.
    await syncOnce(phone, transport);
    await freshDevice();
    await syncOnce(phone, transport);
    expect(await unlock('pc master password')).toBe(true);
    expect((await openLogins()).logins.map((l) => l.name)).toEqual(['PC login', 'Phone login']);
  });

  it('says how to move them when this device never had the other vault', async () => {
    await setUpVault(MASTER);
    await expect(adoptLogins('anything at all')).rejects.toThrow('Export');
  });
});

describe('import and export', () => {
  const chrome = 'name,url,username,password,note\n' + 'GitHub,https://github.com/login,octo,"pa,ss""word",\n' + ',https://www.example.com/,me,ex-pass,"two\nlines"\n';

  it('reads browser exports', () => {
    expect(parseCsv('a,"b ""c""",d\r\n1,2,3')).toEqual([['a', 'b "c"', 'd'], ['1', '2', '3']]);
    expect(loginsFromCsv(chrome)).toEqual([
      { name: 'GitHub', url: 'https://github.com/login', username: 'octo', password: 'pa,ss"word', notes: '' },
      { name: 'example.com', url: 'https://www.example.com/', username: 'me', password: 'ex-pass', notes: 'two\nlines' },
    ]);
    const bitwarden = 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,,login,Bank,,,0,https://bank.example,me,bw-pass,';
    expect(loginsFromCsv(bitwarden)[0]).toMatchObject({ name: 'Bank', url: 'https://bank.example', username: 'me', password: 'bw-pass' });
    expect(() => loginsFromCsv('title,body\nhello,world')).toThrow('no password column');
  });

  it('imports once: the same file again adds nothing', async () => {
    await setUpVault(MASTER);
    expect(await addLogins(loginsFromCsv(chrome))).toBe(2);
    expect(await addLogins(loginsFromCsv(chrome))).toBe(0);
  });

  it('exports scrambled, and the file opens only with its master password', async () => {
    await setUpVault(MASTER);
    await saveLogin({ name: 'Bank', username: 'me', password: 'bank-pass' });
    const file = await exportVault();
    expect(isVaultExport(file)).toBe(true);
    expect(isVaultExport('name,password')).toBe(false);
    expect(file).not.toContain('bank-pass');

    await freshDevice();
    await setUpVault('the new vault password');
    await expect(importVaultExport(file, 'the new vault password')).rejects.toThrow("doesn't open this file");
    expect(await importVaultExport(file, MASTER)).toBe(1);
    expect(await importVaultExport(file, MASTER)).toBe(0);
    expect((await openLogins()).logins[0].password).toBe('bank-pass');
  });
});

describe('password tools', () => {
  it('makes random passwords with each kind asked for', () => {
    const made = makePassword({ length: 24, upper: true, lower: true, digits: true, symbols: true });
    expect(made).toHaveLength(24);
    expect(made).toMatch(/[A-Z]/);
    expect(made).toMatch(/[a-z]/);
    expect(made).toMatch(/[0-9]/);
    expect(made).toMatch(/[^A-Za-z0-9]/);
    expect(makePassword({ length: 12, digits: true })).toMatch(/^[2-9]{12}$/);
    expect(new Set(Array.from({ length: 50 }, () => makePassword())).size).toBe(50);
  });

  it('judges strength and spots weak and reused ones', () => {
    expect(passwordStrength('password123').label).toBe('Very weak');
    expect(isWeak('qwerty12')).toBe(true);
    expect(passwordStrength(makePassword()).label).toBe('Strong');
    expect(isWeak('')).toBe(false);
    expect([...reusedIds([{ id: 'a', password: 'x' }, { id: 'b', password: 'x' }, { id: 'c', password: 'y' }])]).toEqual(['a', 'b']);
    expect(siteName('https://www.github.com/login')).toBe('github.com');
    expect(siteName('mail.google.com')).toBe('mail.google.com');
  });
});

describe('ID numbers', () => {
  it('keeps IDs scrambled, hides all but the last four, and syncs them', async () => {
    await setUpVault(MASTER);
    await expect(saveId({ name: 'Test card', number: '   ' })).rejects.toThrow('ID number');
    const id = await saveId({ name: 'Test card', number: '9999 0000 1234', notes: 'made-up' });
    await saveId({ name: 'Another card', number: 'XY00000Z' });
    const raw = JSON.stringify(await phone.secrets.toArray());
    expect(raw).not.toContain('9999 0000 1234');
    expect(raw).not.toContain('Test card');
    const { ids, unreadable } = await openIds();
    expect(ids.map((i) => i.name)).toEqual(['Another card', 'Test card']);
    expect(unreadable).toBe(0);
    expect((await openLogins()).logins).toEqual([]); // IDs are not logins
    expect(hiddenNumber('9999 0000 1234')).toBe('•••• •••• 1234');
    expect(hiddenNumber('XY00000Z')).toBe('••••000Z');
    expect(hiddenNumber('12')).toBe('12');

    const { transport } = createFakeCloud();
    await syncOnce(phone, transport);
    await deleteId(id);
    expect((await openIds()).ids.map((i) => i.name)).toEqual(['Another card']);
    await syncOnce(phone, transport);
    lock();
    await expect(openIds()).rejects.toThrow('locked');
  });

  it('go into the scrambled export and come back from it', async () => {
    await setUpVault(MASTER);
    await saveId({ name: 'Test card', number: '1111 2222 3333' });
    const file = await exportVault();
    expect(file).not.toContain('1111');
    await freshDevice();
    await setUpVault('another master pass');
    expect(await importVaultExport(file, MASTER)).toBe(1);
    expect(await importVaultExport(file, MASTER)).toBe(0);
    expect((await openIds()).ids[0].number).toBe('1111 2222 3333');
  });
});
