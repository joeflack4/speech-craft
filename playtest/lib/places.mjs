// Where to put the game's window for a test. The camera bug only shows when the hidden cursor runs out of room,
// so the places are chosen around the edges of the biggest screen.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export function readDisplays() {
  const electron = createRequire(import.meta.url)('electron');
  const out = execFileSync(electron, [path.join(here, 'displays.cjs')], { encoding: 'utf8' });
  return JSON.parse(out.trim().split('\n').pop());
}

const SIZE = { width: 1280, height: 800 };

export function places(displays = readDisplays()) {
  const big = [...displays].sort((a, b) => b.bounds.width * b.bounds.height * b.scale ** 2 - a.bounds.width * a.bounds.height * a.scale ** 2)[0].bounds;
  const middle = { x: big.x + Math.round((big.width - SIZE.width) / 2), y: big.y + Math.round((big.height - SIZE.height) / 2) };
  return {
    inside: { label: 'Window inside the screen', ...SIZE, ...middle },
    bottom: { label: 'Window hanging off the bottom of the screen', ...SIZE, x: middle.x, y: big.y + big.height - Math.round(SIZE.height * 0.7) },
    right: { label: 'Window hanging off the right of the screen', ...SIZE, x: big.x + big.width - Math.round(SIZE.width * 0.7), y: middle.y },
    left: { label: 'Window hanging off the left of the screen', ...SIZE, x: big.x - Math.round(SIZE.width * 0.3), y: middle.y },
    full: { label: 'Full screen', fullscreen: true, ...SIZE, ...middle },
  };
}

export const bounds = (place) => (place.width ? { x: place.x, y: place.y, width: place.width, height: place.height } : undefined);
