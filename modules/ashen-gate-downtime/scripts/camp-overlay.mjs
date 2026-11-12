/**
 * The Camp view: a full-screen layer over the Foundry canvas and under Foundry's interface (Dock, scene controls, hotbar, sidebar).
 * It is not a window: it is one element added to the page, so the picture can fill the screen. Everything it shows is read through the
 * service (the same model the Downtime window uses); a plan made here goes through the same checks and the same `request` call.
 *
 * Layering (see docs in CHANGELOG 0.2.0): canvas < camp < Foundry interface < windows and dialogs. The camp is inserted before #interface
 * in the page and given a z-index one below the lowest z-index found on #interface and its regions, so Foundry's own ordering above it is untouched.
 * The camp layer takes pointer events (it covers the canvas on purpose while open); #interface is never touched.
 *
 * Nothing here is saved except the viewer's own Picture/List choice (local browser storage). The plan is client-only, as in the window.
 */
import {MODULE_ID} from './constants.mjs';
import {uiState, bindRadioGroups} from './ag-html.mjs';
import {confirmDialog, confirmDanger} from './ag-dialogs.mjs';
import {capture, restore} from './keep-view.mjs';
import {campView} from './camp-model.mjs';
import {campHtml} from './camp-view.mjs';
import {checkPlanEntry, createPlanStore, submitDrafts, planCostFor, optionsFor, freeSlots} from './plan.mjs';
import {createGmActions} from './gm-actions.mjs';
import {mediaPlan} from './camp-media.mjs';
import {startDraft, isDirty, pointToPercent, movePlace, nudgePlace, setCoordinate, putOnPicture, takeOffPicture, draftProblem, savePatch} from './camp-arrange.mjs';
import {safeArea, coverLayout, placePin, resolveMode, campLayering, escapeStep, partyRing, bandStartsOpen, reserveFor, squeezeLayout, avoidOverlaps} from './camp-geometry.mjs';

/** Foundry's own interface, as the rectangles to keep clear. Other modules can mark a piece of their interface with data-ag-camp-avoid. */
export const AVOID_SELECTORS = Object.freeze(['.agm-dock', '#scene-controls', '#scene-navigation', '#hotbar', '#players', '#sidebar', '[data-ag-camp-avoid]']);
/** Where Foundry's interface sits in z order: #interface and its regions. */
export const INTERFACE_SELECTORS = Object.freeze(['#interface', '#ui-left', '#ui-middle', '#ui-right', '#ui-top', '#ui-bottom']);
export const NARROW = 640;
const GAP = 8;
const DRAG_SLOP = 4;

const blankForm = () => ({activityId: '', start: '', span: '', details: '', spell: '', level: '', what: '', effort: '', recipeId: '', professionId: '', spellUuid: '', useScroll: false});
const first = (root, sel) => root?.querySelector?.(sel) ?? null;

export class CampOverlay {
  /** deps: {service, plan (shared plan store), openWindow(), env (defaults to globals: document, window, game, ui)} */
  constructor(deps = {}) {
    this.service = deps.service;
    this.plan = deps.plan ?? createPlanStore();
    this.openWindow = deps.openWindow ?? (async () => {});
    this.gm = deps.gm ?? createGmActions({service: this.service, notify: (kind, msg) => this.notify(kind, msg), openOutcome: deps.openOutcome ?? null});
    this.confirmDiscard = deps.confirmDiscard ?? (() => confirmDanger('Your changes to the places have not been saved.', {title: 'Discard unsaved changes?', yes: 'Discard changes', no: 'Keep editing'}));
    this.drag = null;
    this.onLeave = null; // set by the camp sync: called when the viewer leaves on their own
    this.env = deps.env ?? globalThis;
    this.ui = uiState(MODULE_ID, {userId: this.env.game?.user?.id});
    // bandOpen: null until the viewer chooses Show/Hide days; until then it follows the screen (F6, bandStartsOpen).
    this.view = {drawer: false, cardId: null, pick: null, msg: '', msgKind: '', bandOpen: null, imageFailed: false, posterFailed: false, arrange: null};
    this.forms = new Map(); // typed values per place, kept until Add to plan or Cancel
    this.planError = '';
    this.root = null; this.uiEl = null; this.img = null; this.mediaKey = '';
    this.natural = null; this.pins = {}; this.viewport = {width: 0, height: 0};
    this.focusNext = null; this.trigger = null; this.opener = null;
    this.observers = []; this.frame = 0;
  }

  get isOpen() { return Boolean(this.root); }
  get cfg() { return this.service.config(); }

