import { describe, expect, it } from 'vitest';
import { bindFullscreen, type DesktopScreen, type PageScreen } from '../src/fullscreen';

const fakeBox = () => ({ checked: false, onchange: null as any, parentElement: { hidden: false } as HTMLElement });

function fakePage(enabled = true) {
  let changed = () => {};
  const page = {
    fullscreenEnabled: enabled,
    fullscreenElement: null as unknown,
    documentElement: { requestFullscreen: async () => { page.fullscreenElement = page.documentElement; changed(); } },
    exitFullscreen: async () => { page.fullscreenElement = null; changed(); },
    addEventListener: (_type: string, run: () => void) => { changed = run; },
  };
  return page as typeof page & PageScreen;
}

describe('full screen switch', () => {
  it('asks the desktop app, and follows F11', async () => {
    const box = fakeBox(), asked: boolean[] = [];
    let tell = (_on: boolean) => {};
    const desktop: DesktopScreen = { get: async () => true, set: (on) => asked.push(on), onChange: (t) => { tell = t; } };
    bindFullscreen(box, desktop, fakePage());
    await Promise.resolve();
    expect(box.checked).toBe(true);
    tell(false);
    expect(box.checked).toBe(false);
    box.checked = true;
    box.onchange();
    expect(asked).toEqual([true]);
  });

  it('uses the browser after a click', () => {
    const box = fakeBox(), page = fakePage();
    bindFullscreen(box, undefined, page);
    box.checked = true;
    box.onchange();
    expect(page.fullscreenElement).toBeTruthy();
    void page.exitFullscreen(); // Esc
    expect(box.checked).toBe(false);
  });

  it('is left out where the browser has no full screen', () => {
    const box = fakeBox();
    bindFullscreen(box, undefined, fakePage(false));
    expect(box.parentElement.hidden).toBe(true);
  });
});
