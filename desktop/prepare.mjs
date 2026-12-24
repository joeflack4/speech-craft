// Copies the built server bundle and client into desktop/build so the app is self-contained.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
rmSync(here('./build'), { recursive: true, force: true });
mkdirSync(here('./build'), { recursive: true });
cpSync(here('../packages/server/dist/lib.cjs'), here('./build/server.cjs'));
cpSync(here('../packages/client/dist'), here('./build/client'), { recursive: true });
