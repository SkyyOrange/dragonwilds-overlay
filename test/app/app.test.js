// Drives the real app. On Linux run it under xvfb-run.
// Set APP_EXE to test a packaged build, and SHOTS to a folder to save screenshots.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');

const root = path.join(__dirname, '..', '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-'));
const shots = process.env.SHOTS;
let app;
let page;

async function launch() {
  // There is no game here, so don't wait for it or look for its map. Tests below turn these on. Outside Windows the
  // overlay's own map is in the picture of the screen, so it would be taken for the game's and open and close the list.
  const saved = path.join(profile, 'settings.json');
  if (!fs.existsSync(saved)) fs.writeFileSync(saved, '{"onlyInGame":false,"updates":false,"mode":"own","follow":false}');
  const exe = process.env.APP_EXE;
  app = await _electron.launch({ env: { ...process.env, LOCALAPPDATA: profile }, executablePath: exe, args: [...(exe ? [] : [root]), `--user-data-dir=${profile}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] });
  page = await app.firstWindow();
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error') console.log('app:', m.text()); });
  await page.waitForSelector('body[data-ready]');
  // It starts minimized, and most tests need the list.
  await page.waitForSelector('body.locked');
  assert.ok(await page.isVisible('#panel-bar') && !(await page.isVisible('#search')));
  await expand();
}
async function expand(a = app, w = page) {
  await a.evaluate(({ app: x }) => x.emit('second-instance'));
  await w.waitForSelector('body:not(.locked)');
}
const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) }); };
// Leaflet leaves out a mouse move that comes within 32 ms of another, so a quick one could be missed and never name anything.
const hover = async (x, y) => {
  for (const [dx, dy] of [[30, 30], [0, 0], [1, 0]]) { await page.mouse.move(x + dx, y + dy); await page.waitForTimeout(50); }
};
const winState = () => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  return { visible: w.isVisible(), top: w.isAlwaysOnTop() };
});

test.before(launch);
test.after(() => app?.close());

test('opens as an always-on-top window with nothing chosen', async () => {
  for (let i = 0; i < 50 && !(await winState()).visible; i++) await page.waitForTimeout(100);
  assert.deepStrictEqual(await winState(), { visible: true, top: true });
  assert.match(await page.textContent('#shown'), /Choose what to show/);
  // Windows puts this name above our notifications.
  if (process.platform === 'win32' && process.env.APP_EXE) {
    const name = execFileSync('powershell', ['-NoProfile', '-Command', '(Get-Item -LiteralPath $env:APP_EXE).VersionInfo.FileDescription'], { encoding: 'utf8' });
    assert.strictEqual(name.trim(), 'Dragonwilds Overlay');
  }
});

test('search finds a resource, a mob and a quest by a person in it', async () => {
  for (const [query, name] of [['iron ore', 'Iron Ore Node'], ['garou king', 'Garou King'], ['slopfinger', "Cook's Assistant"], ['dungeon', 'Dungeons (vaults)'], ['agility', 'Agility courses'], ['takla kara', 'Dungeons (vaults)']]) {
    await page.fill('#search', query);
    const names = await page.locator('.row .name').allTextContents();
    assert.ok(names.includes(name), `${query} gave ${names}`);
  }
});

test('ticking an entry draws it and hovering names it', async () => {
  await page.fill('#search', 'garou king');
  await page.locator('.row', { hasText: 'Garou King' }).first().click();
  assert.match(await page.textContent('#shown'), /1 shown/);
  const at = await page.evaluate(() => {
    const p = entries.find((e) => e.name === 'Garou King').points[0];
    return map.latLngToContainerPoint([p[1], p[0]]);
  });
  await page.mouse.move(at.x - 3, at.y);
  await page.mouse.move(at.x, at.y);
  await page.waitForSelector('.leaflet-tooltip');
  assert.match(await page.textContent('.leaflet-tooltip'), /Garou King/);
  // While the mouse goes through to the game, its moves may only be known from the main process.
  await page.waitForTimeout(50); // Leaflet skips moves that come too soon after another
  await page.mouse.move(at.x + 200, at.y + 200);
  await page.waitForFunction(() => !document.querySelector('.leaflet-tooltip'));
  const tell = async (x, y) => { await app.evaluate(({ BrowserWindow }, to) => BrowserWindow.getAllWindows()[0].webContents.send('mouse', ...to, true, false), [x, y]); await page.waitForTimeout(60); };
  await tell(at.x - 2, at.y);
  await tell(at.x, at.y);
  await page.waitForSelector('.leaflet-tooltip', { timeout: 2000 });
  await tell(at.x + 150, at.y + 100);
  await page.waitForFunction(() => !document.querySelector('.leaflet-tooltip'), null, { timeout: 2000 });
});

test('ticking something far down the list leaves the panel whole', async () => {
  await page.fill('#search', '');
  await page.click('#tabs button:has-text("Resources")');
  await page.evaluate(() => { $('list').scrollTop = 1e6; });
  const at = () => page.evaluate(() => [$('panel').scrollTop, $('list').scrollTop, document.scrollingElement.scrollTop, Math.round($('panel').getBoundingClientRect().bottom - $('open-settings').closest('footer').getBoundingClientRect().bottom)]);
  const before = await at();
  const row = page.locator('.row', { hasText: 'Textile Salvage' });
  for (let i = 0; i < 2; i++) { // on and off again
    const box = await row.boundingBox();
    await page.mouse.click(box.x + 80, box.y + box.height / 2);
    await page.waitForTimeout(100);
    assert.deepStrictEqual(await at(), before);
  }
  // The same with the keyboard, which moves to a row that is out of sight.
  await page.evaluate(() => { document.activeElement.blur(); $('list').scrollTop = 0; [...document.querySelectorAll('.row input')].at(-1).focus(); });
  assert.deepStrictEqual((await at()).filter((_n, i) => i !== 1), before.filter((_n, i) => i !== 1));
  assert.ok((await at())[1] > 0, 'the list itself moves to it');
  assert.deepStrictEqual(before.filter((_n, i) => i !== 1), [0, 0, 0]);
});

test('quest details show where to start and zoom to its places', async () => {
  await page.fill('#search', "cook's assistant");
  await page.click('.more');
  assert.match(await page.textContent('.about'), /Speak to Slopfinger/);
  const inView = () => page.evaluate(() => { const [x, y] = ping.seen.at(-1); return map.getBounds().contains([y, x]) && document.querySelectorAll('.ping').length > 0; });
  await page.click('.spots button:has-text("Slopfinger")');
  assert.match(await page.textContent('#ping-text'), /^Slopfinger/);
  assert.ok(await inView());
  await page.click('#ping-done');
  // The small button does the same, and starts at the person who was searched for.
  await page.fill('#search', 'slopfinger');
  await page.click('[aria-label="Find Cook\'s Assistant on the map"]');
  assert.match(await page.textContent('#ping-text'), /^Slopfinger/);
  assert.ok(await inView());
  assert.strictEqual(await page.locator('.ping').count(), 1);
  if (shots) await page.waitForTimeout(2000);
  await shot('quest');
  await page.click('#ping-keep');
  await page.fill('#search', '');
  for (const [tabName, name] of [['Resources', 'Coal Node'], ['Mobs', 'Zogre'], ['Places', 'Domri - The Merchant']]) {
    await page.click(`#tabs button:has-text("${tabName}")`);
    const before = await page.evaluate(() => active.size);
    await page.click(`[aria-label="Find ${name} on the map"]`);
    assert.ok(await inView(), name);
    assert.strictEqual(await page.evaluate(() => active.size), before, 'nothing gets ticked');
    await page.click('#ping-done');
    assert.strictEqual(await page.locator('.ping').count(), 0);
  }
});

test('lining up puts markers where the player clicked', async () => {
  await page.evaluate(() => { settings.follow = false; overlay.setSettings({ follow: false }); map.fitBounds(WORLD, { animate: false }); });
  await page.click('#mode-game');
  await page.waitForSelector('body.aligning');
  await shot('align');
  const size = page.viewportSize() ?? await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  // Pretend the game's map is 1.7x our zoom-0 map, shifted by (90, -40).
  const picks = [[80000, 40000], [200000, 160000]];
  const game = [];
  for (const [x, y] of picks) {
    const ours = await page.evaluate(([px, py]) => map.latLngToContainerPoint([py, px]), [x, y]);
    await page.mouse.click(ours.x, ours.y);
    const z = await page.evaluate(([px, py]) => crs.latLngToPoint(L.latLng(py, px), 0), [x, y]);
    const g = { x: Math.round(z.x * 1.7 + 90), y: Math.round(z.y * 1.7 - 40) };
    assert.ok(g.x > 0 && g.x < size.width && g.y > 0 && g.y < size.height);
    game.push(g);
    await page.waitForSelector('body.game');
    await page.mouse.click(g.x, g.y);
  }
  assert.match(await page.textContent('#hint'), /Lined up/);
  for (let i = 0; i < 2; i++) {
    const got = await page.evaluate(([x, y]) => map.latLngToContainerPoint([y, x]), picks[i]);
    assert.ok(Math.hypot(got.x - game[i].x, got.y - game[i].y) < 4, JSON.stringify({ got, want: game[i] }));
  }
  await shot('on-game-map');
});

test('the panel is always there, and can only be moved and minimized', async () => {
  const box = () => page.locator('#panel').boundingBox();
  const drag = async (dx, dy) => {
    // Expanding can move it once more, just after.
    await page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50))); }));
    const b = await page.locator('#panel-bar').boundingBox();
    await page.mouse.move(b.x + 30, b.y + 10);
    await page.mouse.down();
    // Letting go outside the window wouldn't count.
    const [w, h] = await page.evaluate(() => [innerWidth, innerHeight]);
    await page.mouse.move(Math.min(Math.max(b.x + 30 + dx, 1), w - 1), Math.min(Math.max(b.y + 10 + dy, 1), h - 1), { steps: 4 });
    await page.mouse.up();
  };
  const start = await box();
  await drag(200, 40);
  const moved = await box();
  assert.deepStrictEqual([moved.x, moved.y, moved.height], [start.x + 200, start.y + 40, start.height]);
  await page.click('#panel-fold');
  await page.waitForSelector('body.locked');
  assert.strictEqual((await winState()).visible, true);
  assert.ok((await box()).height < 60);
  assert.strictEqual(await page.textContent('#panel-fold'), 'Expand');
  assert.ok(!(await page.isVisible('#search')) && !(await page.isVisible('#view')));
  // Minimized, its buttons still work: the minimap's switch, and recipes on their own.
  const before = await page.isVisible('#mini');
  await page.click('#mini-toggle');
  assert.strictEqual(await page.isVisible('#mini'), !before);
  await page.click('#mini-toggle');
  await shot('minimized');
  await page.click('#recipes-toggle');
  await page.waitForSelector('body.peek');
  assert.ok(await page.isVisible('#recipes') && await page.isVisible('#panel-bar') && !(await page.isVisible('#search')));
  await page.click('#recipes-toggle');
  await page.waitForSelector('body.locked:not(.peek)');
  assert.ok(!(await page.isVisible('#recipes')));
  // It takes the mouse on its title only, and not while the game uses the mouse to look around.
  // The test's mouse isn't the computer's, so say here what Windows would. mouse.test.js uses the real one.
  const deaf = async (x, y, shows = null) => page.evaluate(([a, b, c]) => { pointer = c; checkMouse(a, b); return through; }, [x, y, shows]);
  const b = await box();
  const on = [b.x + 20, b.y + 10];
  assert.deepStrictEqual([await deaf(...on), await deaf(b.x + 20, b.y + 400)], [false, true]);
  await page.evaluate(() => { playing = true; inMenu = false; });
  assert.strictEqual(await deaf(...on), true);
  assert.deepStrictEqual([await deaf(...on, true), await deaf(...on, false)], [false, true]);
  await page.evaluate(() => { inMenu = true; });
  assert.strictEqual(await deaf(...on), false);
  await page.evaluate(() => { playing = false; inMenu = false; });
  // At the bottom of the screen, expanding makes room, and minimizing goes back.
  await drag(0, 5000);
  const low = await box();
  await page.click('#panel-fold');
  await page.waitForSelector('body:not(.locked)');
  const [open, high] = [await box(), await page.evaluate(() => innerHeight)];
  assert.ok(open.height === start.height && open.y + open.height <= high, JSON.stringify(open));
  assert.ok(await page.isVisible('#search') && await page.isVisible('#view'));
  // Nothing hides it: Esc and closing the window minimize.
  await page.keyboard.press('Escape');
  await page.waitForSelector('body.locked');
  assert.strictEqual((await box()).y, low.y);
  await expand();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await page.waitForSelector('body.locked');
  assert.strictEqual((await winState()).visible, true);
  await expand();
  await drag(-5000, -5000);
  const last = await box();
  assert.deepStrictEqual([last.x, last.y], [0, 0]);
});

