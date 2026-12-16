/**
 * Tables linked to an Excel file online (OneDrive or SharePoint), through Microsoft Graph's Excel API. No copy of the
 * file is on the device: cells are read from it and written into it where it lives, so others can have it open.
 *
 * One device keeps a file up to date at a time, its "home" (note.excel.device). It says it is still there every few
 * minutes (note.excel.beatAt); when it has been quiet for a while, another device signed in to Microsoft takes over.
 * What the table and the file last agreed on is kept in the table itself (note.excel.link), so the device taking over
 * carries on from there.
 *
 * A round: ask whether the file changed; if it did, or the table did, read the sheet, match it with the table
 * (utils/excelLink), save what came from the file into the table, then write what came from the app into the file in
 * one request, and only then save what they now agree on.
 */
import { liveQuery } from 'dexie';
import { db } from '../db/database';
import { updateNote } from './noteService';
import { addTables } from './moduleService';
import { thisDevice } from './documentService';
import { linkFromImport, syncWithFile } from '../utils/excelLink';
import { newId } from '../utils/cx';
import { MicrosoftSignInNeeded, microsoftAccount, microsoftToken } from '../platform/microsoft';

const GRAPH = 'https://graph.microsoft.com/v1.0';
const metaKey = (id) => `excel-online:${id}`;
const CHECK_EVERY_MS = 20000;
const BEAT_EVERY_MS = 3 * 60000;
const TAKE_OVER_AFTER_MS = 10 * 60000;
const MOST_CELLS_AT_ONCE = 100000;

export const isOnlineExcel = (note) => !!note?.excel?.online;

/** Graph's address of a sharing link. */
function shareId(link) {
  const bytes = new TextEncoder().encode(link.trim());
  return `u!${btoa(String.fromCharCode(...bytes)).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-')}`;
}

function problemOf(status, body) {
  const said = body?.error?.message || '';
  if (status === 401) return new MicrosoftSignInNeeded();
  if (status === 403) return new Error('Your Microsoft account can’t open this file. Sign in with the account it is shared with.');
  if (status === 404) return new Error('The file isn’t at this link any more, or it isn’t shared with you.');
  if (status === 423) return new Error('The file is locked in Excel. Changes from Onedesk wait until it is free.');
  if (status === 429 || status >= 500) return Object.assign(new Error('Microsoft is busy. Onedesk tries again shortly.'), { later: true });
  return new Error(said || `Microsoft answered ${status}.`);
}

async function graph(path, { method = 'GET', body } = {}) {
  const token = await microsoftToken();
  let res;
  try {
    res = await fetch(path.startsWith('https:') ? path : GRAPH + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('No connection to Microsoft. Onedesk tries again shortly.'), { later: true });
  }
  if (res.status === 204) return null;
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw problemOf(res.status, out);
  return out;
}

const itemPath = (online) => `/drives/${encodeURIComponent(online.driveId)}/items/${encodeURIComponent(online.itemId)}`;
const sheetPath = (online, name) => `${itemPath(online)}/workbook/worksheets('${encodeURIComponent(name.replace(/'/g, "''"))}')`;

/** The sheet as readWorkbook gives one ({ name, hidden, rows, merges }), plus the cells holding formulas. */
async function readSheet(online, name, hidden = false) {
  const [{ parseAddress, cellFromValue }] = await Promise.all([import('../utils/xlsx')]);
  const range = await graph(`${sheetPath(online, name)}/usedRange(valuesOnly=true)?$select=address,values,numberFormat,formulas`);
  const start = parseAddress(String(range.address || 'A1').split('!').pop().split(':')[0].replace(/\$/g, '')) || { row: 0, col: 0 };
  const rows = [];
  const formulas = new Set();
  (range.values || []).forEach((line, i) => {
    const r = start.row + i;
    const cells = [];
    line.forEach((value, j) => {
      const c = start.col + j;
      const cell = cellFromValue(value, range.numberFormat?.[i]?.[j]);
      if (cell) cells[c] = cell;
      const f = range.formulas?.[i]?.[j];
      if (typeof f === 'string' && f.startsWith('=')) formulas.add(`${r}:${c}`);
    });
    if (cells.length) rows[r] = cells;
  });
  return { name, hidden, rows, merges: [], formulas };
}

/** The file's sheets: [{ name, hidden }], in Excel's order. */
async function listSheets(online) {
  const out = await graph(`${itemPath(online)}/workbook/worksheets?$select=name,visibility,position`);
  return (out.value || []).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((s) => ({ name: s.name, hidden: s.visibility !== 'Visible' }));
}

/**
 * Opens a sharing link: { name, online: { driveId, itemId, url }, sheets: [{ name, hidden, found }] }, as chooseExcelFile
 * gives for a file on the PC. Throws MicrosoftSignInNeeded when this device isn't signed in to Microsoft.
 */
