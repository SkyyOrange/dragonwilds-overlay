// Rebuilds the marker icons: data/icons.png (a grid of pictures) and data/icons.json (which cell is what).
// Run with: npm run update-icons  (after npm run update-data, when new types appear)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const CELL = 64;
const COLUMNS = 16;
const API = 'https://dragonwilds.runescape.wiki/api.php';
const HEADERS = { 'User-Agent': 'dragonwilds-map-overlay-data-builder' };
const require = createRequire(import.meta.url);
let cv = require('@techstark/opencv-js');
if (cv instanceof Promise) cv = await cv;
else if (!cv.Mat) await new Promise((done) => { cv.onRuntimeInitialized = done; });

// Where the wiki page's own picture isn't the best choice.
const CHOSEN = {
  'Rod Fishing Spot': 'Raw Trout', 'Net Fishing Spot': 'Raw Shrimp', 'Rune Essence Geyser': 'Rune Essence',
  'Air Anima Vent': 'Air Rune', 'Water Anima Vent': 'Water Rune', 'Earth Anima Vent': 'Earth Rune', 'Fire Anima Vent': 'Fire Rune',
  'Nature Anima Vent': 'Nature Rune', 'Law Anima Vent': 'Law Rune', 'Astral Anima Vent': 'Astral Rune',
  'Anima Vent': 'Wild Anima', 'Dead Tree': 'Dead Tree', 'Thorny Vine': 'Thorny Vine',
  'Metal Salvage': 'Iron Salvage Pile', 'Leather Salvage': 'Leather', 'Textile Salvage': 'Fine Cloth',
  'Black Knight Crusader': 'Elite Black Knight', 'Goblin Thug': 'Goblin Warrior', 'Lore Scraps': 'Lore Icon',
  'Ruined Altar': 'Ruined Altar (map icon)', 'Treasure Chest': 'Chest', 'Spectral Chest': 'Chest', 'Buried Treasure': 'Chest',
  'Penguin Hunting': 'Penguin (Sack)', 'Kalphite Queen Egg': 'Kalphite Queen', 'Bramblemead Locations': 'Map Icon (pin)',
};
const QUEST_ICONS = { 'quest:primary': 'Primary quest marker icon', 'quest:secondary': 'Secondary quest marker icon' };

async function query(params) {
  const body = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params });
  const res = await fetch(API, { method: 'POST', body, headers: HEADERS });
  if (!res.ok) throw new Error(`Wiki answered ${res.status}`);
  return (await res.json()).query;
}
const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

