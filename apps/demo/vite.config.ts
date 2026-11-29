import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import { defineConfig } from 'vite';
import preset from '../../packages/ui/tailwind-preset.js';

const here = dirname(fileURLToPath(import.meta.url));
// Absolute, forward-slash globs: builds may run from the repo root or from this folder.
const abs = (p: string): string => resolve(here, p).split('\\').join('/');

export default defineConfig({
  plugins: [react()],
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
