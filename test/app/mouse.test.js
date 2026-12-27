// Uses the computer's real mouse over a stand-in for the game, which is another program. Windows only.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');

const root = path.join(__dirname, '..', '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('minimized, the panel can be used whenever the game shows a pointer', { skip: process.platform !== 'win32' }, async (t) => {
  const user32 = require('koffi').load('user32.dll');
  const mouse = user32.func('void __stdcall mouse_event(uint32_t flags, int32_t x, int32_t y, uint32_t data, uintptr_t extra)');
  const key = user32.func('void __stdcall keybd_event(uint8_t key, uint8_t scan, uint32_t flags, uintptr_t extra)');
  const metric = user32.func('int __stdcall GetSystemMetrics(int which)');
  const [width, height] = [metric(0), metric(1)];
  let at = [width / 2, height / 2];
  const move = async (x, y) => {
    const from = at;
    for (let i = 1; i <= 8; i++) {
      const [px, py] = [from[0] + ((x - from[0]) * i) / 8, from[1] + ((y - from[1]) * i) / 8];
      mouse(0x8001, Math.round((px * 65536) / width) + 1, Math.round((py * 65536) / height) + 1, 0, 0);
      await wait(20);
    }
    at = [x, y];
    await wait(300);
  };
  const press = () => { mouse(2, 0, 0, 0, 0); return wait(80); };
  const release = () => { mouse(4, 0, 0, 0, 0); return wait(300); };
  const click = async (x, y) => { await move(x, y); await press(); await release(); };

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'dwo-'));
  fs.writeFileSync(path.join(folder, 'settings.json'), JSON.stringify({ onlyInGame: false, updates: false, askMod: false, mode: 'own', follow: false }));
  // What the mod would say.
  const mod = path.join(folder, 'DragonwildsOverlay');
  fs.mkdirSync(mod);
  let says = 'play';
  let count = 0;
  const writing = setInterval(() => fs.writeFileSync(path.join(mod, 'position.txt'), `1000 2000 5 90 ${++count} ${says} end\n`), 100);
  // The game is recognised by its program's name.
  const electron = path.dirname(require('electron'));
  const copy = path.join(folder, 'game');
  fs.cpSync(electron, copy, { recursive: true });
  const gameExe = path.join(copy, 'RSDragonwilds-Test.exe');
  fs.renameSync(path.join(copy, 'electron.exe'), gameExe);

  const exe = process.env.APP_EXE;
  const app = await _electron.launch({ env: { ...process.env, LOCALAPPDATA: folder }, executablePath: exe, args: [...(exe ? [] : [root]), `--user-data-dir=${folder}`] });
  const game = await _electron.launch({ executablePath: gameExe, args: [path.join(__dirname, 'game-window.js'), `--user-data-dir=${folder}-game`] });
  t.after(async () => { clearInterval(writing); await app.close(); await game.close(); });
  const page = await app.firstWindow();
  await page.waitForSelector('body[data-ready].locked');
  const world = await game.firstWindow();
  await wait(1000);
  await click(width / 2, height - 60);
  const reached = () => world.evaluate(() => { const n = clicks; clicks = 0; return n; });
  assert.strictEqual(await reached(), 1, 'the game takes clicks');
  const box = (id) => page.evaluate((i) => { const r = document.getElementById(i).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, id);
  const clickOn = async (id) => { const b = await box(id); await click(b.x + b.w / 2, b.y + b.h / 2); };
  const drag = async (dx, dy) => {
    const b = await box('panel');
    await move(b.x + 30, b.y + 20);
    await press();
    await move(b.x + 30 + dx, b.y + 20 + dy);
    await release();
    const now = await box('panel');
    return [Math.round(now.x - b.x), Math.round(now.y - b.y)];
  };
  const typed = async () => {
    key(0x41, 0, 0, 0);
    key(0x41, 0, 2, 0);
    await wait(200);
    return world.evaluate(() => { const n = keys; keys = 0; return n; });
  };

  // Walking around: the game has hidden the pointer, so the title is no obstacle.
  await world.evaluate(() => showPointer(false));
  await move(width / 2, height - 80);
  await wait(300);
  assert.deepStrictEqual(await drag(100, 100), [0, 0]);
  assert.strictEqual(await reached(), 1);

  // A screen with a pointer that the mod doesn't recognise.
  await world.evaluate(() => showPointer(true));
  await move(width / 2, height - 60);
  await wait(300);
  assert.deepStrictEqual(await drag(100, 150), [100, 150]);
  assert.deepStrictEqual(await drag(-40, -30), [-40, -30]);
  await click(width / 2, height - 60);
  assert.strictEqual(await reached(), 1, 'it lets go');

  // The screen closes while the mouse is still on the title.
  says = 'menu';
  await wait(300);
  const b = await box('panel');
  await move(b.x + 30, b.y + 20);
  await world.evaluate(() => showPointer(false));
  says = 'play';
  await wait(600);
  await move(b.x + 40, b.y + 22);
  await press();
  await release();
  assert.strictEqual(await reached(), 1, 'the game has the mouse again');

  // Recipes open and close there, and the game gets its keys back.
  await world.evaluate(() => showPointer(true));
  await move(width / 2, height - 60);
  await wait(300);
  await clickOn('recipes-toggle');
  await page.waitForSelector('body.peek');
  await page.waitForFunction(() => document.activeElement.id === 'recipe-search');
  assert.strictEqual(await typed(), 0, 'typing goes to the search');
  await clickOn('recipes-toggle');
  await page.waitForSelector('body.locked:not(.peek)');
  assert.strictEqual(await typed(), 1, 'keys go to the game after recipes');
  await clickOn('panel-fold');
  await page.waitForSelector('body:not(.locked)');
  await clickOn('panel-fold');
  await page.waitForSelector('body.locked');
  assert.strictEqual(await typed(), 1, 'and after minimizing');

  // Clicking fast, with every switch happening under the mouse.
  const locked = () => page.evaluate(() => document.body.classList.contains('locked'));
  const works = async (when) => {
    const before = await locked();
    await clickOn('panel-fold');
    assert.strictEqual(await locked(), !before, `the button works ${when}`);
  };
  const fold = await box('panel-fold');
  await move(fold.x + fold.w / 2, fold.y + fold.h / 2);
  for (const gap of [20, 60, 130]) {
    for (let i = 0; i < 7; i++) {
      mouse(2, 0, 0, 0, 0);
      await wait(gap / 2);
      mouse(4, 0, 0, 0, 0);
      await wait(gap);
    }
    await wait(300);
    await works(`after clicks ${gap} ms apart`);
  }
  // Letting go of the button can be missed when the window changes under it.
  await move(width / 2, height - 60);
  await page.evaluate(() => { holding = true; });
  await works('after a missed release');
  if (!(await locked())) await works('to minimize');
  // Windows can stop telling a window about moves that go through it, and says nothing about that.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    const set = w.setIgnoreMouseEvents.bind(w);
    w.setIgnoreMouseEvents = (value) => set(value);
  });
  await page.evaluate(() => overlay.open());
  await page.waitForSelector('body:not(.locked)');
  await page.evaluate(() => overlay.lock());
  await page.waitForSelector('body.locked');
  await move(width / 2, height - 60);
  await works('without passed on moves');
  await works('and again');
  assert.match(fs.readFileSync(path.join(mod, 'overlay-log.txt'), 'utf8'), /mod play, pointer yes/);
});
