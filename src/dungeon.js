// Dungeon maps for the minimap. The optional game mod takes a picture from above of each square around the player,
// because neither the game nor the wiki has maps of the dungeons. This asks for those pictures, tidies them up and keeps them.
// dungeons.txt: "on minX maxX minY maxY end" with the edges of the surface map, or "off end".
// things.txt: "at x y" for the player, then "kind x y z" for each vault core, chest and anima vent, then "end". Written by the mod.
// dungeon\<x>_<y>.png: written by the mod, and deleted here once read.
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');
const { FILE } = require('./position');

const FOLDER = path.dirname(FILE);
const SQUARE = 2560; // game units, the same as in the mod
const SURFACE = [-11075, 408925, -117685, 302315]; // the edges of the surface map, as in renderer/app.js
const NAME = /^-?\d+_-?\d+$/;

function ask(on, folder = FOLDER) {
  // The mod can't create folders.
  fs.mkdirSync(path.join(folder, 'dungeon'), { recursive: true });
  // Version 4 of the mod goes by this name and takes its pictures sideways. It may run until the game is restarted.
  fs.rmSync(path.join(folder, 'dungeon.txt'), { force: true });
  fs.writeFileSync(path.join(folder, 'dungeons.txt'), on ? `on ${SURFACE.join(' ')} end\n` : 'off end\n');
}

// The game writes each picture over the last one in a bigger file, so anything can follow the end. Null while it isn't all there.
function wholePng(buffer) {
  for (let at = 8; at + 12 <= buffer.length;) {
    const next = at + 12 + buffer.readUInt32BE(at);
    if (next > buffer.length) return null;
    if (buffer.toString('latin1', at + 4, at + 8) === 'IEND') return buffer.subarray(0, next);
    at = next;
  }
  return null;
}

// The game counts light evenly and screens don't, which makes its colours look far too dark.
const LIGHTER = Uint8Array.from({ length: 256 }, (_, v) => Math.round(255 * (v / 255) ** (1 / 2.2)));

// The game saves every pixel as see-through, so go by the colour. Where there is nothing, it's black or one flat grey.
// filled: the part of the picture with something in it.
function tidy(png) {
  const { data, width, height } = png;
  const at = (x, y) => data.readUInt32BE((y * width + x) * 4) >>> 8;
  const empty = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = at(x, y);
    const grey = (c >> 16) === (c & 255) && ((c >> 8) & 255) === (c & 255);
    // At the edge of the empty part, only one neighbour on each axis has the same grey.
    const flat = grey && ((x > 0 && at(x - 1, y) === c) || (x < width - 1 && at(x + 1, y) === c))
      && ((y > 0 && at(x, y - 1) === c) || (y < height - 1 && at(x, y + 1) === c));
    if (c === 0 || flat) empty[y * width + x] = 1;
  }
  let filled = 0;
  for (let i = 0; i < empty.length; i++) {
    if (empty[i]) { data.fill(0, i * 4, i * 4 + 4); continue; }
    filled++;
    for (let k = 0; k < 3; k++) data[i * 4 + k] = LIGHTER[data[i * 4 + k]];
    data[i * 4 + 3] = 255;
  }
  return filled / empty.length;
}

// How bright what is in a tidy picture is, from 0 to 255.
function brightness({ data }) {
  let filled = 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]) { filled++; sum += (data[i] + data[i + 1] + data[i + 2]) / 3; }
  return filled ? sum / filled : 0;
}

const asUrl = (buffer) => `data:image/png;base64,${buffer.toString('base64')}`;

