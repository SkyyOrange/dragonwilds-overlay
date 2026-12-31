/* global L, Align, Follow, Minimap, Pins, Recipes, Station, overlay */
const $ = (id) => document.getElementById(id);
const GROUPS = [['resources', 'Resources'], ['mobs', 'Mobs'], ['quests', 'Quests'], ['places', 'Places']];
const PALETTE = ['#f2c14e', '#5bc0eb', '#ef6f6c', '#8bd450', '#c792ea', '#ff9f4a', '#4ce0b3', '#f78fb3', '#b8c4ff', '#d9e76c', '#c98f5f', '#ffffff'];
const SHAPES = { // drawn in a -1..1 box
  resources: null, // circle
  mobs: [[0, -1.15], [1.15, 0], [0, 1.15], [-1.15, 0]],
  places: [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]],
  quests: Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 0.6 : 1.35;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }),
};

// ---- Map -----------------------------------------------------------------
// Same projection as the wiki's own Dragonwilds map, so its tiles and coordinates line up.
const UNITS = 420000;
const OFFSET = { x: 11075, y: 100800 + 16885 };
const SCALE = 384 / UNITS; // the whole map is 384 pixels wide at zoom 0
const crs = L.extend({}, L.CRS.Simple, {
  projection: L.Projection.LonLat,
  transformation: new L.Transformation(SCALE, SCALE * OFFSET.x, SCALE, SCALE * OFFSET.y),
});
const WORLD = L.latLngBounds([-OFFSET.y, -OFFSET.x], [UNITS - OFFSET.y, UNITS - OFFSET.x]);

const map = L.map('map', {
  crs, minZoom: -1, maxZoom: 8, zoomSnap: 0, wheelPxPerZoomLevel: 100,
  zoomControl: false, attributionControl: false, doubleClickZoom: false, boxZoom: false, trackResize: false,
});

// Measures a map again, keeping its centre. While hidden it has no size, and Leaflet would take that
// as the truth: one piece of map in the corner and nothing else.
function refit(m) {
  const { clientWidth: w, clientHeight: h } = m.getContainer();
  if (!w || !h) return;
  const centre = m.getCenter();
  m.invalidateSize({ animate: false, pan: false });
  m.setView(centre, m.getZoom(), { animate: false });
}

// Leaflet leaves a piece of map empty for good when its picture fails to load once, so ask for it again.
// onTrouble(true or false): whether pieces are missing right now.
function tiles(onTrouble = () => {}) {
  const layer = L.tileLayer('https://maps.runescape.wiki/dw/tiles/{z}/{x}_{y}.png', {
    bounds: WORLD, noWrap: true, minZoom: -1, maxZoom: 8, minNativeZoom: 0, maxNativeZoom: 4,
  });
  const failed = new Map(); // piece -> how often it failed
  const forget = ({ tile }) => { if (failed.delete(tile) && !failed.size) onTrouble(false); };
  layer.on('tileerror', ({ tile }) => {
    const times = (failed.get(tile) ?? 0) + 1;
    failed.set(tile, times);
    onTrouble(true);
    const { src } = tile;
    setTimeout(() => { if (failed.has(tile)) tile.src = src; }, Math.min(1000 * 2 ** (times - 1), 30000));
  });
  layer.on('tileload tileunload', forget);
  return layer;
}
tiles().addTo(map);
const canvas = L.canvas({ padding: 0.3 });

const Mark = L.CircleMarker.extend({
  // On the game's own map, nameOnGameMap does this instead.
  _containsPoint(p) { return !(this._map === map && namesOnGame()) && L.CircleMarker.prototype._containsPoint.call(this, p); },
  _updatePath() {
    const r = this._renderer;
    if (!r._drawing || this._empty()) return;
    const { x, y } = this._point;
    const picture = badge(this.options.icon, this.options.color, this.options.group, this._radius);
    const { level } = this.options;
    const other = level === 'above' || level === 'below'; // than the player, in a dungeon
    r._ctx.globalAlpha = other ? 0.6 : 1;
    r._ctx.drawImage(picture, x - picture.half, y - picture.half, picture.half * 2, picture.half * 2);
    r._ctx.globalAlpha = 1;
    if (other) arrow(r._ctx, x + this._radius * 0.8, y + this._radius * (level === 'above' ? -0.7 : 0.7), Math.max(this._radius * 0.55, 5), level === 'above' ? -1 : 1);
  },
});

// A triangle that points up (-1) or down (1).
function arrow(ctx, x, y, size, way) {
  ctx.beginPath();
  ctx.moveTo(x, y + size * way);
  ctx.lineTo(x - size, y - size * 0.7 * way);
  ctx.lineTo(x + size, y - size * 0.7 * way);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#0c100d';
  ctx.stroke();
  ctx.fillStyle = way < 0 ? '#ffffff' : '#6fb7ff';
  ctx.fill();
}

// ---- Icons ---------------------------------------------------------------
let icons; // { cell, columns, where }
const sheet = new Image();
const badges = new Map();

function trace(ctx, group, x, y, size) {
  const shape = SHAPES[group];
  ctx.beginPath();
  if (shape) {
    for (const [dx, dy] of shape) ctx.lineTo(x + dx * size, y + dy * size);
    ctx.closePath();
  } else ctx.arc(x, y, size, 0, Math.PI * 2);
}

