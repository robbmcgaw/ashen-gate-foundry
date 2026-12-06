/**
 * Auto Walls: finds wall lines in a battlemap image. Pure functions (no Foundry, no DOM), so the whole pipeline is
 * tested in Node with synthetic images.
 *
 * Input: RGBA pixels already scaled so one grid square is about `gridPx` pixels across.
 * Output: polylines in image space, where pixel i covers [i, i + 1) and its centre is i + 0.5.
 *
 * Two methods:
 *  - outline: splits the map into floor and not-floor by brightness, cleans it, and traces the edge of the floor
 *    (marching squares). Best for rooms on a dark or plain background.
 *  - lines: keeps the drawn wall strokes, thins them to their centre line (Zhang-Suen) and follows it. Best for
 *    maps where walls are drawn as dark (or light) lines over the floor.
 * Both straighten the result with Douglas-Peucker. Snapping, doors and Foundry wall data are in walls.mjs.
 */

export const MODES = Object.freeze(['outline', 'lines']);
export const TONES = Object.freeze(['auto', 'dark', 'light']);
export const SNAPS = Object.freeze(['off', 'quarter', 'half', 'whole']);

/** Defaults and limits of every option. Sliders read their ranges from here. */
export const OPTION_LIMITS = Object.freeze({
  sensitivity: {min: -50, max: 50, step: 1, value: 0},
  detail: {min: 8, max: 40, step: 1, value: 16},
  smoothing: {min: 0, max: 4, step: 1, value: 1},
  speck: {min: 0, max: 4, step: 0.05, value: 0.25},
  minLength: {min: 0, max: 4, step: 0.05, value: 0.5},
  straighten: {min: 0, max: 1, step: 0.01, value: 0.15},
});

export const DEFAULT_OPTIONS = Object.freeze({
  mode: 'outline', tone: 'auto', snap: 'half', doors: true, skipExisting: true,
  ...Object.fromEntries(Object.entries(OPTION_LIMITS).map(([k, v]) => [k, v.value])),
});

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Any stored or typed options to a complete, valid set. Unknown keys are dropped; bad values fall back to the default. */
export function sanitizeOptions(raw = {}) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const out = {
    mode: MODES.includes(o.mode) ? o.mode : DEFAULT_OPTIONS.mode,
    tone: TONES.includes(o.tone) ? o.tone : DEFAULT_OPTIONS.tone,
    snap: SNAPS.includes(o.snap) ? o.snap : DEFAULT_OPTIONS.snap,
    doors: typeof o.doors === 'boolean' ? o.doors : DEFAULT_OPTIONS.doors,
    skipExisting: typeof o.skipExisting === 'boolean' ? o.skipExisting : DEFAULT_OPTIONS.skipExisting,
  };
  for (const [k, lim] of Object.entries(OPTION_LIMITS)) {
    const n = Number(o[k]);
    out[k] = Number.isFinite(n) && o[k] !== '' && o[k] !== null ? clamp(n, lim.min, lim.max) : lim.value;
  }
  return out;
}

// ---------- pixels ----------

/** Brightness 0..255 per pixel. Transparent pixels count as black (empty space). */
export function luminance(rgba, width, height) {
  const n = width * height, out = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const a = rgba[p + 3] / 255;
    out[i] = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) * a;
  }
  return out;
}

/** Separable box blur with radius r (0 = copy). Edges are clamped. */
export function boxBlur(src, width, height, r) {
  if (!r) return Float32Array.from(src);
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), size = 2 * r + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[row + clamp(k, 0, width - 1)];
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum / size;
      sum += src[row + clamp(x + r + 1, 0, width - 1)] - src[row + clamp(x - r, 0, width - 1)];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += tmp[clamp(k, 0, height - 1) * width + x];
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / size;
      sum += tmp[clamp(y + r + 1, 0, height - 1) * width + x] - tmp[clamp(y - r, 0, height - 1) * width + x];
    }
  }
  return out;
}

