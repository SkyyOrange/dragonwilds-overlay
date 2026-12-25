const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  getData: () => ipcRenderer.invoke('data:get'),
  getMapIndex: () => ipcRenderer.invoke('data:map-index'),
  screenSource: () => ipcRenderer.invoke('screen:source'),
  onVisible: (fn) => ipcRenderer.on('visible', (_e, value) => fn(value)),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (change) => ipcRenderer.invoke('settings:set', change),
  pauseKeys: () => ipcRenderer.invoke('keys:pause'),
  setKeys: (keys) => ipcRenderer.invoke('keys:set', keys),
  hide: () => ipcRenderer.invoke('overlay:hide'),
  lock: () => ipcRenderer.invoke('overlay:lock'),
  quit: () => ipcRenderer.invoke('overlay:quit'),
  openWiki: (page) => ipcRenderer.invoke('wiki:open', page),
  mouseThrough: (value) => ipcRenderer.invoke('mouse:through', value),
  onPosition: (fn) => ipcRenderer.on('position', (_e, value) => fn(value)),
  onLocked: (fn) => ipcRenderer.on('locked', (_e, value) => fn(value)),
});
