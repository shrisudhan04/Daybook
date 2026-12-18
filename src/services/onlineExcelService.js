/**
 * Tables linked to an Excel file online (OneDrive or SharePoint), through Microsoft Graph's Excel API. No copy of the
 * file is on the device: cells are read from it and written into it where it lives, so others can have it open.
 * Any device signed in to Microsoft can keep it up to date (services/sheetLinks has how they take turns).
 */
import { createSheetLinks, createSheetTables, sheetsOf } from './sheetLinks';
import { cellRuns, sheetFromRange } from '../utils/rangeSheet';
import { MicrosoftSignInNeeded, microsoftAccount, microsoftToken } from '../platform/microsoft';

const GRAPH = 'https://graph.microsoft.com/v1.0';
const BATCH = 20;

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
    res = await fetch(GRAPH + path, {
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

/** The file online, as sheetLinks reaches it. */
function graphSource(online) {
  return {
    async version() {
      const item = await graph(`${itemPath(online)}?$select=cTag,name,lastModifiedDateTime`);
      return { tag: item.cTag, time: item.lastModifiedDateTime ? new Date(item.lastModifiedDateTime).toISOString() : null };
    },
    async listSheets() {
      const out = await graph(`${itemPath(online)}/workbook/worksheets?$select=name,visibility,position`);
      return (out.value || []).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((s) => ({ name: s.name, hidden: s.visibility !== 'Visible' }));
    },
    async readSheet(name, hidden = false) {
      const range = await graph(`${sheetPath(online, name)}/usedRange(valuesOnly=true)?$select=address,values,numberFormat,formulas`);
      return sheetFromRange(name, hidden, range);
    },
    /** In batches of up to 20 runs of cells, in order. */
    async writeCells(name, patches, formulas) {
      const runs = cellRuns(patches, formulas);
      for (let i = 0; i < runs.length; i += BATCH) {
        const requests = runs.slice(i, i + BATCH).map((run, n) => ({
          id: String(n + 1),
          ...(n ? { dependsOn: [String(n)] } : {}),
          method: 'PATCH',
          url: `${sheetPath(online, name)}/range(address='${run.address}')`,
          headers: { 'Content-Type': 'application/json' },
          body: { formulas: run.values },
        }));
        const out = await graph('/$batch', { method: 'POST', body: { requests } });
        const failed = (out?.responses || []).find((r) => r.status >= 400);
        if (failed) throw problemOf(failed.status, failed.body);
      }
    },
    /** A sheet made in Onedesk: added after the others, then its headings written in row 1. */
    async addSheet(name, headers) {
      await graph(`${itemPath(online)}/workbook/worksheets/add`, { method: 'POST', body: { name } });
      if (headers.length) await this.writeCells(name, headers.map((text, c) => ({ r: 0, c, text })), new Set());
    },
  };
}

const links = createSheetLinks({
  key: 'excel-online',
  matches: isOnlineExcel,
  sourceFor: (note) => graphSource(note.excel.online),
  // Without a Microsoft sign-in here, this device can't keep it up to date, so it doesn't say it does.
  canRun: async () => !!(await microsoftAccount()),
});

export const { check, soon } = links;
export const startOnlineExcel = links.start;
export const stopOnlineExcel = links.stop;
export const unlinkOnline = links.unlink;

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
  return { name: item.name, online, sheets: await sheetsOf(graphSource(online)) };
}

/** Makes a table from each chosen sheet of an online file and links them, as createLinkedTables does on the PC. */
export async function createOnlineTables(moduleId, file, sheetNames, form) {
  const entries = await createSheetTables(moduleId, file, sheetNames, form, { online: file.online });
  check();
  return entries;
}
