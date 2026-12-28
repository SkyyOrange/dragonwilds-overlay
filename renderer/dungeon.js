// The part of the minimap that shows dungeons: pictures from the game mod, and a line where the player has walked.
/* global L */
(function () {
  const SQUARE = 2560; // game units, the same as in src/dungeon.js and the mod
  const NEAR = 10; // squares around the player that are loaded
  const STEP = 100; // game units between two points of the line
  const JUMP = 1500; // further than this is a teleport, not a walk
  const LONGEST = 5000; // points
  const LIGHT = 110; // how bright the pictures should be on average, out of 255

  function create(host, map, place) {
    const pane = map.createPane('dungeon');
    pane.style.zIndex = 250; // over the surface map, under the markers
    const pictures = new Map(); // name -> { layer, light }
    let kept = new Set(); // names that can be loaded
    let at = null; // the player, while in a dungeon
    let square = '';
    host.dungeonList().then((names) => { kept = new Set([...kept, ...names]); square = ''; look(); });

    const trail = L.polyline([[]], { pane: 'overlayPane', renderer: L.canvas({ padding: 0.4 }), interactive: false, color: '#f2c14e', weight: 3, opacity: 0.55 });
    let parts = [];
    let count = 0;

    const squareOf = (p) => [Math.floor(p.x / SQUARE), Math.floor(p.y / SQUARE)];
    const isNear = (name) => {
      if (!at) return false;
      const [x, y] = name.split('_').map(Number);
      const [px, py] = squareOf(at);
      return Math.max(Math.abs(x - px), Math.abs(y - py)) <= NEAR;
    };

    // The colours come without the game's light, and some dungeons are much darker than others.
    function brighten() {
      const lights = [...pictures.values()].map((p) => p.light).filter((v) => v > 0);
      const mean = lights.reduce((a, b) => a + b, 0) / (lights.length || 1);
      pane.style.filter = lights.length ? `brightness(${Math.min(Math.max(LIGHT / mean, 1), 6).toFixed(2)})` : '';
    }

    function put({ name, url, light }) {
      const [x, y] = name.split('_').map(Number);
      const old = pictures.get(name);
      if (old) { old.layer.setUrl(url); old.light = light; }
      else {
        const layer = L.imageOverlay(url, [[y * SQUARE, x * SQUARE], [(y + 1) * SQUARE, (x + 1) * SQUARE]], { pane: 'dungeon' });
        pictures.set(name, { layer: layer.addTo(map), light });
      }
      brighten();
      host.explain();
    }

    // Loads what is near and drops what isn't.
    function look() {
      const here = at && place.dungeons ? squareOf(at).join('_') : '';
      if (here === square) return;
      square = here;
      for (const [name, picture] of pictures) if (!here || !isNear(name)) { picture.layer.remove(); pictures.delete(name); }
      if (here) for (const name of kept) if (!pictures.has(name) && isNear(name)) {
        host.dungeonLoad(name).then((picture) => {
          // A newer one may have come in meanwhile.
          if (picture && square && !pictures.has(name) && isNear(name)) put(picture);
        });
      }
      host.explain();
    }

    function walk() {
      const last = parts.at(-1)?.at(-1);
      const far = last ? Math.hypot(at.x - last[1], at.y - last[0]) : Infinity;
      if (far < STEP) return;
      if (far > JUMP) parts.push([]);
      parts.at(-1).push([at.y, at.x]);
      if (++count > LONGEST) {
        parts[0].shift();
        if (!parts[0].length) parts = parts.slice(1);
        count--;
      }
      trail.setLatLngs(parts);
    }

    return {
      // where: the player while in a dungeon, otherwise null.
      setPlayer(where) {
        at = where;
        if (at && place.dungeons) { walk(); if (!map.hasLayer(trail)) trail.addTo(map); } else trail.remove();
        look();
      },
      show(picture) {
        kept.add(picture.name);
        if (place.dungeons && isNear(picture.name)) put(picture);
      },
      refresh() { this.setPlayer(at); },
      get empty() { return !pictures.size; },
    };
  }

  window.Dungeon = { create };
})();
