/**
 * Excel files on this PC that a table is linked to (Modules > New table > Excel file on this PC).
 * The page can only read, watch and write files that were chosen here in the Open dialog: their paths are kept in
 * excel-links.json. Before every write, the file as it was is copied to Onedesk's own "Excel backups" folder
 * (the last 30 copies of each file are kept).
 */
const { BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

/**
 * The folders OneDrive syncs on this PC, with their web addresses (OneDrive for work, SharePoint libraries):
 * [{ mount: 'C:\\Users\\…\\OneDrive - Org', url: 'https://org-my.sharepoint.com/personal/…/Documents/' }].
 */
const syncedFolders = () =>
  new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve([]);
    execFile('reg', ['query', 'HKCU\\Software\\SyncEngines\\Providers\\OneDrive', '/s'], { windowsHide: true }, (err, out) => {
      if (err) return resolve([]);
      const found = [];
      let now = {};
      for (const line of String(out).split(/\r?\n/)) {
        if (/^HKEY_/.test(line)) {
          if (now.mount && now.url) found.push(now);
          now = {};
          continue;
        }
        const m = line.match(/^\s+(MountPoint|UrlNamespace)\s+REG_\w+\s+(.*)$/);
        if (m) now[m[1] === 'MountPoint' ? 'mount' : 'url'] = m[2].trim();
      }
      if (now.mount && now.url) found.push(now);
      resolve(found);
    });
  });

/** The web address of a file in a folder OneDrive syncs (it opens in Excel for the web), or null for a file only on this PC. */
async function webLink(file) {
  const full = path.resolve(String(file || ''));
  const folder = (await syncedFolders())
    .filter((f) => full.toLowerCase().startsWith(path.resolve(f.mount).toLowerCase() + path.sep))
    .sort((a, b) => b.mount.length - a.mount.length)[0];
  if (!folder) return null;
  const rest = path.relative(path.resolve(folder.mount), full).split(path.sep).map(encodeURIComponent).join('/');
  return `${folder.url.replace(/\/?$/, '/')}${rest}?web=1`;
}

const KEEP_BACKUPS = 30;
const WATCH_WAIT_MS = 1500;

