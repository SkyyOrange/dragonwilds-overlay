// Pure helpers that turn wiki pages into overlay data. Kept apart so they can be tested offline.

// Extent of the wiki's surface map in game units.
export const BOUNDS = { minX: -11075, maxX: 408925, minY: -117685, maxY: 302315 };

export function parseMarkers(text) {
  let list;
  try { list = JSON.parse(text); } catch { return { points: [], skipped: 1 }; }
  if (!Array.isArray(list)) return { points: [], skipped: 1 };
  const points = [];
  let skipped = 0;
  for (const m of list) {
    const x = Number(m?.x);
    const y = Number(m?.y);
    if (m?.x == null || m?.y == null || !(x >= BOUNDS.minX && x <= BOUNDS.maxX && y >= BOUNDS.minY && y <= BOUNDS.maxY)) {
      skipped++;
      continue;
    }
    const p = [Math.round(x), Math.round(y)];
    const label = plain(m.name ?? '');
    const desc = plain(m.description ?? m.Description ?? m.desc ?? '');
    if (label || desc) p.push(label);
    if (desc) p.push(desc);
    points.push(p);
  }
  return { points, skipped };
}

// "Net Fishing Spot (Brynmoor)" and its regional siblings are one thing to the player.
// The penguin shop's marker is named after the shop, but its page is named after its keeper.
export const mergeName = (name) => (name === "Facade's Front" ? 'Fishy Facade' : name.replace(/( \([^)]*\))+$/, ''));

const SKIP = /^(User:|test$|chests$|HealingPotionTest|Recipe|Treasure Chest \(The Rug Pull\)|Buried Treasure \(X Marks|Cow \(Cook|Patch \(|Snivelling|Pedestal)/;

export function classify(name, cats) {
  if (SKIP.test(name)) return null;
  const has = (...c) => c.some((x) => cats.includes(x));
  const as = (group, section) => ({ group, section });

  if (/ - The Merchant$|^(Saer - Elven Crafter|Postie Pete|Death|Facade's Front)$/.test(name)) return as('places', 'Merchants');
  if (/^(Swamp Tar|Swamp Weed|Dragon Tooth|Crumbling Well)$/.test(name)) return as('resources', 'Plants and food');
  if (name === 'Bloodwood Tree') return as('resources', 'Trees and wood');
  if (/Fishing Spot/.test(name)) return as('resources', 'Fishing');
  if (/Anima Vent|^Rune Essence/.test(name)) return as('resources', 'Runes');
  if (/ Salvage$/.test(name)) return as('resources', 'Salvage');
  if (has('Mining nodes')) return as('resources', 'Ore and stone');
  if (/^Skeletal /.test(name) || has('Monsters')) return as('mobs', has('Bosses') ? 'Bosses' : 'Creatures');
  if (/^Kalphite Queen Egg$/.test(name)) return as('mobs', 'Creatures');
  if (!has('Quest Items') && (has('Trees') && has('Resource nodes') || /^(Anima-Infused Bark|Thorny Irit Root|Thorny Vine)$/.test(name))) {
    return as('resources', 'Trees and wood');
  }
  if (has('Raw Ingredients', 'Resource nodes')
    || /^(Flax|Harralander|Marrentil|Snapdragon|Toadflax|Desert Weed|Fibrous Pipe Cactus|Animal Bone|Songstone)$/.test(name)) {
    return as('resources', 'Plants and food');
  }
  if (/^(Treasure Chest|Buried Treasure|Spectral Chest)/.test(name)) return as('places', 'Treasure');
  if (/^(Lodestone|Vaults|Fairy Rings|Agility Course|Ruined Altar|Lore Scraps|Penguin Hunting|Kebbit Burrow.*|Bramblemead Locations)$/.test(name)) {
    return as('places', 'Places');
  }
  return null;
}

export function plain(text) {
  return String(text)
    .replace(/<ref[^>]*\/>|<ref.*?<\/ref>/gs, '')
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/'{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Reads one top-level "|key = value" from a template's text.
export function field(text, key) {
  const m = text.match(new RegExp(`\\|\\s*${key}\\s*=([\\s\\S]*?)(?=\\|\\s*\\w+\\s*=|\\n\\s*\\}\\}|\\}\\}\\s*(?:\\n|$)|$)`));
  return m ? plain(m[1].replace(/\n\s*\*+\s*/g, '; ').replace(/^\s*[;*]+\s*/, '')) : '';
}

export function parseQuest(title, text, maps, info, questTitles) {
  const start = text.indexOf('{{Quest details');
  if (start < 0 || title.includes('/') || /\{\{Gone\}\}/i.test(text)) return null;
  const details = text.slice(start);

  // Locations come from the maps on the quest's page, then from people and objects filed under the quest.
  const names = new Set();
  for (const m of text.matchAll(/\{\{Map\|([^{}]*)\}\}/gi)) {
    for (const arg of m[1].split('|')) {
      if (/^\s*\w+\s*=/.test(arg)) continue;
      for (const n of arg.split(',')) names.add(n.trim());
    }
  }
  for (const [name, points] of maps) {
    const { cats } = info(name);
    if (cats.includes(title) && points.length <= 10 && !cats.includes('Quests')) names.add(name);
  }

  // Newer quest pages often have no map, but do name the person to speak to first.
  const startText = details.match(/\|\s*start\s*=([^\n]*)/)?.[1] ?? '';
  for (const m of startText.matchAll(/\[\[([^\]|]+)/g)) {
    const name = m[1].trim();
    if (maps.get(name)?.length <= 2) names.add(name);
  }

  const seen = new Set();
  const points = [];
  for (const name of names) {
    if (!maps.has(name)) continue;
    // Some pages borrow another quest's map just to show an area.
    if (name !== title && questTitles.has(name)) continue;
    for (const [x, y, label, desc] of maps.get(name)) {
      const key = `${x},${y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const p = [x, y, label || mergeName(name)];
      if (desc) p.push(desc);
      points.push(p);
    }
  }
  const kind = field(details, 'qtype');
  return { name: title, page: title, kind: kind || 'other', start: field(details, 'start'), needs: field(details, 'req'), points };
}
