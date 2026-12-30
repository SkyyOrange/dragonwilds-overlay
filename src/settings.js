const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  lockKey: 'Alt+L',
  // An empty shortcut is switched off.
  miniKey: 'Alt+N',
  modeKey: 'Alt+G',
  followKey: '',
  zoomInKey: 'Alt+PageUp',
  zoomOutKey: 'Alt+PageDown',
  recipesKey: 'Alt+R',
  pinsKey: 'Alt+P',
  mode: 'game', // 'own' = our map, 'game' = markers only, over the game's map
  onlyInGame: true, // stay hidden on the desktop and at the game's main menu
  opacity: 0.9,
  markerSize: 1,
  // The small map. x and y are filled in the first time it opens.
  mini: { on: true, x: null, y: null, w: 340, h: 280, lat: 90000, lng: 70000, zoom: 3, follow: true, opacity: 1, round: false, hideInMenus: true, dungeons: true, things: true, lodestones: true, enemies: true, dungeonZoom: 6 },
  // Recipes kept on screen. x and y are filled in the first time there is one.
  pins: { on: true, x: null, y: null, hideInMenus: true, items: [] },
  panel: { x: null, y: null }, // empty until it's moved
  // The recipes of the crafting station that is open. mode: 'input' or 'creation'. open: not minimized.
  station: { on: true, open: true, mode: 'input', x: null, y: null },
  native: true, // with the game mod, let the game draw the markers on its own map
  follow: true, // markers track the game's map by watching the screen
  // askMod: offer to install the game mod. gameFolder: only when picked by hand.
  askMod: true,
  gameFolder: '',
  updates: true, // look for a new version at the start and every few hours
  skipVersion: '', // the one the player doesn't want
  enabled: [],
  views: {},
};

const NAMES = {
  lockKey: 'Expand or minimize', modeKey: 'Switch between the two maps', miniKey: 'Minimap on or off',
  followKey: 'Minimap follows me', zoomInKey: 'Minimap zoom in', zoomOutKey: 'Minimap zoom out', recipesKey: 'Recipes',
  pinsKey: 'Pinned recipes on or off',
};

const KEYS = Object.keys(DEFAULTS).filter((k) => k.endsWith('Key'));

// Whether pressing this shortcut would also type or edit something in a text box.
const types = (key) => !/^(Ctrl|Alt)\+|^(Shift\+)?F\d+$/.test(key);

// Other shortcuts to try, in order, when another program already has this one.
function spares(key) {
  const last = key.split('+').at(-1);
  return ['Ctrl+Alt+', 'Alt+Shift+', 'Ctrl+Shift+'].map((mods) => mods + last).filter((k) => k !== key);
}

function load(file) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    return clean({ ...DEFAULTS, ...saved });
  } catch {
    return { ...DEFAULTS };
  }
}

function save(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Write then rename, so a crash can't leave half a file behind.
  fs.writeFileSync(file + '.tmp', JSON.stringify(settings, null, 2));
  fs.renameSync(file + '.tmp', file);
}

const within = (v, min, max, fallback) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);

function cleanMini(m) {
  const d = DEFAULTS.mini;
  const out = { on: m?.on !== false, follow: m?.follow !== false, round: m?.round === true, hideInMenus: m?.hideInMenus !== false, dungeons: m?.dungeons !== false, things: m?.things !== false, lodestones: m?.lodestones !== false, enemies: m?.enemies !== false, opacity: within(m?.opacity, 0.2, 1, d.opacity) };
  for (const k of ['x', 'y', 'w', 'h', 'lat', 'lng', 'zoom', 'dungeonZoom']) out[k] = Number.isFinite(m?.[k]) ? m[k] : d[k];
  return out;
}

function cleanPins(p) {
  const at = (v) => (Number.isFinite(v) ? v : null);
  const items = Array.isArray(p?.items) ? p.items.filter((x) => typeof x === 'string') : [];
  return { on: p?.on !== false, x: at(p?.x), y: at(p?.y), hideInMenus: p?.hideInMenus !== false, items };
}

function cleanPanel(p) {
  const at = (v) => (Number.isFinite(v) ? v : null);
  return { x: at(p?.x), y: at(p?.y) };
}

function cleanStation(p) {
  return { on: p?.on !== false, open: p?.open !== false, mode: p?.mode === 'creation' ? 'creation' : 'input', ...cleanPanel(p) };
}

function clean(s) {
  const views = {};
  for (const mode of ['own', 'game']) {
    const v = s.views?.[mode];
    if (v && [v.lat, v.lng, v.zoom].every(Number.isFinite)) views[mode] = { lat: v.lat, lng: v.lng, zoom: v.zoom };
  }
  return {
    ...Object.fromEntries(KEYS.map((k) => [k, typeof s[k] === 'string' ? s[k] : DEFAULTS[k]])),
    mode: s.mode === 'own' ? 'own' : 'game',
    opacity: within(s.opacity, 0.2, 1, DEFAULTS.opacity),
    markerSize: within(s.markerSize, 0.6, 2, DEFAULTS.markerSize),
    mini: cleanMini(s.mini),
    pins: cleanPins(s.pins),
    panel: cleanPanel(s.panel),
    station: cleanStation(s.station),
    follow: s.follow !== false,
    onlyInGame: s.onlyInGame !== false,
    native: s.native !== false,
    askMod: s.askMod !== false,
    updates: s.updates !== false,
    skipVersion: typeof s.skipVersion === 'string' ? s.skipVersion : '',
    gameFolder: typeof s.gameFolder === 'string' ? s.gameFolder : '',
    enabled: Array.isArray(s.enabled) ? s.enabled.filter((x) => typeof x === 'string') : [],
    views,
  };
}

module.exports = { DEFAULTS, KEYS, NAMES, types, spares, load, save, clean };
