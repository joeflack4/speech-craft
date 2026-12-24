// The only things the page can ask of the desktop app.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('speechCraftScreen', {
  get: () => ipcRenderer.invoke('fullscreen:get'),
  set: (on) => ipcRenderer.send('fullscreen:set', on === true),
  onChange: (tell) => { ipcRenderer.on('fullscreen:changed', (_event, on) => tell(on)); },
});
