/**
 * Auto Walls: turns detected polylines (image space) into Foundry wall segments (scene space). Pure functions.
 *
 * Order: place on the scene -> drop short loose bits -> snap to the grid -> split into segments (merging straight runs,
 * dropping repeats) -> suggest doors in one-square gaps -> skip segments that existing walls already cover.
 */

export const SNAP_STEPS = Object.freeze({off: 0, quarter: 0.25, half: 0.5, whole: 1});

/** Image-space point to scene point. t: {x, y, scale, scaleY?}: scene pixels per image pixel (scaleY defaults to scale). */
export const placePoint = ([u, v], t) => [t.x + u * t.scale, t.y + v * (t.scaleY ?? t.scale)];

/** Snaps a scene point to the grid fraction (step in scene pixels, from the grid origin). step 0 leaves it alone (rounded to 0.1 px). */
export function snapPoint([x, y], {step = 0, origin = [0, 0]} = {}) {
  if (!step) return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  return [origin[0] + Math.round((x - origin[0]) / step) * step, origin[1] + Math.round((y - origin[1]) / step) * step];
}

const same = (p, q) => p[0] === q[0] && p[1] === q[1];
const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);

/** Collapses repeated points and straight-through points (exactly collinear after snapping). */
export function tidyPolyline(points) {
  const out = [];
  for (const p of points) if (!out.length || !same(out[out.length - 1], p)) out.push(p);
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
    if (Math.abs(cross) < 1e-6 && dot > 0) out.splice(i, 1);
  }
  return out;
}

/**
 * Makes nearly level and nearly upright runs exactly level/upright (within maxDeg), so both ends of a wall share one
 * coordinate and snap the same way. A run of such segments in a row takes their length-weighted mean; a corner takes its
 * y from the level run and its x from the upright one. Closed rings (last point = first) wrap around.
 */
export function squareUp(points, {closed = false, maxDeg = 5} = {}) {
  const pts = points.map(p => [p[0], p[1]]);
  const n = pts.length;
  if (n < 2) return pts;
  const tan = Math.tan(maxDeg * Math.PI / 180);
  const kinds = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = Math.abs(pts[i + 1][0] - pts[i][0]), dy = Math.abs(pts[i + 1][1] - pts[i][1]);
    kinds.push(dx + dy === 0 ? null : dy <= dx * tan ? 'h' : dx <= dy * tan ? 'v' : null);
  }
  const runs = [];
  for (let i = 0; i < kinds.length; i++) {
    if (!kinds[i]) continue;
    const last = runs[runs.length - 1];
    if (last && last.kind === kinds[i] && last.end === i - 1) last.end = i; else runs.push({kind: kinds[i], start: i, end: i});
  }
  if (closed && runs.length > 1) {
    const first = runs[0], last = runs[runs.length - 1];
    if (first.start === 0 && last.end === kinds.length - 1 && first.kind === last.kind) { first.wrap = last; runs.pop(); }
  }
  const vertex = i => (closed && i === n - 1 ? 0 : i);
  const segsOf = r => { const out = []; for (let i = r.start; i <= r.end; i++) out.push(i); if (r.wrap) for (let i = r.wrap.start; i <= r.wrap.end; i++) out.push(i); return out; };
  const base = points.map(p => [p[0], p[1]]);
  for (const r of runs) {
    const axis = r.kind === 'h' ? 1 : 0;
    let sum = 0, weight = 0;
    for (const i of segsOf(r)) { const l = len(base[i], base[i + 1]); sum += l * (base[i][axis] + base[i + 1][axis]) / 2; weight += l; }
    if (!weight) continue;
    const value = sum / weight;
    for (const i of segsOf(r)) { pts[vertex(i)][axis] = value; pts[vertex(i + 1)][axis] = value; }
  }
  if (closed) pts[n - 1] = [pts[0][0], pts[0][1]];
  return pts;
}

const segKey = (a, b) => {
  const [p, q] = (a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1])) ? [a, b] : [b, a];
  return `${p[0]},${p[1]},${q[0]},${q[1]}`;
};

/** Distance from point p to segment ab. */
export function distanceToSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  if (!l2) return len(p, a);
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** True when segments ab and cd cross at a point inside both (touching at an end does not count). */
export function segmentsCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

/**
 * Door suggestions: two wall ends (or corners) about one square apart, where the wall on each side runs straight on
 * along the gap and nothing already closes it. Pairs the closest first; each point takes one door at most.
 * segments: [{a, b}]. Returns [{a, b, door: true}].
 */
