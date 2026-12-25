/**
 * Full screen for the game window: a borderless window over the whole screen it is on, so Alt+Tab works as usual.
 * The choice, and the size and place of the normal window, are kept in a small file for the next start.
 */
const fs = require('node:fs');

const SIZE = { width: 1280, height: 800 };

/** Raised when places saved before should be forgotten. */
const PLACED = 2;

const isRect = (r) => !!r && ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(r[k])) && r.width > 0 && r.height > 0;

function readState(file) {
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first start, or a broken file */ }
  return {
    fullscreen: saved?.fullscreen !== false,
    maximized: saved?.maximized === true,
    // Up to 0.7.0 the first place was always on the main screen, seen or not, so places from then don't count.
    bounds: saved?.placed === PLACED && isRect(saved.bounds) ? saved.bounds : null,
  };
}

function writeState(file, state) {
  try { fs.writeFileSync(file, JSON.stringify({ ...state, placed: PLACED })); } catch (err) { console.error('Could not keep the window settings:', err); }
}

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** The screen that shows most of `r`, if any does. */
function screenOf(r, areas) {
  const best = areas.reduce((most, a) => (overlap(r, a) > overlap(r, most) ? a : most), areas[0]);
  return overlap(r, best) > 0 ? best : null;
}

/** Windows gives a window an unseen border, so a place that is fine can be a few pixels over the edge. */
const SLACK = 8;
const fits = (r, a) => r.x >= a.x - SLACK && r.y >= a.y - SLACK
  && r.x + r.width <= a.x + a.width + SLACK && r.y + r.height <= a.y + a.height + SLACK;

const sizeOn = (size, area) => ({ width: Math.min(size?.width ?? SIZE.width, area.width), height: Math.min(size?.height ?? SIZE.height, area.height) });

function centred(size, area) {
  const { width, height } = sizeOn(size, area);
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
}

const clamp = (n, low, high) => Math.min(Math.max(n, low), high);

/**
 * Where to put the normal window. `areas` are the work areas of the screens, and `here` the one the mouse is on. A saved
 * place is kept if the window fits on a screen there. Partly off its screen, it is moved wholly onto it. With no saved
 * place, or with its screen gone, the window opens in the middle of `here`.
 */
function placeWindow(saved, areas, here = areas[0]) {
  if (saved && areas.some((a) => fits(saved, a))) return saved;
  const area = saved && screenOf(saved, areas);
  if (!area) return centred(saved, here);
  const { width, height } = sizeOn(saved, area);
  return { x: clamp(saved.x, area.x, area.x + area.width - width), y: clamp(saved.y, area.y, area.y + area.height - height), width, height };
}

/** A plain press of F11. */
const isToggleKey = (input) => input.type === 'keyDown' && input.key === 'F11' && !input.isAutoRepeat
  && !input.control && !input.alt && !input.meta && !input.shift;

/**
 * Takes over a window that has not been shown yet: shows it as it was last time, and keeps it up to date.
 * `changed` is told whenever full screen goes on or off.
 */
function keepScreen(win, { file, areas, here, changed }) {
  const state = readState(file);
  const save = () => writeState(file, state);
  const remember = () => {
    if (win.isFullScreen() || win.isMinimized()) return;
    state.maximized = win.isMaximized();
    state.bounds = win.getNormalBounds();
  };
  // A full screen window can be moved to another screen (Win+Shift+arrow). It opens there the next time.
  const follow = () => {
    if (!win.isFullScreen() || win.isMinimized()) return;
    const on = screenOf(win.getBounds(), areas);
    if (on && on !== screenOf(state.bounds, areas)) state.bounds = centred(state.bounds, on);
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

  const bounds = placeWindow(state.bounds, areas, here);
  // Twice: moving to a screen with another scaling can change the size the first time.
  win.setBounds(bounds);
  win.setBounds(bounds);
  state.bounds = bounds;
  if (state.maximized) win.maximize();
  if (state.fullscreen) win.setFullScreen(true);
  win.show();

  win.on('enter-full-screen', () => { if (!state.fullscreen) note(true); });
  win.on('leave-full-screen', () => { if (state.fullscreen) note(false); });
  win.on('close', () => { remember(); follow(); save(); });
  // Caught before the page sees it, so it works on the title screen, in the menu and while typing.
  win.webContents.on('before-input-event', (event, input) => {
    if (!isToggleKey(input)) return;
    event.preventDefault();
    set(!state.fullscreen);
  });

  return { get: () => state.fullscreen, set };
}

module.exports = { keepScreen, readState, placeWindow, isToggleKey };
