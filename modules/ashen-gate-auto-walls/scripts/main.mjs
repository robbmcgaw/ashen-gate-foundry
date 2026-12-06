/**
 * Ashen Gate | Auto Walls: walls a scene from its map image. GM only.
 *
 * The Walls toolbar gets an Auto Walls button. It opens a small window beside the map; every change of a setting runs the
 * detection again (in the browser) and redraws a preview on the map. Create walls makes them in one batch, each wall
 * flagged with the batch id, so Undo and Remove auto walls touch only walls this module made.
 *
 * Foundry calls (V14, feature-detected): canvas.level / scene.levels for the map image, canvas.dimensions for its place,
 * canvas.grid for snapping, scene.createEmbeddedDocuments / deleteEmbeddedDocuments('Wall') for the walls, and a PIXI
 * Graphics on canvas.interface (or canvas.controls) for the preview (PIXI 7 lineStyle or PIXI 8 stroke).
 */
import {detectWalls, sanitizeOptions, DEFAULT_OPTIONS} from './detect.mjs';
import {buildWalls, wallData} from './walls.mjs';
import {mapSource, isVideo, analysisPlan, gridInfo, sceneRect, addWallsTool, existingSegments, autoWallIds} from './scene.mjs';
import {windowHtml, updateSummary, readControl, formatValue, HELP_HTML} from './view.mjs';
import {uiState, windowSize, bindFolds, bindRadioGroups} from './ag-html.mjs';
import {confirmDanger, infoDialog} from './ag-dialogs.mjs';

const MODULE = 'ashen-gate-auto-walls';
const log = (...a) => console.warn(`[${MODULE}]`, ...a);
const notify = (msg, kind = 'info') => globalThis.ui?.notifications?.[kind]?.(`Auto Walls: ${msg}`);

// ---------- the map image ----------

const imageCache = new Map(); // src -> Promise<HTMLImageElement | ImageBitmap>

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('the map image could not be loaded'));
    img.src = src;
  });
}

async function loadBitmap(src) {
  const res = await fetch(src, {mode: 'cors', credentials: 'same-origin'});
  if (!res.ok) throw new Error(`the map image could not be loaded (${res.status})`);
  return createImageBitmap(await res.blob());
}

function loadImage(src) {
  if (!imageCache.has(src)) {
    const p = loadImageElement(src).catch(() => loadBitmap(src));
    p.catch(() => imageCache.delete(src));
    imageCache.set(src, p);
  }
  return imageCache.get(src);
}

/** Draws the image at the analysis size and returns its pixels. A browser that refuses (cross-site image) gets one retry through fetch. */
async function pixelsOf(src, width, height) {
  const draw = image => {
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    const ctx = c.getContext('2d', {willReadFrequently: true});
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height).data;
  };
  const image = await loadImage(src);
  try { return draw(image); } catch (error) {
    if (error?.name !== 'SecurityError') throw error;
    return draw(await loadBitmap(src));
  }
}

const naturalSize = image => ({width: image.naturalWidth || image.width, height: image.naturalHeight || image.height});

// ---------- the preview on the map ----------

