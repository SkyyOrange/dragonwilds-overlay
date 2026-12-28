// Worker: receives screen frames, answers where the game's map is in each one.
/* global Track, importScripts, OffscreenCanvas */
importScripts('../node_modules/@techstark/opencv-js/dist/opencv.js', '../src/track.js');

let cv = self.cv;
let index;
let last = null; // where the map was in the previous frame
let speed = { x: 0, y: 0 };
let canvas;
let crowded = false; // the last answer needed the closer look, so start with that

async function ready() {
  if (cv instanceof Promise) cv = await cv;
  else if (!cv.Mat) await new Promise((done) => { cv.onRuntimeInitialized = done; });
}

// open: the game's map is probably on screen, so it's worth more work.
function locate(grey, open) {
  if (last) {
    const guess = { ...last, x: last.x + speed.x, y: last.y + speed.y };
    let now = (!crowded && Track.follow(cv, index, grey, guess, 50)) || null;
    if (!now && open) { now = Track.follow(cv, index, grey, guess, 50, true); crowded = !!now; }
    now ??= Track.follow(cv, index, grey, last, 220) ?? (open ? Track.follow(cv, index, grey, last, 220, true) : null);
    if (now) {
      // A steady drag carries on. A change of zoom moves everything, so it says nothing about the next frame.
      const steady = Math.abs(now.scale / last.scale - 1) < 0.01;
      speed = steady ? { x: now.x - last.x, y: now.y - last.y } : { x: 0, y: 0 };
      return now;
    }
  }
  speed = { x: 0, y: 0 };
  crowded = false;
  // A second look has to agree, so ordinary scenery is never mistaken for the map.
  const sure = (found, closer) => found && Track.follow(cv, index, grey, found, 12, closer);
  const found = Track.find(cv, index, grey);
  const easy = sure(found, false);
  if (easy || !open) return easy;
  const hard = sure(found, true) ?? sure(Track.find(cv, index, grey, true), true);
  crowded = !!hard;
  return hard;
}

const loading = ready();
self.onmessage = async ({ data }) => {
  if (data.index) { index = Track.readIndex(data.index); return; }
  if (data.forget) { last = null; return; }
  const { frame, at, open } = data;
  try {
    await loading;
    const { width, height } = frame;
    if (canvas?.width !== width || canvas?.height !== height) canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(frame, 0, 0);
    const rgba = cv.matFromImageData(ctx.getImageData(0, 0, width, height));
    const grey = new cv.Mat();
    cv.cvtColor(rgba, grey, cv.COLOR_RGBA2GRAY);
    last = locate(grey, open);
    rgba.delete();
    grey.delete();
    self.postMessage({ view: last, width, at });
  } catch (e) {
    last = null;
    self.postMessage({ error: String(e?.message ?? e) });
  } finally {
    frame.close();
  }
};
