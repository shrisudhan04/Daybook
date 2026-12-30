/**
 * Tables linked to an Excel file on this PC (Windows app only). The file's path and what the table and the file last
 * agreed on stay on this PC (db.meta, `excel-link:<table id>`); the table itself syncs as usual, so a change made on
 * the phone reaches the file once it gets here.
 *
 * A round: read the file, match it with the table (utils/excelLink), save what came from the file into the table,
 * then write what came from the app into the file. Saving the table first means a failed write is just tried again.
 */
import { liveQuery } from 'dexie';
import { db } from '../db/database';
import { updateNote } from './noteService';
import { addTables } from './moduleService';
import { thisDevice } from './documentService';
import { LINK_READS, linkFromImport, syncBytes } from '../utils/excelLink';
import { withNews } from '../utils/excelNews';
import { newSheetShape } from './newSheet';
import { newId } from '../utils/cx';

const desktop = typeof window !== 'undefined' ? window.daybookDesktop?.excel : undefined;
const metaKey = (id) => `excel-link:${id}`;
// The sheets a linked file had, so a sheet added in Excel later shows up as a new tab (and one left out stays out).
const sheetsKey = (group) => `excel-sheets:${group}`;
const CHECK_EVERY_MS = 15000;
const BUSY_RETRY_MS = 30000;

/** True where tables can be linked to a file: the Windows app. */
export const canLinkExcel = () => !!desktop;

const PROBLEMS = {
  missing: "The Excel file isn't where it was. Use Find file above to link it again.",
  busy: 'The Excel file is open in Excel on the PC, so changes from Onedesk wait until it is closed.',
  'not-allowed': 'Choose the Excel file again on the PC (Find file) to keep it linked.',
};

/** Where the file a table is linked to is on this PC, or null when it isn't linked here. */
export const linkedPath = async (id) => (await db.meta.get(metaKey(id)))?.value?.path || null;

// Where a file linked on another PC is on this one: chosen with Find on this PC, only for opening and copying it.
const whereKey = (entry) => `excel-where:${entry.excel?.group || entry.id}`;
export const foundPath = async (entry) => (await db.meta.get(whereKey(entry)))?.value || null;

/**
 * Find on this PC (also: link the file again after it was moved or deleted): asks where the file is and remembers it
 * for this table's file. Tables linked to it on this PC are matched with the chosen file from now on, and the place
 * and online link saved on the tables follow. Resolves with the path or null.
 */
export async function findOnThisPc(entry) {
  const where = await desktop?.locate?.(entry.excel?.name);
  if (!where) return null;
  await db.meta.put({ key: whereKey(entry), value: where });
  const group = entry.excel?.group;
  const mates = group ? (await db.notes.toArray()).filter((n) => !n.deletedAt && n.excel?.group === group) : [entry];
  const web = desktop?.webLink ? await desktop.webLink(where).catch(() => null) : null;
  for (const t of mates) {
    const saved = (await db.meta.get(metaKey(t.id)))?.value;
    if (saved) await db.meta.put({ key: metaKey(t.id), value: { ...saved, path: where } }); // linked here: match the new file
    const excel = { ...t.excel, path: where };
    if (/^https:/i.test(web || '')) excel.web = web;
    else delete excel.web;
    delete excel.problem;
    await updateNote(t.id, { excel }).catch(() => {});
  }
  check();
  return where;
}

/**
 * The best path to the file on this PC: linked here, found here, or the one saved on the link when it is here too.
 * A file that was deleted or moved since is forgotten (null), so the bar asks for it again with Find on this PC.
 */
export async function pathOnThisPc(entry) {
  const there = async (p) => !!p && (!desktop?.exists || (await desktop.exists(p)));
  const linked = await linkedPath(entry.id);
  if (await there(linked)) return linked;
  const found = await foundPath(entry);
  if (await there(found)) return found;
  if (found) await db.meta.delete(whereKey(entry)); // gone: ask again
  const saved = entry.excel?.path;
  if (saved && desktop?.exists && (await desktop.exists(saved))) return saved;
  // Gone from this PC (and so from OneDrive): its online link is gone too.
  if ((linked || found) && entry.excel?.web) {
    const { web, ...rest } = entry.excel;
    await updateNote(entry.id, { excel: rest }).catch(() => {});
  }
  return null;
}