test('choices survive a restart', async () => {
  await new Promise((r) => setTimeout(r, 600));
  await app.close();
  await launch();
  assert.match(await page.textContent('#shown'), /2 shown/);
  assert.strictEqual(await page.getAttribute('#mode-game', 'aria-checked'), 'true');
});

test('playing leaves only the minimap, which can be moved, resized and remembers', async () => {
  await page.click('#mode-own');
  const box = () => page.evaluate(() => { const r = document.getElementById('mini').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); });
  const pull = async (sel, dx, dy) => {
    const b = await page.locator(sel).boundingBox();
    const from = sel === '#mini-bar' ? [b.x + 20, b.y + 8] : [b.x + 10, b.y + 10];
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] + dx, from[1] + dy, { steps: 4 });
    await page.mouse.up();
  };
  // With the overlay open, only Settings shows it, even if it's switched off.
  assert.ok(!(await page.isVisible('#mini')));
  await page.click('#mini-toggle');
  await page.click('#open-settings');
  assert.ok(await page.isVisible('#mini-map'));
  await page.keyboard.press('Escape');
  assert.ok(!(await page.isVisible('#mini')) && !(await page.isVisible('#settings')));
  await page.click('#mini-toggle');
  await page.click('#open-settings');
  const start = await box();
  await pull('#mini-bar', -120, 60);
  await pull('#mini-size', 50, 40);
  assert.deepStrictEqual(await box(), [start[0] - 120, start[1] + 60, start[2] + 50, start[3] + 40]);
  await pull('#mini-bar', 9000, 9000);
  const [x, y, w, h] = await box();
  const [iw, ih] = await page.evaluate(() => [innerWidth, innerHeight]);
  assert.ok(x + w <= iw && y + h <= ih, 'stays on screen');
  await pull('#mini-bar', -200, -200);
  await shot('arrange');
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  assert.ok(!(await page.isVisible('#map')));
  assert.ok(await page.isVisible('#mini-map'));
  assert.ok(!(await page.isVisible('#mini-bar')));
  assert.strictEqual(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFocused()), false);
  await page.waitForTimeout(600);
  assert.deepStrictEqual([Math.round((await page.evaluate(() => overlay.getSettings())).mini.w)], [start[2] + 50]);
  assert.ok(!(await page.isVisible('#settings')));
  // What a second launch does: bring the full overlay back.
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
  assert.ok(await page.isVisible('#map'));
});

test('minimap follows the player from the mod file, and copes when it stops', async () => {
  const file = path.join(profile, 'DragonwildsOverlay', 'position.txt');
  let n = 0;
  const put = (px, py, yaw) => fs.writeFileSync(file, `${px}.0 ${py}.0 5.0 ${yaw}.0 ${++n} end\n`);
  const centre = () => page.evaluate(() => { const c = mini.map.getCenter(); return [c.lng, c.lat]; });
  for (const [px, py, yaw] of [[60000, 90000, 0], [61000, 91000, 90], [62000, 91500, 45]]) {
    put(px, py, yaw);
    await page.waitForTimeout(250);
  }
  await page.click('#open-settings');
  const [cx, cy] = await centre();
  assert.ok(Math.hypot(cx - 62000, cy - 91500) < 300, `${cx},${cy}`);
  assert.strictEqual(await page.locator('#mini .player svg').evaluate((e) => e.style.transform), 'rotate(45deg)');
  assert.ok(await page.isVisible('#mini-follow'));
  // This file is in the first mod's format, which couldn't report menus.
  assert.ok(await page.isVisible('#mod-old'));
  await shot('minimap');
  // Dragging the picture stops following until asked again.
  const b = await page.locator('#mini-map').boundingBox();
  await page.mouse.move(b.x + 100, b.y + 100);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + 60, { steps: 5 });
  await page.mouse.up();
  put(62500, 91500, 45);
  await page.waitForTimeout(250);
  assert.strictEqual(await page.getAttribute('#mini-follow', 'aria-pressed'), 'false');
  assert.ok(Math.hypot((await centre())[0] - 62500, (await centre())[1] - 91500) > 500);
  await page.click('#mini-follow');
  assert.ok(Math.abs((await centre())[0] - 62500) < 300);
  await page.click('#settings form button');
  await page.waitForTimeout(3300);
  assert.strictEqual(await page.locator('.player').count(), 0);
  assert.ok(!(await page.isVisible('#mod-old')));
  // The mod is there but no world is loaded, as at the game's main menu.
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  assert.ok(!(await page.isVisible('#mini')));
  // Measured while hidden, it once came back as one piece of map in the corner.
  const resize = (by) => app.evaluate(({ BrowserWindow }, d) => {
    const w = BrowserWindow.getAllWindows()[0];
    const r = w.getBounds();
    w.setResizable(true);
    w.setBounds({ ...r, width: r.width + d });
  }, by);
  await resize(-60);
  await page.waitForTimeout(300);
  for (const px of [70000, 70100, 70200]) { put(px, 95000, 0); await page.waitForTimeout(250); }
  assert.ok(await page.isVisible('#mini'));
  const [middle, arrow] = await page.evaluate(() => ['#mini-map', '#mini-map .player'].map((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }));
  assert.ok(Math.hypot(middle[0] - arrow[0], middle[1] - arrow[1]) < 4, `player at ${arrow}, middle at ${middle}`);
  await resize(60);
  await page.waitForTimeout(3300);
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
  assert.ok(!(await page.isVisible('#mini')));
});

