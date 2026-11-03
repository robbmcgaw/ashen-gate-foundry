/** Square-grid maths with no Foundry dependency. Cells are {i, j} (row, column), as Foundry's grid offsets. */
export const key = c => `${c.i},${c.j}`;
export const footprint = (c, w = 1, h = 1) => { const out = []; for (let di = 0; di < h; di++) for (let dj = 0; dj < w; dj++) out.push({i: c.i + di, j: c.j + dj}); return out; };

/** Whole cells between two footprints (adjacent = 1), Chebyshev. */
export function gapCells(a, b) {
  const aw = a.w ?? 1, ah = a.h ?? 1, bw = b.w ?? 1, bh = b.h ?? 1;
  const di = Math.max(0, a.cell.i - (b.cell.i + bh - 1), b.cell.i - (a.cell.i + ah - 1));
  const dj = Math.max(0, a.cell.j - (b.cell.j + bw - 1), b.cell.j - (a.cell.j + aw - 1));
  return Math.max(di, dj);
}
export const gapFt = (a, b, cellFt = 5) => gapCells(a, b) * cellFt;

const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

/**
 * Cells a creature can reach within maxFt. Every step, diagonal included, costs one cell (cellFt).
 * env: {inBounds(cell), blocked(fromCell, toCell), blockedBy(cell) -> 'wall'|'enemy'|'ally'|null}.
 * Enemies block; allies can be passed through but not stopped on. Returns Map key -> {cell, cost, prev}.
 */
export function reachable(start, {w = 1, h = 1, maxFt, cellFt = 5}, env) {
  const best = new Map([[key(start), {cell: start, cost: 0, prev: null}]]);
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head], cost = best.get(key(cur)).cost + cellFt;
    if (cost > maxFt) continue;
    for (const [di, dj] of DIRS) {
      const next = {i: cur.i + di, j: cur.j + dj};
      if (best.has(key(next))) continue;
      const cells = footprint(next, w, h);
      if (!cells.every(c => env.inBounds(c)) || env.blocked(cur, next)) continue;
      if (cells.some(c => env.blockedBy(c) === 'enemy')) continue;
      best.set(key(next), {cell: next, cost, prev: key(cur)});
      queue.push(next);
    }
  }
  // Cells with an ally in the footprint can be passed through but not ended on.
  for (const [k, v] of [...best]) if (v.prev && footprint(v.cell, w, h).some(c => env.blockedBy(c) === 'ally')) best.set(k, {...v, passOnly: true});
  return best;
}

/** Cell path (start excluded) to a reached cell. */
export function pathTo(map, cell) {
  const path = [];
  let node = map.get(key(cell));
  while (node?.prev) { path.unshift(node.cell); node = map.get(node.prev); }
  return path;
}

/** A simple open grid for tests and fallbacks: cols x rows, walls as "i,j>i,j" strings, vWalls as columns j that cannot be crossed between j and j+1, occupied as Map key -> side. */
export function openGrid({rows = 20, cols = 20, cellFt = 5, walls = new Set(), vWalls = new Set()} = {}) {
  const cut = (a, b) => walls.has(`${key(a)}>${key(b)}`) || walls.has(`${key(b)}>${key(a)}`) || [...vWalls].some(j => Math.min(a.j, b.j) <= j && Math.max(a.j, b.j) > j);
  return {cellFt, inBounds: c => c.i >= 0 && c.j >= 0 && c.i < rows && c.j < cols, blocked: cut, sees: (a, b) => !cut(a, b)};
}
