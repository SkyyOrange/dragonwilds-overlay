// Shared by the scripts that gather things from the wiki: asking for pages, and packing pictures into one sheet.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const API = 'https://dragonwilds.runescape.wiki/api.php';
const HEADERS = { 'User-Agent': 'dragonwilds-map-overlay-data-builder' };
const require = createRequire(import.meta.url);
let cv = require('@techstark/opencv-js');
if (cv instanceof Promise) cv = await cv;
else if (!cv.Mat) await new Promise((done) => { cv.onRuntimeInitialized = done; });

export const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

export async function ask(params) {
  const body = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  const res = await fetch(API, { method: 'POST', body, headers: HEADERS });
  if (!res.ok) throw new Error(`Wiki answered ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`Wiki error: ${json.error.info}`);
  return json;
}
export const query = async (params) => (await ask({ action: 'query', ...params })).query;

// Page text by the name asked for, following redirects.
export async function pagesOf(names) {
  const found = new Map();
  for (const part of chunk(names, 50)) {
    const q = await query({ prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: part.join('|') });
    const moved = new Map([...(q.normalized ?? []), ...(q.redirects ?? [])].map((r) => [r.from, r.to]));
    const texts = new Map(q.pages.map((p) => [p.title, p.revisions?.[0].slots.main.content]));
    for (const name of part) {
      let title = name;
      for (let i = 0; moved.has(title) && i < 5; i++) title = moved.get(title);
      if (texts.get(title)) found.set(name, { title, text: texts.get(title) });
    }
  }
  return found;
}

// File names -> addresses of pictures about 200 pixels wide. Files that don't exist are left out.
export async function pictureUrls(files) {
  const urls = new Map();
  for (const part of chunk([...new Set(files)], 50)) {
    const q = await query({ prop: 'imageinfo', iiprop: 'url', iiurlwidth: '200', titles: part.map((f) => `File:${f}`).join('|') });
    for (const p of q.pages) if (p.imageinfo) urls.set(p.title.replace(/^File:/, ''), p.imageinfo[0].thumburl ?? p.imageinfo[0].url);
  }
  return urls;
}

export async function picture(url) {
  for (let left = 3; ; left--) {
    const res = await fetch(url, { headers: HEADERS });
    if (res.ok) return PNG.sync.read(Buffer.from(await res.arrayBuffer()));
    if (!left || res.status === 404) throw new Error(`${url}: ${res.status}`);
    await new Promise((done) => setTimeout(done, 2000));
  }
}

// Crops to the visible part and centres it in a cell. portrait: only head and shoulders of tall figures.
export function cellFrom(png, CELL, portrait) {
  const { width: w, height: h, data } = png;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  let cw = x1 - x0 + 1;
  let ch = y1 - y0 + 1;
  if (portrait && ch > cw * 1.35) ch = Math.round(cw * 1.15);
  const solid = portrait && data[3] > 250 && data[(w - 1) * 4 + 3] > 250;
  if (solid) { const s = Math.min(cw, ch); x0 += (cw - s) >> 1; y0 += (ch - s) >> 1; cw = ch = s; }
  // Blend by opacity while shrinking, so see-through edges don't pick up dark fringes.
  const src = new cv.Mat(ch, cw, cv.CV_32FC4);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = ((y + y0) * w + x + x0) * 4;
    const a = data[i + 3] / 255;
    const o = (y * cw + x) * 4;
    for (let c = 0; c < 3; c++) src.data32F[o + c] = data[i + c] * a;
    src.data32F[o + 3] = data[i + 3];
  }
  const f = CELL / Math.max(cw, ch);
  const tw = Math.max(1, Math.round(cw * f));
  const th = Math.max(1, Math.round(ch * f));
  const out = new cv.Mat();
  cv.resize(src, out, new cv.Size(tw, th), 0, 0, f < 1 ? cv.INTER_AREA : cv.INTER_LINEAR);
  const cell = new Uint8Array(CELL * CELL * 4);
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const i = (y * tw + x) * 4;
    const o = ((y + ((CELL - th) >> 1)) * CELL + x + ((CELL - tw) >> 1)) * 4;
    const a = out.data32F[i + 3] / 255;
    for (let c = 0; c < 3; c++) cell[o + c] = a ? Math.min(255, Math.round(out.data32F[i + c] / a)) : 0;
    cell[o + 3] = Math.round(a * 255);
  }
  src.delete();
  out.delete();
  return cell;
}

export function writeSheet(file, cells, size, columns) {
  const sheet = new PNG({ width: columns * size, height: Math.ceil(cells.length / columns) * size });
  cells.forEach((cell, n) => {
    for (let y = 0; y < size; y++) {
      const at = ((Math.floor(n / columns) * size + y) * sheet.width + (n % columns) * size) * 4;
      sheet.data.set(cell.subarray(y * size * 4, (y + 1) * size * 4), at);
    }
  });
  writeFileSync(file, PNG.sync.write(sheet));
}