function setUpExcelFiles({ app, send }) {
  const listFile = () => path.join(app.getPath('userData'), 'excel-links.json');
  const backupRoot = () => path.join(app.getPath('userData'), 'Excel backups');
  let allowed = new Set();
  try {
    allowed = new Set(JSON.parse(fs.readFileSync(listFile(), 'utf8')));
  } catch {
    // none yet
  }
  const keep = () => fs.writeFileSync(listFile(), JSON.stringify([...allowed]));
  const key = (file) => path.resolve(String(file || '')).toLowerCase();
  const isAllowed = (file) => allowed.has(key(file));
  const stat = (file) => {
    const s = fs.statSync(file);
    return { mtime: s.mtime.toISOString(), size: s.size };
  };
  const problem = (err) =>
    err?.code === 'ENOENT'
      ? 'missing'
      : err?.code === 'EBUSY' || err?.code === 'EPERM' || err?.code === 'EACCES'
        ? 'busy'
        : String(err?.message || err);

  // Open in Excel: the linked file itself, in the program Windows uses for it. Only Excel files that are there;
  // a file online (OneDrive, SharePoint) opens in Excel on the PC through Excel's own ms-excel: address.
  ipcMain.handle('excel:open', async (_event, where) => {
    const target = String(where || '');
    if (/^https:\/\//i.test(target)) {
      try {
        await shell.openExternal(`ms-excel:ofe|u|${target}`);
      } catch {
        await shell.openExternal(target);
      }
      return '';
    }
    if (!/\.xls[xmb]?$/i.test(target)) return 'Only Excel files open this way.';
    if (!fs.existsSync(target)) return "The Excel file isn't where it was on this PC.";
    return shell.openPath(target);
  });
  // Show in folder: File Explorer opens on the file's folder with the file picked out.
  ipcMain.handle('excel:reveal', (_event, where) => {
    const target = String(where || '');
    if (!/\.xls[xmb]?$/i.test(target)) return 'Only Excel files show this way.';
    if (!fs.existsSync(target)) return "The Excel file isn't where it was on this PC.";
    shell.showItemInFolder(target);
    return '';
  });
  // Find on this PC: where a file linked on another PC is on this one, for opening it; nothing is read or written.
  ipcMain.handle('excel:locate', async (event, name) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const picked = await dialog.showOpenDialog(owner, {
      title: name ? `Find ${name} on this PC` : 'Find the Excel file on this PC',
      properties: ['openFile'],
      filters: [{ name: 'Excel workbooks', extensions: ['xlsx', 'xlsm', 'xls'] }],
    });
    const file = picked.canceled ? null : picked.filePaths[0] || null;
    // Chosen by hand, as in excel:pick: a table linked to it may read and write it from now on.
    if (file && /\.xls[xm]$/i.test(file)) {
      allowed.add(key(file));
      keep();
    }
    return file;
  });
  ipcMain.handle('excel:webLink', (_event, where) => webLink(where).catch(() => null));
  ipcMain.handle('excel:exists', (_event, where) => fs.existsSync(String(where || '')));
  ipcMain.handle('excel:pick', async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const picked = await dialog.showOpenDialog(owner, {
      title: 'Choose the Excel file to link',
      properties: ['openFile'],
      filters: [{ name: 'Excel workbooks', extensions: ['xlsx', 'xlsm'] }],
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    const file = picked.filePaths[0];
    allowed.add(key(file));
    keep();
    try {
      return { path: file, name: path.basename(file), bytes: fs.readFileSync(file), ...stat(file) };
    } catch (err) {
      return { path: file, name: path.basename(file), error: problem(err) };
    }
  });

  ipcMain.handle('excel:stat', (_event, file) => {
    if (!isAllowed(file)) return { error: 'not-allowed' };
    try {
      return stat(file);
    } catch (err) {
      return { error: problem(err) };
    }
  });

  ipcMain.handle('excel:read', (_event, file) => {
    if (!isAllowed(file)) return { error: 'not-allowed' };
    try {
      return { bytes: fs.readFileSync(file), ...stat(file) };
    } catch (err) {
      return { error: problem(err) };
    }
  });

  // Writes only when the file is still the one the page read (`mtime`), so a change that came in meanwhile is
  // never written over: the page reads it and tries again.
  ipcMain.handle('excel:write', (_event, file, bytes, mtime) => {
    if (!isAllowed(file)) return { error: 'not-allowed' };
    try {
      if (stat(file).mtime !== mtime) return { error: 'changed' };
      const folder = path.join(backupRoot(), path.basename(file).replace(/[\\/:*?"<>|]+/g, ' '));
      fs.mkdirSync(folder, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      fs.copyFileSync(file, path.join(folder, `${stamp} ${path.basename(file)}`));
      const old = fs.readdirSync(folder).sort();
      for (const name of old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))) fs.rmSync(path.join(folder, name), { force: true });
      // Written in place, so OneDrive keeps it as the same file with its version history.
      fs.writeFileSync(file, Buffer.from(bytes));
      return stat(file);
    } catch (err) {
      return { error: problem(err) };
    }
  });

  ipcMain.handle('excel:backups', (_event, file) => {
    if (!isAllowed(file)) return null;
    return path.join(backupRoot(), path.basename(file).replace(/[\\/:*?"<>|]+/g, ' '));
  });

  // Watching: OneDrive replaces a file when a change arrives, so the folder is watched and its name looked for.
  const watchers = new Map();
  ipcMain.handle('excel:watch', (_event, files) => {
    const wanted = new Set((Array.isArray(files) ? files : []).filter(isAllowed).map(key));
    for (const [k, w] of watchers) {
      if (wanted.has(k)) continue;
      w.close();
      watchers.delete(k);
    }
    for (const k of wanted) {
      if (watchers.has(k)) continue;
      const file = [...(Array.isArray(files) ? files : [])].find((f) => key(f) === k);
      let timer = null;
      try {
        const w = fs.watch(path.dirname(file), (_type, name) => {
          if (name && name.toLowerCase() !== path.basename(file).toLowerCase()) return;
          clearTimeout(timer);
          timer = setTimeout(() => send('excel:changed', file), WATCH_WAIT_MS);
        });
        w.on('error', () => {
          w.close();
          watchers.delete(k);
        });
        watchers.set(k, w);
      } catch {
        // the folder is gone: the page's regular check reports it
      }
    }
    return true;
  });
}

module.exports = { setUpExcelFiles };