test('after a teleport the minimap fetches pictures again that failed, and says when the player is off the map', async () => {
  const file = path.join(profile, 'DragonwildsOverlay', 'position.txt');
  let n = 1000;
  const stay = async (x, y, ms) => {
    for (const end = Date.now() + ms; Date.now() < end;) { fs.writeFileSync(file, `${x}.0 ${y}.0 5.0 0.0 ${++n} play end\n`); await page.waitForTimeout(100); }
  };
  await page.click('#open-settings');
  await stay(60000, 90000, 500);
  let fail = true;
  await page.route('**/dw/tiles/**', (r) => (fail ? r.abort() : r.fulfill({ path: path.join(root, 'src/tray.png') })));
  const missing = () => page.evaluate(() => [...document.querySelectorAll('#mini-map .leaflet-tile')].filter((t) => !t.classList.contains('leaflet-tile-loaded')).length);
  await stay(240000, 150000, 700);
  assert.ok(await missing() > 0);
  assert.match(await page.textContent('#mini-note'), /didn't load. Trying again/);
  fail = false;
  await stay(240000, 150000, 4500);
  assert.strictEqual(await missing(), 0);
  assert.ok(!(await page.isVisible('#mini-note')));
  await stay(600000, 150000, 500);
  assert.strictEqual(await page.textContent('#mini-note'), "No map here. You're in a dungeon or off the surface map.");
  await shot('off-map');
  await stay(60000, 90000, 500);
  assert.ok(!(await page.isVisible('#mini-note')));
  await page.unroute('**/dw/tiles/**');
  await page.click('#settings form button');
  await page.waitForTimeout(3300);
});

test('permanent and placed lodestones show on the minimap, with a name, and can be switched off', async () => {
  const folder = path.join(profile, 'DragonwildsOverlay');
  let n = 3000;
  const stay = async (ms) => {
    for (const end = Date.now() + ms; Date.now() < end;) { fs.writeFileSync(path.join(folder, 'position.txt'), `60000.0 90000.0 5.0 0.0 ${++n} play end\n`); await page.waitForTimeout(100); }
  };
  const shown = (color = '#4fd1ff') => page.evaluate((c) => { const all = []; mini.map.eachLayer((l) => { if (l.options.icon === icons.where.Lodestone && l.options.color === c) all.push([l.getLatLng().lng, l.getLatLng().lat]); }); return all; }, color);
  await page.click('#open-settings');
  assert.strictEqual((await shown('#f2c14e')).length, 6);
  fs.writeFileSync(path.join(folder, 'lodestones.txt'), '61500 91000 5\n6200 187300 0\nend\n');
  await stay(1500);
  assert.deepStrictEqual(await shown(), [[61500, 91000]]);
  const permanent = await shown('#f2c14e');
  assert.strictEqual(permanent.length, 6);
  assert.ok(permanent.some(([x, y]) => x === 6200 && y === 187300));
  const spot = await page.evaluate(() => {
    const box = document.getElementById('mini-map').getBoundingClientRect();
    const at = mini.map.latLngToContainerPoint([91000, 61500]);
    return [box.x + at.x, box.y + at.y];
  });
  await hover(...spot);
  await page.waitForSelector('#mini-map .leaflet-tooltip:has-text("Placed lodestone")', { timeout: 2000 });
  await shot('lodestones');
  await page.evaluate(() => mini.setFollow(false));
  await page.evaluate(() => mini.map.setView([187300, 6200], mini.map.getZoom(), { animate: false }));
  const middle = await page.locator('#mini-map').boundingBox();
  await hover(middle.x + middle.width / 2, middle.y + middle.height / 2);
  await page.waitForSelector('#mini-map .leaflet-tooltip:has-text("Lodestone: Temple of Saradomin")', { timeout: 2000 });
  await shot('lodestone-permanent');
  await page.evaluate(() => mini.setFollow(true));
  await page.uncheck('#mini-lodestones');
  assert.deepStrictEqual([...await shown(), ...await shown('#f2c14e')], []);
  await page.check('#mini-lodestones');
  assert.strictEqual((await shown()).length, 1);
  // Removed in the game, or another world was loaded.
  fs.writeFileSync(path.join(folder, 'lodestones.txt'), 'end\n');
  await stay(1500);
  assert.deepStrictEqual(await shown(), []);
  await page.click('#settings form button');
  await page.waitForTimeout(3300);
});

test('enemies near the player are red dots that move, with a name, and can be switched off', async () => {
  const folder = path.join(profile, 'DragonwildsOverlay');
  const wanted = () => fs.readFileSync(path.join(folder, 'enemies-wanted.txt'), 'utf8');
  assert.strictEqual(wanted(), 'on end\n');
  let n = 4000;
  const stay = async (ms, rows) => {
    for (const end = Date.now() + ms; Date.now() < end;) {
      fs.writeFileSync(path.join(folder, 'position.txt'), `60000.0 90000.0 5.0 0.0 ${++n} play end\n`);
      if (rows) fs.writeFileSync(path.join(folder, 'enemies.txt'), `${n}\n${rows}end\n`);
      await page.waitForTimeout(100);
    }
  };
  const shown = () => page.evaluate(() => { const all = []; mini.map.eachLayer((l) => { if (l.options.enemy) all.push([l._leaflet_id, l.getLatLng().lng, l.getLatLng().lat]); }); return all; });
  await page.click('#open-settings');
  await stay(600, '1 61500 91000 5 Goblin Warrior\n2 58000 88000 5 Wolf\n');
  const before = await shown();
  assert.deepStrictEqual(before.map((e) => e.slice(1)), [[61500, 91000], [58000, 88000]]);
  await stay(600, '1 61900 91200 5 Goblin Warrior\n');
  // The same dot moved, and the one that died is gone.
  assert.deepStrictEqual(await shown(), [[before[0][0], 61900, 91200]]);
  const look = () => page.evaluate(() => {
    const at = mini.map.latLngToContainerPoint([91200, 61900]);
    const box = document.getElementById('mini-map').getBoundingClientRect();
    const canvas = mini.map.getPanes().overlayPane.querySelector('canvas');
    const c = canvas.getBoundingClientRect();
    const k = canvas.width / c.width;
    return { spot: [box.x + at.x, box.y + at.y], pixel: [...canvas.getContext('2d').getImageData((box.x + at.x - c.x) * k, (box.y + at.y - c.y) * k, 1, 1).data] };
  });
  const { spot, pixel } = await look();
  assert.ok(pixel[0] > 200 && pixel[1] < 90 && pixel[3] > 200, `not red: ${pixel}`);
  await hover(...spot);
  await page.waitForSelector('#mini-map .leaflet-tooltip:has-text("Goblin Warrior")', { timeout: 2000 });
  await shot('enemies');
  await page.uncheck('#mini-enemies');
  assert.deepStrictEqual(await shown(), []);
  await page.waitForTimeout(300);
  assert.strictEqual(wanted(), 'off end\n');
  await page.check('#mini-enemies');
  await stay(600, '1 61900 91200 5 Goblin Warrior\n');
  assert.strictEqual((await shown()).length, 1);
  // The game closed, or is loading.
  await stay(3600);
  assert.deepStrictEqual(await shown(), []);
  await page.click('#settings form button');
  await page.waitForTimeout(3300);
});

test('in a dungeon the minimap shows the pictures from the mod and where the player walked, and forgets neither', async () => {
  const folder = path.join(profile, 'DragonwildsOverlay');
  let n = 5000;
  const stay = async (x, y, ms, z = 5) => {
    for (const end = Date.now() + ms; Date.now() < end;) { fs.writeFileSync(path.join(folder, 'position.txt'), `${x}.0 ${y}.0 ${z}.0 0.0 ${++n} play end\n`); await page.waitForTimeout(100); }
  };
  assert.match(fs.readFileSync(path.join(folder, 'dungeons.txt'), 'utf8'), /^on /);
  await page.click('#open-settings');
  await stay(60000, 90000, 500);
  const zoom = await page.evaluate(() => mini.map.getZoom());
  // Something on the surface is drawn before the first dungeon.
  const [px, py] = await page.evaluate(() => { const e = entries.find((x) => x.name === 'Garou King'); if (!active.has(e.id)) enable(e); return e.points[0]; });
  await page.waitForTimeout(200);
  // A made-up dungeon: a floor with walls around it, dark and see-through as the game might save it.
  const { PNG } = require('pngjs');
  const picture = (x, y) => {
    const png = new PNG({ width: 512, height: 512 });
    for (let j = 0; j < 512; j++) for (let i = 0; i < 512; i++) {
      const [u, v] = [x * 512 + i, y * 512 + j];
      const wall = Math.min(u - 60, 960 - u, v - 90, 900 - v);
      png.data.set(wall <= 0 ? [10, 10, 10, 0] : wall < 25 ? [25, 18, 12, 0] : (u >> 5) + (v >> 5) & 1 ? [6, 7, 9, 0] : [5, 5, 7, 0], (j * 512 + i) * 4);
    }
    return PNG.sync.write(png);
  };
  const S = 2560;
  await stay(-60 * S + 700, 40 * S + 800, 400);
  assert.ok(await page.isVisible('#mini-note'));
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) fs.writeFileSync(path.join(folder, 'dungeon', `${-60 + x}_${40 + y}_5.png`), picture(x, y));
  for (let i = 0; i < 25; i++) await stay(-60 * S + 700 + i * 90, 40 * S + 800 + i * 60, 100);
  assert.ok(!(await page.isVisible('#mini-note')));
  const pictures = '#mini-map .leaflet-dungeon-pane img';
  const X = -60 * S;
  const Y = 40 * S;
  fs.writeFileSync(path.join(folder, 'things.txt'), `at ${X + 2000} ${Y + 2000}\ncore ${X + 1500} ${Y + 1300} 0\nchest ${X + 3700} ${Y + 1400} 0\nvent-Fire ${X + 3400} ${Y + 3300} 0\nvent ${X + 1500} ${Y + 3300} 0\nore-Iron ${X + 2600} ${Y + 1300} 0\nore-Blurite ${X + 2600} ${Y + 3500} 0\nore-Granite ${X + 1500} ${Y + 2300} 0\ncore 90000 90000 0\nend\n`);
  const things = () => page.evaluate(() => { const all = []; mini.map.eachLayer((l) => { if (l.options.title) all.push(l.options.title); }); return all.sort(); });
  assert.strictEqual(await page.locator(pictures).count(), 4);
  assert.strictEqual(await page.evaluate(() => mini.map.getZoom()), 6);
  // The player, who is at the corner of the four, has to be there on the pictures too.
  await stay(-59 * S, 41 * S, 400);
  const off = await page.evaluate((s) => {
    const p = document.querySelector('#mini-map .player').getBoundingClientRect();
    // The one up and left of the corner. They can come in any order.
    const i = [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).sort((a, b) => a.x + a.y - b.x - b.y)[0];
    return [i.right - p.x - p.width / 2, i.bottom - p.y - p.height / 2];
  }, pictures);
  assert.ok(Math.hypot(...off) < 3, `${off}`);
  assert.match(await page.locator('#mini-map .leaflet-dungeon-pane').evaluate((e) => e.style.filter), /brightness\([1-6]/);
  await stay(-59 * S, 41 * S, 600);
  assert.deepStrictEqual(await things(), ['Anima vent', 'Blurite Ore Node', 'Chest', 'Fire anima vent', 'Granite Deposit', 'Iron Ore Node', 'Vault core']);
  assert.ok(await page.evaluate(() => ['Vault Core', 'Treasure Chest', 'Fire Anima Vent', 'Anima Vent', 'Blurite Ore Node'].every((n) => icons.where[n] != null)));
  await shot('dungeon');
  // Hovering names each of them.
  const named = async (titles) => {
    for (const title of titles) {
      const spot = await page.evaluate((t) => {
        let found = null;
        const box = document.getElementById('mini-map').getBoundingClientRect();
        mini.map.eachLayer((l) => {
          if (!l.getLatLng || !l._renderer || (t && l.options.title !== t)) return;
          const at = mini.map.latLngToContainerPoint(l.getLatLng());
          if (at.x > 20 && at.y > 20 && at.x < box.width - 20 && at.y < box.height - 20) found ??= [box.x + at.x, box.y + at.y];
        });
        return found;
      }, title);
      assert.ok(spot, `${title} isn't on the minimap`);
      await hover(...spot);
      await page.waitForSelector('#mini-map .leaflet-tooltip', { timeout: 2000 });
      if (title) assert.strictEqual(await page.textContent('#mini-map .leaflet-tooltip'), title);
    }
  };
  await named(['Anima vent', 'Blurite Ore Node', 'Chest', 'Fire anima vent', 'Granite Deposit', 'Iron Ore Node', 'Vault core']);
  // Up some stairs, what was there is below. One square is known up there too.
  fs.writeFileSync(path.join(folder, 'dungeon', '-60_40_605.png'), picture(0, 0));
  await stay(-59 * S - 300, 41 * S - 500, 1500, 605);
  assert.strictEqual(await page.locator(pictures).count(), 1);
  assert.strictEqual(await page.locator('#mini-map .leaflet-dungeon-below-pane img').count(), 3);
  assert.deepStrictEqual(await things(), ['Anima vent', 'Blurite Ore Node', 'Chest', 'Fire anima vent', 'Granite Deposit', 'Iron Ore Node', 'Vault core'].map((n) => `${n} (below you)`));
  await shot('dungeon-below');
  await stay(-59 * S, 41 * S, 1500);
  assert.strictEqual(await page.locator(pictures).count(), 4);
  assert.strictEqual(await page.locator('#mini-map .leaflet-dungeon-above-pane img').count(), 1);
  await page.uncheck('#mini-things');
  assert.deepStrictEqual(await things(), []);
  await page.check('#mini-things');
  await stay(60000, 90000, 500);
  assert.strictEqual(await page.locator(pictures).count(), 0);
  assert.deepStrictEqual(await things(), []);
  assert.strictEqual(await page.evaluate(() => mini.map.getZoom()), zoom);
  // Up to 0.19.4, the icons on the surface had no names any more after a dungeon.
  await stay(px + 1500, py + 1500, 500);
  await named([null]);
  await stay(60000, 90000, 300);
  // Coming back, they're still known. They can be switched off, and the mod is told.
  await stay(-60 * S + 700, 40 * S + 800, 1000);
  assert.strictEqual(await page.locator(pictures).count(), 4);
  await page.uncheck('#mini-dungeons');
  await stay(-60 * S + 700, 40 * S + 800, 400);
  assert.strictEqual(await page.locator(pictures).count(), 0);
  assert.strictEqual(fs.readFileSync(path.join(folder, 'dungeons.txt'), 'utf8'), 'off end\n');
  await page.check('#mini-dungeons');
  await stay(-60 * S + 700, 40 * S + 800, 600);
  assert.strictEqual(await page.locator(pictures).count(), 4);
  await stay(60000, 90000, 500);
  await page.click('#settings form button');
  await page.waitForTimeout(3300);
});

test('minimap can be round and see-through, and shortcuts can be changed or switched off', async () => {
  await page.click('#open-settings');
  await page.check('#mini-round');
  await page.locator('#mini-opacity').fill('0.5');
  const b = await page.locator('#mini-map').boundingBox();
  assert.ok(Math.abs(b.width - b.height) < 1, `${b.width} by ${b.height}`);
  assert.strictEqual(await page.locator('#mini-map').evaluate((e) => getComputedStyle(e).opacity), '0.5');
  await shot('settings');
  const set = async (name, keys) => {
    await page.click(`[data-key=${name}]`);
    await page.keyboard.press(keys);
    await page.waitForFunction(() => /Saved|in use|Not changed/.test(document.getElementById('key-message').textContent));
    return page.textContent('#key-message');
  };
  const isOn = (key) => app.evaluate(({ globalShortcut }, k) => globalShortcut.isRegistered(k), key);
  assert.strictEqual(await set('miniKey', 'Control+Alt+KeyK'), 'Saved.');
  assert.ok(await isOn('Ctrl+Alt+K'));
  assert.match(await set('zoomInKey', 'Control+Alt+KeyK'), /in use/);
  assert.strictEqual(await set('miniKey', 'Backspace'), 'Saved.');
  assert.ok(!(await isOn('Ctrl+Alt+K')));
  assert.strictEqual(await page.textContent('[data-key=miniKey]'), 'Off');
  // Any key will do, but not while it would get in the way of typing.
  assert.match(await set('miniKey', 'KeyJ'), /Saved.*J now only works for the overlay/);
  assert.ok(await isOn('J'));
  await page.click('#settings form button');
  await page.click('#search');
  await page.waitForTimeout(150);
  assert.ok(!(await isOn('J')));
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(150);
  assert.ok(await isOn('J'));
  await page.click('#open-settings');
  assert.match(await set('miniKey', 'Numpad5'), /Numpad 5/);
  assert.ok(await isOn('num5'));
  assert.strictEqual(await set('miniKey', 'Backspace'), 'Saved.');
  await page.click('#settings form button');
  const press = (name) => app.evaluate(({ BrowserWindow }, n) => BrowserWindow.getAllWindows()[0].webContents.send('key', n), name);
  const zoom = await page.evaluate(() => mini.map.getZoom());
  await press('zoomInKey');
  await page.waitForFunction((z) => mini.map.getZoom() === z + 0.5, zoom);
  await page.evaluate(() => { inMenu = false; showInMenu(); overlay.lock(); });
  await page.waitForSelector('body.locked');
  await press('miniKey');
  await page.waitForSelector('#mini', { state: 'hidden' });
  await press('miniKey');
  await page.waitForSelector('#mini', { state: 'visible' });
  await shot('round');
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
  await page.waitForTimeout(500);
  const saved = await page.evaluate(() => overlay.getSettings());
  assert.deepStrictEqual([saved.miniKey, saved.mini.round, saved.mini.opacity], ['', true, 0.5]);
});

test('the overlay stops drawing markers once the game shows them, and only then', async () => {
  const folder = path.join(profile, 'DragonwildsOverlay');
  const read = () => fs.readFileSync(path.join(folder, 'icons.txt'), 'utf8').trim().split('\n');
  const native = () => page.evaluate(() => document.body.classList.contains('native'));
  await page.evaluate(() => { settings.follow = false; });
  await page.click('#mode-game');
  await page.waitForFunction(() => sent?.count > 0);
  let lines = read();
  let revision = lines[0].split(' ')[0];
  assert.strictEqual(lines.at(-1), 'end');
  assert.strictEqual(lines.length - 2, await page.evaluate(() => sent.count));
  assert.ok(fs.readFileSync(path.join(folder, 'icons', `${revision}-0.png`)).subarray(1, 4).equals(Buffer.from('PNG')));
  // The game's side: say where the player is, then that the icons are up.
  let n = 1000;
  let screen = 'play';
  const alive = setInterval(() => fs.writeFileSync(path.join(folder, 'position.txt'), `60000.0 90000.0 5.0 0.0 ${++n} ${screen} end\n`), 100);
  await page.waitForFunction(() => playing);
  // Only the minimap shows the player: over the game, an arrow on the big map would float in mid-air.
  assert.ok(!(await page.isVisible('#map .player')));
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  assert.ok(await page.isVisible('#mini .player'));
  screen = 'menu';
  await page.waitForSelector('#mini', { state: 'hidden' });
  screen = 'play';
  await page.waitForSelector('#mini', { state: 'visible' });
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
  // Coming back can send the list again.
  await page.waitForTimeout(1200);
  lines = read();
  revision = lines[0].split(' ')[0];
  assert.strictEqual(await native(), false);
  fs.writeFileSync(path.join(folder, 'icons-shown.txt'), `${revision} ${lines.length - 2} failed end\n`);
  await page.waitForFunction(() => shown && !shown.ok);
  assert.strictEqual(await native(), false);
  fs.writeFileSync(path.join(folder, 'icons-shown.txt'), `${revision} ${lines.length - 2} ok end\n`);
  await page.waitForSelector('body.native', { state: 'attached' });
  // Going away and coming back, or minimizing, must not make the game put them all up again.
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.hide(); });
  await page.waitForTimeout(700);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.show(); });
  await page.waitForTimeout(1300);
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  await page.waitForTimeout(1300);
  await expand();
  assert.strictEqual(read()[0].split(' ')[0], revision);
  assert.strictEqual(await native(), true);
  // With other markers chosen, the game keeps the old ones until the new ones are up, so ours don't flash in between.
  await page.evaluate(() => { window.flashes = 0; new MutationObserver(() => { if (!document.body.classList.contains('native')) flashes++; }).observe(document.body, { attributeFilter: ['class'] }); });
  await page.evaluate(() => { window.extra = entries.find((e) => !active.has(e.id) && e.points.length); enable(extra); });
  await page.waitForFunction((old) => sent?.revision > old, Number(revision));
  lines = read();
  fs.writeFileSync(path.join(folder, 'icons-shown.txt'), `${lines[0].split(' ')[0]} ${lines.length - 2} ok end\n`);
  await page.waitForTimeout(500);
  assert.deepStrictEqual([await native(), await page.evaluate(() => flashes)], [true, 0]);
  // Every icon is named, also at its edge, after a single move, and when the map moves under the mouse.
  await page.evaluate(() => { document.body.classList.add('tracking'); overlay.lock(); });
  await page.waitForSelector('body.locked');
  const spots = await page.evaluate(() => {
    const all = [...active.values()].flatMap((a) => a.layer.getLayers().map((m) => map.latLngToContainerPoint(m.getLatLng())));
    const free = (p) => document.elementFromPoint(p.x, p.y)?.closest('#map') && all.every((q) => q === p || q.distanceTo(p) > 60);
    return all.filter((p) => p.x > 60 && p.y > 60 && p.x < innerWidth - 60 && p.y < innerHeight - 60 && free(p)).slice(0, 4).map((p) => [p.x, p.y]);
  });
  assert.ok(spots.length);
  const tips = page.locator('#map .leaflet-tooltip');
  for (const [x, y] of spots) {
    await page.mouse.move(x + 10, y);
    await tips.waitFor({ timeout: 1000 });
    assert.strictEqual(await tips.count(), 1);
    await page.mouse.move(x + 45, y);
    await tips.waitFor({ state: 'detached', timeout: 1000 });
  }
  await page.evaluate(() => map.panBy([-45, 0], { animate: false }));
  await tips.waitFor({ timeout: 1000 });
  await page.evaluate(() => { map.panBy([45, 0], { animate: false }); document.body.classList.remove('tracking'); });
  await tips.waitFor({ state: 'detached', timeout: 1000 });
  await expand();
  await page.evaluate(() => disable(extra.id));
  // The game closes, so its markers are gone and ours come back.
  clearInterval(alive);
  await page.waitForSelector('body:not(.native)', { state: 'attached', timeout: 6000 });
  await page.click('#mode-own');
  await page.waitForTimeout(600);
  assert.strictEqual(read().length, 2);
});

