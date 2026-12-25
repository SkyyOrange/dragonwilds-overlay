const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Align = require('../../src/align');
const settings = require('../../src/settings');

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('align recovers the scale and position of the game map', () => {
  const place = (p) => ({ x: p.x * 3 + 120, y: p.y * 3 - 45 });
  const a = { x: 50, y: 60 };
  const b = { x: 210, y: 140 };
  const s = Align.solve({ map: a, screen: place(a) }, { map: b, screen: place(b) });
  close(s.scale, 3);
  close(s.zoom, Math.log2(3));
  close(s.offset.x, 120);
  close(s.offset.y, -45);
  const c = Align.centre(s, { x: 1920, y: 1080 });
  close(place(c).x, 960);
  close(place(c).y, 540);
});

test('align refuses picks that are too close or are different places', () => {
  const at = (x, y) => ({ x, y });
  assert.strictEqual(Align.solve({ map: at(0, 0), screen: at(0, 0) }, { map: at(5, 5), screen: at(10, 10) }).error, 'close');
  assert.strictEqual(Align.solve({ map: at(1, 1), screen: at(0, 0) }, { map: at(1, 1), screen: at(500, 0) }).error, 'close');
  assert.strictEqual(Align.solve({ map: at(0, 0), screen: at(0, 0) }, { map: at(100, 0), screen: at(0, 300) }).error, 'mismatch');
});

test('settings round-trip, and damaged or odd files fall back safely', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-')), 'settings.json');
  assert.deepStrictEqual(settings.load(file), settings.DEFAULTS);
  settings.save(file, { ...settings.DEFAULTS, opacity: 0.5, enabled: ['type:Coal Node'] });
  assert.strictEqual(settings.load(file).opacity, 0.5);
  fs.writeFileSync(file, '{"opacity": 99, "enabled": "x", "views": {"own": {"lat": "a"}}, "mode": 4}');
  const s = settings.load(file);
  assert.deepStrictEqual([s.opacity, s.enabled, s.views, s.mode], [1, [], {}, 'own']);
  fs.writeFileSync(file, '{oops');
  assert.deepStrictEqual(settings.load(file), settings.DEFAULTS);
});

test('wiki parsing', async () => {
  const w = await import('../../scripts/wiki-parse.mjs');
  const { points, skipped } = w.parseMarkers('[{"x":1.4,"y":2},{"x":5,"y":6,"name":"A [[B|C]]"},{"x":-478566,"y":0},{"name":"no position"}]');
  assert.deepStrictEqual(points, [[1, 2], [5, 6, 'A C']]);
  assert.strictEqual(skipped, 2);
  assert.strictEqual(w.mergeName('Treasure Chest (Vestige Chance) (Dowdun Reach)'), 'Treasure Chest');
  const text = '{{Quest details\n|start = Speak to [[Bob]] in [[Town|the town]].|qtype=secondary\n|req=\n* [[One]]\n* Two\n}}\n{{Map|Bob\'s Cow|zoom=2}}';
  const maps = new Map([['Bob', [[1, 2]]], ["Bob's Cow", [[3, 4]]]]);
  const q = w.parseQuest('Q', text, maps, () => ({ cats: [] }), new Set(['Q']));
  assert.deepStrictEqual([q.start, q.kind, q.needs], ['Speak to Bob in the town.', 'secondary', 'One; Two']);
  assert.deepStrictEqual(q.points, [[3, 4, "Bob's Cow"], [1, 2, 'Bob']]);
});

test('shipped data is complete and inside the map', async () => {
  const { BOUNDS } = await import('../../scripts/wiki-parse.mjs');
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/markers.json'), 'utf8'));
  for (const name of ['Iron Ore Node', 'Coal Node', 'Garou King', 'Kalphite Worker', 'Lodestone']) {
    assert.ok(data.types.find((t) => t.name === name)?.points.length, name);
  }
  assert.ok(data.quests.find((q) => q.name === 'Dragon Slayer').points.length);
  for (const { name, points } of [...data.types, ...data.quests]) {
    for (const [x, y] of points) assert.ok(x >= BOUNDS.minX && x <= BOUNDS.maxX && y >= BOUNDS.minY && y <= BOUNDS.maxY, name);
  }
  for (const q of data.quests) assert.ok(!/[[\]{}|]/.test(q.start + q.needs), `${q.name} has leftover wiki markup`);
});
