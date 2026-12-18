// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// A made-up Excel file online, answering the Microsoft Graph requests Onedesk makes.
const file = {
  cTag: 1,
  modified: '2026-12-16T10:00:00.000Z',
  writes: [],
  batches: 0,
  sheets: [
    {
      name: 'Points',
      visibility: 'Visible',
      rows: [
        ['Item', 'Owner', 'Total'],
        ['Made-up point one', 'Asha', '=1+1'],
        ['Made-up point two', 'Ben', '=2+2'],
      ],
    },
    { name: 'Other', visibility: 'Visible', rows: [['Name', 'Notes'], ['Made-up other', 'x']] },
  ],
};
const changed = () => {
  file.cTag += 1;
  file.modified = new Date(Date.parse(file.modified) + 60000).toISOString();
};
const letters = (n) => (n < 26 ? String.fromCharCode(65 + n) : letters(Math.floor(n / 26) - 1) + letters(n % 26));
const colOf = (s) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const shown = (v) => (typeof v === 'string' && v.startsWith('=') ? String(eval(v.slice(1))) : v); // eslint-disable-line no-eval

async function graph(url, init = {}) {
  const u = decodeURIComponent(new URL(url).pathname);
  const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  if (u === '/v1.0/$batch') {
    file.batches += 1;
    const { requests } = JSON.parse(init.body);
    const responses = [];
    for (const r of requests) {
      const res = await graph(`https://graph.microsoft.com/v1.0${r.url}`, { method: r.method, body: JSON.stringify(r.body) });
      responses.push({ id: r.id, status: res.status, body: await res.json() });
    }
    return json({ responses });
  }
  if (u.startsWith('/v1.0/shares/')) return json({ id: 'i1', name: 'Made-up plan.xlsx', parentReference: { driveId: 'd1' }, file: {} });
  if (u === '/v1.0/drives/d1/items/i1') return json({ cTag: `c${file.cTag}`, name: 'Made-up plan.xlsx', lastModifiedDateTime: file.modified });
  if (u.endsWith('/workbook/worksheets/add') && init.method === 'POST') {
    const { name } = JSON.parse(init.body);
    file.sheets.push({ name, visibility: 'Visible', rows: [] });
    changed();
    return json({ name });
  }
  if (u.endsWith('/workbook/worksheets')) return json({ value: file.sheets.map((s, i) => ({ name: s.name, visibility: s.visibility, position: i })) });
  const m = /worksheets\('(.+)'\)\/(usedRange\(valuesOnly=true\)|range\(address='([A-Z]+)(\d+):([A-Z]+)(\d+)'\))$/.exec(u);
  const sheet = m && file.sheets.find((s) => s.name === m[1].replace(/''/g, "'"));
  if (!sheet) return json({ error: { message: 'Not found' } }, 404);
  if (m[2].startsWith('usedRange')) {
    const width = Math.max(...sheet.rows.map((r) => r.length));
    const grid = sheet.rows.map((r) => Array.from({ length: width }, (_, c) => r[c] ?? ''));
    return json({
      address: `${sheet.name}!A1:${letters(width - 1)}${grid.length}`,
      values: grid.map((r) => r.map(shown)),
      formulas: grid,
      numberFormat: grid.map((r) => r.map(() => 'General')),
    });
  }
  if (init.method === 'PATCH') {
    const top = Number(m[4]) - 1;
    const left = colOf(m[3]);
    const body = JSON.parse(init.body);
    const values = body.formulas || body.values;
    file.writes.push(m[2]);
    values.forEach((line, i) =>
      line.forEach((v, j) => {
        if (v === null) return;
        const row = (sheet.rows[top + i] ||= []);
        row[left + j] = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
      }),
    );
    changed();
    return json({});
  }
  return json({ error: { message: 'Unexpected' } }, 400);
}

vi.mock('../src/platform/microsoft', () => ({
  MicrosoftSignInNeeded: class extends Error {},
  microsoftToken: async () => 'made-up-token',
  microsoftAccount: async () => ({ name: 'Made-up', email: 'made-up@example.com' }),
}));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let svc;
let db;
let modules;
let notes;
const group = async (gid) =>
  (await db.notes.filter((n) => n.kind === 'table' && n.excel?.group === gid && !n.deletedAt).toArray()).sort((a, b) => a.excel.order - b.excel.order);
const cellOf = (table, rowText, columnName) => {
  const col = table.columns.find((c) => c.name === columnName);
  const first = table.columns[0];
  return table.rows.find((r) => !r.deletedAt && r.cells?.[first.id] === rowText)?.cells?.[col.id];
};

beforeAll(async () => {
  globalThis.window = {};
  vi.stubGlobal('fetch', graph);
  ({ db } = await import('../src/db/database'));
  modules = await import('../src/services/moduleService');
  notes = await import('../src/services/noteService');
  svc = await import('../src/services/onlineExcelService');
}, 60000);

afterAll(() => svc?.stopOnlineExcel());

