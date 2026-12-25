const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  getData: () => ipcRenderer.invoke('data:get'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (change) => ipcRenderer.invoke('settings:set', change),
  pauseKeys: () => ipcRenderer.invoke('keys:pause'),
  setKeys: (keys) => ipcRenderer.invoke('keys:set', keys),
  hide: () => ipcRenderer.invoke('overlay:hide'),
  lock: () => ipcRenderer.invoke('overlay:lock'),
  quit: () => ipcRenderer.invoke('overlay:quit'),
  openWiki: (page) => ipcRenderer.invoke('wiki:open', page),
  onLocked: (fn) => ipcRenderer.on('locked', (_e, value) => fn(value)),
});
