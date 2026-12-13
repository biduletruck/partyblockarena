import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@blockparty/game-core': fileURLToPath(
        new URL('../../packages/game-core/src/index.ts', import.meta.url),
      ),
      '@blockparty/protocol': fileURLToPath(
        new URL('../../packages/protocol/src/index.ts', import.meta.url),
      ),
    },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    watch: {
      // The Capacitor/Gradle tree is huge and changes constantly (and its
      // rescan can crash the watcher on Windows); Vite never serves it.
      ignored: ['**/android/**', '**/dist/**'],
    },
  },
  build: {
    target: 'es2020',
    sourcemap: true,
    chunkSizeWarningLimit: 2000,
  },
});
