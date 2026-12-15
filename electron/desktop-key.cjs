const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

/** Runs desktop-key.exe (desktop-key.cs): calls `onPress` when D is pressed on the empty desktop. */
function createDesktopKey({ root, packaged, onPress }) {
  const exe = packaged ? path.join(process.resourcesPath, 'desktop-key.exe') : path.join(root, 'build', 'desktop-key.exe');
  let child = null;
  return {
    set(on) {
      if (!on) {
        child?.stdin.end(); // it stops by itself
        child = null;
        return;
      }
      if (child || process.platform !== 'win32' || !fs.existsSync(exe)) return;
      const started = spawn(exe, [String(process.pid)], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
      child = started;
      started.stdout.on('data', () => child === started && onPress());
      started.stdin.on('error', () => {});
      const gone = () => {
        if (child === started) child = null;
      };
      started.on('error', gone); // Onedesk works without it
      started.on('exit', gone);
    },
  };
}

module.exports = { createDesktopKey };
