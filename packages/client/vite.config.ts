import { defineConfig } from 'vite';

const target = `http://127.0.0.1:${process.env.PORT ?? 8080}`;

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      // Not the shorthand, which changes the Host: the server takes only its own page for the host's.
      '/api': { target },
      '/ws': { target, ws: true },
      '/online': { target, ws: true },
    },
  },
  resolve: { tsconfigPaths: true },
  worker: { format: 'es' },
  build: { outDir: 'dist', chunkSizeWarningLimit: 900 },
});
