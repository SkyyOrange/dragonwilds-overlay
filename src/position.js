// Reads the player's position from the small text file that the optional game mod keeps up to date.
// The mod is in mod/DragonwildsOverlay. Without it there is simply no position.
const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(process.env.LOCALAPPDATA || require('node:os').tmpdir(), 'DragonwildsOverlay', 'position.txt');
const EVERY = 100; // ms
const AGAIN = 1000; // ms after which an unchanged position is sent again, in case the window missed it while loading
const STALE = 3000; // ms without a change before the position is dropped

// One line: "x y z yaw count screen end". The screen is "play", "inventory", "map" (or another page of the same menu) or "menu" for any other, and the mod before 0.6.0 leaves it out. "end" shows that the whole line was written.
function parse(text) {
  const parts = text.trim().split(/\s+/);
  if (parts.length < 6 || parts.length > 7 || parts.at(-1) !== 'end') return null;
  const [x, y, z, yaw, count] = parts.slice(0, 5).map(Number);
  if (![x, y, z, yaw, count].every(Number.isFinite)) return null;
  // The game reports exactly 0, 0 at the main menu and while a world is still loading.
  return { x, y, z, yaw, count, world: x !== 0 || y !== 0, menu: parts.length === 7 && parts[5] !== 'play', screen: parts.length === 7 ? parts[5] : 'play', old: parts.length === 6 };
}

function watch(send, file = FILE) {
  // The mod can't create folders, so make it one to write in.
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let last = null;
  let changed = 0;
  let known = false;
  let sentAt = 0;
  // alive: the mod is running. inWorld: and so is the player's world.
  const state = { alive: false, inWorld: false };
  setInterval(() => {
    let now = null;
    try { now = parse(fs.readFileSync(file, 'utf8')); } catch { /* not there, or being written */ }
    // The count goes up on every write, so standing still isn't mistaken for the game having closed.
    if (now && last && now.count !== last.count) {
      changed = Date.now();
      state.alive = true;
    }
    if (now?.world && last && now.count !== last.count) {
      const moved = !known || now.x !== last.x || now.y !== last.y || Math.abs(now.z - last.z) > 20 || now.yaw !== last.yaw || now.screen !== last.screen || Date.now() - sentAt >= AGAIN;
      known = true;
      if (moved) { sentAt = Date.now(); send({ x: now.x, y: now.y, z: now.z, yaw: now.yaw, menu: now.menu, screen: now.screen, old: now.old }); }
    }
    if (now) last = now;
    if (Date.now() - changed > STALE) state.alive = false;
    if (known && (!state.alive || !last.world)) { known = false; send(null); }
    state.inWorld = known;
  }, EVERY);
  return state;
}

// Whether the mod has ever run here, so that no position means no world is loaded.
const hasMod = (file = FILE) => fs.existsSync(file);

module.exports = { FILE, hasMod, parse, watch };