const preview = {
  g: null,
  clear() { try { this.g?.destroy?.({children: true}); } catch { /* already gone with the canvas */ } this.g = null; },
  draw(walls, gridSize) {
    this.clear();
    const PIXI = globalThis.PIXI, canvas = globalThis.canvas;
    const parent = canvas?.interface ?? canvas?.controls;
    if (!PIXI?.Graphics || !parent?.addChild || !walls.length) return;
    const g = new PIXI.Graphics();
    g.eventMode = 'none';
    g.alpha = 0.95;
    const width = Math.max(3, gridSize / 16), ring = Math.max(6, gridSize / 8);
    const v7 = typeof g.lineStyle === 'function';
    const pass = (list, color, w) => {
      if (!list.length) return;
      if (v7) g.lineStyle({width: w, color, cap: 'round'});
      for (const s of list) { g.moveTo(s.a[0], s.a[1]); g.lineTo(s.b[0], s.b[1]); }
      if (!v7) g.stroke({width: w, color, cap: 'round'});
    };
    // A dark underlay keeps the lines readable on light and dark maps alike.
    pass(walls, 0x000000, width + 3);
    pass(walls.filter(s => !s.door), 0xff8c1a, width);
    const doors = walls.filter(s => s.door);
    pass(doors, 0x3ab4ff, width);
    for (const d of doors) {
      const cx = (d.a[0] + d.b[0]) / 2, cy = (d.a[1] + d.b[1]) / 2;
      if (v7) { g.lineStyle({width: width / 1.5, color: 0x3ab4ff}); g.drawCircle(cx, cy, ring); } else { g.circle(cx, cy, ring); g.stroke({width: width / 1.5, color: 0x3ab4ff}); }
    }
    parent.addChild(g);
    this.g = g;
  },
};

// ---------- the window ----------

const {ApplicationV2} = globalThis.foundry?.applications?.api ?? {};
const Base = ApplicationV2 ?? class {};
let app = null;
const batches = new Map(); // scene id -> {batch, ids} of the last Create on that scene (this session)

class AutoWallsApp extends Base {
  static DEFAULT_OPTIONS = {id: 'agaw-window', classes: ['ag-app', 'agaw-window'], window: {title: 'Ashen Gate | Auto Walls', icon: 'fa-solid fa-wand-magic-sparkles', resizable: true},
    position: {width: 420, height: 720, left: 120, top: 70}};

  constructor(options = {}) {
    super({...options, position: {...AutoWallsApp.DEFAULT_OPTIONS.position, ...windowSize(AutoWallsApp.DEFAULT_OPTIONS.position), ...options.position}});
    this.ui = uiState(MODULE);
    this.settings = sanitizeOptions(this.ui.get('options', DEFAULT_OPTIONS));
    this.state = {result: null, error: null, notes: [], busy: false};
    this.runId = 0;
    this.timer = null;
  }

  get scene() { return globalThis.canvas?.scene ?? null; }

  context() {
    const scene = this.scene;
    return {version: game.modules?.get?.(MODULE)?.version ?? '', gm: Boolean(game.user?.isGM), sceneName: scene?.name ?? '', options: this.settings,
      ...this.state, autoCount: scene ? autoWallIds(scene.walls, MODULE).length : 0, lastBatch: this.lastBatch()};
  }

  lastBatch() {
    const b = this.scene ? batches.get(this.scene.id) : null;
    if (!b) return null;
    const alive = b.ids.filter(id => this.scene.walls?.get?.(id));
    return alive.length ? {count: alive.length} : null;
  }

  async _renderHTML() { return windowHtml(this.context()); }

  _replaceHTML(result, content) {
    const scroller = content.querySelector('.ag-scroll'), top = scroller?.scrollTop ?? 0;
    const focusKey = content.querySelector(':focus')?.dataset?.agawOpt ?? content.querySelector(':focus')?.dataset?.action ?? null;
    content.innerHTML = result;
    const next = content.querySelector('.ag-scroll');
    if (next) next.scrollTop = top;
    if (focusKey) content.querySelector(`[data-agaw-opt="${focusKey}"], [data-action="${focusKey}"]`)?.focus?.();
    this.bind(content);
  }

  bind(root) {
    bindFolds(root, this.ui);
    bindRadioGroups(root);
    for (const group of root.querySelectorAll('[data-agaw-group]')) {
      group.addEventListener('click', ev => {
        const b = ev.target.closest('[data-agaw-choice]');
        if (!b) return;
        for (const r of group.querySelectorAll('[role="radio"]')) r.setAttribute('aria-checked', String(r === b));
        this.setOption(group.dataset.agawGroup, b.dataset.agawChoice);
      });
    }
    for (const el of root.querySelectorAll('[data-agaw-opt]')) {
      el.addEventListener('input', () => this.onControl(el, root));
      el.addEventListener('change', () => this.onControl(el, root));
    }
    root.querySelector('[data-agaw-form]')?.addEventListener('submit', ev => ev.preventDefault());
    for (const b of root.querySelectorAll('[data-action]')) b.addEventListener('click', () => this.act(b.dataset.action));
  }