// One marker picture, drawn once per size and colour and then stamped for every location.
function badge(icon, color, group, radius) {
  const key = `${icon}|${color}|${group}|${radius}`;
  if (badges.has(key)) return badges.get(key);
  if (badges.size > 400) badges.clear();
  const half = Math.ceil(radius + 3);
  const dpr = window.devicePixelRatio || 1;
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(half * 2 * dpr);
  c.half = half;
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  if (icon == null) {
    // No picture for this one, so a plain coloured shape stands in.
    trace(ctx, group, half, half, radius * 0.7);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(12,16,13,.85)';
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(half, half, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#e4dac3';
    ctx.fill();
    ctx.save();
    ctx.clip();
    const size = radius * 1.7;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sheet, (icon % icons.columns) * icons.cell, Math.floor(icon / icons.columns) * icons.cell, icons.cell, icons.cell,
      half - size / 2, half - size / 2, size, size);
    ctx.restore();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(12,16,13,.85)';
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  badges.set(key, c);
  return c;
}

// ---- State ---------------------------------------------------------------
let settings;
let entries = []; // one per resource, mob, quest or place type
let tab = 'resources';
let expanded = null;
let aligning = null;
let visible = true;
let watching = false; // looking for the game's map on the screen
let following = false; // and placing our map on it
const active = new Map(); // id -> { layer, color }

const badgeRadius = (zoom) => Math.round(Math.max(8, Math.min(15, 6 + zoom * 2)) * settings.markerSize);
const markRadius = () => badgeRadius(map.getZoom());
let mini;
let station;

function tooltip(entry, [, , label, desc]) {
  const el = document.createElement('div');
  const b = document.createElement('b');
  b.textContent = label || entry.name;
  el.append(b);
  const lines = [label && label !== entry.name ? entry.name : '', desc && desc !== label ? desc : ''].filter(Boolean);
  for (const text of lines) {
    const s = document.createElement('span');
    s.textContent = text;
    el.append(s, document.createElement('br'));
  }
  return el;
}

function enable(entry) {
  if (active.has(entry.id)) return;
  const uses = PALETTE.map((c) => [...active.values()].filter((a) => a.color === c).length);
  const color = PALETTE[uses.indexOf(Math.min(...uses))];
  const radius = markRadius();
  const layer = L.featureGroup(entry.points.map((p) => {
    const mark = new Mark([p[1], p[0]], { renderer: canvas, radius, color, group: entry.group, icon: entry.icon });
    mark.point = p;
    return mark;
  }));
  layer.bindTooltip((mark) => tooltip(entry, mark.point), { sticky: true, direction: 'top', offset: [0, -8] });
  layer.addTo(map);
  active.set(entry.id, { layer, color });
  mini.add(entry, color, (p) => tooltip(entry, p));
  sendToGame();
}

function disable(id) {
  active.get(id)?.layer.remove();
  active.delete(id);
  mini.remove(id);
  sendToGame();
}

function saveEnabled() {
  overlay.setSettings({ enabled: [...active.keys()] });
}

let lastRadius;
function resizeMarks() {
  const r = markRadius();
  for (const m of ping?.marks ?? []) m.setRadius(r);
  if (r === lastRadius) return;
  lastRadius = r;
  for (const { layer } of active.values()) layer.eachLayer((m) => m.setRadius(r));
}

// ---- List ----------------------------------------------------------------
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function swatch(entry) {
  if (entry.icon != null) {
    const pic = el('span', { className: 'pic' });
    pic.style.backgroundPosition = `${-(entry.icon % icons.columns) * 24}px ${-Math.floor(entry.icon / icons.columns) * 24}px`;
    return pic;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '-1.6 -1.6 3.2 3.2');
  svg.setAttribute('class', 'swatch');
  const path = document.createElementNS(ns, 'path');
  const shape = SHAPES[entry.group];
  path.setAttribute('d', shape ? `M${shape.map((p) => p.join(' ')).join('L')}Z` : 'M-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z');
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(path);
  return svg;
}

// Moves the map to it and pings it, like Map in the recipe window.
function findButton(entry) {
  const b = el('button', { className: 'find', title: 'Find on the map' });
  b.setAttribute('aria-label', `Find ${entry.name} on the map`);
  b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="5.5"/><circle class="dot" cx="10" cy="10" r="1.6"/><path d="M10 1v5M10 14v5M1 10h5M14 10h5"/></svg>';
  b.addEventListener('click', (e) => {
    e.preventDefault(); // it sits inside the row's tick box label
    // Searching for a person finds their quest, so go to that person.
    const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
    const named = words.length ? entry.points.filter((p) => words.every((w) => p[2]?.toLowerCase().includes(w))) : [];
    startPing(entry, { among: named });
  });
  return b;
}

function row(entry) {
  const box = el('input', { type: 'checkbox', checked: active.has(entry.id), disabled: !entry.points.length });
  const count = el('span', { className: 'count', textContent: entry.points.length || 'not mapped' });
  const label = el('label', { className: 'row' }, box, swatch(entry), el('span', { className: 'name', textContent: entry.name }), count);
  if (entry.points.length) label.append(findButton(entry));
  const paint = () => label.style.setProperty('--c', active.get(entry.id)?.color ?? 'transparent');
  paint();
  box.addEventListener('change', () => {
    if (box.checked) enable(entry);
    else disable(entry.id);
    paint();
    showCount();
    saveEnabled();
  });
  if (entry.group !== 'quests') return label;

  const open = expanded === entry.id;
  const more = el('button', { className: 'more', textContent: open ? 'Less' : 'Details' });
  more.setAttribute('aria-expanded', open);
  more.addEventListener('click', (e) => {
    e.preventDefault();
    expanded = open ? null : entry.id;
    renderList();
  });
  label.append(more);
  const wrap = el('div', { className: 'quest' }, label);
  if (open) {
    const about = el('div', { className: 'about' });
    if (entry.start) about.append(el('p', {}, el('b', { textContent: 'Start: ' }), entry.start));
    if (entry.needs) about.append(el('p', {}, el('b', { textContent: 'Needs: ' }), entry.needs));
    const spots = new Map(); // person or place -> points
    for (const p of entry.points) spots.set(p[2] || entry.name, [...(spots.get(p[2] || entry.name) ?? []), p]);
    if (spots.size) {
      about.append(el('p', {}, el('b', { textContent: 'People and places' })), el('div', { className: 'spots' }, ...[...spots].map(([name, points]) => {
        const go = el('button', { className: 'link', textContent: name, title: 'Find on the map' });
        go.addEventListener('click', () => startPing(entry, { among: points }));
        return go;
      })));
    }
    const links = el('div');
    const wiki = el('button', { className: 'link', textContent: 'Wiki guide' });
    wiki.addEventListener('click', () => overlay.openWiki(entry.page));
    links.append(wiki);
    about.append(links);
    wrap.append(about);
  }
  return wrap;
}

function renderList() {
  const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length
    ? entries.filter((e) => words.every((w) => e.text.includes(w)))
    : entries.filter((e) => e.group === tab);
  const list = $('list');
  const top = list.scrollTop;
  list.replaceChildren();
  let heading = '';
  for (const e of found) {
    const title = words.length ? GROUPS.find((g) => g[0] === e.group)[1] : e.section;
    if (title !== heading) list.append(el('h3', { textContent: title }));
    heading = title;
    list.append(row(e));
  }
  if (!found.length) list.append(el('p', { className: 'empty', textContent: 'Nothing matches. Try a shorter word, such as "iron" or "goblin".' }));
  list.scrollTop = top;
  for (const b of $('tabs').children) b.setAttribute('aria-selected', !words.length && b.dataset.group === tab);
  showCount();
}

function showCount() {
  const n = active.size;
  $('shown').textContent = n ? `${n} shown on map` : 'Choose what to show on the map';
  $('clear').hidden = !n;
}

// ---- Overlay map or game map ---------------------------------------------
let saveTimer;
function rememberView() {
  if (aligning || following || ping) return;
  clearTimeout(saveTimer);
  const c = map.getCenter();
  settings.views[settings.mode] = { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
  saveTimer = setTimeout(() => overlay.setSettings({ views: settings.views }), 400);
}

function applyView() {
  const v = settings.views[settings.mode] ?? settings.views.own;
  if (v) map.setView([v.lat, v.lng], v.zoom, { animate: false });
  // Keep the whole map clear of the list, which matters on smaller screens.
  else map.fitBounds(WORLD, { animate: false, paddingTopLeft: [362, 0] });
}

function setMode(mode, keep = true) {
  if (ping) endPing(false);
  settings.mode = mode;
  if (keep) overlay.setSettings({ mode });
  document.body.classList.toggle('game', mode === 'game');
  $('mode-own').setAttribute('aria-checked', mode === 'own');
  $('mode-game').setAttribute('aria-checked', mode === 'game');
  $('opacity-label').hidden = mode === 'game';
  updateFollow();
  applyView();
}

// Each change of what decides whether the minimap shows goes in overlay-log.txt, to find out why it went away.
let noted = '';
setInterval(() => {
  if (!mini || document.hidden) return;
  const on = (name) => document.body.classList.contains(name);
  const state = [
    `minimap ${settings.mini.on ? getComputedStyle($('mini-map')).visibility === 'visible' && $('mini').offsetWidth ? 'shown' : 'hidden' : 'off'}`,
    alone ? alone : on('locked') ? 'minimized' : 'expanded',
    `mod ${playing ? (inMenu ? 'menu' : 'play') : 'silent'}`,
    `pointer ${pointer === null ? 'unknown' : pointer ? 'yes' : 'no'}`,
    `map ${gameMapOpen ? 'open' : 'closed'}${on('tracking') ? ' tracked' : ''}`,
    settings.mode,
  ].join(', ');
  if (state !== noted) { noted = state; overlay.note(state); }
}, 500);

// ---- Mouse ---------------------------------------------------------------
// Over the game's map, everything except our own controls lets the mouse through to the game.
let through = false;
let mouseAt = null;
let alone = null; // the only window that is open: 'recipes' or 'settings'
let pointer = null; // whether the game shows a mouse pointer, or null if that isn't known
let holding = false; // a button went down on one of our controls

// actual: who has the mouse according to the main process, when it has just said so. If the two sides ever disagree,
// telling it again puts that right. Otherwise the panel would be dead until the overlay is switched over.
function setThrough(value, actual = through) {
  if (value === through && value === actual) return;
  through = value;
  overlay.mouseThrough(value);
}

function checkMouse(x, y, actual) {
  if (holding) return;
  const at = document.elementFromPoint(x, y);
  // Minimized, only the panel's title and the things in pinned recipes take the mouse, and not while the game is using it to look around. Any of these
  // is enough to know it isn't: the mod can miss a screen, and a game can draw its own pointer.
  const free = pointer ?? !playing;
  if (document.body.classList.contains('locked')) setThrough(!(at?.closest('#panel, #station, #pins button') && (free || inMenu || gameMapOpen)), actual);
  // Settings by itself may be open over the desktop, which can still be used around it.
  else if (alone === 'settings') setThrough(!at?.closest('#settings, #mini'), actual);
  else setThrough(!((!following && !alone) || document.querySelector('dialog[open]') || at?.closest('#panel, #mini, #pins, #station, #recipes')), actual);
}
let felt = [NaN, NaN]; // where a real move last reached us
addEventListener('mousemove', (e) => { if (e.isTrusted) felt = [e.clientX, e.clientY]; if (!e.buttons) holding = false; mouseAt = [e.clientX, e.clientY]; checkMouse(...mouseAt); }, true);
// While the mouse goes through to the game, its moves don't always reach us. The icons' names need them, so this makes up for it.
let under = null; // what the last made-up move was over
function feelMouse(x, y) {
  if (Math.hypot(x - felt[0], y - felt[1]) < 3) { under = null; return; }
  const at = document.elementFromPoint(x, y);
  const event = (type) => new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, relatedTarget: at });
  if (under && under !== at) under.dispatchEvent(event('mouseout'));
  under = at;
  at?.dispatchEvent(event('mousemove'));
}
// The game draws the icons on its own map, and ours are only there to be named. Theirs have another size, and Leaflet skips the last
// of several quick mouse moves and doesn't notice the map moving under a still mouse. So this looks for the closest one itself.
const namesOnGame = () => ['native', 'tracking', 'game'].every((c) => document.body.classList.contains(c));
const gameTip = L.tooltip({ direction: 'top', offset: [0, -8] });
let gameTipOf = null; // the marker that has it
function nameOnGameMap() {
  let best = null;
  if (namesOnGame() && mouseAt && document.elementFromPoint(...mouseAt)?.closest('#map')) {
    const box = map.getContainer().getBoundingClientRect();
    const mouse = L.point(mouseAt[0] - box.x, mouseAt[1] - box.y);
    // The game's sizes are for a screen 1080 high. A little more, because the map's place is a pixel or two off.
    let near = (gameIconSize() / 2) * Math.max(innerHeight / 1080, 0.5) + 5;
    for (const [id, { layer }] of active) layer.eachLayer((mark) => {
      const d = map.latLngToContainerPoint(mark.getLatLng()).distanceTo(mouse);
      if (d < near) { near = d; best = { mark, id }; }
    });
  }
  if (best?.mark === gameTipOf) return;
  gameTipOf = best?.mark ?? null;
  if (!best) { gameTip.remove(); return; }
  gameTip.setLatLng(best.mark.getLatLng()).setContent(tooltip(entries.find((e) => e.id === best.id), best.mark.point)).addTo(map);
}
setInterval(nameOnGameMap, 60);
let pressedAt = -Infinity; // when a press last reached us
addEventListener('pointerdown', () => { holding = true; pressedAt = performance.now(); }, true);

