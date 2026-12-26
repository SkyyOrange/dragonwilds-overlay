// Looks for a newer version among the releases on GitHub, downloads it, and hands over to it.
// The .exe can't replace itself while it runs, so the new one is saved next to it under its own name,
// started, and told to delete the old one.
const child = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const REPO = 'SkyyOrange/dragonwilds-overlay';
const PAGE = `https://github.com/${REPO}/releases/latest`;
const NAME = /^DragonwildsOverlay-(\d+\.\d+\.\d+)\.exe$/;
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

// Starts the new version. Resolves once Windows has started it.
function start(file, old) {
  return new Promise((done, failed) => {
    const p = child.spawn(file, [`--replaces=${old}`], { detached: true, stdio: 'ignore' });
    p.once('error', failed);
    p.once('spawn', () => { p.unref(); done(); });
  });
}

// The old version to delete, from the way start() called us. Only ever an older copy of this app next to this one.
function replaced(args, self, version) {
  const old = args.find((a) => a.startsWith('--replaces='))?.slice('--replaces='.length);
  if (!old || !self || path.dirname(old) !== path.dirname(self)) return null;
  const before = NAME.exec(path.basename(old))?.[1];
  return before && isNewer(version, before) ? old : null;
}

// It may still be closing, so keep trying for a while.
function removeOld(file, tries = 60) {
  try { fs.rmSync(file, { force: true }); } catch { if (tries > 1) setTimeout(removeOld, 1000, file, tries - 1); }
}

module.exports = { PAGE, download, isNewer, newest, parse, removeOld, replaced, start };
