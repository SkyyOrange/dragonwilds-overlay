const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  toggleKey: 'Alt+M',
  lockKey: 'Alt+L',
  mode: 'own', // 'own' = our map, 'game' = markers only, over the game's map
  opacity: 0.9,
  markerSize: 1,
  corner: 'top-right', // where the small map sits while playing
  cornerSize: 380,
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
    corner: ['top-right', 'top-left', 'bottom-right', 'bottom-left'].includes(s.corner) ? s.corner : DEFAULTS.corner,
    cornerSize: within(s.cornerSize, 240, 640, DEFAULTS.cornerSize),
    follow: s.follow !== false,
    enabled: Array.isArray(s.enabled) ? s.enabled.filter((x) => typeof x === 'string') : [],
    views,
  };
}

module.exports = { DEFAULTS, load, save, clean };
