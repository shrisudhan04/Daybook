/**
 * Daybook for Windows. Wraps the same web app, and adds what a browser tab can't:
 *  - closing the window hides it to the tray; Daybook keeps running;
 *  - it starts with Windows (hidden), so reminders work without opening it;
 *  - reminders are delivered from this process, from a schedule the page sends
 *    and that is saved to disk, so they fire even if the page isn't running.
 *
 * Run `npm run desktop` to try it, `npm run desktop:build` for the installer.
 * `npm run desktop -- --dev-url=http://localhost:5174` loads the Vite dev server instead.
 */
const { app, BrowserWindow, Menu, Notification, Tray, ipcMain, nativeImage, net, protocol, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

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
  app.setAppUserModelId(APP_ID);
}

let win = null;
let tray = null;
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

let state = { alerts: [], fired: {}, toldAboutTray: false, autostartSet: false, alarmSound: 'Alarm' };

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

function openTask(taskId) {
  showWindow();
  const send = () => win.webContents.send('open-task', taskId);
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
}

// Windows drops click handlers of notifications that get garbage-collected, so keep them.
const live = new Set();
const xml = (s) =>
  String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

/**
 * A reminder set to ring as an alarm: a Windows alarm toast, which stays on screen and loops the
 * alarm sound until it is dismissed or snoozed (Windows' own snooze).
 */
function alarmToast({ title, taskTitle, body }) {
  const icon = path.join(ROOT, 'build', 'icon.png');
  return `<toast scenario="alarm" activationType="foreground" launch="open">
  <visual>
    <binding template="ToastGeneric">
      <text>${xml(taskTitle || title)}</text>
      <text>${xml(body)}</text>
      <text placement="attribution">Daybook alarm</text>
      <image placement="appLogoOverride" hint-crop="circle" src="${xml(icon)}"/>
    </binding>
  </visual>
  <audio src="ms-winsoundevent:Notification.Looping.${alarmSound(state.alarmSound).id}" loop="true"/>
  <actions>
    <action activationType="system" arguments="snooze" content=""/>
    <action activationType="system" arguments="dismiss" content=""/>
  </actions>
</toast>`;
}

function notify({ title, body, taskId, alarm, taskTitle }) {
  if (!Notification.isSupported()) return;
  const n =
    alarm && process.platform === 'win32'
      ? new Notification({ toastXml: alarmToast({ title, taskTitle, body }) })
      : new Notification({ title, body, icon: path.join(ROOT, 'build', 'icon.png') });
  live.add(n);
  n.on('click', () => (taskId ? openTask(taskId) : showWindow()));
  n.on('close', () => live.delete(n));
  n.show();
  setTimeout(() => live.delete(n), 10 * 60 * 1000);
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
    if (now - at < MISSED_LIMIT_MS) notify(alert);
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

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 380,
    minHeight: 500,
    show: false,
    title: 'Daybook',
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
    if (!startHidden) win.show();
  });

  // Links to other sites open in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('app://') && !(devUrl && url.startsWith(devUrl))) {
      event.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });

  // A page calling window.close() destroys the window outright; the tray reopens a fresh one.
  win.on('closed', () => {
    win = null;
  });

  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
    if (!state.toldAboutTray) {
      state.toldAboutTray = true;
      saveState();
      notify({ title: 'Daybook is still running', body: 'Reminders keep coming. Open or quit Daybook from the tray icon.' });
    }
  });
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(ROOT, 'build', 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip('Daybook');
  const menu = () =>
    Menu.buildFromTemplate([
      { label: 'Open Daybook', click: showWindow },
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
      { type: 'separator' },
      {
        label: 'Quit Daybook',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]);
  tray.setContextMenu(menu());
  tray.on('click', showWindow);
}

app.on('second-instance', showWindow);
app.on('before-quit', () => {
  quitting = true;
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
    let file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    // Unknown paths get index.html, so client-side routes like /tasks work on reload.
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
    return net.fetch(pathToFileURL(file).toString());
  });

  ipcMain.on('alerts:schedule', (_event, alerts) => {
    if (!Array.isArray(alerts)) return;
    state.alerts = alerts
      .filter((a) => a && typeof a.key === 'string' && typeof a.at === 'string')
      .map(({ key, at, title, body, taskId, kind, alarm, taskTitle }) => ({
        key,
        at,
        title: String(title),
        body: String(body || ''),
        taskId,
        kind,
        alarm: alarm === true,
        taskTitle: taskTitle ? String(taskTitle) : undefined,
      }));
    saveState();
    checkAlerts();
  });
  ipcMain.handle('alarm:sounds', () => ({
    sounds: ALARM_SOUNDS.map(({ id, title }) => ({ id, title })),
    current: alarmSound(state.alarmSound).id,
  }));
  ipcMain.handle('alarm:set-sound', (_event, id) => {
    state.alarmSound = alarmSound(id).id;
    saveState();
  });
  ipcMain.on('alerts:notify', (_event, n) => notify({ title: String(n?.title || 'Daybook'), body: String(n?.body || '') }));

  // An installed copy starts with Windows from its first run; the tray menu turns that off.
  if (app.isPackaged && !state.autostartSet) {
    app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });
    state.autostartSet = true;
    saveState();
  }

  createTray();
  createWindow();
  checkAlerts();
  setInterval(checkAlerts, CHECK_EVERY_MS);
});