  // ---------- context ----------
  get form() {
    const id = this.view.cardId;
    if (!id) return blankForm();
    if (!this.forms.has(id)) this.forms.set(id, {...blankForm(), activityId: id});
    return this.forms.get(id);
  }
  context() {
    const model = this.service.model(), cfg = this.cfg;
    const arr = this.view.arrange;
    // While the GM arranges the places, the camp is drawn from the draft, so the picture and the panel always agree.
    const v = campView({model, cfg: arr ? {...cfg, camp: {...cfg.camp, places: arr.draft}} : cfg, drafts: this.plan.drafts});
    const ch = model.characters.find(x => x.actorId === this.plan.actorId) ?? model.characters[0] ?? null;
    if (ch) this.plan.actorId = ch.actorId;
    if (this.view.cardId && !model.offered.some(a => a.id === this.view.cardId)) this.view.cardId = null; // the period changed under the card
    const act = model.offered.find(a => a.id === this.view.cardId);
    const form = this.form;
    const stdOptions = !model.role || model.role === 'gm' || !ch ? null : optionsFor(this.plan, this.service, {rev: model.rev, actorId: ch.actorId, activity: act}, () => this.render());
    const plan = this.mediaPlan();
    const hasPicture = plan.kind !== 'none';
    const mode = resolveMode({stored: this.ui.get('camp-mode', null), width: this.viewport.width, hasPicture});
    const pictureNote = plan.note;
    return {
      v, model, form, drafts: this.plan.drafts, actorId: this.plan.actorId, planError: this.planError, pins: this.pins, stdOptions,
      afford: (actorId, gold, pay) => this.service.affordability?.(actorId, gold, pay) ?? null,
      ...planCostFor(act, form, cfg),
      ui: {...this.view, bandOpen: this.bandOpen(model), mode, hasPicture, pictureNote, arrange: arr && v.gm ? {draft: arr.draft, error: arr.error, dirty: isDirty(arr.base, arr.draft), folded: arr.folded === true} : null},
    };
  }
  html() { return campHtml(this.context()); }
  /** The day band: the viewer's choice, else open only on a tall screen with one character of yours (F6). */
  bandOpen(model) {
    if (typeof this.view.bandOpen === 'boolean') return this.view.bandOpen;
    const h = this.viewport.height || this.env.window?.innerHeight || 0;
    return bandStartsOpen({height: h, characters: model.characters.length});
  }

  // ---------- open and close ----------
  async open() {
    const doc = this.env.document;
    if (this.root) { this.focusHeading(); return this; }
    if (!doc?.body) return this;
    this.opener = doc.activeElement ?? null;
    const root = doc.createElement('div');
    root.id = 'agdt-camp';
    root.className = 'ag-app agdt-camp';
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Camp');
    root.tabIndex = -1;
    root.innerHTML = '<div class="agdt-camp-pic" aria-hidden="true"></div><div class="agdt-camp-ui"></div>';
    const lay = campLayering(this.readLayering());
    root.style.zIndex = String(lay.z);
    const iface = doc.getElementById('interface');
    if (iface?.parentNode) iface.parentNode.insertBefore(root, iface); else doc.body.append(root);
    this.root = root; this.uiEl = root.querySelector('.agdt-camp-ui'); this.picEl = root.querySelector('.agdt-camp-pic');
    root.addEventListener('click', e => this.onClick(e));
    root.addEventListener('input', e => this.onBind(e, true));
    root.addEventListener('change', e => this.onBind(e, false));
    root.addEventListener('submit', e => this.onSubmit(e));
    root.addEventListener('keydown', e => this.onKey(e));
    root.addEventListener('pointerdown', e => this.onPointerDown(e));
    root.addEventListener('pointermove', e => this.onPointerMove(e));
    root.addEventListener('pointerup', e => this.onPointerUp(e));
    root.addEventListener('pointercancel', e => this.onPointerUp(e));
    this.observe();
    this.syncPicture();
    this.render();
    this.focusHeading();
    return this;
  }

  /** Hides the camp on this screen only. Nothing is closed for anyone else. byUser: false when the camp is taken down for the viewer (the GM closed it, access was turned off). */
  hide({restoreFocus = true, byUser = true} = {}) {
    if (!this.root) return;
    if (byUser) { try { this.onLeave?.(); } catch { /* the sync is optional */ } }
    for (const o of this.observers) { try { o.disconnect?.(); } catch { /* already gone */ } }
    this.observers = [];
    this.env.window?.removeEventListener?.('resize', this.onResize);
    this.env.document?.removeEventListener?.('visibilitychange', this.onVisibility);
    this.motion?.removeEventListener?.('change', this.onMotion);
    this.stopMedia(); // a hidden camp plays and downloads nothing
    this.root.remove();
    this.root = this.uiEl = this.img = this.picEl = null;
    this.view.imageFailed = false; this.view.posterFailed = false;
    this.view.cardId = null; this.view.pick = null; this.view.drawer = false; this.view.arrange = null; this.drag = null;
    const back = this.opener;
    this.opener = null;
    if (restoreFocus && back?.isConnected !== false) { try { back?.focus?.({preventScroll: true}); } catch { /* focus stays where it lands */ } }
  }

  /** The data changed (or the window resized): draw again, keeping scroll positions and focus. */
  refresh() { if (this.root) this.render(); }

  readLayering() {
    const doc = this.env.document, win = this.env.window ?? globalThis;
    const z = sel => { const el = doc.querySelector(sel); return el ? Number.parseInt(win.getComputedStyle(el).zIndex, 10) : NaN; };
    return {interfaceZs: INTERFACE_SELECTORS.map(z), canvasZ: Number.isFinite(z('#board')) ? z('#board') : 0};
  }

