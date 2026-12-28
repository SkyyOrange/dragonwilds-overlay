// Dungeon maps for the minimap. The optional game mod takes a picture from above of each square around the player,
// because neither the game nor the wiki has maps of the dungeons. This asks for those pictures, tidies them up and keeps them.
// dungeons.txt: "on minX maxX minY maxY end" with the edges of the surface map, or "off end".
// things.txt: "at x y" for the player, then "kind x y z" for each vault core, chest, anima vent and ore node, then "end". Written by the mod.
// dungeon\<x>_<y>_<z>.png: written by the mod, and deleted here once read. z is how high the player was.
// dungeon\<x>_<y>_<z>_under.png: written just before it, from below the player's floor. It shows only what is on lower levels.
// dungeon-kept.txt: the names of the kept pictures and then "end", so that the mod doesn't take those again.
// Mods before version 7 write <x>_<y>.png, whatever the height.
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');
const { FILE } = require('./position');

const FOLDER = path.dirname(FILE);
const SQUARE = 2560; // game units, the same as in the mod
const SURFACE = [-11075, 408925, -117685, 302315]; // the edges of the surface map, as in renderer/app.js
const NAME = /^-?\d+_-?\d+(?:_-?\d+)?$/;
const SAME = 150; // game units. Pictures of a square from heights closer than this replace each other.

function ask(on, folder = FOLDER) {
  // The mod can't create folders.
  fs.mkdirSync(path.join(folder, 'dungeon'), { recursive: true });
  // Version 4 of the mod goes by this name and takes its pictures sideways. It may run until the game is restarted.
  fs.rmSync(path.join(folder, 'dungeon.txt'), { force: true });
  fs.writeFileSync(path.join(folder, 'dungeons.txt'), on ? `on ${SURFACE.join(' ')} end\n` : 'off end\n');
}

// store: where the pictures are kept.
function tellKept(store, folder = FOLDER) {
  fs.writeFileSync(path.join(folder, 'dungeon-kept.txt'), `${[...list(store), 'end'].join('\n')}\n`);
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

const LOWER = 254; // how opaque lower levels are. It can't be seen, but tells them from the player's level.
const AROUND = 3; // pixels on each side that are compared too, because single ones can be alike by chance

// Makes what is on lower levels dark and blue. raw and under: both pictures' data as the game made them. png: the first one, tidy.
// Returns how much of what is there is lower.
function dimLower(png, raw, under) {
  const { data, width, height } = png;
  // Sums of everything above and left, to count any rectangle at once.
  const row = width + 1;
  const there = new Uint32Array(row * (height + 1));
  const same = new Uint32Array(row * (height + 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const is = data[i + 3] ? 1 : 0;
    const alike = is && Math.abs(raw[i] - under[i]) <= 1 && Math.abs(raw[i + 1] - under[i + 1]) <= 1 && Math.abs(raw[i + 2] - under[i + 2]) <= 1 ? 1 : 0;
    const to = (y + 1) * row + x + 1;
    there[to] = there[to - 1] + there[to - row] - there[to - row - 1] + is;
    same[to] = same[to - 1] + same[to - row] - same[to - row - 1] + alike;
  }
  let lower = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (!data[i + 3]) continue;
    const [a, b] = [Math.max(y - AROUND, 0) * row, Math.min(y + AROUND + 1, height) * row];
    const [l, r] = [Math.max(x - AROUND, 0), Math.min(x + AROUND + 1, width)];
    const sum = (s) => s[b + r] - s[a + r] - s[b + l] + s[a + l];
    if (sum(same) < 0.7 * sum(there)) continue;
    lower++;
    const light = (data[i] + data[i + 1] + data[i + 2]) / 3;
    data[i] = light * 0.28;
    data[i + 1] = light * 0.4;
    data[i + 2] = light * 0.62;
    data[i + 3] = LOWER;
  }
  return lower / (there.at(-1) || 1);
}

// How bright what is in a tidy picture is, from 0 to 255. Lower levels don't count.
function brightness({ data }) {
  let filled = 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 255) { filled++; sum += (data[i] + data[i + 1] + data[i + 2]) / 3; }
  return filled ? sum / filled : 0;
}

// The kept pictures that a new one replaces: of the same square from about the same height, or from before heights were known.
function replaced(name, names) {
  const [x, y, z] = name.split('_').map(Number);
  return names.filter((other) => {
    const [ox, oy, oz] = other.split('_').map(Number);
    return other !== name && ox === x && oy === y && (oz === undefined || Math.abs(oz - z) < SAME);
  });
}

const asUrl = (buffer) => `data:image/png;base64,${buffer.toString('base64')}`;

// tell({ name, url, light, gone }) for each new picture. gone: the names of those it replaces. note(text) says what came in, for the log. store: where they are kept.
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
      let under = null;
      try { under = PNG.sync.read(wholePng(fs.readFileSync(path.join(from, `${name}_under.png`)))); } catch { /* from an older mod */ }
      const before = Buffer.from(png.data);
      const filled = tidy(png);
      const lower = under?.data.length === before.length ? dimLower(png, before, under.data) : null;
      const light = brightness(png);
      note(`dungeon picture ${name}: ${Math.round(filled * 100)}% filled, light ${Math.round(light)}${lower === null ? '' : `, ${Math.round(lower * 100)}% lower`}`);
      // An empty one says nothing, and may only not have loaded yet, so keep what there was.
      if (filled >= 0.01) {
        const buffer = PNG.sync.write(png, { deflateLevel: 1 });
        fs.mkdirSync(store, { recursive: true });
        fs.writeFileSync(path.join(store, file), buffer);
        const gone = replaced(name, list(store));
        for (const other of gone) fs.rmSync(path.join(store, `${other}.png`), { force: true });
        tell({ name, url: asUrl(buffer), light, gone });
        tellKept(store, folder);
      }
    } catch (e) {
      // Probably still being written. A damaged one shouldn't hold up the others for good.
      const count = (tries.get(file) ?? 0) + 1;
      tries.set(file, count);
      if (count < 10) return;
      note(`dungeon picture ${name} can't be used: ${e.message}`);
    }
    tries.delete(file);
    try {
      fs.rmSync(full, { force: true });
      fs.rmSync(path.join(from, `${name}_under.png`), { force: true });
    } catch { /* the game has it open, so next time */ }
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
  const things = lines.slice(1, -1).map((l) => /^((?:core|chest|vent|ore)(?:-[A-Za-z]+)?) (-?\d+) (-?\d+) (-?\d+)$/.exec(l)).filter(Boolean)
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

module.exports = { SQUARE, SURFACE, ask, tellKept, tidy, dimLower, replaced, watch, list, load, parseThings, mergeThings, watchThings };
