import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectWalls, sanitizeOptions, DEFAULT_OPTIONS, otsuThreshold, simplifyOpen, simplifyClosed, traceOutlines, thin, traceSkeleton, removeSmallRegions, dropBorderRuns, luminance} from '../scripts/detect.mjs';
import {buildWalls} from '../scripts/walls.mjs';

/** Grey image from fn(x, y) -> 0..255. */
export function image(w, h, fn) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = fn(x, y), i = (y * w + x) * 4; a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = 255; }
  return a;
}
const W = 240, H = 140;
// Two rooms joined by a corridor one square (20 px) wide, light floor with a little texture on a dark background.
const rooms = image(W, H, (x, y) => {
  const a = x >= 20 && x < 100 && y >= 20 && y < 120, b = x >= 140 && x < 220 && y >= 20 && y < 120, c = x >= 100 && x < 140 && y >= 60 && y < 80;
  return a || b || c ? 215 + ((x * 7 + y * 3) % 25) : 15 + ((x * 5) % 15);
});
// One room drawn as 4 px black lines on a light floor, with a one-square gap in the right wall (y 60..80).
const drawn = image(W, H, (x, y) => {
  const hLine = (y >= 18 && y < 22 || y >= 118 && y < 122) && x >= 18 && x < 222;
  const vLine = (x >= 18 && x < 22 || x >= 218 && x < 222) && y >= 18 && y < 122 && !(x >= 218 && y >= 60 && y < 80);
  return hLine || vLine ? 10 : 230;
});
const place = {placement: {x: 0, y: 0, scale: 5}, grid: {size: 100, origin: [0, 0]}};

test('sanitizeOptions fills defaults, clamps numbers and drops unknown values', () => {
  assert.deepEqual(sanitizeOptions(), DEFAULT_OPTIONS);
  const o = sanitizeOptions({mode: 'lines', tone: 'nope', sensitivity: 900, detail: '12', doors: 'yes', extra: 1});
  assert.equal(o.mode, 'lines');
  assert.equal(o.tone, 'auto');
  assert.equal(o.sensitivity, 50);
  assert.equal(o.detail, 12);
  assert.equal(o.doors, true);
  assert.ok(!('extra' in o));
});

test('otsuThreshold splits two brightness groups', () => {
  const t = otsuThreshold(Float32Array.from([10, 12, 14, 200, 210, 220]));
  assert.ok(t > 14 && t < 200, `threshold ${t}`);
});

test('transparent pixels count as dark', () => {
  const g = luminance(Uint8ClampedArray.from([255, 255, 255, 0, 255, 255, 255, 255]), 2, 1);
  assert.equal(g[0], 0);
  assert.ok(g[1] > 250);
});

test('outline: two rooms and a corridor give one closed wall run with the corridor walled', () => {
  const r = detectWalls({rgba: rooms, width: W, height: H, gridPx: 20, options: {mode: 'outline'}});
  assert.equal(r.dark, true, 'walls/empty space read as the darker tone');
  assert.equal(r.polylines.length, 1);
  const xs = r.polylines[0].points.map(p => p[0]), ys = r.polylines[0].points.map(p => p[1]);
  assert.ok(Math.min(...xs) >= 19 && Math.min(...xs) <= 22);
  assert.ok(Math.max(...xs) >= 218 && Math.max(...xs) <= 221);
  assert.ok(Math.min(...ys) >= 19 && Math.max(...ys) <= 121);
});

test('outline: snapped walls sit on grid lines and the corridor mouths become doors', () => {
  const r = detectWalls({rgba: rooms, width: W, height: H, gridPx: 20, options: {mode: 'outline'}});
  const out = buildWalls(r.polylines, {...place, options: sanitizeOptions({snap: 'quarter'})});
  for (const w of out.walls) for (const v of [...w.a, ...w.b]) assert.equal(v % 25, 0, `${v} is on the quarter grid`);
  const doors = out.walls.filter(w => w.door).map(w => [w.a, w.b].sort((p, q) => p[1] - q[1]));
  assert.equal(out.doors, 2);
  assert.deepEqual(doors.map(d => d[0][0]).sort((a, b) => a - b), [500, 700]);
  for (const d of doors) { assert.equal(d[0][1], 300); assert.equal(d[1][1], 400); }
  // The left room's outer wall runs along x = 100 (image x 20 * 5) from y 100 to 600.
  assert.ok(out.walls.some(w => w.a[0] === 100 && w.b[0] === 100 && Math.abs(w.a[1] - w.b[1]) === 500));
});