  // ---------- picture or video ----------
  reducedMotion() { try { return this.env.window?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true; } catch { return false; } }
  mediaPlan() {
    const c = this.cfg.camp, k = `${c.image}|${c.poster}`;
    if (this.failKey !== k) { this.failKey = k; this.view.imageFailed = false; this.view.posterFailed = false; } // a new file gets a fresh try
    return mediaPlan({image: c.image, poster: c.poster, reducedMotion: this.reducedMotion(), failed: {media: this.view.imageFailed, poster: this.view.posterFailed}});
  }
  /** Stops the one video there is: pause, drop its source so nothing keeps downloading, forget it. */
  stopMedia() {
    const el = this.img;
    if (el && String(el.tagName).toLowerCase() === 'video') {
      try { el.pause?.(); el.removeAttribute?.('src'); el.load?.(); } catch { /* already gone */ }
    }
    this.img?.remove?.();
    this.img = null; this.natural = null; this.mediaKey = '';
  }
  /** Plays only while the camp is on screen and the page is visible. Muted and looped; a refusal to play leaves the poster or first frame. */
  playVideo() {
    const v = this.img;
    if (!this.root || !v || String(v.tagName).toLowerCase() !== 'video' || this.media?.still || this.env.document?.hidden) return;
    try { Promise.resolve(v.play?.()).catch(() => {}); } catch { /* the first frame stays */ }
  }
  syncPicture() {
    if (!this.picEl) return;
    const plan = this.mediaPlan();
    this.media = plan;
    const key = `${plan.kind}|${plan.src}|${plan.poster}|${plan.still ? 1 : 0}`;
    if (plan.kind === 'none') { this.stopMedia(); this.picEl.replaceChildren?.(); return; }
    if (this.img && this.mediaKey === key) return;
    this.stopMedia();
    const doc = this.env.document;
    if (plan.kind === 'video') {
      const v = doc.createElement('video');
      v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.controls = false; v.preload = 'metadata'; v.disablePictureInPicture = true;
      for (const [k, val] of [['muted', ''], ['loop', ''], ['playsinline', ''], ['aria-hidden', 'true'], ['tabindex', '-1']]) v.setAttribute?.(k, val);
      v.className = 'agdt-camp-img agdt-camp-video';
      if (plan.poster) v.poster = plan.poster;
      v.addEventListener('loadedmetadata', () => {
        this.natural = {width: v.videoWidth, height: v.videoHeight}; this.layout();
        if (plan.still) { try { v.currentTime = 0.1; } catch { /* first frame stays */ } }
      });
      v.addEventListener('error', () => { this.view.imageFailed = true; this.syncPicture(); this.render(); });
      v.src = plan.src;
      this.picEl.replaceChildren(v);
      this.img = v;
    } else {
      const img = doc.createElement('img');
      img.alt = '';
      img.className = 'agdt-camp-img';
      img.addEventListener('load', () => { this.natural = {width: img.naturalWidth, height: img.naturalHeight}; this.layout(); });
      img.addEventListener('error', () => { if (plan.still) this.view.posterFailed = true; else this.view.imageFailed = true; this.syncPicture(); this.render(); });
      img.src = plan.src;
      this.picEl.replaceChildren(img);
      this.img = img;
    }
    this.mediaKey = key;
    this.playVideo();
  }

  // ---------- drawing ----------
  render() {
    if (!this.uiEl) return;
    if (this.drag?.moved) return; // never redraw under a dragging pointer; the drag draws once when it ends
    this.syncPicture();
    const snap = capture(this.uiEl, this.env.document?.activeElement);
    this.uiEl.innerHTML = this.html();
    bindRadioGroups(this.uiEl);
    restore(this.uiEl, snap);
    const pinsBefore = JSON.stringify(Object.entries(this.pins).map(([k, p]) => [k, p.pinned, p.edge]));
    this.layout();
    // Which places are pinned decides their "further left" text, so draw once more when it changed (layout does not depend on that text).
    if (JSON.stringify(Object.entries(this.pins).map(([k, p]) => [k, p.pinned, p.edge])) !== pinsBefore) {
      const snap2 = capture(this.uiEl, this.env.document?.activeElement);
      this.uiEl.innerHTML = this.html();
      bindRadioGroups(this.uiEl);
      restore(this.uiEl, snap2);
      this.layout({keepPins: true});
    }
    this.applyFocusNext();
  }

  applyFocusNext() {
    const sel = this.focusNext;
    if (!sel) return;
    this.focusNext = null;
    const el = first(this.uiEl, sel);
    try { el?.focus?.({preventScroll: true}); } catch { /* ignore */ }
  }
  focusHeading() {
    const el = first(this.uiEl, '#agdt-camp-h');
    try { (el ?? this.root)?.focus?.({preventScroll: true}); } catch { /* ignore */ }
  }

  obstructions() {
    const doc = this.env.document, win = this.env.window ?? globalThis, out = [];
    for (const sel of AVOID_SELECTORS) {
      for (const el of doc.querySelectorAll(sel)) {
        if (this.root?.contains(el)) continue;
        const style = win.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        out.push({left: r.left, top: r.top, right: r.right, bottom: r.bottom});
      }
    }
    return out;
  }

