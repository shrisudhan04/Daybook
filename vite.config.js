
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  plugins: [react()],

  // The app's version, shown in Settings and compared with the newest release.
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },

  server: {
    port: 5174,
    host: '0.0.0.0',
  },

  preview: {
    port: 5174,
  },

  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },

  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
