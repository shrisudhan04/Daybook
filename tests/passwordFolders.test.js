import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import {
  deletePasswordFolder, exportVault, importVaultExport, lock, movePasswordFolder, moveToFolder, openFolders, openIds, openLogins,
  saveFolder, saveId, saveLogin, setRoundsForTests, setUpVault, startFolders, deleteLogin,
} from '../src/services/passwordService';

const MASTER = 'correct horse battery';
setRoundsForTests(1000);

beforeEach(async () => {
  lock();
  await Promise.all(db.tables.map((t) => t.clear()));
  await setUpVault(MASTER);
});

describe('password folders', () => {
  it('starts with Personal and Commercial after the first sync, once, and not again after deleting one', async () => {
    await startFolders();
    expect(await openFolders()).toEqual([]); // the account's data isn't here yet
    await db.meta.put({ key: 'lastSyncedAt', value: new Date().toISOString() });
    await startFolders();
    await startFolders();
    expect((await openFolders()).map((f) => f.name)).toEqual(['Commercial', 'Personal']);
    await deleteLogin('pw-folder-commercial');
    await db.meta.clear();
    await db.meta.put({ key: 'lastSyncedAt', value: new Date().toISOString() });
    await startFolders();
    expect((await openFolders()).map((f) => f.name)).toEqual(['Personal']);
  });

  it('keeps folder names scrambled', async () => {
    await saveFolder({ name: 'Secret bank stuff' });
    const raw = JSON.stringify(await db.secrets.toArray());
    expect(raw).not.toContain('Secret bank');
  });

  it('nests folders, moves logins and IDs, and never into itself', async () => {
    const personal = await saveFolder({ name: 'Personal' });
    const bank = await saveFolder({ name: 'Banking', parentId: personal });
    const id = await saveLogin({ name: 'Bank', password: 'x', folderId: bank });
    expect((await openLogins()).logins[0].folderId).toBe(bank);
    const card = await saveId({ name: 'PAN', number: 'ABCDE1234F' });
    expect(await moveToFolder((await openIds()).ids[0], 'id', personal)).toBe(true);
    expect((await openIds()).ids[0]).toMatchObject({ id: card, folderId: personal });
    await expect(movePasswordFolder(personal, bank)).rejects.toThrow("can't go into itself");
    const work = await saveFolder({ name: 'Work' });
    expect(await movePasswordFolder(bank, work)).toBe(true);
    expect((await openFolders()).find((f) => f.id === bank).parentId).toBe(work);
    expect(id).toBeTruthy();
  });

  it('deleting a folder moves what was in it up, never deleting a password', async () => {
    const personal = await saveFolder({ name: 'Personal' });
    const bank = await saveFolder({ name: 'Banking', parentId: personal });
    const deep = await saveFolder({ name: 'Old', parentId: bank });
    await saveLogin({ name: 'A', password: 'x', folderId: bank });
    await saveLogin({ name: 'B', password: 'y', folderId: deep });
    expect(await deletePasswordFolder(bank)).toBe(2);
    expect((await openLogins()).logins.map((l) => l.folderId)).toEqual([personal, personal]);
    expect((await openFolders()).map((f) => f.name)).toEqual(['Personal']);
  });

  it('exports and imports folders with the logins in them', async () => {
    const work = await saveFolder({ name: 'Work' });
    await saveLogin({ name: 'Jira', password: 'z', folderId: work });
    const file = await exportVault();
    await Promise.all(db.tables.map((t) => t.clear()));
    lock();
    await setUpVault('another master password');
    expect(await importVaultExport(file, MASTER)).toBe(1);
    expect((await openFolders()).map((f) => f.name)).toEqual(['Work']);
    expect((await openLogins()).logins[0].folderId).toBe(work);
  });
});