  /**
   * Sizes the picture and puts the panel, places, party and cards where the free area allows. Reads rectangles, writes inline positions.
   * F6: the picture is fitted to the free area below the band and never moves when a panel opens; the places and the party are kept in
   * what the open panel (drawer, Arrange panel, place card) leaves free, so no panel ever covers a place. A place that falls under a panel
   * is pinned to the panel's edge and says which way it lies, and stays a real button (in Arrange, a place that can still be dragged).
   */
  layout({keepPins = false} = {}) {
    const root = this.root, win = this.env.window ?? globalThis;
    if (!root) return;
    const W = root.clientWidth || win.innerWidth || 0, H = root.clientHeight || win.innerHeight || 0;
    this.viewport = {width: W, height: H};
    const fs = Number.parseFloat(win.getComputedStyle(root).fontSize) || 14;
    const narrow = W < NARROW;
    const free = safeArea({width: W, height: H}, this.obstructions(), {margin: GAP});
    const band = first(this.uiEl, '.agdt-camp-band');
    if (band) {
      band.style.left = `${free.l + GAP}px`; band.style.top = `${free.t + GAP}px`; band.style.right = `${Math.max(0, W - free.r) + GAP}px`;
    }
    const bandBottom = band ? band.offsetTop + band.offsetHeight + GAP : free.t + GAP;
    const area = {l: free.l, r: free.r, t: Math.min(bandBottom, free.b), b: free.b};
    const cfg = this.cfg;
    const geo = coverLayout({width: W, height: H, image: this.natural, focalX: cfg.camp.focalX, focalY: cfg.camp.focalY, free: area});
    if (this.img) Object.assign(this.img.style, {left: `${geo.ox}px`, top: `${geo.oy}px`, width: `${geo.iw}px`, height: `${geo.ih}px`});
    this.geo = geo; this.area = area;
    // Wide enough for a place's name (labels are at most 12rem) so a place at the edge never reaches under the sidebar.
    const pad = {x: 6.5 * fs, top: 1.8 * fs, bottom: 4.8 * fs};
    this.pad = pad;
    const put = (sel, style) => { const el = first(this.uiEl, sel); if (el) for (const [k, v] of Object.entries(style)) el.style[k] = v; return el; };
    const maxH = `${Math.max(0, area.b - area.t - GAP)}px`;
    const panels = [];
    if (narrow) {
      for (const sel of ['.agdt-camp-drawer', '.agdt-camp-list', '.agdt-camp-card', '.agdt-camp-unplaced', '.agdt-camp-arrange']) put(sel, {left: '', right: '', top: '', bottom: '', maxHeight: ''});
    } else {
      const right = {top: `${area.t}px`, right: `${W - area.r + GAP}px`, left: '', bottom: '', maxHeight: maxH};
      panels.push(put('.agdt-camp-drawer', right), put('.agdt-camp-arrange', right));
      put('.agdt-camp-list', {top: `${area.t}px`, left: `${area.l + GAP}px`, right: '', bottom: '', maxHeight: maxH});
      put('.agdt-camp-unplaced', {left: `${area.l + GAP}px`, bottom: `${H - area.b + GAP}px`, top: '', right: ''});
      // The place card docks on the side away from its place (F6), so it never covers the place it belongs to.
      const card = first(this.uiEl, '.agdt-camp-card');
      // A panel on the left stops above what Foundry draws in that column (the players list in the bottom left corner).
      const leftMax = width => `${Math.max(0, Math.min(area.b, ...this.obstructions().filter(o => o.left < area.l + GAP + width && o.right > area.l + GAP && o.top > area.t).map(o => o.top - GAP)) - area.t - GAP)}px`;
      const list = first(this.uiEl, '.agdt-camp-list');
      if (list) list.style.maxHeight = leftMax(list.offsetWidth || 22 * fs);
      if (card) {
        const p = this.context().v.places.find(x => x.id === this.view.cardId);
        const at = p ? placePin(p, geo, area, pad).x : (area.l + area.r) / 2;
        const side = at < (area.l + area.r) / 2 ? 'right' : 'left';
        Object.assign(card.style, side === 'right' ? {right: `${W - area.r + GAP}px`, left: ''} : {left: `${area.l + GAP}px`, right: ''}, {top: `${area.t}px`, bottom: '', maxHeight: side === 'right' ? maxH : leftMax(card.offsetWidth || 26 * fs)});
        card.dataset.side = side;
        panels.push(card);
      }
    }
    // What the open panels leave for the places and the party.
    const rootRect = root.getBoundingClientRect?.() ?? {left: 0, top: 0};
    const rects = panels.filter(Boolean).map(el => { const r = el.getBoundingClientRect?.(); return r && r.width > 0 ? {left: r.left - rootRect.left, right: r.right - rootRect.left} : null; }).filter(Boolean);
    const placeArea = reserveFor(area, rects, {gap: GAP, minWidth: 2 * pad.x + 4 * fs});
    const pgeo = squeezeLayout(geo, area, placeArea);
    this.placeArea = placeArea; this.pgeo = pgeo;
    const pins = {};
    const places = this.context().v.places;
    for (const el of this.uiEl.querySelectorAll('.agdt-camp-hs')) {
      const p = places.find(x => x.id === el.dataset.id);
      if (!p) continue;
      const pin = placePin(p, pgeo, placeArea, pad);
      pins[p.id] = pin;
      el.style.left = `${pin.x}px`; el.style.top = `${pin.y}px`;
    }
    if (!keepPins) this.pins = pins;
    // Outside Arrange, places squeezed beside a panel step apart so no label covers another (Arrange shows them exactly where they are).
    if (!this.view.arrange && pgeo !== geo) this.relaxPlaces(placeArea, fs);
    this.layoutParty({geo: pgeo, area: placeArea, fs, narrow});
  }

