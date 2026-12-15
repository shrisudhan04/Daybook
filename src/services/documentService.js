import { db } from '../db/database';
import { newId } from '../utils/cx';
import { createNote, purgeNote, restoreNote, softDeleteNote, updateNote } from './noteService';

/*
 * Documents: folders in folders, as deep as you like, like on a computer. A folder is a note of kind 'folder'
 * (parentId is the folder it is in, or null at the top); an added file is a note of kind 'document' with the
 * folderId of its folder. These notes sync like everything else, so every device knows the folders and the
 * names of the files. The file itself stays in the `files` table of the device it was added on: that table
 * never syncs and isn't in backups. A folder also lists Onedesk's own notes, meetings and tables by id
 * (`items`), without moving them.
 */

export const FOLDER_NAME_LIMIT = 80;
export const FILE_LIMIT = 25 * 1024 * 1024;

const cleanName = (name) => {
  const value = (name || '').replace(/\s+/g, ' ').trim().slice(0, FOLDER_NAME_LIMIT);
  if (!value) throw new Error('Give the folder a name.');
  return value;
};

/** This device's own id, which never leaves it. */
export async function thisDevice() {
  const saved = await db.meta.get('device');
  if (saved) return saved.value;
  const id = newId();
  await db.meta.put({ key: 'device', value: id });
  return id;
}

/** A folder at the top, or inside the folder `parentId`. */
export async function createFolder(name, parentId = null) {
  if (parentId) {
    const project = await db.notes.get(parentId);
    if (project?.kind !== 'folder' || project.deletedAt) throw new Error('This folder no longer exists.');
  }
  return createNote({ title: cleanName(name), kind: 'folder', extra: { parentId, items: [] } });
}

export const renameFolder = (id, name) => updateNote(id, { title: cleanName(name) });

/** ".pdf" of "Brief.pdf"; '' when the name has no ending. */
export const fileEnding = (name = '') => {
  const m = /(\.[a-z0-9]{1,8})$/i.exec(name);
  return m && m.index > 0 ? m[1] : '';
};

/** The name to show: "Brief" for "Brief.pdf". The icon says what kind of file it is. */
export const shownName = (name = '') => name.slice(0, name.length - fileEnding(name).length) || name;

/** Renames a file; its ending (.pdf, .xlsx...) stays, so it still opens in the right program. */
export async function renameDocument(id, name) {
  const doc = await db.notes.get(id);
  if (doc?.kind !== 'document' || doc.deletedAt) throw new Error('This file no longer exists.');
  const base = (name || '').replace(/\s+/g, ' ').trim().slice(0, 190);
  if (!base) throw new Error('Give the file a name.');
  return updateNote(id, { title: base + fileEnding(doc.title) });
}

/**
 * Puts another file in place of this one, of any kind. The name you gave stays; its ending changes to
 * the new file's, and the new file is kept on this device.
 */
export async function replaceDocument(id, file) {
  if (!file) throw new Error('Choose a file first.');
  if (file.size > FILE_LIMIT) throw new Error(`"${file.name}" is larger than 25 MB.`);
  const device = await thisDevice();
  const data = await file.arrayBuffer();
  return db.transaction('rw', db.notes, db.activity, db.files, async () => {
    const doc = await db.notes.get(id);
    if (doc?.kind !== 'document' || doc.deletedAt) throw new Error('This file no longer exists.');
    const title = shownName(doc.title) + fileEnding(file.name || '');
    const note = await updateNote(id, { title, fileType: file.type || '', size: file.size, device });
    await db.files.put({ id, data, type: file.type || '' });
    return note;
  });
}

