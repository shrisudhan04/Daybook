import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, db as phone } from '../src/db/database';
import { syncOnce } from '../src/sync/engine';
import { createNote } from '../src/services/noteService';
import { exportBackup } from '../src/services/backupService';
import {
  addFiles, addLink, changeLink, linkFileType, createFolder, deleteDocumentPart, fileKind, fileOf, fileSize, linkItems, purgeDocumentPart, renameDocument, uploadPendingFiles, cloudPath, renameFolder, replaceDocument, restoreDocumentPart, shownName, unlinkItem,
} from '../src/services/documentService';
import { createFakeCloud } from './fakeCloud';

const file = (name, text, type = 'text/plain') => new File([text], name, { type });

beforeEach(async () => {
  await Promise.all(phone.tables.map((t) => t.clear()));
});

describe('documents', () => {
  it('makes folders in folders, as deep as you like', async () => {
    const work = await createFolder('  Work  ');
    const khda = await createFolder('KHDA', work.id);
    const exemption = await createFolder('Exemption', khda.id);
    const deep = await createFolder('2026', exemption.id);
    expect(work.title).toBe('Work');
    expect([khda.parentId, exemption.parentId, deep.parentId]).toEqual([work.id, khda.id, exemption.id]);
    await expect(createFolder('   ')).rejects.toThrow('Give the folder a name.');
    await renameFolder(deep.id, 'Year 2026');
    expect((await phone.notes.get(deep.id)).title).toBe('Year 2026');
    await deleteDocumentPart(work.id);
    await expect(createFolder('Inside', work.id)).rejects.toThrow('This folder no longer exists.');
  });

  it('keeps added files on this device and their names everywhere', async () => {
    const folder = await createFolder('Specs');
    const [spec] = await addFiles(folder.id, [file('Spec.pdf', 'pdf text', 'application/pdf')]);
    expect(spec).toMatchObject({ kind: 'document', folderId: folder.id, title: 'Spec.pdf', size: 8 });
    expect(await (await fileOf(spec)).text()).toBe('pdf text');
    expect(fileKind(spec)).toBe('pdf');
    expect(fileSize(2_500_000)).toBe('2.4 MB');
    await expect(addFiles(folder.id, [{ name: 'big.zip', size: 26 * 1024 * 1024, arrayBuffer: async () => new ArrayBuffer(0) }])).rejects.toThrow('larger than 25 MB');

    const laptop = createDatabase('daybook-laptop-documents');
    await Promise.all(laptop.tables.map((t) => t.clear()));
    const cloud = createFakeCloud();
    await syncOnce(phone, cloud.transport);
    await syncOnce(laptop, cloud.transport);
    expect((await laptop.notes.get(spec.id)).title).toBe('Spec.pdf');
    expect((await laptop.notes.get(folder.id)).title).toBe('Specs');
    expect(await laptop.files.count()).toBe(0); // the file itself stays on the phone
    // and isn't in a backup either
    expect(Object.keys(await exportBackup())).not.toContain('files');
    laptop.close();
  });

  it('lists Daybook items in a folder without moving them', async () => {
    const folder = await createFolder('Meetings');
    const note = await createNote({ title: 'Plan' });
    await linkItems(folder.id, [note.id, note.id]);
    await linkItems(folder.id, [note.id]);
    expect((await phone.notes.get(folder.id)).items).toEqual([note.id]);
    await unlinkItem(folder.id, note.id);
    expect((await phone.notes.get(folder.id)).items).toEqual([]);
    expect((await phone.notes.get(note.id)).deletedAt).toBeNull();
  });

  it('brings a file back with its folders, and deletes a folder with everything in it', async () => {
    const top = await createFolder('Top');
    const inner = await createFolder('Inner', top.id);
    const [doc] = await addFiles(inner.id, [file('a.txt', 'a')]);
    await deleteDocumentPart(top.id);
    await deleteDocumentPart(inner.id);
    await deleteDocumentPart(doc.id);
    await restoreDocumentPart(doc.id);
    for (const id of [top.id, inner.id, doc.id]) expect((await phone.notes.get(id)).deletedAt).toBeNull();

    await purgeDocumentPart(top.id);
    for (const id of [top.id, inner.id, doc.id]) expect(await phone.notes.get(id)).toBeUndefined();
    expect(await phone.files.get(doc.id)).toBeUndefined();
    expect(await phone.tombstones.count()).toBe(3);
  });

  it('never makes a conflicted copy of a folder', async () => {
    const folder = await createFolder('Shared');
    const laptop = createDatabase('daybook-laptop-documents-2');
    await Promise.all(laptop.tables.map((t) => t.clear()));
    const cloud = createFakeCloud();
    await syncOnce(phone, cloud.transport);
    await syncOnce(laptop, cloud.transport);
    await renameFolder(folder.id, 'From the phone');
    const there = await laptop.notes.get(folder.id);
    await laptop.notes.put({ ...there, title: 'From the laptop', updatedAt: new Date().toISOString() });
    await syncOnce(phone, cloud.transport);
    await syncOnce(laptop, cloud.transport);
    await syncOnce(phone, cloud.transport);
    for (const device of [phone, laptop]) {
      const all = await device.notes.filter((n) => n.kind === 'folder').toArray();
      expect(all).toHaveLength(1);
    }
    laptop.close();
  });
});

