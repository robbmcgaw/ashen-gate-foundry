/**
 * Layout maths for the Camp view. Pure: numbers in, numbers out, no DOM, so it is tested without a browser.
 *
 * Vocabulary: the viewport is the whole browser window (the camp is a full-screen layer). The free area is the part of it
 * not covered by Foundry's own interface (the Dock, scene controls, hotbar, players list, sidebar). The picture is laid
 * over the whole viewport, "cover" fitted so it never shows empty edges, and shifted so its focal point (the campfire) sits in the
 * middle of the free area where it can. Places are percent positions on the picture; a place that falls outside the free area
 * is pinned to its edge and says which way it lies, and stays a real button.
 */

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const areaOf = f => Math.max(0, f.r - f.l) * Math.max(0, f.b - f.t);

/**
 * The free area: the viewport minus the rectangles Foundry's interface covers. rects: [{left, top, right, bottom}] in px.
 * Each rectangle cuts the free area from the side that gives up the least area (ties: left, right, top, bottom), so a column at the
 * left edge cuts from the left, the hotbar from the bottom and the sidebar from the right, whatever this world's layout is.
 * A cut that would leave less than minShare of the width or height is skipped (the camp must stay usable on a tiny window).
 * margin is the gap kept clear around each rectangle. Returns {l, t, r, b}.
 */
export function safeArea(viewport, rects = [], {margin = 0, minShare = 0.3} = {}) {
  const W = num(viewport?.width, 0), H = num(viewport?.height, 0);
  let free = {l: 0, t: 0, r: W, b: H};
  const list = (Array.isArray(rects) ? rects : []).map(r => ({left: num(r?.left, NaN), top: num(r?.top, NaN), right: num(r?.right, NaN), bottom: num(r?.bottom, NaN)}))
    .filter(r => [r.left, r.top, r.right, r.bottom].every(Number.isFinite) && r.right - r.left > 1 && r.bottom - r.top > 1)
    .sort((a, b) => (b.right - b.left) * (b.bottom - b.top) - (a.right - a.left) * (a.bottom - a.top));
  for (const r of list) {
    const overlaps = r.left < free.r && r.right > free.l && r.top < free.b && r.bottom > free.t;
    if (!overlaps) continue;
    const options = [
      {...free, l: Math.max(free.l, r.right + margin)},
      {...free, r: Math.min(free.r, r.left - margin)},
      {...free, t: Math.max(free.t, r.bottom + margin)},
      {...free, b: Math.min(free.b, r.top - margin)},
    ].filter(o => o.r - o.l >= W * minShare && o.b - o.t >= H * minShare);
    if (!options.length) continue;
    let best = options[0];
    for (const o of options) if (areaOf(o) > areaOf(best)) best = o;
    free = best;
  }
  return free;
}

/**
 * Cover-fit the picture over the viewport with the focal point (percent of the picture) kept in the free area.
 * image: {width, height} natural size (falls back to 16:9). Returns {ox, oy, iw, ih, scale, focal: {x, y} in px, focalVisible}.
 */
export function coverLayout({width, height, image, focalX = 50, focalY = 50, free}) {
  const W = Math.max(1, num(width, 1)), H = Math.max(1, num(height, 1));
  const nw = num(image?.width, 0) > 0 ? image.width : 1920, nh = num(image?.height, 0) > 0 ? image.height : 1080;
  const scale = Math.max(W / nw, H / nh), iw = nw * scale, ih = nh * scale;
  const fx = clamp(num(focalX, 50), 0, 100) / 100, fy = clamp(num(focalY, 50), 0, 100) / 100;
  const f = free ?? {l: 0, t: 0, r: W, b: H};
  const cx = (f.l + f.r) / 2, cy = (f.t + f.b) / 2;
  const ox = clamp(cx - fx * iw, W - iw, 0), oy = clamp(cy - fy * ih, H - ih, 0);
  const focal = {x: ox + fx * iw, y: oy + fy * ih};
  return {ox, oy, iw, ih, scale, focal, focalVisible: focal.x >= f.l && focal.x <= f.r && focal.y >= f.t && focal.y <= f.b};
}

