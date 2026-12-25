const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  toggleKey: 'Alt+M',
  lockKey: 'Alt+L',
  mode: 'own', // 'own' = our map, 'game' = markers only, over the game's map
  opacity: 0.9,
  markerSize: 1,
  // The small map. x and y are filled in the first time it opens.
  mini: { on: true, x: null, y: null, w: 340, h: 280, lat: 90000, lng: 70000, zoom: 3, follow: true },
  follow: true, // markers track the game's map by watching the screen
  enabled: [],
  views: {},
};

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
  const out = { on: m?.on !== false, follow: m?.follow !== false };
  for (const k of ['x', 'y', 'w', 'h', 'lat', 'lng', 'zoom']) out[k] = Number.isFinite(m?.[k]) ? m[k] : d[k];
  return out;
}

function clean(s) {
  const views = {};
  for (const mode of ['own', 'game']) {
    const v = s.views?.[mode];
    if (v && [v.lat, v.lng, v.zoom].every(Number.isFinite)) views[mode] = { lat: v.lat, lng: v.lng, zoom: v.zoom };
  }
  return {
    toggleKey: typeof s.toggleKey === 'string' ? s.toggleKey : DEFAULTS.toggleKey,
    lockKey: typeof s.lockKey === 'string' ? s.lockKey : DEFAULTS.lockKey,
    mode: s.mode === 'game' ? 'game' : 'own',
    opacity: within(s.opacity, 0.2, 1, DEFAULTS.opacity),
    markerSize: within(s.markerSize, 0.6, 2, DEFAULTS.markerSize),
    mini: cleanMini(s.mini),
    follow: s.follow !== false,
    enabled: Array.isArray(s.enabled) ? s.enabled.filter((x) => typeof x === 'string') : [],
    views,
  };
}

module.exports = { DEFAULTS, load, save, clean };
