/**
 * Pictures in table cells. The row keeps a short list per cell, row.images = { [columnId]: [{ id, name, type, size }] },
 * which syncs with the row; the picture itself is kept on the device (db.files, marked with its table) and sync
 * sends it to the account's own cloud folder (documentService.uploadPendingFiles), so the table stays small.
 */
import { db } from '../db/database';
import { newId } from '../utils/cx';
import { cellImagePath } from './documentService';

export const IMAGE_LIMIT = 15 * 1024 * 1024;

/** Keeps the pictures on this device; gives what the row records for them. */
export async function storeImages(tableId, files) {
  const list = [...files].filter((f) => f.type.startsWith('image/'));
  if (!list.length) throw new Error('That isn’t a picture.');
  const big = list.find((f) => f.size > IMAGE_LIMIT);
  if (big) throw new Error(`"${big.name || 'The picture'}" is larger than 15 MB.`);
  const read = await Promise.all(list.map(async (file) => ({ file, data: await file.arrayBuffer() })));
  const out = [];
  for (const { file, data } of read) {
    const id = newId();
    await db.files.put({ id, data, type: file.type, version: id, uploaded: false, table: tableId });
    const ending = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
    out.push({ id, name: file.name && file.name !== 'image.png' ? file.name : `Picture.${ending}`, type: file.type, size: file.size });
  }
  return out;
}

/** The picture as a Blob: the copy here, or from the cloud (`store`, when signed in) and kept here. Null when neither. */
export async function imageBlob(tableId, image, store = null) {
  const saved = await db.files.get(image.id);
  if (saved) return new Blob([saved.data], { type: saved.type || image.type });
  if (!store) return null;
  const blob = await store.download(cellImagePath(tableId, image.id));
  if (!blob) return null;
  const data = await blob.arrayBuffer();
  await db.files.put({ id: image.id, data, type: image.type, version: image.id, uploaded: true, table: tableId });
  return new Blob([data], { type: image.type });
}

/** Adds pictures to a cell (a pure change for editTable). */
export function withImages(table, rowId, colId, images, now) {
  return {
    ...table,
    rows: table.rows.map((row) => {
      if (row.id !== rowId) return row;
      const all = { ...(row.images || {}) };
      all[colId] = [...(all[colId] || []), ...images];
      return { ...row, images: all, updatedAt: now };
    }),
  };
}

/** Puts a picture in the place of another in a cell (drawn on, say). The old one's file stays, so Ctrl+Z can bring it back. */
export const withImageReplaced = (table, rowId, colId, imageId, image, now) => ({
  ...table,
  rows: table.rows.map((row) =>
    row.id === rowId && row.images?.[colId] ? { ...row, images: { ...row.images, [colId]: row.images[colId].map((x) => (x.id === imageId ? image : x)) }, updatedAt: now } : row,
  ),
});

/** Takes a picture out of a cell. Its file stays on the device, so Ctrl+Z can bring it back. */
export function withoutImage(table, rowId, colId, imageId, now) {
  return {
    ...table,
    rows: table.rows.map((row) => {
      if (row.id !== rowId || !row.images?.[colId]) return row;
      const all = { ...row.images };
      const left = all[colId].filter((x) => x.id !== imageId);
      if (left.length) all[colId] = left;
      else delete all[colId];
      const next = { ...row, images: all, updatedAt: now };
      if (!Object.keys(all).length) delete next.images;
      return next;
    }),
  };
}
