import { defineConfig } from 'vite';

const target = `http://localhost:${process.env.PORT ?? 8080}`;

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api': target,
      '/ws': { target, ws: true },
    },
  },
  worker: { format: 'es' },
  build: { outDir: 'dist', chunkSizeWarningLimit: 900 },
});
