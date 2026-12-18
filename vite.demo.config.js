// The Onedesk demo for the user manual (demo/): the app with no cloud and made-up data, served at /demo/ on the
// manual's site. `npm run demo:build` writes it into manual/public/demo, which is not committed.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  root: fileURLToPath(new URL('./demo', import.meta.url)),
  base: '/demo/',
  // No .env here, so the demo never reaches the cloud.
  envDir: fileURLToPath(new URL('./demo', import.meta.url)),
  publicDir: fileURLToPath(new URL('./public', import.meta.url)),
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: {
    outDir: fileURLToPath(new URL('./manual/public/demo', import.meta.url)),
    emptyOutDir: true,
  },
});