/** Opens the Open dialog and reads the chosen file: { path, name, bytes, mtime, sheets: [{ name, found }] }, or null. */
export async function chooseExcelFile() {
  const picked = await desktop.pick();
  if (!picked) return null;
  if (picked.error) throw new Error(PROBLEMS[picked.error] || `The file couldn't be read: ${picked.error}`);
  const [{ readWorkbook }, { sheetTable }] = await Promise.all([import('../utils/xlsx'), import('../utils/sheetTable')]);
  const bytes = new Uint8Array(picked.bytes);
  const sheets = readWorkbook(bytes).flatMap((sheet) => {
    const found = sheetTable(sheet);
    return found ? [{ name: sheet.name, hidden: sheet.hidden, found }] : [];
  });
  if (!sheets.length) throw new Error('There is nothing in this file to make a table from.');
  return { ...picked, bytes, sheets };
}

/** Brings the pictures into tables just made from a file; gives what each one's record keeps: { pics, noteAt }. */
async function picturesOf(entries, made, bytes) {
  const { bringNewPictures } = await import('./excelPictures');
  const out = await bringNewPictures(entries.map((entry, i) => ({ entry, bytes: new Uint8Array(bytes), sheetName: made[i].sheet.name, found: made[i].sheet.found })));
  return out.map(({ seen, entry }, i) => ({ pics: seen, noteAt: entry?.before.updatedAt === entries[i].updatedAt ? entry.after.updatedAt : entries[i].updatedAt }));
}

/**
 * Makes a table from each chosen sheet of a file and links them all to it. With one sheet, the table gets the title
 * typed in; with several, each is named after its sheet and the title names the file (shown as one card and one tab,
 * with the sheets as tabs under the table). Returns the tables, in the file's order.
 */
export async function createLinkedTables(moduleId, file, sheetNames, { title, subtitle } = {}) {
  const sheets = file.sheets.filter((s) => sheetNames.includes(s.name));
  if (!sheets.length) throw new Error('Choose at least one sheet.');
  const { tableFromSheet } = await import('../utils/sheetTable');
  const device = await thisDevice();
  const group = newId();
  const many = sheets.length > 1;
  const label = title?.trim() || file.name.replace(/\.[^.]+$/, '');
  const tables = sheets.map((sheet) => ({ sheet, table: tableFromSheet(sheet.found) }));
  const entries = await addTables(
    moduleId,
    tables.map(({ sheet, table }, order) => ({
      title: many ? sheet.name : title?.trim() || sheet.found.title || sheet.name,
      subtitle: many ? sheet.found.subtitle || '' : subtitle ?? sheet.found.subtitle,
      table,
      excel: {
        name: file.name,
        sheet: sheet.name,
        headerRow: sheet.found.headerRow,
        device,
        path: file.path, // so other devices can show and copy where the file is
        group,
        order,
        label,
        syncedAt: new Date().toISOString(),
      },
    })),
  );
  const pics = await picturesOf(entries, tables, file.bytes);
  await db.meta.bulkPut(
    entries.map((entry, i) => ({
      key: metaKey(entry.id),
      value: { path: file.path, link: linkFromImport(tables[i].table, tables[i].sheet.found), mtime: file.mtime, ...pics[i] },
    })),
  );
  await db.meta.put({ key: sheetsKey(group), value: { known: file.sheets.map((s) => s.name), mtime: file.mtime } });
  check();
  return entries;
}

/** One sheet: createLinkedTables for a single sheet. */
export const createLinkedTable = async (moduleId, file, sheetName, form) => (await createLinkedTables(moduleId, file, [sheetName], form))[0];

/** Stops matching a table with its file. The table stays as it is, as an ordinary table. */
export async function unlinkExcel(id) {
  await updateNote(id, { excel: null });
  await db.meta.delete(metaKey(id));
}

/** The folder on this PC with the copies kept before each write. */
export async function backupFolder(id) {
  const saved = await db.meta.get(metaKey(id));
  return saved ? desktop.backups(saved.value.path) : null;
}

const running = new Set();
const again = new Set();
let timer = null;
let tables = [];

async function setProblem(note, problem) {
  if ((note.excel?.problem || null) === (problem || null)) return;
  await updateNote(note.id, { excel: { ...note.excel, problem: problem || null } });
}

