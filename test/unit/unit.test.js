const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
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
  assert.deepStrictEqual([s.opacity, s.enabled, s.views, s.mode], [1, [], {}, 'game']);
  fs.writeFileSync(file, '{oops');
  assert.deepStrictEqual(settings.load(file), settings.DEFAULTS);
});

test('only shortcuts that type something stop for a text box', () => {
  assert.deepStrictEqual(['J', 'Shift+J', 'num5', '`', 'Home', 'Alt+J', 'Ctrl+Shift+J', 'F8', 'Shift+F8'].map(settings.types),
    [true, true, true, true, true, false, false, false, false]);
});

// Makes a small zip file.
function zipOf(files) {
  const parts = [];
  const list = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const packed = zlib.deflateRawSync(Buffer.from(text));
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(text.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(head, Buffer.from(name), packed);
    list.push(entry, Buffer.from(name));
    at += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...list, end]);
}

test('the game mod is found, installed, updated and removed, and nothing else is touched', async () => {
  const m = require('../../src/modinstall');
  const steam = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-steam-'));
  const second = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-games-'));
  assert.strictEqual(await m.findGame([], steam), null);
  fs.mkdirSync(path.join(steam, 'steamapps'));
  fs.writeFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"{"1"{"path" "${second.replaceAll('\\', '\\\\')}"}}`);
  const game = path.join(second, 'steamapps', 'common', 'RSDragonwilds', 'RSDragonwilds', 'Binaries', 'Win64');
  fs.mkdirSync(game, { recursive: true });
  fs.writeFileSync(path.join(game, 'RSDragonwilds-Win64-Shipping.exe'), '');
  assert.strictEqual(await m.findGame([], steam), game);
  assert.strictEqual(await m.findGame([path.join(second, 'steamapps', 'common', 'RSDragonwilds')], null), game);
  assert.strictEqual(m.check(game), 'missing');

  const zip = zipOf({ 'dwmapi.dll': 'loader', 'ue4ss/UE4SS.dll': 'dll', 'ue4ss/Mods/mods.txt': 'CheatManagerEnablerMod : 1\nConsoleEnablerMod : 1\nBPModLoaderMod : 1\n' });
  const sha = crypto.createHash('sha256').update(zip).digest('hex');
  const read = (...p) => fs.readFileSync(path.join(game, ...p), 'utf8');
  await assert.rejects(m.install(game, async () => zip), /isn't the expected file/);
  assert.deepStrictEqual(fs.readdirSync(game), ['RSDragonwilds-Win64-Shipping.exe'], 'a wrong download changes nothing');
  assert.strictEqual(await m.install(game, async () => zip, sha), true);
  assert.strictEqual(m.check(game), 'ready');
  assert.strictEqual(read('ue4ss', 'Mods', 'mods.txt'), 'CheatManagerEnablerMod : 0\nConsoleEnablerMod : 0\nBPModLoaderMod : 1\n');

  // An older mod is replaced without downloading anything or changing the loader's settings.
  const lua = path.join(game, 'ue4ss', 'Mods', 'DragonwildsOverlay', 'Scripts', 'main.lua');
  fs.writeFileSync(lua, '-- before versions');
  fs.writeFileSync(path.join(game, 'ue4ss', 'Mods', 'mods.txt'), 'mine');
  assert.strictEqual(m.check(game), 'old');
  assert.strictEqual(await m.install(game, () => assert.fail('no download needed')), false);
  assert.strictEqual(m.check(game), 'ready');
  assert.strictEqual(read('ue4ss', 'Mods', 'mods.txt'), 'mine');

  m.remove(game);
  assert.strictEqual(m.check(game), 'missing');
  assert.ok(!fs.existsSync(path.join(game, 'ue4ss', 'Mods', 'DragonwildsOverlay')));
  assert.strictEqual(read('dwmapi.dll'), 'loader', 'other mods may need it');

  // Someone else's dwmapi.dll stays.
  fs.rmSync(path.join(game, 'ue4ss'), { recursive: true });
  await assert.rejects(m.install(game, async () => zip, sha), /Another mod loader/);
  assert.strictEqual(read('dwmapi.dll'), 'loader');

  // UE4SS's own, left behind when the rest was deleted, is replaced. Unless it points to another folder.
  const left = Buffer.concat([Buffer.from('MZ'), Buffer.from('UE4SS Injection Proxy', 'utf16le')]);
  fs.writeFileSync(path.join(game, 'dwmapi.dll'), left);
  assert.strictEqual(m.check(game), 'missing');
  fs.writeFileSync(path.join(game, 'override.txt'), 'D:\\ue4ss');
  await assert.rejects(m.install(game, async () => zip, sha), /Another mod loader/);
  assert.ok(fs.readFileSync(path.join(game, 'dwmapi.dll')).equals(left));
  fs.rmSync(path.join(game, 'override.txt'));
  assert.strictEqual(await m.install(game, async () => zip, sha), true);
  assert.strictEqual(m.check(game), 'ready');
  assert.strictEqual(read('dwmapi.dll'), 'loader');
});

test('new versions are recognised, and only what an update left is deleted', async () => {
  const u = require('../../src/update');
  assert.deepStrictEqual([['0.14.0', '0.13.9'], ['1.0.0', '0.99.99'], ['0.14.0', '0.14.0'], ['0.9.0', '0.14.0']].map(([a, b]) => u.isNewer(a, b)), [true, true, false, false]);
  const asset = {
    name: 'DragonwildsOverlay-0.15.0.exe', digest: `sha256:${'a'.repeat(64)}`,
    browser_download_url: 'https://github.com/SkyyOrange/dragonwilds-overlay/releases/download/v0.15.0/DragonwildsOverlay-0.15.0.exe',
  };
  assert.strictEqual(u.parse({ assets: [{ name: 'notes.txt' }, asset] }).version, '0.15.0');
  for (const wrong of [{ digest: null }, { browser_download_url: 'https://example.com/a.exe' }, { name: '../DragonwildsOverlay-0.15.0.exe' }]) {
    assert.strictEqual(u.parse({ assets: [{ ...asset, ...wrong }] }), null);
  }
  assert.strictEqual(await u.newest(async () => new Response('', { status: 404 })), null);
  await assert.rejects(u.newest(async () => new Response('', { status: 403 })), /403/);

  // The single .exe of 0.14.1 and older, which started the installer from the same folder.
  const left = (installer, command) => u.leftovers(`${installer}\r\n${command}\r\n`, '0.15.0');
  const folder = 'C:\\My games\\';
  const installer = `${folder}DragonwildsOverlay-0.15.0.exe`;
  const old = `${folder}DragonwildsOverlay-0.14.1.exe`;
  assert.deepStrictEqual(left(installer, `"${installer}" "--replaces=${old}"`), [old, installer]);
  assert.deepStrictEqual(left('D:\\a\\DragonwildsOverlay-0.15.0.exe', 'x --replaces=D:\\a\\DragonwildsOverlay-0.14.0.exe'), ['D:\\a\\DragonwildsOverlay-0.14.0.exe', 'D:\\a\\DragonwildsOverlay-0.15.0.exe']);
  assert.deepStrictEqual(left('D:\\DragonwildsOverlay-0.15.0.exe', `x "--replaces=${old}"`), [old], 'an installer kept somewhere else stays');
  assert.deepStrictEqual(left(installer, `"${installer}"`), [], 'started by hand');
  const downloaded = 'C:\\Temp\\DragonwildsOverlay-update\\DragonwildsOverlay-0.15.0.exe';
  assert.deepStrictEqual(left(downloaded, `${downloaded} --updated`), [downloaded]);
  for (const name of ['other.exe', 'DragonwildsOverlay-0.15.0.exe', 'DragonwildsOverlay-0.16.0.exe']) assert.deepStrictEqual(left(installer, `x "--replaces=${folder}${name}"`), []);

  const place = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-'));
  const file = (name, text = '') => { fs.writeFileSync(path.join(place, name), text, 'utf16le'); return path.join(place, name); };
  const kept = file('mine.exe');
  const gone = [file('DragonwildsOverlay-0.15.0.exe'), file('DragonwildsOverlay-0.15.1.exe.part'), file('started-as.txt', 'x\r\nx\r\n')];
  u.cleanUp(place, place, '0.15.0');
  assert.deepStrictEqual([kept, ...gone].map((f) => fs.existsSync(f)), [true, false, false, false]);
});

test('zip files with unsafe names are refused', () => {
  const { unzip } = require('../../src/unzip');
  assert.throws(() => unzip(zipOf({ '../out.txt': 'x' })), /Unsafe/);
  assert.throws(() => unzip(Buffer.from('nope')), /Not a zip/);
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

test('track finds the view most matches agree on, and rejects scattered ones', () => {
  const Track = require('../../src/track');
  const view = { scale: 0.4, x: -300, y: 120 };
  let seed = 7;
  const r = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const good = Array.from({ length: 20 }, () => { const mx = 1000 + r(2000); const my = r(2000); return { mx, my, sx: mx * 0.4 - 300, sy: my * 0.4 + 120, scale: 0.41, tol: 2.5 }; });
  const bad = Array.from({ length: 60 }, () => ({ mx: r(8000), my: r(8000), sx: r(960), sy: r(540), scale: 0.4, tol: 2.5 }));
  const got = Track.solve([...bad, ...good], { minAgree: 10 });
  for (const k of ['scale', 'x', 'y']) assert.ok(Math.abs(got[k] - view[k]) < 0.01, `${k} ${got[k]}`);
  assert.strictEqual(Track.solve(bad, { minAgree: 10 }), null);
});

test('position lines are read only when complete and real', () => {
  const { parse } = require('../../src/position');
  assert.deepStrictEqual(parse('12.5 -7.0 3.0 90.0 4 end\n'), { x: 12.5, y: -7, z: 3, yaw: 90, count: 4, world: true, menu: false, screen: 'play', old: true });
  assert.strictEqual(parse('12.5 -7.0 3.0 90.0 4 menu end\n').menu, true);
  assert.strictEqual(parse('12.5 -7.0 3.0 90.0 4 play end\n').menu, false);
  for (const name of ['inventory', 'map']) {
    const { menu, screen } = parse(`12.5 -7.0 3.0 90.0 4 ${name} end\n`);
    assert.deepStrictEqual([menu, screen], [true, name]);
  }
  assert.strictEqual(parse('12.5 -7.0 3.0 90.0 4 play end\n').old, false);
  assert.strictEqual(parse('0.0 0.0 0.0 0.0 4 menu end').world, false);
  for (const bad of ['', '12.5 -7.0 3.0', '12.5 -7.0 3.0 90.0 4', 'a b c d e end']) assert.strictEqual(parse(bad), null, bad);
});

test('marker lists for the game are complete, limited, and clean up after themselves', () => {
  const gamemap = require('../../src/gamemap');
  const folder = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dwo-'));
  const pictures = ['data:image/png;base64,AAAA'];
  const revision = gamemap.send({ size: 28, pictures, points: [[0, 12.34, -5]] }, folder);
  assert.strictEqual(fs.readFileSync(path.join(folder, 'icons.txt'), 'utf8'), `${revision} 28\n0 12.3 -5.0\nend\n`);
  assert.deepStrictEqual(fs.readdirSync(path.join(folder, 'icons')), [`${revision}-0.png`]);
  const many = Array.from({ length: gamemap.MOST + 1 }, () => [0, 1, 2]);
  assert.strictEqual(gamemap.send({ size: 28, pictures, points: many }, folder), null);
  assert.strictEqual(fs.readFileSync(path.join(folder, 'icons.txt'), 'utf8').split('\n').length, 3);
  assert.deepStrictEqual(fs.readdirSync(path.join(folder, 'icons')), []);
  assert.deepStrictEqual(gamemap.parseShown('12 3 ok end\n'), { revision: 12, count: 3, ok: true });
  assert.strictEqual(gamemap.parseShown('12 3 ok'), null);
});

test('dungeon pictures are asked for, made visible, kept, and only read when whole', async (t) => {
  const dungeon = require('../../src/dungeon');
  const { PNG } = require('pngjs');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-'));
  const store = path.join(folder, 'kept');
  dungeon.ask(true, folder);
  assert.strictEqual(fs.readFileSync(path.join(folder, 'dungeons.txt'), 'utf8'), 'on -11075 408925 -117685 302315 end\n');
  // The game saves colours that are completely see-through. The left half has nothing in it.
  const png = new PNG({ width: 8, height: 8 });
  for (let i = 0; i < 64; i++) png.data.set(i % 8 >= 4 ? [4, 5, 6, 0] : [10, 10, 10, 0], i * 4);
  const end = PNG.sync.write(png);
  // What the game leaves behind the end.
  const whole = Buffer.concat([end, Buffer.from('rest of an older picture'), Buffer.alloc(3000)]);
  const put = (name, data) => fs.writeFileSync(path.join(folder, 'dungeon', name), data);
  const got = [];
  const notes = [];
  const timer = dungeon.watch({ tell: (p) => got.push(p), note: (text) => notes.push(text), store, folder });
  t.after(() => clearInterval(timer)); // or a failure would never end
  const until = async (fn) => { for (let i = 0; i < 100 && !fn(); i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(fn()); };
  put('-59_40.png', end.subarray(0, 60));
  await new Promise((r) => setTimeout(r, 500));
  assert.deepStrictEqual(got, []);
  put('-59_40.png', whole);
  await until(() => got.length === 1);
  assert.deepStrictEqual([got[0].name, Math.round(got[0].light)], ['-59_40', 43]);
  const kept = PNG.sync.read(fs.readFileSync(path.join(store, '-59_40.png')));
  assert.deepStrictEqual([[...kept.data.subarray(0, 4)], [...kept.data.subarray(16, 20)]], [[0, 0, 0, 0], [39, 43, 46, 255]]);
  // An empty one doesn't replace it.
  put('-59_40.png', PNG.sync.write(new PNG({ width: 8, height: 8 })));
  await until(() => !fs.readdirSync(path.join(folder, 'dungeon')).length);
  clearInterval(timer);
  assert.strictEqual(got.length, 1);
  assert.deepStrictEqual(dungeon.list(store), ['-59_40']);
  assert.deepStrictEqual({ ...dungeon.load(store, '-59_40'), gone: [] }, got[0]);
  assert.strictEqual(dungeon.load(store, '../settings'), null);
  assert.deepStrictEqual(dungeon.list(path.join(folder, 'none')), []);
  // The mod, the overlay's window and this file must agree on the size of a square, and on the edges of the surface.
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
  for (const f of ['mod/DragonwildsOverlay/Scripts/main.lua', 'renderer/dungeon.js']) assert.strictEqual(Number(/SQUARE = (\d+)/.exec(read(f))[1]), dungeon.SQUARE);
  const { BOUNDS } = await import('../../scripts/wiki-parse.mjs');
  assert.deepStrictEqual(dungeon.SURFACE, [BOUNDS.minX, BOUNDS.maxX, BOUNDS.minY, BOUNDS.maxY]);
});

test('the map is still recognised under hundreds of icons', async () => {
  const Track = require('../../src/track');
  let cv = require('@techstark/opencv-js');
  if (cv instanceof Promise) cv = await cv;
  else if (!cv.Mat) await new Promise((done) => { cv.onRuntimeInitialized = done; });
  // A made-up map: soft shapes with a little contrast.
  let seed = 5;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const size = 2000;
  const map = new cv.Mat(size, size, cv.CV_8UC1, new cv.Scalar(110));
  for (let i = 0; i < 9000; i++) {
    const [x, y, w, h] = [rand(size - 40), rand(size - 40), 4 + rand(30), 4 + rand(30)];
    const c = 80 + rand(70);
    for (let v = y; v < y + h; v++) map.data.fill(c, v * size + x, v * size + x + w);
  }
  const index = Track.readIndex(Track.buildIndex(cv, map));
  const view = { scale: 1, x: -500, y: -600 };
  const [width, height] = [960, 540];
  const frame = new cv.Mat(height, width, cv.CV_8UC1);
  for (let v = 0; v < height; v++) frame.data.set(map.data.subarray((v + 600) * size + 500, (v + 600) * size + 500 + width), v * width);
  const right = (at) => !!at && Math.abs(at.scale - 1) < 0.01 && Math.hypot(at.x - view.x, at.y - view.y) < 2;
  assert.ok(right(Track.follow(cv, index, frame, view)));
  // Round icons with dark rims and busy pictures, much stronger than the map.
  for (let i = 0; i < 400; i++) {
    const [cx, cy] = [10 + rand(width - 20), 10 + rand(height - 20)];
    for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) {
      const d = Math.hypot(a, b);
      if (d <= 8) frame.data[(cy + b) * width + cx + a] = d > 6.5 ? 10 : (a * 3 + b * 5) & 8 ? 250 : 30;
    }
  }
  assert.ok(!right(Track.follow(cv, index, frame, view)), 'the quick look is enough, so this tests nothing');
  assert.ok(right(Track.follow(cv, index, frame, view, 60, true)));
  for (const m of [map, frame]) m.delete();
});

test('lower levels in dungeon pictures are told apart, and each height is kept', async (t) => {
  const dungeon = require('../../src/dungeon');
  const { PNG } = require('pngjs');
  const size = 32;
  const make = (fn) => { const p = new PNG({ width: size, height: size }); for (let i = 0; i < size * size; i++) p.data.set([...fn(i % size, Math.floor(i / size)), 0], i * 4); return p; };
  // The left half is a room below, so it's the same from below the player's floor. On the right, that shows something else.
  const room = (x, y) => [9 + (x * 7 + y * 3) % 5, 6 + (x + y * 5) % 4, 4];
  const above = make((x, y) => (x < 16 ? room(x, y) : [20 + (x ^ y) % 6, 18, 12]));
  const under = make((x, y) => (x < 16 ? room(x, y) : room(x + 3, y)));
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-'));
  const store = path.join(folder, 'kept');
  dungeon.ask(true, folder);
  fs.mkdirSync(store);
  for (const name of ['1_2', '1_2_-900', '1_2_-420', '1_3_-500']) fs.writeFileSync(path.join(store, `${name}.png`), PNG.sync.write(above));
  const got = [];
  const timer = dungeon.watch({ tell: (p) => got.push(p), note() {}, store, folder });
  t.after(() => clearInterval(timer));
  fs.writeFileSync(path.join(folder, 'dungeon', '1_2_-500_under.png'), PNG.sync.write(under));
  await new Promise((r) => setTimeout(r, 500));
  assert.strictEqual(got.length, 0); // it waits for the other one
  fs.writeFileSync(path.join(folder, 'dungeon', '1_2_-500.png'), PNG.sync.write(above));
  for (let i = 0; i < 100 && !got.length; i++) await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(got[0].name, '1_2_-500');
  assert.deepStrictEqual(got[0].gone.sort(), ['1_2', '1_2_-420']);
  assert.deepStrictEqual(dungeon.list(store).sort(), ['1_2_-500', '1_2_-900', '1_3_-500']);
  // The mod is told, so that it doesn't take them again.
  assert.deepStrictEqual(fs.readFileSync(path.join(folder, 'dungeon-kept.txt'), 'utf8').trim().split('\n').sort(), ['1_2_-500', '1_2_-900', '1_3_-500', 'end']);
  const { data } = PNG.sync.read(fs.readFileSync(path.join(store, '1_2_-500.png')));
  const pixel = (x, y) => [...data.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)];
  assert.deepStrictEqual([pixel(8, 8)[3], pixel(24, 8)[3]], [254, 255]);
  assert.ok(pixel(8, 8)[2] > pixel(8, 8)[0] && pixel(24, 8)[0] > pixel(24, 8)[2]);
  await new Promise((r) => setTimeout(r, 300));
  assert.deepStrictEqual(fs.readdirSync(path.join(folder, 'dungeon')), []);
});

test('things in dungeons are read when whole, and kept until they should be in sight and are not', () => {
  const { parseThings, mergeThings } = require('../../src/dungeon');
  assert.strictEqual(parseThings('at 0 0\ncore 1 2 3'), null);
  assert.strictEqual(parseThings(''), null);
  const first = parseThings('at -150000 100000\r\ncore -150100 100000 -40\nvent-Fire -149000 100000 0\nchest -145000 100000 0\nore-Iron -150000 100900 7\nother 1 2 3\nend\n');
  assert.deepStrictEqual(first.things, [['core', -150100, 100000, -40], ['vent-Fire', -149000, 100000, 0], ['chest', -145000, 100000, 0], ['ore-Iron', -150000, 100900, 7]]);
  const known = mergeThings([], first);
  assert.strictEqual(known.length, 4);
  // The chest is too far away to say it's gone. The same thing isn't kept twice when it's a bit off.
  const later = mergeThings(known, parseThings('at -150000 100000\ncore -150101 100001 -41\nend'));
  assert.deepStrictEqual(later.map((t) => t[0]), ['core', 'chest']);
});

test('lodestones are read when whole, and the permanent ones told from the placed ones', () => {
  const { parse } = require('../../src/lodestones');
  assert.strictEqual(parse(''), null);
  assert.strictEqual(parse('60000 90000 5\n'), null);
  const none = parse('end\n');
  assert.deepStrictEqual(none.placed, []);
  assert.strictEqual(none.permanent.length, 6);
  assert.deepStrictEqual(none.permanent[2], [6133, 187357, 'Temple of Saradomin']);
  // Of the two near the Temple of Saradomin, the closer one is the game's own.
  const all = parse('60000 90000 5\r\n7000 188000 1\r\n6200 187300 -40\nend\n');
  assert.deepStrictEqual(all.placed, [[60000, 90000], [7000, 188000]]);
  assert.strictEqual(all.permanent.length, 6);
  assert.deepStrictEqual(all.permanent[2], [6200, 187300, 'Temple of Saradomin']);
});

test('recipes are read from wiki pages, including untidy ones', async () => {
  const { categorise, parseItem, parseRecipes, xpTemplates } = await import('../../scripts/recipe-parse.mjs');
  const text = `{{Infobox Item\n|name = Pie\n|image = Pie.png\n|item_type = [[Food]]\n|description = A '''pie'''.\n}}
{{Multi Recipe|title1=A|recipe1={{Recipe\n|facility = [[Grill]]\n|skill = Cooking\n|skillxp = {{CookingXP|Pie}}\n|mat1 = Flour|mat1qty = 1,200\n|mat2 = \n|output1 = Pie|output1pic=Pie (Big)|recipe = PLAN: Pie}}}}
{{Recipe|facility=Grill|mat1=|output1=Pie}}`;
  assert.deepStrictEqual(xpTemplates(text), ['{{CookingXP|Pie}}']);
  assert.deepStrictEqual(parseRecipes('Pie', text, new Map([['{{CookingXP|Pie}}', '12']])), [
    { out: 'Pie', qty: 1, picture: 'Pie (Big)', page: 'Pie', at: 'Grill', skill: 'Cooking', xp: 12, learn: 'PLAN: Pie', mats: [['Flour', 1200]] },
  ]);
  assert.deepStrictEqual(parseItem(text), { type: 'Food', group: '', about: 'A pie.', picture: 'Pie.png' });
  assert.strictEqual(categorise('Food', 'Grill'), 'Food and potions');
});

test('sources are read from the wiki, best chance first', async () => {
  const s = await import('../../scripts/source-parse.mjs');
  assert.deepStrictEqual(['Always', '1/4', '20/100', 'Varies', undefined].map(s.chance), [1, 0.25, 0.2, null, null]);
  assert.deepStrictEqual([['Flax (Farming)', 'other'], ['Zogre', 'combat'], ['Chest (Fellhollow)', 'other'], ['Goblin Pack', 'other'], ['Coal Node', 'other']].map((a) => s.kindOf(...a)),
    ['farm', 'mob', 'loot', 'loot', 'gather']);
  assert.deepStrictEqual(s.mergeDrops([{ from: 'A', qty: '1', share: 0.1 }, { from: 'B', qty: '2', share: 0.5 }, { from: 'A', qty: '3', share: 1 }]),
    [{ from: 'A', qty: '3', share: 1, upTo: true }, { from: 'B', qty: '2', share: 0.5 }]);
  assert.deepStrictEqual(s.placesOf("{{Infobox Monster\n|location1 = * [[A]]\n* [[Cave|B]] in [[C]]\n|location2 = [[A]]<br>D\n}}"), ['A', 'B in C', 'D']);
  assert.strictEqual(s.hintFrom("{{Infobox Item|name=X}}\n'''X''' is [[red]]. It is found in [[Y]].\n\n==More=="), 'It is found in Y.');
});

test('bonuses are read from the wiki in plain words', async () => {
  const { bonusesOf, effectsOf, perkText } = await import('../../scripts/bonus-parse.mjs');
  assert.strictEqual(perkText('Grants a 30% XP BOOST for the [[Prayer|ARTISAN]] Skill'), 'Grants a 30% XP boost for the Prayer skill');
  const perks = new Map([['Meaty Meal', 'Reduces hunger drain by 25%']]);
  assert.deepStrictEqual(bonusesOf('{{Infobox Item|name=Pie|health=60|sustenance=Moderate (30)|hydration=0}}\n{{Infobox Bonus Perk|perk1=Meaty Meal|duration1=600}}', perks), {
    stats: [['Health', '+60'], ['Sustenance (hunger)', '+30']], effects: [['Meaty Meal', 'Reduces hunger drain by 25%', 600]],
  });
  assert.deepStrictEqual(bonusesOf('{{Infobox Weapon|power=8|damagetype=Slash|basedmg=89 - 187|durability=1900|specialaction=[[Leap]] ([[File:A.png|width=25x25]] 25)}}', perks), {
    stats: [['Power level', '8'], ['Damage', '89–187 Slash'], ['Durability', '1,900']], effects: [['Special attack', 'Leap, uses 25% of the special attack bar', 0]],
  });
  assert.deepStrictEqual(bonusesOf('{{Infobox Armour|meleedefence=+5|magicdefence=+0|setbonus1=-33% Cost|setbonus2=+50% Crit}}', perks), { stats: [['Melee defence', '+5']], set: ['-33% Cost', '+50% Crit'] });
  assert.deepStrictEqual(effectsOf("* VELGAR'S FURY:\nPARRYING hurts\n* Reduced DURABILITY"), [["Velgar's fury", 'Parrying hurts'], ['', 'Reduced durability']]);
  assert.strictEqual(bonusesOf('{{Infobox Item|name=Stone}}', perks), null);
});

test('shipped bonuses belong to things in the recipe window and are explained', () => {
  const read = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, `../../data/${n}.json`), 'utf8'));
  const { items } = read('bonuses');
  const pages = new Set([...read('recipes').recipes.map((r) => r.page), ...Object.entries(read('sources').items).map(([n, s]) => s.page ?? n)]);
  assert.ok(Object.keys(items).length > 500);
  for (const [name, b] of Object.entries(items)) {
    assert.ok(pages.has(name), name);
    for (const e of b.effects ?? []) assert.ok(e[1], `${name}: ${e[0]}`);
  }
  assert.ok(!/[{}|<>]|\[\[|undefined/.test(Object.values(items).flatMap((b) => [b.stats, b.effects, b.set].flat(2)).join(' ')), 'leftover wiki markup');
});

test('every ingredient that nobody makes says where to get it', () => {
  const read = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, `../../data/${n}.json`), 'utf8'));
  const { recipes } = read('recipes');
  const { items, places } = read('sources');
  const made = new Set(recipes.flatMap((r) => [r.out, r.picture]));
  for (const name of new Set(recipes.flatMap((r) => r.mats.map((m) => m[0])))) {
    const s = items[name];
    if (!made.has(name)) assert.ok(s?.from || s?.sold || s?.hint, name);
  }
  assert.deepStrictEqual(items['Ascension Shard (Power Level 5)'].from.filter((f) => f[0] === 'mob').map((f) => f[1]), ['Green Dragon', 'Imaru', 'Zogre']);
  assert.ok(!/[{}|<>]|\[\[/.test([...Object.values(places).flat(), ...Object.values(items).flatMap((i) => [i.about, i.hint])].join(' ')), 'leftover wiki markup');
});