test('outline: doors off gives no doors', () => {
  const r = detectWalls({rgba: rooms, width: W, height: H, gridPx: 20, options: {mode: 'outline'}});
  assert.equal(buildWalls(r.polylines, {...place, options: sanitizeOptions({doors: false})}).doors, 0);
});

test('outline: the map edge is not walled when floor runs off the image', () => {
  const open = image(100, 100, (x) => (x < 50 ? 220 : 20)); // floor on the left half, touching three image edges
  const r = detectWalls({rgba: open, width: 100, height: 100, gridPx: 20, options: {mode: 'outline', tone: 'dark'}});
  const pts = r.polylines.flatMap(p => p.points);
  assert.ok(pts.length >= 2);
  for (const [x] of pts) assert.ok(Math.abs(x - 50) <= 1, `only the x = 50 edge is a wall (got ${x})`);
});

test('outline: a plain image with no contrast finds no walls', () => {
  const flat = image(60, 60, () => 128);
  const r = detectWalls({rgba: flat, width: 60, height: 60, gridPx: 20, options: {mode: 'outline'}});
  assert.equal(buildWalls(r.polylines, {...place, options: sanitizeOptions()}).walls.length, 0);
});

test('lines: drawn walls are followed down the middle and the gap becomes a door', () => {
  const r = detectWalls({rgba: drawn, width: W, height: H, gridPx: 20, options: {mode: 'lines'}});
  assert.equal(r.dark, true);
  const out = buildWalls(r.polylines, {...place, options: sanitizeOptions({snap: 'whole'})});
  const walls = out.walls.filter(w => !w.door), doors = out.walls.filter(w => w.door);
  assert.equal(doors.length, 1);
  assert.deepEqual([doors[0].a, doors[0].b].map(p => p[0]), [1100, 1100]);
  // Top wall down the stroke's middle (image y 20 -> scene 100), from x 100 to 1100.
  assert.ok(walls.some(w => w.a[1] === 100 && w.b[1] === 100 && Math.abs(w.a[0] - w.b[0]) === 1000));
});

test('lines: specks smaller than the speck size are ignored', () => {
  const dots = image(100, 100, (x, y) => ((x % 30 < 3 && y % 30 < 3) ? 0 : 230));
  const r = detectWalls({rgba: dots, width: 100, height: 100, gridPx: 20, options: {mode: 'lines', speck: 0.25}});
  assert.equal(r.polylines.length, 0);
});

test('removeSmallRegions flips only groups under the size', () => {
  const m = Uint8Array.from([1, 0, 0, 0, 1, 1, 1, 0, 0]);
  assert.equal(removeSmallRegions(m, 3, 3, 1, 2), 2);
  assert.deepEqual([...m], [0, 0, 0, 0, 1, 1, 0, 0, 0]);
});

test('traceOutlines closes a ring round a single region', () => {
  const m = new Uint8Array(25); for (const i of [6, 7, 8, 11, 12, 13, 16, 17, 18]) m[i] = 1;
  const loops = traceOutlines(m, 5, 5);
  assert.equal(loops.length, 1);
  const p = loops[0].points;
  assert.deepEqual(p[0], p[p.length - 1]);
});

test('thin + traceSkeleton turn a thick bar into one straight run', () => {
  const w = 30, h = 9, m = new Uint8Array(w * h);
  for (let y = 3; y < 6; y++) for (let x = 2; x < 28; x++) m[y * w + x] = 1;
  thin(m, w, h);
  const lines = traceSkeleton(m, w, h);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].freeEnds, 2);
  const s = simplifyOpen(lines[0].points, 0.75);
  assert.equal(s.length, 2);
});

test('simplify keeps corners and drops points on straight runs', () => {
  assert.deepEqual(simplifyOpen([[0, 0], [5, 0.1], [10, 0], [10, 10]], 0.5), [[0, 0], [10, 0], [10, 10]]);
  const sq = simplifyClosed([[0, 0], [5, 0], [10, 0], [10, 5], [10, 10], [5, 10], [0, 10], [0, 5], [0, 0]], 0.5);
  assert.equal(sq.length, 5);
});

test('dropBorderRuns removes the image-edge stretch of an outline', () => {
  const pieces = dropBorderRuns([[0, 10], [0, 0], [50, 0], [50, 10], [0, 10]], 100, 100);
  // [0,10]->[0,0] runs along x = 0 and [0,0]->[50,0] along y = 0: both are the image edge.
  assert.deepEqual(pieces, [[[50, 0], [50, 10], [0, 10]]]);
});
