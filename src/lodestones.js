// The lodestones in the player's world, from the optional game mod.
// lodestones.txt: "x y z" for each one, then "end". It has the permanent ones too, which the wiki maps already.
const fs = require('node:fs');
const path = require('node:path');
const { FILE } = require('./position');
const { types } = require('../data/markers.json');

const PERMANENT = types.find((t) => t.name === 'Lodestone').points;
const SAME = 2000; // game units. One this close to a permanent one is that one.

// The ones that players placed, as [x, y, z]. Null while it's being written.
function parse(text) {
  const lines = text.trim().split('\n').map((l) => l.trim());
  if (lines.pop() !== 'end') return null;
  return lines.map((l) => /^(-?\d+) (-?\d+) (-?\d+)$/.exec(l)).filter(Boolean).map((m) => m.slice(1).map(Number))
    .filter(([x, y]) => !PERMANENT.some((p) => Math.hypot(p[0] - x, p[1] - y) < SAME));
}

// tell(list) when it changes. Returns a function that gives the list.
function watch(tell, folder = path.dirname(FILE)) {
  let last = null;
  let known = [];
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
