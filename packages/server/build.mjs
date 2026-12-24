import { build } from 'esbuild';

await build({
  entryPoints: { server: 'src/index.ts', lib: 'src/server.ts' },
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outdir: 'dist',
  outExtension: { '.js': '.cjs' },
  logLevel: 'info',
});
