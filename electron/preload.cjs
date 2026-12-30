// The only bridge between the page and the desktop app. The page sees window.daybookDesktop.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('daybookDesktop', {
  /**
   * Replaces the reminder schedule the tray app delivers from. shown is { open, theme }: the ids of
   * the open tasks (cards of other tasks go away) and the theme setting for the cards.
   */
  scheduleAlerts: (alerts, shown) => ipcRenderer.send('alerts:schedule', alerts, shown),
  /** Shows a notification now (the Settings test button). */
  notify: (notification) => ipcRenderer.send('alerts:notify', notification),
  /** Saves the newest Android app into Downloads and shows it there. Resolves with { file } or { error }. */
  downloadPhoneApp: () => ipcRenderer.invoke('phone-app:download'),
  /** The Windows alarm sounds to choose from, and the one in use. */
  alarmSounds: () => ipcRenderer.invoke('alarm:sounds'),
  setAlarmSound: (id) => ipcRenderer.invoke('alarm:set-sound', id),
  /** Opens a Documents file in the program Windows uses for it. Resolves with an error message, or '' when it opened. */
  openFile: (name, data) => ipcRenderer.invoke('files:open', String(name), data),
  /** Windows' own Share window (electron/share.cjs). Resolve with 'shared', 'closed' or an error message. */
  shareFiles: (files, title) => ipcRenderer.invoke('share:files', files.map((f) => ({ name: String(f.name), data: f.data })), String(title || '')),
  shareText: (text, title) => ipcRenderer.invoke('share:text', String(text), String(title || '')),
  /** Excel files linked to tables: chosen once in the Open dialog, then read, watched and written. */
  excel: {
    pick: () => ipcRenderer.invoke('excel:pick'),
    stat: (file) => ipcRenderer.invoke('excel:stat', String(file)),
    read: (file) => ipcRenderer.invoke('excel:read', String(file)),
    write: (file, bytes, mtime) => ipcRenderer.invoke('excel:write', String(file), bytes, String(mtime)),
    backups: (file) => ipcRenderer.invoke('excel:backups', String(file)),
    /** Opens the linked file in Excel: a path on this PC or an https address. Resolves with an error message, or ''. */
    open: (where) => ipcRenderer.invoke('excel:open', String(where)),
    /** Shows the file in File Explorer. Resolves with an error message, or ''. */
    reveal: (where) => ipcRenderer.invoke('excel:reveal', String(where)),
    /** Asks where a file is on this PC (Open dialog); resolves with its path or null. */
    locate: (name) => ipcRenderer.invoke('excel:locate', String(name || '')),
    exists: (where) => ipcRenderer.invoke('excel:exists', String(where)),
    webLink: (where) => ipcRenderer.invoke('excel:webLink', String(where)),
    watch: (files) => ipcRenderer.invoke('excel:watch', files.map(String)),
    onChanged(callback) {
      const handler = (_event, file) => callback(file);
      ipcRenderer.on('excel:changed', handler);
      return () => ipcRenderer.removeListener('excel:changed', handler);
    },
  },
  /** Microsoft sign-in for Excel files online (electron/microsoft.cjs): resolve with tokens, or { error }. */
  microsoft: {
    signIn: (clientId, scope) => ipcRenderer.invoke('ms:sign-in', String(clientId), String(scope)),
    refresh: (clientId, scope, token) => ipcRenderer.invoke('ms:refresh', String(clientId), String(scope), String(token)),
  },
  /** The Onedesk Fill browser add-on: pairing, and the logins it asks for (electron/browser-fill.cjs). */
  fill: {
    newCode: () => ipcRenderer.invoke('fill:new-code'),
    info: () => ipcRenderer.invoke('fill:info'),
    unpairAll: () => ipcRenderer.invoke('fill:unpair-all'),
    showAddOn: () => ipcRenderer.invoke('fill:show-add-on'),
    show: () => ipcRenderer.send('fill:show'),
    reply: (id, out) => ipcRenderer.send('fill:reply', id, out),
    /** callback(id, url, waitMs) for each request; also tells Onedesk the page is listening. */
    onRequest(callback) {
      const handler = (_event, id, url, waitMs) => callback(id, url, waitMs);
      ipcRenderer.on('fill:request', handler);
      ipcRenderer.send('fill:ready');
      return () => ipcRenderer.removeListener('fill:request', handler);
    },
    onPaired(callback) {
      const handler = () => callback();
      ipcRenderer.on('fill:paired', handler);
      return () => ipcRenderer.removeListener('fill:paired', handler);
    },
  },
  /** The small window on top of other programs (electron/small.cjs): what it shows, and whether it is open. */
  small: {
    update: (data) => ipcRenderer.send('small:update', data),
    set: (open) => ipcRenderer.send('small:set', open === true),
    isOpen: () => ipcRenderer.invoke('small:is-open'),
    onChange(callback) {
      const handler = (_event, open) => callback(open);
      ipcRenderer.on('small:open', handler);
      return () => ipcRenderer.removeListener('small:open', handler);
    },
  },
  /** Calls back when Onedesk is opened from the tray, the desktop or its icon after its window was closed. */
  onOpened(callback) {
    const handler = () => callback();
    ipcRenderer.on('opened', handler);
    return () => ipcRenderer.removeListener('opened', handler);
  },
  /** Calls back with (task id, 'open' | 'done' | 'snooze') when a button on a reminder card is clicked. */
  onOpenTask(callback) {
    const handler = (_event, taskId, action) => callback(taskId, action);
    ipcRenderer.on('open-task', handler);
    ipcRenderer.send('open-task:ready');
    return () => ipcRenderer.removeListener('open-task', handler);
  },
});