// Windows saw a press. If it was on the minimized panel and never gets here, do what it would have done, because
// otherwise only the shortcut could expand the panel again, and it couldn't be moved. This happens over the real game.
const LATE_MS = 250;
let press = null; // { at, x, y, button, drag, done }
const arrived = () => pressedAt > press.at - LATE_MS;

function checkPress(x, y) {
  const on = document.elementFromPoint(x, y)?.closest('#panel-bar, #panel-bar button, #pins button, #station button, #station-search');
  if (!on || through || !document.body.classList.contains('locked')) { press = null; return; }
  const mine = { at: performance.now(), x, y, button: on.id !== 'panel-bar' && on };
  press = mine;
  setTimeout(() => {
    if (press !== mine) return;
    if (arrived()) { press = null; return; }
    overlay.pressLost(on.id || on.className);
    if (mine.button && document.body.classList.contains('locked')) mine.button.click();
    if (mine.button || mine.done) press = null;
  }, LATE_MS);
}

// grab starts moving the panel, and gives { move, drop }.
function followPress(x, y, held, grab) {
  if (!press || press.button || press.done) return;
  if (arrived()) { press.drag?.drop(); press = null; return; } // it did get here, just late
  if (performance.now() - press.at < 60 && held) return;
  press.drag ??= grab(press.x, press.y);
  press.drag.move(x, y);
  if (held) return;
  press.drag.drop();
  press.done = true;
}
for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, () => { holding = false; }, true);

// ---- Player --------------------------------------------------------------
const arrows = [];

let hasMod = false;
let screenName = ''; // which menu, if the mod can tell
let inMenu = false; // or in no world at all, such as at the game's main menu
const showInMenu = () => {
  document.body.classList.toggle('in-menu', inMenu && settings.mini.hideInMenus);
  // The map is on another page of the same menu as skills and quests, so go by whether it's really in sight.
  const mapThere = gameMapOpen && performance.now() - lostAt < PINS_MS;
  document.body.classList.toggle('pins-in-menu', inMenu && settings.pins.hideInMenus && screenName !== 'inventory' && !mapThere);
};
let playerAt = null;
let menuSince = Infinity; // when the game's screen opened
let playing = false; // the mod is running and in a world

function showPlayer(where) {
  const wasInMenu = playing && inMenu;
  playing = !!where;
  playerAt = where;
  if (where) hasMod = true;
  inMenu = where ? where.menu : hasMod;
  screenName = where?.screen ?? '';
  // The mod can't always tell the map from other screens, so for a moment any of them may be it.
  if (!inMenu) menuSince = Infinity; else menuSince = Math.min(menuSince, performance.now());
  Follow.likely(inMenu && screenName !== 'inventory' && (gameMapOpen || performance.now() - menuSince < 6000));
  $('mod-old').hidden = !where?.old;
  if (document.body.classList.contains('locked') && !holding) {
    // Back to playing with the mouse still on the title. Let go, to see whether the game shows a pointer.
    if (playing && wasInMenu && !inMenu && !through) { pointer = pointer === null ? null : false; setThrough(true); }
    if (mouseAt) checkMouse(...mouseAt);
  }
  if (playing && inMenu !== wasInMenu) { if (inMenu) Follow.soon(); else menuClosed(); }
  showInMenu();
  showNative();
  station?.setInMenu(playing && inMenu);
  mini.setPlayer(where);
  if (!where) { for (const a of arrows.splice(0)) a.remove(); return; }
  if (!arrows.length) {
    for (const m of [map, mini.map]) {
      arrows.push(L.marker([0, 0], {
        interactive: false, zIndexOffset: 1000,
        icon: L.divIcon({ className: 'player', iconSize: [26, 26], html: '<svg viewBox="-13 -13 26 26"><path d="M11 0L-8 8L-4 0L-8 -8Z"/></svg>' }),
      }).addTo(m));
    }
  }
  for (const a of arrows) {
    a.setLatLng([where.y, where.x]);
    // The game counts degrees clockwise from east, the same as CSS.
    a.getElement().firstChild.style.transform = `rotate(${where.yaw}deg)`;
  }
}

