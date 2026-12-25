// Worker: receives screen frames, answers where the game's map is in each one.
/* global Track, importScripts, OffscreenCanvas */
importScripts('../node_modules/@techstark/opencv-js/dist/opencv.js', '../src/track.js');

let cv = self.cv;
let index;
let last = null; // where the map was in the previous frame
let speed = { x: 0, y: 0 };
let canvas;

async function ready() {
  if (cv instanceof Promise) cv = await cv;
  else if (!cv.Mat) await new Promise((done) => { cv.onRuntimeInitialized = done; });
}

function locate(grey) {
  if (last) {
    const guess = { ...last, x: last.x + speed.x, y: last.y + speed.y };
    const now = Track.follow(cv, index, grey, guess, 50) ?? Track.follow(cv, index, grey, last, 220);
    if (now) {
      // A steady drag carries on. A change of zoom moves everything, so it says nothing about the next frame.
      const steady = Math.abs(now.scale / last.scale - 1) < 0.01;
      speed = steady ? { x: now.x - last.x, y: now.y - last.y } : { x: 0, y: 0 };
      return now;
    }
  }
  speed = { x: 0, y: 0 };
  const found = Track.find(cv, index, grey);
  // A second look has to agree, so ordinary scenery is never mistaken for the map.
  return found && Track.follow(cv, index, grey, found, 12);
}

const loading = ready();
self.onmessage = async ({ data }) => {
  if (data.index) { index = Track.readIndex(data.index); return; }
  if (data.forget) { last = null; return; }
  const { frame, at } = data;
  try {
    await loading;
    const { width, height } = frame;
    if (canvas?.width !== width || canvas?.height !== height) canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(frame, 0, 0);
    const rgba = cv.matFromImageData(ctx.getImageData(0, 0, width, height));
    const grey = new cv.Mat();
    cv.cvtColor(rgba, grey, cv.COLOR_RGBA2GRAY);
    last = locate(grey);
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
