const { app, BrowserWindow, desktopCapturer, Menu, Tray, globalShortcut, ipcMain, nativeImage, screen, dialog, net, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const settingsFile = require('./settings');
const position = require('./position');
const gamemap = require('./gamemap');
const dungeon = require('./dungeon');
const lodestones = require('./lodestones');
const enemies = require('./enemies');
const stations = require('./stations');
const presence = require('./presence');
const modinstall = require('./modinstall');
const update = require('./update');

const WIKI = 'https://dragonwilds.runescape.wiki';
const TILES = 'https://maps.runescape.wiki/dw/tiles/';

let win;
let tray;
let settings;
let settingsPath;
let locked = false; // minimized: only the panel's title, the minimap and pinned recipes show, and the game has the mouse and keys
let switches = 0; // how often locked was set, to recognise mouse messages sent before the last time
let taking = true; // the mouse goes to the overlay, not through it
let pointer; // whether a pointer was last seen while it went through, or undefined to tell the window again
let mapOpen = false; // the game's map is on screen
let onMap = false; // expanded over the game's map, so it's minimized when the map closes
let mapWanted = false; // expand with the game's map, because it was last left like that there
let alone = null; // the only window that is open, over the game or the desktop: 'recipes' or 'settings'
let quitting = false;
let browserWait; // timer while a wiki page opens
let notice = ''; // about shortcuts that had to change, shown when the overlay opens
let pingFrom = false; // Map was pressed in the recipe window while it was open alone
let borrowed = false; // minimized, but with the keyboard, for the search in the station box
let typing = false; // in one of our own search boxes
let stones; // the permanent lodestones and those placed in the player's world
let things; // vault cores, chests and vents seen in dungeons
let station; // the crafting station that is open in the game
let mod; // what the game mod reports: { alive, inWorld }
let away = null; // while the player isn't in the game: 'open', 'locked' or what was open alone, to go back to
let seen = null; // what presence.js last saw in front
let forced = false; // opened from its icon outside the game

if (!app.requestSingleInstanceLock()) app.quit();
else {
  // Starting the app again with --recipes opens the recipe window, for people who'd rather use a shortcut icon.
  app.on('second-instance', (_e, args) => {
    if (args?.includes('--recipes')) toggleRecipes();
    else if (args?.includes('--settings')) openSettings();
    else show();
  });
  app.whenReady().then(start);
}

function start() {
  // The default menu brings browser shortcuts such as Ctrl+R that make no sense here.
  Menu.setApplicationMenu(null);
  settingsPath = path.join(app.getPath('userData'), 'settings.json');
  settings = settingsFile.load(settingsPath);
  createWindow();
  createTray();
  mod = position.watch((where) => win.webContents.send('position', where));
  gamemap.watch((shown) => win.webContents.send('game-icons', shown));
  askDungeons();
  askEnemies();
  dungeon.watch({ tell: (picture) => win.webContents.send('dungeon', picture), note, store: dungeonStore() });
  things = dungeon.watchThings({ tell: (list) => win.webContents.send('dungeon-things', list), file: path.join(dungeonStore(), 'things.json') });
  stones = lodestones.watch((all) => { note(`${all.placed.length} placed lodestones`); win.webContents.send('lodestones', all); });
  enemies.watch((list) => win.webContents.send('enemies', list));
  station = stations.watch((now) => { note(now ? `station ${now.name ?? 'not recognised'}` : 'station closed'); win.webContents.send('station', now); }, stations.names([...readData('recipes.json').recipes, ...readData('stations.json').recipes]));
  replaceTakenKeys();
  if (app.isPackaged) update.cleanUp(path.dirname(process.execPath), downloads(), app.getVersion());
  // One question at a time.
  checkMod().finally(async () => {
    if (settings.updates) await checkUpdate();
    keepLooking();
  });
  if (away) globalShortcut.unregisterAll();
}

const dungeonStore = () => path.join(app.getPath('userData'), 'dungeons');
function askDungeons(on = settings.mini.on && settings.mini.dungeons) {
  try { dungeon.ask(on); if (on) dungeon.tellKept(dungeonStore()); } catch (e) { note(`couldn't ask for dungeon pictures: ${e.message}`); }
}

function askEnemies(on = settings.mini.on && settings.mini.enemies) {
  try { enemies.ask(on); } catch (e) { note(`couldn't ask for enemies: ${e.message}`); }
}

function createWindow() {
  win = new BrowserWindow({
    ...screen.getPrimaryDisplay().bounds,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    title: 'Dragonwilds Overlay',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // The overlay is never the focused window during play, but must keep up with the game.
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'display-capture'));
  // Keep our own markers out of the picture when watching the screen for the game's map.
  win.setContentProtection(true);
  win.on('show', () => win.webContents.send('visible', true));
  win.on('hide', () => win.webContents.send('visible', false));
  // Identify ourselves to the wiki's tile server instead of posing as an ordinary browser.
  win.webContents.session.webRequest.onBeforeSendHeaders({ urls: [TILES + '*'] }, (details, done) => {
    done({ requestHeaders: { ...details.requestHeaders, 'User-Agent': `dragonwilds-map-overlay/${app.getVersion()}` } });
  });
  win.on('blur', returnKeyboard);
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); play(); } });
  // Wait for the game, then start minimized.
  if (settings.onlyInGame) away = 'locked';
  win.once('ready-to-show', () => {
    if (away) {
      tray.displayBalloon?.({
        title: 'Dragonwilds Overlay is ready', iconType: 'none',
        content: `${notice && `${notice} `}It's at the top left once you're in your world. Expand it on the game's map, or anywhere with ${settings.lockKey}. Click this icon to open it now.`,
      });
    } else setLocked(true);
    watchGame();
    watchMouse();
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'tray.png')));
  tray.setToolTip('Dragonwilds Overlay');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Expand or minimize', click: toggle },
    { label: 'Settings', click: openSettings },
    { type: 'separator' },
    { label: 'Quit', click: quit },
  ]));
  tray.on('click', toggle);
}