describe('file kinds', () => {
  it('names each kind of file', () => {
    const kind = (title, fileType = '') => fileKind({ title, fileType });
    expect(kind('Plan.xlsx')).toBe('sheet');
    expect(kind('Brief.docx')).toBe('word');
    expect(kind('Deck.pptx')).toBe('slides');
    expect(kind('Old.zip')).toBe('zip');
    expect(kind('Clip.mp4', 'video/mp4')).toBe('video');
    expect(kind('Shot.png', 'image/png')).toBe('image');
    expect(kind('notes.txt', 'text/plain')).toBe('text');
    expect(kind('thing.bin')).toBe('file');
  });
});

describe('renaming and replacing files', () => {
  it('shows names without the ending and keeps it on rename', async () => {
    expect(shownName('Brief.pdf')).toBe('Brief');
    expect(shownName('Old files.tar.gz')).toBe('Old files.tar');
    expect(shownName('.env')).toBe('.env');
    expect(shownName('Notes')).toBe('Notes');
    const folder = await createFolder('Specs');
    const [spec] = await addFiles(folder.id, [file('Spec.pdf', 'pdf text', 'application/pdf')]);
    const renamed = await renameDocument(spec.id, '  Exemption   brief ');
    expect(renamed.title).toBe('Exemption brief.pdf');
    await expect(renameDocument(spec.id, '   ')).rejects.toThrow('Give the file a name.');
  });

  it('replaces a file with any kind of file and keeps the name', async () => {
    const folder = await createFolder('Specs');
    const [spec] = await addFiles(folder.id, [file('Spec.pdf', 'pdf text', 'application/pdf')]);
    await renameDocument(spec.id, 'Plan');
    const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const replaced = await replaceDocument(spec.id, file('numbers.xlsx', 'rows', xlsx));
    expect(replaced).toMatchObject({ title: 'Plan.xlsx', fileType: xlsx, size: 4 });
    expect(fileKind(replaced)).toBe('sheet');
    expect(await (await fileOf(replaced)).text()).toBe('rows');
    await expect(replaceDocument(spec.id, { name: 'big.zip', size: 26 * 1024 * 1024 })).rejects.toThrow('larger than 25 MB');
  });

  it('does not open the old copy after another device replaced it', async () => {
    const folder = await createFolder('Specs');
    const [spec] = await addFiles(folder.id, [file('Spec.pdf', 'pdf text', 'application/pdf')]);
    expect(await fileOf({ ...spec, fileVersion: 'replaced-elsewhere' })).toBeNull();
  });
});