/** Otsu's threshold over 0..255: the cut that best separates the two brightness groups. */
export function otsuThreshold(values) {
  const hist = new Float64Array(256);
  for (const v of values) hist[clamp(Math.round(v), 0, 255)]++;
  const total = values.length;
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * hist[i];
  let sumB = 0, wB = 0, best = -1, cut = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sumAll - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; cut = t; }
  }
  return cut + 0.5;
}

/** Share (0..1) of the pixels on the image's outer edge that are brighter than the threshold. */
export function borderBrightShare(gray, width, height, threshold) {
  let bright = 0, n = 0;
  const look = i => { n++; if (gray[i] > threshold) bright++; };
  for (let x = 0; x < width; x++) { look(x); if (height > 1) look((height - 1) * width + x); }
  for (let y = 1; y < height - 1; y++) { look(y * width); if (width > 1) look(y * width + width - 1); }
  return n ? bright / n : 0;
}

/** Square erosion (r > 0): a pixel stays 1 only if every pixel within r of it (a square) is 1. */
export function erode(mask, width, height, r) {
  const mean = boxBlur(mask, width, height, r), out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) out[i] = mask[i] && mean[i] > 0.999 ? 1 : 0;
  return out;
}

/** Square dilation (r > 0): a pixel becomes 1 if any pixel within r of it is 1. */
export function dilate(mask, width, height, r) {
  const mean = boxBlur(mask, width, height, r), out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) out[i] = mean[i] > 0.001 ? 1 : 0;
  return out;
}

/** Share of a mask's pixels that survive an erosion of radius r (thin strokes score low, big areas high). */
export function survival(mask, width, height, r) {
  let before = 0, after = 0;
  const e = erode(mask, width, height, r);
  for (let i = 0; i < mask.length; i++) { before += mask[i]; after += e[i]; }
  return before ? after / before : 1;
}

/**
 * Which side of the threshold is wall. outline: auto = the tone that covers most of the map's outer edge (the space around
 * the rooms). lines: auto = the tone whose shapes are thinner (fewer pixels survive shrinking them a little).
 */
export function wallsAreDark({mode, tone, gray, width, height, threshold, gridPx = 16}) {
  if (tone === 'dark') return true;
  if (tone === 'light') return false;
  if (mode === 'outline') return borderBrightShare(gray, width, height, threshold) < 0.5;
  const dark = wallMask(gray, threshold, true), light = new Uint8Array(dark.length);
  for (let i = 0; i < dark.length; i++) light[i] = dark[i] ? 0 : 1;
  const r = Math.max(1, Math.round(0.15 * gridPx));
  return survival(dark, width, height, r) <= survival(light, width, height, r);
}

/** Keeps only the thin parts of a mask: whatever is thicker than about 2r across (solid areas, the void round the map) goes. */
export function thinParts(mask, width, height, r) {
  const open = dilate(erode(mask, width, height, r), width, height, r), out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) out[i] = mask[i] && !open[i] ? 1 : 0;
  return out;
}

/** 1 where the pixel is wall (or empty space), 0 where it is floor. Sensitivity moves the cut towards finding more wall. */
export function wallMask(gray, threshold, dark) {
  const m = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) m[i] = (dark ? gray[i] <= threshold : gray[i] > threshold) ? 1 : 0;
  return m;
}

/** Flips every 4-connected group of `value` pixels smaller than minArea to the other value. Returns how many groups. */
export function removeSmallRegions(mask, width, height, value, minArea) {
  if (minArea <= 1) return 0;
  const seen = new Uint8Array(mask.length), stack = new Int32Array(mask.length), members = [];
  let removed = 0;
  for (let s = 0; s < mask.length; s++) {
    if (seen[s] || mask[s] !== value) continue;
    let top = 0; stack[top++] = s; seen[s] = 1; members.length = 0;
    while (top) {
      const i = stack[--top]; members.push(i);
      const x = i % width;
      const ns = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i >= width ? i - width : -1, i + width < mask.length ? i + width : -1];
      for (const j of ns) if (j >= 0 && !seen[j] && mask[j] === value) { seen[j] = 1; stack[top++] = j; }
    }
    if (members.length < minArea) { removed++; for (const i of members) mask[i] = value ? 0 : 1; }
  }
  return removed;
}