test('shipped station entries are complete', () => {
  const { pictures } = require('../../data/recipes.json');
  const { recipes } = require('../../data/stations.json');
  assert.ok(recipes.length > 100);
  for (const r of recipes) {
    assert.ok(r.at && r.mats.length === 1 && (r.gives || (r.out && r.qty > 0)), JSON.stringify(r));
    for (const n of [r.picture, r.mats[0][0]]) assert.ok(!n || pictures[n] != null, n);
  }
  assert.deepStrictEqual(recipes.filter((r) => r.at === 'Blessed Vessel').map((r) => [r.mats[0][0], r.gives]), [['Holy Water', '+200% Prayer XP'], ['Sacred Oil', '+400% Prayer XP']]);
});

test('shipped recipes are complete', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/recipes.json'), 'utf8'));
  assert.ok(data.recipes.length > 1700);
  for (const r of data.recipes) {
    assert.ok(r.out && r.mats.length && r.mats.every(([n, q]) => n && q > 0), r.out);
    assert.ok(!/[{}|<>]|\[\[/.test([r.out, r.at, r.learn, r.about, ...r.mats.map((m) => m[0])].join(' ')), `${r.out} has leftover wiki markup`);
  }
});

test('the player counts as in the game only in a world, with the game in front', () => {
  const presence = require('../../src/presence');
  const mod = (alive, inWorld) => ({ alive, inWorld });
  const seen = (front, open = true, sameScreen = true) => ({ known: true, program: '', front, open, sameScreen });
  const is = (...a) => presence.create()(...a);
  assert.ok(is(seen('game'), mod(true, true), true));
  assert.ok(!is(seen('game'), mod(true, false), true), 'main menu');
  assert.ok(!is(seen('other'), mod(true, true), true), 'another program over the game');
  assert.ok(is(seen('other', true, false), mod(true, true), true), 'another program on another screen');
  assert.ok(is(seen('self'), mod(true, true), true), 'using the list');
  assert.ok(!is(seen('self', false), mod(false, false), true), 'the game is closed');
  assert.ok(is(seen('game'), mod(false, false), false), 'without the mod');
  assert.ok(is({ ...seen('other', false), known: false, program: 'NewName.exe' }, mod(true, true), true), 'the game was renamed');
  assert.ok(!is({ ...seen('other', false), known: false, program: 'explorer.exe' }, mod(true, true), true), 'the desktop');
  // A mod that never speaks up doesn't keep the overlay away for good.
  const isPresent = presence.create();
  assert.ok(!isPresent(seen('game'), mod(false, false), true, 0));
  assert.ok(isPresent(seen('game'), mod(false, false), true, presence.QUIET + 1));
});

test('enemies are read when whole, asked for, and dropped when the game stops telling', async () => {
  const enemies = require('../../src/enemies');
  assert.deepStrictEqual(enemies.parse('7\r\n3 -100 200 -5 Goblin Warrior\r\nend\r\n'), { count: 7, list: [[3, -100, 200, -5, 'Goblin Warrior']] });
  assert.deepStrictEqual(enemies.parse('7\nend\n'), { count: 7, list: [] });
  assert.strictEqual(enemies.parse('7\n3 -100 200 -5 Goblin Warrior\n'), null);
  assert.strictEqual(enemies.parse(''), null);
  assert.strictEqual(enemies.parse('end\n'), null);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-'));
  enemies.ask(true, folder);
  assert.strictEqual(fs.readFileSync(path.join(folder, 'enemies-wanted.txt'), 'utf8'), 'on end\n');
  const file = path.join(folder, 'enemies.txt');
  // Left from the last time the game ran.
  fs.writeFileSync(file, '90\n1 5 5 5 Wolf\nend\n');
  const told = [];
  const watcher = enemies.watch((list) => told.push(list), folder);
  await new Promise((done) => { setTimeout(done, 300); });
  assert.deepStrictEqual(told, []);
  fs.writeFileSync(file, '1\n1 5 5 5 Wolf\nend\n');
  await new Promise((done) => { setTimeout(done, 300); });
  assert.deepStrictEqual(told, [[[1, 5, 5, 5, 'Wolf']]]);
  await new Promise((done) => { setTimeout(done, 3300); });
  watcher.stop();
  assert.deepStrictEqual(told.at(-1), []);
});

test('the open crafting station is recognised by its title, or else by its class', async () => {
  const stations = require('../../src/stations');
  const known = stations.names([...require('../../data/recipes.json').recipes, ...require('../../data/stations.json').recipes]);
  for (const n of ['Tannery', 'Loom', 'Compost Bin', 'Incense Burner', 'Blessed Vessel']) assert.ok(known.includes(n), n);
  assert.ok(!known.includes('Build Menu') && !known.includes(''));
  const name = (kind, ...lines) => stations.recognise(stations.parse(`open ${kind}\r\n${lines.join('\r\n')}\r\nend\r\n`), known);
  assert.strictEqual(name('process', 'class BP_BaseBuilding_Loom_C', 'panel shown A', 'text TANNERY', 'text ADD INPUT'), 'Tannery');
  // The game's spelling, seen on 2026-12-30. The wiki has one l.
  assert.strictEqual(name('craft', 'panel shown A', 'text Craft', "text Jeweller's Bench"), "Jeweler's Bench");
  assert.strictEqual(name('process', 'class BP_BaseBuilding_Tannery_Advanced_C', 'panel shown A', 'text Gerberei'), 'Advanced Tannery');
  assert.strictEqual(name('craft', 'class BP_BaseBuilding_BlacksmithBench_C'), "Blacksmith's Bench");
  assert.strictEqual(name('craft', 'class BP_Something_C', 'panel shown A', 'text ADD INPUT'), null);
  // What the compost part says before it's used, also at other stations.
  const unused = ['text Title', 'text 20/100', 'text Super Compost Bin', 'text Sub text line here'];
  assert.strictEqual(name('other', 'panel shown A', ...unused), false);
  assert.strictEqual(name('other', 'panel shown A', 'text Compost Bin', ...unused.slice(1)), 'Compost Bin');
  assert.strictEqual(name('other', 'panel shown A', 'text Super Compost Bin', 'text 10/1,000', 'text Add items to compost'), 'Super Compost Bin');
  // The title of a station closed earlier.
  assert.strictEqual(name('other', 'panel covered A by B', 'text Compost Bin', 'panel shown C', 'text Blessed Vessel'), 'Blessed Vessel');
  assert.strictEqual(name('other', 'panel covered A by B', 'text Compost Bin', 'panel shown C', 'text Water Barrel'), false);
  assert.strictEqual(name('other', 'panel shown A', 'text Compost Bin', 'panel shown C', 'text Blessed Vessel'), null);
  assert.strictEqual(stations.parse('end\n'), false);
  assert.strictEqual(stations.parse('open craft\ntext LOOM\n'), null);
  assert.strictEqual(stations.parse(''), null);

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-'));
  const told = [];
  const watcher = stations.watch((now) => told.push(now), known, folder);
  for (const text of ['end\n', 'open process\npanel shown A\ntext ADD INPUT\nend\n', 'open process\npanel shown A\ntext LOOM\nend\n', 'end\n', 'open other\npanel shown A\ntext Shop\nend\n']) {
    fs.writeFileSync(path.join(folder, 'station.txt'), text);
    await new Promise((done) => { setTimeout(done, 250); });
  }
  watcher.stop();
  assert.deepStrictEqual(told, [{ name: null }, { name: 'Loom' }, null]);
});