export function suggestDoors(segments, gridSize, {minSquares = 0.6, maxSquares = 1.6, maxAngleDeg = 20} = {}) {
  const dirs = new Map(); // point key -> {p, out: [unit vectors pointing along the wall away from the point]}
  const add = (p, q) => {
    const k = `${p[0]},${p[1]}`, l = len(p, q);
    if (!l) return;
    const e = dirs.get(k) ?? {p, out: []};
    e.out.push([(q[0] - p[0]) / l, (q[1] - p[1]) / l]);
    dirs.set(k, e);
  };
  for (const s of segments) { add(s.a, s.b); add(s.b, s.a); }
  const pts = [...dirs.values()];
  const cos = Math.cos(maxAngleDeg * Math.PI / 180), lo = minSquares * gridSize, hi = maxSquares * gridSize;
  const cands = [];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const A = pts[i], B = pts[j], d = len(A.p, B.p);
      if (d < lo || d > hi) continue;
      const u = [(B.p[0] - A.p[0]) / d, (B.p[1] - A.p[1]) / d];
      // The wall at A heads away from B along the gap's line, and the wall at B heads away from A.
      if (!A.out.some(v => -(v[0] * u[0] + v[1] * u[1]) >= cos)) continue;
      if (!B.out.some(v => v[0] * u[0] + v[1] * u[1] >= cos)) continue;
      cands.push({A, B, d});
    }
  }
  cands.sort((x, y) => x.d - y.d);
  const taken = new Set(), doors = [];
  for (const {A, B} of cands) {
    const ka = `${A.p[0]},${A.p[1]}`, kb = `${B.p[0]},${B.p[1]}`;
    if (taken.has(ka) || taken.has(kb)) continue;
    const mid = [(A.p[0] + B.p[0]) / 2, (A.p[1] + B.p[1]) / 2];
    // Already closed (a wall runs through the gap) or something crosses it: not a door.
    if (segments.some(s => distanceToSegment(mid, s.a, s.b) < 0.2 * gridSize)) continue;
    if (segments.some(s => segmentsCross(A.p, B.p, s.a, s.b))) continue;
    if (doors.some(s => segmentsCross(A.p, B.p, s.a, s.b) || distanceToSegment(mid, s.a, s.b) < 0.2 * gridSize)) continue;
    taken.add(ka); taken.add(kb);
    doors.push({a: A.p, b: B.p, door: true});
  }
  return doors;
}

/** True when an existing wall already covers segment ab (both ends and the middle lie on it, within tol). */
export function coveredBy(seg, existing, tol) {
  const mid = [(seg.a[0] + seg.b[0]) / 2, (seg.a[1] + seg.b[1]) / 2];
  return existing.some(w => [seg.a, seg.b, mid].every(p => distanceToSegment(p, w.a, w.b) <= tol));
}

/**
 * Detected polylines -> wall segments in scene space.
 * placement: {x, y, scale}; grid: {size, origin: [x, y]}; options: sanitized options (snap, minLength, doors, skipExisting);
 * existing: [{a, b}] walls already on the scene (scene space).
 * Returns {walls: [{a, b, door}], doors: n, skipped: n}.
 */
export function buildWalls(polylines, {placement, grid, options, existing = []}) {
  const size = Math.max(1, Number(grid?.size) || 100);
  const step = (SNAP_STEPS[options.snap] ?? 0) * size;
  const origin = grid?.origin ?? [0, 0];
  const minLen = (Number(options.minLength) || 0) * size;
  const seen = new Set(), segments = [];
  for (const line of polylines) {
    const closedRing = line.points.length > 2 && same(line.points[0], line.points[line.points.length - 1]);
    const placed = squareUp(line.points.map(p => placePoint(p, placement)), {closed: closedRing});
    // Loose bits shorter than the minimum go (spurs, stray strokes); runs joined at both ends and closed rings stay.
    if ((line.freeEnds ?? 0) > 0 && polylineLengthScene(placed) < minLen) continue;
    if (line.closed && polylineLengthScene(placed) < minLen) continue;
    const pts = tidyPolyline(placed.map(p => snapPoint(p, {step, origin})));
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (same(a, b)) continue;
      const k = segKey(a, b);
      if (seen.has(k)) continue;
      seen.add(k);
      segments.push({a, b, door: false});
    }
  }
  // A wall lying along a longer one (two rooms' outlines meeting, a corridor's end on a room's side) is dropped.
  const tight = 0.05 * size;
  const kept = segments.length > 4000 ? segments : segments.filter((s, i) => !segments.some((o, j) => j !== i && len(o.a, o.b) > len(s.a, s.b) + 1e-6 && coveredBy(s, [o], tight)));
  segments.length = 0; segments.push(...kept);
  const doors = options.doors ? suggestDoors(segments, size) : [];
  let all = [...segments, ...doors], skipped = 0;
  if (options.skipExisting && existing.length) {
    const tol = 0.2 * size;
    all = all.filter(s => { const c = coveredBy(s, existing, tol); if (c) skipped++; return !c; });
  }
  return {walls: all, doors: all.filter(s => s.door).length, skipped};
}

const polylineLengthScene = pts => pts.reduce((sum, p, i) => i ? sum + len(pts[i - 1], p) : 0, 0);

/**
 * Foundry Wall data for each segment. Every wall carries the module's flag with the batch id, so it can be undone or
 * removed later without touching hand-drawn walls. levelId: the viewed Level on a scene with more than one, else null.
 */
export function wallData(walls, {moduleId, batch, doorType = 1, levelId = null}) {
  return walls.map(w => {
    const d = {c: [w.a[0], w.a[1], w.b[0], w.b[1]], door: w.door ? doorType : 0, flags: {[moduleId]: {batch}}};
    if (levelId) d.levels = [levelId];
    return d;
  });
}
