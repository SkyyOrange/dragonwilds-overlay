// Which crafting station is open in the game, from what the optional game mod sees on the screen.
// station.txt: "open craft" or "open process", then "class ..." and "text ..." lines, then "end". Only "end" when none is open.
const fs = require('node:fs');
const path = require('node:path');
const { FILE } = require('./position');

const FOLDER = path.dirname(FILE);
const EVERY = 100; // ms
const NOT_STATIONS = ['', 'Build Menu', 'Edna']; // where the wiki says other things are made

const names = (recipes) => [...new Set(recipes.map((r) => r.at))].filter((n) => !NOT_STATIONS.includes(n)).sort();

// { classes, texts }, or false when no station is open. Null while it's being written.
function parse(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.pop() !== 'end') return null;
  if (!lines[0]?.startsWith('open ')) return false;
  const all = (kind) => lines.filter((l) => l.startsWith(`${kind} `)).map((l) => l.slice(kind.length + 1));
  return { classes: all('class'), texts: all('text') };
}

const letters = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
// "BP_BaseBuilding_JewelersBench_C" and "Jeweler's Bench" both have "jeweler" and "bench".
const words = (s) => s.replace(/['’]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean).map((w) => w.replace(/s$/, ''));

// The title on the screen says it best. In other languages only the class is left to go by.
function recognise({ classes, texts }, known) {
  for (const text of texts) {
    const found = known.find((n) => letters(n) === letters(text));
    if (found) return found;
  }
  for (const name of classes) {
    const has = words(name);
    // The one with the most words, so that an Advanced Tannery isn't taken for a Tannery.
    const found = known.filter((n) => words(n).every((w) => has.includes(w))).sort((a, b) => words(b).length - words(a).length)[0];
    if (found) return found;
  }
  return null;
}

// tell({ name }) when a station opens, where the name is null if it isn't recognised, and tell(null) when it closes.
function watch(tell, known, folder = FOLDER) {
  let now = null;
  const timer = setInterval(() => {
    let seen = null;
    try { seen = parse(fs.readFileSync(path.join(folder, 'station.txt'), 'utf8')); } catch { return; /* no mod yet, or being written */ }
    if (seen === null) return;
    const next = seen ? { name: recognise(seen, known) } : null;
    if (JSON.stringify(next) === JSON.stringify(now)) return;
    now = next;
    tell(now);
  }, EVERY);
  return { get: () => now, stop: () => clearInterval(timer) };
}

module.exports = { names, parse, recognise, watch };
