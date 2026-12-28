// Decides whether the player is in the game right now, so the overlay only appears there.
const GAME = /^RSDragonwilds.*\.exe$/i;
const QUIET = 120000; // ms the game may be open without word from the mod before the mod is taken to be broken

let windows; // the Windows functions, loaded on first use
let game = null; // the game's window, once it has been in front
let gameFolder = null; // where its program is

function load() {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const kernel32 = koffi.load('kernel32.dll');
  koffi.struct('CURSORINFO', { size: 'uint32_t', flags: 'uint32_t', cursor: 'intptr_t', x: 'int32_t', y: 'int32_t' });
  koffi.struct('POINT', { x: 'int32_t', y: 'int32_t' });
  koffi.struct('GUITHREADINFO', { size: 'uint32_t', flags: 'uint32_t', active: 'intptr_t', focus: 'intptr_t', capture: 'intptr_t', menu: 'intptr_t', move: 'intptr_t', caret: 'intptr_t', left: 'int32_t', top: 'int32_t', right: 'int32_t', bottom: 'int32_t' });
  return {
    at: user32.func('intptr_t __stdcall WindowFromPoint(POINT point)'),
    thread: user32.func('bool __stdcall GetGUIThreadInfo(uint32_t thread, _Inout_ GUITHREADINFO *info)'),
    style: user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t window, int index)'),
    cursor: user32.func('bool __stdcall GetCursorInfo(_Inout_ CURSORINFO *info)'),
    key: user32.func('int16_t __stdcall GetAsyncKeyState(int key)'),
    focus: user32.func('bool __stdcall SetForegroundWindow(intptr_t window)'),
    front: user32.func('intptr_t __stdcall GetForegroundWindow()'),
    owner: user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t window, _Out_ uint32_t *pid)'),
    exists: user32.func('bool __stdcall IsWindow(intptr_t window)'),
    minimised: user32.func('bool __stdcall IsIconic(intptr_t window)'),
    screen: user32.func('intptr_t __stdcall MonitorFromWindow(intptr_t window, uint32_t flags)'),
    area: user32.func('bool __stdcall GetWindowRect(intptr_t window, _Out_ int32_t *rect)'),
    open: kernel32.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'),
    close: kernel32.func('bool __stdcall CloseHandle(intptr_t handle)'),
    path: kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t process, uint32_t flags, _Out_ uint16_t *name, _Inout_ uint32_t *size)'),
  };
}

function areaOf(window) {
  const r = new Int32Array(4); // left, top, right, bottom
  return windows.area(window, r) ? { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1] } : null;
}

function programOf(pid) {
  const handle = windows.open(0x1000, false, pid); // only the right to ask for its name
  if (!Number(handle)) return '';
  const name = new Uint16Array(1024);
  const size = [name.length];
  const ok = windows.path(handle, 0, name, size);
  windows.close(handle);
  return ok ? Buffer.from(name.buffer, 0, size[0] * 2).toString('utf16le') : '';
}

// What is in front: { program, folder: the game's, known: the game has been seen, running: and hasn't been closed since, front: 'game' | 'self' | 'other', open, sameScreen, area: where the game's window is, in real pixels }. Null where this can't be told.
function look() {
  if (process.platform !== 'win32') return null;
  windows ??= load();
  const front = windows.front();
  const pid = [0];
  if (Number(front)) windows.owner(front, pid);
  const file = pid[0] ? programOf(pid[0]) : '';
  const program = file.split('\\').pop();
  if (GAME.test(program)) {
    game = front;
    gameFolder = file.slice(0, -program.length - 1);
  }
  const open = game !== null && windows.exists(game) && !windows.minimised(game);
  return {
    running: game !== null && windows.exists(game),
    program,
    folder: gameFolder,
    known: game !== null,
    front: GAME.test(program) ? 'game' : pid[0] === process.pid ? 'self' : 'other',
    open,
    area: open ? areaOf(game) : null,
    sameScreen: !open || !Number(front) || windows.screen(front, 2) === windows.screen(game, 2),
  };
}

// Whether a mouse pointer is showing. While walking around, the game hides it. where: a text that changes when it moves. pressed: the left button went down since the last look. Null where this can't be told.
function pointer() {
  if (process.platform !== 'win32') return null;
  windows ??= load();
  const info = { size: 24, flags: 0, cursor: 0, x: 0, y: 0 };
  if (!windows.cursor(info)) return null;
  return { shown: info.flags === 1 && Number(info.cursor) !== 0, where: `${info.x},${info.y}`, pressed: windows.key(1) !== 0 };
}

// Whether the left button is down right now.
function held() {
  if (process.platform !== 'win32') return false;
  windows ??= load();
  return windows.key(1) < 0;
}

// For the log, when a press on our window never got to it: who Windows says is under the mouse, in front and holding the mouse.
function explainPress(ours) {
  if (process.platform !== 'win32') return '';
  windows ??= load();
  const name = (window) => {
    if (!Number(window)) return 'nothing';
    if (Number(window) === Number(ours)) return 'overlay';
    const pid = [0];
    windows.owner(window, pid);
    return pid[0] === process.pid ? 'another window of ours' : programOf(pid[0]).split('\\').pop() || 'unknown';
  };
  const mouse = { size: 24, flags: 0, cursor: 0, x: 0, y: 0 };
  windows.cursor(mouse);
  const info = { size: 72, flags: 0, active: 0, focus: 0, capture: 0, menu: 0, move: 0, caret: 0, left: 0, top: 0, right: 0, bottom: 0 };
  windows.thread(0, info);
  return `under the mouse: ${name(windows.at({ x: mouse.x, y: mouse.y }))}, in front: ${name(windows.front())}, holding the mouse: ${name(info.capture)}, style: ${Number(windows.style(ours, -20)).toString(16)}`;
}

// Gives the keyboard back to the game, if we have it. Says whether the game has it now.
function returnToGame() {
  if (process.platform !== 'win32' || game === null || !windows.exists(game) || windows.minimised(game)) return false;
  if (windows.front() === game) return true;
  const pid = [0];
  windows.owner(windows.front(), pid);
  return pid[0] === process.pid && windows.focus(game);
}

// The game counts as in front while our own list is being used, or while a program on another screen is.
const inFront = (seen) => seen.front === 'game' || (seen.open && (seen.front === 'self' || !seen.sameScreen));

// mod: { alive, inWorld } from position.js. Only the mod can tell a world from the main menu.
function create() {
  let quietSince = null;
  return function isPresent(seen, mod, hasMod, now = Date.now()) {
    if (!seen) return true;
    if (!seen.open || mod.alive) quietSince = null;
    else quietSince ??= now;
    // If the game's program ever gets another name, the mod still says when it is being played.
    if (!seen.known && mod.inWorld) return seen.program.toLowerCase() !== 'explorer.exe';
    if (!inFront(seen)) return false;
    if (mod.alive) return mod.inWorld;
    // Silent at first while the game starts. If it stays silent, a game update has probably broken it.
    return !hasMod || now - quietSince > QUIET;
  };
}

module.exports = { QUIET, create, explainPress, held, look, pointer, returnToGame };
