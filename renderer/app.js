/* global L, Align, Follow, overlay */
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
  zoomControl: false, attributionControl: false, doubleClickZoom: false, boxZoom: false,
});
L.tileLayer('https://maps.runescape.wiki/dw/tiles/{z}/{x}_{y}.png', {
  bounds: WORLD, noWrap: true, minZoom: -1, maxZoom: 8, minNativeZoom: 0, maxNativeZoom: 4,
}).addTo(map);
const canvas = L.canvas({ padding: 0.3 });

const Mark = L.CircleMarker.extend({
  _updatePath() {
    const r = this._renderer;
    if (!r._drawing || this._empty()) return;
    const { x, y } = this._point;
    const size = this._radius;
    const shape = SHAPES[this.options.group];
    const ctx = r._ctx;
    ctx.beginPath();
    if (shape) {
      for (const [dx, dy] of shape) ctx.lineTo(x + dx * size, y + dy * size);
      ctx.closePath();
    } else ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(12,16,13,.85)';
    ctx.stroke();
    ctx.fillStyle = this.options.color;
    ctx.fill();
  },
});

// ---- State ---------------------------------------------------------------
let settings;
let entries = []; // one per resource, mob, quest or place type
let tab = 'resources';
let expanded = null;
let aligning = null;
let visible = true;
let following = false;
const active = new Map(); // id -> { layer, color }

const markRadius = () => Math.max(3.5, Math.min(9, 3.5 + map.getZoom())) * settings.markerSize;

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
    const mark = new Mark([p[1], p[0]], { renderer: canvas, radius, color, group: entry.group });
    mark.point = p;
    return mark;
  }));
  layer.bindTooltip((mark) => tooltip(entry, mark.point), { sticky: true, direction: 'top', offset: [0, -8] });
  layer.addTo(map);
  active.set(entry.id, { layer, color });
}

function disable(id) {
  active.get(id)?.layer.remove();
  active.delete(id);
}

function saveEnabled() {
  overlay.setSettings({ enabled: [...active.keys()] });
}

