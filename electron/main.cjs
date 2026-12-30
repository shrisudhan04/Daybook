/**
 * Onedesk for Windows. Wraps the same web app, and adds what a browser tab can't:
 *  - closing the window hides it to the tray; Onedesk keeps running;
 *  - it starts with Windows (hidden), so reminders work without opening it;
 *  - reminders are delivered from this process, from a schedule the page sends
 *    and that is saved to disk, so they fire even if the page isn't running. They are shown as
 *    Onedesk's own cards (cards.cjs);
 *  - D opens it while the empty desktop is in front (desktop-key.cjs).
 *
 * Run `npm run desktop` to try it, `npm run desktop:build` for the installer.
 * `npm run desktop -- --dev-url=http://localhost:5174` loads the Vite dev server instead.
 */
const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, net, protocol, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createCards, cardFile } = require('./cards.cjs');
const { createSmall, smallFile } = require('./small.cjs');
const { createDesktopKey } = require('./desktop-key.cjs');
const { setUpShare } = require('./share.cjs');
const { setUpExcelFiles } = require('./excel-files.cjs');
const { setUpBrowserFill } = require('./browser-fill.cjs');
const { setUpMicrosoft } = require('./microsoft.cjs');

const APP_ID = 'app.daybook.planner';
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const devUrl = process.argv.find((a) => a.startsWith('--dev-url='))?.slice('--dev-url='.length);
const startHidden = process.argv.includes('--hidden');
const CHECK_EVERY_MS = 15 * 1000;
const MISSED_LIMIT_MS = 24 * 60 * 60 * 1000; // older than this: shown in the app's tray list, not as a pop-up

// The app is served from app://daybook so IndexedDB, routing and fetch behave as on the web.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // A run from the project folder gets an ID of its own: Windows takes the taskbar icon from the shortcut that carries
  // the ID, and a development run's "Electron" shortcut would give the installed app Electron's icon.
  app.setAppUserModelId(app.isPackaged ? APP_ID : `${APP_ID}.dev`);
}

let win = null;
let browserFill = null;
let tray = null;
let cards = null;
let desktopKey = null;
let small = null;
let drawTray = () => {};
let quitting = false;

const stateFile = () => path.join(app.getPath('userData'), 'desktop-state.json');
/** The looping sounds Windows has for alarms (Alarm, Alarm2 … Call10), and the file each one plays. */
const ALARM_SOUNDS = [['Alarm', 'Alarm', 'Alarm'], ['Call', 'Ringtone', 'Ring']].flatMap(([event, title, file]) =>
  Array.from({ length: 10 }, (_, i) => ({
    id: i ? `${event}${i + 1}` : event,
    title: `${title} ${i + 1}`,
    file: `${file}${String(i + 1).padStart(2, '0')}.wav`,
  })),
);
const alarmSound = (id) => ALARM_SOUNDS.find((s) => s.id === id) || ALARM_SOUNDS[0];

let state = { alerts: [], fired: {}, toldAboutTray: false, autostartSet: false, alarmSound: 'Alarm', cards: [], theme: 'system', desktopKey: true, small: { open: false } };

function loadState() {
  try {
    state = { ...state, ...JSON.parse(fs.readFileSync(stateFile(), 'utf8')) };
  } catch {
    /* first run */
  }
}
function saveState() {
  fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
  fs.writeFileSync(stateFile(), JSON.stringify(state, null, 2));
}

