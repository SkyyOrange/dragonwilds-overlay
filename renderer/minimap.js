// The small map: can be moved, resized and zoomed, and follows the player when their position is known.
/* global L, Dungeon */
(function () {
  const SMALLEST = 180;
  const LARGEST = 900;
  const LEVEL = 250; // game units, as in dungeon.js. An enemy this much higher or lower than the player in a dungeon is on another level.

  // host: { crs, tiles, world, Mark, badgeRadius, refit, dungeonList, dungeonLoad, dungeonThings, iconOf, save } from app.js.
  // place: { x, y, w, h, zoom, lat, lng, on, follow, lodestones, enemies, dungeons, things, dungeonZoom }.
  function create(host, place) {
    const box = document.getElementById('mini');
    let player = null;
    const map = L.map('mini-map', {
      crs: host.crs, minZoom: 0, maxZoom: 7, zoomSnap: 0.25, wheelPxPerZoomLevel: 120,
      zoomControl: false, attributionControl: false, doubleClickZoom: false, boxZoom: false, keyboard: false, trackResize: false,
    });
    // Says why there is nothing to see, instead of showing plain grey.
    const note = document.getElementById('mini-note');
    let trouble = false;
    function explain() {
      const off = following() && inside && dungeon.empty;
      note.textContent = off ? `No map here. You're in a dungeon or off the surface map.`
        : trouble && !inside ? 'Some of the map didn\'t load. Trying again.' : '';
      note.hidden = !note.textContent;
    }
    let inside = false; // the player is in a dungeon, or anywhere else off the surface map
    host.tiles((value) => { trouble = value; explain(); }).addTo(map);
    const canvas = L.canvas({ padding: 0.4 });
    // It draws on the same canvas, because only the topmost one notices the mouse.
    const dungeon = Dungeon.create({ ...host, explain, canvas, markRadius: () => markRadius() }, map, place);
    const layers = new Map(); // entry id -> layer
    let radius = 0;
    let lodestones = { placed: [], permanent: [] }; // lists of [x, y, name]
    const stones = L.featureGroup().bindTooltip((mark) => mark.options.stone, { sticky: true, direction: 'top', offset: [0, -8] }).addTo(map);

    let near = []; // [id, x, y, z, name] of the enemies near the player
    const dots = new Map(); // id -> circle
    const foes = L.featureGroup().bindTooltip((dot) => dot.name, { sticky: true, direction: 'top', offset: [0, -8] }).addTo(map);

    const dotRadius = () => Math.max(3.5, markRadius() * 0.4);
    const markRadius = () => Math.round(host.badgeRadius(map.getZoom()) * 0.85);

    function layout() {
      place.w = Math.min(Math.max(place.w, SMALLEST), LARGEST, innerWidth);
      place.h = Math.min(Math.max(place.h, SMALLEST), LARGEST, innerHeight);
      if (place.round) {
        // A circle needs a square picture, below the title.
        const title = document.getElementById('mini-bar').offsetHeight + 8;
        place.w = Math.min(place.w, innerHeight - title);
        place.h = place.w + title;
      }
      box.classList.toggle('round', place.round);
      box.style.setProperty('--mini-alpha', place.opacity);
      // Always leave it fully on screen, whatever the screen's size is today.
      place.x = Math.min(Math.max(place.x, 0), innerWidth - place.w);
      place.y = Math.min(Math.max(place.y, 0), innerHeight - place.h);
      Object.assign(box.style, { left: `${place.x}px`, top: `${place.y}px`, width: `${place.w}px`, height: `${place.h}px` });
      host.refit(map);
    }

    function drag(handle, move) {
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        const start = { ...place, px: e.clientX, py: e.clientY };
        const onMove = (ev) => { move(start, ev.clientX - start.px, ev.clientY - start.py); layout(); };
        const onUp = () => {
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
          host.save();
        };
        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      });
    }
    drag(document.getElementById('mini-bar'), (s, dx, dy) => { place.x = s.x + dx; place.y = s.y + dy; });
    drag(document.getElementById('mini-size'), (s, dx, dy) => { place.w = Math.min(s.w + dx, innerWidth - s.x); place.h = Math.min(s.h + dy, innerHeight - s.y); });

    const followButton = document.getElementById('mini-follow');
    const following = () => place.follow && !!player;

    function showFollow() {
      followButton.hidden = !player;
      followButton.setAttribute('aria-pressed', place.follow);
      // Zooming with the wheel should keep the player in the middle.
      map.options.scrollWheelZoom = following() ? 'center' : true;
    }

    function centreOnPlayer() {
      if (following()) map.setView([player.y, player.x], map.getZoom(), { animate: false });
      explain();
    }

    function setFollow(value) {
      place.follow = value;
      showFollow();
      centreOnPlayer();
      host.save();
    }
    followButton.addEventListener('click', () => setFollow(!place.follow));
    map.on('dragstart', () => { if (following()) setFollow(false); });
    map.on('moveend', () => {
      const c = map.getCenter();
      // Dungeons are small, so they have their own zoom. The place on the surface is kept to go back to.
      if (inside) place.dungeonZoom = map.getZoom();
      else Object.assign(place, { lat: c.lat, lng: c.lng, zoom: map.getZoom() });
      // While following, this happens many times a second and there is nothing worth keeping.
      if (!following()) host.save();
    });
    map.on('zoomend', resize);

    function resize() {
      const r = markRadius();
      if (r === radius) return;
      radius = r;
      for (const layer of layers.values()) layer.eachLayer((m) => m.setRadius(r));
      stones.eachLayer((m) => m.setRadius(r));
      foes.eachLayer((m) => m.setRadius(dotRadius()));
      dungeon.resize(r);
    }

    function add(entry, color, tip) {
      const layer = L.featureGroup(entry.points.map((p) => {
        const mark = new host.Mark([p[1], p[0]], { renderer: canvas, radius: markRadius(), color, group: entry.group, icon: entry.icon });
        mark.point = p;
        return mark;
      }));
      layer.bindTooltip((mark) => tip(mark.point), { sticky: true, direction: 'top', offset: [0, -8] });
      layers.set(entry.id, layer.addTo(map));
      stones.bringToFront();
      foes.bringToFront();
    }

    // The game's own have a gold ring, and those that players placed a blue one, on top. They don't depend on what is ticked in the list.
    function drawLodestones() {
      stones.clearLayers();
      if (!place.lodestones) return;
      const put = ([x, y], color, title) => stones.addLayer(new host.Mark([y, x], { renderer: canvas, radius: markRadius(), color, group: 'places', icon: host.iconOf('Lodestone'), stone: title }));
      for (const p of lodestones.permanent) put(p, '#f2c14e', `Lodestone: ${p[2]}`);
      for (const p of lodestones.placed) put(p, '#4fd1ff', 'Placed lodestone');
      foes.bringToFront();
    }

    // Each enemy keeps its own dot, which moves.
    function drawEnemies() {
      const now = new Set();
      for (const [id, x, y, z, name] of place.enemies ? near : []) {
        now.add(id);
        let dot = dots.get(id);
        if (!dot) {
          dot = L.circleMarker([y, x], { renderer: canvas, radius: dotRadius(), color: '#0c100d', weight: 1.5, fillColor: '#ff3b30', enemy: true });
          dots.set(id, dot);
          foes.addLayer(dot);
        } else if (dot.getLatLng().lat !== y || dot.getLatLng().lng !== x) dot.setLatLng([y, x]);
        dot.name = name;
        const strength = inside && player && Math.abs(z - player.z) > LEVEL ? 0.35 : 1;
        if (dot.options.fillOpacity !== strength) dot.setStyle({ fillOpacity: strength, opacity: strength });
      }
      for (const [id, dot] of dots) if (!now.has(id)) { foes.removeLayer(dot); dots.delete(id); }
    }

    function setEnemies(list) { near = list; drawEnemies(); }

    function setLodestones(all) { lodestones = all; drawLodestones(); }

    function remove(id) {
      layers.get(id)?.remove();
      layers.delete(id);
    }

    function setPlayer(value) {
      const had = !!player;
      player = value;
      const now = !!player && !host.world.contains([player.y, player.x]);
      if (now !== inside) {
        const { lat, lng, zoom, dungeonZoom } = place;
        inside = now;
        map.getContainer().classList.toggle('inside', inside);
        if (!inside) map.setView([lat, lng], zoom, { animate: false });
        else if (place.follow) map.setView([player.y, player.x], dungeonZoom, { animate: false });
      }
      dungeon.setPlayer(inside ? player : null);
      if (had !== !!player) showFollow();
      centreOnPlayer();
    }

    let previewing = false; // shown to be arranged, even if it's switched off

    function setOn(value) {
      place.on = value;
      box.hidden = !value && !previewing;
      if (!box.hidden) layout();
    }

    function preview(value) {
      previewing = value;
      setOn(place.on);
    }

    if (place.x == null) Object.assign(place, { x: innerWidth - place.w - 16, y: 80 });
    map.setView([place.lat, place.lng], place.zoom, { animate: false });
    radius = markRadius();
    setOn(place.on);
    showFollow();
    // It may have been hidden while it was laid out, and then could only be measured now.
    new ResizeObserver(() => host.refit(map)).observe(map.getContainer());
    addEventListener('resize', () => { if (!box.hidden) layout(); });
    return { map, add, remove, layout, setFollow, resize: () => { radius = 0; resize(); }, setPlayer, setOn, preview, setLodestones, drawLodestones, setEnemies, drawEnemies, place, dungeon };
  }

  window.Minimap = { create };
})();
