import { db } from '../db/database';
import { newId } from '../utils/cx';
import { createNote, purgeNote, restoreNote, softDeleteNote, updateNote } from './noteService';

/*
 * Documents: folders in folders, as deep as you like, like on a computer. A folder is a note of kind 'folder'
 * (parentId is the folder it is in, or null at the top); an added file is a note of kind 'document' with the
 * folderId of its folder. These notes sync like everything else, so every device knows the folders and the
 * names of the files. The file itself is kept in the `files` table of the device it was added on (never synced,
 * not in backups) and, while signed in to sync, also in the cloud's private file store (see uploadPendingFiles),
 * from where other devices fetch it the first time it is opened there. Each version of a file has its own
 * `fileVersion`, so a replaced file is never mixed up with the one before. A folder also lists Onedesk's own notes, meetings and tables by id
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

/**
 * Moves a folder (with all that is in it) into the folder `targetId`, or to the top with null. A folder can't go
 * into itself or into a folder inside it. Returns false when it is already there.
 */
export async function moveFolder(id, targetId = null) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const folder = await db.notes.get(id);
    if (folder?.kind !== 'folder' || folder.deletedAt) throw new Error('This folder no longer exists.');
    if ((folder.parentId || null) === (targetId || null)) return false;
    for (let at = targetId; at; ) {
      if (at === id) throw new Error(`"${folder.title}" can't go into itself or a folder inside it.`);
      const up = await db.notes.get(at);
      if (up?.kind !== 'folder' || up.deletedAt) throw new Error('That folder no longer exists.');
      at = up.parentId || null;
    }
    await updateNote(id, { parentId: targetId || null });
    return true;
  });
}

/** Moves a file into another folder. Returns false when it is already there. */
export async function moveDocument(id, folderId) {
  return db.transaction('rw', db.notes, db.activity, async () => {
    const doc = await db.notes.get(id);
    if (doc?.kind !== 'document' || doc.deletedAt) throw new Error('This file no longer exists.');
    const folder = await db.notes.get(folderId);
    if (folder?.kind !== 'folder' || folder.deletedAt) throw new Error('That folder no longer exists.');
    if (doc.folderId === folderId) return false;
    await updateNote(id, { folderId });
    return true;
  });
}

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
    const fileVersion = newId();
    const note = await updateNote(id, { title, fileType: file.type || '', size: file.size, device, fileVersion });
    await db.files.put({ id, data, type: file.type || '', version: fileVersion, uploaded: false });
    return note;
  });
}

// What an online file is, from its address: a type that fileKind understands.
const LINK_TYPES = {
  sheet: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  word: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  slides: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pdf: 'application/pdf',
};
export function linkFileType(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return '';
  }
  const path = decodeURIComponent(u.pathname + u.search).toLowerCase();
  const host = u.hostname.toLowerCase();
  if (host === 'docs.google.com') {
    if (path.startsWith('/spreadsheets')) return LINK_TYPES.sheet;
    if (path.startsWith('/document')) return LINK_TYPES.word;
    if (path.startsWith('/presentation')) return LINK_TYPES.slides;
  }
  // SharePoint and OneDrive share links: /:x:/ (1drv.ms/x/ when short) Excel, /:w:/ Word, /:p:/ PowerPoint, /:b:/ PDF.
  const share = /\/:([xwpb]):\//.exec(path) || (host === '1drv.ms' && /^\/([xwpb])\//.exec(path));
  if (share) return { x: LINK_TYPES.sheet, w: LINK_TYPES.word, p: LINK_TYPES.slides, b: LINK_TYPES.pdf }[share[1]];
  if (/\.(xlsx?|xlsm|csv|ods)\b/.test(path) || /app=excel|\/excel\b|ithint=file%2cxlsx|ithint=file,xlsx/.test(path)) return LINK_TYPES.sheet;
  if (/\.(docx?|odt|rtf)\b/.test(path) || /app=word/.test(path)) return LINK_TYPES.word;
  if (/\.(pptx?|odp)\b/.test(path) || /app=powerpoint/.test(path)) return LINK_TYPES.slides;
  if (/\.pdf\b/.test(path)) return LINK_TYPES.pdf;
  return '';
}

/** The address as typed, checked: https only, nothing else that could run. */
export function cleanLink(url) {
  const text = (url || '').trim();
  let u;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    throw new Error('Paste the full link to the file, starting with https://');
  }
  if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw new Error('Paste the full link to the file, starting with https://');
  return u.href;
}

