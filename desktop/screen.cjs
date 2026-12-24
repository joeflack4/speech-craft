/**
 * Full screen for the game window: a borderless window over the whole screen it is on, so Alt+Tab works as usual.
 * The choice, and the size and place of the normal window, are kept in a small file for the next start.
 */
const fs = require('node:fs');

const SIZE = { width: 1280, height: 800 };

const isRect = (r) => !!r && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k])) && r.width > 0 && r.height > 0;

function readState(file) {
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first start, or a broken file */ }
  return {
    fullscreen: saved?.fullscreen !== false,
    maximized: saved?.maximized === true,
    bounds: isRect(saved?.bounds) ? saved.bounds : null,
  };
}

function writeState(file, state) {
  try { fs.writeFileSync(file, JSON.stringify(state)); } catch (err) { console.error('Could not keep the window settings:', err); }
}

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/**
 * Where to put the normal window. `areas` are the work areas of the screens, the main one first. A saved place is
 * kept as long as its title bar can still be reached; a screen may have been unplugged since.
 */
function placeWindow(saved, areas) {
  const reachable = saved && areas.some((a) => saved.y >= a.y - 8 && saved.y < a.y + a.height - 40
    && Math.min(saved.x + saved.width, a.x + a.width) - Math.max(saved.x, a.x) >= 100);
  if (reachable) return saved;
  const area = (saved && areas.find((a) => overlap(saved, a) > 0)) || areas[0];
  const width = Math.min(saved?.width ?? SIZE.width, area.width);
  const height = Math.min(saved?.height ?? SIZE.height, area.height);
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
}

/** A plain press of F11. */
const isToggleKey = (input) => input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat
  && !input.control && !input.alt && !input.meta && !input.shift;

/**
 * Takes over a window that has not been shown yet: shows it as it was last time, and keeps it up to date.
 * `changed` is told whenever full screen goes on or off.
 */
function keepScreen(win, { file, areas, changed }) {
  const state = readState(file);
  const save = () => writeState(file, state);
  const remember = () => {
    if (win.isFullScreen() || win.isMinimized()) return;
    state.maximized = win.isMaximized();
    state.bounds = win.getNormalBounds();
  };
  const note = (on) => {
    state.fullscreen = on;
    save();
    changed(on);
  };
  const set = (on) => {
    if (on === state.fullscreen) return;
    if (on) remember();
    win.setFullScreen(on);
    note(on);
  };

  const bounds = placeWindow(state.bounds, areas);
  // Twice: moving to a screen with another scaling can change the size the first time.
  win.setBounds(bounds);
  win.setBounds(bounds);
  state.bounds = bounds;
  if (state.maximized) win.maximize();
  if (state.fullscreen) win.setFullScreen(true);
  win.show();

  win.on('enter-full-screen', () => { if (!state.fullscreen) note(true); });
  win.on('leave-full-screen', () => { if (state.fullscreen) note(false); });
  win.on('close', () => { remember(); save(); });
  // Caught before the page sees it, so it works on the title screen, in the menu and while typing.
  win.webContents.on('before-input-event', (event, input) => {
    if (!isToggleKey(input)) return;
    event.preventDefault();
    set(!state.fullscreen);
  });

  return { get: () => state.fullscreen, set };
}

module.exports = { keepScreen, readState, placeWindow, isToggleKey };
