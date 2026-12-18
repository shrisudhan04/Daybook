/**
 * The Share button on Windows: opens Windows' own Share window (Nearby sharing, Outlook, WhatsApp,
 * Teams...) through share-file.exe (share-file.cs), as Electron can't open it itself. A shared file is
 * written to a temporary folder of its own first; older ones are cleared when they can be.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const RUNS = /\.(exe|msi|msp|mst|bat|cmd|com|scr|ps1|psm1|psd1|vbs|vbe|vb|js|jse|ws|wsf|wsh|hta|lnk|pif|cpl|reg|jar|chm|msc|url|appref-ms|application|settingcontent-ms|scf|xll|inf|gadget|diagcab|library-ms|search-ms|appx|appxbundle|msix|msixbundle)$/i;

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

  // files: [{ name, data }]. Two of the same name both go: the second becomes "name (2).ext".
  ipcMain.handle('share:files', async (_event, files, title) => {
    try {
      const list = Array.isArray(files) ? files : [];
      if (!list.length) return 'Nothing to share.';
      const names = list.map((f) => path.basename(String(f.name)).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'file');
      if (names.some((n) => RUNS.test(n))) return 'Onedesk does not share programs.';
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
      const used = new Set();
      const paths = names.map((name, i) => {
        let unique = name;
        const { name: base, ext } = path.parse(name);
        for (let n = 2; used.has(unique.toLowerCase()); n += 1) unique = `${base} (${n})${ext}`;
        used.add(unique.toLowerCase());
        const file = path.join(own, unique);
        fs.writeFileSync(file, Buffer.from(list[i].data));
        return file;
      });
      return await run(String(title || names[0]), 'file', paths);
    } catch (err) {
      return `The files couldn't be shared: ${err.message}`;
    }
  });

  ipcMain.handle('share:text', (_event, text, title) => run(String(title || 'Onedesk'), 'text', [], String(text)));
}

module.exports = { setUpShare };
