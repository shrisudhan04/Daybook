/**
 * Builds the small Windows helpers with the C# compiler that comes with Windows:
 * build/desktop-key.exe (electron/desktop-key.cs) and build/share-file.exe (electron/share-file.cs).
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.env.SystemRoot || 'C:\\Windows';
const framework = path.join(windows, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const csc = path.join(framework, 'csc.exe');
const build = (name, references = []) =>
  execFileSync(
    csc,
    [
      '/nologo',
      '/target:winexe',
      '/optimize',
      '/warnaserror',
      `/out:${path.join(root, 'build', `${name}.exe`)}`,
      ...references.map((file) => `/r:${file}`),
      path.join(root, 'electron', `${name}.cs`),
    ],
    { stdio: 'inherit' },
  );

build('desktop-key');
// Windows' own Share window is a Windows Runtime part: its descriptions come with Windows too.
const metadata = path.join(windows, 'System32', 'WinMetadata');
build('share-file', [
  path.join(metadata, 'Windows.ApplicationModel.winmd'),
  path.join(metadata, 'Windows.Foundation.winmd'),
  path.join(metadata, 'Windows.Storage.winmd'),
  path.join(framework, 'System.Runtime.dll'),
  path.join(framework, 'System.Runtime.InteropServices.WindowsRuntime.dll'),
  'System.Windows.Forms.dll',
  'System.Drawing.dll',
]);
