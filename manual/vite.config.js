import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

// The manual describes the Onedesk version in the repo it sits in. A build in the repo keeps a copy of
// that version in generated/app.json; a build of this folder alone (as on Vercel) reads the copy.
const appPackage = new URL('../package.json', import.meta.url);
const copy = new URL('./src/content/generated/app.json', import.meta.url);
let version;
if (existsSync(appPackage)) {
  version = JSON.parse(readFileSync(appPackage, 'utf8')).version;
  const saved = existsSync(copy) ? JSON.parse(readFileSync(copy, 'utf8')).version : null;
  if (saved !== version) writeFileSync(copy, JSON.stringify({ version }, null, 2) + '\n');
} else {
  version = JSON.parse(readFileSync(copy, 'utf8')).version;
}

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
