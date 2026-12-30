/**
 * Tables that change together with sheets of an Excel file that isn't on this device: one online, reached through
 * Microsoft Graph (onlineExcelService), or the workbook open in Excel with the Onedesk panel (addin/). Both use this
 * core, each with its own way to reach the file: a "source".
 *
 *   source = {
 *     version(): { tag, time }  – tag changes whenever the file does; time is when it last did (ISO), or null
 *     listSheets(): [{ name, hidden }]
 *     readSheet(name): a sheet as sheetFromRange gives it
 *     writeCells(name, patches, formulas): writes what came from the app, leaving formula cells alone unless a patch replaces them (formulas from the app)
 *     addSheet(name, headers): adds a sheet after the others, with headers in its first row
 *   }
 *
 * One runner keeps a file up to date at a time, its "home" (note.excel.device). It says it is still there every few
 * minutes (note.excel.beatAt); when it has been quiet for a while, another runner that can reach the file takes over.
 * What the table and the file last agreed on is kept in the table itself (note.excel.link), so whoever takes over
 * carries on from there.
 *
 * A round: ask whether the file changed; if it did, or the table did, read the sheet, match it with the table
 * (utils/excelLink), save what came from the file into the table, write what came from the app into the file, and
 * only then save what they now agree on.
 */
import { liveQuery } from 'dexie';
import { db } from '../db/database';
import { updateNote } from './noteService';
import { addTables } from './moduleService';
import { thisDevice } from './documentService';
import { LINK_READS, linkFromImport, syncWithFile } from '../utils/excelLink';
import { withNews } from '../utils/excelNews';
import { newSheetShape } from './newSheet';
import { newId } from '../utils/cx';

const CHECK_EVERY_MS = 20000;
const BEAT_EVERY_MS = 3 * 60000;
const TAKE_OVER_AFTER_MS = 10 * 60000;

/** Reads a file's sheets for choosing which to link: [{ name, hidden, found }]. */
export async function sheetsOf(source) {
  const { sheetTable } = await import('../utils/sheetTable');
  const sheets = [];
  for (const s of await source.listSheets()) {
    const found = sheetTable(await source.readSheet(s.name, s.hidden));
    if (found) sheets.push({ name: s.name, hidden: s.hidden, found });
  }
  if (!sheets.length) throw new Error('There is nothing in this file to make a table from.');
  return sheets;
}

/**
 * Makes a table from each chosen sheet and links them to the file. `file` is { name, sheets } as sheetsOf gives
 * them; `where` says how the file is reached ({ online } or { addin }) and goes into each table's note.excel.
 */
export async function createSheetTables(moduleId, file, sheetNames, { title, subtitle } = {}, where) {
  const sheets = file.sheets.filter((s) => sheetNames.includes(s.name));
  if (!sheets.length) throw new Error('Choose at least one sheet.');
  const { tableFromSheet } = await import('../utils/sheetTable');
  const device = await thisDevice();
  const group = newId();
  const many = sheets.length > 1;
  const label = title?.trim() || file.name.replace(/\.[^.]+$/, '');
  const now = new Date().toISOString();
  const made = sheets.map((sheet) => ({ sheet, table: tableFromSheet(sheet.found) }));
  return addTables(
    moduleId,
    made.map(({ sheet, table }, order) => ({
      title: many ? sheet.name : title?.trim() || sheet.found.title || sheet.name,
      subtitle: many ? sheet.found.subtitle || '' : subtitle ?? sheet.found.subtitle,
      table,
      excel: {
        name: file.name,
        sheet: sheet.name,
        headerRow: sheet.found.headerRow,
        ...where,
        device,
        beatAt: now,
        group,
        order,
        label,
        known: file.sheets.map((s) => s.name),
        link: linkFromImport(table, sheet.found),
        syncedAt: now,
      },
    })),
  );
}

/**
 * A runner for one kind of link. `matches(note)` picks the tables it looks after, `sourceFor(note)` reaches their
 * file, `canRun()` says whether it can right now (signed in, say), and `key` names its records on this device.
 * `evenHidden` keeps it going while the page is hidden (the Excel panel, whose page Excel may report as hidden).
 */