  relaxPlaces(area, fs) {
    const rootRect = this.root.getBoundingClientRect?.() ?? {left: 0, top: 0};
    const els = [...this.uiEl.querySelectorAll('.agdt-camp-hs')];
    const boxes = els.map(el => { const r = el.getBoundingClientRect?.(); return r && r.width > 0 ? {x: r.left - rootRect.left + r.width / 2, y: r.top - rootRect.top + r.height / 2, w: r.width, h: r.height} : null; });
    if (boxes.some(b => !b)) return;
    const moved = avoidOverlaps(boxes, [], area, {gap: 0.3 * fs});
    els.forEach((el, i) => { el.style.left = `${Number.parseFloat(el.style.left) + moved[i].x - boxes[i].x}px`; el.style.top = `${Number.parseFloat(el.style.top) + moved[i].y - boxes[i].y}px`; });
  }

  /** N1: the party on an arc round the fire, inside what the panels leave free; a strip along the bottom when there is no room. */
  layoutParty({geo, area, fs, narrow}) {
    const box = first(this.uiEl, '.agdt-camp-party');
    if (!box) return;
    const items = [...box.querySelectorAll('.agdt-camp-tok')];
    const ring = narrow ? {strip: true, points: []} : partyRing({n: items.length, focal: geo.focal, area, pad: {x: 4.5 * fs, y: 3 * fs}});
    box.dataset.strip = ring.strip ? '1' : '0';
    // The places stay where they are; the tokens step off them (and off each other) by the smallest shift.
    const rootRect = this.root.getBoundingClientRect?.() ?? {left: 0, top: 0};
    const boxOf = el => { const r = el.getBoundingClientRect?.(); return r && r.width > 0 ? {x: r.left - rootRect.left + r.width / 2, y: r.top - rootRect.top + r.height / 2, w: r.width, h: r.height} : null; };
    const fixed = ring.strip ? [] : [...this.uiEl.querySelectorAll('.agdt-camp-hs')].map(boxOf).filter(Boolean);
    const sized = ring.points.map((pt, i) => ({x: pt.x, y: pt.y, w: items[i]?.offsetWidth || 6 * fs, h: items[i]?.offsetHeight || 5 * fs}));
    const placed = ring.strip ? [] : avoidOverlaps(sized, fixed, area, {gap: 0.4 * fs});
    items.forEach((el, i) => {
      const pt = placed[i];
      if (pt) { el.style.left = `${pt.x}px`; el.style.top = `${pt.y}px`; } else { el.style.left = ''; el.style.top = ''; }
    });
    // A strip: under the band on a narrow screen (the panels there rise from the bottom), along the bottom for a big party.
    if (ring.strip) Object.assign(box.style, {left: `${area.l + GAP}px`, right: `${Math.max(0, this.viewport.width - area.r) + GAP}px`, ...(narrow ? {top: `${area.t}px`, bottom: ''} : {bottom: `${Math.max(0, this.viewport.height - area.b) + GAP}px`, top: ''})});
    else Object.assign(box.style, {left: '', right: '', bottom: '', top: ''});
  }

  observe() {
    const win = this.env.window ?? globalThis, doc = this.env.document;
    this.onResize = () => this.schedule();
    win.addEventListener?.('resize', this.onResize);
    this.onVisibility = () => { if (doc.hidden) { try { this.img?.pause?.(); } catch { /* ignore */ } } else this.playVideo(); };
    doc.addEventListener?.('visibilitychange', this.onVisibility);
    this.onMotion = () => { this.syncPicture(); this.render(); };
    this.motion = win.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
    this.motion?.addEventListener?.('change', this.onMotion);
    if (typeof win.ResizeObserver === 'function' || typeof globalThis.ResizeObserver === 'function') {
      const RO = win.ResizeObserver ?? globalThis.ResizeObserver;
      const ro = new RO(() => this.schedule());
      ro.observe(doc.documentElement);
      const watch = () => { for (const sel of AVOID_SELECTORS) for (const el of doc.querySelectorAll(sel)) if (!this.root?.contains(el)) ro.observe(el); };
      watch();
      this.observers.push(ro);
      if (typeof win.MutationObserver === 'function') { // the Dock or sidebar can be drawn after the camp opens
        const mo = new win.MutationObserver(() => { watch(); this.schedule(); });
        mo.observe(doc.body, {childList: true});
        this.observers.push(mo);
      }
    }
  }
  schedule() {
    if (this.frame) return;
    const raf = this.env.window?.requestAnimationFrame ?? globalThis.requestAnimationFrame ?? (fn => setTimeout(fn, 16));
    this.frame = raf(() => { this.frame = 0; if (this.root) this.render(); });
  }

