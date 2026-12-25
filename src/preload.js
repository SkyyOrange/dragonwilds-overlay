const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  getData: () => ipcRenderer.invoke('data:get'),
  getMapIndex: () => ipcRenderer.invoke('data:map-index'),
  screenSource: () => ipcRenderer.invoke('screen:source'),
  onVisible: (fn) => ipcRenderer.on('visible', (_e, value) => fn(value)),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (change) => ipcRenderer.invoke('settings:set', change),
  pauseKeys: () => ipcRenderer.invoke('keys:pause'),
  setKey: (name, key) => ipcRenderer.invoke('keys:set', name, key),
  onKey: (fn) => ipcRenderer.on('key', (_e, name) => fn(name)),
  setGameIcons: (icons) => ipcRenderer.invoke('game-icons:set', icons),
  onGameIcons: (fn) => ipcRenderer.on('game-icons', (_e, shown) => fn(shown)),
  hide: () => ipcRenderer.invoke('overlay:hide'),
  lock: () => ipcRenderer.invoke('overlay:lock'),
  quit: () => ipcRenderer.invoke('overlay:quit'),
  openWiki: (page) => ipcRenderer.invoke('wiki:open', page),
  mouseThrough: (value) => ipcRenderer.invoke('mouse:through', value),
  onPosition: (fn) => ipcRenderer.on('position', (_e, value) => fn(value)),
  onLocked: (fn) => ipcRenderer.on('locked', (_e, value) => fn(value)),
});
