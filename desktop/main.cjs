// Electron wrapper: runs the game server in-process on a localhost port and shows it.
const { app, BrowserWindow, session, shell, Menu, dialog, ipcMain, screen, safeStorage } = require('electron');
const path = require('node:path');
const { startServer } = require('./build/server.cjs');
const { pickPort } = require('./port.cjs');
const { keepScreen } = require('./screen.cjs');
const { openKeys, secretBox, serveKeys, findEnvFile } = require('./keys.cjs');

let server;
let win;

/**
 * Keys for the helper (TYPESAFE_API_KEY, HF_TOKEN) are those saved in the game, and else come from the first .env file
 * there is (see findEnvFile) or the environment. Without any, Pip still works with its offline rules.
 */
async function loadKeys() {
  const environment = { ...process.env };
  const userData = app.getPath('userData');
  const file = findEnvFile({ env: environment, userData, exeDir: process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe')) });
  if (file) process.loadEnvFile(file);
  console.log(file ? `Settings read from ${file}` : 'No .env file found.');
  return openKeys({ file: path.join(userData, 'keys.json'), safeStorage, environment, env: process.env });
}

async function main() {
  await app.whenReady();
  const keys = await loadKeys();
  // The speech program and model that came with the app; run from source, those `npm run voice` fetched.
  process.env[app.isPackaged ? 'SPEECH_CRAFT_VOICE_DIR' : 'SPEECH_CRAFT_VOICE_SPARE'] = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'voice');
  const host = '127.0.0.1';
  server = await startServer({
    port: await pickPort(host),
    host,
    clientDir: path.join(__dirname, 'build', 'client'),
    dataDir: path.join(app.getPath('userData'), 'world'),
    env: keys.env,
    secretBox: await secretBox(safeStorage, app.isPackaged),
  });
  const origin = `http://127.0.0.1:${server.port}`;
  const ours = (url) => typeof url === 'string' && (url === origin || url.startsWith(origin + '/'));

  // Only our own page may use the microphone and mouse capture.
  const allowed = new Set(['media', 'pointerLock', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((wc, permission, done) => done(allowed.has(permission) && ours(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((_wc, permission, requester) => allowed.has(permission) && ours(requester));

  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    show: false, // keepScreen shows it, in the place and size of last time
    title: 'Speech Craft',
    icon: path.join(__dirname, 'icon.ico'),
    backgroundColor: '#87b9e8',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  const fullscreen = keepScreen(win, {
    file: path.join(app.getPath('userData'), 'window.json'),
    areas: screen.getAllDisplays().map((d) => d.workArea),
    // Where the player is looking: the main screen can be a virtual one that nobody sees.
    here: screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea,
    changed: (on) => { if (!win.isDestroyed()) win.webContents.send('fullscreen:changed', on); },
  });
  ipcMain.handle('fullscreen:get', (event) => event.sender === win.webContents && fullscreen.get());
  ipcMain.on('fullscreen:set', (event, on) => { if (event.sender === win.webContents) fullscreen.set(on === true); });
  serveKeys(ipcMain, keys, win, ours);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  // The page stays our own, also by way of a redirect.
  for (const name of ['will-navigate', 'will-redirect']) win.webContents.on(name, (event, url) => { if (!ours(url)) event.preventDefault(); });
  await win.loadURL(origin);
}

app.on('window-all-closed', () => app.quit());
app.on('before-quit', (event) => {
  if (!server) return;
  event.preventDefault();
  const s = server;
  server = undefined;
  s.close().finally(() => app.quit());
});
// One copy at a time: two would overwrite each other's saved world.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  main().catch((err) => {
    console.error(err);
    dialog.showErrorBox('Speech Craft could not start', String(err?.message ?? err));
    app.exit(1);
  });
} else app.quit();