  onControl(el, root) {
    const name = el.dataset.agawOpt, value = readControl(el);
    const out = root.querySelector(`[data-agaw-out="${name}"]`);
    if (out) out.textContent = formatValue(name, value);
    this.setOption(name, value);
  }

  setOption(name, value) {
    if (this.settings[name] === value) return;
    this.settings = sanitizeOptions({...this.settings, [name]: value});
    this.ui.set('options', this.settings);
    this.schedule();
  }

  schedule(delay = 250) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.detect(), delay);
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender?.(context, options);
    this.schedule(0);
  }

  /** Runs the detection for the current scene and settings, then redraws the preview and the summary. */
  async detect() {
    const id = ++this.runId, scene = this.scene, root = this.element;
    this.state = {...this.state, busy: true, error: null, notes: []};
    if (root) updateSummary(root, this.context());
    let result = null, error = null;
    const notes = [];
    try {
      if (!scene) throw new Error('Open a scene first.');
      const source = mapSource(scene, globalThis.canvas?.level ?? null);
      if (!source) throw new Error('This scene has no map image.');
      if (isVideo(source.src)) throw new Error('This scene\'s map is a video. Auto Walls reads still images only.');
      if (source.multiLevel) notes.push('Reading the level you are viewing. Walls go on that level.');
      const rect = sceneRect(globalThis.canvas?.dimensions);
      const grid = gridInfo(scene, globalThis.canvas?.grid, rect);
      if (grid.hex) notes.push('Hex grid: walls are not snapped.');
      const image = await loadImage(source.src);
      const plan = analysisPlan({image: naturalSize(image), rect, gridSize: grid.size, detail: this.settings.detail, offset: [source.offsetX, source.offsetY]});
      if (plan.gridPx < this.settings.detail - 0.5) notes.push('The map is too large for this much detail, so it was read at a lower detail.');
      const rgba = await pixelsOf(source.src, plan.width, plan.height);
      if (id !== this.runId) return;
      await new Promise(r => setTimeout(r, 0)); // let "Finding walls…" paint before the heavy part
      const found = detectWalls({rgba, width: plan.width, height: plan.height, gridPx: plan.gridPx, options: this.settings});
      const opts = grid.hex ? {...this.settings, snap: 'off'} : this.settings;
      result = buildWalls(found.polylines, {placement: plan.placement, grid, options: opts, existing: existingSegments(scene.walls)});
      result.levelId = source.levelId;
      result.sceneId = scene.id;
      result.gridSize = grid.size;
    } catch (e) {
      error = e?.message ?? String(e);
      if (!(e instanceof Error) || !/^(Open a scene|This scene)/.test(error)) log('detection failed', e);
      if (/could not be loaded|SecurityError|tainted/i.test(error)) error = 'The map image could not be read. If it is hosted on another site, copy it into your Forge assets and try again.';
    }
    if (id !== this.runId) return;
    this.state = {result, error, notes, busy: false};
    preview.draw(result?.walls ?? [], result?.gridSize ?? 100);
    const el = this.element;
    if (!el) return;
    // Notes and errors change the layout, so redraw the window; otherwise update in place (focus and scroll stay).
    const shown = [...el.querySelectorAll('.ag-notice')].map(n => n.textContent.trim()).join('|');
    const wanted = [...(error ? [error] : []), ...notes].join('|');
    if (shown !== wanted) this.render(); else updateSummary(el, this.context());
  }

  async act(action) {
    try {
      if (action === 'help') return infoDialog('Auto Walls Help', HELP_HTML);
      if (action === 'close') return this.close();
      if (action === 'create') return await this.create();
      if (action === 'undo') return await this.undo();
      if (action === 'remove-all') return await this.removeAll();
    } catch (error) {
      log(`${action} failed`, error);
      notify(error?.message ?? String(error), 'error');
    }
  }

  async create() {
    const scene = this.scene, r = this.state.result;
    if (!game.user?.isGM) return notify('Only the GM can create walls.', 'warn');
    if (!scene || !r?.walls?.length || r.sceneId !== scene.id) return;
    const batch = globalThis.foundry?.utils?.randomID?.() ?? Math.random().toString(36).slice(2, 12);
    const data = wallData(r.walls, {moduleId: MODULE, batch, doorType: globalThis.CONST?.WALL_DOOR_TYPES?.DOOR ?? 1, levelId: r.levelId});
    const ids = [];
    for (let i = 0; i < data.length; i += 500) {
      const made = await scene.createEmbeddedDocuments('Wall', data.slice(i, i + 500));
      ids.push(...(made ?? []).map(w => w.id));
    }
    batches.set(scene.id, {batch, ids});
    notify(`Created ${ids.length} wall${ids.length === 1 ? '' : 's'}.`);
    preview.clear();
    this.state = {...this.state, result: null};
    await this.render();
    this.schedule(0);
  }

  async undo() {
    const scene = this.scene, b = scene ? batches.get(scene.id) : null;
    if (!game.user?.isGM || !b) return;
    const ids = b.ids.filter(id => scene.walls?.get?.(id));
    if (ids.length) await scene.deleteEmbeddedDocuments('Wall', ids);
    batches.delete(scene.id);
    notify(`Removed ${ids.length} wall${ids.length === 1 ? '' : 's'}.`);
    await this.render();
    this.schedule(0);
  }

  async removeAll() {
    const scene = this.scene;
    if (!game.user?.isGM || !scene) return;
    const ids = autoWallIds(scene.walls, MODULE);
    if (!ids.length) return;
    const ok = await confirmDanger(`Deletes the ${ids.length} wall${ids.length === 1 ? '' : 's'} Auto Walls made on this scene, including any you have moved or changed since.\nWalls you drew yourself stay.`,
      {title: 'Remove auto walls?', yes: 'Remove auto walls'});
    if (!ok) return;
    await scene.deleteEmbeddedDocuments('Wall', ids);
    batches.delete(scene.id);
    notify(`Removed ${ids.length} wall${ids.length === 1 ? '' : 's'}.`);
    await this.render();
    this.schedule(0);
  }

  /** The viewed scene changed (or was redrawn): start over on it. */
  sceneChanged() { this.state = {result: null, error: null, notes: [], busy: false}; this.render(); this.schedule(0); }

  async close(options) {
    clearTimeout(this.timer);
    this.runId++;
    preview.clear();
    return super.close?.(options);
  }
}

/** Opens (or brings forward) the window. GM only. */
function open() {
  if (!game.user?.isGM) { notify('Auto Walls is for the GM.', 'warn'); return null; }
  if (!ApplicationV2) return null;
  if (app?.rendered) { app.bringToFront?.(); return app; }
  app = new AutoWallsApp();
  app.render({force: true});
  return app;
}

Hooks.on('getSceneControlButtons', controls => {
  try { addWallsTool(controls, {isGM: Boolean(game.user?.isGM), onOpen: open}); } catch (error) { log('Walls tool not added', error); }
});
Hooks.on('canvasTearDown', () => preview.clear());
Hooks.on('canvasReady', () => { if (app?.rendered) app.sceneChanged(); });
// A wall made, moved or deleted by anyone changes "Skip walls already there" and the counts: run again.
for (const hook of ['createWall', 'updateWall', 'deleteWall']) {
  Hooks.on(hook, doc => { if (app?.rendered && doc?.parent?.id === app.scene?.id) app.schedule(400); });
}
Hooks.on('closeApplicationV2', closed => { if (closed === app) app = null; });

Hooks.once('init', () => {
  const mod = game.modules?.get?.(MODULE);
  if (mod) mod.api = {open};
});