let lastRadius;
function resizeMarks() {
  const r = markRadius();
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

function row(entry) {
  const box = el('input', { type: 'checkbox', checked: active.has(entry.id), disabled: !entry.points.length });
  const count = el('span', { className: 'count', textContent: entry.points.length || 'not mapped' });
  const label = el('label', { className: 'row' }, box, swatch(entry), el('span', { className: 'name', textContent: entry.name }), count);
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
    const links = el('div');
    if (entry.points.length) {
      const go = el('button', { className: 'link', textContent: 'Show on map' });
      go.addEventListener('click', () => {
        enable(entry);
        saveEnabled();
        map.fitBounds(L.latLngBounds(entry.points.map((p) => [p[1], p[0]])), { paddingTopLeft: [380, 90], paddingBottomRight: [60, 60], maxZoom: 4 });
        renderList();
      });
      links.append(go);
    }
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
  if (aligning || following || document.body.classList.contains('corner')) return;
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

function setMode(mode) {
  settings.mode = mode;
  overlay.setSettings({ mode });
  document.body.classList.toggle('game', mode === 'game');
  $('mode-own').setAttribute('aria-checked', mode === 'own');
  $('mode-game').setAttribute('aria-checked', mode === 'game');
  $('opacity-label').hidden = mode === 'game';
  updateFollow();
  applyView();
}

// The small map shows whatever was in the middle of the big one.
function setPlaying(value) {
  const { classList } = document.body;
  classList.toggle('locked', value);
  const corner = value && settings.mode === 'own';
  if (corner === classList.contains('corner')) return;
  const centre = map.getCenter();
  const zoom = map.getZoom();
  if (corner) settings.views.own = { lat: centre.lat, lng: centre.lng, zoom };
  classList.add('corner');
  map.invalidateSize({ animate: false, pan: false });
  if (corner) map.setView(centre, zoom, { animate: false });
  else {
    const view = settings.views.own;
    classList.remove('corner');
    // Resizing reports a move, which would otherwise replace the remembered view.
    map.invalidateSize({ animate: false, pan: false });
    settings.views.own = view;
    applyView();
  }
}

function applyCorner() {
  document.body.dataset.corner = settings.corner;
  document.documentElement.style.setProperty('--corner-size', `${settings.cornerSize}px`);
}

// ---- Following the game's map ----------------------------------------------
const MAP_PIXELS = 8208; // width of the picture data/map-index.bin was made from

function canMove(value) {
  for (const h of [map.dragging, map.scrollWheelZoom]) value ? h.enable() : h.disable();
}

function updateFollow() {
  const want = settings.mode === 'game' && settings.follow && visible && !aligning;
  $('align').hidden = settings.mode === 'own' || settings.follow;
  if (want === following) return;
  following = want;
  document.body.classList.toggle('searching', want);
  canMove(!want); // the game's map decides the view
  if (!want) { Follow.stop(); hint(''); return; }
  hint(`Press ${settings.lockKey}, then open the game's map. Your markers appear on it and move with it.`);
  Follow.start(placeOnGameMap).catch((e) => followFailed(e.message));
}

function followFailed(message) {
  console.error('Following stopped:', message);
  settings.follow = false; // not saved, so the next start tries again
  $('follow').checked = false;
  updateFollow();
  hint('The overlay couldn\'t watch the screen for the game\'s map. Use "Line up" to place the markers yourself.', true);
}

function placeOnGameMap({ view, width, error }) {
  if (error) { followFailed(error); return; }
  document.body.classList.toggle('searching', !view);
  if (!view) return;
  hint('');
  const css = innerWidth / width;
  const placed = { scale: (view.scale * css * MAP_PIXELS) / 384, offset: { x: view.x * css, y: view.y * css } };
  const centre = crs.pointToLatLng(L.point(Align.centre(placed, map.getSize())), 0);
  const zoom = Math.log2(placed.scale);
  // Skip tiny wobble so still markers look still.
  const moved = map.latLngToContainerPoint(centre).distanceTo(map.getSize().divideBy(2));
  if (moved < 1.5 && Math.abs(zoom - map.getZoom()) < 0.003) return;
  map.setView(centre, zoom, { animate: false });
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
function showKeys() {
  $('toggle-key').textContent = $('set-toggle').textContent = settings.toggleKey;
  $('lock-key').textContent = $('set-lock').textContent = settings.lockKey;
}

// Turns a key press into the shortcut names Electron understands.
function shortcutFrom(e) {
  let key = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (/^F\d{1,2}$/.test(e.code)) key = e.code;
  else if (['Insert', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.code)) key = e.code;
  if (!key) return null;
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
  // A bare letter or number would stop that key working in the game.
  if (key.length === 1 && !e.ctrlKey && !e.altKey) return null;
  return [...mods, key].join('+');
}

function captureKey(button, name) {
  const message = $('key-message');
  const say = (text, bad) => { message.textContent = text; message.classList.toggle('bad', !!bad); };
  overlay.pauseKeys();
  button.textContent = 'Press keys';
  say('Use Ctrl or Alt with a letter, or a function key. Esc cancels.');
  const finish = async (value) => {
    removeEventListener('keydown', onKey, true);
    button.removeEventListener('blur', cancel);
    const wanted = value ?? settings[name];
    const res = await overlay.setKeys({ toggleKey: settings.toggleKey, lockKey: settings.lockKey, [name]: wanted });
    settings.toggleKey = res.toggleKey;
    settings.lockKey = res.lockKey;
    showKeys();
    if (!res.ok) say(`${wanted} is already in use. Try another.`, true);
    else say(value ? 'Saved.' : 'Not changed.');
  };
  const cancel = () => finish(null);
  const onKey = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') finish(null);
    else {
      const value = shortcutFrom(e);
      if (value) finish(value);
    }
  };
  addEventListener('keydown', onKey, true);
  button.addEventListener('blur', cancel);
}

// ---- Start ---------------------------------------------------------------
async function init() {
  const [data, saved] = await Promise.all([overlay.getData(), overlay.getSettings()]);
  settings = saved;
  const SECTION_ORDER = ['Ore and stone', 'Trees and wood', 'Plants and food', 'Runes', 'Fishing', 'Salvage', 'Bosses', 'Creatures', 'Main quests', 'Side quests', 'Places', 'Treasure'];
  const quests = data.quests.map((q) => ({ ...q, group: 'quests', section: q.kind === 'primary' ? 'Main quests' : 'Side quests' }));
  const order = (e) => GROUPS.findIndex((g) => g[0] === e.group) * 100 + SECTION_ORDER.indexOf(e.section);
  entries = [...data.types, ...quests]
    .map((e) => ({
      ...e,
      id: `${e.group === 'quests' ? 'quest' : 'type'}:${e.name}`,
      text: [e.name, e.section, ...(e.group === 'quests' ? [e.start, ...e.points.map((p) => p[2])] : [])].join(' ').toLowerCase(),
    }))
    .sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));

  for (const [group, title] of GROUPS) {
    const b = el('button', { textContent: title });
    b.dataset.group = group;
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => { tab = group; $('search').value = ''; $('list').scrollTop = 0; renderList(); });
    $('tabs').append(b);
  }

  setMode(settings.mode);
  const byId = new Map(entries.map((e) => [e.id, e]));
  for (const id of settings.enabled) if (byId.has(id)) enable(byId.get(id));
  renderList();
  showKeys();
  $('data-date').textContent = data.generated;

  map.on('moveend', rememberView);
  map.on('zoomend', resizeMarks);

  const setAlpha = (v) => document.documentElement.style.setProperty('--map-alpha', v);
  $('opacity').value = settings.opacity;
  setAlpha(settings.opacity);
  $('opacity').addEventListener('input', (e) => setAlpha(e.target.value));
  $('opacity').addEventListener('change', (e) => overlay.setSettings({ opacity: Number(e.target.value) }));
  $('marker-size').value = settings.markerSize;
  $('marker-size').addEventListener('input', (e) => { settings.markerSize = Number(e.target.value); resizeMarks(); });
  $('marker-size').addEventListener('change', () => overlay.setSettings({ markerSize: settings.markerSize }));

  $('corner').value = settings.corner;
  $('corner-size').value = settings.cornerSize;
  applyCorner();
  $('corner').addEventListener('change', (e) => { settings.corner = e.target.value; applyCorner(); overlay.setSettings({ corner: settings.corner }); });
  $('corner-size').addEventListener('change', (e) => { settings.cornerSize = Number(e.target.value); applyCorner(); overlay.setSettings({ cornerSize: settings.cornerSize }); });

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
    hiding = setTimeout(() => { visible = value; updateFollow(); }, value ? 0 : 600);
  });
  $('align').addEventListener('click', startAlign);
  $('lock').addEventListener('click', () => overlay.lock());
  $('hide').addEventListener('click', () => overlay.hide());
  $('quit').addEventListener('click', () => overlay.quit());
  $('open-settings').addEventListener('click', () => $('settings').showModal());
  $('open-credits').addEventListener('click', () => $('credits').showModal());
  $('set-toggle').addEventListener('click', (e) => captureKey(e.currentTarget, 'toggleKey'));
  $('set-lock').addEventListener('click', (e) => captureKey(e.currentTarget, 'lockKey'));
  document.querySelector('[data-wiki]').addEventListener('click', (e) => overlay.openWiki(e.currentTarget.dataset.wiki));
  overlay.onLocked((value) => {
    if (value && aligning) endAlign();
    setPlaying(value);
  });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (aligning) endAlign();
    else overlay.hide();
  });
  document.body.dataset.ready = 'true';
}
init();
