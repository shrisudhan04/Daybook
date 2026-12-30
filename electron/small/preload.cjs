// The only bridge between the small window and the desktop app.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('small', {
  onData: (callback) => ipcRenderer.on('small:data', (_event, data) => callback(data)),
  /** action: 'done' | 'open' | 'close' */
  act: (taskId, action) => ipcRenderer.send('small:act', taskId, action),
  ready: () => ipcRenderer.send('small:ready'),
});