export async function openOnlineFile(link) {
  const url = link.trim();
  if (!/^https:\/\//i.test(url)) throw new Error('Paste the file’s share link: it starts with https://');
  const item = await graph(`/shares/${shareId(url)}/driveItem?$select=id,name,parentReference,file`);
  if (!/\.xls[xm]$/i.test(item.name || '')) throw new Error('Only Excel files (.xlsx) can be linked.');
  const online = { driveId: item.parentReference.driveId, itemId: item.id, url };
  const { sheetTable } = await import('../utils/sheetTable');
  const sheets = [];
  for (const s of await listSheets(online)) {
    const found = sheetTable(await readSheet(online, s.name, s.hidden));
    if (found) sheets.push({ name: s.name, hidden: s.hidden, found });
  }
  if (!sheets.length) throw new Error('There is nothing in this file to make a table from.');
  return { name: item.name, online, sheets };
}

/** Makes a table from each chosen sheet of an online file and links them, as createLinkedTables does on the PC. */
export async function createOnlineTables(moduleId, file, sheetNames, { title, subtitle } = {}) {
  const sheets = file.sheets.filter((s) => sheetNames.includes(s.name));
  if (!sheets.length) throw new Error('Choose at least one sheet.');
  const { tableFromSheet } = await import('../utils/sheetTable');
  const device = await thisDevice();
  const group = newId();
  const many = sheets.length > 1;
  const label = title?.trim() || file.name.replace(/\.[^.]+$/, '');
  const now = new Date().toISOString();
  const made = sheets.map((sheet) => ({ sheet, table: tableFromSheet(sheet.found) }));
  const entries = await addTables(
    moduleId,
    made.map(({ sheet, table }, order) => ({
      title: many ? sheet.name : title?.trim() || sheet.found.title || sheet.name,
      subtitle: many ? sheet.found.subtitle || '' : subtitle ?? sheet.found.subtitle,
      table,
      excel: {
        name: file.name,
        sheet: sheet.name,
        headerRow: sheet.found.headerRow,
        online: file.online,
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
  check();
  return entries;
}

/** Stops matching a table with its file. The table stays as it is, as an ordinary table. */
export async function unlinkOnline(id) {
  await updateNote(id, { excel: null });
  await db.meta.delete(metaKey(id));
}

/** What Excel gets for a cell typed in Onedesk: numbers and dates as such, other text kept as text. */
function cellValue(p) {
  const text = p.text ?? '';
  if (!text) return '';
  if (p.type === 'number' && /^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (p.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  // A leading apostrophe keeps text as text, where Excel would make it a formula, number or date.
  return /^[=+\-@]|^\d|^(true|false)$/i.test(text) ? `'${text}` : text;
}

/** Writes the cells in as few requests as can be: one box, with null for every cell left as it is. */
async function writeCells(online, sheetName, patches, formulas) {
  const { columnLetter } = await import('../utils/xlsx');
  const kept = patches.filter((p) => !formulas.has(`${p.r}:${p.c}`));
  if (!kept.length) return;
  const boxes = [];
  const top = Math.min(...kept.map((p) => p.r));
  const bottom = Math.max(...kept.map((p) => p.r));
  const left = Math.min(...kept.map((p) => p.c));
  const right = Math.max(...kept.map((p) => p.c));
  if ((bottom - top + 1) * (right - left + 1) <= MOST_CELLS_AT_ONCE) boxes.push(kept);
  else for (const r of new Set(kept.map((p) => p.r))) boxes.push(kept.filter((p) => p.r === r));
  for (const box of boxes) {
    const t = Math.min(...box.map((p) => p.r));
    const b = Math.max(...box.map((p) => p.r));
    const l = Math.min(...box.map((p) => p.c));
    const rr = Math.max(...box.map((p) => p.c));
    const values = Array.from({ length: b - t + 1 }, () => Array(rr - l + 1).fill(null));
    for (const p of box) values[p.r - t][p.c - l] = cellValue(p);
    const address = `${columnLetter(l)}${t + 1}:${columnLetter(rr)}${b + 1}`;
    await graph(`${sheetPath(online, sheetName)}/range(address='${address}')`, { method: 'PATCH', body: { values } });
  }
}

async function setProblem(note, problem) {
  if ((note.excel?.problem || null) === (problem || null)) return note;
  return updateNote(note.id, { excel: { ...note.excel, problem: problem || null } });
}

/**
 * One table's round. `changed` is whether the file changed since this device last read it, `fileTime` when it was
 * last saved: a row changed on both sides keeps the newer change.
 */
async function runOne(listed, changed, fileTime) {
  let note = await db.notes.get(listed.id);
  if (!isOnlineExcel(note) || note.deletedAt) return;
  const saved = (await db.meta.get(metaKey(note.id)))?.value;
  if (!changed && saved && saved.noteAt === note.updatedAt && !note.excel.problem) return;

  const now = new Date().toISOString();
  const sheet = await readSheet(note.excel.online, note.excel.sheet);
  const { sheetTable } = await import('../utils/sheetTable');
  const found = sheetTable(sheet, { headerRow: note.excel.headerRow }) || { cols: [], columns: [], lines: [] };
  const out = syncWithFile({ table: note.table, link: note.excel.link, found, lastRow: sheet.rows.length - 1, fileTime: fileTime || now, now });

  // 1. What came from the file goes into the table, unless the table changed while the sheet was read.
  if (out.table || note.excel.problem) {
    const next = await db.transaction('rw', db.notes, db.activity, async () => {
      const fresh = await db.notes.get(note.id);
      if (!fresh || fresh.updatedAt !== note.updatedAt) return null;
      return updateNote(note.id, { ...(out.table ? { table: out.table } : {}), excel: { ...note.excel, problem: null, syncedAt: now } });
    });
    if (!next) return runLater();
    note = next;
  }

  // 2. What came from the app goes into the file.
  await writeCells(note.excel.online, note.excel.sheet, out.patches, sheet.formulas);

  // 3. Both agree now.
  if (JSON.stringify(out.link) !== JSON.stringify(note.excel.link) || out.patches.length) {
    const next = await db.transaction('rw', db.notes, db.activity, async () => {
      const fresh = await db.notes.get(note.id);
      if (!fresh || fresh.updatedAt !== note.updatedAt) return null;
      return updateNote(note.id, { excel: { ...note.excel, link: out.link, problem: null, syncedAt: now } });
    });
    if (!next) return runLater();
    note = next;
  }
  await db.meta.put({ key: metaKey(note.id), value: { noteAt: note.updatedAt } });
}

/** Adds a table for each sheet added to the file since it was linked, as a new tab beside the others. */
async function addNewSheets(group) {
  const first = group[0];
  const online = first.excel.online;
  const sheets = await listSheets(online);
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
      const found = sheetTable(await readSheet(online, s.name));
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
    const fresh_ = await db.notes.get(t.id);
    if (fresh_?.excel && !same(fresh_)) await updateNote(t.id, { excel: { ...fresh_.excel, known: names } });
  }
}

/** Says this device still keeps the file up to date, or takes it over from a device gone quiet. Returns whether it's this one's. */
async function claim(group, device) {
  const first = group[0];
  const quietFor = Date.now() - Date.parse(first.excel.beatAt || first.excel.syncedAt || 0);
  const mine = first.excel.device === device;
  // Without a Microsoft sign-in here, this device can't keep it up to date, so it doesn't say it does.
  if (!(await microsoftAccount())) return false;
  if (!mine && quietFor <= TAKE_OVER_AFTER_MS) return false;
  if (mine && quietFor < BEAT_EVERY_MS) return true;
  const beatAt = new Date().toISOString();
  for (const t of group) {
    const fresh = await db.notes.get(t.id);
    if (!fresh?.excel) continue;
    const before = (await db.meta.get(metaKey(t.id)))?.value;
    const next = await updateNote(t.id, { excel: { ...fresh.excel, device, beatAt } });
    // A beat isn't a change to match with the file.
    if (before?.noteAt === fresh.updatedAt) await db.meta.put({ key: metaKey(t.id), value: { ...before, noteAt: next.updatedAt } });
  }
  return true;
}

let tables = [];
let timer = null;
let waiting = false;
const runLater = () => {
  waiting = true;
  return undefined;
};

async function checkGroup(group, device) {
  const first = group[0];
  if (!(await claim(group, device))) return;
  const online = first.excel.online;
  const lock = `excel-online-file:${first.excel.group || first.id}`;
  try {
    const item = await graph(`${itemPath(online)}?$select=cTag,name,lastModifiedDateTime`);
    const seen = (await db.meta.get(lock))?.value;
    const changed = item.cTag !== seen?.cTag;
    const fileTime = item.lastModifiedDateTime ? new Date(item.lastModifiedDateTime).toISOString() : null;
    for (const t of group) await runOne(t, changed, fileTime);
    if (changed) await addNewSheets(group);
    await db.meta.put({ key: lock, value: { cTag: item.cTag } });
  } catch (err) {
    if (err.later) return;
    for (const t of group) {
      const fresh = await db.notes.get(t.id);
      if (fresh?.excel) await setProblem(fresh, err.message);
    }
  }
}

let checking = null;
/** Checks every file online this device keeps up to date. */
export function check() {
  if (checking) {
    waiting = true;
    return checking;
  }
  checking = (async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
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

let stops = [];
/** Starts keeping the files online up to date. Does nothing until a table is linked to one. */
export function startOnlineExcel() {
  if (stops.length) return;
  const watching = liveQuery(() => db.notes.filter((n) => n.kind === 'table' && isOnlineExcel(n) && !n.deletedAt).toArray()).subscribe({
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
export function stopOnlineExcel() {
  stops.forEach((stop) => stop());
  stops = [];
  tables = [];
}
