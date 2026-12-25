/**
 * The menu's full screen switch. The desktop app makes its window full screen itself (and handles F11);
 * a browser only allows it after a click, and keeps F11 and Esc for itself.
 */

/** What the desktop app's preload offers. */
export interface DesktopScreen {
  get(): Promise<boolean>;
  set(on: boolean): void;
  onChange(tell: (on: boolean) => void): void;
}

type Box = Pick<HTMLInputElement, 'checked' | 'onchange' | 'parentElement'>;

export interface PageScreen {
  fullscreenEnabled: boolean;
  readonly fullscreenElement: unknown;
  documentElement: { requestFullscreen(): Promise<void> };
  exitFullscreen(): Promise<void>;
  addEventListener(type: 'fullscreenchange', listener: () => void): void;
}

export function bindFullscreen(
  box: Box,
  desktop = (globalThis as { speechCraftScreen?: DesktopScreen }).speechCraftScreen,
  page: PageScreen = document,
): void {
  const show = (on: boolean) => { box.checked = on; };
  if (desktop) {
    desktop.onChange(show);
    void desktop.get().then(show);
    box.onchange = () => desktop.set(box.checked);
    return;
  }
  // Some phones can't do it at all.
  if (!page.fullscreenEnabled) {
    if (box.parentElement) box.parentElement.hidden = true;
    return;
  }
  const now = () => show(!!page.fullscreenElement);
  page.addEventListener('fullscreenchange', now);
  now();
  box.onchange = () => { void (box.checked ? page.documentElement.requestFullscreen() : page.exitFullscreen()).catch(now); };
}
