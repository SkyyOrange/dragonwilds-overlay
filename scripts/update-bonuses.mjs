// Rebuilds data/bonuses.json, which says what the things in the recipe window do for the player.
// Run with: npm run update-bonuses  (after npm run update-recipes and npm run update-sources)
import { readFileSync, writeFileSync } from 'node:fs';
import { ask, pagesOf } from './wiki.mjs';
import { bonusesOf, perkText } from './bonus-parse.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const names = [...new Set([
  ...read('recipes').recipes.map((r) => r.page),
  ...Object.entries(read('sources').items).filter(([, s]) => s.type).map(([name, s]) => s.page ?? name),
])];

const { bucket } = await ask({ action: 'bucket', query: "bucket('perk').select('perk_name','perk_description').limit(5000).run()" });
const perks = new Map(bucket.map((p) => [p.perk_name, perkText(p.perk_description)]));
const pages = await pagesOf(names);

const items = {};
for (const name of names) {
  const found = pages.has(name) && bonusesOf(pages.get(name).text, perks);
  if (found) items[name] = found;
}
const count = Object.keys(items).length;
if (count < 350 || perks.size < 40) throw new Error(`Only ${count} things and ${perks.size} perks. Not saving.`);

writeFileSync(new URL('../data/bonuses.json', import.meta.url), JSON.stringify({
  source: 'https://dragonwilds.runescape.wiki', licence: 'CC BY-NC-SA 3.0', generated: new Date().toISOString().slice(0, 10), items,
}) + '\n');
const bare = Object.entries(items).flatMap(([name, b]) => (b.effects ?? []).filter((e) => !e[1]).map((e) => `${name}: ${e[0]}`));
console.log(`${count} things with bonuses. Effects without an explanation: ${bare.join(', ') || 'none'}`);
