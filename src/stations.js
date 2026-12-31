// Which crafting station is open in the game, from what the optional game mod sees on the screen.
// station.txt: "open craft", "open process" or "open other", then "class ..." lines, and for each part of the screen "panel shown ..." or
// "panel covered ..." with its "text ..." lines, then "end". Only "end" when none is open.
const fs = require('node:fs');
const path = require('node:path');
const { FILE } = require('./position');

const FOLDER = path.dirname(FILE);
const EVERY = 100; // ms
const NOT_STATIONS = ['', 'Build Menu', 'Edna']; // where the wiki says other things are made

const names = (recipes) => [...new Set(recipes.map((r) => r.at))].filter((n) => !NOT_STATIONS.includes(n)).sort();

// { kind, classes, panels: [{ shown, texts }] }, or false when no station is open. Null while it's being written.
function parse(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.pop() !== 'end') return null;
  if (!lines[0]?.startsWith('open ')) return false;
  const panels = [];
  for (const line of lines) {
    if (line.startsWith('panel ')) panels.push({ shown: line.startsWith('panel shown'), texts: [] });
    else if (line.startsWith('text ')) panels.at(-1)?.texts.push(line.slice(5));
  }
  // The game leaves this in a part that it hasn't filled in, whatever station is open.
  for (const p of panels) p.texts = p.texts.filter((t, i) => !(t === 'Super Compost Bin' && p.texts[i + 1] === 'Sub text line here'));
  return { kind: lines[0].slice(5), classes: lines.filter((l) => l.startsWith('class ')).map((l) => l.slice(6)), panels };
}

// Without double letters, because the game writes "Jeweller's Bench" and the wiki "Jeweler's Bench".
const letters = (s) => s.toLowerCase().replace(/[^a-z]/g, '').replace(/(.)\1/g, '$1');
// "BP_BaseBuilding_JewelersBench_C" and "Jeweler's Bench" both have "jeweler" and "bench".
const words = (s) => s.replace(/['’]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean).map((w) => letters(w).replace(/s$/, ''));

// The name, null for a station that isn't recognised, or false for a screen that probably isn't a station.
// The title on the screen says it best. In other languages only the class is left to go by.
function recognise({ kind, classes, panels }, known) {
  const titles = (list) => [...new Set(list.map((p) => p.texts.map((t) => known.find((n) => letters(n) === letters(t))).find(Boolean)).filter(Boolean))];
  // A closed station's title can stay behind in a part that no longer shows.
  let found = titles(panels.filter((p) => p.shown));
  if (!found.length && kind !== 'other') found = titles(panels);
  if (found.length === 1 || (found.length && kind !== 'other')) return found[0];
  for (const name of classes) {
    const has = words(name);
    // The one with the most words, so that an Advanced Tannery isn't taken for a Tannery.
    const best = known.filter((n) => words(n).every((w) => has.includes(w))).sort((a, b) => words(b).length - words(a).length)[0];
    if (best) return best;
  }
  return kind === 'other' && !found.length ? false : null;
}

// tell({ name }) when a station opens, where the name is null if it isn't recognised, and tell(null) when it closes.
function watch(tell, known, folder = FOLDER) {
  let now = null;
  const timer = setInterval(() => {
    let seen = null;
    try { seen = parse(fs.readFileSync(path.join(folder, 'station.txt'), 'utf8')); } catch { return; /* no mod yet, or being written */ }
    if (seen === null) return;
    const name = seen && recognise(seen, known);
    const next = name === false ? null : { name };
    if (JSON.stringify(next) === JSON.stringify(now)) return;
    now = next;
    tell(now);
  }, EVERY);
  return { get: () => now, stop: () => clearInterval(timer) };
}

module.exports = { names, parse, recognise, watch };
