// Recognises which part of Ashenfall is on screen, from a picture of the game's map.
//
// The game's map never rotates, so a view is just { scale, x, y }:
//   screen = map * scale + offset, with map in pixels of the wiki's largest map picture.
// "Features" are small distinctive patches found by OpenCV's ORB. An index holds the features of the
// wiki's map at many sizes. Matching compares a frame's features with it and looks for an agreeing position.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Track = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const WORDS = 8; // 256-bit descriptors as 32-bit words
  const STEP = 1.25; // size ratio between neighbouring index levels
  const BINS = 36; // direction bins of 10 degrees

  function popcount(v) {
    v -= (v >>> 1) & 0x55555555;
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function distance(a, i, b, j, limit) {
    let d = 0;
    for (let w = 0; w < WORDS; w++) {
      d += popcount(a[i + w] ^ b[j + w]);
      if (d >= limit) return limit;
    }
    return d;
  }

  // Finds features in a grey cv.Mat, spread evenly so one busy area can't crowd out the rest.
  function detect(cv, grey, { cell, perCell, max }) {
    const orb = new cv.ORB(max, 1.2, 1);
    orb.setFastThreshold(6);
    const none = new cv.Mat();
    const found = new cv.KeyPointVector();
    orb.detect(grey, found, none);
    const cells = new Map();
    const all = [];
    for (let i = 0; i < found.size(); i++) all.push(found.get(i));
    all.sort((a, b) => b.response - a.response);
    const kept = new cv.KeyPointVector();
    for (const k of all) {
      const id = Math.floor(k.pt.x / cell) * 4096 + Math.floor(k.pt.y / cell);
      const n = cells.get(id) ?? 0;
      if (n >= perCell) continue;
      cells.set(id, n + 1);
      kept.push_back(k);
    }
    const desc = new cv.Mat();
    orb.compute(grey, kept, desc);
    const n = desc.rows;
    const out = { n, x: new Float32Array(n), y: new Float32Array(n), bin: new Uint8Array(n), desc: new Int32Array(n * WORDS) };
    if (n) new Uint8Array(out.desc.buffer).set(desc.data);
    for (let i = 0; i < n; i++) {
      const k = kept.get(i);
      out.x[i] = k.pt.x;
      out.y[i] = k.pt.y;
      out.bin[i] = Math.floor((((k.angle % 360) + 360) % 360) / (360 / BINS)) % BINS;
    }
    for (const m of [orb, none, found, kept, desc]) m.delete();
    return out;
  }

  function resized(cv, src, factor) {
    const out = new cv.Mat();
    cv.resize(src, out, new cv.Size(Math.round(src.cols * factor), Math.round(src.rows * factor)), 0, 0, cv.INTER_AREA);
    return out;
  }

  // ---- Index file: features of the whole map at each size, sorted by level then direction.
  // Positions are quarter pixels of the largest picture.
  function buildIndex(cv, map, { cell = 64, perCell = 5, smallest = 450 } = {}) {
    const levels = [];
    for (let ratio = 1; map.cols / ratio >= smallest; ratio *= STEP) {
      const img = ratio === 1 ? map : resized(cv, map, 1 / ratio);
      const f = detect(cv, img, { cell, perCell, max: 400000 });
      if (img !== map) img.delete();
      const order = Array.from({ length: f.n }, (_, i) => i).sort((a, b) => f.bin[a] - f.bin[b]);
      levels.push({ ratio, f, order });
    }
    const total = levels.reduce((n, l) => n + l.f.n, 0);
    const head = new Uint32Array(2 + levels.length * BINS + 1);
    head[0] = levels.length;
    head[1] = total;
    const pos = new Uint16Array(total * 2);
    const desc = new Int32Array(total * WORDS);
    let at = 0;
    levels.forEach(({ ratio, f, order }, l) => {
      let k = 0;
      for (let b = 0; b < BINS; b++) {
        head[2 + l * BINS + b] = at;
        for (; k < order.length && f.bin[order[k]] === b; k++, at++) {
          const i = order[k];
          pos[at * 2] = Math.round(f.x[i] * ratio * 4);
          pos[at * 2 + 1] = Math.round(f.y[i] * ratio * 4);
          desc.set(f.desc.subarray(i * WORDS, (i + 1) * WORDS), at * WORDS);
        }
      }
    });
    head[2 + levels.length * BINS] = at;
    const out = new Uint8Array(head.byteLength + pos.byteLength + desc.byteLength);
    out.set(new Uint8Array(head.buffer), 0);
    out.set(new Uint8Array(pos.buffer), head.byteLength);
    out.set(new Uint8Array(desc.buffer), head.byteLength + pos.byteLength);
    return out;
  }

  function readIndex(bytes) {
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const [levels, total] = new Uint32Array(buf, 0, 2);
    const starts = new Uint32Array(buf, 8, levels * BINS + 1);
    const posAt = 8 + starts.byteLength;
    return {
      levels, total, starts,
      pos: new Uint16Array(buf, posAt, total * 2),
      desc: new Int32Array(buf, posAt + total * 4, total * WORDS),
    };
  }

  // Compares frame features with the index. With a guess, looks only near where each should be.
  function match(index, frame, guess) {
    const out = [];
    for (const part of frame) {
      const { f, factor } = part; // the frame was shrunk by this factor before detecting
      let from = 0;
      let to = index.levels - 1;
      let near = Infinity;
      if (guess) {
        // Level whose size is closest to what this picture shows.
        const l = Math.log(1 / (guess.scale * factor)) / Math.log(STEP);
        from = Math.max(0, Math.round(l) - 1);
        to = Math.min(to, Math.round(l) + 1);
        if (from > to) continue;
        near = (guess.slack / guess.scale) * 4;
      }
      for (let i = 0; i < f.n; i++) {
        const sx = f.x[i] / factor;
        const sy = f.y[i] / factor;
        const gx = guess ? ((sx - guess.x) / guess.scale) * 4 : 0;
        const gy = guess ? ((sy - guess.y) / guess.scale) * 4 : 0;
        for (let l = from; l <= to; l++) {
          let d1 = guess ? 72 : 60;
          let d2 = 256;
          let hit = -1;
          for (let db = -1; db <= 1; db++) {
            const b = l * BINS + ((f.bin[i] + db + BINS) % BINS);
            for (let j = index.starts[b]; j < index.starts[b + 1]; j++) {
              if (guess && (Math.abs(index.pos[j * 2] - gx) > near || Math.abs(index.pos[j * 2 + 1] - gy) > near)) continue;
              const d = distance(f.desc, i * WORDS, index.desc, j * WORDS, d2);
              if (d < d1) { d2 = d1; d1 = d; hit = j; } else if (d < d2) d2 = d;
            }
          }
          if (hit >= 0 && d1 < 0.9 * d2) {
            out.push({ sx, sy, mx: index.pos[hit * 2] / 4, my: index.pos[hit * 2 + 1] / 4, scale: 1 / (Math.pow(STEP, l) * factor), tol: 2.5 / factor });
          }
        }
      }
    }
    return out;
  }

  // Finds the view that most matches agree on. Each match already implies a rough size and so a position.
  function solve(matches, { minAgree }) {
    let top = null;
    const n = matches.length;
    const agree = (v) => {
      let c = 0;
      for (const m of matches) {
        const r = m.scale / v.scale;
        if (r > 0.75 && r < 1.34 && Math.abs(m.mx * v.scale + v.x - m.sx) < m.tol && Math.abs(m.my * v.scale + v.y - m.sy) < m.tol) c++;
      }
      return c;
    };
    // Every pair for small sets, otherwise a repeatable sample.
    let seed = 12345;
    const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const all = (n * (n - 1)) / 2 <= 6000;
    const tries = all ? n * n : 6000;
    for (let t = 0; t < tries; t++) {
      const i = all ? Math.floor(t / n) : rand();
      const j = all ? t % n : rand();
      if (j === i || (all && j < i)) continue;
      const a = matches[i];
      const b = matches[j];
      const mdx = b.mx - a.mx;
      const mdy = b.my - a.my;
      const sdx = b.sx - a.sx;
      const sdy = b.sy - a.sy;
      const sd = Math.hypot(sdx, sdy);
      const md = Math.hypot(mdx, mdy);
      if (sd < 40 || md < 1) continue;
      const scale = sd / md;
      const r = scale / a.scale;
      if (r < 0.75 || r > 1.34 || Math.hypot(sdx - mdx * scale, sdy - mdy * scale) > 6) continue;
      const v = { scale, x: (a.sx + b.sx - (a.mx + b.mx) * scale) / 2, y: (a.sy + b.sy - (a.my + b.my) * scale) / 2 };
      const c = agree(v);
      if (!top || c > top.agree) top = { ...v, agree: c };
    }
    if (!top || top.agree < minAgree) return null;

    // Least squares over the agreeing matches, twice so the set can settle.
    for (let pass = 0; pass < 2; pass++) {
      const inl = matches.filter((m) => Math.abs(m.mx * top.scale + top.x - m.sx) < m.tol && Math.abs(m.my * top.scale + top.y - m.sy) < m.tol);
      const k = inl.length;
      if (k < minAgree) return null;
      const mean = (key) => inl.reduce((s, m) => s + m[key], 0) / k;
      const [mx, my, sx, sy] = [mean('mx'), mean('my'), mean('sx'), mean('sy')];
      let num = 0;
      let den = 0;
      for (const m of inl) {
        num += (m.mx - mx) * (m.sx - sx) + (m.my - my) * (m.sy - sy);
        den += (m.mx - mx) ** 2 + (m.my - my) ** 2;
      }
      const scale = num / den;
      top = { scale, x: sx - mx * scale, y: sy - my * scale, agree: k };
    }
    return top;
  }

  function features(cv, grey, { perCell, max, half }) {
    const parts = [{ f: detect(cv, grey, { cell: 48, perCell, max }), factor: 1 }];
    if (half) {
      const small = resized(cv, grey, 0.5);
      parts.push({ f: detect(cv, small, { cell: 32, perCell, max }), factor: 0.5 });
      small.delete();
    }
    return parts;
  }

  // Where is this frame, with no idea beforehand?
  // crowded: hundreds of icons may cover the map. They stand out more than the map does, so look at more features and ask for
  // more agreement in return. That takes about twice as long.
  const find = (cv, index, grey, crowded = false) =>
    solve(match(index, features(cv, grey, { perCell: crowded ? 8 : 4, max: crowded ? 6000 : 2500, half: true }), null), { minAgree: crowded ? 16 : 10 });

  // Where is it now, given roughly where it was? Much cheaper, so markers keep up with dragging.
  // When zoomed in past the largest picture we have, the frame is halved to match its detail.
  function follow(cv, index, grey, last, slack = 60, crowded = false) {
    const f = features(cv, grey, { perCell: crowded ? 14 : 2, max: crowded ? 12000 : 1200, half: last.scale > 0.8 });
    return solve(match(index, f, { ...last, slack }), { minAgree: crowded ? 25 : 10 });
  }

  return { STEP, buildIndex, readIndex, find, follow, features, match, solve };
});