// ---- Showing where something is ---------------------------------------------
// Moves our own map to the nearest one and pings every location, without changing what is ticked in the list.
const NEARBY = 15000; // game units that count as the same place
const MOST_PINGS = 60; // rings are drawn one by one, so only the closest get one
let ping = null; // { entry, points, layers, back, seen, done }

const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const nearest = (points, to) => points.reduce((best, p) => (apart(p, to) < apart(best, to) ? p : best));

// Without the player's position, start where there are the most.
function busiest(points) {
  const cells = new Map();
  for (const p of points) {
    const key = `${Math.round(p[0] / NEARBY)},${Math.round(p[1] / NEARBY)}`;
    cells.set(key, [...(cells.get(key) ?? []), p]);
  }
  return [...cells.values()].reduce((a, b) => (b.length > a.length ? b : a))[0];
}

// among: the points meant, if not all of them, such as one person in a quest. done: what to do after Done.
function startPing(entry, { among = [], done } = {}) {
  const back = ping ? ping.back : settings.mode;
  endPing(false);
  if (settings.mode !== 'own') setMode('own', false);
  refit(map);
  const from = playerAt ? [playerAt.x, playerAt.y] : null;
  const points = among.length ? among : entry.points;
  const first = from ? nearest(points, from) : busiest(points);
  const at = (p) => [p[1], p[0]];
  const marks = active.has(entry.id) ? [] : points.map((p) => {
    const mark = new Mark(at(p), { renderer: canvas, radius: markRadius(), color: PALETTE[0], group: entry.group, icon: entry.icon });
    return mark.bindTooltip(() => tooltip(entry, p), { sticky: true, direction: 'top', offset: [0, -8] });
  });
  const rings = [...points].sort((a, b) => apart(a, first) - apart(b, first)).slice(0, MOST_PINGS)
    .map((p) => L.marker(at(p), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'ping', iconSize: [30, 30] }) }));
  ping = { entry, points, back, done, seen: [], layers: L.layerGroup([...marks, ...rings]).addTo(map), marks };
  $('ping-keep').hidden = active.has(entry.id);
  $('ping').hidden = false;
  const chosen = among.length || entry.group === 'quests' || points.length === 1;
  goTo(first, chosen ? '' : from ? 'This is the nearest to you.' : 'This is where most of them are.');
}

function goTo(point, note = '') {
  const { entry, points } = ping;
  const count = points.length;
  const who = point[2] && point[2] !== entry.name ? `${point[2]} (${entry.name})` : entry.name;
  $('ping-text').textContent = [count > 1 ? `${who}: ${count} on the map.` : who, note].filter(Boolean).join(' ');
  const near = points.filter((p) => apart(p, point) < NEARBY);
  ping.seen.push(point);
  map.fitBounds(L.latLngBounds(near.map((p) => [p[1], p[0]])), { maxZoom: points.length < entry.points.length ? 4 : 3, animate: false, paddingTopLeft: [382, 90], paddingBottomRight: [40, 100] });
  $('ping-next').hidden = !unseen().length;
}

const unseen = () => ping.points.filter((p) => ping.seen.every((s) => apart(p, s) >= NEARBY));

// restore: go back to the map that was in use before.
function endPing(restore = true) {
  if (!ping) return;
  const { layers, back } = ping;
  ping = null;
  layers.remove();
  $('ping').hidden = true;
  if (restore && back !== settings.mode) setMode(back);
  else rememberView();
}

$('ping-next').addEventListener('click', () => {
  goTo(nearest(unseen(), ping.seen.at(-1)));
});
$('ping-keep').addEventListener('click', () => {
  const { entry } = ping;
  endPing();
  enable(entry);
  saveEnabled();
  renderList();
});
const donePinging = () => { const { done } = ping; endPing(); done?.(); };
$('ping-done').addEventListener('click', donePinging);

// ---- Letting the game draw the markers -----------------------------------------
let sent = null; // what the mod was last asked to show: { revision, count }
let shown = null; // its latest answer
let sending;
let settling = false; // the game still shows the list before this one
let asked = ''; // the list as it was last sent, because the game takes seconds to put up a new one

const gameIconSize = () => Math.round(28 * settings.markerSize);

function sendToGame() {
  clearTimeout(sending);
  sending = setTimeout(async () => {
    const want = settings.native && settings.mode === 'game' && !aligning; // also while the overlay is hidden, so they're there afterwards
    const list = want ? entries.filter((e) => active.has(e.id)) : [];
    const now = JSON.stringify([settings.markerSize, list.map((e) => [e.id, active.get(e.id).color])]);
    const failed = sent && shown?.revision === sent.revision && !shown.ok;
    if (now === asked && !(failed && list.length)) return;
    asked = now;
    // The mod leaves the old ones up until the new ones are there, so ours needn't fill in.
    settling = list.length > 0 && document.body.classList.contains('native');
    sent = null;
    showNative();
    const points = list.flatMap((e, i) => e.points.map((p) => [i, p[0], p[1]]));
    const revision = await overlay.setGameIcons({
      size: gameIconSize(),
      pictures: list.map((e) => badge(e.icon, active.get(e.id).color, e.group, 20).toDataURL()),
      points,
    });
    sent = { revision, count: points.length };
    showNative();
  }, 300);
}

function showNative() {
  const answered = sent?.count > 0 && shown?.revision === sent.revision;
  if (answered || (sent && !(sent.revision && sent.count))) settling = false;
  const works = playing && (settling || (answered && shown.ok));
  document.body.classList.toggle('native', works);
  $('native-state').textContent = !settings.native || !playing ? ''
    : works ? 'The game is drawing the markers.'
      : answered ? 'The game couldn\'t draw them, so the overlay does.'
        : sent?.count && sent.revision === null ? 'Too many markers for the game, so the overlay draws them.' : '';
}

// ---- Following the game's map ----------------------------------------------
const MAP_PIXELS = 8208; // width of the picture data/map-index.bin was made from

function canMove(value) {
  for (const h of [map.dragging, map.scrollWheelZoom]) value ? h.enable() : h.disable();
}

function updateFollow() {
  const watch = settings.follow && visible && !aligning;
  const want = watch && settings.mode === 'game';
  $('align').hidden = settings.mode === 'own' || settings.follow;
  sendToGame();
  Follow.closely(want);
  if (want !== following) startOrStopPlacing(want);
  if (watch === watching) return;
  watching = watch;
  if (!watch) { Follow.stop(); setGameMap(false); return; }
  Follow.start(seeGameMap).catch((e) => followFailed(e.message));
}