// ---------- outline: marching squares ----------

// Edge pairs per case (corner bits tl 8, tr 4, br 2, bl 1; 1 = floor). Saddles 5 and 10 join the floor across the centre.
const T = 0, R = 1, B = 2, L = 3;
const CASES = [[], [[L, B]], [[B, R]], [[L, R]], [[T, R]], [[L, T], [B, R]], [[T, B]], [[L, T]],
  [[L, T]], [[T, B]], [[T, R], [L, B]], [[T, R]], [[L, R]], [[B, R]], [[L, B]], []];

/**
 * Closed loops around every floor region, as point lists in image space. The map's outside counts as not-floor, so loops
 * close along the edge of the image (those edge runs are dropped later by dropBorderRuns).
 */
export function traceOutlines(floor, width, height) {
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height) ? 0 : floor[y * width + x];
  // Points are edge midpoints in sample space (sample x sits at image x + 0.5); keys are doubled integer coords.
  const W2 = 2 * (width + 2) + 4;
  const key = (x2, y2) => (y2 + 2) * W2 + (x2 + 2);
  const adj = new Map();
  const segs = [];
  const add = (k, s) => { const a = adj.get(k); if (a) a.push(s); else adj.set(k, [s]); };
  const edgePoint = (cx, cy, e) => e === T ? [2 * cx + 1, 2 * cy] : e === R ? [2 * cx + 2, 2 * cy + 1] : e === B ? [2 * cx + 1, 2 * cy + 2] : [2 * cx, 2 * cy + 1];
  for (let cy = -1; cy < height; cy++) {
    for (let cx = -1; cx < width; cx++) {
      const c = (at(cx, cy) << 3) | (at(cx + 1, cy) << 2) | (at(cx + 1, cy + 1) << 1) | at(cx, cy + 1);
      for (const [e1, e2] of CASES[c]) {
        const p = edgePoint(cx, cy, e1), q = edgePoint(cx, cy, e2), s = segs.length;
        segs.push([key(...p), key(...q), p, q]);
        add(segs[s][0], s); add(segs[s][1], s);
      }
    }
  }
  const used = new Uint8Array(segs.length), loops = [];
  const toImage = ([x2, y2]) => [x2 / 2 + 0.5, y2 / 2 + 0.5];
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (used[s0]) continue;
    used[s0] = 1;
    const pts = [toImage(segs[s0][2])];
    let k = segs[s0][1], p = segs[s0][3];
    while (true) {
      pts.push(toImage(p));
      const next = (adj.get(k) ?? []).find(s => !used[s]);
      if (next === undefined) break;
      used[next] = 1;
      const [a, b, pa, pb] = segs[next];
      if (a === k) { k = b; p = pb; } else { k = a; p = pa; }
    }
    if (pts.length > 2) loops.push({points: pts, closed: true});
  }
  return loops;
}

// ---------- lines: thinning and tracing ----------

/** Zhang-Suen thinning, in place on a 0/1 mask. Returns the mask. */
export function thin(mask, width, height) {
  const get = (x, y) => (x < 0 || y < 0 || x >= width || y >= height) ? 0 : mask[y * width + x];
  let changed = true;
  const del = [];
  while (changed) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (!mask[y * width + x]) continue;
          const p2 = get(x, y - 1), p3 = get(x + 1, y - 1), p4 = get(x + 1, y), p5 = get(x + 1, y + 1);
          const p6 = get(x, y + 1), p7 = get(x - 1, y + 1), p8 = get(x - 1, y), p9 = get(x - 1, y - 1);
          const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (b < 2 || b > 6) continue;
          const seq = [p2, p3, p4, p5, p6, p7, p8, p9, p2];
          let a = 0;
          for (let i = 0; i < 8; i++) if (!seq[i] && seq[i + 1]) a++;
          if (a !== 1) continue;
          if (pass === 0 ? (p2 * p4 * p6 || p4 * p6 * p8) : (p2 * p4 * p8 || p2 * p6 * p8)) continue;
          del.push(y * width + x);
        }
      }
      if (del.length) { changed = true; for (const i of del) mask[i] = 0; }
    }
  }
  return mask;
}

