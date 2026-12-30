// The lodestones for the minimap: the permanent ones, which the wiki maps, and those that players placed, from the optional game mod.
// lodestones.txt: "x y z" for each one in the player's world, then "end". It can have the permanent ones too.
const fs = require('node:fs');
const path = require('node:path');
const { FILE } = require('./position');
const { types } = require('../data/markers.json');

const PERMANENT = types.find((t) => t.name === 'Lodestone').points;
const SAME = 2000; // game units. The wiki's places are up to this far off.

// placed: [[x, y]], permanent: [[x, y, name]]. Null while it's being written.
function parse(text) {
  const lines = text.trim().split('\n').map((l) => l.trim());
  if (lines.pop() !== 'end') return null;
  const placed = lines.map((l) => /^(-?\d+) (-?\d+) (-?\d+)$/.exec(l)).filter(Boolean).map((m) => [Number(m[1]), Number(m[2])]);
  const permanent = PERMANENT.map(([x, y, name]) => {
    const far = placed.map((p) => Math.hypot(p[0] - x, p[1] - y));
    const nearest = far.indexOf(Math.min(...far));
    // The game knows better where it is. Any others close by were placed.
    return far[nearest] < SAME ? [...placed.splice(nearest, 1)[0], name] : [x, y, name];
  });
  return { placed, permanent };
}

// tell({ placed, permanent }) when it changes. Without the mod there are only the permanent ones.
function watch(tell, folder = path.dirname(FILE)) {
  let last = null;
  let known = parse('end');
  const timer = setInterval(() => {
    let text;
    try { text = fs.readFileSync(path.join(folder, 'lodestones.txt'), 'utf8'); } catch { return; }
    if (text === last) return;
    const seen = parse(text);
    if (!seen) return;
    last = text;
    known = seen;
    tell(known);
  }, 1000);
  return { get: () => known, stop: () => clearInterval(timer) };
}

module.exports = { parse, watch };
