// Finds the game, says whether the mod is there and up to date, and puts it in place.
// The mod needs UE4SS, a free mod loader (MIT licence), which is downloaded from its own release page.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { unzip } = require('./unzip');

const NAME = 'DragonwildsOverlay';
const OURS = path.join(__dirname, '..', 'mod', NAME);
const FILES = ['enabled.txt', 'Scripts/main.lua'];
const BIN = path.join('RSDragonwilds', 'Binaries', 'Win64');

// One exact file, so nothing else can ever be installed. To move to a newer version, change both and try it in the game.
const LOADER = {
  url: 'https://github.com/UE4SS-RE/RE-UE4SS/releases/download/v4.0.0/UE4SS_v4.0.0.zip',
  sha256: '251ad0d1381a241750e036f5918cbf2b5d7ec58ebc608cb2dd09d459d0c81e45',
};
// UE4SS comes with these switched on. They open the game's console and cheats, which nobody asked for here.
const UNWANTED = /^(CheatManagerEnablerMod|ConsoleCommandsMod|ConsoleEnablerMod)\s*:\s*1/gm;

const isFile = (file) => { try { return fs.statSync(file).isFile(); } catch { return false; } };
const isGame = (folder) => { try { return fs.readdirSync(folder).some((f) => /^RSDragonwilds.*\.exe$/i.test(f)); } catch { return false; } };

function steamFolder() {
  if (process.platform !== 'win32') return Promise.resolve(null);
  return new Promise((done) => {
    execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true }, (error, out) => {
      done(error ? null : out.match(/SteamPath\s+REG_SZ\s+(.+)/)?.[1].trim() ?? null);
    });
  });
}

// Every folder Steam keeps games in is listed in this file.
function libraries(steam) {
  let text = '';
  try { text = fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8'); } catch { /* only the main one then */ }
  return [...new Set([steam, ...[...text.matchAll(/"path"\s+"([^"]+)"/g)].map((m) => m[1].replaceAll('\\\\', '\\'))])];
}

// The game's program folder, or null. Accepts any folder of the game that someone picks by hand.
function programFolder(folder) {
  for (const tail of ['', path.join('Binaries', 'Win64'), BIN, path.join('RSDragonwilds', BIN)]) {
    if (isGame(path.join(folder, tail)) && path.basename(path.join(folder, tail)).toLowerCase() === 'win64') return path.join(folder, tail);
  }
  return null;
}

async function findGame(hints = [], steam) {
  for (const hint of hints) {
    const found = hint && programFolder(hint);
    if (found) return found;
  }
  const from = steam === undefined ? await steamFolder() : steam;
  for (const library of from ? libraries(from) : []) {
    const found = programFolder(path.join(library, 'steamapps', 'common', 'RSDragonwilds'));
    if (found) return found;
  }
  return null;
}

// Where the loader looks for mods. Versions before 4 kept everything next to the game's program.
function modsFolder(game) {
  const has = (...p) => isFile(path.join(game, ...p));
  if (!has('dwmapi.dll')) return null;
  if (has('ue4ss', 'UE4SS.dll')) return path.join(game, 'ue4ss', 'Mods');
  return has('UE4SS.dll') ? path.join(game, 'Mods') : null;
}

const versionOf = (file) => { try { return Number(fs.readFileSync(file, 'utf8').match(/^-- Version (\d+)/m)?.[1] ?? 0); } catch { return -1; } };

// 'missing', 'old' or 'ready'
function check(game) {
  const mods = modsFolder(game);
  if (!mods) return 'missing';
  const have = isFile(path.join(mods, NAME, 'enabled.txt')) ? versionOf(path.join(mods, NAME, FILES[1])) : -1;
  if (have < 0) return 'missing';
  return have < versionOf(path.join(OURS, FILES[1])) ? 'old' : 'ready';
}

function put(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.new`, data);
  fs.renameSync(`${file}.new`, file);
}

// Something else is using the file that loads mods, and replacing it would break that. UE4SS's own copy is
// different: without the rest of UE4SS it does nothing, so it was left behind when someone deleted that.
// With an override.txt next to it, the rest is in another folder.
function checkSwitch(game) {
  let file;
  try { file = fs.readFileSync(path.join(game, 'dwmapi.dll')); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (!file.includes(Buffer.from('UE4SS Injection Proxy', 'utf16le')) || isFile(path.join(game, 'override.txt'))) {
    throw new Error('Another mod loader (dwmapi.dll) is already in the game\'s folder, so nothing was changed.');
  }
}

function addLoader(game, zip, sha256 = LOADER.sha256) {
  if (crypto.createHash('sha256').update(zip).digest('hex') !== sha256) throw new Error('The downloaded mod loader isn\'t the expected file, so it wasn\'t used.');
  // The file that switches the loader on goes last, so a failure halfway leaves the game as it was.
  const files = unzip(zip).sort((a, b) => (a.name === 'dwmapi.dll') - (b.name === 'dwmapi.dll'));
  for (const { name, data } of files) {
    const to = path.join(game, name);
    if (isFile(to)) {
      // Keep anything already set up, but not old parts of the loader itself.
      if (!['ue4ss/UE4SS.dll', 'dwmapi.dll'].includes(name) || fs.readFileSync(to).equals(data)) continue;
    }
    put(to, name === 'ue4ss/Mods/mods.txt' ? data.toString().replace(UNWANTED, '$1 : 0') : data);
  }
}

// download(url) resolves to a Buffer. Returns whether the loader had to be added.
async function install(game, download, sha256) {
  let added = false;
  if (!modsFolder(game)) {
    checkSwitch(game);
    addLoader(game, await download(LOADER.url), sha256);
    added = true;
  }
  const to = path.join(modsFolder(game), NAME);
  for (const f of FILES) put(path.join(to, f), fs.readFileSync(path.join(OURS, f)));
  return added;
}

// Takes out our mod only. Other mods may need the loader.
function remove(game) {
  const mods = modsFolder(game);
  if (!mods) return;
  for (const f of FILES) fs.rmSync(path.join(mods, NAME, f), { force: true });
  for (const f of ['Scripts', '']) try { fs.rmdirSync(path.join(mods, NAME, f)); } catch { /* something else is in there */ }
}

module.exports = { LOADER, check, findGame, install, remove };
