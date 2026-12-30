// Living enemies near the player, from the optional game mod, which follows them ten times a second.
// enemies.txt: a number that goes up, "id x y z name" for each one, then "end".
const fs = require('node:fs');
const path = require('node:path');
const { FILE } = require('./position');

const FOLDER = path.dirname(FILE);
const EVERY = 100; // ms
const STALE = 3000; // ms without a new number before they're dropped, because the game closed or is loading

// { count, list: [[id, x, y, z, name]] }. Null while it's being written.
function parse(text) {
  const lines = text.trim().split('\n').map((l) => l.trim());
  if (lines.length < 2 || lines.pop() !== 'end' || !/^\d+$/.test(lines[0])) return null;
  const list = lines.slice(1).map((l) => /^(\d+) (-?\d+) (-?\d+) (-?\d+) (.+)$/.exec(l)).filter(Boolean)
    .map((m) => [...m.slice(1, 5).map(Number), m[5]]);
  return { count: Number(lines[0]), list };
}

// Tells the mod whether to look for them, so that it does nothing when they don't show.
function ask(on, folder = FOLDER) {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'enemies-wanted.txt'), on ? 'on end\n' : 'off end\n');
}

// tell(list) when anything changes.
function watch(tell, folder = FOLDER) {
  let count = null; // of the last one read
  let changed = 0;
  let told = '[]';
  const say = (list) => {
    const now = JSON.stringify(list);
    if (now !== told) { told = now; tell(list); }
  };
  const timer = setInterval(() => {
    let seen = null;
    try { seen = parse(fs.readFileSync(path.join(folder, 'enemies.txt'), 'utf8')); } catch { /* no mod yet, or being written */ }
    if (seen && seen.count !== count) {
      // The first one may be left from the last time the game ran.
      const first = count === null;
      count = seen.count;
      if (!first) { changed = Date.now(); say(seen.list); }
    }
    if (Date.now() - changed > STALE) say([]);
  }, EVERY);
  return { stop: () => clearInterval(timer) };
}

module.exports = { parse, ask, watch };
