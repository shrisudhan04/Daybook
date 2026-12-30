/**
 * Pictures between Excel files and table cells. Coming in, a picture goes to the cell it is on in the file; a linked
 * table keeps following its file (added there: added here; gone there: gone here). Going out, an exported file has the
 * pictures in their cells. Pictures added in Onedesk aren't written into a linked file.
 */
import { db } from '../db/database';
import { updateNote } from './noteService';
import { cloudFiles } from '../sync/syncService';
import { IMAGE_LIMIT, imageBlob, storeImages, withImages, withoutImage } from './cellImageService';
import { isSection } from '../utils/tables';
import { linkFromImport } from '../utils/excelLink';

/**
 * Which cell each picture belongs to: [{ rowId, colId, picture }]. `where` is { cols: { columnId: sheetColumn },
 * rows: { rowId: { at } } }, as a link keeps it. A picture reaches past its row or beside the table: the nearest cell.
 * One above the table (a logo) is left out.
 */
export function placePictures(table, where, headerRow, pictures) {
  const headings = new Set(table.rows.filter((r) => isSection(r) || r.deletedAt).map((r) => r.id));
  const rows = Object.entries(where.rows)
    .filter(([id]) => !headings.has(id))
    .map(([id, s]) => ({ id, at: s.at }))
    .sort((a, b) => a.at - b.at);
  const cols = Object.entries(where.cols);
  if (!rows.length || !cols.length) return [];
  return pictures.flatMap((picture) => {
    if (picture.r <= headerRow) return [];
    const row = rows.findLast((r) => r.at <= picture.r) || rows[0];
    const [colId] = cols.reduce((best, c) => (Math.abs(c[1] - picture.c) < Math.abs(best[1] - picture.c) ? c : best));
    return [{ rowId: row.id, colId, picture }];
  });
}

/**
 * Brings a sheet's pictures into a table. `seen` are the ones brought before (null the first time); gives the list to
 * remember, and the table's entry when it changed. A picture taken out here stays out while it is still in the file.
 */
export async function bringPictures(entryId, { bytes, sheetName, headerRow, where }, seen = null) {
  const { pictureMark, readPictures } = await import('../utils/xlsxPictures');
  const pictures = readPictures(bytes, sheetName).filter((p) => p.data.length <= IMAGE_LIMIT);
  if (!pictures.length && !seen?.length) return { seen: [], entry: null };
  const note = await db.notes.get(entryId);
  if (!note?.table) return { seen: seen || [], entry: null };
  const now = new Map();
  for (const p of placePictures(note.table, where, headerRow ?? -1, pictures)) {
    const mark = pictureMark(p.picture.data);
    now.set(`${p.rowId}|${p.colId}|${mark}`, { ...p, mark });
  }
  const before = new Set(seen || []);
  // A row deleted here leaves its picture lying in the file: it isn't one for the row next to it.
  const live = new Set(note.table.rows.filter((r) => !r.deletedAt).map((r) => r.id));
  const orphans = [...before].filter((key) => !live.has(key.split('|')[0]));
  for (const key of orphans) {
    const mark = key.split('|')[2];
    for (const [k, p] of now) if (p.mark === mark && !before.has(k)) now.delete(k);
  }
  const cellOf = (rowId, colId) => note.table.rows.find((r) => r.id === rowId)?.images?.[colId] || [];
  const added = [];
  for (const [key, p] of now) {
    if (before.has(key) || cellOf(p.rowId, p.colId).some((x) => x.excel === p.mark)) continue;
    const [image] = await storeImages(entryId, [new File([p.picture.data], p.picture.name, { type: p.picture.type })]);
    added.push({ ...p, image: { ...image, excel: p.mark } });
  }
  const gone = [...before].filter((key) => !now.has(key) && !orphans.includes(key)).map((key) => key.split('|'));
  if (!added.length && !gone.length) return { seen: [...now.keys(), ...orphans], entry: null };
  const entry = await db.transaction('rw', db.notes, db.activity, async () => {
    const fresh = await db.notes.get(entryId);
    if (!fresh?.table) return null;
    const at = new Date().toISOString();
    let table = fresh.table;
    for (const [rowId, colId, mark] of gone)
      for (const x of table.rows.find((r) => r.id === rowId)?.images?.[colId] || []) if (x.excel === mark) table = withoutImage(table, rowId, colId, x.id, at);
    for (const p of added) table = withImages(table, p.rowId, p.colId, [p.image], at);
    if (table === fresh.table) return null;
    return { before: fresh, after: await updateNote(entryId, { table }) };
  });
  return { seen: [...now.keys(), ...orphans], entry };
}

/** The pictures for tables just made from a file: `made` is [{ entry, bytes, sheetName, found }]. One that fails leaves its table without them. */
export async function bringNewPictures(made) {
  const out = [];
  for (const { entry, bytes, sheetName, found } of made) {
    try {
      out.push(await bringPictures(entry.id, { bytes, sheetName, headerRow: found.headerRow, where: linkFromImport(entry.table, found) }));
    } catch (err) {
      console.error('Onedesk: the pictures of a sheet could not be read', err);
      out.push({ seen: null, entry: null });
    }
  }
  return out;
}

const DIRECT = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif' };

/** A picture ready for Excel: { ext, data, width, height }. Kinds Excel can't show become PNG. Null when it can't be read. */
async function forExcel(blob) {
  const { pictureSize } = await import('../utils/xlsxPictures');
  let ext = DIRECT[blob.type];
  let data = new Uint8Array(await blob.arrayBuffer());
  let size = ext && pictureSize(data);
  if (!size?.width || !size?.height) {
    if (typeof document === 'undefined') return null;
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 300;
      canvas.height = img.naturalHeight || 200;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const png = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      if (!png) return null;
      ext = 'png';
      data = new Uint8Array(await png.arrayBuffer());
      size = { width: canvas.width, height: canvas.height };
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return { ext, data, ...size };
}

/** An Excel file of tables ([{ id, title, subtitle, table }]) with the pictures in their cells: { file, missing }, how many couldn't be had. */
export async function excelFileOf(tables) {
  const { tablesExcelFile } = await import('./excelExport');
  const pictures = new Map();
  let missing = 0;
  for (const t of tables) {
    for (const row of t.table?.rows || []) {
      if (row.deletedAt || isSection(row)) continue;
      for (const image of t.table.columns.flatMap((c) => row.images?.[c.id] || [])) {
        if (pictures.has(image.id)) continue;
        const blob = await imageBlob(t.id, image, cloudFiles()).catch(() => null);
        const ready = blob && (await forExcel(blob));
        if (ready) pictures.set(image.id, { ...ready, name: image.name });
        else missing += 1;
      }
    }
  }
  return { file: tablesExcelFile(tables, pictures), missing };
}
