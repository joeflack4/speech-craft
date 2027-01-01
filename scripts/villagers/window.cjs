// The window of the villager test room: the game's page, with the microphone and mouse capture allowed for it alone,
// and a profile of its own, apart from the game's.
const { app, BrowserWindow, Menu, session } = require('electron');

// The address comes last: on Windows, Electron quits if anything follows one on its command line.
const [profile, url] = process.argv.slice(2);
app.setName('Speech Craft villagers');
app.setPath('userData', profile);

app.whenReady().then(() => {
  const origin = new URL(url).origin;
  const ours = (from) => typeof from === 'string' && (from === origin || from.startsWith(`${origin}/`));
  const allowed = new Set(['media', 'pointerLock', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((wc, permission, done) => done(allowed.has(permission) && ours(wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((_wc, permission, requester) => allowed.has(permission) && ours(requester));
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1280, height: 800, show: !process.env.VILLAGER_WINDOW_HIDDEN, // Hidden: for checking the start and stop.
    title: 'Speech Craft villagers (test)', backgroundColor: '#87b9e8',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  for (const name of ['will-navigate', 'will-redirect']) win.webContents.on(name, (event, to) => { if (!ours(to)) event.preventDefault(); });
  void win.loadURL(url);
});
app.on('window-all-closed', () => app.quit());
