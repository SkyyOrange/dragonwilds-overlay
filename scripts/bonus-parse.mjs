// Works out what a thing does for the player, out of its wiki page: food values, perks, combat stats and set bonuses.
import { plain, templates } from './recipe-parse.mjs';

const NAMES = /\b(xp|guthix|saradomin|zamorak|elidinis|velgar|imaru|fuzan|pharaoh)\b/gi;

// The game writes its key words in capitals. "REDUCES the STAMINA cost" -> "Reduces the stamina cost"
export function calm(text) {
  const low = plain(text).replace(/\b[A-Z]{2,}(?:'S)?\b/g, (w) => w.toLowerCase()).replace(/\bSkill\b/g, 'skill')
    .replace(NAMES, (w) => (/^xp$/i.test(w) ? 'XP' : w[0].toUpperCase() + w.slice(1).toLowerCase()));
  return low.replace(/(^|[.!?]\s+)([a-z])/g, (m, before, letter) => before + letter.toUpperCase());
}

// A perk's text, with links under the page's own name: one says "[[Prayer|ARTISAN]]".
export const perkText = (text) => calm(text.replace(/\[\[([^\]|]+)\|[^\]]*\]\]/g, '$1'));

// Effects that the wiki's stats only name. The words are the assistant's summary of each one's own wiki page.
const EXPLAINED = {
  Bleed: 'Hits build up bleed, which does its damage all at once when the meter is full',
  Burning: 'Hits build up burning, which does damage every second for a short time',
  Poison: 'Hits build up poison, which does damage over time',
  Lightness: 'Less fall damage, and the Windstep spell costs no runes',
  'Experienced Angler': '10% chance per catch not to use up a fish in the fishing spot',
};

// A list of effects, where some have a heading line above their text -> [[heading or '', text]]
export function effectsOf(text = '', perks = new Map()) {
  const blocks = text.replace(/<br\s*\/?>\s*/gi, '\n').split(/\n\s*\n|\n(?=\s*\*)/);
  return blocks.flatMap((block) => {
    const lines = block.replace(/^\s*\*/, '').split('\n').map((l) => calm(l).replace(/^:|:$/g, '')).filter(Boolean);
    if (!lines.length) return [];
    if (lines.length > 1) return [[lines[0], lines.slice(1).map((l) => l.replace(/([^.!?])$/, '$1.')).join(' ').replace(/\.$/, '')]];
    const known = perks.get(lines[0]) ?? EXPLAINED[lines[0]];
    return [known ? [lines[0], known] : ['', lines[0]]];
  });
}

const seconds = (text) => { const m = plain(text).match(/^(\d+)(?: seconds)?$/); return m ? Number(m[1]) : 0; };

// perks: name -> what it does. Gives { stats: [[label, value]], effects: [[name, text, seconds]], set: [text] },
// without the parts that are empty, or null when the page says nothing.
export function bonusesOf(text, perks) {
  const [item = {}] = templates(text, 'Infobox Item');
  const [gear = {}] = templates(text, 'Infobox (?:Weapon|Armour|Trinket|Tool)');
  const stats = [];
  const add = (label, value, signed) => {
    let v = plain(value).replace(/\s*-\s*(?=\d)/g, (m, at) => (at ? '–' : '-'));
    if (!v || /^(?:[+-]?0+(?: \D*)?|no)$/i.test(v)) return;
    if (signed) v = v.replace(/^(?=\d)/, '+');
    stats.push([label, v]);
  };
  // One page has its duration in the health field, and another has a word around its number.
  const amount = (value) => (/second/.test(value ?? '') ? '' : plain(value).match(/[+-]?\d+/)?.[0]);
  add('Health', amount(item.health), true);
  add('Sustenance (hunger)', amount(item.sustenance), true);
  add('Hydration (thirst)', amount(item.hydration), true);
  add('Power level', gear.power);
  add('Damage', gear.basedmg && `${gear.basedmg} ${gear.damagetype ?? ''}`);
  add('Extra damage', gear.additionaldmg);
  add('Rune damage', gear.runedamage);
  add('Block', gear.block);
  add('Melee defence', gear.meleedefence);
  add('Ranged defence', gear.rangeddefence ?? gear.rangedefence);
  add('Magic defence', gear.magicdefence);
  // On trinkets this field holds what the trinket itself weighs.
  if (!templates(text, 'Infobox Trinket').length) add('Carry weight', gear.carryweight);
  add('Durability', gear.durability?.replace(/,/g, '').replace(/\B(?=(\d{3})+$)/g, ','));

  const effects = [];
  for (const p of templates(text, 'Infobox Bonus Perk')) {
    for (const n of ['', '1', '2', '3', '4']) {
      const name = plain(p[`perk${n}`]);
      if (!name) continue;
      const does = p[`perkdesc${n}`] ? effectsOf(p[`perkdesc${n}`]).flat().filter(Boolean).map((t) => t.replace(/\.$/, '')).join('. ') : perks.get(name) ?? '';
      effects.push([name.replace(/ \(perk\)$/, ''), does, seconds(p[`duration${n}`])]);
    }
  }
  effects.push(...effectsOf(gear.specialeffect, perks).map((e) => [...e, 0]));
  if (gear.specialaction) {
    const [, name, cost] = plain(gear.specialaction.replace(/\[\[File:[^\]]*\]\]/gi, '')).match(/^(.*?)\s*(?:\(\s*(\d+)\s*\))?$/);
    // One page says 3 where the others of its kind say 25 or 33, so such small numbers are left out.
    if (name) effects.push(['Special attack', cost >= 10 ? `${name}, uses ${cost}% of the special attack bar` : name, 0]);
  }
  for (const p of templates(text, 'Prayer info')) {
    const at = plain(p.facility).split(/,\s*/).join(' or ');
    if (p.record === 'offering' && p.basexp) effects.push(['Prayer', `Gives ${p.basexp} Prayer XP, before any bonuses`, 0]);
    else if (p.xpbonus) effects.push(['Prayer', `+${p.xpbonus}% of the base XP from offerings${at ? `, when used in: ${at}` : ''}`, 0]);
  }
  const set = [1, 2, 3, 4, 5].map((n) => calm(gear[`setbonus${n}`])).filter(Boolean);

  const out = { ...(stats.length && { stats }), ...(effects.length && { effects }), ...(set.length && { set }) };
  return Object.keys(out).length ? out : null;
}
