// The part of the minimap that shows dungeons: pictures from the game mod, a line where the player has walked,
// and the vault cores, chests, anima vents and ore nodes that the mod has seen there.
// Levels below the player are dark blue, and levels above are pale. Icons on other levels are faded and have an arrow.
/* global L */
(function () {
  const SQUARE = 2560; // game units, the same as in src/dungeon.js and the mod
  const NEAR = 10; // squares around the player that are loaded
  const LEVEL = 250; // game units. What is this much higher or lower than the player is on another level. Floors in vaults differ by 200s.
  const FEET = 90; // how far the player's feet are below where the game says they are
  const STEP = 100; // game units between two points of the line
  const JUMP = 1500; // further than this is a teleport, not a walk
  const LONGEST = 5000; // points
  const EDGE = 4; // game units that pictures overlap, or thin gaps show between them
  const LIGHT = 110; // how bright the pictures should be on average, out of 255

  function create(host, map, place) {
    // Over the surface map and under the markers. The player's level covers the others.
    const panes = { below: map.createPane('dungeon-below'), above: map.createPane('dungeon-above'), same: map.createPane('dungeon') };
    panes.below.style.zIndex = 230;
    panes.above.style.zIndex = 240;
    panes.same.style.zIndex = 250;
    const pictures = new Map(); // name -> { layer, light, level }, for those that show
    let kept = new Set(); // names that can be loaded
    let at = null; // the player, while in a dungeon
    let looked = null; // where the player was when the pictures were last chosen
    host.dungeonList().then((names) => { kept = new Set([...kept, ...names]); looked = null; look(); });

    map.createPane('trail').style.zIndex = 300;
    const line = (opacity) => L.polyline([], { pane: 'trail', renderer: L.canvas({ pane: 'trail', padding: 0.4 }), interactive: false, color: '#f2c14e', weight: 3, opacity });
    const trail = line(0.6);
    const faint = line(0.18); // on other levels
    let parts = []; // lists of [y, x, z]
    let count = 0;

    const squareOf = (p) => [Math.floor(p.x / SQUARE), Math.floor(p.y / SQUARE)];
    const levelOf = (z, from = at.z) => (z - from > LEVEL ? 'above' : from - z > LEVEL ? 'below' : 'same');

    // name -> level, for the pictures that should show: of each square the one closest to the player's level and the one above it.
    // What is below is already on the player's own, so that only shows where there is no other.
    function choose() {
      const best = new Map(); // "x_y level" -> { name, off }
      const [px, py] = squareOf(at);
      for (const name of kept) {
        const [x, y, z] = name.split('_').map(Number);
        if (Math.max(Math.abs(x - px), Math.abs(y - py)) > NEAR) continue;
        // Pictures from before heights were known say nothing about the level, so only use them if there is nothing else.
        const level = z === undefined ? 'below' : levelOf(z);
        const off = z === undefined ? Infinity : Math.abs(z - at.z);
        const key = `${x}_${y} ${level}`;
        if (!best.has(key) || off < best.get(key).off) best.set(key, { name, off });
      }
      const chosen = new Map();
      for (const [key, { name, off }] of best) {
        const [square, level] = key.split(' ');
        if (level === 'below' && (best.has(`${square} same`) || (off === Infinity && best.has(`${square} above`)))) continue;
        chosen.set(name, level);
      }
      return chosen;
    }

    // The colours come without the game's light, and some dungeons are much darker than others.
    function brighten() {
      const lights = [...pictures.values()].map((p) => p.light).filter((v) => v > 0);
      const mean = lights.reduce((a, b) => a + b, 0) / (lights.length || 1);
      const more = lights.length ? Math.min(Math.max(LIGHT / mean, 1), 6) : 1;
      panes.same.style.filter = `brightness(${more.toFixed(2)})`;
      panes.below.style.filter = `grayscale(1) brightness(${(more * 0.5).toFixed(2)}) sepia(1) hue-rotate(175deg) saturate(1.8)`;
      panes.above.style.filter = `grayscale(1) brightness(${(more * 1.5).toFixed(2)})`;
      panes.above.style.opacity = 0.3;
    }

    function drop(name) {
      pictures.get(name)?.layer.remove();
      pictures.delete(name);
    }

    function put({ name, url, light }, level) {
      const [x, y] = name.split('_').map(Number);
      const old = pictures.get(name);
      if (old?.level === level) { old.layer.setUrl(url); old.light = light; }
      else {
        drop(name);
        const layer = L.imageOverlay(url, [[y * SQUARE - EDGE, x * SQUARE - EDGE], [(y + 1) * SQUARE + EDGE, (x + 1) * SQUARE + EDGE]],
          { pane: { below: 'dungeon-below', above: 'dungeon-above', same: 'dungeon' }[level] });
        pictures.set(name, { layer: layer.addTo(map), light, level });
      }
      brighten();
      host.explain();
    }

    let things = []; // [kind, x, y, z]
    const marks = L.featureGroup();
    marks.bindTooltip((mark) => mark.options.title, { sticky: true, direction: 'top', offset: [0, -8] });
    const canvas = L.canvas({ padding: 0.4 });
    host.dungeonThings().then((list) => { if (!things.length) setThings(list); });

    function describe(kind) {
      const [what, rune] = kind.split('-');
      if (what === 'core') return { title: 'Vault core', icon: host.iconOf('Vault Core'), color: '#c792ea' };
      if (what === 'chest') return { title: 'Chest', icon: host.iconOf('Treasure Chest'), color: '#f2c14e' };
      if (what === 'ore') {
        // The wiki's names for them differ.
        const names = ['Ore Node', 'Node', 'Rock', 'Deposit'].map((n) => `${rune} ${n}`);
        const name = names.find((n) => host.iconOf(n) != null) ?? names[0];
        return { title: name, icon: host.iconOf(name), color: '#d98e5f' };
      }
      const title = rune ? `${rune} anima vent` : 'Anima vent';
      return { title, icon: host.iconOf(`${rune} Anima Vent`) ?? host.iconOf('Anima Vent'), color: '#5bc0eb' };
    }

    function drawThings() {
      marks.clearLayers();
      if (!at || !place.dungeons || !place.things) { marks.remove(); return; }
      // Ore first, so that the rarer things lie over it.
      for (const [kind, x, y, z] of [...things].sort((a, b) => b[0].startsWith('ore') - a[0].startsWith('ore'))) {
        if (Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) > NEAR * SQUARE) continue;
        const level = levelOf(z, at.z - FEET);
        const { title, ...look } = describe(kind);
        marks.addLayer(new host.Mark([y, x], { renderer: canvas, radius: host.markRadius(), group: 'places', ...look, level,
          title: level === 'same' ? title : `${title} (${level} you)` }));
      }
      marks.addTo(map);
    }

    function setThings(list) { things = list; drawThings(); }

    // Loads what should show and drops the rest.
    function look() {
      if (!at || !place.dungeons) {
        looked = null;
        drawThings();
        drawTrail();
        for (const name of [...pictures.keys()]) drop(name);
        host.explain();
        return;
      }
      if (looked && `${squareOf(looked)}` === `${squareOf(at)}` && Math.abs(looked.z - at.z) < 40) return;
      looked = { ...at };
      const now = looked;
      drawThings();
      drawTrail();
      const chosen = choose();
      const loading = [...chosen].filter(([name, level]) => pictures.get(name)?.level !== level).map(async ([name, level]) => {
        const picture = await host.dungeonLoad(name);
        // The player may have moved on meanwhile, or a newer picture may have come in.
        if (picture && looked === now && kept.has(name) && pictures.get(name)?.level !== level) put(picture, level);
      });
      // Only now, so that nothing flashes when the player changes levels.
      Promise.allSettled(loading).then(() => {
        if (looked !== now) return;
        const still = choose();
        for (const name of [...pictures.keys()]) if (!still.has(name)) drop(name);
        host.explain();
      });
      host.explain();
    }

    function drawTrail() {
      if (!at || !place.dungeons) { trail.remove(); faint.remove(); return; }
      const lines = { same: [], other: [] };
      for (const part of parts) {
        let last = null;
        for (const [i, [y, x, z]] of part.entries()) {
          const kind = levelOf(z) === 'same' ? 'same' : 'other';
          // Starts where the last one ended, or there would be a gap.
          if (kind !== last) lines[kind].push(i ? [part[i - 1].slice(0, 2)] : []);
          lines[kind].at(-1).push([y, x]);
          last = kind;
        }
      }
      trail.setLatLngs(lines.same).addTo(map);
      faint.setLatLngs(lines.other).addTo(map);
    }

    function walk() {
      const last = parts.at(-1)?.at(-1);
      const far = last ? Math.hypot(at.x - last[1], at.y - last[0]) : Infinity;
      if (far < STEP) return;
      if (far > JUMP) parts.push([]);
      parts.at(-1).push([at.y, at.x, at.z]);
      if (++count > LONGEST) {
        parts[0].shift();
        if (!parts[0].length) parts = parts.slice(1);
        count--;
      }
      drawTrail();
    }

    return {
      // where: the player while in a dungeon, otherwise null.
      setPlayer(where) {
        at = where;
        if (at && place.dungeons) walk();
        look();
      },
      show(picture) {
        for (const name of picture.gone ?? []) { kept.delete(name); drop(name); }
        kept.add(picture.name);
        if (!at || !place.dungeons) return;
        const chosen = choose();
        if (chosen.has(picture.name)) put(picture, chosen.get(picture.name));
        for (const name of [...pictures.keys()]) if (!chosen.has(name)) drop(name);
      },
      setThings,
      resize(r) { marks.eachLayer((m) => m.setRadius(r)); },
      refresh() { looked = null; this.setPlayer(at); },
      get empty() { return !pictures.size; },
    };
  }

  window.Dungeon = { create };
})();