const { types } = JSON.parse(readFileSync(new URL('../data/markers.json', import.meta.url), 'utf8'));
const pages = new Map();
for (const part of chunk([...new Set(types.map((t) => t.page ?? t.name))], 50)) {
  const q = await query({ prop: 'pageimages|revisions', piprop: 'name', pilimit: '50', rvprop: 'content', rvslots: 'main', redirects: '1', titles: part.join('|') });
  for (const p of q.pages) {
    const text = p.revisions?.[0].slots.main.content ?? '';
    const file = text.match(/\|\s*image1?\s*=\s*(?:\[\[File:)?([^\n|\]]+\.png)/i)?.[1].trim();
    pages.set(p.title, { picture: file ?? p.pageimage, drop: text.match(/\{\{DropsLine[^}]*?name\s*=\s*([^|}\n]*)/i)?.[1].trim() });
  }
}

// For something you gather, the item you get is the clearest icon.
const wanted = new Map(); // type -> file names to try, best first
for (const t of types) {
  const { picture, drop } = pages.get(t.page ?? t.name) ?? {};
  const gather = t.group === 'resources';
  const list = [CHOSEN[t.name] && `${CHOSEN[t.name]}.png`, gather && drop && `${drop}.png`, picture, `${t.name}.png`];
  wanted.set(t.name, list.filter(Boolean).map((f) => f.replaceAll('_', ' ')));
}
for (const [id, file] of Object.entries(QUEST_ICONS)) wanted.set(id, [`${file}.png`]);

const urls = new Map();
for (const part of chunk([...new Set([...wanted.values()].flat())], 50)) {
  const q = await query({ prop: 'imageinfo', iiprop: 'url', iiurlwidth: '200', titles: part.map((f) => `File:${f}`).join('|') });
  for (const p of q.pages) if (p.imageinfo) urls.set(p.title.replace(/^File:/, ''), p.imageinfo[0].thumburl ?? p.imageinfo[0].url);
}

// Crops to the visible part, takes head and shoulders of tall figures, and centres it in a cell.
function cellFrom(png) {
  const { width: w, height: h, data } = png;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  let cw = x1 - x0 + 1;
  let ch = y1 - y0 + 1;
  if (ch > cw * 1.35) ch = Math.round(cw * 1.15);
  const solid = data[3] > 250 && data[(w - 1) * 4 + 3] > 250;
  if (solid) { const s = Math.min(cw, ch); x0 += (cw - s) >> 1; y0 += (ch - s) >> 1; cw = ch = s; }
  // Blend by opacity while shrinking, so see-through edges don't pick up dark fringes.
  const src = new cv.Mat(ch, cw, cv.CV_32FC4);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = ((y + y0) * w + x + x0) * 4;
    const a = data[i + 3] / 255;
    const o = (y * cw + x) * 4;
    for (let c = 0; c < 3; c++) src.data32F[o + c] = data[i + c] * a;
    src.data32F[o + 3] = data[i + 3];
  }
  const f = CELL / Math.max(cw, ch);
  const tw = Math.max(1, Math.round(cw * f));
  const th = Math.max(1, Math.round(ch * f));
  const out = new cv.Mat();
  cv.resize(src, out, new cv.Size(tw, th), 0, 0, f < 1 ? cv.INTER_AREA : cv.INTER_LINEAR);
  const cell = new Uint8Array(CELL * CELL * 4);
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const i = (y * tw + x) * 4;
    const o = ((y + ((CELL - th) >> 1)) * CELL + x + ((CELL - tw) >> 1)) * 4;
    const a = out.data32F[i + 3] / 255;
    for (let c = 0; c < 3; c++) cell[o + c] = a ? Math.min(255, Math.round(out.data32F[i + c] / a)) : 0;
    cell[o + 3] = Math.round(a * 255);
  }
  src.delete();
  out.delete();
  return cell;
}

const files = new Map(); // file -> cell number
const cells = [];
const where = {};
const missing = [];
for (const [name, options] of wanted) {
  const file = options.find((f) => urls.has(f));
  if (!file) { missing.push(name); continue; }
  if (!files.has(file)) {
    const res = await fetch(urls.get(file), { headers: HEADERS });
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    files.set(file, cells.length);
    cells.push(cellFrom(PNG.sync.read(Buffer.from(await res.arrayBuffer()))));
  }
  where[name] = files.get(file);
}

const sheet = new PNG({ width: COLUMNS * CELL, height: Math.ceil(cells.length / COLUMNS) * CELL });
cells.forEach((cell, n) => {
  for (let y = 0; y < CELL; y++) {
    const at = ((Math.floor(n / COLUMNS) * CELL + y) * sheet.width + (n % COLUMNS) * CELL) * 4;
    sheet.data.set(cell.subarray(y * CELL * 4, (y + 1) * CELL * 4), at);
  }
});
writeFileSync(new URL('../data/icons.png', import.meta.url), PNG.sync.write(sheet));
writeFileSync(new URL('../data/icons.json', import.meta.url), JSON.stringify({ cell: CELL, columns: COLUMNS, where }) + '\n');
console.log(`${cells.length} icons for ${Object.keys(where).length} kinds. No picture found for: ${missing.join(', ') || 'none'}`);