test('the game mod is updated at the start, and can be removed and installed', async () => {
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-'));
  const game = path.join(other, 'RSDragonwilds', 'Binaries', 'Win64');
  const mod = path.join(game, 'ue4ss', 'Mods', 'DragonwildsOverlay', 'Scripts', 'main.lua');
  fs.mkdirSync(path.dirname(mod), { recursive: true });
  for (const f of ['RSDragonwilds.exe', 'dwmapi.dll', 'ue4ss/UE4SS.dll', 'ue4ss/Mods/DragonwildsOverlay/enabled.txt']) fs.writeFileSync(path.join(game, f), '');
  fs.writeFileSync(mod, '-- the copy from before versions');
  fs.writeFileSync(path.join(other, 'settings.json'), JSON.stringify({ onlyInGame: false, updates: false, askMod: false, gameFolder: game }));
  const exe = process.env.APP_EXE;
  const second = await _electron.launch({ env: { ...process.env, LOCALAPPDATA: other }, executablePath: exe, args: [...(exe ? [] : [root]), `--user-data-dir=${other}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] });
  try {
    const w = await second.firstWindow();
    await w.waitForSelector('body[data-ready]');
    const says = (text) => w.waitForFunction((t) => document.getElementById('mod-state').textContent.includes(t), text, { timeout: 60000 });
    await says('updated');
    assert.match(fs.readFileSync(mod, 'utf8'), /^-- Version \d+/);
    await expand(second, w);
    await w.click('#open-settings');
    await w.click('#mod-remove');
    await says('Not installed');
    assert.ok(!fs.existsSync(mod));
    // From nothing, with the real download.
    fs.rmSync(path.join(game, 'ue4ss'), { recursive: true });
    fs.rmSync(path.join(game, 'dwmapi.dll'));
    if (shots) await w.screenshot({ path: path.join(shots, 'mod.png') });
    await w.click('#mod-install');
    await says('up to date');
    assert.ok(fs.statSync(path.join(game, 'ue4ss', 'UE4SS.dll')).size > 1e6);
    assert.ok(fs.existsSync(path.join(game, 'dwmapi.dll')) && fs.existsSync(mod));
  } finally { await second.close(); }
});

test('a new version is offered, downloaded, checked and started', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-')) + path.sep + 'DragonwildsOverlay-update';
  const file = path.join(folder, 'DragonwildsOverlay-99.0.0.exe');
  // GitHub and Windows, replaced by what this test says.
  await app.evaluate(({ net, app: a }, temp) => {
    const { createHash } = process.mainModule.require('node:crypto');
    const child = process.mainModule.require('node:child_process');
    const { EventEmitter } = process.mainModule.require('node:events');
    const exe = Buffer.from('the new version');
    Object.defineProperty(a, 'isPackaged', { value: true, configurable: true });
    const { getPath } = a;
    a.getPath = (name) => (name === 'temp' ? temp : getPath.call(a, name));
    globalThis.damage = true;
    net.fetch = async (url) => {
      if (!url.startsWith('https://api.github.com/')) return new Response(exe);
      const digest = `sha256:${createHash('sha256').update(globalThis.damage ? 'other' : exe).digest('hex')}`;
      return Response.json({ assets: [{ name: 'DragonwildsOverlay-99.0.0.exe', digest, browser_download_url: 'https://github.com/SkyyOrange/dragonwilds-overlay/releases/download/v99.0.0/DragonwildsOverlay-99.0.0.exe' }] });
    };
    child.spawn = (...args) => {
      globalThis.started = args.slice(0, 2);
      const p = Object.assign(new EventEmitter(), { unref() {} });
      setImmediate(() => p.emit('spawn'));
      return p;
    };
    const quit = a.quit.bind(a);
    a.quit = () => { globalThis.quitted = true; a.quit = quit; };
  }, path.dirname(folder));
  const says = (text) => page.waitForFunction((t) => $('update-state').textContent.includes(t), text);
  await page.click('#open-settings');
  await page.click('#update-check');
  await says('Version 99.0.0 is out.');
  await page.locator('#update-install').scrollIntoViewIfNeeded();
  await shot('update');
  // A download that isn't what GitHub described is thrown away.
  await page.click('#update-install');
  await says('still have');
  assert.deepStrictEqual(fs.readdirSync(folder), []);
  assert.strictEqual(await app.evaluate(() => globalThis.started), undefined);
  await app.evaluate(() => { globalThis.damage = false; });
  await page.evaluate(() => overlay.updateAction('check'));
  await page.click('#update-install');
  for (let i = 0; i < 50 && !(await app.evaluate(() => globalThis.quitted)); i++) await page.waitForTimeout(100);
  assert.deepStrictEqual(await app.evaluate(() => globalThis.started), [file, ['--updated']]);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), 'the new version');
  // This app stays for the other tests.
  await app.close();
  await launch();
});

test('a version that comes out while the overlay runs is offered once, after the game is closed', async () => {
  await app.evaluate(({ net, dialog, app: a }) => {
    const get = (name) => process.mainModule.require(`${a.getAppPath()}/src/${name}.js`);
    globalThis.asked = [];
    globalThis.looks = 0;
    dialog.showMessageBox = async (...args) => { globalThis.asked.push(args.at(-1).detail); return { response: 1 }; };
    net.fetch = async () => {
      globalThis.looks++;
      return Response.json({ assets: [{ name: 'DragonwildsOverlay-99.0.0.exe', digest: `sha256:${'0'.repeat(64)}`, browser_download_url: 'https://github.com/SkyyOrange/dragonwilds-overlay/releases/download/v99.0.0/DragonwildsOverlay-99.0.0.exe' }] });
    };
    get('presence').look = () => ({ known: true, program: '', front: 'game', open: true, running: globalThis.playing, sameScreen: true, area: null });
    globalThis.playing = true;
    Object.assign(get('update'), { EVERY: 0, TICK: 200 });
  });
  const state = () => app.evaluate(() => ({ looks: globalThis.looks, asked: globalThis.asked.length }));
  // Switched off, it never looks.
  await page.waitForTimeout(5500);
  assert.deepStrictEqual(await state(), { looks: 0, asked: 0 });
  await page.evaluate(() => overlay.setSettings({ updates: true }));
  await page.waitForTimeout(1500);
  const during = await state();
  assert.ok(during.looks > 1, 'looks while playing');
  assert.strictEqual(during.asked, 0, 'but does not ask');
  await app.evaluate(() => { globalThis.playing = false; });
  await page.waitForTimeout(1500);
  assert.strictEqual((await state()).asked, 1);
  assert.match(await app.evaluate(() => globalThis.asked[0]), /The new one is 99\.0\.0/);
  await page.evaluate(() => overlay.setSettings({ updates: false }));
  await app.close();
  await launch();
});

test('settings open by themselves from the icon near the clock', async () => {
  const fromIcon = () => app.evaluate(({ app: a }) => a.emit('second-instance', {}, ['--settings']));
  const opens = async () => {
    await fromIcon();
    await page.waitForSelector('#settings[open]');
    assert.strictEqual((await winState()).visible, true);
    await page.waitForTimeout(800); // hiding for a moment must not close it again
    assert.ok(await page.isVisible('#settings'));
  };
  const byItself = async () => {
    for (const id of ['#panel', '#map', '#recipes', '#pins']) assert.ok(!(await page.isVisible(id)), `${id} stays away`);
    // The minimap can still be arranged there.
    assert.ok(await page.isVisible('#mini-map') && await page.isVisible('#mini-bar'));
  };
  const minimized = async () => {
    await page.waitForSelector('body.locked:not(.peek)');
    assert.ok(await page.isVisible('#panel-bar') && !(await page.isVisible('#settings')) && !(await page.isVisible('#search')));
  };
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  await opens();
  await byItself();
  await shot('settings-alone');
  // What's around it can still be used.
  const over = (sel) => page.evaluate((q) => { const b = document.querySelector(q)?.getBoundingClientRect(); checkMouse(...(b ? [b.x + 20, b.y + 20] : [innerWidth / 2, innerHeight - 5])); return through; }, sel);
  assert.deepStrictEqual([await over('#settings'), await over('#mini'), await over('none')], [false, false, true]);
  await opens(); // already open
  await byItself();
  await page.click('#settings form button');
  await minimized();
  await opens();
  await page.keyboard.press('Escape');
  await minimized();
  // Instead of the recipe window.
  await app.evaluate(({ app: a }) => a.emit('second-instance', {}, ['--recipes']));
  await page.waitForSelector('#recipes:not([hidden])');
  await opens();
  await byItself();
  // Starting the app again still opens everything.
  await expand();
  await page.waitForSelector('#panel #search');
  assert.ok(!(await page.isVisible('#settings')));
  // Next to the list when that's open.
  await opens();
  assert.ok(await page.isVisible('#search'));
  await page.click('#settings form button');
  assert.ok(await page.isVisible('#search'));
});

test('the panel recovers if the two sides disagree about who has the mouse', async () => {
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  const box = await page.locator('#panel-fold').boundingBox();
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    const set = w.setIgnoreMouseEvents.bind(w);
    w.setIgnoreMouseEvents = (v, o) => { globalThis.ignoring ??= v; set(v, o); };
  });
  // The test computer's own pointer is elsewhere and would join in afterwards, so look at the first thing that is said.
  const says = async (thinks, x, y, passing) => {
    await page.evaluate((v) => { through = v; }, thinks);
    return app.evaluate(async ({ BrowserWindow }, args) => {
      globalThis.ignoring = undefined;
      BrowserWindow.getAllWindows()[0].webContents.send('mouse', ...args);
      for (let i = 0; i < 40 && globalThis.ignoring === undefined; i++) await new Promise((r) => setTimeout(r, 10));
      return globalThis.ignoring;
    }, [x, y, passing]);
  };
  // It thinks it has the mouse, but it doesn't, and the other way around.
  assert.strictEqual(await says(false, box.x + 5, box.y + 5, true), false);
  assert.strictEqual(await says(true, box.x + 5, box.y + 400, false), true);
  await expand();
});

test('shortcuts another program has are swapped for free ones, without an error', async () => {
  // A second copy with its own profile, while the first holds the shortcuts.
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-'));
  fs.writeFileSync(path.join(other, 'settings.json'), '{"onlyInGame":false,"updates":false,"mode":"own","follow":false}');
  const exe = process.env.APP_EXE;
  const second = await _electron.launch({ env: { ...process.env, LOCALAPPDATA: other }, executablePath: exe, args: [...(exe ? [] : [root]), `--user-data-dir=${other}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] });
  try {
    const w = await second.firstWindow();
    await w.waitForSelector('body[data-ready]');
    assert.match(await w.textContent('#key-notice'), /Another program uses Alt\+R, so Recipes is now Ctrl\+Alt\+R\./);
    assert.strictEqual((await w.evaluate(() => overlay.getSettings())).recipesKey, 'Ctrl+Alt+R');
    assert.ok(await second.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Ctrl+Alt+R')));
    await expand(second, w);
    await w.click('#key-notice button');
    assert.ok(!(await w.isVisible('#key-notice')));
  } finally { await second.close(); }
});

test('recipes can be searched, followed to their ingredients, and opened alone over the game', async () => {
  await page.click('#recipes-toggle');
  await page.fill('#recipe-search', 'bronze sword');
  assert.strictEqual(await page.locator('#recipe-grid .card b').first().textContent(), 'Bronze Sword');
  await page.locator('#recipe-grid .card').first().click();
  assert.match(await page.textContent('#recipe-detail'), /Blacksmith's Bench.*60 Artisan XP.*8Bronze Bar.*4Leather/s);
  await shot('recipe');
  await page.click('.mat:has-text("Bronze Bar")');
  assert.match(await page.textContent('#recipe-detail h3'), /Bronze Bar/);
  assert.match(await page.textContent('#recipe-detail h4:has-text("Used to make")'), /Used to make \d+/);
  await page.click('#recipe-back');
  assert.match(await page.textContent('#recipe-detail h3'), /Bronze Sword/);
  await page.click('#recipe-back');
  // What it does for the player comes before how to make it.
  for (const [name, says] of [
    ['Meat Pizza', /Bonuses.*Health.*Sustenance \(hunger\)\+110.*Meaty Meal: Reduces hunger drain by 25% for 10 minutes.*Cooking XP/s],
    ['Adamant Platelegs', /Melee defence\+32.*same armour set.*1 piece: -33% Block Stamina Cost.*3 pieces: \+25% Damage/s],
    ['Ring of Life', /When close to death, teleports you to your current bed/],
  ]) {
    await page.fill('#recipe-search', name);
    await page.locator('#recipe-grid .card').first().click();
    assert.match(await page.textContent('#recipe-detail'), says);
    await shot(`bonuses-${name}`);
  }
  await page.fill('#recipe-search', 'rope');
  await page.locator('#recipe-grid .card').first().click();
  assert.doesNotMatch(await page.textContent('#recipe-detail'), /Bonuses/);
  await page.fill('#recipe-search', '');
  await page.click('#recipe-categories button:has-text("Buildings")');
  await page.locator('#recipe-body').evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await page.waitForFunction(() => document.querySelectorAll('#recipe-grid .card').length > 90);
  await shot('recipes');
  await page.click('#recipe-close');
  assert.ok(!(await page.isVisible('#recipes')));

  // Something found rather than made: who drops it, and where that is on the map.
  await page.click('#recipes-toggle');
  await page.click('#recipe-categories button:has-text("Everything")');
  await page.fill('#recipe-search', 'ascension shard (power level 5)');
  await page.locator('#recipe-grid .card').first().click();
  assert.match(await page.textContent('#recipe-detail'), /Dropped by.*Green Dragon.*15–20.*Always.*Zogre.*20%.*In chests and rewards/s);
  await shot('sources');
  await page.click('[aria-label="Show Green Dragon on map"]');
  assert.ok(!(await page.isVisible('#recipes')));
  const near = () => page.evaluate(() => {
    const spot = ping.seen.at(-1);
    const { x, y } = map.latLngToContainerPoint([spot[1], spot[0]]);
    return x > 350 && x < innerWidth && y > 60 && y < innerHeight && document.querySelectorAll('.ping').length > 0;
  });
  assert.ok(await near(), 'the map is at one of them, and it is pinged');
  assert.ok(!(await page.evaluate(() => active.has('type:Green Dragon'))), 'the list is left alone');
  if (shots) await page.waitForTimeout(2000); // for the map's pictures
  await shot('ping');
  if (await page.isVisible('#ping-next')) { await page.click('#ping-next'); assert.ok(await near()); }
  await page.click('#ping-done');
  assert.match(await page.textContent('#recipe-detail h3'), /Ascension Shard/);
  assert.ok(await page.isVisible('#recipe-detail'));
  await page.click('[aria-label="Show Green Dragon on map"]');
  await page.click('#ping-keep');
  assert.ok(await page.evaluate(() => active.has('type:Green Dragon')));
  assert.strictEqual(await page.locator('.ping').count(), 0);
  await page.evaluate(() => { disable('type:Green Dragon'); saveEnabled(); renderList(); });
  await page.click('#recipes-toggle');
  await page.fill('#recipe-search', 'flax');
  await page.locator('#recipe-grid .card', { has: page.locator('b', { hasText: /^Flax$/ }) }).click();
  assert.match(await page.textContent('#recipe-detail'), /Domri - The Merchant.*12 Garou Chit/s);
  await page.click('#recipe-close');

  // While playing, the shortcut opens just this window, and closing it goes back to playing.
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  assert.ok(await app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Alt+R')));
  await app.evaluate(({ app: a }) => a.emit('second-instance', {}, ['--recipes']));
  await page.waitForSelector('body.peek');
  assert.ok(await page.isVisible('#recipes'));
  for (const id of ['#search', '#map']) assert.ok(!(await page.isVisible(id)), id);
  assert.ok(await page.isVisible('#panel-bar'));
  // From there, Map opens our own map at the place, and Done goes back to the game's.
  await page.evaluate(() => setMode('game'));
  await page.fill('#recipe-search', 'ascension shard (power level 5)');
  await page.locator('#recipe-grid .card').first().click();
  await page.click('[aria-label="Show Zogre on map"]');
  await page.waitForSelector('#ping');
  assert.ok(await page.isVisible('#map'));
  assert.ok(await near());
  assert.strictEqual((await page.evaluate(() => overlay.getSettings())).mode, 'game');
  await page.click('#ping-done');
  // Back to where Map was pressed: only the recipe window, still at the same thing.
  await page.waitForSelector('body.peek');
  assert.match(await page.textContent('#recipe-detail h3'), /Ascension Shard/);
  assert.ok(await page.isVisible('#recipe-detail'));
  assert.ok(await page.evaluate(() => settings.mode === 'game' && !document.querySelector('.ping')));
  await page.evaluate(() => setMode('own'));
  await page.waitForSelector('body.peek');
  await page.keyboard.press('Escape');
  await page.waitForSelector('body.locked:not(.peek)');
  assert.ok(!(await page.isVisible('#recipes')));
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
});

test('recipes can be pinned to the screen, moved, and stay while playing', async () => {
  await page.click('#recipes-toggle');
  await page.fill('#recipe-search', 'bronze sword');
  await page.locator('#recipe-grid .card').first().click();
  await page.click('text=Pin to screen');
  assert.ok(await page.isVisible('text=Unpin from screen'));
  await page.fill('#recipe-search', 'bronze bar');
  await page.locator('#recipe-grid .card').first().click();
  await page.click('text=Pin to screen');
  await page.click('#recipe-close');
  assert.match(await page.textContent('#pins'), /Bronze Sword.*8Bronze Bar.*4Leather.*Bronze Bar/s);
  const before = await page.locator('#pins').boundingBox();
  await page.mouse.move(before.x + 60, before.y + 14);
  await page.mouse.down();
  await page.mouse.move(before.x - 40, before.y - 36, { steps: 4 });
  await page.mouse.up();
  const after = await page.locator('#pins').boundingBox();
  assert.deepStrictEqual([after.x - before.x, after.y - before.y].map(Math.round), [-100, -50]);
  // Each thing in it opens in the recipe window.
  await page.click('.pin-mat:has-text("Leather")');
  assert.match(await page.textContent('#recipe-detail h3'), /^Leather/);
  await page.click('#recipe-close');
  await page.click('.pin-name:has-text("Bronze Sword")');
  assert.match(await page.textContent('#recipe-detail h3'), /^Bronze Sword/);
  await page.click('#recipe-close');
  await page.click('[aria-label="Unpin Bronze Bar"]');
  assert.strictEqual(await page.locator('.pin').count(), 1);

  // The mod's stand-in stopped earlier, which counts as being at the main menu.
  await page.evaluate(() => { inMenu = false; showInMenu(); overlay.lock(); });
  await page.waitForSelector('body.locked');
  assert.ok(await page.isVisible('#pin-list'));
  assert.ok(!(await page.isVisible('#pins-close')));
  await shot('pins');
  // Minimized too, where the recipe window opens by itself.
  await page.click('.pin-mat:has-text("Bronze Bar")');
  await page.waitForSelector('body.peek #recipe-detail h3:has-text("Bronze Bar")');
  await page.click('#recipe-close');
  await page.waitForSelector('body.locked:not(.peek)');
  await page.waitForTimeout(100);
  await page.evaluate(() => { inMenu = true; showInMenu(); });
  assert.ok(!(await page.isVisible('#pin-list')), 'hidden in menus');
  // But not in the inventory, or while the game's map is in sight.
  await page.evaluate(() => { screenName = 'inventory'; showInMenu(); });
  assert.ok(await page.isVisible('#pin-list'), 'stays in the inventory');
  await page.evaluate(() => { screenName = 'map'; showInMenu(); });
  assert.ok(!(await page.isVisible('#pin-list')), 'hidden on the other pages of that menu');
  await page.evaluate(() => { gameMapOpen = true; lostAt = Infinity; document.body.classList.add('tracking'); showInMenu(); });
  assert.ok(await page.isVisible('#pin-list'), 'stays on the map');
  await page.evaluate(() => { lostAt = performance.now() - 5000; showInMenu(); });
  assert.ok(!(await page.isVisible('#pin-list')), 'hidden when it goes to another page');
  await page.evaluate(() => { gameMapOpen = false; screenName = ''; document.body.classList.remove('tracking'); showInMenu(); });
  await page.evaluate(() => { inMenu = false; showInMenu(); });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('key', 'pinsKey'));
  await page.waitForSelector('#pins', { state: 'hidden' });
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
  const saved = await page.evaluate(() => overlay.getSettings());
  assert.deepStrictEqual([saved.pins.on, saved.pins.items.length], [false, 1]);
  await page.evaluate(() => { $('pins-on').click(); });
  await page.click('.unpin');
  assert.ok(!(await page.isVisible('#pins')));
});

test('an open crafting station shows its own recipes, by input and by creation', async () => {
  const folder = path.join(profile, 'DragonwildsOverlay');
  let n = 9000;
  let screenNow = 'menu';
  const alive = setInterval(() => fs.writeFileSync(path.join(folder, 'position.txt'), `60000.0 90000.0 5.0 0.0 ${++n} ${screenNow} end\n`), 100);
  const say = (...lines) => fs.writeFileSync(path.join(folder, 'station.txt'), [...lines, 'end', ''].join('\n'));
  try {
    await page.evaluate(() => overlay.lock());
    await page.waitForSelector('body.locked');
    say('open process', 'panel shown A', 'text TANNERY', 'text ADD INPUT');
    await page.waitForSelector('#station');
    assert.match(await page.textContent('#station-name'), /^Tannery/);
    // Minimized, it takes the mouse, and the game keeps the rest.
    const at = await page.locator('#station-creation').boundingBox();
    const takes = (x, y) => page.evaluate(([a, b]) => { pointer = true; checkMouse(a, b); return !through; }, [x, y]);
    assert.ok(await takes(at.x + 5, at.y + 5));
    assert.ok(!(await takes(700, 500)));

    // Nothing picked yet, so the list is open.
    await page.locator('#station-list .choice', { hasText: /^Leather$/ }).click();
    assert.match(await page.textContent('#station-ways'), /Makes 1 thing here.*2Leather.*1Adhesive.*1Hard Leather/s);
    await shot('station-input');
    await page.click('#station-creation');
    await page.locator('#station-list .choice', { hasText: /^Draconic Leather$/ }).click();
    assert.match(await page.textContent('#station-ways'), /3 ways to make it/);
    assert.strictEqual(await page.locator('#station-ways article').count(), 3);
    await shot('station-creation');
    await page.locator('#station-ways article .link').first().click();
    assert.strictEqual(await page.locator('#station-ways article .link').first().textContent(), 'Unpin');
    await page.locator('#station-ways article .link').first().click();

    const before = await page.locator('#station').boundingBox();
    await page.mouse.move(before.x + 210, before.y + 16);
    await page.mouse.down();
    await page.mouse.move(before.x + 310, before.y + 66, { steps: 4 });
    await page.mouse.up();
    const after = await page.locator('#station').boundingBox();
    assert.deepStrictEqual([after.x - before.x, after.y - before.y].map(Math.round), [100, 50]);

    // An ingredient opens in the recipe window, and closing that comes back here.
    // The panel never shows as expanded in between, not even for a moment (reported on 0.23.2).
    await page.evaluate(() => {
      window.flashes = 0;
      const { classList } = document.body;
      window.watcher = new MutationObserver(() => { if (!classList.contains('locked') && !classList.contains('peek')) window.flashes++; });
      window.watcher.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    });
    await page.locator('#station-ways .ingredient', { hasText: 'Dragon Blood' }).click();
    await page.waitForSelector('body.peek #recipe-detail h3:has-text("Dragon Blood")');
    assert.ok(!(await page.isVisible('#station')));
    await page.click('#recipe-close');
    await page.waitForSelector('body.locked:not(.peek) #station');
    assert.strictEqual(await page.evaluate(() => { window.watcher.disconnect(); return window.flashes; }), 0);

    await page.click('#station-fold');
    assert.ok(!(await page.isVisible('#station-body')));
    await page.click('#station-fold');

    // Searching takes the keyboard from the game until something is picked.
    const borrowed = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFocusable());
    const until = async (want) => { for (let i = 0; i < 30 && (await borrowed()) !== want; i++) await page.waitForTimeout(50); assert.strictEqual(await borrowed(), want); };
    await until(false);
    await page.click('#station-search');
    await until(true);
    await page.keyboard.type('blue dr');
    assert.deepStrictEqual(await page.locator('#station-list .choice').allTextContents(), ['Blue Dragon Leather']);
    await shot('station-search');
    await page.keyboard.press('Enter');
    assert.match(await page.textContent('#station-pick'), /Blue Dragon Leather/);
    assert.strictEqual(await page.inputValue('#station-search'), '');
    await until(false);
    await page.click('#station-search');
    await until(true);
    await page.keyboard.type('zzz');
    assert.match(await page.textContent('#station-list'), /Nothing here matches/);
    await page.keyboard.press('Escape');
    await until(false);
    assert.ok(await page.evaluate(() => document.body.classList.contains('locked')));

    // The compost bin, and those that only help with prayers.
    say('open other', 'panel shown A', 'text COMPOST BIN', 'text 10/1,000');
    await page.waitForSelector('#station-name:has-text("Compost Bin")');
    await page.click('#station-input');
    await page.locator('#station-list .choice', { hasText: /^Antler$/ }).click();
    assert.match(await page.textContent('#station-ways'), /1Antler.*10Compost/s);
    assert.strictEqual(await page.locator('#station-ways .link').count(), 0);
    await shot('station-compost');
    say('open other', 'panel covered A by B', 'text COMPOST BIN', 'panel shown C', 'text INCENSE BURNER');
    await page.waitForSelector('#station-name:has-text("Incense Burner")');
    assert.match(await page.textContent('#station-ways'), /Works here:.*Incense Sticks\+100% Prayer XP.*Aromatic Incense Sticks\+325% Prayer XP/s);
    assert.ok(!(await page.isVisible('#station-search')) && !(await page.isVisible('#station-input')));
    await shot('station-incense');
    await page.evaluate(() => $('station-creation').click());

    // Another one, which isn't recognised at first, so it asks.
    say();
    await page.waitForSelector('#station', { state: 'hidden' });
    say('open craft', 'panel shown A', 'text SOMETHING');
    await page.waitForSelector('#station');
    assert.match(await page.textContent('#station-name'), /Which station/);
    await page.locator('#station-list .choice', { hasText: /^Loom$/ }).click();
    assert.match(await page.textContent('#station-name'), /^Loom/);
    assert.ok(await page.locator('#station-list .choice').count() > 3);
    await shot('station-list');

    // Leaving the station's screen is enough, also if the mod doesn't say it closed.
    screenNow = 'play';
    await page.waitForSelector('#station', { state: 'hidden' });
    screenNow = 'menu';
    await page.waitForSelector('#station');
    await page.evaluate(() => $('station-on').click());
    assert.ok(!(await page.isVisible('#station')));
    await page.evaluate(() => $('station-on').click());
    const saved = (await page.evaluate(() => overlay.getSettings())).station;
    assert.deepStrictEqual([saved.on, saved.open, saved.mode], [true, true, 'creation']);
  } finally {
    say();
    clearInterval(alive);
  }
  await page.waitForFunction(() => !playing, null, { timeout: 6000 });
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
});

test('only appears while the player is in the game', async () => {
  // What Windows says is in front, replaced by what this test says.
  const real = await app.evaluate(({ app: a }) => {
    const presence = process.mainModule.require(`${a.getAppPath()}/src/presence.js`);
    const seen = presence.look();
    presence.look = () => globalThis.seen;
    return seen;
  });
  if (process.platform === 'win32') assert.match(real.program, /\.exe$/i);
  const see = (front, open = true) => app.evaluate((_e, s) => { globalThis.seen = s; }, { known: true, program: '', front, open, running: open, sameScreen: true, area: null });
  const until = async (want) => {
    for (let i = 0; i < 60 && (await winState()).visible !== want; i++) await page.waitForTimeout(100);
    assert.strictEqual((await winState()).visible, want);
  };
  const keys = () => app.evaluate(({ globalShortcut }) => globalShortcut.isRegistered('Alt+L'));
  const file = path.join(profile, 'DragonwildsOverlay', 'position.txt');
  let n = 5000;
  let where = '60000.0 90000.0';
  const alive = setInterval(() => fs.writeFileSync(file, `${where} 5.0 0.0 ${++n} play end\n`), 100);
  await see('game');
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  await page.evaluate(() => overlay.setSettings({ onlyInGame: true }));
  await page.waitForTimeout(1000);
  await until(true);
  await see('other');
  await until(false);
  assert.strictEqual(await keys(), false);
  await see('game');
  await until(true);
  assert.strictEqual(await keys(), true);
  assert.ok(await page.evaluate(() => document.body.classList.contains('locked')));
  // Two screens side by side, with the mouse on the right one. The overlay belongs on the game's.
  const size = await app.evaluate(({ screen }) => {
    const { bounds } = screen.getPrimaryDisplay();
    const right = { id: 'right', bounds: { ...bounds, x: bounds.width } };
    const left = { id: 'left', bounds };
    globalThis.screens = { getDisplayMatching: screen.getDisplayMatching, getDisplayNearestPoint: screen.getDisplayNearestPoint, screenToDipRect: screen.screenToDipRect };
    screen.getDisplayMatching = (r) => (r.x + r.width / 2 < bounds.width ? left : right);
    screen.getDisplayNearestPoint = () => right;
    screen.screenToDipRect = (_w, r) => r;
    return bounds;
  });
  const gameAt = (x) => app.evaluate((_e, area) => { globalThis.seen = { ...globalThis.seen, front: 'game', area }; }, { ...size, x });
  const on = async (x) => {
    const at = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds().x);
    for (let i = 0; i < 40 && Math.abs((await at()) - x) > 10; i++) await page.waitForTimeout(100);
    assert.ok(Math.abs((await at()) - x) <= 10, `${await at()} instead of ${x}`);
  };
  await gameAt(0);
  await see('other');
  await until(false);
  await gameAt(0);
  await until(true);
  await page.waitForTimeout(400);
  await on(0);
  await gameAt(size.width); // the game's window is moved
  await on(size.width);
  await gameAt(0);
  await on(0);
  await app.evaluate(({ screen }) => Object.assign(screen, globalThis.screens));
  await see('game');
  where = '0.0 0.0'; // the main menu
  await until(false);
  where = '60000.0 90000.0';
  await until(true);
  // A wiki page: step aside for the browser, then come back to the same recipe with the mouse working.
  const opened = () => app.evaluate(({ shell }) => { shell.openExternal = (url) => { globalThis.opened = url; }; });
  await opened();
  await app.evaluate(({ app: a }) => a.emit('second-instance', {}, ['--recipes']));
  await page.waitForSelector('body.peek');
  await page.fill('#recipe-search', 'bronze sword');
  await page.locator('#recipe-grid .card').first().click();
  await page.click('#recipe-detail >> text=Wiki page');
  assert.match(await app.evaluate(() => globalThis.opened), /Bronze_Sword$/);
  await see('other');
  await until(false);
  await see('game');
  await until(true);
  await page.waitForSelector('body.peek:not(.locked)');
  assert.match(await page.textContent('#recipe-detail h3'), /Bronze Sword/);
  await page.click('#recipe-close');
  await page.waitForSelector('body.locked:not(.peek)');
  assert.ok(!(await page.isVisible('#recipes')));
  // The same from the full overlay. Playing then closes the recipe, which couldn't be clicked.
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
  await page.click('#recipes-toggle');
  await page.click('#recipe-detail >> text=Wiki page');
  await see('other');
  await until(false);
  await see('game');
  await until(true);
  assert.ok(await page.isVisible('#recipe-detail'));
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  assert.ok(!(await page.isVisible('#recipes')));
  // Outside the game its icon still opens it, and playing or hiding puts it away.
  await see('other', false);
  await until(false);
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await until(true);
  await page.waitForTimeout(800);
  await until(true);
  await page.evaluate(() => overlay.lock());
  await until(false);
  // Settings there open by themselves, and Done or Esc leaves nothing behind.
  for (const close of [() => page.click('#settings form button'), () => page.keyboard.press('Escape')]) {
    await app.evaluate(({ app: a }) => a.emit('second-instance', {}, ['--settings']));
    await until(true);
    await page.waitForSelector('#settings', { state: 'visible' });
    assert.ok(!(await page.isVisible('#panel')) && !(await page.isVisible('#map')));
    await page.waitForTimeout(700);
    await close();
    await until(false);
  }
  // Back in the game it's minimized as always.
  await see('game');
  await until(true);
  await page.waitForSelector('body.locked:not(.peek)');
  await see('other', false);
  await until(false);
  clearInterval(alive);
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.evaluate(() => overlay.setSettings({ onlyInGame: false }));
  await until(true);
  await page.waitForSelector('body:not(.locked)');
});

