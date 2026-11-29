import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import { defineConfig, type Plugin } from 'vite';
import preset from '../../packages/ui/tailwind-preset.js';

const here = dirname(fileURLToPath(import.meta.url));
// Absolute, forward-slash globs: builds may run from the repo root or from this folder.
const abs = (p: string): string => resolve(here, p).split('\\').join('/');

/**
 * Production Content-Security-Policy (dev needs inline scripts for hot reload).
 * Hosts should also send it as an HTTP header, plus frame-ancestors, which a meta tag cannot set.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
const securityHeaders = (): Plugin => ({
  name: 'nova-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />`),
});

export default defineConfig({
  plugins: [react(), securityHeaders()],
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          presets: [preset],
          content: [abs('index.html'), abs('src/**/*.{ts,tsx}'), abs('../../packages/ui/src/**/*.{ts,tsx}')],
        }),
      ],
    },
  },
  server: { port: 5173 },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