function startOrStopPlacing(want) {
  following = want;
  document.body.classList.toggle('searching', want);
  if (!want) { loseMap(); if (!alone && !document.body.classList.contains('locked')) setThrough(false); }
  canMove(!want); // the game's map decides the view
  motion = null;
  if (!want) { hint(''); return; }
  hint("Open the game's map. Your markers appear on it and move with it. You can use the game and this list together.");
}

// ---- Is the game's map open? ---------------------------------------------------
// The overlay opens and closes with it, and while hidden leaves a button on it.
const GONE_MS = 2000; // the map can be lost for a moment while it moves
const PINS_MS = 4000; // pinned recipes stay this long after the map was last recognised
let gameMapOpen = false;
let lostAt = Infinity; // when the map stopped being recognised
let gone; // timer
let closedAt = -Infinity; // when the mod said that the game's screen closed

function setGameMap(value) {
  clearTimeout(gone);
  gone = null;
  if (value === gameMapOpen) return;
  gameMapOpen = value;
  document.body.classList.toggle('on-map', value);
  showInMenu();
  overlay.gameMap(value);
}

// Zoomed or moved to where it isn't recognised, the map is still open. The mod says when it really closes.
function mapGone() {
  gone = null;
  if (!playing || !inMenu) setGameMap(false);
}

function menuClosed() {
  if (following) loseMap();
  closedAt = performance.now();
  if (!gameMapOpen) return;
  setGameMap(false);
}

function seeGameMap(result) {
  if (result.error) { followFailed(result.error); return; }
  if (!result.view) {
    if (gameMapOpen) gone ??= setTimeout(mapGone, GONE_MS);
  // A picture from just before it closed can still arrive. Opened again at once, the mod says so.
  } else if ((inMenu && result.at > closedAt) || performance.now() - closedAt > GONE_MS) setGameMap(true);
  lostAt = result.view ? Infinity : Math.min(lostAt, performance.now());
  showInMenu();
  if (following) placeOnGameMap(result);
}

function followFailed(message) {
  console.error('Following stopped:', message);
  settings.follow = false; // not saved, so the next start tries again
  $('follow').checked = false;
  updateFollow();
  if (settings.mode === 'game') hint('The overlay couldn\'t watch the screen for the game\'s map. Use "Line up" to place the markers yourself.', true);
}

// A frame is already a little old when its answer arrives. While the map is being dragged,
// the markers are drawn where it should be by now instead of where it was.
const SCREEN_DELAY = 25; // ms for the screen to be captured and for our own drawing to appear
const COAST = 90; // ms to keep going without news before settling on the last known place
const LOST_MS = 500; // a frame that isn't recognised while the map moves is no reason to hide the markers yet
let lost; // timer
let motion = null; // { view, width, at, vx, vy }
let coasting = 0;

function loseMap() {
  clearTimeout(lost);
  lost = null;
  motion = null;
  document.body.classList.remove('tracking');
  document.body.classList.toggle('searching', following);
}

function placeOnGameMap({ view, width, at }) {
  if (!view) {
    motion = null; // stay where they are
    if (document.body.classList.contains('tracking')) lost ??= setTimeout(loseMap, LOST_MS);
    return;
  }
  if (at < closedAt) return; // from just before the game's screen closed
  clearTimeout(lost);
  lost = null;
  document.body.classList.remove('searching');
  document.body.classList.add('tracking');
  hint('');
  let vx = 0;
  let vy = 0;
  const before = motion;
  const dt = before ? at - before.at : 0;
  if (dt > 0 && dt < 200 && Math.abs(view.scale / before.view.scale - 1) < 0.004) {
    const dx = view.x - before.view.x;
    const dy = view.y - before.view.y;
    if (Math.hypot(dx, dy) > 1) {
      // Trust a new direction only halfway until a second frame confirms it.
      const same = dx * before.vx + dy * before.vy > 0;
      vx = same ? (dx / dt + before.vx) / 2 : dx / dt / 2;
      vy = same ? (dy / dt + before.vy) / 2 : dy / dt / 2;
    }
  }
  motion = { view, width, at, vx, vy };
  drawMotion();
}

function drawMotion() {
  cancelAnimationFrame(coasting);
  if (!motion || !following) return;
  const { view, width, at, vx, vy } = motion;
  const age = performance.now() - at + SCREEN_DELAY;
  const moving = (vx || vy) && age < COAST + SCREEN_DELAY;
  const ahead = moving ? age : 0;
  const css = innerWidth / width;
  const placed = {
    scale: (view.scale * css * MAP_PIXELS) / 384,
    offset: { x: (view.x + vx * ahead) * css, y: (view.y + vy * ahead) * css },
  };
  const centre = crs.pointToLatLng(L.point(Align.centre(placed, map.getSize())), 0);
  const zoom = Math.log2(placed.scale);
  // Skip tiny wobble so still markers look still.
  const moved = map.latLngToContainerPoint(centre).distanceTo(map.getSize().divideBy(2));
  if (moved >= 1.5 || Math.abs(zoom - map.getZoom()) >= 0.003) map.setView(centre, zoom, { animate: false });
  if (moving) coasting = requestAnimationFrame(drawMotion);
}

function hint(text, bad = false, ms = 0) {
  clearTimeout(hint.timer);
  $('hint').textContent = text;
  $('hint').classList.toggle('bad', bad);
  $('hint').hidden = !text;
  if (ms) hint.timer = setTimeout(() => hint(''), ms);
}

const STEPS = [
  'Step 1 of 4. Click a place you can also see on the game\'s map. Drag and scroll to find one. Esc cancels.',
  'Step 2 of 4. Click that same place on the game\'s map.',
  'Step 3 of 4. Click a second place, far from the first.',
  'Step 4 of 4. Click that second place on the game\'s map.',
];

function startAlign() {
  aligning = { picks: [] };
  updateFollow();
  document.body.classList.add('aligning');
  alignStep();
}

function alignStep() {
  const n = aligning.picks.length;
  const onOurs = n % 2 === 0;
  // Our map for the odd steps, a clear view of the game for the even ones.
  document.body.classList.toggle('game', !onOurs);
  if (onOurs) {
    const v = settings.views.own;
    if (v) map.setView([v.lat, v.lng], v.zoom, { animate: false });
    else map.fitBounds(WORLD, { animate: false });
  }
  for (const h of [map.dragging, map.scrollWheelZoom]) onOurs ? h.enable() : h.disable();
  $('map').querySelector('.leaflet-overlay-pane').hidden = !onOurs;
  hint(STEPS[n]);
}

map.on('click', (e) => {
  if (!aligning) return;
  const onOurs = aligning.picks.length % 2 === 0;
  aligning.picks.push(onOurs ? crs.latLngToPoint(e.latlng, 0) : e.containerPoint);
  if (aligning.picks.length < 4) { alignStep(); return; }
  const [m1, s1, m2, s2] = aligning.picks;
  const found = Align.solve({ map: m1, screen: s1 }, { map: m2, screen: s2 });
  endAlign();
  if (found.error) {
    hint(found.error === 'close'
      ? 'Those two places were too close together. Choose "Line up" and pick two that are further apart.'
      : 'Those clicks don\'t match the same two places. Choose "Line up" to try again.', true, 9000);
    return;
  }
  const c = crs.pointToLatLng(L.point(Align.centre(found, map.getSize())), 0);
  map.setView(c, found.zoom, { animate: false });
  rememberView();
  hint('Lined up. If you move the game\'s map, drag the markers to match, or line up again.', false, 9000);
});

function endAlign() {
  aligning = null;
  document.body.classList.remove('aligning');
  map.dragging.enable();
  map.scrollWheelZoom.enable();
  $('map').querySelector('.leaflet-overlay-pane').hidden = false;
  hint('');
  setMode('game');
}

