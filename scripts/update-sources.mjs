// Rebuilds data/sources.json, which says where the things in the recipe window are found, dropped or sold.
// Run with: npm run update-sources  (after npm run update-recipes)
import { readFileSync, writeFileSync } from 'node:fs';
import { ask, chunk, query } from './wiki.mjs';
import { plain, templates } from './recipe-parse.mjs';
import { chance, hintFrom, kindOf, mergeDrops, placesOf } from './source-parse.mjs';

const PART = 5000;
async function table(name, ...columns) {
  const rows = [];
  for (;;) {
    const list = columns.map((c) => `'${c}'`).join(',');
    const { bucket } = await ask({ action: 'bucket', query: `bucket('${name}').select(${list}).limit(${PART}).offset(${rows.length}).run()` });
    rows.push(...bucket);
    if (bucket.length < PART) return rows;
  }
}

// Page text by the name asked for, following redirects.
async function pagesOf(names) {
  const found = new Map();
  for (const part of chunk(names, 50)) {
    const q = await query({ prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: part.join('|') });
    const moved = new Map([...(q.normalized ?? []), ...(q.redirects ?? [])].map((r) => [r.from, r.to]));
    const texts = new Map(q.pages.map((p) => [p.title, p.revisions?.[0].slots.main.content]));
    for (const name of part) {
      let title = name;
      for (let i = 0; moved.has(title) && i < 5; i++) title = moved.get(title);
      if (texts.get(title)) found.set(name, { title, text: texts.get(title) });
    }
  }
  return found;
}

const { recipes } = JSON.parse(readFileSync(new URL('../data/recipes.json', import.meta.url), 'utf8'));
const made = new Set(recipes.flatMap((r) => [r.out, r.picture]));
const raw = new Set(recipes.flatMap((r) => r.mats.map((m) => m[0])).filter((n) => !made.has(n)));

const drops = new Map(); // item -> rows
for (const { item_name: item, json } of await table('dropsline', 'item_name', 'json')) {
  const d = JSON.parse(json);
  if (!drops.has(item)) drops.set(item, []);
  drops.get(item).push({ from: plain(d['Dropped from']), type: d['Drop type'], qty: String(d['Drop Quantity'] ?? ''), share: chance(d.Rarity) });
}
const shops = new Map();
for (const { sold_item: item, sold_item_json: json } of await table('storeline', 'sold_item', 'sold_item_json')) {
  const s = JSON.parse(json);
  if (s.Mode === 'buy') continue; // the merchant buys these from the player
  if (!shops.has(item)) shops.set(item, []);
  shops.get(item).push([s['Sold by'], s.Cost, s.Currency]);
}
if (drops.size < 300 || shops.size < 50) throw new Error('Far fewer drops or shops than expected. Not saving.');

const sources = await pagesOf([...new Set([...[...drops.values()].flat().map((d) => d.from), ...[...shops.values()].flat().map((s) => s[0])])]);
// Packs that monsters drop are opened for what is inside, so they need their own entry too.
const packs = [...new Set([...drops.values()].flat().map((d) => d.from))].filter((n) => drops.has(n));
const names = [...new Set([...recipes.map((r) => r.out), ...raw, ...packs])];
const pages = await pagesOf([...raw, ...packs]);

const items = {};
const unknown = [];
const places = {};
// Where a source is: its listed places, or else the first sentence of its page that says so.
const note = (name) => {
  if (name in places || /\(Farming\)$|Stump$|Fishing Spot$|Salvage$/.test(name)) return;
  const { text = '' } = sources.get(name) ?? {};
  const list = placesOf(text);
  const said = list.length ? '' : hintFrom(text, true);
  if (list.length || (said && said.length < 200)) places[name] = list.length ? list : [said];
};
for (const name of names) {
  const page = pages.get(name);
  // Some names lead to a page with another spelling, and the tables use both.
  const both = (map) => [...new Set([name, page?.title ?? name])].flatMap((n) => map.get(n) ?? []);
  const rows = both(drops);
  const sold = both(shops);
  const entry = {};
  if (rows.length) {
    entry.from = mergeDrops(rows).map((d) => [kindOf(d.from, d.type, sources.get(d.from)?.text), d.from, d.qty, d.share && Number(d.share.toPrecision(3)), ...(d.upTo ? [1] : [])]);
    for (const d of rows) note(d.from);
  }
  if (sold.length) { entry.sold = sold; for (const s of sold) note(s[0]); }
  if (page && !made.has(name)) {
    const boxes = templates(page.text, 'Infobox Item');
    const box = boxes.find((b) => b.image === `${name}.png`) ?? boxes[0];
    entry.type = plain(box?.item_type);
    entry.about = plain(box?.description);
    // An opening that doesn't say how to get it is only worth showing when nothing else is known.
    if (hintFrom(page.text, true) || !(rows.length || sold.length)) entry.hint = hintFrom(page.text);
    if (page.title !== name) entry.page = page.title;
  }
  if (!entry.from && !entry.sold && !entry.hint && raw.has(name)) unknown.push(name);
  for (const key of Object.keys(entry)) if (!entry[key]) delete entry[key];
  if (Object.keys(entry).length) items[name] = entry;
}

writeFileSync(new URL('../data/sources.json', import.meta.url), JSON.stringify({
  source: 'https://dragonwilds.runescape.wiki', licence: 'CC BY-NC-SA 3.0', generated: new Date().toISOString().slice(0, 10), places, items,
}) + '\n');
console.log(`${Object.keys(items).length} things with a source, ${Object.keys(places).length} sources with a place. Nothing known about: ${unknown.join(', ') || 'none'}`);
