import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

import pkg from './package.json' with { type: 'json' };

/**
 * kuromoji gunzips its dictionary itself. Vite's static server marks .gz files as
 * Content-Encoding: gzip, so the browser unzips them first and kuromoji then fails.
 * Serve them as plain bytes, like GitHub Pages does.
 */
function rawKuromojiDict(): Plugin {
  const serve = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const m = req.url?.match(/^\/o-o\/kuromoji\/([\w.]+\.dat\.gz)(\?.*)?$/);
    if (!m) return next();
    const file = path.resolve('public/kuromoji', m[1]);
    if (!fs.existsSync(file)) return next();
    res.setHeader('Content-Type', 'application/gzip');
    fs.createReadStream(file).pipe(res);
  };
  return {
    name: 'raw-kuromoji-dict',
    configureServer: (server) => void server.middlewares.use(serve),
    configurePreviewServer: (server) => void server.middlewares.use(serve),
  };
}

export default defineConfig({
  base: '/o-o/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    rawKuromojiDict(),
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/apple-touch-icon.png', 'icons/favicon.png'],
      manifest: {
        name: 'o-o',
        short_name: 'o-o',
        description: 'Offline music player',
        start_url: '/o-o/',
        scope: '/o-o/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0b0b0d',
        theme_color: '#0b0b0d',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: '/o-o/index.html',
        // The Japanese pronunciation dictionary (~12 MB) isn't precached; it's fetched the
        // first time Japanese lyrics are shown and kept here for offline use.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/o-o/kuromoji/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'kuromoji-dict',
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // 京华老宋体 pieces for the Paper look (fetched on demand, then kept for offline)
            urlPattern: ({ url }) => url.pathname.startsWith('/o-o/fonts/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'kinghwa-font',
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
  },
});