/** A name for a link when none is given: the file's name in the address, or the site. */
export function linkName(url) {
  try {
    const u = new URL(url);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    if (/\.[a-z0-9]{2,5}$/i.test(last) && last.length < 120) return last.replace(/\.[a-z0-9]{2,5}$/i, '');
    const kind = fileKind({ fileType: linkFileType(url) });
    if (kind !== 'file') return `${FILE_KIND_NAMES[kind]} file`;
    if (u.hostname === 'docs.google.com') return 'Google file';
    return u.hostname.replace(/^www\./, '');
  } catch {
    return 'Online file';
  }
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
        extra: { folderId, fileType: file.type || '', size: file.size, device, fileVersion: newId() },
      });
      await db.files.put({ id: note.id, data, type: file.type || '', version: note.fileVersion, uploaded: false });
      added.push(note);
    }
    return added;
  });
}

/** A Documents file or a ticket: the notes whose file is kept on the device and in the cloud. */
export const hasFile = (note) => note?.kind === 'document' || note?.kind === 'ticket';

/** Where a version of a document's file is kept in the cloud, below the account's own folder. */
export const cloudPath = (document) => `${document.id}/${document.fileVersion || 'first'}`;

/** Where a picture pasted into a table cell is kept in the cloud. */
export const cellImagePath = (tableId, imageId) => `cells/${tableId}/${imageId}`;

/** True when the copy kept here is the document's current file. */
async function isCurrent(saved, document) {
  if (!saved) return false;
  if (document.fileVersion) return saved.version === document.fileVersion;
  // Files from before versions: only the device they were added on has the right one.
  return !saved.version && (!document.device || document.device === (await thisDevice()));
}

/**
 * The file of a document, as a Blob. Uses the copy on this device, or fetches it from the cloud's file store
 * (`store`, when signed in to sync) and keeps a copy. Null when neither has it.
 */
export async function fileOf(document, store = null) {
  const saved = await db.files.get(document.id);
  if (await isCurrent(saved, document)) return new Blob([saved.data], { type: saved.type || document.fileType || '' });
  if (!store) return null;
  const blob = await store.download(cloudPath(document));
  if (!blob) return null;
  const data = await blob.arrayBuffer();
  const type = document.fileType || blob.type || '';
  await db.files.put({ id: document.id, data, type, version: document.fileVersion || null, uploaded: true });
  return new Blob([data], { type });
}

/**
 * Sends the files kept on this device that the cloud doesn't have yet. Sync calls this after each run, so a
 * file added offline goes up later. A file that was replaced or deleted for good meanwhile is skipped.
 */
export async function uploadPendingFiles(store) {
  const pending = await db.files.filter((f) => !f.uploaded).toArray();
  let sent = 0;
  for (const saved of pending) {
    if (saved.table) {
      // A picture in a table cell (cellImageService): kept under its table.
      await store.upload(cellImagePath(saved.table, saved.id), new Blob([saved.data], { type: saved.type || '' }));
      await db.files.update(saved.id, { uploaded: true });
      sent += 1;
      continue;
    }
    const document = await db.notes.get(saved.id);
    if (!hasFile(document) || !(await isCurrent(saved, document))) continue;
    await store.upload(cloudPath(document), new Blob([saved.data], { type: saved.type || '' }));
    // Replaced while this one went up: the new file is still to go.
    const now = await db.files.get(saved.id);
    if (!now || now.version !== saved.version) continue;
    await db.files.update(saved.id, { uploaded: true });
    sent += 1;
  }
  return sent;
}

/** How many Documents files still have to go up to the cloud (old versions that never will are left out). */
export async function pendingFileCount() {
  let n = 0;
  for (const saved of await db.files.filter((f) => !f.uploaded).toArray()) {
    if (saved.table) {
      n += 1;
      continue;
    }
    const document = await db.notes.get(saved.id);
    if (hasFile(document) && (await isCurrent(saved, document))) n += 1;
  }
  return n;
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

/**
 * Deletes a folder or file for good: a folder takes what is in it, a file its copy on this device and,
 * given the cloud's file store, its copies there.
 */
export async function purgeDocumentPart(id, store = null) {
  const inside = await db.notes
    .filter((n) => (n.kind === 'folder' && n.parentId === id) || (n.kind === 'document' && n.folderId === id))
    .primaryKeys();
  for (const child of inside) await purgeDocumentPart(child, store);
  const note = await db.notes.get(id);
  await purgeNote(id);
  await db.files.delete(id);
  if (store && hasFile(note)) await store.removeAll(id).catch(() => {});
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