  // ---------- events ----------
  onClick(event) {
    const t = event.target?.closest?.('[data-action]');
    if (!t || !this.root?.contains?.(t)) return;
    if (t.getAttribute('type') === 'submit') return; // the form's submit event handles Add to plan
    event.preventDefault?.();
    this.dispatch(t.dataset.action, t.dataset).catch(err => this.fail(err));
  }
  onSubmit(event) {
    event.preventDefault?.();
    if (event.target?.matches?.('[data-form="plan"]')) this.planAdd();
  }
  onBind(event, typing) {
    const num = event.target?.closest?.('[data-arrange]');
    if (num) { if (!typing) this.arrangeType(num.dataset.id, num.dataset.arrange, num.value); return undefined; } // committed when the field is left, not on every key
    const el = event.target?.closest?.('[data-bind]');
    if (!el) return;
    const bind = el.dataset.bind, value = el.type === 'checkbox' ? el.checked : el.value;
    if (bind === 'actorId') { this.plan.actorId = value; this.forms.delete(this.view.cardId); this.planError = ''; return this.render(); }
    this.form[bind] = value;
    this.planError = '';
    if (typing ? bind === 'level' : ['level', 'spell', 'effort', 'recipeId', 'professionId', 'spellUuid', 'useScroll'].includes(bind)) this.render(); // the time and gold line, and the fields an effort needs
  }
  onKey(event) {
    const pin = this.view.arrange ? event.target?.closest?.('[data-arrange-pin]') : null;
    if (pin && event.key?.startsWith?.('Arrow')) {
      event.preventDefault?.(); event.stopPropagation?.();
      this.arrangeNudge(pin.dataset.id, event.key, event.shiftKey === true);
      return;
    }
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    if (event.target?.tagName === 'SELECT') return; // Esc closes an open list first
    this.escape();
    event.preventDefault?.();
    event.stopPropagation?.(); // keep Foundry's main menu from opening on the same press
  }
  /** Esc closes the top layer; with nothing open it hides the camp on this screen only. */
  escape() {
    const step = escapeStep({card: this.view.cardId, drawer: this.view.drawer, arrange: Boolean(this.view.arrange)});
    if (step === 'card') return this.closeCard();
    if (step === 'drawer') return this.toggleDrawer(false);
    if (step === 'arrange') return this.arrangeCancel();
    // The same way out as Leave camp, so the GM's Esc in the quiet camp closes it for everyone too.
    return this.dispatch('hide').catch(err => this.fail(err));
  }

  fail(err) {
    this.env.ui?.notifications?.[err?.name === 'DowntimeRefusal' ? 'warn' : 'error']?.(err?.message ?? String(err));
    if (err?.name !== 'DowntimeRefusal') console.error(`${MODULE_ID} |`, err);
    this.render();
  }
  notify(kind, msg) { this.env.ui?.notifications?.[kind]?.(msg); }
  say(msg, kind = '') { this.view.msg = msg; this.view.msgKind = kind; }

  async dispatch(action, data = {}) {
    const s = this.view;
    switch (action) {
      case 'skip': { const el = first(this.uiEl, '#agdt-camp-places button'); el?.focus?.({preventScroll: true}); return undefined; }
      case 'hide': {
        if (s.arrange && !(await this.arrangeLeave())) return undefined;
        // The quiet camp the GM brought everyone to closes for everyone when the GM leaves it.
        const m = this.service.model();
        if (m.role === 'gm' && m.lobby?.campOpen && m.period?.status !== 'presented') {
          // A second GM cannot close it for everyone (only one GM writes): they still leave it on their own screen.
          try { await this.service.setCampOpen(false); } catch (err) { if (err?.name !== 'DowntimeRefusal') throw err; this.notify('warn', err.message); }
        }
        return this.hide();
      }
      case 'arrange': return this.arrangeStart();
      case 'arrange-pin': return undefined; // a press without a drag only focuses the place; the arrow keys and the panel move it
      case 'arrange-add': return this.arrangeChange(putOnPicture(s.arrange?.draft, data.id), {focus: `#agdt-arr-x-${data.id}`});
      case 'arrange-remove': return this.arrangeChange(takeOffPicture(s.arrange?.draft, data.id), {focus: `button[data-action="arrange-add"][data-id="${data.id}"]`});
      case 'arrange-cancel': return this.arrangeCancel();
      case 'arrange-save': return this.arrangeSave();
      case 'window': if (s.arrange && !(await this.arrangeLeave())) return undefined; return this.openWindow();
      case 'mode': if (s.arrange && !(await this.arrangeLeave())) return undefined; this.ui.set('camp-mode', data.type === 'list' ? 'list' : 'picture'); s.cardId = null; this.focusNext = `button[data-action="mode"][data-type="${data.type}"]`; return this.render();
      case 'days': s.bandOpen = !this.bandOpen(this.service.model()); this.focusNext = 'button[data-action="days"]'; return this.render();
      case 'token': this.plan.actorId = data.id; return this.toggleDrawer(true);
      case 'arrange-fold': if (s.arrange) { s.arrange.folded = !s.arrange.folded; this.focusNext = 'button[data-action="arrange-fold"]'; } return this.render();
      case 'drawer': return this.toggleDrawer(!s.drawer);
      case 'place': return this.openCard(data.id);
      case 'card-close': if (!data.keep) this.forms.delete(s.cardId); return this.closeCard();
      case 'freeday': s.pick = {actorId: data.id, n: Number(data.index)}; this.plan.actorId = data.id; s.cardId = null; s.drawer = false; this.say(''); this.render(); first(this.uiEl, '#agdt-camp-places button')?.focus?.({preventScroll: true}); return undefined;
      case 'chip': this.plan.actorId = data.id; return this.toggleDrawer(true);
      case 'draft-remove': this.plan.drafts.splice(Number(data.index), 1); this.say('Removed from the plan.'); return this.render();
      case 'submit': return this.submit();
      case 'request-cancel': {
        if (!(await confirmDialog('The GM will not see this request any more.', {title: 'Cancel this request?', yes: 'Cancel request', no: 'Keep request'}))) return undefined;
        await this.service.cancel(data.id); return this.render();
      }
      case 'req-approve': await this.gm.approve(data.id, false); return this.render();
      case 'req-adjust': await this.gm.approve(data.id, true); return this.render();
      case 'req-reject': await this.gm.reject(data.id); return this.render();
      case 'req-resolve': await this.gm.resolve(data.id); return this.render();
      case 'req-roll': await this.gm.roll(data.id); return this.render();
      case 'req-reroll': await this.gm.reroll(data.id); return this.render();
      case 'req-craft': await this.gm.craftNow(data.id); return this.render();
      case 'req-recipe': await this.gm.giveRecipe(data.id); return this.render();
      case 'req-xp': await this.gm.awardXp(data.id); return this.render();
      case 'req-spell': await this.gm.addSpell(data.id); return this.render();
      case 'camp-bring': await this.gm.bringToCamp(); return this.render();
      case 'release': await this.gm.release(); return this.render();
      case 'deliver': await this.gm.deliver(); return this.render();
      case 'cost-waive': await this.gm.waive(data.id); return this.render();
      case 'camp-close': await this.gm.closeCamp(); return this.render();
      case 'announce': await this.service.announce(data.id); this.notify('info', 'Announced to the table.'); return this.render();
      default: return undefined;
    }
  }

