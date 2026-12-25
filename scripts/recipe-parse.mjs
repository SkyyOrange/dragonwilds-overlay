// Reads recipes and item details out of wiki pages.

// Splits "{{Name|a = 1|b = 2}}" at its own bars, leaving links and inner templates whole.
function fields(text) {
  const parts = [''];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const two = text.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; parts[parts.length - 1] += two; i++; }
    else if (two === '}}' || two === ']]') { depth--; parts[parts.length - 1] += two; i++; }
    else if (text[i] === '|' && !depth) parts.push('');
    else parts[parts.length - 1] += text[i];
  }
  const out = {};
  for (const part of parts.slice(1)) {
    const at = part.indexOf('=');
    // Two pages spell a field with a stray capital.
    if (at > 0) out[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).trim();
  }
  return out;
}

export function templates(text, name) {
  const found = [];
  const start = new RegExp(`\\{\\{\\s*(?:${name})\\s*(?=[|}\\n])`, 'gi');
  for (let m; (m = start.exec(text));) {
    let depth = 0;
    let i = m.index;
    for (; i < text.length; i++) {
      const two = text.slice(i, i + 2);
      if (two === '{{') { depth++; i++; } else if (two === '}}') { depth--; i++; if (!depth) break; }
    }
    if (!depth) found.push(fields(text.slice(m.index + 2, i - 1)));
  }
  return found;
}

export const plain = (text = '') => text
  .replace(/<!--.*?-->/gs, '').replace(/<ref.*?(<\/ref>|\/>)/gs, '').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '')
  .replace(/\{\{sic[^}]*\}\}/gi, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const number = (text) => { const n = parseFloat((text ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : null; };

// The amounts of experience that the wiki works out from a template, such as {{ConstructionXP|Build_Wall_Tier1}}.
export const xpTemplates = (text) => templates(text, 'Recipe').map((r) => r.skillxp ?? '').filter((x) => /^\{\{[^{}]*\}\}$/.test(x));

export function parseRecipes(page, text, xp = new Map()) {
  return templates(text, 'Recipe').flatMap((r) => {
    const out = plain(r.output1) || page;
    const mats = [];
    for (let i = 1; i <= 12; i++) {
      const name = plain(r[`mat${i}`]);
      const qty = number(r[`mat${i}qty`]) ?? 1;
      // A few pages list an ingredient that is no longer needed as 0.
      if (name && qty > 0) mats.push([name, qty]);
    }
    // Some pages keep an empty form for things whose recipe nobody has filled in.
    if (!mats.length) return [];
    return [{
      out, qty: number(r.output1qty) ?? 1, picture: plain(r.output1pic) || out, page,
      at: plain(r.facility), skill: plain(r.skill), xp: number(xp.get(r.skillxp) ?? r.skillxp),
      learn: plain(r.recipe), mats,
    }];
  });
}

export function parseItem(text) {
  const head = templates(text, 'Infobox (?:Item|Build)')[0] ?? {};
  return {
    type: plain(head.item_type ?? head.item_type1 ?? ''),
    group: plain(head.catalogue ?? head.catalogue1 ?? ''),
    about: plain(head.description ?? head.description1 ?? ''),
    picture: plain((head.image ?? head.image1 ?? '').replace(/^\[\[File:([^|\]]*).*$/s, '$1')).replaceAll('_', ' '),
  };
}

export function categorise(type, at) {
  if (at === 'Build Menu') return 'Buildings';
  if (/weapon|tool|arrow|bolt/i.test(type)) return 'Weapons and tools';
  if (/armour|cape|shield|trinket/i.test(type)) return 'Armour and jewellery';
  if (/food|drink|potion|consumable/i.test(type)) return 'Food and potions';
  return 'Materials';
}
