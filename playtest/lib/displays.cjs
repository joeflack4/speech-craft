// Run by Electron itself: prints the screens as the game's window code sees them, then quits.
const { app, screen } = require('electron');
app.whenReady().then(() => {
  const main = screen.getPrimaryDisplay().id;
  process.stdout.write(JSON.stringify(screen.getAllDisplays().map((d) => ({ bounds: d.bounds, scale: d.scaleFactor, main: d.id === main }))) + '\n');
  app.exit(0);
});
