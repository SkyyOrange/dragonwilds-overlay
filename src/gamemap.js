// Hands the chosen markers to the optional game mod, which puts them on the game's own map.
// icons.txt: "revision size", then "picture x y" for each marker, then "end".
// icons-shown.txt, written by the mod: "revision count ok|failed end".
const fs = require('node:fs');
const path = require('node:path');
const { FILE } = require('./position');

const FOLDER = path.dirname(FILE);
const MOST = 1500; // the game slows down with too many icons on its map

function format({ revision, size, points }) {
  return [`${revision} ${size}`, ...points.map(([picture, x, y]) => `${picture} ${x.toFixed(1)} ${y.toFixed(1)}`), 'end', ''].join('\n');
}

function parseShown(text) {
  const m = /^(\d+) (\d+) (ok|failed) end\s*$/.exec(text);
  return m && { revision: Number(m[1]), count: Number(m[2]), ok: m[3] === 'ok' };
}

// pictures: PNG data URLs. points: [picture number, x, y]. Returns the revision to wait for.
function send({ size, pictures, points }, folder = FOLDER) {
  if (points.length > MOST) {
    send({ size, pictures: [], points: [] }, folder);
    return null;
  }
  const icons = path.join(folder, 'icons');
  fs.mkdirSync(icons, { recursive: true });
  const revision = Date.now();
  // New names each time, because the game may still have the old pictures open.
  for (const name of fs.readdirSync(icons)) fs.rmSync(path.join(icons, name), { force: true });
  pictures.forEach((url, i) => fs.writeFileSync(path.join(icons, `${revision}-${i}.png`), Buffer.from(url.split(',')[1], 'base64')));
  fs.writeFileSync(path.join(folder, 'icons.txt'), format({ revision, size, points }));
  return revision;
}

function watch(tell, folder = FOLDER) {
  let last = '';
  return setInterval(() => {
    let text;
    try { text = fs.readFileSync(path.join(folder, 'icons-shown.txt'), 'utf8'); } catch { return; }
    if (text === last) return;
    const shown = parseShown(text);
    if (!shown) return; // being written
    last = text;
    tell(shown);
  }, 200);
}

module.exports = { MOST, format, parseShown, send, watch };