describe('files in the cloud', () => {
  // A stand-in for the private file store: paths to blobs.
  const fakeStore = () => {
    const kept = new Map();
    return {
      kept,
      async upload(path, blob) {
        kept.set(path, blob);
      },
      async download(path) {
        return kept.get(path) || null;
      },
      async removeAll(id) {
        for (const path of [...kept.keys()]) if (path.startsWith(`${id}/`)) kept.delete(path);
      },
    };
  };
  // Another device: its own id and none of this device's file copies.
  const becomeAnotherDevice = async () => {
    await phone.meta.put({ key: 'device', value: 'the-laptop' });
    await phone.files.clear();
  };

  it('sends files once and lets another device open them', async () => {
    const store = fakeStore();
    const folder = await createFolder('Specs');
    const [spec] = await addFiles(folder.id, [file('Spec.pdf', 'pdf text', 'application/pdf')]);
    expect(await uploadPendingFiles(store)).toBe(1);
    expect(await uploadPendingFiles(store)).toBe(0); // already there
    expect([...store.kept.keys()]).toEqual([cloudPath(spec)]);

    await becomeAnotherDevice();
    const doc = await phone.notes.get(spec.id);
    expect(await fileOf(doc)).toBeNull(); // not signed in: nothing to fetch from
    expect(await (await fileOf(doc, store)).text()).toBe('pdf text');
    store.kept.clear();
    expect(await (await fileOf(doc, store)).text()).toBe('pdf text'); // kept here after the first time
  });

  it('opens the new file after a replace, never the old one', async () => {
    const store = fakeStore();
    const folder = await createFolder('Specs');
    const [spec] = await addFiles(folder.id, [file('Spec.pdf', 'old', 'application/pdf')]);
    await uploadPendingFiles(store);
    await becomeAnotherDevice();
    expect(await (await fileOf(await phone.notes.get(spec.id), store)).text()).toBe('old');

    const replaced = await replaceDocument(spec.id, file('Spec.pdf', 'new', 'application/pdf'));
    await uploadPendingFiles(store);
    expect(await (await fileOf(replaced, store)).text()).toBe('new');
    expect(store.kept.size).toBe(2); // each version has its own place
  });

  it('deletes the cloud copies with the file', async () => {
    const store = fakeStore();
    const folder = await createFolder('Specs');
    const [spec] = await addFiles(folder.id, [file('Spec.pdf', 'pdf text', 'application/pdf')]);
    await uploadPendingFiles(store);
    await deleteDocumentPart(folder.id);
    await purgeDocumentPart(folder.id, store);
    expect(store.kept.size).toBe(0);
    expect(await phone.notes.get(spec.id)).toBeUndefined();
  });
});

describe('online links', () => {
  it('knows Excel, Word and slides from their links', () => {
    expect(fileKind({ fileType: linkFileType('https://contoso.sharepoint.com/:x:/g/personal/a/EaBc?e=1') })).toBe('sheet');
    expect(fileKind({ fileType: linkFileType('https://1drv.ms/x/s!AbC') })).toBe('sheet');
    expect(fileKind({ fileType: linkFileType('https://onedrive.live.com/edit.aspx?resid=1&app=Excel') })).toBe('sheet');
    expect(fileKind({ fileType: linkFileType('https://docs.google.com/spreadsheets/d/abc/edit') })).toBe('sheet');
    expect(fileKind({ fileType: linkFileType('https://docs.google.com/document/d/abc/edit') })).toBe('word');
    expect(fileKind({ fileType: linkFileType('https://www.dropbox.com/scl/fi/x/Budget.xlsx?dl=0') })).toBe('sheet');
    expect(fileKind({ fileType: linkFileType('https://contoso.sharepoint.com/:p:/s/team/Deck') })).toBe('slides');
  });

  it('keeps only the link, which syncs, and can be renamed and pointed elsewhere', async () => {
    const folder = await createFolder('Money');
    await expect(addLink(folder.id, { url: 'javascript:alert(1)' })).rejects.toThrow('https://');
    await expect(addLink(folder.id, { url: 'not a link' })).rejects.toThrow('https://');
    const named = await addLink(folder.id, { url: 'https://www.dropbox.com/scl/fi/x/Budget%202027.xlsx?dl=0' });
    expect(named.title).toBe('Budget 2027');
    expect(fileKind(named)).toBe('sheet');
    const sheet = await addLink(folder.id, { url: 'docs.google.com/spreadsheets/d/abc/edit', name: ' Plan v1.2 ' });
    expect(sheet.link).toBe('https://docs.google.com/spreadsheets/d/abc/edit');
    const share = await addLink(folder.id, { url: 'https://example-my.sharepoint.com/:x:/g/personal/someone/cQob1h-WPFN?e=1' });
    expect([share.title, fileKind(share)]).toEqual(['Excel file', 'sheet']);
    expect(sheet.title).toBe('Plan v1.2');
    expect(await phone.files.count()).toBe(0); // nothing copied

    await renameDocument(sheet.id, 'Plan v2');
    expect((await phone.notes.get(sheet.id)).title).toBe('Plan v2'); // no ending kept or added
    await changeLink(sheet.id, 'https://docs.google.com/document/d/xyz/edit');
    expect(fileKind(await phone.notes.get(sheet.id))).toBe('word');

    const laptop = createDatabase('daybook-laptop-links');
    await Promise.all(laptop.tables.map((t) => t.clear()));
    const cloud = createFakeCloud();
    await syncOnce(phone, cloud.transport);
    await syncOnce(laptop, cloud.transport);
    const there = await laptop.notes.get(sheet.id);
    expect(there.link).toBe('https://docs.google.com/document/d/xyz/edit');
    expect(there.folderId).toBe(folder.id);
    laptop.close();
  });
});
