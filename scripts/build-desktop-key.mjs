/** Builds build/desktop-key.exe from electron/desktop-key.cs with the C# compiler that comes with Windows. */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const csc = path.join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
execFileSync(
  csc,
  ['/nologo', '/target:winexe', '/optimize', '/warnaserror', `/out:${path.join(root, 'build', 'desktop-key.exe')}`, path.join(root, 'electron', 'desktop-key.cs')],
  { stdio: 'inherit' },
);