function showWindow() {
  if (!win) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** Opens Onedesk. If its window was closed, the page starts on a new note; a minimised one comes back as it was. */
function openOnedesk() {
  const closed = win && !win.isVisible() && !win.isMinimized();
  showWindow();
  if (closed) win.webContents.send('opened');
}

// What was clicked on the cards waits here until the page listens, so a click is never lost.
let pageReady = false;
const clicks = [];
function flushClicks() {
  if (!pageReady || !win) return;
  for (const [taskId, action] of clicks.splice(0)) win.webContents.send('open-task', taskId, action);
}

/** A button on a reminder card: 'open' shows Onedesk; 'done' and 'snooze' work with its window hidden. */
function onCardAction(taskId, action) {
  if (action === 'open') showWindow();
  else if (!win) createWindow({ hidden: true });
  if (taskId) clicks.push([taskId, action]);
  flushClicks();
}

/** Fires every scheduled alert whose time has come, once. */
function checkAlerts() {
  const now = Date.now();
  let changed = false;
  for (const alert of state.alerts) {
    const at = Date.parse(alert.at);
    const firedKey = `${alert.key}@${alert.at}`;
    if (at > now || state.fired[firedKey]) continue;
    state.fired[firedKey] = new Date(now).toISOString();
    changed = true;
    if (now - at < MISSED_LIMIT_MS) cards.show(alert);
  }
  // Forget fired alerts after a couple of days.
  for (const [k, when] of Object.entries(state.fired)) {
    if (now - Date.parse(when) > 2 * MISSED_LIMIT_MS) {
      delete state.fired[k];
      changed = true;
    }
  }
  if (changed) saveState();
}

function createWindow({ hidden = false } = {}) {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 380,
    minHeight: 500,
    show: false,
    title: 'Onedesk',
    icon: path.join(ROOT, 'build', 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#14161c',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      // Keep sync and the in-app reminder list running while hidden in the tray.
      backgroundThrottling: false,
    },
  });

  win.loadURL(devUrl || 'app://daybook/');
  win.once('ready-to-show', () => {
    if (!hidden) win?.show();
  });
  win.webContents.on('did-navigate', () => {
    pageReady = false;
    browserFill?.pageGone();
  });

  // Links to other sites open in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://') && !(devUrl && url.startsWith(devUrl))) {
      event.preventDefault();
      if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    }
  });

  // A page calling window.close() destroys the window outright; the tray reopens a fresh one.
  win.on('closed', () => {
    win = null;
    pageReady = false;
    browserFill?.pageGone();
  });

  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
    if (!state.toldAboutTray) {
      state.toldAboutTray = true;
      saveState();
      cards.show({ title: 'Onedesk is still running', body: 'Reminders keep coming. Open or quit Onedesk from the tray icon.' });
    }
  });
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(ROOT, 'build', 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip('Onedesk');
  const menu = () =>
    Menu.buildFromTemplate([
      { label: 'Open Onedesk', click: openOnedesk },
      {
        label: 'Small window on top',
        type: 'checkbox',
        checked: small.isOpen(),
        click: (item) => small.set(item.checked),
      },
      { type: 'separator' },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => {
          app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--hidden'] });
          tray.setContextMenu(menu());
        },
      },
      {
        label: 'Open with D on the desktop',
        type: 'checkbox',
        checked: state.desktopKey,
        click: (item) => {
          state.desktopKey = item.checked;
          saveState();
          desktopKey.set(state.desktopKey);
        },
      },
      { type: 'separator' },
      {
        label: 'Quit Onedesk',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]);
  drawTray = () => tray.setContextMenu(menu());
  drawTray();
  tray.on('click', openOnedesk);
}

app.on('second-instance', openOnedesk);
app.on('before-quit', () => {
  quitting = true;
  small?.quit();
});
// Hidden in the tray is not "all windows closed": keep running.
app.on('window-all-closed', (event) => event.preventDefault());

