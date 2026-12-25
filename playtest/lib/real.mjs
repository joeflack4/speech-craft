// A real run: the desktop app, in view, with the mouse moved by Windows itself. It takes over the computer while it runs.
import { _electron } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RealInput } from './input.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');

export async function openDesktop(data, out, { window, fullscreen = false, oldCapture = false }) {
  fs.writeFileSync(path.join(data, 'window.json'), JSON.stringify({ fullscreen, maximized: false, bounds: window ?? null, placed: 2 }));
  const app = await _electron.launch({
    args: [path.join(root, 'desktop'), `--user-data-dir=${data}`],
    cwd: root,
    // Pip's offline rules only: set and empty, so that no .env file fills them in.
    env: { ...process.env, AGENT: '', EFFECTS_DECIDERS: 'rules', EFFECTS_REPLIES: 'templates', TYPESAFE_API_KEY: '', HF_TOKEN: '' },
    recordVideo: { dir: out, size: { width: 1280, height: 720 } },
  });
  await app.context().addInitScript({ path: path.join(here, 'page-hooks.js') });
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  await new Promise((r) => setTimeout(r, 1200));
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); w.focus(); w.moveTop(); });
  await page.evaluate(fs.readFileSync(path.join(here, 'page-hooks.js'), 'utf8'));
  if (oldCapture) {
    await page.evaluate(() => {
      const real = Element.prototype.requestPointerLock;
      Element.prototype.requestPointerLock = function () { return real.call(this); };
    });
  }
  return { app, page, input: new RealInput() };
}
