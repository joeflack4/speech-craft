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
    getNormalBounds: () => win.bounds, getBounds: () => win.bounds, setBounds: (b: typeof win.bounds) => { win.bounds = b; },
    setFullScreen: (v: boolean) => { win.full = v; }, maximize: () => { win.maximized = true; }, show: () => { win.shown = true; },
    on: (name: string, run: () => void) => { on[name] = run; },
    webContents: { on: (name: string, run: () => void) => { on[name] = run; } },
    emit: (name: string, ...args: any[]) => on[name](...args),
  };
  return win;
}

const open = (here = AREAS[0]) => {
  const win = fakeWindow(), told: boolean[] = [];
  const screen = keepScreen(win, { file, areas: AREAS, here, changed: (v: boolean) => told.push(v) });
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

  it('opens on the screen the mouse is on when there is no saved place', () => {
    expect(open(AREAS[1]).win.bounds).toEqual({ x: -1280, y: 100, width: 1280, height: 680 });
    expect(placeWindow(null, AREAS, AREAS[0])).toEqual({ x: 320, y: 120, width: 1280, height: 800 });
  });

  it('keeps a place that fits on its screen, wherever the mouse is', () => {
    for (const fine of [{ x: -600, y: 120, width: 600, height: 600 }, { x: -7, y: 0, width: 974, height: 1047 }]) {
      expect(placeWindow(fine, AREAS, AREAS[1])).toBe(fine);
    }
  });

  it('opens where the mouse is when the saved screen is gone', () => {
    expect(placeWindow({ x: 4000, y: 200, width: 900, height: 600 }, AREAS, AREAS[1])).toEqual({ x: -1090, y: 140, width: 900, height: 600 });
  });

  it('moves a window that is partly off a screen wholly onto the one showing most of it', () => {
    const on = (saved: { x: number; y: number; width: number; height: number }) => placeWindow(saved, AREAS, AREAS[1]);
    expect(on({ x: 1500, y: 700, width: 900, height: 600 })).toEqual({ x: 1020, y: 440, width: 900, height: 600 });
    expect(on({ x: -300, y: 200, width: 900, height: 500 })).toEqual({ x: 0, y: 200, width: 900, height: 500 });
    expect(on({ x: -1400, y: -50, width: 900, height: 600 })).toEqual({ x: -1280, y: 100, width: 900, height: 600 });
  });

  it('handles screens above and left of the main one, with other scaling', () => {
    // A 1440p screen at 150% above the main one, and a 1080p screen at 125% to its left.
    const areas = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: 107, y: -960, width: 1707, height: 912 }, { x: -1536, y: 0, width: 1536, height: 816 }];
    const fine = { x: 200, y: -900, width: 1280, height: 800 };
    expect(placeWindow(fine, areas)).toBe(fine);
    expect(placeWindow({ x: 200, y: -200, width: 1280, height: 800 }, areas)).toEqual({ x: 200, y: 0, width: 1280, height: 800 });
    expect(placeWindow({ x: 200, y: -600, width: 1800, height: 1000 }, areas)).toEqual({ x: 107, y: -960, width: 1707, height: 912 });
    expect(placeWindow({ x: -1500, y: 100, width: 1280, height: 800 }, areas)).toEqual({ x: -1500, y: 16, width: 1280, height: 800 });
  });

  it('opens next time on the screen a full screen window was moved to', () => {
    const { win } = open();
    win.bounds = { x: -1280, y: 100, width: 1280, height: 720 };
    win.emit('close');
    expect(readState(file).bounds).toEqual({ x: -1280, y: 100, width: 1280, height: 680 });
  });

  it('only takes a plain press of F11', () => {
    const key = { type: 'keyDown', key: 'F11' };
    expect(isToggleKey(key)).toBe(true);
    for (const other of [{ type: 'keyUp' }, { key: 'Escape' }, { isAutoRepeat: true }, { alt: true }, { control: true }]) {
      expect(isToggleKey({ ...key, ...other })).toBe(false);
    }
  });
});