async function runOne(listed) {
  if (running.has(listed.id)) {
    again.add(listed.id);
    return;
  }
  running.add(listed.id);
  let note = await db.notes.get(listed.id);
  try {
    if (!note?.excel || note.deletedAt) return;
    let saved = (await db.meta.get(metaKey(note.id)))?.value;
    // A tab made in Onedesk (services/newSheet), maybe on the phone: it reaches the file its other tabs use on this PC.
    if (!saved && note.excel.newSheet && note.excel.group) {
      const tabs = await db.notes.filter((n) => n.kind === 'table' && !n.deletedAt && n.excel?.group === note.excel.group && n.id !== note.id).toArray();
      for (const t of tabs) {
        const other = (await db.meta.get(metaKey(t.id)))?.value;
        if (other?.path) {
          saved = { path: other.path, link: { cols: newSheetShape(note.table).cols, rows: {} }, mtime: null, noteAt: null };
          break;
        }
      }
    }
    if (!saved) return;
    // Links made before the path was kept on them: add it, so other devices know where the file is.
    if (saved.path && note.excel.path !== saved.path) {
      note = await updateNote(note.id, { excel: { ...note.excel, path: saved.path } });
    }
    if (note.excel.newSheet) {
      const made = await addSheetToFile(note, saved);
      if (made.error) return setProblem(note, made.error);
      if (made.again) {
        again.add(note.id);
        return undefined;
      }
      note = made.note;
      saved = made.saved;
    }
    const info = await desktop.stat(saved.path);
    if (info.error) return setProblem(note, PROBLEMS[info.error] || info.error);
    if (info.mtime === saved.mtime && note.updatedAt === saved.noteAt && !note.excel.problem && (saved.link.reads ?? 1) >= LINK_READS) return;

    const file = await desktop.read(saved.path);
    if (file.error) return setProblem(note, PROBLEMS[file.error] || file.error);
    const now = new Date().toISOString();
    let out;
    try {
      out = await syncBytes({
        bytes: new Uint8Array(file.bytes),
        sheetName: note.excel.sheet,
        headerRow: note.excel.headerRow,
        table: note.table,
        link: saved.link,
        fileTime: file.mtime,
        now,
      });
    } catch (err) {
      return setProblem(note, err.message);
    }

    // 1. What came from the file goes into the table, unless the table changed while the file was read.
    let latest = note;
    if (out.table || out.bytes || note.excel.problem) {
      const saved_ = await db.transaction('rw', db.notes, db.activity, async () => {
        const fresh = await db.notes.get(note.id);
        if (!fresh || fresh.updatedAt !== note.updatedAt) return null;
        return updateNote(note.id, {
          ...(out.table ? { table: out.table } : {}),
          excel: { ...note.excel, problem: null, syncedAt: now, news: withNews(note.excel.news, note.table, out.table, now) },
        });
      });
      if (!saved_) {
        again.add(note.id);
        return undefined;
      }
      latest = saved_;
    }

    // 2. What came from the app goes into the file, unless the file changed meanwhile.
    let mtime = file.mtime;
    if (out.bytes) {
      const wrote = await desktop.write(saved.path, out.bytes, file.mtime);
      if (wrote.error === 'changed') {
        again.add(note.id);
        return undefined;
      }
      if (wrote.error) {
        await setProblem(latest, PROBLEMS[wrote.error] || `The Excel file couldn't be saved: ${wrote.error}`);
        setTimeout(check, BUSY_RETRY_MS);
        return undefined;
      }
      mtime = wrote.mtime;
    }

    // 3. Both agree now.
    const kept = { ...saved, link: out.link, mtime, noteAt: latest.updatedAt };
    await db.meta.put({ key: metaKey(note.id), value: kept });

    // 4. The pictures of the file, when it changed. They only come this way: none are written into the file.
    if (file.mtime !== saved.mtime || !saved.pics) {
      try {
        const { bringPictures } = await import('./excelPictures');
        const { seen, entry } = await bringPictures(note.id, { bytes: new Uint8Array(file.bytes), sheetName: note.excel.sheet, headerRow: out.found?.headerRow ?? note.excel.headerRow, where: out.link }, saved.pics);
        // Only pictures changed since both agreed: nothing new for the file.
        const quiet = entry && entry.before.updatedAt === latest.updatedAt;
        await db.meta.put({ key: metaKey(note.id), value: { ...kept, pics: seen, ...(quiet ? { noteAt: entry.after.updatedAt } : {}) } });
      } catch (err) {
        console.error('Onedesk: the pictures of a linked file could not be read', err);
      }
    }
    return undefined;
  } finally {
    running.delete(listed.id);
    if (again.delete(listed.id)) setTimeout(check, 500);
  }
}

