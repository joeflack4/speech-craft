// The only things the page can ask of the desktop app.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('speechCraftScreen', {
  get: () => ipcRenderer.invoke('fullscreen:get'),
  set: (on) => ipcRenderer.send('fullscreen:set', on === true),
  onChange: (tell) => { ipcRenderer.on('fullscreen:changed', (_event, on) => tell(on)); },
});

// The helper's keys go in and never come back: each of these answers with what is set, not with a key.
contextBridge.exposeInMainWorld('speechCraftKeys', {
  status: () => ipcRenderer.invoke('keys:status'),
  set: (id, key) => ipcRenderer.invoke('keys:set', id, key),
  remove: (id) => ipcRenderer.invoke('keys:remove', id),
});
