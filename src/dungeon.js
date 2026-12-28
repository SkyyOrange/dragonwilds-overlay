// Dungeon maps for the minimap. The optional game mod takes a picture from above of each square around the player,
// because neither the game nor the wiki has maps of the dungeons. This asks for those pictures, tidies them up and keeps them.
// dungeon.txt: "on minX maxX minY maxY end" with the edges of the surface map, or "off end".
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
  fs.writeFileSync(path.join(folder, 'dungeon.txt'), on ? `on ${SURFACE.join(' ')} end\n` : 'off end\n');
}

// The game may save every pixel as see-through, so go by the colour: pure black is where there is nothing.
// filled: the part of the picture with something in it. light: how bright that is, from 0 to 255.
function tidy(png) {
  const { data } = png;
  let filled = 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const total = data[i] + data[i + 1] + data[i + 2];
    data[i + 3] = total > 3 ? 255 : 0;
    if (total > 3) { filled++; sum += total / 3; }
  }
  return { filled: filled / (data.length / 4), light: filled ? sum / filled : 0 };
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
      const png = PNG.sync.read(fs.readFileSync(full));
      const { filled, light } = tidy(png);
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
    fs.rmSync(full, { force: true });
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
    return { name, url: asUrl(buffer), light: tidy(PNG.sync.read(buffer)).light };
  } catch { return null; }
}

module.exports = { SQUARE, SURFACE, ask, tidy, watch, list, load };
