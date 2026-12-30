// Looks for a newer version among the releases on GitHub, downloads its installer and starts that.
// The installer puts the new version in the place of the old one and opens it.
// Up to 0.14.1 the app was a single .exe without an installer. Those copies download the installer next to
// themselves and start it with --replaces=<their own path>, so what they leave behind is deleted here.
const child = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const REPO = 'SkyyOrange/dragonwilds-overlay';
const PAGE = `https://github.com/${REPO}/releases/latest`;
const NAME = /^DragonwildsOverlay-(\d+\.\d+\.\d+)\.exe$/;
const FOLDER = 'DragonwildsOverlay-update'; // where downloads go, in the temporary folder
const EVERY = 4 * 3600000; // ms between two looks while the overlay runs
const TICK = 5000; // ms between two moments to see whether one is due, or whether to ask
const HEADERS = { 'User-Agent': 'dragonwilds-map-overlay' };

function isNewer(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

// What GitHub says about the newest release, as { version, url, sha256 }. Null without a usable .exe.
function parse(release) {
  for (const { name, digest, browser_download_url: url } of release.assets ?? []) {
    const version = NAME.exec(name)?.[1];
    const sha256 = /^sha256:([0-9a-f]{64})$/.exec(digest)?.[1];
    if (version && sha256 && url?.startsWith(`https://github.com/${REPO}/releases/download/`)) return { version, url, sha256 };
  }
  return null;
}

async function newest(fetch) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { ...HEADERS, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
  if (res.status === 404) return null; // nothing published, or not for everyone to see
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return parse(await res.json());
}

// Saves it in the folder and returns its path. tell(part) gets how much is done, from 0 to 1.
async function download(fetch, { version, url, sha256 }, folder, tell = () => {}) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20 * 60000) });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const total = Number(res.headers.get('content-length'));
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `DragonwildsOverlay-${version}.exe`);
  const part = `${file}.part`;
  const hash = crypto.createHash('sha256');
  const out = fs.openSync(part, 'w');
  try {
    let have = 0;
    for await (const piece of res.body) {
      hash.update(piece);
      fs.writeSync(out, piece);
      have += piece.length;
      if (total) tell(Math.min(1, have / total));
    }
    fs.closeSync(out);
    if (hash.digest('hex') !== sha256) throw new Error('The download is damaged');
    fs.renameSync(part, file);
  } catch (e) {
    try { fs.closeSync(out); } catch { /* closed already */ }
    fs.rmSync(part, { force: true });
    throw e;
  }
  return file;
}

// Starts the installer. Resolves once Windows has started it.
function start(file) {
  return new Promise((done, failed) => {
    const p = child.spawn(file, ['--updated'], { detached: true, stdio: 'ignore' });
    p.once('error', failed);
    p.once('spawn', () => { p.unref(); done(); });
  });
}

// What an update left behind: the installer it downloaded, and the single .exe if that is what was updated.
// text is started-as.txt, written by build/installer.nsh: the installer's path, then the command that started it.
// Nothing else is ever deleted, such as an installer the player downloaded.
function leftovers(text, version, { dirname, basename } = path.win32) {
  const [installer, command = ''] = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const mine = NAME.exec(basename(installer))?.[1] === version;
  if (mine && basename(dirname(installer)) === FOLDER) return [installer];
  const old = /--replaces=([^"]+?\.exe)(?="|\s|$)/i.exec(command)?.[1];
  const before = old && NAME.exec(basename(old))?.[1];
  if (!before || !isNewer(version, before)) return [];
  return mine && dirname(installer) === dirname(old) ? [old, installer] : [old];
}

// It may still be closing, so keep trying for a while.
function remove(file, tries = 120) {
  try { fs.unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT' && tries > 1) setTimeout(remove, 1000, file, tries - 1); }
}

// Cleans up after an update. app: the installed program's folder. downloads: where download() saved the installer.
function cleanUp(app, downloads, version) {
  const note = path.join(app, 'started-as.txt');
  try {
    for (const file of leftovers(fs.readFileSync(note, 'utf16le'), version)) remove(file);
    fs.unlinkSync(note);
  } catch { /* nothing was just installed */ }
  try { for (const f of fs.readdirSync(downloads)) if (NAME.test(f.replace(/\.part$/, ''))) remove(path.join(downloads, f)); } catch { /* never updated */ }
}

module.exports = { EVERY, FOLDER, PAGE, TICK, cleanUp, download, isNewer, leftovers, newest, parse, start };
