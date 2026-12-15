/**
 * Onedesk's own reminder cards: a small window in the corner of the screen, in the app's fonts and
 * theme, instead of Windows' notifications. A task's card stays until it is dealt with, also after a
 * restart. It never takes the keyboard away from what you are doing.
 */
const { BrowserWindow, ipcMain, nativeTheme, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const WIDTH = 400;
const RING_FOR_MS = 10 * 60 * 1000;
const NOTE_FOR_MS = 12 * 1000; // a message that isn't about a task goes away by itself
const KEEP_MS = 24 * 60 * 60 * 1000;
const PAGE = path.join(__dirname, 'cards');
const FILES = ['index.html', 'cards.css', 'cards.js'];

/**
 * state.cards and state.theme are saved with the rest of the desktop state (save()).
 * onAction(taskId, action) gets 'done', 'snooze' and 'open'; alarmSound() is the address of the chosen sound.
 */
function createCards({ state, save, onAction, alarmSound }) {
  let win = null;
  let ready = false;
  let chime = false;
  let ringTimer = null;
  const ringUntil = new Map(); // card key -> when its sound stops; not saved, so a restart is silent

  const theme = () => (state.theme === 'dark' || (state.theme !== 'light' && nativeTheme.shouldUseDarkColors) ? 'dark' : 'light');

  function place(height) {
    if (!win) return;
    if (!height) {
      win.hide();
      return;
    }
    const area = screen.getPrimaryDisplay().workArea;
    const width = Math.min(WIDTH, area.width);
    const h = Math.min(height, area.height);
    win.setBounds({ x: area.x + area.width - width, y: area.y + area.height - h, width, height: h });
    if (!win.isVisible()) win.showInactive();
  }

  function send() {
    if (!ready || !win) return;
    const now = Date.now();
    const ends = state.cards.map((c) => ringUntil.get(c.key) || 0).filter((t) => t > now);
    clearTimeout(ringTimer);
    if (ends.length) ringTimer = setTimeout(send, Math.min(...ends) - now + 50);
    win.webContents.send('cards:state', { cards: state.cards, theme: theme(), sound: ends.length ? alarmSound() : null });
    if (chime && !ends.length) win.webContents.send('cards:chime');
    chime = false;
  }

  function update() {
    save();
    if (win) {
      send();
      return;
    }
    if (!state.cards.length) return;
    ready = false;
    win = new BrowserWindow({
      width: WIDTH,
      height: 200,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      title: 'Onedesk reminders',
      webPreferences: {
        preload: path.join(PAGE, 'preload.cjs'),
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required',
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('render-process-gone', () => win?.destroy());
    win.on('closed', () => {
      win = null;
      ready = false;
    });
    win.loadURL('app://daybook/reminder-cards/index.html');
  }

  function remove(test) {
    const left = state.cards.filter((c) => !test(c));
    if (left.length === state.cards.length) return;
    for (const c of state.cards) if (test(c)) ringUntil.delete(c.key);
    state.cards = left;
    update();
  }

  function show({ key, at, title, taskTitle, body, taskId, kind, label, priority, alarm }) {
    const card = {
      key: key || `note:${Date.now()}`,
      at: at || new Date().toISOString(),
      title: taskTitle || title,
      body,
      taskId,
      kind,
      label,
      priority,
      alarm: alarm === true,
    };
    // A repeating reminder has a key for each day; only its latest card stays.
    const same = (c) => c.key === card.key || (taskId && c.taskId === taskId && c.kind === kind);
    for (const c of state.cards) if (same(c)) ringUntil.delete(c.key);
    state.cards = [...state.cards.filter((c) => !same(c)), card];
    if (card.alarm) ringUntil.set(card.key, Date.now() + RING_FOR_MS);
    else chime = true;
    if (!taskId) setTimeout(() => remove((c) => c === card || c.key === card.key), NOTE_FOR_MS);
    update();
  }

  const fromCards = (event) => win && event.sender === win.webContents;
  ipcMain.on('cards:ready', (event) => {
    if (!fromCards(event)) return;
    ready = true;
    send();
  });
  ipcMain.on('cards:size', (event, height) => {
    if (fromCards(event)) place(Math.max(0, Math.round(Number(height)) || 0));
  });
  ipcMain.on('cards:act', (event, key, action) => {
    if (!fromCards(event)) return;
    const card = state.cards.find((c) => c.key === key);
    if (!card) return;
    remove((c) => c.key === key);
    if (['done', 'snooze', 'open'].includes(action)) onAction(card.taskId, action);
  });
  nativeTheme.on('updated', send);
  screen.on('display-metrics-changed', send);

  return {
    show,
    /** Brings back the cards that were still there when Onedesk closed. */
    restore() {
      state.cards = (Array.isArray(state.cards) ? state.cards : []).filter((c) => c?.taskId && Date.now() - Date.parse(c.at) < KEEP_MS);
      update();
    },
    /** Takes away the cards of tasks that are done, deleted or snoozed in the app, and follows its theme. */
    sync({ open, theme: chosen, alerts }) {
      if (['system', 'light', 'dark'].includes(chosen)) state.theme = chosen;
      const still = new Set(open);
      remove((c) => c.taskId && (!still.has(c.taskId) || alerts.some((a) => a.key === c.key && a.at !== c.at)));
      send();
    },
  };
}

/** The file behind app://daybook/reminder-cards/<name>, or null. */
function cardFile(name, { root, dist }) {
  if (FILES.includes(name)) return path.join(PAGE, name);
  if (name === 'icon.png') return path.join(root, 'build', 'icon.png');
  if (name === 'chime.wav') return path.join(process.env.SystemRoot || 'C:\\Windows', 'Media', 'Windows Notify System Generic.wav');
  const font = /^font\/(onest|fraunces)-(latin|latin-ext)$/.exec(name);
  if (!font) return null;
  // Vite adds a hash to the app's font files.
  const assets = path.join(dist, 'assets');
  const start = `${font[1]}-${font[2]}-wght-normal-`;
  const file = fs.existsSync(assets) && fs.readdirSync(assets).find((f) => f.startsWith(start) && f.endsWith('.woff2'));
  return file ? path.join(assets, file) : null;
}

module.exports = { createCards, cardFile };
