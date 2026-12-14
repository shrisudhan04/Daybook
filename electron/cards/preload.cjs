// The only bridge between the reminder cards and the desktop app.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cards', {
  onState: (callback) => ipcRenderer.on('cards:state', (_event, state) => callback(state)),
  onChime: (callback) => ipcRenderer.on('cards:chime', () => callback()),
  /** action: 'done' | 'snooze' | 'open' | 'close' */
  act: (key, action) => ipcRenderer.send('cards:act', key, action),
  /** How tall the cards are, so the window fits them. */
  size: (height) => ipcRenderer.send('cards:size', height),
  ready: () => ipcRenderer.send('cards:ready'),
});
