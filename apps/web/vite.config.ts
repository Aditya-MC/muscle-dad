/// <reference types="vitest/config" />
import { realpathSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// Windows: a lowercase drive letter in the cwd ("d:\") makes Node load React twice
// ("d:\..." and "D:\..." are different module ids). Normalise to the real casing.
if (process.platform === 'win32') process.chdir(realpathSync.native(process.cwd()));

// Dark-first brand colour (manifest theme/background, splash).
const BRAND_BG = '#0a0b0d';

/**
 * Preloads the sign-in chunk in parallel with the entry bundle: for new visitors it's the LCP
 * screen and would otherwise wait for the entry to download and run first. Signed-in users get
 * it from the SW precache anyway.
 */
function preloadAuthChunk(): Plugin {
  return {
    name: 'md-preload-auth-chunk',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const chunk = Object.values(ctx.bundle ?? {}).find(
          (c) => c.type === 'chunk' && c.facadeModuleId?.includes('features/auth/AuthPages'),
        );
        if (!chunk) return [];
        return [
          {
            tag: 'link',
            attrs: { rel: 'modulepreload', crossorigin: true, href: `/${chunk.fileName}` },
            injectTo: 'head',
          },
        ];
      },
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    preloadAuthChunk(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/sw',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      manifestFilename: 'manifest.webmanifest',
      includeAssets: ['icons/*.png', 'icons/icon.svg'],
      manifest: {
        id: '/',
        name: 'Muscle Dad',
        short_name: 'Muscle Dad',
        description:
          'Plan which muscles you train each weekday, log what you did, and see what you keep missing.',
        start_url: '/?source=pwa',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: BRAND_BG,
        background_color: BRAND_BG,
        lang: 'en',
        categories: ['health', 'fitness'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
        shortcuts: [
          {
            name: 'Log today',
            short_name: 'Today',
            url: '/today',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Insights',
            short_name: 'Insights',
            url: '/insights',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      injectManifest: {
        // App shell + Latin font subsets. Splash screens and other subsets are cached on use.
        globPatterns: [
          '**/*.{js,css,html,svg,webmanifest}',
          'icons/*.png',
          '**/*-latin-[0-9]*.woff2',
        ],
        globIgnores: ['splash/**', '**/*.map'],
      },
      devOptions: { enabled: false, type: 'module' },
    }),
  ],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } },
  },
  preview: {
    port: 4173,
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