/** Keeps the files on this device and lists them in the folder on every device. */
export async function addFiles(folderId, files) {
  const list = [...files];
  const big = list.find((f) => f.size > FILE_LIMIT);
  if (big) throw new Error(`"${big.name}" is larger than 25 MB.`);
  if (!list.length) throw new Error('Choose a file first.');
  const device = await thisDevice();
  // Read before the transaction: it closes while it waits for anything else.
  const read = await Promise.all(list.map(async (f) => ({ file: f, data: await f.arrayBuffer() })));
  return db.transaction('rw', db.notes, db.activity, db.files, async () => {
    const folder = await db.notes.get(folderId);
    if (folder?.kind !== 'folder' || folder.deletedAt) throw new Error('This folder no longer exists.');
    const added = [];
    for (const { file, data } of read) {
      const note = await createNote({
        title: (file.name || 'File').slice(0, 200),
        kind: 'document',
        extra: { folderId, fileType: file.type || '', size: file.size, device },
      });
      await db.files.put({ id: note.id, data, type: file.type || '' });
      added.push(note);
    }
    return added;
  });
}

/** The file of a document, as a Blob, or null when it was added on another device. */
export async function fileOf(document) {
  // Replaced on another device: the copy here is the old file.
  if (document.device && document.device !== (await thisDevice())) return null;
  const saved = await db.files.get(document.id);
  return saved ? new Blob([saved.data], { type: saved.type || document.fileType || '' }) : null;
}

/** Lists notes, meetings or tables in a folder; each only once. */
export function linkItems(folderId, ids) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const folder = await db.notes.get(folderId);
    if (folder?.kind !== 'folder') throw new Error('This folder no longer exists.');
    const items = [...new Set([...(folder.items || []), ...ids])];
    return items.length === (folder.items || []).length ? folder : updateNote(folderId, { items });
  });
}

/** Takes an item off the list; the note, meeting or table itself stays. */
export function unlinkItem(folderId, id) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const folder = await db.notes.get(folderId);
    if (!folder) return null;
    return updateNote(folderId, { items: (folder.items || []).filter((i) => i !== id) });
  });
}

export const deleteDocumentPart = softDeleteNote;

/** Brings back a folder or file from the trash, with the folders it is in. */
export async function restoreDocumentPart(id) {
  const note = await db.notes.get(id);
  if (!note) throw new Error('This was deleted permanently.');
  const parent = note.kind === 'document' ? note.folderId : note.parentId;
  if (parent) await restoreDocumentPart(parent);
  if (note.deletedAt) await restoreNote(id);
}

/** Deletes a folder or file for good: a folder takes what is in it, a file its copy on this device. */
export async function purgeDocumentPart(id) {
  const inside = await db.notes
    .filter((n) => (n.kind === 'folder' && n.parentId === id) || (n.kind === 'document' && n.folderId === id))
    .primaryKeys();
  for (const child of inside) await purgeDocumentPart(child);
  await purgeNote(id);
  await db.files.delete(id);
}

/** What a document's file is, for its picture and its words. */
export function fileKind(document) {
  const type = document.fileType || '';
  const name = (document.title || '').toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (/\.(xlsx?|xlsm|csv|ods)$/.test(name) || type.includes('sheet') || type.includes('excel')) return 'sheet';
  if (/\.(pptx?|odp|key)$/.test(name) || type.includes('presentation') || type.includes('powerpoint')) return 'slides';
  if (/\.(docx?|rtf|odt)$/.test(name) || type.includes('word')) return 'word';
  if (/\.(zip|rar|7z|tar|gz)$/.test(name) || /zip|compressed|x-tar|x-7z|x-rar/.test(type)) return 'zip';
  if (/\.(txt|md|json|xml|log)$/.test(name) || type.startsWith('text/')) return 'text';
  return 'file';
}

/** The word for a kind of file, as people say it. */
export const FILE_KIND_NAMES = {
  image: 'Picture', video: 'Video', audio: 'Audio', pdf: 'PDF', sheet: 'Excel', slides: 'Slides', word: 'Word', zip: 'Zip', text: 'Text', file: 'File',
};

/** "1.2 MB" */
export function fileSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