// ---- The game mod ---------------------------------------------------------
let modState = { status: 'checking' }; // status: checking, nogame, missing, old, ready. Also game, busy, message.

let triedFolder = null; // the running game's folder, once looked at

function setMod(change) {
  modState = { ...modState, ...change };
  win.webContents.send('mod', modState);
}

async function download(url) {
  try {
    const res = await net.fetch(url, { headers: { 'User-Agent': 'dragonwilds-map-overlay' }, signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (e) {
    console.error('Mod loader not downloaded:', e.message);
    throw new Error('The mod loader couldn\'t be downloaded. Check your internet connection, then try again under Settings.');
  }
}

// Looks for the game and its mod. An older copy of the mod is replaced, and a missing one is offered.
async function checkMod() {
  setMod({ busy: true });
  const game = await modinstall.findGame([settings.gameFolder, seen?.folder]);
  const status = game ? modinstall.check(game) : 'nogame';
  setMod({ game, status, busy: false });
  if (status === 'old') await installMod();
  else if (status === 'missing' && settings.askMod) await offerMod();
}

async function offerMod() {
  setMod({ busy: true });
  const options = {
    type: 'question', title: 'Dragonwilds Overlay', message: 'Install the game mod?',
    detail: 'It lets the minimap follow you and puts the markers on the game\'s own map. The overlay works without it.\n\n'
      + 'This downloads UE4SS, a free mod loader made by other people (9 MB, from GitHub), and puts it and the mod in the game\'s folder. '
      + 'You can remove the mod under Settings.\n\nThe game\'s makers don\'t allow unfair advantages in multiplayer, so consider removing it before joining other people\'s servers.',
    buttons: ['Install', 'Not now'], defaultId: 0, cancelId: 1, noLink: true, checkboxLabel: 'Don\'t ask again',
  };
  // Over our own window if it's showing, because that covers everything else.
  const { response, checkboxChecked } = await (win.isVisible() ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options));
  setMod({ busy: false });
  if (response === 0) await installMod();
  else if (checkboxChecked) saveSettings({ askMod: false });
}

async function installMod() {
  const { game, status } = modState;
  if (!game || modState.busy) return;
  setMod({ busy: true, message: status === 'missing' ? 'Installing…' : '' });
  let message;
  try {
    await modinstall.install(game, download);
    message = `The game mod is ${status === 'old' ? 'updated' : 'installed'}. If the game is open, restart it.`;
    saveSettings({ askMod: true });
  } catch (e) {
    console.error('Mod not installed:', e.message);
    message = /^E(PERM|ACCES|BUSY)$/.test(e.code) ? 'Windows didn\'t allow changes to the game\'s folder. Close the game and try again under Settings.'
      : `The game mod couldn't be installed. ${e.message}`;
  }
  setMod({ busy: false, status: modinstall.check(game), message });
  tray.displayBalloon?.({ title: 'Dragonwilds Overlay', iconType: 'none', content: message });
}

// ---- New versions ------------------------------------------------------------
let updateState = {}; // text, and version if there is a newer one, and busy
let found = null; // the newer version, from update.js
let offered = ''; // the version the player was already told about since the start
let lookedAt = 0; // when GitHub was last asked
const downloads = () => path.join(app.getPath('temp'), update.FOLDER);

function setUpdate(change) {
  updateState = { ...updateState, ...change };
  win.webContents.send('update', updateState);
}

// asked: the player pressed the button, so always answer. later: only look, because keepLooking asks when it's a good moment.
async function checkUpdate(asked = false, later = false) {
  lookedAt = Date.now();
  setUpdate({ busy: true, text: 'Looking for a new version…' });
  let text = '';
  try {
    const latest = await update.newest(net.fetch);
    found = latest && update.isNewer(latest.version, app.getVersion()) ? latest : null;
    text = found ? `Version ${found.version} is out.` : latest ? 'You have the newest version.' : 'No newer version has been published.';
  } catch (e) {
    console.warn('No answer about new versions:', e.message);
    text = 'Couldn\'t look for a new version. Check your internet connection.';
  }
  setUpdate({ busy: false, text, version: found?.version });
  if (found && asked) offered = found.version;
  if (found && !asked && !later && settings.skipVersion !== found.version) await offerUpdate();
}

// While the overlay runs, looks again every few hours. A question would be in the way of playing, so it waits until the game is closed.
// Each version is only brought up once until the next start.
async function keepLooking() {
  try {
    if (!quitting && settings.updates && !updateState.busy) {
      if (Date.now() - lookedAt >= update.EVERY) await checkUpdate(false, true);
      const playing = seen?.running || mod.alive;
      if (found && !playing && settings.updates && !updateState.busy && ![offered, settings.skipVersion].includes(found.version)) await offerUpdate();
    }
  } catch (e) { console.error('Looking for a new version failed:', e.message); }
  if (!quitting) setTimeout(keepLooking, update.TICK);
}

async function offerUpdate() {
  const { version } = found;
  offered = version;
  const options = {
    type: 'question', title: 'Dragonwilds Overlay', message: 'There\'s a new version out. Want to update?',
    detail: `You have ${app.getVersion()}. The new one is ${version}. The overlay downloads it and restarts. Your settings stay.`,
    buttons: ['Update', 'Later', 'Skip this version'], defaultId: 0, cancelId: 1, noLink: true,
  };
  const { response } = await (win.isVisible() ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options));
  if (response === 0) await installUpdate();
  else if (response === 2) saveSettings({ skipVersion: version });
}

async function installUpdate() {
  if (!found || updateState.busy) return;
  // Started from its source code, there's nothing installed to replace.
  if (!app.isPackaged) { shell.openExternal(update.PAGE); return; }
  const say = (part) => {
    const text = `Downloading version ${found.version}: ${Math.floor(part * 100)}%`;
    if (text === updateState.text) return;
    setUpdate({ busy: true, text });
    tray.setToolTip(text);
  };
  say(0);
  try {
    const file = await update.download(net.fetch, found, downloads(), say);
    // Let the new one be the only one running.
    app.releaseSingleInstanceLock();
    await update.start(file);
    quit();
  } catch (e) {
    console.error('Not updated:', e.message);
    app.requestSingleInstanceLock();
    const text = `The update didn't work, so you still have ${app.getVersion()}. Try again under Settings, or download it from the project's GitHub page.`;
    setUpdate({ busy: false, text });
    tray.setToolTip('Dragonwilds Overlay');
    tray.displayBalloon?.({ title: 'Dragonwilds Overlay', iconType: 'none', content: text });
  }
}

ipcMain.handle('update:action', async (_e, name) => {
  if (updateState.busy) return;
  if (name === 'check') await checkUpdate(true);
  else if (name === 'install') await installUpdate();
});

function saveSettings(change) {
  settings = settingsFile.clean({ ...settings, ...change });
  settingsFile.save(settingsPath, settings);
}

ipcMain.handle('mod:action', async (_e, name) => {
  if (modState.busy) return;
  if (name === 'install') await installMod();
  else if (name === 'remove' && modState.game) {
    try {
      modinstall.remove(modState.game);
      saveSettings({ askMod: false });
      setMod({ status: modinstall.check(modState.game), message: 'The mod is removed. If the game is open, restart it.' });
    } catch { setMod({ message: 'Windows didn\'t allow the mod to be removed. Close the game and try again.' }); }
  } else if (name === 'find') {
    const { filePaths } = await dialog.showOpenDialog(win, { title: 'Choose the RSDragonwilds folder', properties: ['openDirectory'] });
    if (!filePaths[0]) return;
    const game = await modinstall.findGame([filePaths[0]], null);
    if (!game) { setMod({ message: 'The game isn\'t in that folder. In Steam, right-click the game, then Manage, Browse local files, to see where it is.' }); return; }
    saveSettings({ gameFolder: game });
    setMod({ game, status: modinstall.check(game), message: '' });
    if (modState.status === 'old') await installMod();
  }
});

// Hides everything while the player isn't in the game, and puts it back afterwards.
function watchGame() {
  const isPresent = presence.create();
  let misses = 0;
  setInterval(() => {
    if (quitting) return;
    let present = true;
    // The running game shows where it is, if it wasn't found before.
    if (!modState.game && !modState.busy && seen?.folder && seen.folder !== triedFolder) {
      triedFolder = seen.folder;
      checkMod();
    }
    // If Windows can't be asked, showing too much is better than never showing.
    try {
      seen = presence.look();
      if (settings.onlyInGame) present = isPresent(seen, mod, position.hasMod());
    } catch (e) { if (!misses) console.error('Can\'t tell what is in front:', e.message); }
    if (present) {
      misses = 0;
      forced = false;
      if (away) comeBack();
      // The game's window may have been moved to another screen, or ours left behind on one.
      else if (win.isVisible() && gameDisplay() && gameDisplay().id !== screen.getDisplayMatching(win.getBounds()).id) moveToGame();
    // Nothing is in front for a moment while focus moves, so be sure before hiding.
    } else if (++misses > 1 && !away && !forced) leave();
    // The next time the game is started, begin minimized again.
    if (seen?.known && !seen.running) {
      mapWanted = false;
      if (away) away = 'locked';
    }
  }, 250);
}

// Looks at the mouse, for two reasons.
// Where it is: Electron passes moves on through a hook that Windows drops for good, without a word, if we're ever slow to
// answer. The panel then never noticed the mouse again until the overlay was switched over. Saying who has the mouse as
// well lets the window put it right if it had that wrong.
// Whether the game shows a pointer: minimized, the panel's title only takes the mouse while it does. Over the title the
// pointer is ours, and Windows keeps showing ours until the mouse moves, so a pointer only counts once it has.
function watchMouse() {
  let start = null;
  let moved = false;
  let last = null;
  let down = false;
  setInterval(() => {
    if (quitting || away) { start = null; moved = false; return; }
    let found = null;
    try { found = presence.pointer(); } catch { /* then the mod's word and passed on moves count */ }
    if (taking) { start = null; moved = false; } else {
      const settled = moved;
      start ??= found?.where;
      moved ||= found?.where !== start;
      const shown = found && found.shown;
      if (shown !== pointer && (!shown || settled)) {
        pointer = shown;
        win.webContents.send('pointer', shown);
      }
    }
    const pressed = !!found?.pressed && !down;
    down = !!found?.pressed;
    if (found && last && (found.where !== last || pressed)) {
      const { x, y } = screen.getCursorScreenPoint();
      const at = win.getBounds();
      win.webContents.send('mouse', x - at.x, y - at.y, !taking, pressed);
    }
    if (found) last = found.where;
    if (pressed && locked) followPress();
  }, 50);
}

// A press on the minimized panel may never reach the window. So that it can be moved anyway, say where the mouse goes until it's let go.
let pressTimer;
function followPress() {
  clearInterval(pressTimer);
  pressTimer = setInterval(() => {
    let held = false;
    try { held = presence.held(); } catch { /* then it ends here */ }
    if (away || !locked) held = false;
    const { x, y } = screen.getCursorScreenPoint();
    const at = win.getBounds();
    win.webContents.send('held', x - at.x, y - at.y, held);
    if (!held) clearInterval(pressTimer);
  }, 12);
}

function leave() {
  borrowed = false;
  typing = false;
  away = alone ?? (locked ? 'locked' : 'open');
  if (alone) setAlone(null);
  win.hide();
  // Other programs may want the same keys.
  globalShortcut.unregisterAll();
}

function comeBack() {
  const before = away;
  const withMap = onMap;
  away = null;
  registerKeys();
  if (before === 'locked') setLocked(true);
  else {
    setLocked(false, { next: before === 'open' ? null : before });
    moveToGame();
    // The game has only just come to the front, so leave it there.
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
    onMap = withMap;
  }
}

function show(next = null) {
  if (!win) return;
  if (away) {
    away = null;
    forced = true;
    registerKeys();
  }
  moveToGame();
  if (mapOpen) mapWanted = true;
  setLocked(false, { next });
  win.show();
  win.setAlwaysOnTop(true, 'screen-saver');
}

// The screen the game is on. The mouse may be on another one, over a browser. Null while the game isn't open.
function gameDisplay() {
  if (forced || !seen?.open || !seen.area) return null;
  // Windows counts in real pixels, and Electron in ones that depend on each screen's scaling.
  return screen.getDisplayMatching(screen.screenToDipRect?.(null, seen.area) ?? seen.area);
}

// Without the game, open on whichever screen the mouse is on.
function moveToGame() {
  const { id, bounds } = gameDisplay() ?? screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const moved = screen.getDisplayMatching(win.getBounds()).id !== id;
  win.setBounds(bounds);
  // Between screens with different scaling, the size only comes out right the second time.
  if (moved) {
    win.setBounds(bounds);
    win.webContents.send('moved');
  }
}

function doneTyping() {
  if (!typing) return;
  typing = false;
  if (!away) registerKeys();
}

// Minimized, the game has the keyboard. Searching at a station needs it for a moment.
function borrowKeyboard() {
  if (!locked || away || borrowed || !win.isVisible()) return;
  borrowed = true;
  typing = true;
  registerKeys();
  win.setFocusable(true);
  win.setSkipTaskbar(true);
  win.focus();
}

function returnKeyboard() {
  if (!borrowed) return;
  borrowed = false;
  doneTyping();
  if (win.isFocused() && !presence.returnToGame()) win.blur();
  win.setFocusable(false);
  win.setAlwaysOnTop(true, 'screen-saver');
}

function setAlone(what) {
  alone = what;
  win.webContents.send('alone', what);
}

// Opens one window without the rest of the overlay.
function showAlone(what) {
  const wanted = mapWanted;
  show(what);
  mapWanted = wanted;
}

// Next to the list if that's open, and otherwise by itself.
function openSettings() {
  if (alone === 'settings') win.show();
  else if (!away && !locked && !alone) { show(); win.webContents.send('open-settings'); }
  else showAlone('settings');
}

function toggle() {
  if (alone === 'settings') endAlone();
  else if (away || alone) show();
  else if (locked) expand();
  else play();
}

// On the game's map, the player's choice also counts for the next time the map opens.
function expand(options) {
  if (mapOpen) mapWanted = true;
  setLocked(false, options);
}

function play() {
  if (mapOpen) mapWanted = false;
  setLocked(true);
}

// Expanded, the overlay would be in the way of playing, so it's minimized when the game's map closes.
function matchMap() {
  if (away || forced || alone) return;
  // The game keeps the keyboard, so its own key still closes the map.
  if (mapOpen && mapWanted && locked) setLocked(false, { focus: false });
  // Expanded before the map was opened: from now on it belongs to the map too.
  else if (mapOpen && !locked) onMap = win.isVisible();
  else if (!mapOpen && onMap && !locked && win.isVisible()) setLocked(true);
}

// Done with it outside the game, so be ready for the next time in it.
function waitForGame() {
  forced = false;
  away = 'locked';
  win.hide();
  globalShortcut.unregisterAll();
  // Already minimized when it shows again.
  alone = null;
  locked = true;
  onMap = false;
  win.webContents.send('locked', true, ++switches, null);
}

// Locked means the markers and the panel's title stay on screen, but every key and all other clicks go to the game.
// next: the only window to open, if not everything. The page hears of both at once, or it would draw what's in between for a moment.
function setLocked(value, { focus = true, next = null } = {}) {
  if (!win) return;
  if (value && (forced || away)) { waitForGame(); return; }
  if (borrowed && value) returnKeyboard();
  borrowed = false;
  const before = locked;
  locked = value;
  onMap = !value && mapOpen;
  if (value) doneTyping();
  alone = next;
  // Forwarding still tells us where the mouse is, so names can appear over the game's map.
  win.setIgnoreMouseEvents(value, { forward: true });
  taking = !value;
  pointer = undefined;
  if (value) {
    // Hand focus back to the game. Hiding does that too, but may pick another program, and loses clicks meanwhile.
    if (!win.isVisible()) moveToGame();
    else if (!before && !presence.returnToGame() && win.isFocused()) { note('the keyboard was not handed over, so the overlay hides for a moment'); win.hide(); }
    win.setFocusable(false);
    win.showInactive();
    win.setAlwaysOnTop(true, 'screen-saver');
  } else {
    win.setFocusable(true);
    // Changing focusable on Windows can put the window back in the taskbar.
    win.setSkipTaskbar(true);
    if (focus && win.isVisible()) win.focus();
  }
  win.webContents.send('locked', value, ++switches, alone);
}

// Opens the recipe window. Unless the whole overlay is open, it comes up alone over the game.
function toggleRecipes() {
  if (alone === 'recipes') endAlone();
  else if (!away && !locked && !alone) win.webContents.send('key', 'recipesKey');
  else showAlone('recipes');
}

function endAlone() {
  if (alone) setLocked(true);
  matchMap(); // it may have opened or closed meanwhile
}

function registerKeys() {
  globalShortcut.unregisterAll();
  const failed = [];
  for (const name of settingsFile.KEYS) {
    const key = settings[name];
    if (!key || (typing && settingsFile.types(key))) continue;
    const action = { lockKey: toggle, recipesKey: toggleRecipes }[name] ?? (() => win.webContents.send('key', name));
    let ok = false;
    try { ok = globalShortcut.register(key, action); } catch { /* not a valid shortcut */ }
    if (!ok) failed.push(key);
  }
  return failed;
}

// Another program may already have one of our shortcuts, so move to a free one and say so.
function replaceTakenKeys() {
  const changes = [];
  for (const old of registerKeys()) {
    const name = settingsFile.KEYS.find((k) => settings[k] === old);
    const free = settingsFile.spares(old).find((key) => {
      if (settingsFile.KEYS.some((k) => settings[k] === key)) return false;
      try { return globalShortcut.register(key, () => {}); } catch { return false; }
    });
    if (free) settings = { ...settings, [name]: free };
    changes.push(free ? `Another program uses ${old}, so ${settingsFile.NAMES[name]} is now ${free}.`
      : `Another program uses ${old}, so ${settingsFile.NAMES[name]} has no working shortcut.`);
  }
  if (!changes.length) return;
  notice = `${changes.join(' ')} You can change it under Settings.`;
  settingsFile.save(settingsPath, settings);
  registerKeys();
}

function quit() {
  quitting = true;
  app.quit();
}

const readData = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', name), 'utf8'));
ipcMain.handle('data:get', () => ({ ...readData('markers.json'), icons: readData('icons.json'), recipes: readData('recipes.json'), stations: readData('stations.json'), sources: readData('sources.json'), bonuses: readData('bonuses.json'), hasMod: position.hasMod(), visible: win.isVisible(), locked, notice, mod: modState, update: updateState, version: app.getVersion(), keyNames: settingsFile.NAMES }));
ipcMain.handle('data:map-index', () => fs.readFileSync(path.join(__dirname, '..', 'data', 'map-index.bin')));
ipcMain.handle('screen:source', async () => {
  const display = screen.getDisplayMatching(win.getBounds());
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
  const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
  if (!source) throw new Error('No screen to watch');
  return { id: source.id, ...display.size };
});
ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set', (_e, change) => {
  // Shortcuts go through keys:set, which checks that they work.
  const keys = Object.fromEntries(settingsFile.KEYS.map((k) => [k, settings[k]]));
  settings = settingsFile.clean({ ...settings, ...change, ...keys });
  settingsFile.save(settingsPath, settings);
  if (change.mini) { askDungeons(); askEnemies(); }
  // Don't vanish while the setting itself is being changed.
  if (change.onlyInGame) forced = win.isVisible();
});
ipcMain.handle('keys:typing', (_e, value) => {
  if (!value) doneTyping();
  else if (!typing && !away && !locked) {
    typing = true;
    registerKeys();
  }
});
ipcMain.handle('keyboard', (_e, value) => (value === true ? borrowKeyboard() : returnKeyboard()));
ipcMain.handle('keys:pause', () => globalShortcut.unregisterAll());
ipcMain.handle('keys:set', (_e, name, key) => {
  const before = settings;
  let ok = true;
  if (settingsFile.KEYS.includes(name)) {
    settings = settingsFile.clean({ ...settings, [name]: key });
    // Only the changed shortcut matters here: another one may have been taken since the start.
    const twice = key && settingsFile.KEYS.some((k) => k !== name && settings[k] === key);
    ok = !twice && !registerKeys().includes(key);
  }
  if (!ok) {
    settings = before;
    registerKeys();
  } else settingsFile.save(settingsPath, settings);
  return { ok, key: settings[name] };
});
ipcMain.handle('dungeon:list', () => dungeon.list(dungeonStore()));
ipcMain.handle('dungeon:things', () => things?.get() ?? []);
ipcMain.handle('lodestones', () => stones?.get() ?? { placed: [], permanent: [] });
ipcMain.handle('station', () => station?.get() ?? null);
ipcMain.handle('dungeon:load', (_e, name) => dungeon.load(dungeonStore(), name));
ipcMain.handle('game-icons:set', (_e, icons) => gamemap.send(icons));
// With the list open over the game's map, only the list itself takes the mouse.
ipcMain.handle('mouse:through', (_e, value, after) => {
  // Decided before the window heard about the last change, so it no longer holds. Obeying it would
  // leave the two sides disagreeing, and the overlay deaf to the mouse.
  if (after !== switches) return;
  win.setIgnoreMouseEvents(value === true, { forward: true });
  taking = value !== true;
  pointer = undefined;
});
// Kept next to the mod's files, and started over when it gets long. It only says what was on screen and when.
ipcMain.on('note', (_e, text) => note(text));
ipcMain.on('press-lost', (_e, on) => {
  let why = '';
  try { why = presence.explainPress(win.getNativeWindowHandle().readBigInt64LE()); } catch (e) { why = e.message; }
  note(`a press on ${on} didn't arrive, taking: ${taking}, focused: ${win.isFocused()}, ${why}`);
});
function note(text) {
  const file = path.join(path.dirname(position.FILE), 'overlay-log.txt');
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > 200000) fs.renameSync(file, `${file}.old`);
    fs.appendFileSync(file, `${new Date().toISOString()} ${String(text).slice(0, 300)}\n`);
  } catch { /* not worth stopping for */ }
}
ipcMain.handle('alone:end', () => endAlone());
ipcMain.handle('overlay:show', () => { pingFrom = alone === 'recipes'; show(); });
// Done looking at the map: back to just the recipe window, over whatever was there before.
ipcMain.handle('recipes:again', () => {
  if (!pingFrom || locked || !win.isVisible()) return;
  setAlone('recipes');
});
ipcMain.handle('overlay:lock', () => play());
ipcMain.handle('overlay:open', () => { if (locked) expand({ focus: false }); });
ipcMain.handle('overlay:recipes', () => toggleRecipes());
ipcMain.handle('game-map', (_e, value) => {
  mapOpen = value === true;
  matchMap();
});
ipcMain.handle('wiki:open', (_e, page) => {
  if (typeof page !== 'string' || !page) return;
  shell.openExternal(`${WIKI}/w/${encodeURIComponent(page.replaceAll(' ', '_'))}`);
  // The browser opens behind the always-on-top overlay. While the game is being watched, the overlay
  // steps aside by itself and comes back as it was. Otherwise, or if no browser shows up, minimize it.
  if (!settings.onlyInGame || forced || !seen?.known) { setLocked(true); return; }
  clearInterval(browserWait);
  const until = Date.now() + 4000;
  browserWait = setInterval(() => {
    const opened = away || seen?.front === 'other';
    if (!opened && Date.now() < until) return;
    clearInterval(browserWait);
    if (!opened && win.isVisible() && !locked) setLocked(true);
  }, 100);
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (settings) { askDungeons(false); askEnemies(false); }
  // Take our markers off the game's map too.
  if (win) try { gamemap.send({ size: 1, pictures: [], points: [] }); } catch { /* nothing more to do */ }
});
app.on('before-quit', () => { quitting = true; });