/**
 * Neighbours on a thinned mask: the four sides always; a corner only when neither side next to it is set (so an L of three
 * pixels is a path, not a triangle).
 */
export function skeletonNeighbours(mask, width, height, i) {
  const x = i % width, y = (i - x) / width, out = [];
  const on = (xx, yy) => xx >= 0 && yy >= 0 && xx < width && yy < height && mask[yy * width + xx] === 1;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (on(x + dx, y + dy)) out.push((y + dy) * width + x + dx);
  for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    if (on(x + dx, y + dy) && !on(x + dx, y) && !on(x, y + dy)) out.push((y + dy) * width + x + dx);
  }
  return out;
}

/**
 * Follows a thinned mask into polylines between ends and junctions (plus any closed rings). Each polyline notes how many
 * of its ends are free (not at a junction), so short spurs can be dropped without cutting real walls.
 */
export function traceSkeleton(mask, width, height) {
  const nb = new Map();
  for (let i = 0; i < mask.length; i++) if (mask[i] === 1) nb.set(i, skeletonNeighbours(mask, width, height, i));
  const isNode = i => nb.get(i).length !== 2;
  const edgeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;
  const usedEdge = new Set();
  const pt = i => { const x = i % width; return [x + 0.5, (i - x) / width + 0.5]; };
  const lines = [];
  const walk = (start, first) => {
    const path = [start];
    let prev = start, cur = first;
    usedEdge.add(edgeKey(prev, cur));
    while (true) {
      path.push(cur);
      if (isNode(cur) || cur === start) break;
      const next = nb.get(cur).find(j => j !== prev && !usedEdge.has(edgeKey(cur, j)));
      if (next === undefined) break;
      usedEdge.add(edgeKey(cur, next));
      prev = cur; cur = next;
    }
    return path;
  };
  for (const [i, ns] of nb) {
    if (!isNode(i)) continue;
    if (!ns.length) continue; // a single dot: never a wall
    for (const j of ns) {
      if (usedEdge.has(edgeKey(i, j))) continue;
      const path = walk(i, j);
      const freeEnds = (nb.get(path[0]).length === 1 ? 1 : 0) + (nb.get(path[path.length - 1]).length === 1 ? 1 : 0);
      lines.push({points: path.map(pt), closed: false, freeEnds});
    }
  }
  // Rings with no junction at all.
  for (const [i, ns] of nb) {
    if (isNode(i) || usedEdge.has(edgeKey(i, ns[0]))) continue;
    const path = walk(i, ns[0]);
    lines.push({points: path.map(pt), closed: path[path.length - 1] === i, freeEnds: 0});
  }
  return lines;
}

// ---------- straightening ----------

function pointLineDistance(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
  if (!len2) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1);
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Douglas-Peucker on an open polyline (iterative, so long outlines never overflow the stack). */
export function simplifyOpen(points, epsilon) {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let best = -1, at = -1;
    for (let i = s + 1; i < e; i++) {
      const d = pointLineDistance(points[i], points[s], points[e]);
      if (d > best) { best = d; at = i; }
    }
    if (best > epsilon) { keep[at] = 1; stack.push([s, at], [at, e]); }
  }
  return points.filter((_, i) => keep[i]);
}

/** Douglas-Peucker on a closed ring: split at the first point and the point farthest from it. Returns the ring closed (last = first). */
export function simplifyClosed(points, epsilon) {
  let ring = points.slice();
  const [fx, fy] = ring[0], [lx, ly] = ring[ring.length - 1];
  if (fx === lx && fy === ly) ring.pop();
  if (ring.length < 4) return [...ring, ring[0]];
  let far = 1, best = -1;
  for (let i = 1; i < ring.length; i++) {
    const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]);
    if (d > best) { best = d; far = i; }
  }
  const a = simplifyOpen(ring.slice(0, far + 1), epsilon);
  const b = simplifyOpen([...ring.slice(far), ring[0]], epsilon);
  return [...a, ...b.slice(1)];
}