// ---- Settings ------------------------------------------------------------
let keyNames; // setting -> what the shortcut does

function showKeys() {
  $('panel-fold').title = keyName(settings.lockKey);
  for (const b of $('keys').querySelectorAll('button')) b.textContent = keyName(settings[b.dataset.key]) || 'Off';
}

// Turns a key press into the shortcut names Electron understands.
function shortcutFrom(e) {
  const { code } = e;
  let key = CODES[code] ?? null;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^Digit\d$/.test(code)) key = code.slice(5);
  else if (/^Numpad\d$/.test(code)) key = `num${code.slice(6)}`;
  else if (/^(F\d{1,2}|Insert|Delete|Home|End|PageUp|PageDown)$/.test(code)) key = code;
  else if (/^Arrow/.test(code)) key = code.slice(5);
  if (!key) return null;
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

const CODES = {
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/',
  NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec',
};
const PAD = { add: '+', sub: '-', mult: '*', div: '/', dec: '.' };
const keyName = (key) => key.replace(/num(\d|[a-z]+)$/, (_all, k) => `Numpad ${PAD[k] ?? k}`);

function captureKey(button, name) {
  const message = $('key-message');
  const say = (text, bad) => { message.textContent = text; message.classList.toggle('bad', !!bad); };
  overlay.pauseKeys();
  button.textContent = 'Press keys';
  // While the game has the mouse, there's no other way to the list.
  const needed = name === 'lockKey';
  say(`Press any key, alone or with Ctrl, Alt or Shift. Esc cancels.${needed ? '' : ' Backspace turns it off.'}`);
  const finish = async (value) => {
    removeEventListener('keydown', onKey, true);
    button.removeEventListener('blur', cancel);
    const wanted = value ?? settings[name];
    const res = await overlay.setKey(name, wanted);
    settings[name] = res.key;
    showKeys();
    if (!res.ok) say(`${keyName(wanted)} is already in use. Try another.`, true);
    else if (value === null) say('Not changed.');
    // The shortcut takes the key, so whatever it did in the game stops working.
    else say(value && !/^(Ctrl|Alt)|^(Shift\+)?F\d/.test(value) ? `Saved. While you're in the game, ${keyName(value)} now only works for the overlay.` : 'Saved.');
  };
  const cancel = () => finish(null);
  const onKey = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') finish(null);
    else if (e.key === 'Backspace' && !needed) finish('');
    else {
      const value = shortcutFrom(e);
      if (value) finish(value);
    }
  };
  addEventListener('keydown', onKey, true);
  button.addEventListener('blur', cancel);
}

const MOD_STATES = {
  checking: 'Looking for the game…',
  nogame: 'The game wasn\'t found. Start it once with the overlay open, or choose its folder.',
  missing: 'Not installed. It lets the minimap follow you and puts the markers on the game\'s own map. Installing also downloads UE4SS, a free mod loader.',
  old: 'An older version is installed.',
  ready: 'Installed and up to date.',
};
function showMod({ status, busy, message }) {
  $('mod-state').textContent = [message, busy && message ? '' : MOD_STATES[status]].filter(Boolean).join(' ');
  $('mod-install').textContent = status === 'old' ? 'Update' : 'Install';
  $('mod-install').hidden = busy || !['missing', 'old'].includes(status);
  $('mod-remove').hidden = busy || !['ready', 'old'].includes(status);
  $('mod-find').hidden = busy || status !== 'nogame';
}

function showUpdate({ text = '', version, busy }) {
  $('update-state').textContent = text;
  $('update-install').hidden = busy || !version;
  $('update-check').hidden = busy || !!version;
}

// The minimap only shows while playing, and here, where it can be moved and resized.
// Not a modal dialog, because then the minimap couldn't be used.
function openSettings() {
  document.body.classList.add('arranging');
  mini.preview(true);
  const box = $('mini').getBoundingClientRect();
  $('settings').classList.toggle('right', box.x + box.width / 2 < innerWidth / 2);
  $('settings').show();
}

function closeSettings() {
  if (!$('settings').open) return;
  $('settings').close();
  document.body.classList.remove('arranging');
  mini.preview(false);
}

// ---- Moving and minimizing the list ------------------------------------------
// It's always on screen. Minimized, only its title stays, with the buttons for recipes and the minimap.
function setUpPanel() {
  const place = settings.panel;
  const panel = $('panel');
  const save = () => overlay.setSettings({ panel: place });

  function layout() {
    const min = alone || document.body.classList.contains('locked');
    $('panel-fold').textContent = min ? 'Expand' : 'Minimize';
    $('panel-fold').setAttribute('aria-expanded', !min);
    if (place.x == null || place.y == null) return;
    // Always fully on screen. The place itself is kept, so a list pushed up by expanding goes back down when minimized.
    panel.style.left = `${Math.min(Math.max(place.x, 0), Math.max(0, innerWidth - panel.offsetWidth))}px`;
    panel.style.top = `${Math.min(Math.max(place.y, 0), Math.max(0, innerHeight - panel.offsetHeight))}px`;
  }

  $('panel-fold').addEventListener('click', () => {
    if (alone) overlay.show();
    else if (document.body.classList.contains('locked')) overlay.open();
    else overlay.lock();
  });
  function grab(x, y) {
    const from = panel.getBoundingClientRect();
    const move = (toX, toY) => {
      place.x = Math.min(Math.max(from.x + toX - x, 0), innerWidth - from.width);
      place.y = Math.min(Math.max(from.y + toY - y, 0), innerHeight - from.height);
      layout();
    };
    return { move, drop: save };
  }
  overlay.onHeld((x, y, held) => followPress(x, y, held, grab));
  $('panel-bar').addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault();
    const drag = grab(e.clientX, e.clientY);
    const move = (ev) => { if (ev.buttons) drag.move(ev.clientX, ev.clientY); else stop(); };
    // Minimized, the window doesn't have the keyboard, and setPointerCapture doesn't hold there. It covers the
    // whole screen, so listening on all of it does the same.
    const stop = () => {
      removeEventListener('pointermove', move);
      for (const type of ['pointerup', 'pointercancel']) removeEventListener(type, stop);
      drag.drop();
    };
    addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel']) addEventListener(type, stop);
  });
  // Also when it comes back from being hidden, because it can't be measured while it is.
  new ResizeObserver(() => { if (panel.offsetWidth) layout(); }).observe(panel);
  addEventListener('resize', layout);
  layout();
  return { layout };
}

