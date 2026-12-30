/**
 * The workbook open in Excel, for the Onedesk panel (addin/). Reached through Excel's own add-in API (Office.js), so
 * it needs no Microsoft app ID: Excel lets the panel read and change the workbook it is open in.
 *
 * The workbook gets an id of its own when it is first linked, kept inside the file (its add-in settings), so the
 * tables in Onedesk find it again whenever and wherever it is opened.
 */
import { createSheetLinks } from '../services/sheetLinks';
import { cellRuns, sheetFromRange } from '../utils/rangeSheet';
import { newId } from '../utils/cx';
import { columnLetter } from '../utils/xlsx';

const ID_SETTING = 'onedesk.workbook';

/** Whether this page runs inside Excel (Office.js loaded, in a workbook). */
export async function inExcel() {
  if (typeof window === 'undefined' || !window.Office) return false;
  const info = await Promise.race([window.Office.onReady(), new Promise((r) => setTimeout(() => r(null), 4000))]);
  return info?.host === window.Office.HostType.Excel;
}

const settings = () => window.Office.context.document.settings;

/** The workbook's id, or null when it was never linked. */
export const workbookId = () => settings().get(ID_SETTING) || null;

/** Gives the workbook an id (when it has none) and keeps it in the file; also opens the panel with the file from now on. */
export async function ensureWorkbookId() {
  let id = workbookId();
  if (!id) id = newId();
  settings().set(ID_SETTING, id);
  settings().set('Office.AutoShowTaskpaneWithDocument', true);
  await new Promise((resolve, reject) =>
    settings().saveAsync((res) => (res.status === window.Office.AsyncResultStatus.Succeeded ? resolve() : reject(new Error('Excel didn’t keep the link in the file.')))),
  );
  return id;
}

/** What a workbook is called while it has no name of its own yet (a new Book1 that was never saved). */
export const UNSAVED_NAME = 'Unsaved workbook.xlsx';
const bare = (name) => name.replace(/\.[^.]+$/, '');

/** The file's name as Excel shows it, or null while it was never saved. */
export function savedName() {
  const url = window.Office.context.document.url || '';
  const last = decodeURIComponent(url.split(/[\\/]/).pop().split('?')[0] || '');
  return /\.xls[xmb]?$/i.test(last) ? last : null;
}

export const workbookName = () => savedName() || UNSAVED_NAME;

/**
 * Once the workbook has a name (saved, or saved under another one), its tables take it: the file's name, and the
 * label and title that were the old name. Titles typed in Onedesk stay. They also keep where the workbook is (a path
 * on the PC, or its OneDrive or SharePoint address), for Open in Excel in Onedesk.
 */
export async function followSavedName(tables) {
  const name = savedName();
  if (!name) return;
  const url = window.Office.context.document.url || '';
  const { updateNote } = await import('../services/noteService');
  for (const t of tables) {
    if (!t.excel?.addin || (t.excel.name === name && t.excel.addin.url === url)) continue;
    const old = bare(t.excel.name);
    const label = !t.excel.label || t.excel.label === old ? bare(name) : t.excel.label;
    const renamed = t.excel.name !== name;
    await updateNote(t.id, {
      ...(renamed && t.title === old ? { title: bare(name) } : {}),
      excel: { ...t.excel, name, label: renamed ? label : t.excel.label, addin: { ...t.excel.addin, url } },
    });
  }
}

const notFound = (name) => new Error(`The sheet "${name}" isn't in the workbook any more.`);

/** Bold and the link of each cell, for headings and links; undefined in an Excel too old to tell. */
async function cellLooks(ctx, range) {
  if (!window.Office.context.requirements?.isSetSupported?.('ExcelApi', '1.9')) return undefined;
  try {
    const looks = range.getCellProperties({ format: { font: { bold: true } }, hyperlink: true });
    await ctx.sync();
    return looks.value;
  } catch {
    return undefined;
  }
}

/** The workbook as sheetLinks reaches a file. */
export const workbookSource = (() => {
  // Counted from each time the panel opens, so the first look after opening always reads the sheets: they may have
  // changed while it was closed.
  const opened = Math.random().toString(36).slice(2);
  let changes = 0;
  let lastChange = null;
  let watching = false;
  const run = (fn) => window.Excel.run(fn);
  return {
    /** Counts changes made in the workbook, and calls `onChange` after each. Old Excel without the event: read every time. */
    async watch(onChange) {
      if (watching) return;
      watching = true;
      const changed = () => {
        changes += 1;
        lastChange = new Date().toISOString();
        onChange();
      };
      try {
        await run(async (ctx) => {
          ctx.workbook.worksheets.onChanged.add(changed);
          ctx.workbook.worksheets.onAdded.add(changed);
          await ctx.sync();
        });
      } catch {
        watching = 'polling';
      }
    },
    async version() {
      return { tag: watching === true ? `${opened}:${changes}` : `${Date.now()}`, time: lastChange };
    },
    listSheets: () =>
      run(async (ctx) => {
        const sheets = ctx.workbook.worksheets;
        sheets.load('items/name,items/visibility,items/position');
        await ctx.sync();
        return sheets.items.sort((a, b) => a.position - b.position).map((s) => ({ name: s.name, hidden: s.visibility !== 'Visible' }));
      }),
    readSheet: (name, hidden = false) =>
      run(async (ctx) => {
        const sheet = ctx.workbook.worksheets.getItemOrNullObject(name);
        await ctx.sync();
        if (sheet.isNullObject) throw notFound(name);
        const range = sheet.getUsedRangeOrNullObject(true);
        range.load('address,values,numberFormat,formulas');
        await ctx.sync();
        if (range.isNullObject) return sheetFromRange(name, hidden, null);
        const { address, values, numberFormat, formulas } = range;
        return sheetFromRange(name, hidden, { address, values, numberFormat, formulas, properties: await cellLooks(ctx, range) });
      }),
    /** All the cells in one go: Excel applies them together. */
    writeCells: (name, patches, formulas) =>
      run(async (ctx) => {
        const sheet = ctx.workbook.worksheets.getItemOrNullObject(name);
        await ctx.sync();
        if (sheet.isNullObject) throw notFound(name);
        for (const r of cellRuns(patches, formulas)) sheet.getRange(r.address).formulas = r.values;
        await ctx.sync();
        for (const p of patches) {
          if (p.link === undefined) continue;
          const cell = sheet.getRange(`${columnLetter(p.c)}${p.r + 1}`);
          if (p.link) cell.hyperlink = { address: p.link, textToDisplay: p.shown };
          else cell.clear('Hyperlinks');
        }
        await ctx.sync();
      }),
    /** A sheet made in Onedesk: after the others, its headings in row 1, bold and kept in sight as you scroll. */
    addSheet: (name, headers) =>
      run(async (ctx) => {
        const sheet = ctx.workbook.worksheets.add(name);
        const [first] = cellRuns(
          headers.map((text, c) => ({ r: 0, c, text })),
          new Set(),
        );
        if (first) {
          const range = sheet.getRange(first.address);
          range.values = first.values;
          range.format.font.bold = true;
          sheet.freezePanes.freezeRows(1);
        }
        await ctx.sync();
      }),
  };
})();

export const isThisWorkbook = (note) => !!note?.excel?.addin && note.excel.addin.workbook === workbookId();

export const workbookLinks = createSheetLinks({
  key: 'excel-addin',
  matches: isThisWorkbook,
  sourceFor: () => workbookSource,
  evenHidden: true,
});