describe('a table linked to an Excel file online', () => {
  let gid;
  let id;

  it('is made from the sheets chosen', async () => {
    const opened = await svc.openOnlineFile('https://example.sharepoint.com/:x:/made-up-link');
    expect(opened.sheets.map((s) => s.name)).toEqual(['Points', 'Other']);
    const { module } = await modules.createModule({ title: 'Made-up module' });
    const [entry] = await svc.createOnlineTables(module.id, opened, ['Points'], { title: 'Made-up points' });
    ({ id } = entry);
    gid = entry.excel.group;
    expect(entry.excel.online).toMatchObject({ driveId: 'd1', itemId: 'i1' });
    expect(cellOf(entry.table, 'Made-up point two', 'Owner')).toBe('Ben');
    svc.startOnlineExcel();
    await wait(1200);
    await svc.check();
    expect(file.writes).toEqual([]); // nothing to write back after linking
  });

  it('takes changes made in Excel', async () => {
    file.sheets[0].rows[1][1] = 'Chitra';
    changed();
    await svc.check();
    expect(cellOf((await db.notes.get(id)).table, 'Made-up point one', 'Owner')).toBe('Chitra');
  });

  it('writes changes made in Onedesk into the file, in one batch; a value typed over a formula replaces it', async () => {
    const note = await db.notes.get(id);
    const owner = note.table.columns.find((c) => c.name === 'Owner');
    const total = note.table.columns.find((c) => c.name === 'Total');
    const item = note.table.columns[0];
    const now = new Date().toISOString();
    const rows = note.table.rows.map((r) =>
      r.cells[item.id] === 'Made-up point two' ? { ...r, cells: { ...r.cells, [owner.id]: 'Dev', [total.id]: '99' }, updatedAt: now } : r,
    );
    rows.push({ id: 'made-up-new-row', order: rows.length, cells: { [item.id]: 'Made-up point three', [owner.id]: '12 May' }, updatedAt: now });
    await notes.updateNote(id, { table: { ...note.table, rows } });
    file.writes = [];
    file.batches = 0;
    await wait(1200);
    await svc.check();
    expect(file.batches).toBe(1);
    expect(file.writes).toEqual(["range(address='B3:C3')", "range(address='A4:B4')"]);
    expect(file.sheets[0].rows[2]).toEqual(['Made-up point two', 'Dev', '99']);
    expect(file.sheets[0].rows[3].slice(0, 2)).toEqual(['Made-up point three', '12 May']);
    // The next round finds them agreeing: nothing more is written.
    file.writes = [];
    await svc.check();
    await svc.check();
    expect(file.writes).toEqual([]);
    expect(cellOf((await db.notes.get(id)).table, 'Made-up point two', 'Total')).toBe('99');
  });

  it('adds a sheet added in Excel as a new tab; a sheet left out stays out', async () => {
    file.sheets.push({ name: 'Extra', visibility: 'Visible', rows: [['Task', 'Who'], ['Made-up extra', 'Eli']] });
    changed();
    await svc.check();
    await wait(1200);
    expect((await group(gid)).map((t) => t.excel.sheet)).toEqual(['Points', 'Extra']);
  });

  it('adds a sheet made in Onedesk to the file online, with its headings', async () => {
    const { addSheetTab } = await import('../src/services/newSheet');
    const [first] = await group(gid);
    const made = await addSheetTab(first.id, 'Made-up online', { sameColumns: true });
    await svc.check();
    await wait(300);
    const sheet = file.sheets.find((x) => x.name === 'Made-up online');
    expect(sheet?.rows[0]).toEqual(first.table.columns.map((c) => c.name));
    expect((await db.notes.get(made.id)).excel.newSheet).toBe(false);
    expect((await group(gid)).map((t) => t.excel.sheet)).toEqual(['Points', 'Extra', 'Made-up online']);
  });

  it('is kept up to date by one device; another takes over only after it has gone quiet', async () => {
    const tabs = await group(gid);
    const recent = new Date().toISOString();
    for (const t of tabs) await notes.updateNote(t.id, { excel: { ...t.excel, device: 'made-up-other-device', beatAt: recent } });
    file.sheets[0].rows[1][1] = 'Farah';
    changed();
    await wait(1200);
    await svc.check();
    expect(cellOf((await db.notes.get(id)).table, 'Made-up point one', 'Owner')).toBe('Chitra'); // the other device's job

    const old = new Date(Date.now() - 20 * 60000).toISOString();
    for (const t of await group(gid)) await notes.updateNote(t.id, { excel: { ...t.excel, beatAt: old } });
    await wait(1200);
    await svc.check();
    const after = await db.notes.get(id);
    expect(after.excel.device).not.toBe('made-up-other-device');
    expect(cellOf(after.table, 'Made-up point one', 'Owner')).toBe('Farah');
  });

  it('shows what went wrong on the table', async () => {
    const saved = file.sheets[0].name;
    file.sheets[0].name = 'Renamed';
    changed();
    await svc.check();
    expect((await db.notes.get(id)).excel.problem).toMatch(/isn’t at this link|Not found/);
    file.sheets[0].name = saved;
    changed();
    await svc.check();
    expect((await db.notes.get(id)).excel.problem).toBe(null);
  });
});
