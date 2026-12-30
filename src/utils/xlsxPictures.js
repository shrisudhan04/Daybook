/**
 * The pictures in a sheet of an Excel workbook (.xlsx), each with the cell it is on (0-based r and c): the ones lying
 * over the cells, by their top left corner, and the ones placed in a cell.
 */
import { strFromU8, unzipSync } from 'fflate';
import { parseAddress, parseXml } from './xlsx';

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };
const child = (node, name) => node?.children.find((c) => c.name === name);
const all = (node, name) => node?.children.filter((c) => c.name === name) || [];
const find = (node, name) => {
  for (const c of node?.children || []) {
    const hit = c.name === name ? c : find(c, name);
    if (hit) return hit;
  }
  return null;
};
const findAll = (node, name) => (node?.children || []).flatMap((c) => [...(c.name === name ? [c] : []), ...findAll(c, name)]);

const relsPath = (path) => path.replace(/([^/]+)$/, '_rels/$1.rels');
/** A part's path, from the part that names it. */
function resolve(from, target) {
  if (target.startsWith('/')) return target.slice(1);
  const out = from.split('/').slice(0, -1);
  for (const step of target.split('/')) {
    if (step === '..') out.pop();
    else if (step !== '.') out.push(step);
  }
  return out.join('/');
}

/** [{ r, c, name, type, data }] of the sheet called `sheetName`. Drawings Windows keeps as metafiles (emf, wmf) are left out. */
export function readPictures(bytes, sheetName) {
  let any = false;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (/(^|\/)media\//.test(f.name)) any = true;
      return /\.(xml|rels)$/i.test(f.name) && /(^|\/)(workbook\.xml|metadata\.xml|worksheets\/|drawings\/|richData\/|_rels\/)/i.test(f.name) && !/sharedStrings|charts\//.test(f.name);
    },
  });
  if (!any) return [];
  const part = (path) => (files[path] ? parseXml(strFromU8(files[path])) : null);
  const rels = (path) => new Map(all(child(part(relsPath(path)), 'Relationships'), 'Relationship').map((r) => [r.attrs.Id, { type: r.attrs.Type || '', path: r.attrs.TargetMode === 'External' ? null : resolve(path, r.attrs.Target || '') }]));

  const bookPath = Object.keys(files).find((n) => /(^|\/)workbook\.xml$/.test(n));
  const bookRels = rels(bookPath);
  const entry = all(child(child(part(bookPath), 'workbook'), 'sheets'), 'sheet').find((s) => s.attrs.name === sheetName);
  const sheetPath = entry && bookRels.get(entry.attrs.id)?.path;
  const sheet = sheetPath && child(part(sheetPath), 'worksheet');
  if (!sheet) return [];

  const places = []; // { r, c, path, name }
  for (const rel of rels(sheetPath).values()) {
    if (!rel.type.endsWith('/drawing') || !rel.path) continue;
    const images = rels(rel.path);
    for (const anchor of (part(rel.path)?.children[0]?.children || []).filter((a) => a.name === 'twoCellAnchor' || a.name === 'oneCellAnchor')) {
      const from = child(anchor, 'from');
      const r = Number(child(from, 'row')?.text);
      const c = Number(child(from, 'col')?.text);
      for (const pic of findAll(anchor, 'pic')) {
        const path = images.get(find(pic, 'blip')?.attrs.embed)?.path;
        if (path && Number.isInteger(r) && Number.isInteger(c)) places.push({ r, c, path, name: find(pic, 'cNvPr')?.attrs.name });
      }
    }
  }

  // Placed in the cell: the cell names its value in metadata.xml, which leads to the picture through richData.
  const inCells = findAll(child(sheet, 'sheetData'), 'c').filter((c) => c.attrs.vm);
  const metaPath = Object.keys(files).find((n) => /(^|\/)metadata\.xml$/.test(n));
  const richPath = Object.keys(files).find((n) => /richData\/rdrichvalue\.xml$/i.test(n));
  const relPath = Object.keys(files).find((n) => /richData\/richValueRel\.xml$/i.test(n));
  if (inCells.length && metaPath && richPath && relPath) {
    const meta = child(part(metaPath), 'metadata');
    const values = all(child(meta, 'valueMetadata'), 'bk');
    const rich = all(all(meta, 'futureMetadata').find((f) => f.attrs.name === 'XLRICHVALUE'), 'bk').map((bk) => Number(find(bk, 'rvb')?.attrs.i));
    const rows = all(child(part(richPath), 'rvData'), 'rv');
    const images = rels(relPath);
    const order = all(part(relPath)?.children[0], 'rel').map((r) => images.get(r.attrs.id)?.path);
    for (const c of inCells) {
      const at = parseAddress(c.attrs.r);
      const value = Number(child(values[Number(c.attrs.vm) - 1], 'rc')?.attrs.v);
      const path = order[Number(all(rows[rich[value]], 'v')[0]?.text)];
      if (at && path) places.push({ r: at.row, c: at.col, path });
    }
  }

  const wanted = new Set(places.map((p) => p.path));
  const media = unzipSync(bytes, { filter: (f) => wanted.has(f.name) });
  return places.flatMap(({ r, c, path, name }) => {
    const ending = /\.(\w+)$/.exec(path)?.[1].toLowerCase();
    const type = TYPES[ending];
    if (!type || !media[path]?.length) return [];
    const title = String(name || '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Picture';
    return [{ r, c, name: /\.\w{3,4}$/.test(title) ? title : `${title}.${ending}`, type, data: media[path] }];
  });
}

/** A short mark for a picture's bytes, to know it again. */
export function pictureMark(data) {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i += 1) h = Math.imul(h ^ data[i], 0x01000193);
  return `${data.length.toString(36)}-${(h >>> 0).toString(36)}`;
}

/** { width, height } in pixels of a PNG, JPEG, GIF or BMP, or null. */
export function pictureSize(d) {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (d.length < 26) return null;
  if (d[0] === 0x89 && d[1] === 0x50) return { width: v.getUint32(16), height: v.getUint32(20) };
  if (d[0] === 0x47 && d[1] === 0x49) return { width: v.getUint16(6, true), height: v.getUint16(8, true) };
  if (d[0] === 0x42 && d[1] === 0x4d) return { width: v.getInt32(18, true), height: Math.abs(v.getInt32(22, true)) };
  if (d[0] !== 0xff || d[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < d.length; ) {
    if (d[i] !== 0xff) i += 1;
    else if (d[i + 1] === 0xff) i += 1;
    else if (d[i + 1] >= 0xc0 && d[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(d[i + 1])) return { width: v.getUint16(i + 7), height: v.getUint16(i + 5) };
    else i += 2 + v.getUint16(i + 2);
  }
  return null;
}
