/**
 * Area-of-effect geometry on a square grid, with no Foundry dependency. Cells are {i, j}; distances are measured between
 * cell centres in feet. The shape names are dnd5e's area target types. Shapes are approximations of what Foundry highlights:
 * sphere, radius and cylinder include cells whose centre is within the radius; a cube or square is a block of whole cells;
 * a cone is 53 degrees wide; a line includes cells whose centre is within half its width of the line.
 */
import {footprint, gapFt, key} from './grid.mjs';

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
export function covers(area, {origin, aim, cellFt = 5}, cell) {
  const size = area.size ?? 0;
  const p = pt(cell, cellFt), o = pt(origin, cellFt), a = pt(aim, cellFt);
  const center = area.origin === 'self' ? o : a;
  switch (area.shape) {
    case 'sphere': case 'radius': case 'cylinder': return Math.hypot(p.x - center.x, p.y - center.y) <= size + EPS;
    case 'cube': case 'square': {
      const n = Math.max(1, Math.round(size / cellFt));
      const range = (c, d) => (d === 0 ? [Math.round(c) - Math.floor((n - 1) / 2), Math.round(c) + Math.ceil((n - 1) / 2)] : d > 0 ? [Math.round(c) + 1, Math.round(c) + n] : [Math.round(c) - n, Math.round(c) - 1]);
      if (area.origin === 'self') {
        const di = Math.sign(aim.i - origin.i), dj = Math.sign(aim.j - origin.j);
        const [i0, i1] = range(origin.i, di), [j0, j1] = range(origin.j, dj);
        return cell.i >= i0 && cell.i <= i1 && cell.j >= j0 && cell.j <= j1;
      }
      const [i0, i1] = range(aim.i, 0), [j0, j1] = range(aim.j, 0);
      return cell.i >= i0 && cell.i <= i1 && cell.j >= j0 && cell.j <= j1;
    }
    case 'cone': {
      const d = {x: a.x - o.x, y: a.y - o.y}, v = {x: p.x - o.x, y: p.y - o.y};
      const dl = Math.hypot(d.x, d.y), vl = Math.hypot(v.x, v.y);
      if (!dl || !vl || vl > size + EPS) return false;
      return (d.x * v.x + d.y * v.y) / (dl * vl) >= CONE_COS - EPS;
    }
    case 'line': {
      const d = {x: a.x - o.x, y: a.y - o.y}, v = {x: p.x - o.x, y: p.y - o.y};
      const dl = Math.hypot(d.x, d.y);
      if (!dl) return false;
      const t = (d.x * v.x + d.y * v.y) / dl, perp = Math.abs(d.x * v.y - d.y * v.x) / dl;
      return t > EPS && t <= size + EPS && perp <= (area.width || cellFt) / 2 + EPS;
    }
    default: return false;
  }
}

/** Creatures (other than the caster) that have any footprint cell inside the area and a clear line from the aim point. */
export function creaturesIn(area, geo, creatures, me, sees = () => true) {
  const out = [];
  for (const c of creatures) {
    if (c.id === me.id || c.state === 'dead' || c.state === 'fled') continue;
    const hit = footprint(c.cell, c.w ?? 1, c.h ?? 1).find(cell => covers(area, geo, cell));
    if (hit && sees(area.origin === 'self' ? geo.origin : geo.aim, hit)) out.push(c);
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