async function openFakeGame() {
  await app.evaluate(async ({ BrowserWindow, screen }, file) => {
    const w = new BrowserWindow({ ...screen.getPrimaryDisplay().bounds, frame: false, focusable: false });
    globalThis.fake = w;
    await w.loadFile(file);
    await w.webContents.executeJavaScript('loaded');
    BrowserWindow.getAllWindows().find((x) => x !== w).moveTop();
  }, path.join(__dirname, 'game.html'));
}

test('markers follow the game map as it moves, zooms and closes', async () => {
  await openFakeGame();
  const place = (...v) => app.evaluate((_e, args) => globalThis.fake.webContents.executeJavaScript(`place(${args})`), v);
  // How far a known spot's marker is from where the fake game shows it, in pixels.
  const spot = [4300, 4300];
  const error = ([scale, x, y]) => page.evaluate(([mx, my, s, ox, oy]) => {
    if (document.body.classList.contains('searching')) return Infinity;
    const p = map.latLngToContainerPoint(crs.pointToLatLng(L.point(mx, my).multiplyBy(384 / 8208), 0));
    return Math.hypot(p.x - (mx * s + ox), p.y - (my * s + oy));
  }, [...spot, scale, x, y]);
  const settle = async (v, ms) => {
    const t = Date.now();
    let e;
    do { await page.waitForTimeout(40); e = await error(v); } while (e > 6 && Date.now() - t < ms);
    assert.ok(e <= 6, `off by ${e} px at ${v}`);
    return Date.now() - t;
  };
  await page.evaluate(() => { settings.follow = true; settings.mini.hideInMenus = false; showInMenu(); for (const e of entries.slice(0, 12)) enable(e); });
  await page.click('#mode-game');
  // With the list open, the mouse belongs to the game except over our own controls.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x !== globalThis.fake);
    const set = w.setIgnoreMouseEvents.bind(w);
    w.setIgnoreMouseEvents = (v, o) => { globalThis.ignoring = v; set(v, o); };
  });
  const ignoring = async (x, y) => { await page.mouse.move(x, y); await page.waitForTimeout(80); return app.evaluate(() => globalThis.ignoring); };
  // On a small screen the minimap can be anywhere, so look for a spot with none of our controls.
  const free = await page.evaluate(() => {
    for (let y = innerHeight - 20; y > 0; y -= 20) {
      for (let x = 360; x < innerWidth; x += 20) {
        if (!document.elementFromPoint(x, y)?.closest('#panel, #mini, #hint')) return [x, y];
      }
    }
    return null;
  });
  assert.strictEqual(await ignoring(...free), true);
  assert.strictEqual(await ignoring(100, 300), false);
  // The minimap is only there while the game's map is closed.
  await app.evaluate(() => globalThis.fake.webContents.executeJavaScript('close_()'));
  await page.waitForSelector('body.searching:not(.tracking)', { state: 'attached', timeout: 5000 });
  await page.waitForTimeout(1500);
  assert.strictEqual(await ignoring(free[0] + 5, free[1]), true);
  // The minimap can be arranged from Settings here too.
  await page.click('#open-settings');
  const small = await page.locator('#mini-map').boundingBox();
  assert.strictEqual(await ignoring(small.x + 30, small.y + 30), false);
  await page.click('#settings form button');
  assert.strictEqual(await ignoring(...free), true);
  // Only Windows can keep our own list out of the picture of the screen, so elsewhere hide it.
  const windows = process.platform === 'win32';
  // Choosing to play while the map is open keeps the list from opening with it.
  if (!windows) await page.evaluate(async () => { await overlay.gameMap(true); await overlay.lock(); await overlay.gameMap(false); });
  let v = [0.6, -2000, -2200];
  await place(...v);
  const times = [await settle(v, 15000)];
  for (let i = 0; i < 12; i++) {
    v = [0.6, v[1] + 25, v[2] + 15];
    await place(...v);
    await page.waitForTimeout(30);
  }
  times.push(await settle(v, 3000));
  await shot('following');

  // Drag steadily at 500 px a second and see how far behind the markers are, in time.
  // One drag alone varies with what else the computer is doing, so take the middle of three.
  const dragLag = async () => {
    const drag = { t0: Date.now() + 300, x: v[1], y: v[2] };
    const moving = app.evaluate((_e, d) => globalThis.fake.webContents.executeJavaScript(
      `new Promise((done) => { const f = () => { const t = Math.min(1500, Math.max(0, Date.now() - ${d.t0})); place(0.6, ${d.x} - t * 0.4, ${d.y} - t * 0.3); if (t < 1500) requestAnimationFrame(f); else done(); }; f(); })`), drag);
    const lag = await page.evaluate(([mx, my, d]) => new Promise((done) => {
      const late = [];
      const step = () => {
        const t = Date.now() - d.t0;
        if (t > 1400) { done(late.sort((a, b) => a - b)); return; }
        if (t > 400) {
          const p = map.latLngToContainerPoint(crs.pointToLatLng(L.point(mx, my).multiplyBy(384 / 8208), 0));
          // Along the direction of travel, how long ago was the map where the marker is now?
          const dx = mx * 0.6 + d.x - t * 0.4 - p.x;
          const dy = my * 0.6 + d.y - t * 0.3 - p.y;
          late.push(-(dx * 0.4 + dy * 0.3) / 0.25);
        }
        requestAnimationFrame(step);
      };
      step();
    }), [...spot, drag]);
    await moving;
    v = [0.6, drag.x - 600, drag.y - 450];
    times.push(await settle(v, 3000));
    v = [0.6, drag.x, drag.y];
    await place(...v);
    times.push(await settle(v, 3000));
    return Math.round(lag[Math.floor(lag.length / 2)]);
  };
  const middle = async () => {
    const all = [await dragLag(), await dragLag(), await dragLag()];
    console.log(`marker lag while dragging, ms: ${all}`);
    return all.sort((m, n) => m - n)[1];
  };
  const lagOpen = await middle();
  if (windows) {
    console.log('and with the list closed:');
    await page.evaluate(() => overlay.lock());
    await middle();
    await app.evaluate(({ app: a }) => a.emit('second-instance'));
    await page.waitForSelector('body:not(.locked)');
  }
  // GitHub's Windows computers have no graphics card, and the same version has measured 141 to 495 ms on them.
  // There, only catch following that has stopped working. The real limit applies everywhere else.
  assert.ok(Math.abs(lagOpen) < (process.env.CI ? 1000 : 150), `${lagOpen} ms behind`);
  for (const next of [[0.5, -1600, -1800], [0.35, -1000, -1200], [0.9, -3300, -3500], [0.12, 100, 0]]) {
    await place(...next);
    times.push(await settle(next, 5000));
  }
  // Covered for a few frames, which is what a fast move looks like: the markers don't blink.
  v = [0.6, -2000, -2200];
  await place(...v);
  await settle(v, 5000);
  await page.evaluate(() => { window.blinks = 0; new MutationObserver(() => { if (document.body.classList.contains('searching')) blinks++; }).observe(document.body, { attributeFilter: ['class'] }); });
  await page.evaluate(() => { const at = performance.now(); for (let i = 0; i < 3; i++) placeOnGameMap({ view: null, width: 960, at }); });
  await app.evaluate(() => globalThis.fake.webContents.executeJavaScript('close_()'));
  await page.waitForTimeout(100);
  v = [0.6, -2010, -2205];
  await place(...v);
  await settle(v, 3000);
  if (!process.env.CI) assert.strictEqual(await page.evaluate(() => blinks), 0);
  await app.evaluate(() => globalThis.fake.webContents.executeJavaScript('close_()'));
  await page.waitForSelector('body.searching', { state: 'attached', timeout: 5000 });
  console.log(`settled after ms: ${times}`);
  await app.evaluate(() => globalThis.fake.destroy());
  await page.waitForSelector('body:not(.on-map)');
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
});

