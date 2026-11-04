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
