import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const currentDir = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(currentDir, 'src/frontend');

/**
 * Vite configuration for PRD Lenses Forge Custom UI.
 * `base: './'` is required so bundled assets resolve cleanly inside Forge's
 * sandboxed static resource iframe.
 * Multiple HTML entry points (`global.html`, `launcher.html`, `index.html`)
 * share common chunks while allowing each Forge module to load its tailored UI.
 */
export default defineConfig({
  plugins: [react()],
  root: 'src/frontend',
  base: './',
  build: {
    outDir: '../../build/frontend',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        index: resolve(frontendRoot, 'index.html'),
        global: resolve(frontendRoot, 'global.html'),
        launcher: resolve(frontendRoot, 'launcher.html'),
      },
    },
  },
});
