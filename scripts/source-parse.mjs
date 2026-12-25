// Works out where things come from, out of the wiki's drop and shop tables and its pages.
import { plain, templates } from './recipe-parse.mjs';

const LOOT = /^(Chest|Buried Treasure|Reward Pack|Plan Bundle)\b|(Chest|Pack|Supplies|Reliquary)$/;

export function kindOf(source, type, text = '') {
  if (/\(Farming\)$/.test(source)) return 'farm';
  if (LOOT.test(source)) return 'loot';
  if (type === 'combat' || /\{\{\s*Infobox Monster/i.test(text)) return 'mob';
  return 'gather';
}

// "Always", "1/57.1" and "20/100" -> a share from 0 to 1. Anything else, such as "Varies", -> null.
export function chance(rarity) {
  const text = String(rarity ?? '').replace(/[,\s]/g, '');
  if (/^always$/i.test(text)) return 1;
  const m = text.match(/^([\d.]+)\/([\d.]+)$/);
  return m && Number(m[2]) ? Math.min(1, Number(m[1]) / Number(m[2])) : null;
}

// A source can list the same item several times. Its best chance is the one worth knowing.
export function mergeDrops(rows) {
  const best = new Map();
  for (const row of rows) {
    const old = best.get(row.from);
    if (!old) best.set(row.from, { ...row });
    else {
      const differs = old.share !== row.share;
      if ((row.share ?? -1) > (old.share ?? -1)) Object.assign(old, row);
      if (differs) old.upTo = true;
    }
  }
  return [...best.values()].sort((a, b) => (b.share ?? -1) - (a.share ?? -1) || a.from.localeCompare(b.from, 'en'));
}

export function placesOf(text) {
  const places = [];
  for (const box of templates(text, 'Infobox (?:Monster|NPC|Resource Node|Scenery|Object|Item)')) {
    for (const [key, value] of Object.entries(box)) {
      if (!/^location\d*$/.test(key)) continue;
      for (const part of value.split(/\n|<br\s*\/?>|,/)) {
        const place = plain(part.replace(/\{\{[^{}]*\}\}/g, '')).replace(/^\*\s*/, '');
        if (place && place.length < 80 && !/^(unknown|none|n\/a|various)$/i.test(place) && !places.includes(place)) places.push(place);
      }
    }
  }
  return places;
}

const WHERE = /\b(found|find|obtain|gather|collect|mined|harvest|drop|bought|buy|purchas|sold|caught|catch|farmed|grown|grow|reward|acquir|chop|receiv|unlock|cut from|kill)/i;

// The sentences of a page's opening that say how to get the thing, or the whole opening if none do.
// first: only the first such sentence, and nothing if there is none.
export function hintFrom(text, first = false) {
  const at = text.search(/^.{0,40}'''/m);
  if (at < 0) return '';
  const opening = text.slice(at).split(/\n\s*(?:\n|==|\{\{|\[\[File)/)[0];
  const clean = plain(opening.replace(/\{\{(?:RSL|plink|plinkt?)\|([^{}|]*)[^{}]*\}\}/gi, ' $1').replace(/\{\{[^{}]*\}\}/g, '')).replace(/^\}+/, '');
  const sentences = clean.split(/(?<=[.!?])\s+(?=[A-Z])/);
  const useful = sentences.filter((s) => WHERE.test(s));
  if (first) return useful[0] ?? '';
  return (useful.length ? useful : sentences).join(' ');
}
