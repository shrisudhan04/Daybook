/**
 * The small window: today's tasks and the next reminder in a corner of the screen, on top of other programs. The page
 * (src/hooks/useSmallWindow.js) sends what it shows; ticks and clicks go back the way a reminder card's do.
 */
const { BrowserWindow, ipcMain, nativeTheme, screen } = require('electron');
const path = require('node:path');

const PAGE = path.join(__dirname, 'small');
const FILES = ['index.html', 'small.css', 'small.js'];
const SIZE = { width: 300, height: 340 };
const MIN = { width: 230, height: 150 };
const GAP = 16;

/**
 * state.small ({ open, bounds }) is saved with the rest of the desktop state (save()). onAction(taskId, action) gets
 * 'done' and 'open'; onChange(open) is told when the window opens or closes.
 */
function createSmall({ state, save, onAction, onChange }) {
  let win = null;
  let ready = false;
  let data = null;
  let quitting = false;
  let saving = null;

  const theme = () => (state.theme === 'dark' || (state.theme !== 'light' && nativeTheme.shouldUseDarkColors) ? 'dark' : 'light');
  const send = () => ready && win && win.webContents.send('small:data', { ...data, theme: theme() });

  /** Where it was left, or the top right corner when that place isn't on any screen now. */
  function place() {
    const b = state.small?.bounds;
    if (b && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(b[k]))) {
      const seen = screen.getAllDisplays().some(({ workArea: a }) => b.x + b.width > a.x + 60 && b.x < a.x + a.width - 60 && b.y >= a.y - 8 && b.y < a.y + a.height - 40);
      if (seen) return b;
    }
    const a = screen.getPrimaryDisplay().workArea;
    return { ...SIZE, x: a.x + a.width - SIZE.width - GAP, y: a.y + GAP };
  }

  function open() {
    if (win) {
      win.showInactive();
      return;
    }
    ready = false;
    win = new BrowserWindow({
      ...place(),
      minWidth: MIN.width,
      minHeight: MIN.height,
      show: false,
      frame: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      title: 'Onedesk today',
      backgroundColor: theme() === 'dark' ? '#141a2a' : '#ffffff',
      webPreferences: { preload: path.join(PAGE, 'preload.cjs'), contextIsolation: true, sandbox: true },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('render-process-gone', () => win?.destroy());
    win.once('ready-to-show', () => win?.showInactive()); // the keyboard stays with what you are doing
    // Only what you do yourself is kept. Opening it on a scaled screen rounds its size, so a move keeps the size it had.
    const keep = (moved) => {
      clearTimeout(saving);
      saving = setTimeout(() => {
        if (!win) return;
        const { x, y, width, height } = win.getBounds();
        const { width: w, height: h } = (moved && state.small?.bounds) || (moved ? SIZE : { width, height });
        state.small = { ...state.small, bounds: { x, y, width: w, height: h } };
        save();
      }, 400);
    };
    win.on('moved', () => keep(true));
    win.on('resized', () => keep(false));
    win.on('closed', () => {
      win = null;
      ready = false;
      if (!quitting) remember(false);
    });
    win.loadURL('app://daybook/small-window/index.html');
  }

  function remember(isOpen) {
    if (!!state.small?.open === isOpen) return;
    state.small = { ...state.small, open: isOpen };
    save();
    onChange(isOpen);
  }

  function set(isOpen) {
    if (isOpen) open();
    else win?.close();
    remember(isOpen);
  }

  const fromSmall = (event) => win && event.sender === win.webContents;
  ipcMain.on('small:ready', (event) => {
    if (!fromSmall(event)) return;
    ready = true;
    send();
  });
  ipcMain.on('small:act', (event, taskId, action) => {
    if (!fromSmall(event)) return;
    if (action === 'close') set(false);
    else if (['done', 'open'].includes(action)) onAction(typeof taskId === 'string' ? taskId : null, action);
  });
  nativeTheme.on('updated', send);

  return {
    set,
    isOpen: () => !!state.small?.open,
    /** Brings it back when it was open as Onedesk closed. */
    restore: () => state.small?.open && open(),
    /** What it shows, from the page. */
    update(next) {
      data = next;
      if (['system', 'light', 'dark'].includes(next?.theme)) state.theme = next.theme;
      send();
    },
    quit() {
      quitting = true;
    },
  };
}

/** The file behind app://daybook/small-window/<name>, or null. */
const smallFile = (name) => (FILES.includes(name) ? path.join(PAGE, name) : null);

module.exports = { createSmall, smallFile };
