/**
 * Area-of-effect geometry on a square grid, with no Foundry dependency. Cells are {i, j}; distances are measured between
 * cell centres in feet. The shape names are dnd5e's area target types. Shapes are approximations of what Foundry highlights:
 * sphere, radius and cylinder include cells whose centre is within the radius; a cube or square is a block of whole cells;
 * a cone is 53 degrees wide; a line includes cells whose centre is within half its width of the line.
 */
import {gapFt, key} from './grid.mjs';

export const AREA_SHAPES = Object.freeze(['sphere', 'radius', 'cylinder', 'cube', 'square', 'cone', 'line']);
const CONE_COS = Math.cos((53 / 2) * Math.PI / 180);
const EPS = 1e-6;

const pt = (cell, cellFt) => ({x: cell.j * cellFt, y: cell.i * cellFt});
/** Centre cell of a creature's footprint (may be fractional for large creatures). */
export const centre = c => ({i: c.cell.i + ((c.h ?? 1) - 1) / 2, j: c.cell.j + ((c.w ?? 1) - 1) / 2});

/**
 * Is `cell` inside the area? area: {shape, size, width, origin:'self'|'point'}; origin = the caster's centre; aim = the cell
 * the cone/line points at or the point the sphere/cube is centred on.
 */
export function covers(area, geo, cell) { return coverTest(area, geo)(cell.i, cell.j); }

/**
 * The same test as `covers` for one area and geometry, with the origin, aim and shape set-up done once: `(i, j) => boolean`.
 * Placement search tests many cells against one area, so this keeps that set-up (and its allocations) out of the loop.
 */
export function coverTest(area, {origin, aim, cellFt = 5}) {
  const size = area.size ?? 0;
  const ox = origin.j * cellFt, oy = origin.i * cellFt, ax = aim.j * cellFt, ay = aim.i * cellFt;
  switch (area.shape) {
    case 'sphere': case 'radius': case 'cylinder': {
      const cx = area.origin === 'self' ? ox : ax, cy = area.origin === 'self' ? oy : ay;
      return (i, j) => Math.hypot(j * cellFt - cx, i * cellFt - cy) <= size + EPS;
    }
    case 'cube': case 'square': {
      const n = Math.max(1, Math.round(size / cellFt));
      const range = (c, d) => (d === 0 ? [Math.round(c) - Math.floor((n - 1) / 2), Math.round(c) + Math.ceil((n - 1) / 2)] : d > 0 ? [Math.round(c) + 1, Math.round(c) + n] : [Math.round(c) - n, Math.round(c) - 1]);
      let i0, i1, j0, j1;
      if (area.origin === 'self') {
        const di = Math.sign(aim.i - origin.i), dj = Math.sign(aim.j - origin.j);
        [i0, i1] = range(origin.i, di); [j0, j1] = range(origin.j, dj);
      } else { [i0, i1] = range(aim.i, 0); [j0, j1] = range(aim.j, 0); }
      return (i, j) => i >= i0 && i <= i1 && j >= j0 && j <= j1;
    }
    case 'cone': {
      const dx = ax - ox, dy = ay - oy, dl = Math.hypot(dx, dy);
      if (!dl) return () => false;
      return (i, j) => {
        const vx = j * cellFt - ox, vy = i * cellFt - oy, vl = Math.hypot(vx, vy);
        if (!vl || vl > size + EPS) return false;
        return (dx * vx + dy * vy) / (dl * vl) >= CONE_COS - EPS;
      };
    }
    case 'line': {
      const dx = ax - ox, dy = ay - oy, dl = Math.hypot(dx, dy);
      if (!dl) return () => false;
      const half = (area.width || cellFt) / 2 + EPS;
      return (i, j) => {
        const vx = j * cellFt - ox, vy = i * cellFt - oy;
        const t = (dx * vx + dy * vy) / dl, perp = Math.abs(dx * vy - dy * vx) / dl;
        return t > EPS && t <= size + EPS && perp <= half;
      };
    }
    default: return () => false;
  }
}

/** Creatures (other than the caster) that have any footprint cell inside the area and a clear line from the aim point. */
export function creaturesIn(area, geo, creatures, me, sees = () => true) {
  const out = [], test = coverTest(area, geo), from = area.origin === 'self' ? geo.origin : geo.aim;
  for (const c of creatures) {
    if (c.id === me.id || c.state === 'dead' || c.state === 'fled') continue;
    const w = c.w ?? 1, h = c.h ?? 1;
    let hit = null;
    // The first covered cell of the footprint, rows then columns (the order `footprint` lists them in).
    scan: for (let di = 0; di < h; di++) for (let dj = 0; dj < w; dj++) if (test(c.cell.i + di, c.cell.j + dj)) { hit = {i: c.cell.i + di, j: c.cell.j + dj}; break scan; }
    if (hit && sees(from, hit)) out.push(c);
  }
  return out;
}

/**
 * Every useful placement of an area option for `me` standing at `at`. A placement is {aim, targets}. Cones, lines and
 * self-centred shapes point at each creature; sphere-like shapes with a range are centred on each creature in range.
 */
export function placements(me, opt, view, at = me.cell) {
  const area = opt.area, cellFt = view.cellFt, sees = view.grid?.sees ?? (() => true);
  const from = {...me, cell: at};
  const origin = centre(from);
  const out = [];
  const seen = new Set();
  const aims = area.origin === 'self' && !['cone', 'line', 'cube', 'square'].includes(area.shape) ? [at] : view.creatures.filter(c => c.id !== me.id && c.state !== 'dead' && c.state !== 'fled').map(c => c.cell);
  for (const aim of aims) {
    if (area.origin !== 'self' && (gapFt(from, {cell: aim, w: 1, h: 1}, cellFt) > (opt.range ?? 0) || !sees(at, aim))) continue;
    const geo = {origin, aim, cellFt};
    const targets = creaturesIn(area, geo, view.creatures, me, sees);
    if (!targets.length) continue;
    const sig = targets.map(t => t.id).sort().join(',');
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push({aim, targets});
  }
  return out;
}

export const cellKeys = cells => new Set(cells.map(key));
