/**
 * The Share button on Windows: opens Windows' own Share window (Nearby sharing, Outlook, WhatsApp,
 * Teams...) through share-file.exe (share-file.cs), as Electron can't open it itself. A shared file is
 * written to a temporary folder of its own first; older ones are cleared when they can be.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const RUNS = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|vbe|js|jse|wsf|wsh|hta|lnk|pif|cpl|reg|jar)$/i;

function setUpShare({ app, ipcMain, getWindow, root }) {
  const exe = app.isPackaged ? path.join(process.resourcesPath, 'share-file.exe') : path.join(root, 'build', 'share-file.exe');

  /** Resolves with 'shared', 'closed', or an error message. */
  const run = (title, kind, items, input) =>
    new Promise((resolve) => {
      if (process.platform !== 'win32' || !fs.existsSync(exe)) {
        resolve('Sharing needs Windows 10 or 11.');
        return;
      }
      // The Share window opens in the middle of Onedesk.
      const bounds = getWindow()?.getBounds() ?? { x: 400, y: 300, width: 0, height: 0 };
      const x = Math.round(bounds.x + bounds.width / 2);
      const y = Math.round(bounds.y + bounds.height / 2);
      const child = spawn(exe, [String(x), String(y), title || 'Onedesk', kind, ...items], {
        stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'ignore'],
        windowsHide: false,
      });
      if (input != null) child.stdin.end(input, 'utf8');
      let said = '';
      child.stdout.on('data', (chunk) => {
        said += chunk;
      });
      child.on('error', (err) => resolve(`The Share window couldn't open: ${err.message}`));
      child.on('close', () => {
        const line = said.trim().split(/\r?\n/)[0] || 'closed';
        resolve(line.startsWith('error ') ? `The Share window couldn't open: ${line.slice(6)}` : line);
      });
    });

  ipcMain.handle('share:file', async (_event, name, data, title) => {
    try {
      const safe = path.basename(String(name)).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'file';
      if (RUNS.test(safe)) return 'Onedesk does not share programs.';
      const folder = path.join(app.getPath('temp'), 'Onedesk shared');
      for (const old of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
        try {
          fs.rmSync(path.join(folder, old), { recursive: true, force: true });
        } catch {
          // still being read by the app it went to
        }
      }
      const own = path.join(folder, String(Date.now()));
      fs.mkdirSync(own, { recursive: true });
      const file = path.join(own, safe);
      fs.writeFileSync(file, Buffer.from(data));
      return await run(String(title || safe), 'file', [file]);
    } catch (err) {
      return `The file couldn't be shared: ${err.message}`;
    }
  });

  ipcMain.handle('share:text', (_event, text, title) => run(String(title || 'Onedesk'), 'text', [], String(text)));
}

module.exports = { setUpShare };