/**
 * Puts a tab made in Onedesk into the file on this PC as a new sheet, with the table's column names in row 1 (when
 * the file doesn't have it yet), and remembers the file for the tab. Returns { note, saved }, { again: true } when the
 * file or the tab changed meanwhile, or { error }.
 */
async function addSheetToFile(note, saved) {
  const file = await desktop.read(saved.path);
  if (file.error) return { error: PROBLEMS[file.error] || file.error };
  const [{ readWorkbook }, { addSheet }] = await Promise.all([import('../utils/xlsx'), import('../utils/xlsxPatch')]);
  const bytes = new Uint8Array(file.bytes);
  const there = readWorkbook(bytes).some((s) => s.name.toLowerCase() === note.excel.sheet.toLowerCase());
  if (!there) {
    let out;
    try {
      out = addSheet(bytes, note.excel.sheet, newSheetShape(note.table).headers);
    } catch (err) {
      return { error: err.message };
    }
    const wrote = await desktop.write(saved.path, out, file.mtime);
    if (wrote.error === 'changed') return { again: true };
    if (wrote.error) {
      setTimeout(check, BUSY_RETRY_MS);
      return { error: PROBLEMS[wrote.error] || `The Excel file couldn't be saved: ${wrote.error}` };
    }
  }
  const next = await db.transaction('rw', db.notes, db.activity, async () => {
    const fresh = await db.notes.get(note.id);
    if (!fresh || fresh.updatedAt !== note.updatedAt) return null;
    return updateNote(note.id, { excel: { ...note.excel, newSheet: false, problem: null } });
  });
  if (!next) return { again: true };
  // mtime null: the file is read again in this round, with its new sheet.
  const kept = { ...saved, mtime: null, noteAt: null };
  await db.meta.put({ key: metaKey(note.id), value: kept });
  return { note: next, saved: kept };
}

/**
 * Adds a table for each sheet added to a linked file since it was linked (or since it was last looked at), as a new
 * tab beside the file's other sheets. Sheets that were left out when linking, or whose table was deleted, stay out.
 */
const scanning = new Set();
async function addNewSheets(group) {
  const first = group[0];
  if (!first?.moduleId || first.excel?.problem) return;
  const lock = first.excel.group || first.id;
  if (scanning.has(lock)) return;
  scanning.add(lock);
  try {
    await scanSheets(first, group);
  } finally {
    scanning.delete(lock);
  }
}