  // ---------- the GM's place editor ----------
  /** Starts the editor on a draft copy of the stored places. GM only (the service refuses a player's save as well). */
  arrangeStart() {
    const ctx = this.context();
    if (!ctx.v.gm || !ctx.ui.hasPicture || ctx.v.state !== 'ready') return undefined;
    const draft = startDraft(ctx.model.offered, this.cfg.camp.places);
    const s = this.view;
    s.arrange = {base: startDraft(ctx.model.offered, this.cfg.camp.places), draft, error: ''};
    s.cardId = null; s.drawer = false; s.pick = null; this.say('');
    this.focusNext = '#agdt-camp-arrange-h';
    return this.render();
  }
  /** Replaces the draft (a button, a nudge, a typed number). */
  arrangeChange(draft, {focus = null} = {}) {
    const a = this.view.arrange;
    if (!a || !draft) return undefined;
    a.draft = draft; a.error = '';
    if (focus) this.focusNext = focus;
    return this.render();
  }
  arrangeNudge(id, key, big) {
    const a = this.view.arrange;
    if (!a) return undefined;
    this.arrangeChange(nudgePlace(a.draft, id, key, big), {focus: `button[data-arrange-pin][data-id="${id}"]`});
    return undefined;
  }
  /** The numeric fallback. A value that is not a number from 0 to 100 is refused with a sentence and the field goes back to the draft's value. */
  arrangeType(id, axis, text) {
    const a = this.view.arrange;
    if (!a) return undefined;
    const r = setCoordinate(a.draft, id, axis, text);
    if (!r.ok) { a.error = r.error; this.focusNext = `#agdt-arr-${axis}-${id}`; return this.render(); }
    return this.arrangeChange(r.draft);
  }
  /** Moves one place while the pointer drags it: only that button and the two number fields change; the window is drawn once when the drag ends. */
  arrangeMove(id, at) {
    const a = this.view.arrange;
    if (!a?.draft[id]) return;
    const next = movePlace(a.draft, id, at);
    if (next === a.draft) return;
    a.draft = next; a.error = '';
    const p = next[id], el = first(this.uiEl, `button[data-arrange-pin][data-id="${id}"]`);
    if (el && this.geo && this.area) {
      const pin = placePin(p, this.pgeo ?? this.geo, this.placeArea ?? this.area, this.pad ?? {x: 0, top: 0, bottom: 0});
      this.pins[id] = pin;
      el.style.left = `${pin.x}px`; el.style.top = `${pin.y}px`;
    }
    for (const axis of ['x', 'y']) { const f = first(this.uiEl, `#agdt-arr-${axis}-${id}`); if (f) f.value = String(p[axis]); }
    const dirty = isDirty(a.base, a.draft);
    const status = first(this.uiEl, '#agdt-arr-status'); if (status) status.textContent = dirty ? 'Unsaved changes' : '';
    const save = first(this.uiEl, 'button[data-action="arrange-save"]'); if (save) save.disabled = !dirty;
  }
  /** Asks before the edits are thrown away. True when it is fine to leave (nothing changed, or the GM chose Discard changes). */
  async arrangeLeave() {
    const a = this.view.arrange;
    if (!a) return true;
    if (isDirty(a.base, a.draft) && (await this.confirmDiscard()) !== true) return false;
    this.view.arrange = null; this.drag = null;
    return true;
  }
  async arrangeCancel() {
    if (!(await this.arrangeLeave())) return undefined;
    this.focusNext = 'button[data-action="arrange"]';
    return this.render();
  }
  async arrangeSave() {
    const a = this.view.arrange;
    if (!a) return undefined;
    if (!isDirty(a.base, a.draft)) return undefined;
    const problem = draftProblem(a.draft);
    if (problem) { a.error = problem; return this.render(); }
    try {
      await this.service.saveConfig(savePatch(a.draft));
    } catch (err) {
      a.error = err?.message ?? String(err); // the draft stays, nothing is lost
      return this.render();
    }
    this.view.arrange = null; this.drag = null;
    this.say('Places saved.');
    this.notify('info', 'Camp places saved.');
    this.focusNext = 'button[data-action="arrange"]';
    return this.render();
  }