/**
 * Where a place's button goes. place: {x, y} percent. geo: coverLayout result. area: the rectangle places may occupy
 * (the free area below the panel). pad: {x, top, bottom} px kept between the button and the area edge (a button is drawn above its point).
 * Returns {x, y, edge: {left, right, up, down}, pinned}: edge.left means the place lies further left than the area shows.
 */
export function placePin(place, geo, area, pad = {x: 0, top: 0, bottom: 0}) {
  const x = geo.ox + clamp(num(place?.x, 0), 0, 100) / 100 * geo.iw, y = geo.oy + clamp(num(place?.y, 0), 0, 100) / 100 * geo.ih;
  const minX = area.l + pad.x, maxX = Math.max(minX, area.r - pad.x), minY = area.t + pad.top, maxY = Math.max(minY, area.b - pad.bottom);
  const px = clamp(x, minX, maxX), py = clamp(y, minY, maxY);
  const edge = {left: x < px, right: x > px, up: y < py, down: y > py};
  return {x: px, y: py, edge, pinned: edge.left || edge.right || edge.up || edge.down};
}

/** "further left", "further left and up": the words that go with a pinned place. Empty when it is not pinned. */
export function edgeText(edge) {
  const dirs = [edge?.left && 'left', edge?.right && 'right', edge?.up && 'up', edge?.down && 'down'].filter(Boolean);
  return dirs.length ? `further ${dirs.join(' and ')}` : '';
}

/** Picture or list. A stored choice wins; without one a narrow window starts on the list. Without a usable picture it is always the list. */
export function resolveMode({stored, width, hasPicture, narrow = 640}) {
  if (!hasPicture) return 'list';
  if (stored === 'picture' || stored === 'list') return stored;
  return num(width, 0) > 0 && width < narrow ? 'list' : 'picture';
}

/**
 * The stacking of the camp layer: above the canvas, below Foundry's interface. interfaceZs: the numeric z-index values found on
 * #interface and its regions (NaN or missing = auto); canvasZ: the canvas's. Returns {z, beforeInterface}. The camp is always
 * inserted before #interface in the document, so on a tie the later (interface) wins.
 */
export function campLayering({interfaceZs = [], canvasZ = 0, fallback = 20} = {}) {
  const known = interfaceZs.map(Number).filter(Number.isFinite);
  const floor = Number.isFinite(Number(canvasZ)) ? Number(canvasZ) : 0;
  if (!known.length) return {z: fallback, beforeInterface: true};
  const top = Math.min(...known);
  return {z: top - 1 > floor ? top - 1 : Math.max(floor, top), beforeInterface: true};
}

/** Which layer Esc closes: the place card, then the drawer, then the GM's place editor, otherwise the camp is hidden on this screen. */
export function escapeStep({card, drawer, arrange = false}) {
  if (card) return 'card';
  if (drawer) return 'drawer';
  if (arrange) return 'arrange';
  return 'hide';
}

/**
 * N1: where the party sits around the fire. n tokens on an ellipse round the focal point (px), the near side first: up to 8 on an arc
 * below and beside the fire (so the places above it stay clear), more all the way round. Each point is kept inside `area` with `pad` px
 * (a token is drawn centred on its point). Above `stripAt` tokens (or with no room) the caller shows a strip instead: {strip: true}.
 * Returns {strip, points: [{x, y}]}.
 */
export function partyRing({n, focal, area, pad = {x: 0, y: 0}, stripAt = 12}) {
  if (!Number.isSafeInteger(n) || n <= 0) return {strip: false, points: []};
  const w = Math.max(0, area.r - area.l), h = Math.max(0, area.b - area.t);
  if (n > stripAt || w < 4 * pad.x || h < 3 * pad.y) return {strip: true, points: []};
  const rx = clamp(w * 0.17, 2.2 * pad.x, 260), ry = clamp(h * 0.16, 1.4 * pad.y, 150);
  const step = n <= 8 ? (n === 1 ? 0 : Math.min(55, 220 / (n - 1))) : 360 / n;
  const fx = num(focal?.x, (area.l + area.r) / 2), fy = num(focal?.y, (area.t + area.b) / 2);
  const points = Array.from({length: n}, (_, i) => {
    const deg = n <= 8 ? 90 + (i - (n - 1) / 2) * step : 90 + i * step;
    const t = deg * Math.PI / 180;
    return {x: clamp(fx + rx * Math.cos(t), area.l + pad.x, Math.max(area.l + pad.x, area.r - pad.x)), y: clamp(fy + ry * Math.sin(t), area.t + pad.y, Math.max(area.t + pad.y, area.b - pad.y))};
  });
  return {strip: false, points};
}