async function scanSheets(sheetOne, group) {
  let first = sheetOne;
  const saved = (await db.meta.get(metaKey(first.id)))?.value;
  if (!saved) return;
  let gid = first.excel.group;
  // A single table linked before sheets became tabs keeps its record under its own id until it gets a group.
  const record = (await db.meta.get(sheetsKey(gid || `t-${first.id}`)))?.value;
  const info = await desktop.stat(saved.path);
  if (info.error || (record && record.mtime === info.mtime)) return;
  const file = await desktop.read(saved.path);
  if (file.error) return;
  const [{ readWorkbook }, { sheetTable, tableFromSheet }] = await Promise.all([import('../utils/xlsx'), import('../utils/sheetTable')]);
  const bytes = new Uint8Array(file.bytes);
  const sheets = readWorkbook(bytes).flatMap((sheet) => {
    const found = sheet.hidden ? null : sheetTable(sheet);
    return found ? [{ name: sheet.name, found }] : [];
  });
  const linked = new Set(group.map((t) => t.excel.sheet));
  // Files linked before sheets were remembered: every sheet not yet in the app counts as new.
  const known = new Set(record?.known || linked);
  const fresh = sheets.filter((s) => !known.has(s.name) && !linked.has(s.name));
  if (fresh.length && !gid) {
    // A file linked before its sheets could be tabs: its table becomes the first tab, keeping its name on the card.
    gid = newId();
    await updateNote(first.id, { excel: { ...first.excel, group: gid, order: 0, label: first.title } });
    first = { ...first, excel: { ...first.excel, group: gid, order: 0, label: first.title } };
  }
  if (fresh.length) {
    const others = await db.notes.filter((n) => n.kind === 'table' && n.excel?.group === gid).toArray();
    const top = Math.max(-1, ...others.map((t) => t.excel.order ?? 0));
    const now = new Date().toISOString();
    const made = fresh.map((sheet) => ({ sheet, table: tableFromSheet(sheet.found) }));
    const entries = await addTables(
      first.moduleId,
      made.map(({ sheet, table }, i) => ({
        title: sheet.name,
        subtitle: sheet.found.subtitle || '',
        table,
        excel: {
          name: first.excel.name,
          sheet: sheet.name,
          headerRow: sheet.found.headerRow,
          device: first.excel.device,
          group: gid,
          order: top + 1 + i,
          label: first.excel.label || first.excel.name.replace(/\.[^.]+$/, ''),
          syncedAt: now,
        },
      })),
    );
    const pics = await picturesOf(entries, made, bytes);
    await db.meta.bulkPut(
      entries.map((entry, i) => ({
        key: metaKey(entry.id),
        value: { path: saved.path, link: linkFromImport(made[i].table, made[i].sheet.found), mtime: file.mtime, ...pics[i] },
      })),
    );
  }
  await db.meta.put({ key: sheetsKey(gid || `t-${first.id}`), value: { known: [...new Set([...known, ...linked, ...sheets.map((s) => s.name)])], mtime: file.mtime } });
}

/** Checks every linked table of this PC now. */
export async function check() {
  if (!desktop) return;
  const device = await thisDevice();
  const mine = tables.filter((t) => t.excel?.device === device && !t.excel.online && !t.excel.addin);
  // The sheets of one file go one after another, so each write starts from the file the one before wrote.
  const files = new Map();
  for (const t of mine) files.set(t.excel.group || t.id, [...(files.get(t.excel.group || t.id) || []), t]);
  await Promise.all(
    [...files.values()].map(async (group) => {
      for (const t of group) await runOne(t).catch(() => {});
      await addNewSheets(group).catch(() => {});
    }),
  );
}

let started = false;
let stops = [];
/** Starts watching the linked files of this PC. Windows app only; does nothing elsewhere. */
export function startExcelLinks() {
  if (!desktop || started) return;
  started = true;
  const watching = liveQuery(() => db.notes.filter((n) => n.kind === 'table' && !!n.excel && !n.excel.online && !n.excel.addin && !n.deletedAt).toArray()).subscribe({
    next: async (list) => {
      tables = list;
      const paths = [];
      for (const t of list) {
        const saved = (await db.meta.get(metaKey(t.id)))?.value;
        if (saved) paths.push(saved.path);
      }
      desktop.watch(paths);
      clearTimeout(timer);
      timer = setTimeout(check, 800);
    },
  });
  const unwatch = desktop.onChanged(() => {
    clearTimeout(timer);
    timer = setTimeout(check, 300);
  });
  const every = setInterval(check, CHECK_EVERY_MS);
  stops = [() => watching.unsubscribe(), unwatch, () => clearInterval(every), () => clearTimeout(timer)];
}

/** Stops watching (for tests). */
export function stopExcelLinks() {
  stops.forEach((stop) => stop?.());
  stops = [];
  started = false;
}

const isWeb = (x) => typeof x === 'string' && /^https:\/\//i.test(x);

/**
 * The file's online link (OneDrive or SharePoint, opens in Excel for the web), never a path on a PC:
 * the online link it was linked with, else the one the Excel panel saw, else the one worked out on a PC from where
 * OneDrive syncs it (saved on the table as excel.web, so the phone and other PCs have it too). null when it has none.
 */
export async function onlineLink(entry, path) {
  const excel = entry.excel || {};
  const known = [excel.online?.url, excel.addin?.url, excel.web].find(isWeb);
  if (known) return known;
  const where = path || (await pathOnThisPc(entry));
  const web = where && desktop?.webLink ? await desktop.webLink(where) : null;
  if (!isWeb(web)) return null;
  if (excel.web !== web) await updateNote(entry.id, { excel: { ...excel, web } }).catch(() => {});
  return web;
}
