// Rebuilds data/recipes.json and data/items.png from the RuneScape: Dragonwilds Wiki.
// Run with: npm run update-recipes
import { writeFileSync } from 'node:fs';
import { ask, cellFrom, chunk, picture, pictureUrls, query, writeSheet } from './wiki.mjs';
import { categorise, parseItem, parseRecipes, xpTemplates } from './recipe-parse.mjs';

const CELL = 48;
const COLUMNS = 40;

const pages = new Map();
let cont = {};
do {
  const json = await ask({
    action: 'query', generator: 'embeddedin', geititle: 'Template:Recipe', geinamespace: '0', geilimit: '50',
    prop: 'revisions', rvprop: 'content', rvslots: 'main', ...cont,
  });
  for (const p of json.query?.pages ?? []) if (p.revisions) pages.set(p.title, p.revisions[0].slots.main.content);
  cont = json.continue;
} while (cont);

const xp = new Map();
for (const part of chunk([...new Set([...pages.values()].flatMap(xpTemplates))], 40)) {
  const { expandtemplates } = await ask({ action: 'expandtemplates', prop: 'wikitext', text: part.join('\n@@\n') });
  expandtemplates.wikitext.split('@@').forEach((value, i) => xp.set(part[i], value.trim()));
}

const items = {};
const recipes = [];
for (const [page, text] of pages) {
  const item = parseItem(text);
  for (const r of parseRecipes(page, text, xp)) {
    recipes.push({ ...r, category: categorise(item.type, r.at), about: item.about, kind: item.group || item.type });
  }
}
recipes.sort((a, b) => a.out.localeCompare(b.out) || a.picture.localeCompare(b.picture));

// Ingredients that aren't made by a recipe still need their page's own picture.
const known = new Map([...pages].map(([page, text]) => [page, parseItem(text).picture]));
const raw = [...new Set(recipes.flatMap((r) => r.mats.map((m) => m[0])))].filter((n) => !known.has(n));
for (const part of chunk(raw, 50)) {
  const q = await query({ prop: 'pageimages', piprop: 'name', pilimit: '50', redirects: '1', titles: part.join('|') });
  const moved = new Map([...(q.normalized ?? []), ...(q.redirects ?? [])].map((r) => [r.from, r.to]));
  const image = new Map(q.pages.map((p) => [p.title, p.pageimage?.replaceAll('_', ' ')]));
  for (const name of part) {
    let title = name;
    while (moved.has(title)) title = moved.get(title);
    if (image.get(title)) known.set(name, image.get(title));
  }
}
const names = [...new Set([...recipes.map((r) => r.picture), ...recipes.map((r) => r.out), ...recipes.flatMap((r) => r.mats.map((m) => m[0]))])];
const options = new Map(names.map((n) => [n, [`${n}.png`, known.get(n)].filter((f) => /\.png$/i.test(f ?? ''))]));
for (const r of recipes) if (known.get(r.page)) options.get(r.picture).push(known.get(r.page));
const urls = await pictureUrls([...options.values()].flat());

const cells = [];
const cellOf = new Map();
const wanted = [...new Set([...options.values()].map((l) => l.find((f) => urls.has(f))).filter(Boolean))];
for (const part of chunk(wanted, 6)) {
  const got = await Promise.all(part.map((f) => picture(urls.get(f)).catch((e) => { console.log(`Skipped ${f}: ${e.message}`); })));
  part.forEach((f, i) => { if (got[i]) { cellOf.set(f, cells.length); cells.push(cellFrom(got[i], CELL, false)); } });
}
const missing = [];
for (const [name, list] of options) {
  const file = list.find((f) => cellOf.has(f));
  if (file) items[name] = cellOf.get(file);
  else missing.push(name);
}

writeSheet(new URL('../data/items.png', import.meta.url), cells, CELL, COLUMNS);
writeFileSync(new URL('../data/recipes.json', import.meta.url), JSON.stringify({
  source: 'https://dragonwilds.runescape.wiki', licence: 'CC BY-NC-SA 3.0', generated: new Date().toISOString().slice(0, 10),
  cell: CELL, columns: COLUMNS, pictures: items,
  recipes: recipes.map(({ xp: x, learn, about, ...r }) => ({ ...r, ...(x != null && { xp: x }), ...(learn && { learn }), ...(about && { about }) })),
}) + '\n');
console.log(`${recipes.length} recipes, ${cells.length} pictures. No picture for ${missing.length}: ${missing.slice(0, 40).join(', ')}`);
