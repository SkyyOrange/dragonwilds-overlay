// Rebuilds data/stations.json: what goes in the compost bins, incense burners and vessels, which have no recipes of their own on the wiki's pages.
// Adds the pictures that are missing to data/items.png and data/recipes.json, so run it after update-recipes.
// Run with: npm run update-stations
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { ask, cellFrom, picture, pictureUrls, writeSheet } from './wiki.mjs';

const at = (name) => new URL(`../data/${name}`, import.meta.url);
const table = async (query) => (await ask({ action: 'bucket', query })).bucket;

const recipes = [];
for (const row of await table("bucket('recipe').select('page_name','uses_facility','json').limit(5000).run()")) {
  const { facility, materials, output } = JSON.parse(row.json);
  if (!/^(Super |Ultra )?Compost Bin$/.test(facility)) continue;
  recipes.push({ at: facility, out: output.name, picture: output.name, qty: Number(output.quantity), mats: materials.map((m) => [m.name, Number(m.quantity)]) });
}
for (const row of await table("bucket('prayer').select('page_name','json').limit(500).run()")) {
  const { record_type: type, facilities, entity, xp_bonus: bonus } = JSON.parse(row.json);
  if (type !== 'consumable') continue;
  for (const facility of facilities) recipes.push({ at: facility, gives: `+${bonus}% Prayer XP`, bonus, mats: [[entity, 1]] });
}
recipes.sort((a, b) => a.at.localeCompare(b.at) || (a.bonus ?? 0) - (b.bonus ?? 0) || a.mats[0][0].localeCompare(b.mats[0][0]));

const data = JSON.parse(readFileSync(at('recipes.json'), 'utf8'));
const missing = [...new Set(recipes.flatMap((r) => [r.picture, ...r.mats.map((m) => m[0])]))].filter((n) => n && data.pictures[n] == null);
const urls = await pictureUrls(missing.map((n) => `${n}.png`));
const { cell: size, columns } = data;
const sheet = PNG.sync.read(readFileSync(at('items.png')));
const count = Math.max(...Object.values(data.pictures)) + 1;
const cells = Array.from({ length: count }, (_, n) => {
  const cell = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const from = ((Math.floor(n / columns) * size + y) * sheet.width + (n % columns) * size) * 4;
    cell.set(sheet.data.subarray(from, from + size * 4), y * size * 4);
  }
  return cell;
});
for (const name of missing.filter((n) => urls.has(`${n}.png`))) {
  data.pictures[name] = cells.length;
  cells.push(cellFrom(await picture(urls.get(`${name}.png`)), size, false));
}
if (cells.length > count) {
  writeSheet(at('items.png'), cells, size, columns);
  writeFileSync(at('recipes.json'), JSON.stringify(data) + '\n');
}
writeFileSync(at('stations.json'), JSON.stringify({
  source: 'https://dragonwilds.runescape.wiki', licence: 'CC BY-NC-SA 3.0', generated: new Date().toISOString().slice(0, 10),
  recipes: recipes.map(({ bonus, ...r }) => r),
}) + '\n');
console.log(`${recipes.length} entries, ${cells.length - count} new pictures. No picture for: ${missing.filter((n) => data.pictures[n] == null).join(', ') || 'none'}`);
