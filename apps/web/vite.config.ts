/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { realpathSync } from 'node:fs';

// Windows: a lowercase drive letter in the cwd ("d:\") makes Node load React twice
// ("d:\..." and "D:\..." are different module ids). Normalise to the real casing.
if (process.platform === 'win32') process.chdir(realpathSync.native(process.cwd()));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } },
  },
  resolve: { dedupe: ['react', 'react-dom'] },
  build: { target: 'es2022', sourcemap: true },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
});