app.whenReady().then(() => {
  loadState();

  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/alarm-sound/')) {
      const { file: wav } = alarmSound(pathname.slice('/alarm-sound/'.length));
      return net.fetch(pathToFileURL(path.join(process.env.SystemRoot || 'C:\\Windows', 'Media', wav)).toString());
    }
    if (pathname.startsWith('/reminder-cards/')) {
      const part = cardFile(pathname.slice('/reminder-cards/'.length), { root: ROOT, dist: DIST });
      return part ? net.fetch(pathToFileURL(part).toString()) : new Response(null, { status: 404 });
    }
    if (pathname.startsWith('/small-window/')) {
      const part = smallFile(pathname.slice('/small-window/'.length));
      return part ? net.fetch(pathToFileURL(part).toString()) : new Response(null, { status: 404 });
    }
    let file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    // Unknown paths get index.html, so client-side routes like /tasks work on reload.
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
    return net.fetch(pathToFileURL(file).toString());
  });

  cards = createCards({
    state,
    save: saveState,
    onAction: onCardAction,
    alarmSound: () => `app://daybook/alarm-sound/${alarmSound(state.alarmSound).id}`,
  });

  small = createSmall({
    state,
    save: saveState,
    onAction: onCardAction,
    onChange: (open) => {
      drawTray();
      win?.webContents.send('small:open', open);
    },
  });
  ipcMain.on('small:update', (event, data) => {
    if (!win || event.sender !== win.webContents || !data || typeof data !== 'object') return;
    small.update(data);
  });
  ipcMain.on('small:set', (event, open) => win && event.sender === win.webContents && small.set(open === true));
  ipcMain.handle('small:is-open', () => small.isOpen());

  ipcMain.on('alerts:schedule', (_event, alerts, shown) => {
    if (!Array.isArray(alerts)) return;
    checkAlerts(); // the page leaves out what is due now, so show that before its list replaces ours
    state.alerts = alerts
      .filter((a) => a && typeof a.key === 'string' && typeof a.at === 'string')
      .map(({ key, at, title, body, taskId, kind, alarm, taskTitle, label, priority }) => ({
        key,
        at,
        title: String(title),
        body: String(body || ''),
        taskId,
        kind,
        alarm: alarm === true,
        taskTitle: taskTitle ? String(taskTitle) : undefined,
        label: label ? String(label) : undefined,
        priority: priority ? String(priority) : undefined,
      }));
    cards.sync({ open: Array.isArray(shown?.open) ? shown.open : [], theme: shown?.theme, alerts: state.alerts });
    saveState();
    checkAlerts();
  });
  // A Documents file opens in its own program. It is written to a temporary folder of its own; older
  // ones are cleared when they can be (a file still open in Excel, say, stays until next time).
  // Programs and scripts are not started this way: save a copy to run one.
  const RUNS = /\.(exe|msi|msp|mst|bat|cmd|com|scr|ps1|psm1|psd1|vbs|vbe|vb|js|jse|ws|wsf|wsh|hta|lnk|pif|cpl|reg|jar|chm|msc|url|appref-ms|application|settingcontent-ms|scf|xll|inf|gadget|diagcab|library-ms|search-ms|appx|appxbundle|msix|msixbundle)$/i;
  ipcMain.handle('files:open', async (_event, name, data) => {
    try {
      const safe = path.basename(name).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'file';
      if (RUNS.test(safe)) return 'Onedesk does not start programs. Save a copy to open it.';
      const root = path.join(app.getPath('temp'), 'Onedesk files');
      for (const old of fs.existsSync(root) ? fs.readdirSync(root) : []) {
        try {
          fs.rmSync(path.join(root, old), { recursive: true, force: true });
        } catch {
          // still open in its program
        }
      }
      const folder = path.join(root, String(Date.now()));
      fs.mkdirSync(folder, { recursive: true });
      const file = path.join(folder, safe);
      fs.writeFileSync(file, Buffer.from(data));
      return await shell.openPath(file);
    } catch (err) {
      return `The file couldn't be opened: ${err.message}`;
    }
  });
  setUpShare({ app, ipcMain, getWindow: () => win, root: ROOT });
  setUpExcelFiles({ app, send: (channel, ...args) => win?.webContents.send(channel, ...args) });
  setUpMicrosoft({ ipcMain, shell });
  browserFill = setUpBrowserFill({
    ipcMain,
    folder: app.getPath('userData'),
    send: (channel, ...args) => win?.webContents.send(channel, ...args),
    show: showWindow,
    addOnFolder: app.isPackaged ? path.join(process.resourcesPath, 'browser-extension') : path.join(ROOT, 'browser-extension'),
    openFolder: (folder) => shell.openPath(folder),
  });
  // The Android app, saved straight into Downloads: no browser and no GitHub page. Resolves with { file } or { error }.
  ipcMain.handle('phone-app:download', () =>
    new Promise((resolve) => {
      if (!win) return resolve({ error: 'Onedesk is not open.' });
      const session = win.webContents.session;
      session.once('will-download', (_event, item) => {
        const file = path.join(app.getPath('downloads'), 'Onedesk-android.apk');
        item.setSavePath(file);
        item.once('done', (_e, state) => {
          if (state === 'completed') {
            shell.showItemInFolder(file);
            resolve({ file });
          } else resolve({ error: state === 'cancelled' ? 'The download was stopped.' : "The download didn't finish. Check the internet connection and try again." });
        });
      });
      win.webContents.downloadURL('https://github.com/shrisudhan04/Daybook/releases/latest/download/Daybook-android.apk');
    })
  );
  ipcMain.handle('alarm:sounds', () => ({
    sounds: ALARM_SOUNDS.map(({ id, title }) => ({ id, title })),
    current: alarmSound(state.alarmSound).id,
  }));
  ipcMain.handle('alarm:set-sound', (_event, id) => {
    state.alarmSound = alarmSound(id).id;
    saveState();
  });
  ipcMain.on('alerts:notify', (_event, n) => cards.show({ title: String(n?.title || 'Onedesk'), body: String(n?.body || '') }));
  ipcMain.on('open-task:ready', () => {
    pageReady = true;
    flushClicks();
  });

  // An installed copy starts with Windows from its first run; the tray menu turns that off.
  if (app.isPackaged && !state.autostartSet) {
    app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
    state.autostartSet = true;
    saveState();
  }

  desktopKey = createDesktopKey({ root: ROOT, packaged: app.isPackaged, onPress: openOnedesk });
  desktopKey.set(state.desktopKey);

  createTray();
  createWindow({ hidden: startHidden });
  cards.restore();
  small.restore();
  checkAlerts();
  setInterval(checkAlerts, CHECK_EVERY_MS);
});