/** F6: the day band starts folded to one line per character on a laptop-height screen or with more than one character of yours. */
export const bandStartsOpen = ({height, characters}) => !((num(height, 0) > 0 && height < 900) || characters > 1);

/**
 * F6: the part of `area` the open panels leave for places and the party. rects: [{left, right}] in px (panels hang from the top of the
 * area). A panel on the right side cuts from the right, one on the left from the left. A cut that would leave less than minWidth is
 * skipped (a tiny window keeps its places). Returns {l, t, r, b}.
 */
export function reserveFor(area, rects = [], {gap = 0, minWidth = 0} = {}) {
  let out = {...area};
  for (const r of Array.isArray(rects) ? rects : []) {
    const left = num(r?.left, NaN), right = num(r?.right, NaN);
    if (!Number.isFinite(left) || !Number.isFinite(right) || right <= out.l || left >= out.r) continue;
    const cut = (left + right) / 2 >= (out.l + out.r) / 2 ? {...out, r: Math.min(out.r, left - gap)} : {...out, l: Math.max(out.l, right + gap)};
    if (cut.r - cut.l >= minWidth) out = cut;
  }
  return out;
}

/**
 * F6: the picture as the places see it while a panel takes part of the area: the part of the picture over `from` is squeezed sideways into
 * `to`, so every place keeps its order and spacing (closer together) and none hides under the panel or on top of another. The picture
 * itself does not move. Used for drawing the places and the party and for reading a drag back (pointToPercent), so a drag stays exact.
 */
export function squeezeLayout(geo, from, to) {
  const fw = from.r - from.l, tw = to.r - to.l;
  if (!(fw > 0) || !(tw > 0) || (Math.abs(fw - tw) < 0.5 && Math.abs(from.l - to.l) < 0.5)) return geo;
  const k = tw / fw;
  return {...geo, ox: to.l + (geo.ox - from.l) * k, iw: geo.iw * k, focal: {x: to.l + (geo.focal.x - from.l) * k, y: geo.focal.y}, squeezed: k};
}

/**
 * N1: moves the party's tokens off the places (and off each other) by the smallest shift, a few rounds, staying inside `area`. Places
 * never move: they are what the viewer clicks. boxes are centre-based {x, y, w, h} in px. Returns the moved token boxes (new objects).
 */
export function avoidOverlaps(tokens, fixed = [], area, {gap = 4, rounds = 80} = {}) {
  const out = tokens.map(t => ({...t}));
  const inside = t => { t.x = clamp(t.x, area.l + t.w / 2, Math.max(area.l + t.w / 2, area.r - t.w / 2)); t.y = clamp(t.y, area.t + t.h / 2, Math.max(area.t + t.h / 2, area.b - t.h / 2)); };
  /** The overlap of two boxes along each axis (<= 0: apart on that axis). */
  const depth = (a, b) => ({dx: (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x), dy: (a.h + b.h) / 2 + gap - Math.abs(a.y - b.y)});
  const sign = (a, b, axis, i) => (a[axis] === b[axis] ? (i % 2 ? 1 : -1) : a[axis] > b[axis] ? 1 : -1);
  for (let round = 0; round < rounds; round++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j], {dx, dy} = depth(a, b);
      if (dx <= 0 || dy <= 0) continue;
      const axis = dx < dy ? 'x' : 'y', d = (axis === 'x' ? dx : dy) / 2 + 0.01, s = sign(a, b, axis, i);
      a[axis] += s * d; b[axis] -= s * d; moved = true;
    }
    for (let i = 0; i < out.length; i++) {
      for (const f of fixed) {
        const t = out[i], {dx, dy} = depth(t, f);
        if (dx <= 0 || dy <= 0) continue;
        const axis = dx < dy ? 'x' : 'y';
        t[axis] += sign(t, f, axis, i) * ((axis === 'x' ? dx : dy) + 0.01); moved = true;
      }
      inside(out[i]);
    }
    if (!moved) break;
  }
  return out;
}
