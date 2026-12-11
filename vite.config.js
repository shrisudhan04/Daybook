
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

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
