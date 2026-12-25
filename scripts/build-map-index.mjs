// Rebuilds data/map-index.bin, which lets the app recognise the game's map on screen.
// Run with: npm run update-map  (only needed when the game's map picture changes)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const require = createRequire(import.meta.url);
const Track = require('../src/track.js');
let cv = require('@techstark/opencv-js');
if (cv instanceof Promise) cv = await cv;
else if (!cv.Mat) await new Promise((done) => { cv.onRuntimeInitialized = done; });

const ZOOM = 4;
const TILES = 24;
const SIZE = 342;
const map = new cv.Mat(TILES * SIZE, TILES * SIZE, cv.CV_8UC1);

async function tile(x, y) {
  const res = await fetch(`https://maps.runescape.wiki/dw/tiles/${ZOOM}/${x}_${y}.png`, { headers: { 'User-Agent': 'dragonwilds-map-overlay-data-builder' } });
  if (!res.ok) throw new Error(`Tile ${x}_${y}: ${res.status}`);
  const png = PNG.sync.read(Buffer.from(await res.arrayBuffer()));
  if (png.width !== SIZE || png.height !== SIZE) throw new Error(`Tile ${x}_${y} is ${png.width}x${png.height}, expected ${SIZE}`);
  for (let r = 0; r < SIZE; r++) {
    const row = (y * SIZE + r) * map.cols + x * SIZE;
    for (let c = 0; c < SIZE; c++) {
      const i = (r * SIZE + c) * 4;
      map.data[row + c] = Math.round(png.data[i] * 0.299 + png.data[i + 1] * 0.587 + png.data[i + 2] * 0.114);
    }
  }
}

const todo = Array.from({ length: TILES * TILES }, (_, i) => [i % TILES, Math.floor(i / TILES)]);
await Promise.all(Array.from({ length: 4 }, async () => { while (todo.length) await tile(...todo.pop()); }));
const bytes = Track.buildIndex(cv, map);
writeFileSync(new URL('../data/map-index.bin', import.meta.url), bytes);
console.log(`${Track.readIndex(bytes).total} features, ${(bytes.length / 1e6).toFixed(1)} MB`);