// tell({ name, url, light }) for each new picture. note(text) says what came in, for the log. store: where they are kept.
function watch({ tell, note, store, folder = FOLDER }) {
  const from = path.join(folder, 'dungeon');
  const tries = new Map(); // file -> how often it couldn't be read
  return setInterval(() => {
    let files;
    try { files = fs.readdirSync(from); } catch { return; }
    // One at a time, because this shares its thread with the mouse.
    const file = files.find((f) => f.endsWith('.png') && NAME.test(f.slice(0, -4)));
    if (!file) return;
    const full = path.join(from, file);
    const name = file.slice(0, -4);
    try {
      const raw = wholePng(fs.readFileSync(full));
      if (!raw) throw new Error('it has no end');
      const png = PNG.sync.read(raw);
      const filled = tidy(png);
      const light = brightness(png);
      note(`dungeon picture ${name}: ${Math.round(filled * 100)}% filled, light ${Math.round(light)}`);
      // An empty one says nothing, and may only not have loaded yet, so keep what there was.
      if (filled >= 0.01) {
        const buffer = PNG.sync.write(png, { deflateLevel: 1 });
        fs.mkdirSync(store, { recursive: true });
        fs.writeFileSync(path.join(store, file), buffer);
        tell({ name, url: asUrl(buffer), light });
      }
    } catch (e) {
      // Probably still being written. A damaged one shouldn't hold up the others for good.
      const count = (tries.get(file) ?? 0) + 1;
      tries.set(file, count);
      if (count < 10) return;
      note(`dungeon picture ${name} can't be used: ${e.message}`);
    }
    tries.delete(file);
    try { fs.rmSync(full, { force: true }); } catch { /* the game has it open, so next time */ }
  }, 200);
}

// The names of all kept pictures.
function list(store) {
  try { return fs.readdirSync(store).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).filter((n) => NAME.test(n)); } catch { return []; }
}

function load(store, name) {
  if (typeof name !== 'string' || !NAME.test(name)) return null;
  try {
    const buffer = fs.readFileSync(path.join(store, `${name}.png`));
    return { name, url: asUrl(buffer), light: brightness(PNG.sync.read(buffer)) };
  } catch { return null; }
}

const NEAR = 2500; // game units. What was this close to the player and isn't reported any more is really gone.

// Null while it's being written.
function parseThings(text) {
  const lines = text.trim().split('\n').map((l) => l.trim());
  const at = /^at (-?\d+) (-?\d+)$/.exec(lines[0]);
  if (!at || lines.at(-1) !== 'end') return null;
  const things = lines.slice(1, -1).map((l) => /^((?:core|chest|vent)(?:-[A-Za-z]+)?) (-?\d+) (-?\d+) (-?\d+)$/.exec(l)).filter(Boolean)
    .map(([, kind, x, y, z]) => [kind, Number(x), Number(y), Number(z)]);
  return { at: [Number(at[1]), Number(at[2])], things };
}

// The game only knows what is around the player, so what was seen before stays unless it should be in sight.
function mergeThings(known, { at, things }) {
  const key = ([kind, ...where]) => [kind.split('-')[0], ...where.map((v) => Math.round(v / 50))].join(' ');
  const now = new Map(known.filter(([, x, y]) => Math.hypot(x - at[0], y - at[1]) > NEAR).map((t) => [key(t), t]));
  for (const t of things) now.set(key(t), t);
  return [...now.values()].sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
}

// tell(list of [kind, x, y, z]) when it changes. Returns a function that gives the list. file: where it's kept.
function watchThings({ tell, file, folder = FOLDER }) {
  const from = path.join(folder, 'things.txt');
  let known = [];
  try { known = JSON.parse(fs.readFileSync(file, 'utf8')).filter((t) => Array.isArray(t) && typeof t[0] === 'string' && t.slice(1).every(Number.isFinite)); } catch { /* the first time */ }
  let last = null;
  const timer = setInterval(() => {
    let text;
    try { text = fs.readFileSync(from, 'utf8'); } catch { return; }
    if (text === last) return;
    const seen = parseThings(text);
    if (!seen) return;
    last = text;
    const now = mergeThings(known, seen);
    if (JSON.stringify(now) === JSON.stringify(known)) return;
    known = now;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(known));
    } catch { /* still shown for now */ }
    tell(known);
  }, 500);
  return { get: () => known, stop: () => clearInterval(timer) };
}

module.exports = { SQUARE, SURFACE, ask, tidy, watch, list, load, parseThings, mergeThings, watchThings };
