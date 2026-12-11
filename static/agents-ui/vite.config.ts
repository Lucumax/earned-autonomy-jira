import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// Relative asset paths (base './') so the build works as a Forge static resource.
// The engine is imported by relative path from ../../src/engine (it has no node imports).
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: '127.0.0.1', port: 8790, strictPort: true, fs: { allow: [repoRoot] } },
  preview: { host: '127.0.0.1', port: 8790, strictPort: true },
  build: { outDir: 'build', emptyOutDir: true, target: 'es2022', sourcemap: false },
});
