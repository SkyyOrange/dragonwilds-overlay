const { contextBridge, ipcRenderer } = require('electron');

// Which change of locked the page last heard about, counted from before the page itself has started.
let switches = 0;
ipcRenderer.on('locked', (_e, _value, count) => { switches = count; });

contextBridge.exposeInMainWorld('overlay', {
  getData: () => ipcRenderer.invoke('data:get'),
  getMapIndex: () => ipcRenderer.invoke('data:map-index'),
  screenSource: () => ipcRenderer.invoke('screen:source'),
  onVisible: (fn) => ipcRenderer.on('visible', (_e, value) => fn(value)),
  onMoved: (fn) => ipcRenderer.on('moved', () => fn()),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (change) => ipcRenderer.invoke('settings:set', change),
  typing: (value) => ipcRenderer.invoke('keys:typing', value),
  pauseKeys: () => ipcRenderer.invoke('keys:pause'),
  setKey: (name, key) => ipcRenderer.invoke('keys:set', name, key),
  onOpenSettings: (fn) => ipcRenderer.on('open-settings', () => fn()),
  onKey: (fn) => ipcRenderer.on('key', (_e, name) => fn(name)),
  setGameIcons: (icons) => ipcRenderer.invoke('game-icons:set', icons),
  onGameIcons: (fn) => ipcRenderer.on('game-icons', (_e, shown) => fn(shown)),
  show: () => ipcRenderer.invoke('overlay:show'),
  recipesAgain: () => ipcRenderer.invoke('recipes:again'),
  endAlone: () => ipcRenderer.invoke('alone:end'),
  onAlone: (fn) => ipcRenderer.on('alone', (_e, value) => fn(value)),
  open: () => ipcRenderer.invoke('overlay:open'),
  gameMap: (value) => ipcRenderer.invoke('game-map', value),
  recipes: () => ipcRenderer.invoke('overlay:recipes'),
  lock: () => ipcRenderer.invoke('overlay:lock'),
  openWiki: (page) => ipcRenderer.invoke('wiki:open', page),
  mouseThrough: (value) => ipcRenderer.invoke('mouse:through', value, switches),
  onPosition: (fn) => ipcRenderer.on('position', (_e, value) => fn(value)),
  modAction: (name) => ipcRenderer.invoke('mod:action', name),
  onMod: (fn) => ipcRenderer.on('mod', (_e, value) => fn(value)),
  updateAction: (name) => ipcRenderer.invoke('update:action', name),
  onUpdate: (fn) => ipcRenderer.on('update', (_e, value) => fn(value)),
  note: (text) => ipcRenderer.send('note', text),
  onMouse: (fn) => ipcRenderer.on('mouse', (_e, x, y, passing, pressed) => fn(x, y, passing, pressed)),
  onHeld: (fn) => ipcRenderer.on('held', (_e, x, y, held) => fn(x, y, held)),
  pressLost: (on) => ipcRenderer.send('press-lost', on),
  onPointer: (fn) => ipcRenderer.on('pointer', (_e, value) => fn(value)),
  onLocked: (fn) => ipcRenderer.on('locked', (_e, value) => fn(value)),
});
