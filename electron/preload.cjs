// The only bridge between the page and the desktop app. The page sees window.daybookDesktop.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('daybookDesktop', {
  /** Replaces the reminder schedule the tray app delivers from. */
  scheduleAlerts: (alerts) => ipcRenderer.send('alerts:schedule', alerts),
  /** Shows a notification now (the Settings test button). */
  notify: (notification) => ipcRenderer.send('alerts:notify', notification),
  /** Calls back with a task id when a notification is clicked. */
  onOpenTask(callback) {
    const handler = (_event, taskId) => callback(taskId);
    ipcRenderer.on('open-task', handler);
    return () => ipcRenderer.removeListener('open-task', handler);
  },
});