/** Path length of a polyline. */
export const polylineLength = pts => pts.reduce((sum, p, i) => i ? sum + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);

/** Drops the stretches of an outline that run along the image's own edge (the map border is not a wall). Returns open pieces. */
export function dropBorderRuns(points, width, height, tol = 1) {
  // Both ends within tol of the same image edge (marching squares cuts the image corners by half a pixel).
  const onEdge = (p, q) => (p[0] <= tol && q[0] <= tol) || (p[0] >= width - tol && q[0] >= width - tol) || (p[1] <= tol && q[1] <= tol) || (p[1] >= height - tol && q[1] >= height - tol);
  const pieces = [];
  let cur = [points[0]];
  for (let i = 1; i < points.length; i++) {
    if (onEdge(points[i - 1], points[i])) {
      if (cur.length > 1) pieces.push(cur);
      cur = [points[i]];
    } else cur.push(points[i]);
  }
  if (cur.length > 1) pieces.push(cur);
  // A closed ring cut once: join its last piece to its first so the wall stays one run.
  if (pieces.length > 1) {
    const first = pieces[0], last = pieces[pieces.length - 1];
    const lp = last[last.length - 1], fp = first[0];
    if (lp[0] === fp[0] && lp[1] === fp[1]) { pieces[0] = [...last, ...first.slice(1)]; pieces.pop(); }
  }
  return pieces;
}

// ---------- the pipeline ----------

/**
 * Finds walls in one image. `gridPx` is how many pixels one grid square spans in this image.
 * Returns {polylines: [{points, closed, freeEnds}], threshold, dark, width, height, gridPx} in image space.
 */
export function detectWalls({rgba, width, height, gridPx, options}) {
  const o = sanitizeOptions(options);
  const g = Math.max(1, Number(gridPx) || 1);
  const gray = boxBlur(luminance(rgba, width, height), width, height, o.smoothing);
  const auto = otsuThreshold(gray);
  const dark = wallsAreDark({mode: o.mode, tone: o.tone, gray, width, height, threshold: auto, gridPx: g});
  // Sensitivity: +50 moves the cut 64 brightness steps towards finding more wall.
  const threshold = clamp(auto + (dark ? 1 : -1) * o.sensitivity * 1.28, 0, 255);
  let mask = wallMask(gray, threshold, dark);
  const speckArea = o.speck * g * g;
  const epsilon = Math.max(0.75, o.straighten * g);
  const polylines = [];
  if (o.mode === 'outline') {
    removeSmallRegions(mask, width, height, 1, speckArea); // wall specks inside rooms (pillars smaller than the speck size, dirt)
    removeSmallRegions(mask, width, height, 0, speckArea); // floor specks outside rooms
    const floor = new Uint8Array(mask.length);
    for (let i = 0; i < mask.length; i++) floor[i] = mask[i] ? 0 : 1;
    for (const loop of traceOutlines(floor, width, height)) {
      const simple = simplifyClosed(loop.points, epsilon);
      for (const piece of dropBorderRuns(simple, width, height)) {
        const closed = piece.length > 2 && piece[0][0] === piece[piece.length - 1][0] && piece[0][1] === piece[piece.length - 1][1];
        polylines.push({points: piece, closed, freeEnds: closed ? 0 : 2});
      }
    }
  } else {
    // Strokes only: solid areas more than about two thirds of a square across are not drawn walls.
    mask = thinParts(mask, width, height, Math.max(1, Math.round(0.33 * g)));
    removeSmallRegions(mask, width, height, 1, speckArea);
    thin(mask, width, height);
    for (const line of traceSkeleton(mask, width, height)) {
      const points = line.closed ? simplifyClosed(line.points, epsilon) : simplifyOpen(line.points, epsilon);
      polylines.push({...line, points});
    }
  }
  return {polylines, threshold, dark, width, height, gridPx: g};
}