  onPointerDown(event) {
    if (!this.view.arrange || (event.button !== undefined && event.button !== 0)) return;
    const el = event.target?.closest?.('[data-arrange-pin]');
    if (!el || !this.root?.contains?.(el)) return;
    const id = el.dataset.id, pin = this.pins[id], rect = this.root.getBoundingClientRect?.() ?? {left: 0, top: 0};
    this.drag = {id, pointerId: event.pointerId, el, sx: event.clientX, sy: event.clientY, dx: event.clientX - rect.left - (pin?.x ?? 0), dy: event.clientY - rect.top - (pin?.y ?? 0), moved: false};
    try { el.setPointerCapture?.(event.pointerId); } catch { /* the move events still arrive */ }
  }
  onPointerMove(event) {
    const d = this.drag;
    if (!d || (event.pointerId !== undefined && d.pointerId !== undefined && event.pointerId !== d.pointerId)) return;
    if (!d.moved && Math.hypot(event.clientX - d.sx, event.clientY - d.sy) < DRAG_SLOP) return;
    d.moved = true;
    event.preventDefault?.();
    const rect = this.root?.getBoundingClientRect?.() ?? {left: 0, top: 0};
    const at = pointToPercent({x: event.clientX - rect.left - d.dx, y: event.clientY - rect.top - d.dy}, this.pgeo ?? this.geo);
    if (at) this.arrangeMove(d.id, at);
  }
  onPointerUp(event) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    try { d.el?.releasePointerCapture?.(d.pointerId); } catch { /* released already */ }
    if (!d.moved) return;
    this.focusNext = `button[data-arrange-pin][data-id="${d.id}"]`;
    this.render();
  }

  toggleDrawer(open) {
    const s = this.view;
    s.drawer = open;
    if (open) { s.cardId = null; this.focusNext = '#agdt-camp-drawer-h'; } else this.focusNext = 'button[data-action="drawer"]:not([data-id])';
    return this.render();
  }

  openCard(id) {
    const s = this.view;
    this.trigger = `button[data-action="place"][data-id="${id}"]`;
    s.cardId = id; s.drawer = false; this.planError = ''; this.say('');
    const form = this.form;
    if (s.pick) { form.start = String(s.pick.n); this.plan.actorId = s.pick.actorId; }
    this.focusNext = '#agdt-camp-card-h';
    return this.render();
  }
  closeCard() {
    const s = this.view;
    s.cardId = null; s.pick = null; this.planError = '';
    this.focusNext = this.trigger;
    return this.render();
  }

  planAdd() {
    const m = this.service.model(), ch = m.characters.find(x => x.actorId === this.plan.actorId) ?? m.characters[0];
    if (ch) this.plan.actorId = ch.actorId;
    if (!ch || !this.view.cardId) return;
    const f = this.form;
    const form = {...f, start: f.start || String(freeSlots(ch, this.plan.drafts)[0] ?? '')};
    const act = m.offered.find(a => a.id === form.activityId);
    const ctx = optionsFor(this.plan, this.service, {rev: m.rev, actorId: ch.actorId, activity: act}, () => this.render());
    const r = checkPlanEntry({character: ch, offered: m.offered, drafts: this.plan.drafts, form, settings: m.settings, max: m.period.maxActivities, ctx});
    if (!r.ok) { this.planError = r.error; return this.render(); }
    this.plan.drafts.push(r.entry);
    this.forms.delete(this.view.cardId);
    this.view.pick = null; this.planError = '';
    this.say(`Added ${r.entry.name} to your plan. Submit to GM when you are ready.`);
    const trigger = this.trigger;
    this.view.cardId = null;
    this.focusNext = trigger;
    return this.render();
  }

  async submit() {
    if (!this.plan.drafts.length) { this.say('Nothing to send yet. Pick a place in camp and add an activity.', 'err'); return this.render(); }
    // Entries are grouped by the character they were planned for; each goes through the same request call as in the window.
    const failed = [];
    for (const id of [...new Set(this.plan.drafts.map(d => d.actorId ?? this.plan.actorId))]) {
      const mine = this.plan.drafts.filter(d => (d.actorId ?? this.plan.actorId) === id);
      const all = [...mine], r = await submitDrafts(this.service, id, mine); // submitDrafts removes what was sent from `mine`
      for (const d of all) if (!mine.includes(d)) this.plan.drafts.splice(this.plan.drafts.indexOf(d), 1);
      failed.push(...r.failed);
    }
    if (failed.length) { this.say(`${failed.join(' ')} The rest stay in your plan.`, 'err'); this.notify('warn', 'Some activities could not be sent. They are still in your plan.'); }
    else { this.say('Sent to the GM. You will see the answer here.'); this.notify('info', 'Sent to the GM.'); }
    return this.render();
  }
}
