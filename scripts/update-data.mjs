// Rebuilds data/markers.json from the RuneScape: Dragonwilds Wiki.
// Run with: npm run update-data
import { writeFileSync } from 'node:fs';
import { classify, mergeName, parseMarkers, parseQuest } from './wiki-parse.mjs';

const API = 'https://dragonwilds.runescape.wiki/api.php';
const HEADERS = { 'User-Agent': 'dragonwilds-map-overlay-data-builder' };

async function query(params) {
  const body = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params });
  const res = await fetch(API, { method: 'POST', body, headers: HEADERS });
  if (!res.ok) throw new Error(`Wiki answered ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`Wiki error: ${json.error.info}`);
  return json;
}

async function* queryAll(params) {
  let cont = {};
  do {
    const json = await query({ ...params, ...cont });
    yield json.query;
    cont = json.continue;
  } while (cont);
}

const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

async function contents(titles) {
  const out = new Map();
  for (const part of chunk(titles, 50)) {
    for await (const q of queryAll({ prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: part.join('|') })) {
      for (const p of q.pages) if (p.revisions) out.set(p.title, p.revisions[0].slots.main.content);
    }
  }
  return out;
}

async function categoriesOf(names) {
  const cats = new Map();
  const redirects = new Map();
  for (const part of chunk(names, 50)) {
    for await (const q of queryAll({ prop: 'categories', cllimit: 'max', redirects: '1', titles: part.join('|') })) {
      for (const r of q.redirects ?? []) redirects.set(r.from, r.to);
      for (const p of q.pages) {
        if (p.missing) continue;
        const list = cats.get(p.title) ?? [];
        for (const c of p.categories ?? []) list.push(c.title.replace(/^Category:/, ''));
        cats.set(p.title, list);
      }
    }
  }
  return (name) => {
    const page = redirects.get(name) ?? name;
    return { page: cats.has(page) ? page : null, cats: cats.get(page) ?? [] };
  };
}

const titles = [];
for await (const q of queryAll({ list: 'allpages', apnamespace: '828', apprefix: 'Map/', aplimit: 'max' })) {
  for (const p of q.allpages) if (p.title.endsWith('.json')) titles.push(p.title);
}
const raw = await contents(titles);
const maps = new Map();
let dropped = 0;
for (const [title, text] of raw) {
  const { points, skipped } = parseMarkers(text);
  dropped += skipped;
  maps.set(title.replace(/^Module:Map\//, '').replace(/\.json$/, ''), points);
}
const info = await categoriesOf([...maps.keys()]);

const types = new Map();
const unclassified = [];
for (const [name, points] of maps) {
  const { page, cats } = info(name);
  const kind = classify(name, cats);
  if (!kind) { unclassified.push(name); continue; }
  const id = mergeName(name);
  const type = types.get(id) ?? { name: id, ...kind, page: page ?? null, points: [], seen: new Set() };
  type.page ??= page;
  for (const p of points) {
    const key = `${p[0]},${p[1]}`;
    if (!type.seen.has(key)) { type.seen.add(key); type.points.push(p); }
  }
  types.set(id, type);
}

const questTitles = [];
for await (const q of queryAll({ list: 'categorymembers', cmtitle: 'Category:Quests', cmnamespace: '0', cmlimit: 'max' })) {
  questTitles.push(...q.categorymembers.map((p) => p.title));
}
const questPages = await contents(questTitles);
const quests = [];
for (const [title, text] of questPages) {
  const quest = parseQuest(title, text, maps, info, new Set(questTitles));
  if (quest) quests.push(quest);
}

const byName = (a, b) => a.name.localeCompare(b.name, 'en');
const data = {
  source: 'https://dragonwilds.runescape.wiki',
  license: 'CC BY-NC-SA 3.0',
  generated: new Date().toISOString().slice(0, 10),
  types: [...types.values()].filter((t) => t.points.length).map(({ seen, ...t }) => t).sort(byName),
  quests: quests.sort(byName),
};
if (data.types.length < 100 || data.quests.length < 20) throw new Error('Far fewer entries than expected. Not saving.');
writeFileSync(new URL('../data/markers.json', import.meta.url), JSON.stringify(data) + '\n');

const count = (group) => data.types.filter((t) => t.group === group).reduce((n, t) => n + t.points.length, 0);
console.log(`resources ${count('resources')}, mobs ${count('mobs')}, places ${count('places')}, quests ${data.quests.length}`);
console.log(`quests with no mapped location: ${data.quests.filter((q) => !q.points.length).map((q) => q.name).join(', ')}`);
console.log(`dropped ${dropped} points outside the surface map or malformed`);
console.log(`not shown as their own type: ${unclassified.join(', ')}`);
