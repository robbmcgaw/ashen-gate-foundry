/**
 * Auto Walls: reading the scene (which image, where it sits, the grid) and adding the Walls toolbar button. Pure functions
 * that take the Foundry objects as arguments, so they are tested with plain objects.
 */

export const TOOL_NAME = 'ashen-gate-auto-walls';
/** The most pixels analysed at once; more detail than this is scaled down (keeps one run under about a second). */
export const MAX_PIXELS = 3_000_000;

const str = v => (typeof v === 'string' && v ? v : '');
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const levelList = scene => scene?.levels?.contents ?? (Array.isArray(scene?.levels) ? scene.levels : []);

/**
 * The map image of the scene as it is viewed. Foundry 14 keeps the background on each Level (the viewed one first), and
 * Scene#background only on scenes without levels. Returns {src, offsetX, offsetY, levelId, multiLevel} or null.
 * levelId is set only when the scene has more than one level, so walls go on the one being viewed.
 */
export function mapSource(scene, viewedLevel = null) {
  if (!scene) return null;
  const levels = levelList(scene);
  const level = (viewedLevel && levels.includes(viewedLevel) ? viewedLevel : null)
    ?? (viewedLevel?.id ? levels.find(l => l.id === viewedLevel.id) : null)
    ?? scene.initialLevel ?? scene.firstLevel ?? levels[0] ?? null;
  let bg = null;
  if (level) bg = level.background ?? level.textures?.background ?? null;
  if (!str(bg?.src) && !levels.length) { try { bg = scene.background ?? null; } catch { bg = null; } }
  const src = str(bg?.src);
  if (!src) return null;
  return {src, offsetX: num(bg.offsetX), offsetY: num(bg.offsetY), levelId: levels.length > 1 ? (level?.id ?? null) : null, multiLevel: levels.length > 1};
}

/** True for a video background (we read still images only). */
export const isVideo = src => /\.(webm|mp4|m4v|ogv|mov)(\?.*)?$/i.test(String(src ?? ''));

/**
 * How big to analyse the image and how analysis pixels map onto the scene.
 * image: {width, height} natural size; rect: scene rectangle {x, y, width, height}; gridSize: scene pixels per square;
 * detail: analysis pixels per square wanted. The image fills the scene rectangle (Foundry's default) shifted by its offset.
 * Returns {width, height, gridPx, placement: {x, y, scale}}.
 */
export function analysisPlan({image, rect, gridSize, detail, offset = [0, 0], maxPixels = MAX_PIXELS}) {
  const sceneW = rect.width || image.width, sceneH = rect.height || image.height;
  const scenePerImage = sceneW / image.width;
  const imagePerSquare = gridSize / scenePerImage;
  let k = Math.min(1, detail / imagePerSquare);
  if (image.width * k * image.height * k > maxPixels) k = Math.sqrt(maxPixels / (image.width * image.height));
  const width = Math.max(1, Math.round(image.width * k)), height = Math.max(1, Math.round(image.height * k));
  // Exact per-axis scales after rounding (the image may be stretched to the scene's aspect).
  const scale = sceneW / width, scaleY = sceneH / height;
  return {width, height, gridPx: gridSize / scale, placement: {x: rect.x + offset[0], y: rect.y + offset[1], scale, scaleY}};
}

/** Grid info for snapping: square grids snap, hex grids never do, gridless snaps to the size it still has. */
export function gridInfo(scene, canvasGrid, rect) {
  const size = num(scene?.grid?.size ?? canvasGrid?.size) || 100;
  const type = scene?.grid?.type ?? canvasGrid?.type ?? 1;
  const hex = canvasGrid?.isHexagonal === true || (typeof type === 'number' && type >= 2);
  let origin = [rect?.x ?? 0, rect?.y ?? 0];
  try {
    const p = canvasGrid?.getTopLeftPoint?.({x: (rect?.x ?? 0) + 1, y: (rect?.y ?? 0) + 1});
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) origin = [p.x, p.y];
  } catch { /* keep the scene corner */ }
  return {size, hex, origin};
}

/** The scene rectangle from canvas.dimensions (sceneRect, or the sceneX/sceneY/sceneWidth/sceneHeight fields). */
export function sceneRect(dims) {
  const r = dims?.sceneRect;
  if (r && Number.isFinite(r.width)) return {x: r.x, y: r.y, width: r.width, height: r.height};
  return {x: num(dims?.sceneX), y: num(dims?.sceneY), width: num(dims?.sceneWidth ?? dims?.width), height: num(dims?.sceneHeight ?? dims?.height)};
}

/**
 * Adds the Auto Walls button to the Walls tools. V13/V14 give an object keyed by control name whose `tools` is keyed by
 * tool name; older cores give an array of {name, tools: []}. GM only.
 */
export function addWallsTool(controls, {isGM, onOpen}) {
  if (!isGM) return false;
  const tool = {name: TOOL_NAME, title: 'Auto Walls', icon: 'fa-solid fa-wand-magic-sparkles', button: true, visible: true,
    onChange: () => onOpen(), onClick: () => onOpen()};
  if (Array.isArray(controls)) {
    const walls = controls.find(c => c?.name === 'walls');
    if (!walls || !Array.isArray(walls.tools) || walls.tools.some(t => t?.name === TOOL_NAME)) return false;
    walls.tools.push(tool);
    return true;
  }
  const walls = controls?.walls;
  if (!walls?.tools || typeof walls.tools !== 'object') return false;
  if (TOOL_NAME in walls.tools) return false;
  walls.tools[TOOL_NAME] = {...tool, order: Object.keys(walls.tools).length};
  delete walls.tools[TOOL_NAME].onClick;
  return true;
}

/** Walls already on the scene as {a, b} segments (for "Skip walls already there"). */
export const existingSegments = walls => [...(walls ?? [])].map(w => {
  const c = w?.c ?? w?.document?.c ?? [];
  return c.length >= 4 ? {a: [c[0], c[1]], b: [c[2], c[3]]} : null;
}).filter(Boolean);

/** Ids of the walls on a scene that Auto Walls made (any batch, or one batch). */
export function autoWallIds(walls, moduleId, batch = null) {
  return [...(walls ?? [])].filter(w => {
    const f = w?.flags?.[moduleId];
    return f && f.batch && (!batch || f.batch === batch);
  }).map(w => w.id);
}