export function createSheetLinks({ key, matches, sourceFor, canRun = async () => true, evenHidden = false }) {
  const metaKey = (id) => `${key}:${id}`;
  let tables = [];
  let timer = null;
  let waiting = false;
  let checking = null;
  let stops = [];
  const again = () => {
    waiting = true;
    return undefined;
  };

  async function setProblem(note, problem) {
    if ((note.excel?.problem || null) === (problem || null)) return note;
    return updateNote(note.id, { excel: { ...note.excel, problem: problem || null } });
  }

  /** One table's round. `changed` is whether the file changed since this device last read it. */
  async function runOne(listed, source, changed, fileTime) {
    let note = await db.notes.get(listed.id);
    if (!note?.excel || !matches(note) || note.deletedAt) return;
    const saved = (await db.meta.get(metaKey(note.id)))?.value;
    if (!changed && saved && saved.noteAt === note.updatedAt && !note.excel.problem && (note.excel.link?.reads ?? 1) >= LINK_READS) return;

    // A tab made in Onedesk (services/newSheet): its sheet goes into the file first.
    if (note.excel.newSheet) {
      const there = (await source.listSheets()).some((s) => s.name.toLowerCase() === note.excel.sheet.toLowerCase());
      if (!there) await source.addSheet(note.excel.sheet, newSheetShape(note.table).headers);
      const next = await db.transaction('rw', db.notes, db.activity, async () => {
        const fresh = await db.notes.get(note.id);
        if (!fresh || fresh.updatedAt !== note.updatedAt) return null;
        return updateNote(note.id, { excel: { ...note.excel, newSheet: false } });
      });
      if (!next) return again();
      note = next;
    }

    const now = new Date().toISOString();
    const sheet = await source.readSheet(note.excel.sheet);
    const { sheetTable } = await import('../utils/sheetTable');
    const found = sheetTable(sheet, { headerRow: note.excel.headerRow }) || { cols: [], columns: [], lines: [] };
    const out = syncWithFile({ table: note.table, link: note.excel.link, found, lastRow: sheet.rows.length - 1, fileTime: fileTime || now, now });

    // 1. What came from the file goes into the table, unless the table changed while the sheet was read.
    if (out.table || note.excel.problem) {
      const next = await db.transaction('rw', db.notes, db.activity, async () => {
        const fresh = await db.notes.get(note.id);
        if (!fresh || fresh.updatedAt !== note.updatedAt) return null;
        return updateNote(note.id, { ...(out.table ? { table: out.table } : {}), excel: { ...note.excel, problem: null, syncedAt: now, news: withNews(note.excel.news, note.table, out.table, now) } });
      });
      if (!next) return again();
      note = next;
    }

    // 2. What came from the app goes into the file.
    if (out.patches.length) await source.writeCells(note.excel.sheet, out.patches, sheet.formulas);

    // 3. Both agree now.
    if (JSON.stringify(out.link) !== JSON.stringify(note.excel.link) || out.patches.length) {
      const next = await db.transaction('rw', db.notes, db.activity, async () => {
        const fresh = await db.notes.get(note.id);
        if (!fresh || fresh.updatedAt !== note.updatedAt) return null;
        return updateNote(note.id, { excel: { ...note.excel, link: out.link, problem: null, syncedAt: now } });
      });
      if (!next) return again();
      note = next;
    }
    await db.meta.put({ key: metaKey(note.id), value: { noteAt: note.updatedAt } });
    return undefined;
  }

  /** Adds a table for each sheet added to the file since it was linked, as a new tab beside the others. */
  async function addNewSheets(group, source) {
    const first = group[0];
    const sheets = await source.listSheets();
    const linked = new Set(group.map((t) => t.excel.sheet));
    const known = new Set(first.excel.known || linked);
    const fresh = sheets.filter((s) => !s.hidden && !known.has(s.name) && !linked.has(s.name));
    const names = sheets.map((s) => s.name);
    if (fresh.length) {
      const { sheetTable, tableFromSheet } = await import('../utils/sheetTable');
      const top = Math.max(-1, ...group.map((t) => t.excel.order ?? 0));
      const now = new Date().toISOString();
      const made = [];
      for (const s of fresh) {
        const found = sheetTable(await source.readSheet(s.name));
        if (found) made.push({ sheet: s, found, table: tableFromSheet(found) });
      }
      if (made.length)
        await addTables(
          first.moduleId,
          made.map(({ sheet, found, table }, i) => ({
            title: sheet.name,
            subtitle: found.subtitle || '',
            table,
            excel: {
              ...first.excel,
              news: [],
              sheet: sheet.name,
              headerRow: found.headerRow,
              order: top + 1 + i,
              label: first.excel.label || first.excel.name.replace(/\.[^.]+$/, ''),
              known: names,
              link: linkFromImport(table, found),
              problem: null,
              syncedAt: now,
            },
          })),
        );
    }
    const same = (t) => (t.excel.known || []).length === names.length && names.every((n) => t.excel.known.includes(n));
    for (const t of group) {
      const current = await db.notes.get(t.id);
      if (current?.excel && !same(current)) await updateNote(t.id, { excel: { ...current.excel, known: names } });
    }
  }

  /** Says this runner still keeps the file up to date, or takes it over from one gone quiet. Returns whether it's this one's. */
  async function claim(group, device) {
    const first = group[0];
    if (!(await canRun(first))) return false;
    const quietFor = Date.now() - Date.parse(first.excel.beatAt || first.excel.syncedAt || 0);
    const mine = first.excel.device === device;
    if (!mine && quietFor <= TAKE_OVER_AFTER_MS) return false;
    if (mine && quietFor < BEAT_EVERY_MS) return true;
    const beatAt = new Date().toISOString();
    for (const t of group) {
      const current = await db.notes.get(t.id);
      if (!current?.excel) continue;
      const before = (await db.meta.get(metaKey(t.id)))?.value;
      const next = await updateNote(t.id, { excel: { ...current.excel, device, beatAt } });
      // A beat isn't a change to match with the file.
      if (before?.noteAt === current.updatedAt) await db.meta.put({ key: metaKey(t.id), value: { ...before, noteAt: next.updatedAt } });
    }
    return true;
  }

  async function checkGroup(group, device) {
    const first = group[0];
    if (!(await claim(group, device))) return;
    const source = sourceFor(first);
    const lock = `${key}-file:${first.excel.group || first.id}`;
    try {
      const version = await source.version();
      const seen = (await db.meta.get(lock))?.value;
      const changed = version.tag !== seen?.tag;
      for (const t of group) await runOne(t, source, changed, version.time);
      if (changed) await addNewSheets(group, source);
      await db.meta.put({ key: lock, value: { tag: version.tag } });
    } catch (err) {
      if (err.later) return;
      for (const t of group) {
        const current = await db.notes.get(t.id);
        if (current?.excel) await setProblem(current, err.message);
      }
    }
  }

  /** Checks every file this runner keeps up to date. */
  function check() {
    if (checking) {
      waiting = true;
      return checking;
    }
    checking = (async () => {
      if (!evenHidden && typeof document !== 'undefined' && document.hidden) return;
      const device = await thisDevice();
      const files = new Map();
      for (const t of tables) files.set(t.excel.group || t.id, [...(files.get(t.excel.group || t.id) || []), t]);
      for (const group of files.values()) {
        group.sort((a, b) => (a.excel.order ?? 0) - (b.excel.order ?? 0));
        await checkGroup(group, device).catch(() => {});
      }
    })().finally(() => {
      checking = null;
      if (waiting) {
        waiting = false;
        clearTimeout(timer);
        timer = setTimeout(check, 1000);
      }
    });
    return checking;
  }

  /** Starts keeping the files up to date. Does nothing until a table is linked to one. */
  function start() {
    if (stops.length) return;
    const watching = liveQuery(() => db.notes.filter((n) => n.kind === 'table' && !!n.excel && matches(n) && !n.deletedAt).toArray()).subscribe({
      next: (list) => {
        tables = list;
        clearTimeout(timer);
        timer = setTimeout(check, 800);
      },
    });
    const every = setInterval(check, CHECK_EVERY_MS);
    const visible = () => {
      if (!document.hidden) check();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visible);
    stops = [
      () => watching.unsubscribe(),
      () => clearInterval(every),
      () => clearTimeout(timer),
      () => typeof document !== 'undefined' && document.removeEventListener('visibilitychange', visible),
    ];
  }

  /** Stops (for tests). */
  function stop() {
    stops.forEach((s) => s());
    stops = [];
    tables = [];
  }

  /** Checks soon: after the file changed, say. */
  function soon(ms = 600) {
    clearTimeout(timer);
    timer = setTimeout(check, ms);
  }

  /** Stops matching a table with its file. The table stays as it is, as an ordinary table. */
  async function unlink(id) {
    await updateNote(id, { excel: null });
    await db.meta.delete(metaKey(id));
  }

  return { check, start, stop, soon, unlink };
}
