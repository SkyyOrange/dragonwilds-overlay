// Rebuilds the marker icons: data/icons.png (a grid of pictures) and data/icons.json (which cell is what).
// Run with: npm run update-icons  (after npm run update-data, when new types appear)
import { readFileSync, writeFileSync } from 'node:fs';
import { cellFrom, chunk, picture, pictureUrls, query, writeSheet } from './wiki.mjs';

const CELL = 64;
const COLUMNS = 16;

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
// Only shown in dungeons, where the game mod finds them.
wanted.set('Vault Core', ['Vault Core.png']);
wanted.set('Blurite Ore Node', ['Blurite Ore Node.png', 'Blurite Ore.png']);

const urls = await pictureUrls([...wanted.values()].flat());
const files = new Map(); // file -> cell number
const cells = [];
const where = {};
const missing = [];
for (const [name, options] of wanted) {
  const file = options.find((f) => urls.has(f));
  if (!file) { missing.push(name); continue; }
  if (!files.has(file)) {
    files.set(file, cells.length);
    cells.push(cellFrom(await picture(urls.get(file)), CELL, true));
  }
  where[name] = files.get(file);
}

writeSheet(new URL('../data/icons.png', import.meta.url), cells, CELL, COLUMNS);
writeFileSync(new URL('../data/icons.json', import.meta.url), JSON.stringify({ cell: CELL, columns: COLUMNS, where }) + '\n');
console.log(`${cells.length} icons for ${Object.keys(where).length} kinds. No picture found for: ${missing.join(', ') || 'none'}`);