// ---- Start ---------------------------------------------------------------
async function init() {
  let latestLocked; // it can change while everything else is still loading
  overlay.onLocked((...now) => { latestLocked = now; });
  // Where the mouse is, and whether it goes through to the game. Its moves usually arrive as events too, but not always.
  overlay.onMouse((x, y, passing, pressed) => {
    if (passing) holding = false; // nothing of ours can be held then
    mouseAt = [x, y];
    checkMouse(x, y, passing);
    if (passing) feelMouse(x, y);
    if (pressed) checkPress(x, y);
  });
  overlay.onPointer((value) => {
    pointer = value;
    if (mouseAt && document.body.classList.contains('locked')) checkMouse(...mouseAt);
  });
  let latestMod; // it can change while everything else is still loading
  overlay.onMod((value) => { latestMod = value; showMod(value); });
  let latestUpdate;
  overlay.onUpdate((value) => { latestUpdate = value; showUpdate(value); });
  const [data, saved] = await Promise.all([overlay.getData(), overlay.getSettings()]);
  settings = saved;
  visible = data.visible;
  keyNames = data.keyNames;
  icons = data.icons;
  sheet.src = '../data/icons.png';
  await sheet.decode();
  const iconFor = (e) => icons.where[e.group === 'quests' ? `quest:${e.kind === 'primary' ? 'primary' : 'secondary'}` : e.name];
  const SECTION_ORDER = ['Ore and stone', 'Trees and wood', 'Plants and food', 'Runes', 'Fishing', 'Salvage', 'Bosses', 'Creatures', 'Main quests', 'Side quests', 'Dungeons and agility', 'Places', 'Merchants', 'Treasure'];
  const quests = data.quests.map((q) => ({ ...q, group: 'quests', section: q.kind === 'primary' ? 'Main quests' : 'Side quests' }));
  const order = (e) => GROUPS.findIndex((g) => g[0] === e.group) * 100 + SECTION_ORDER.indexOf(e.section);
  // The wiki's names for these say little to someone looking for them. The id keeps the old name, because it's saved.
  const CLEARER = {
    Vaults: { name: 'Dungeons (vaults)', section: 'Dungeons and agility', also: 'dragonkin vault entrance cave' },
    'Agility Course': { name: 'Agility courses', section: 'Dungeons and agility' },
  };
  entries = [...data.types, ...quests]
    .map((e) => ({
      ...e,
      ...CLEARER[e.name],
      icon: iconFor(e),
      id: `${e.group === 'quests' ? 'quest' : 'type'}:${e.name}`,
      text: [e.name, e.section, ...Object.values(CLEARER[e.name] ?? {}), ...(e.group === 'quests' || CLEARER[e.name] ? [e.start, ...e.points.map((p) => p[2])] : [])].join(' ').toLowerCase(),
    }))
    .sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));

  for (const [group, title] of GROUPS) {
    const b = el('button', { textContent: title });
    b.dataset.group = group;
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => { tab = group; $('search').value = ''; $('list').scrollTop = 0; renderList(); });
    $('tabs').append(b);
  }

  let saveMini;
  mini = Minimap.create({
    crs, tiles, world: WORLD, Mark, badgeRadius, refit, dungeonList: overlay.dungeonList, dungeonLoad: overlay.dungeonLoad, dungeonThings: overlay.dungeonThings,
    iconOf: (name) => icons.where[name],
    save: () => { clearTimeout(saveMini); saveMini = setTimeout(() => overlay.setSettings({ mini: settings.mini }), 400); },
  }, settings.mini);
  // In words too: in a menu the minimap is hidden either way, so it can't show whether it's on.
  const showMiniState = () => {
    $('mini-toggle').setAttribute('aria-pressed', settings.mini.on);
    $('mini-toggle').textContent = settings.mini.on ? 'Minimap on' : 'Minimap off';
  };
  const showMini = (value) => {
    mini.setOn(value);
    showMiniState();
    overlay.setSettings({ mini: settings.mini });
  };
  showMiniState();
  $('mini-toggle').addEventListener('click', () => showMini(!settings.mini.on));
  overlay.onDungeon((picture) => mini.dungeon.show(picture));
  overlay.lodestones().then(mini.setLodestones);
  overlay.onLodestones(mini.setLodestones);
  overlay.onDungeonThings((list) => mini.dungeon.setThings(list));
  overlay.onEnemies(mini.setEnemies);
  overlay.onPosition(showPlayer);
  hasMod = data.hasMod;
  showPlayer(null);

  // The same thing often has a slightly different name on the map, such as "Clay" and "Clay Node".
  const recipes = Recipes.create(data.recipes, data.sources, data.bonuses, {
    openWiki: overlay.openWiki,
    close: () => showRecipes(false),
    findOnMap(full) {
      const name = full.replace(/^(?!Chest|Buried)(.*?) \((?:node|Grim Reaper|Scorned Wilderness)\)$/, '$1');
      const entry = entries.find((e) => e.group !== 'quests' && e.points.length && [name, ...['Node', 'Deposit', 'Rock'].map((w) => `${name} ${w}`)].includes(e.name));
      return entry && (async () => {
        const wasAlone = alone;
        if (wasAlone) await overlay.show();
        showRecipes(false);
        startPing(entry, { done: () => { if (wasAlone) overlay.recipesAgain(); else showRecipes(true); } });
      });
    },
  });
  const pins = Pins.create(recipes.ways, settings.pins, {
    picture: recipes.picture,
    open: (way) => openRecipe(() => recipes.open(way)),
    openItem: (name) => openRecipe(() => recipes.openItem(name)),
    mini: () => settings.mini, // where it will be while playing
    save: () => overlay.setSettings({ pins: settings.pins }),
  });
  // Minimized, the recipe window opens by itself first.
  let opening = null;
  const openRecipe = (show) => {
    if (document.body.classList.contains('locked')) { opening = show; overlay.recipes(); } else { showRecipes(true); show(); }
  };
  recipes.usePins(pins);
  station = Station.create([...data.recipes.recipes, ...data.stations.recipes], settings.station, {
    picture: recipes.picture, pins, keyboard: overlay.keyboard,
    openItem: (name) => openRecipe(() => recipes.openItem(name)),
    save: () => overlay.setSettings({ station: settings.station }),
  });
  overlay.station().then(station.set);
  overlay.onStation(station.set);
  station.setInMenu(playing && inMenu);
  $('station-on').checked = settings.station.on;
  $('station-on').addEventListener('change', (e) => station.setOn(e.target.checked));
  pins.onChange(() => { $('pins-on').checked = settings.pins.on; });
  $('pins-on').checked = settings.pins.on;
  $('pins-on').addEventListener('change', (e) => pins.setOn(e.target.checked));
  $('pins-menus').checked = settings.pins.hideInMenus;
  $('pins-menus').addEventListener('change', (e) => {
    settings.pins.hideInMenus = e.target.checked;
    showInMenu();
    overlay.setSettings({ pins: settings.pins });
  });
  const showRecipes = (value) => {
    if (!value && alone) { overlay.endAlone(); return; }
    recipes.show(value);
    $('recipes-toggle').setAttribute('aria-pressed', value);
  };
  $('recipes-toggle').addEventListener('click', () => {
    if (document.body.classList.contains('locked')) overlay.recipes();
    else showRecipes(!recipes.shown);
  });
  const showAlone = (value) => {
    if (value === alone) return;
    alone = value;
    document.body.classList.toggle('peek', !!value);
    document.body.classList.toggle('settings-alone', value === 'settings');
    panel.layout();
    recipes.show(value === 'recipes');
    if (value === 'recipes') opening?.();
    opening = null;
    $('recipes-toggle').setAttribute('aria-pressed', value === 'recipes');
    if (value === 'settings') openSettings();
    else closeSettings();
    if (mouseAt) checkMouse(...mouseAt);
  };
  overlay.onAlone(showAlone);

  setMode(settings.mode);
  const byId = new Map(entries.map((e) => [e.id, e]));
  for (const id of settings.enabled) if (byId.has(id)) enable(byId.get(id));
  renderList();
  for (const [name, text] of Object.entries(keyNames)) {
    const b = el('button', { className: 'key' });
    b.dataset.key = name;
    b.addEventListener('click', () => captureKey(b, name));
    $('keys').append(el('label', {}, text, b));
  }
  showKeys();
  overlay.onKey((name) => {
    if (name === 'recipesKey') showRecipes(!recipes.shown);
    else if (name === 'pinsKey') pins.setOn(!settings.pins.on);
    else if (name === 'miniKey') showMini(!settings.mini.on);
    else if (name === 'modeKey') { if (!aligning) setMode(settings.mode === 'own' ? 'game' : 'own'); }
    else if (name === 'followKey') mini.setFollow(!settings.mini.follow);
    else mini.map.setZoom(mini.map.getZoom() + (name === 'zoomInKey' ? 0.5 : -0.5), { animate: false });
  });
  $('data-date').textContent = data.generated;

  map.on('moveend', rememberView);
  map.on('zoomend', resizeMarks);
  new ResizeObserver(() => refit(map)).observe($('map'));

  const setAlpha = (v) => document.documentElement.style.setProperty('--map-alpha', v);
  $('opacity').value = settings.opacity;
  setAlpha(settings.opacity);
  $('opacity').addEventListener('input', (e) => setAlpha(e.target.value));
  $('opacity').addEventListener('change', (e) => overlay.setSettings({ opacity: Number(e.target.value) }));
  $('marker-size').value = settings.markerSize;
  $('marker-size').addEventListener('input', (e) => { settings.markerSize = Number(e.target.value); resizeMarks(); mini.resize(); });
  $('marker-size').addEventListener('change', sendToGame);
  $('marker-size').addEventListener('change', () => overlay.setSettings({ markerSize: settings.markerSize }));

  $('mini-opacity').value = settings.mini.opacity;
  $('mini-round').checked = settings.mini.round;
  $('mini-menus').checked = settings.mini.hideInMenus;
  $('mini-menus').addEventListener('change', (e) => { settings.mini.hideInMenus = e.target.checked; showInMenu(); });
  $('mini-lodestones').checked = settings.mini.lodestones;
  $('mini-lodestones').addEventListener('change', (e) => { settings.mini.lodestones = e.target.checked; mini.drawLodestones(); });
  $('mini-enemies').checked = settings.mini.enemies;
  $('mini-enemies').addEventListener('change', (e) => { settings.mini.enemies = e.target.checked; mini.drawEnemies(); });
  $('mini-dungeons').checked = settings.mini.dungeons;
  $('mini-dungeons').addEventListener('change', (e) => { settings.mini.dungeons = e.target.checked; mini.dungeon.refresh(); });
  $('mini-things').checked = settings.mini.things;
  $('mini-things').addEventListener('change', (e) => { settings.mini.things = e.target.checked; mini.dungeon.refresh(); });
  const styleMini = () => {
    settings.mini.opacity = Number($('mini-opacity').value);
    settings.mini.round = $('mini-round').checked;
    mini.layout();
  };
  $('mini-opacity').addEventListener('input', styleMini);
  $('mini-round').addEventListener('change', styleMini);
  for (const id of ['mini-opacity', 'mini-round', 'mini-menus', 'mini-lodestones', 'mini-enemies', 'mini-dungeons', 'mini-things']) $(id).addEventListener('change', () => overlay.setSettings({ mini: settings.mini }));
  $('only-in-game').checked = settings.onlyInGame;
  $('only-in-game').addEventListener('change', (e) => overlay.setSettings({ onlyInGame: e.target.checked }));
  $('native').checked = settings.native;
  $('native').addEventListener('change', (e) => {
    settings.native = e.target.checked;
    sendToGame();
    showNative();
    overlay.setSettings({ native: settings.native });
  });
  overlay.onGameIcons((value) => { shown = value; showNative(); });

  $('search').addEventListener('input', renderList);
  $('clear').addEventListener('click', () => { for (const id of [...active.keys()]) disable(id); saveEnabled(); renderList(); });
  $('mode-own').addEventListener('click', () => setMode('own'));
  $('mode-game').addEventListener('click', () => {
    const first = !settings.views.game && !settings.follow;
    setMode('game');
    if (first) startAlign();
  });
  $('follow').checked = settings.follow;
  $('follow').addEventListener('change', (e) => {
    settings.follow = e.target.checked;
    updateFollow();
    overlay.setSettings({ follow: settings.follow });
  });
  // Switching to play hides the window for a moment, so wait before treating it as hidden.
  let hiding;
  overlay.onVisible((value) => {
    clearTimeout(hiding);
    hiding = setTimeout(() => { visible = value; if (!value) { endPing(); closeSettings(); } updateFollow(); }, value ? 0 : 600);
  });
  // On another screen now, so watch that one.
  overlay.onMoved(() => {
    if (!watching) return;
    watching = false;
    Follow.stop();
    setGameMap(false);
    updateFollow();
  });
  $('align').addEventListener('click', startAlign);
  const panel = setUpPanel();
  $('open-settings').addEventListener('click', () => openSettings());
  overlay.onOpenSettings(() => { if (aligning) endAlign(); openSettings(); });
  const doneSettings = () => { if (alone === 'settings') overlay.endAlone(); else closeSettings(); };
  document.querySelector('#settings form').addEventListener('submit', (e) => { e.preventDefault(); doneSettings(); });
  showMod(latestMod ?? data.mod);
  showUpdate(latestUpdate ?? data.update);
  $('version').textContent = data.version;
  for (const name of ['install', 'check']) $(`update-${name}`).addEventListener('click', () => overlay.updateAction(name));
  $('updates').checked = settings.updates;
  $('updates').addEventListener('change', (e) => overlay.setSettings({ updates: e.target.checked }));
  for (const name of ['install', 'remove', 'find']) $(`mod-${name}`).addEventListener('click', () => overlay.modAction(name));
  $('key-notice').hidden = !data.notice;
  $('key-notice').firstElementChild.textContent = data.notice;
  $('key-notice').lastElementChild.addEventListener('click', () => { $('key-notice').hidden = true; });
  $('open-credits').addEventListener('click', () => $('credits').showModal());
  document.querySelector('[data-wiki]').addEventListener('click', (e) => overlay.openWiki(e.currentTarget.dataset.wiki));
  const showLocked = (value) => {
    if (value && aligning) endAlign();
    document.body.classList.toggle('locked', value);
    panel.layout();
    through = value; // the main process has just decided who gets the mouse
    holding = false;
    // The big map was hidden, so its size needs measuring again.
    if (!value) refit(map);
    // Nothing of ours can be clicked while playing, so leave nothing open that needs closing.
    else { endPing(); closeSettings(); if (recipes.shown) { recipes.show(false); $('recipes-toggle').setAttribute('aria-pressed', false); } }
    if (value) document.activeElement?.blur();
    // The mouse may still be on the title, which takes clicks either way.
    if (mouseAt) checkMouse(...mouseAt);
  };
  const showState = (value, what) => {
    if (value) showAlone(what);
    showLocked(value);
    if (!value) showAlone(what);
  };
  overlay.onLocked(showState);
  showState(...(latestLocked ?? [data.locked, null]));
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('settings').open) { doneSettings(); return; }
    if (document.querySelector('dialog[open]')) return;
    if (aligning) endAlign();
    else if (recipes.shown) showRecipes(false);
    else if (ping) donePinging();
    else overlay.lock();
  });
  // Shortcuts that are a single letter would otherwise get in the way of typing in our own search boxes.
  const typing = (e, value) => { if (e.target.matches?.('input[type=search]')) overlay.typing(value); };
  addEventListener('focusin', (e) => typing(e, true));
  addEventListener('focusout', (e) => typing(e, false));
  document.body.dataset.ready = 'true';
}
init();
