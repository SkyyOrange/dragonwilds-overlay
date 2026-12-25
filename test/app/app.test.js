// Drives the real app. On Linux run it under xvfb-run.
// Set APP_EXE to test a packaged build, and SHOTS to a folder to save screenshots.
const test = require('node:test');
const assert = require('node:assert');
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
  const exe = process.env.APP_EXE;
  app = await _electron.launch({ executablePath: exe, args: [...(exe ? [] : [root]), `--user-data-dir=${profile}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])] });
  page = await app.firstWindow();
  page.on('pageerror', (e) => { throw e; });
  await page.waitForSelector('body[data-ready]');
}
const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) }); };
const winState = () => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows()[0];
  return { visible: w.isVisible(), top: w.isAlwaysOnTop() };
});
const pressShortcutHandler = (n) => page.evaluate((i) => (i ? overlay.lock() : overlay.hide()), n);

test.before(launch);
test.after(() => app?.close());

test('opens as an always-on-top window with nothing chosen', async () => {
  for (let i = 0; i < 50 && !(await winState()).visible; i++) await page.waitForTimeout(100);
  assert.deepStrictEqual(await winState(), { visible: true, top: true });
  assert.match(await page.textContent('#shown'), /Choose what to show/);
});

test('search finds a resource, a mob and a quest by a person in it', async () => {
  for (const [query, name] of [['iron ore', 'Iron Ore Node'], ['garou king', 'Garou King'], ['slopfinger', "Cook's Assistant"]]) {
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
});

test('quest details show where to start and zoom to its places', async () => {
  await page.fill('#search', "cook's assistant");
  await page.click('.more');
  assert.match(await page.textContent('.about'), /Speak to Slopfinger/);
  await page.click('text=Show on map');
  await page.waitForTimeout(600);
  const inside = await page.evaluate(() => entries.find((e) => e.name === "Cook's Assistant").points.every((p) => map.getBounds().contains([p[1], p[0]])));
  assert.ok(inside);
  await shot('quest');
});

test('lining up puts markers where the player clicked', async () => {
  await page.evaluate(() => map.fitBounds(WORLD, { animate: false }));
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

test('click through hides the controls, and hiding hides the window', async () => {
  await pressShortcutHandler(1);
  await page.waitForSelector('body.locked');
  assert.ok(!(await page.isVisible('#panel')));
  assert.strictEqual((await winState()).visible, true);
  await pressShortcutHandler(0);
  assert.strictEqual((await winState()).visible, false);
});

test('choices survive a restart', async () => {
  await new Promise((r) => setTimeout(r, 600));
  await app.close();
  await launch();
  assert.match(await page.textContent('#shown'), /2 shown/);
  assert.strictEqual(await page.getAttribute('#mode-game', 'aria-checked'), 'true');
});

test('playing with our own map shrinks it to a corner, and back', async () => {
  await page.click('#mode-own');
  await page.evaluate(() => map.setView([60000, 100000], 2, { animate: false }));
  const look = () => page.evaluate(() => {
    const r = document.getElementById('map').getBoundingClientRect();
    const c = map.getCenter();
    return { w: r.width, right: innerWidth - r.right, top: r.top, full: r.width === innerWidth, x: c.lng, y: c.lat, size: map.getSize().x };
  });
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.corner');
  const small = await look();
  assert.deepStrictEqual([small.w, small.right, small.top], [380, 16, 16]);
  assert.ok(small.size < 381 && Math.abs(small.x - 100000) < 1500 && Math.abs(small.y - 60000) < 1500, JSON.stringify(small));
  assert.strictEqual(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFocused()), false);
  await page.waitForTimeout(1200);
  await shot('corner');
  // What a second launch does: bring the full overlay back.
  await app.evaluate(({ app: a }) => a.emit('second-instance'));
  await page.waitForSelector('body:not(.corner)');
  const big = await look();
  assert.ok(big.full && Math.abs(big.x - 100000) < 1500, JSON.stringify(big));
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
