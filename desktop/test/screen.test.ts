import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isToggleKey, keepScreen, placeWindow, readState } from '../screen.cjs';

let dir: string, file: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'sc-screen-')); file = join(dir, 'window.json'); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const AREAS = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: -1280, y: 100, width: 1280, height: 680 }];

/** Just enough of a BrowserWindow. */
function fakeWindow() {
  const on: Record<string, (...args: any[]) => void> = {};
  const win = {
    full: false, maximized: false, shown: false, bounds: { x: 0, y: 0, width: 800, height: 600 },
    isFullScreen: () => win.full, isMinimized: () => false, isMaximized: () => win.maximized,
    getNormalBounds: () => win.bounds, setBounds: (b: typeof win.bounds) => { win.bounds = b; },
    setFullScreen: (v: boolean) => { win.full = v; }, maximize: () => { win.maximized = true; }, show: () => { win.shown = true; },
    on: (name: string, run: () => void) => { on[name] = run; },
    webContents: { on: (name: string, run: () => void) => { on[name] = run; } },
    emit: (name: string, ...args: any[]) => on[name](...args),
  };
  return win;
}

const open = () => {
  const win = fakeWindow(), told: boolean[] = [];
  const screen = keepScreen(win, { file, areas: AREAS, changed: (v: boolean) => told.push(v) });
  return { win, screen, told };
};
const f11 = (win: ReturnType<typeof fakeWindow>) => win.emit('before-input-event', { preventDefault() {} }, { type: 'keyDown', key: 'F11' });

describe('desktop full screen', () => {
  it('starts in full screen, and F11 goes to a normal window and back', () => {
    const { win, told } = open();
    expect([win.full, win.shown]).toEqual([true, true]);
    f11(win);
    expect(win.full).toBe(false);
    f11(win);
    expect(win.full).toBe(true);
    expect(told).toEqual([false, true]);
  });

  it('keeps the choice and the size and place of the window for the next start', () => {
    const first = open();
    first.screen.set(false);
    first.win.bounds = { x: -1200, y: 150, width: 900, height: 500 };
    first.win.emit('close');
    const second = open();
    expect([second.win.full, second.win.bounds]).toEqual([false, { x: -1200, y: 150, width: 900, height: 500 }]);
    second.screen.set(true);
    second.win.bounds = { x: -1280, y: 100, width: 1280, height: 720 }; // as full screen reports it
    second.win.emit('close');
    expect(readState(file)).toEqual({ fullscreen: true, maximized: false, bounds: { x: -1200, y: 150, width: 900, height: 500 } });
  });

  it('keeps a maximized window maximized', () => {
    writeFileSync(file, JSON.stringify({ fullscreen: false, maximized: true }));
    expect(open().win.maximized).toBe(true);
  });

  it('starts over when the file is broken', () => {
    writeFileSync(file, '{oh no');
    expect(readState(file)).toEqual({ fullscreen: true, maximized: false, bounds: null });
  });

  it('brings a window back when its screen is gone, and fits it on a small one', () => {
    expect(placeWindow({ x: 4000, y: 200, width: 900, height: 600 }, AREAS)).toEqual({ x: 510, y: 220, width: 900, height: 600 });
    expect(placeWindow(null, [AREAS[1]])).toEqual({ x: -1280, y: 100, width: 1280, height: 680 });
    const fine = { x: -600, y: 120, width: 900, height: 600 };
    expect(placeWindow(fine, AREAS)).toBe(fine);
  });

  it('only takes a plain press of F11', () => {
    const key = { type: 'keyDown', key: 'F11' };
    expect(isToggleKey(key)).toBe(true);
    for (const other of [{ type: 'keyUp' }, { key: 'Escape' }, { isAutoRepeat: true }, { alt: true }, { control: true }]) {
      expect(isToggleKey({ ...key, ...other })).toBe(false);
    }
  });
});
