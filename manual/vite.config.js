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

// The Onedesk demo (public/demo, made by `npm run demo:build` in the app) is a single-page app of its own: in the
// dev server and the preview, its addresses go to its index.html, as vercel.json does on Vercel.
const demoPages = {
  name: 'demo-pages',
  configureServer(server) {
    server.middlewares.use(toDemo);
  },
  configurePreviewServer(server) {
    server.middlewares.use(toDemo);
  },
};
function toDemo(req, _res, next) {
  const path = req.url.split('?')[0];
  if (path.startsWith('/demo/') && !path.startsWith('/demo/assets/') && !/\.[a-z0-9]+$/i.test(path)) req.url = '/demo/index.html';
  next();
}

export default defineConfig({
  plugins: [react(), demoPages],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
});