test('stays minimized or expanded on the game\'s map as the player left it, and minimizes with the map', async () => {
  await page.evaluate(() => overlay.setSettings({ mode: 'game', follow: true }));
  await page.waitForTimeout(500);
  await app.close();
  await launch();
  await openFakeGame();
  const js = (code) => app.evaluate((_e, c) => globalThis.fake.webContents.executeJavaScript(c), code);
  const openMap = () => js('place(0.6, -700, -1500)');
  const search = () => page.isVisible('#search');
  const title = () => page.isVisible('#panel-bar');
  const focused = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x !== globalThis.fake).isFocused());
  await js('close_()');
  await page.waitForSelector('body:not(.on-map)');
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  // Never expanded on the map, so it stays minimized there, with the markers.
  await openMap();
  await page.waitForSelector('body.on-map', { timeout: 20000 });
  await page.waitForTimeout(500);
  assert.ok(await title() && !(await search()) && await page.isVisible('#map'));
  await shot('map-minimized');
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x !== globalThis.fake);
    const set = w.setIgnoreMouseEvents.bind(w);
    w.setIgnoreMouseEvents = (v, o) => { globalThis.ignoring = v; set(v, o); };
  });
  // The mouse is the game's, except on the title. Expanding doesn't take the keyboard from the game.
  const box = await page.locator('#panel-fold').boundingBox();
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.waitForFunction(() => through === false);
  assert.strictEqual(await app.evaluate(() => globalThis.ignoring), false);
  await page.mouse.move(box.x + 300, box.y + 300);
  await page.waitForFunction(() => through === true);
  assert.strictEqual(await app.evaluate(() => globalThis.ignoring), true);
  await page.click('#panel-fold');
  await page.waitForSelector('body:not(.locked)');
  assert.ok(await search());
  assert.strictEqual(await focused(), false);
  await shot('map-open');
  // It would be in the way of playing, so it's minimized with the map, and comes back as it was left there.
  await js('close_()');
  await page.waitForSelector('body.locked:not(.on-map)');
  assert.ok(await title() && !(await search()));
  await openMap();
  await page.waitForSelector('body.on-map:not(.locked)', { timeout: 20000 });
  assert.strictEqual(await focused(), false);
  await page.click('#panel-fold');
  await page.waitForSelector('body.locked.on-map');
  await js('close_()');
  await page.waitForSelector('body:not(.on-map)');
  await openMap();
  await page.waitForSelector('body.on-map', { timeout: 20000 });
  await page.waitForTimeout(500);
  assert.ok(!(await search()));
  // Clicking fast: the mouse moves on before the answer to the last click is back.
  const agree = async () => {
    await page.waitForTimeout(300);
    assert.strictEqual(await app.evaluate(() => globalThis.ignoring), await page.evaluate(() => through), 'both sides know who has the mouse');
  };
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => {
      setThrough(false); // on the button
      $('panel-fold').click();
      setThrough(true); // and off it
    });
    await page.waitForSelector(i % 2 ? 'body.locked' : 'body:not(.locked)');
    await agree();
  }
  // With the mouse kept still, the same button takes the next click.
  // The test computer's own pointer is elsewhere and would join in, so every look at the mouse finds it here.
  const still = [box.x + box.width / 2, box.y + box.height / 2];
  await page.evaluate(([x, y]) => { const real = checkMouse; window.putBack = () => { checkMouse = real; }; checkMouse = () => real(x, y); mouseAt = [x, y]; }, still);
  await page.mouse.click(...still);
  await page.waitForSelector('body:not(.locked)');
  await agree();
  await page.mouse.click(...still);
  await page.waitForSelector('body.locked');
  await agree();
  assert.strictEqual(await page.evaluate(() => through), false);
  await page.evaluate(() => putBack());
  // The shortcut does the same as the button.
  await app.evaluate(({ globalShortcut }) => {
    const real = globalShortcut.register.bind(globalShortcut);
    globalThis.pressed = {};
    globalShortcut.register = (key, fn) => { globalThis.pressed[key] = fn; return real(key, fn); };
  });
  const key = await page.evaluate(async () => { await overlay.setKey('miniKey', settings.miniKey); return settings.lockKey; });
  const press = () => app.evaluate((_e, k) => globalThis.pressed[k](), key);
  await press();
  await page.waitForSelector('body:not(.locked)');
  await press();
  await page.waitForSelector('body.locked');
  await press();
  await page.waitForSelector('body:not(.locked)');
  // Changing to the other view and back finds a map that hasn't moved. Elsewhere our own map would be in the picture.
  if (process.platform === 'win32') {
    await page.click('#mode-own');
    await page.waitForSelector('body:not(.game).on-map');
    await page.click('#mode-game');
    await page.waitForSelector('body.tracking', { timeout: 5000 });
  }
  // With the mod, the end of the game's menu closes it at once, before the picture is gone.
  const file = path.join(profile, 'DragonwildsOverlay', 'position.txt');
  let n = 9000;
  let screen = 'menu';
  const alive = setInterval(() => fs.writeFileSync(file, `60000.0 90000.0 5.0 0.0 ${++n} ${screen} end\n`), 100);
  await page.waitForFunction(() => playing && inMenu);
  // Moved to where it isn't recognised, the map is still open as long as the mod says so.
  await js('close_()');
  await page.waitForSelector('body:not(.tracking)');
  await page.waitForTimeout(3000);
  assert.ok(await search(), 'stays expanded');
  screen = 'play';
  await page.waitForSelector('body.locked:not(.on-map)', { timeout: 1500 });
  // Even if the map was still being tracked, the minimap is back.
  assert.strictEqual(await page.evaluate(() => { document.body.classList.add('tracking'); return getComputedStyle($('mini')).visibility; }), 'visible');
  await js('close_()');
  clearInterval(alive);
  await app.evaluate(() => globalThis.fake.destroy());
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.locked)');
});

test('stays responsive with everything switched on', async () => {
  await page.click('#mode-own');
  const ms = await page.evaluate(async () => {
    const t = performance.now();
    for (const e of entries) if (e.points.length) enable(e);
    map.setView([60000, 100000], 2, { animate: false });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - t;
  });
  assert.ok(ms < 5000, `took ${ms} ms`);
  await page.waitForTimeout(1500);
  await shot('everything');
});
