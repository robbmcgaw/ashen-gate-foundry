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
import {confirmDialog} from './ag-dialogs.mjs';
import {capture, restore} from './keep-view.mjs';
import {campView} from './camp-model.mjs';
import {campHtml} from './camp-view.mjs';
import {checkPlanEntry, createPlanStore, submitDrafts, planCostFor, freeSlots} from './plan.mjs';
import {createGmActions} from './gm-actions.mjs';
import {mediaPlan} from './camp-media.mjs';
import {safeArea, coverLayout, placePin, resolveMode, campLayering, escapeStep} from './camp-geometry.mjs';

/** Foundry's own interface, as the rectangles to keep clear. Other modules can mark a piece of their interface with data-ag-camp-avoid. */
export const AVOID_SELECTORS = Object.freeze(['.agm-dock', '#scene-controls', '#scene-navigation', '#hotbar', '#players', '#sidebar', '[data-ag-camp-avoid]']);
/** Where Foundry's interface sits in z order: #interface and its regions. */
export const INTERFACE_SELECTORS = Object.freeze(['#interface', '#ui-left', '#ui-middle', '#ui-right', '#ui-top', '#ui-bottom']);
export const NARROW = 640;
const GAP = 8;

const blankForm = () => ({activityId: '', start: '', span: '', details: '', spell: '', level: '', what: '', effort: ''});
const first = (root, sel) => root?.querySelector?.(sel) ?? null;

export class CampOverlay {
  /** deps: {service, plan (shared plan store), openWindow(), env (defaults to globals: document, window, game, ui)} */
  constructor(deps = {}) {
    this.service = deps.service;
    this.plan = deps.plan ?? createPlanStore();
    this.openWindow = deps.openWindow ?? (async () => {});
    this.gm = deps.gm ?? createGmActions({service: this.service, notify: (kind, msg) => this.notify(kind, msg), openOutcome: deps.openOutcome ?? null});
    this.onLeave = null; // set by the camp sync: called when the viewer leaves on their own
    this.env = deps.env ?? globalThis;
    this.ui = uiState(MODULE_ID, {userId: this.env.game?.user?.id});
    this.view = {drawer: false, cardId: null, pick: null, msg: '', msgKind: '', bandOpen: true, imageFailed: false, posterFailed: false};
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
    const v = campView({model, cfg, drafts: this.plan.drafts});
    const ch = model.characters.find(x => x.actorId === this.plan.actorId) ?? model.characters[0] ?? null;
    if (ch) this.plan.actorId = ch.actorId;
    if (this.view.cardId && !model.offered.some(a => a.id === this.view.cardId)) this.view.cardId = null; // the period changed under the card
    const act = model.offered.find(a => a.id === this.view.cardId);
    const form = this.form;
    const plan = this.mediaPlan();
    const hasPicture = plan.kind !== 'none';
    const mode = resolveMode({stored: this.ui.get('camp-mode', null), width: this.viewport.width, hasPicture});
    const pictureNote = plan.note;
    return {
      v, model, form, drafts: this.plan.drafts, actorId: this.plan.actorId, planError: this.planError, pins: this.pins,
      ...planCostFor(act, form, cfg),
      ui: {...this.view, mode, hasPicture, pictureNote},
    };
  }
  html() { return campHtml(this.context()); }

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
    this.view.cardId = null; this.view.pick = null; this.view.drawer = false;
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
    if (!this.root || !v || String(v.tagName).toLowerCase() !== 'video' || this.plan?.still || this.env.document?.hidden) return;
    try { Promise.resolve(v.play?.()).catch(() => {}); } catch { /* the first frame stays */ }
  }
  syncPicture() {
    if (!this.picEl) return;
    const plan = this.mediaPlan();
    this.plan = plan;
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

  /** Sizes the picture and puts the panel, places and cards where the free area allows. Reads rectangles, writes inline positions. */
  layout({keepPins = false} = {}) {
    const root = this.root, doc = this.env.document, win = this.env.window ?? globalThis;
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
    const pad = {x: 5.5 * fs, top: 1.8 * fs, bottom: 4.2 * fs};
    const pins = {};
    for (const el of this.uiEl.querySelectorAll('.agdt-camp-hs')) {
      const p = this.context().v.places.find(x => x.id === el.dataset.id);
      if (!p) continue;
      const pin = placePin(p, geo, area, pad);
      pins[p.id] = pin;
      el.style.left = `${pin.x}px`; el.style.top = `${pin.y}px`;
    }
    if (!keepPins) this.pins = pins;
    const put = (sel, style) => { const el = first(this.uiEl, sel); if (el) for (const [k, v] of Object.entries(style)) el.style[k] = v; return el; };
    const maxH = `${Math.max(0, area.b - area.t - GAP)}px`;
    if (narrow) {
      for (const sel of ['.agdt-camp-drawer', '.agdt-camp-list', '.agdt-camp-card', '.agdt-camp-unplaced']) put(sel, {left: '', right: '', top: '', bottom: '', maxHeight: ''});
    } else {
      put('.agdt-camp-drawer', {top: `${area.t}px`, right: `${W - area.r + GAP}px`, left: '', bottom: '', maxHeight: maxH});
      put('.agdt-camp-list', {top: `${area.t}px`, left: `${area.l + GAP}px`, right: '', bottom: '', maxHeight: maxH});
      put('.agdt-camp-unplaced', {left: `${area.l + GAP}px`, bottom: `${H - area.b + GAP}px`, top: '', right: ''});
      const card = first(this.uiEl, '.agdt-camp-card');
      if (card) {
        const hs = first(this.uiEl, `.agdt-camp-hs[data-id="${this.view.cardId}"]`);
        const hx = hs ? Number.parseFloat(hs.style.left) : (area.l + area.r) / 2, hy = hs ? Number.parseFloat(hs.style.top) : (area.t + area.b) / 2;
        const w = card.offsetWidth, h = card.offsetHeight;
        let left = hx + 3 * fs;
        if (left + w > area.r) left = hx - 3 * fs - w;
        left = Math.max(area.l + GAP, left);
        const top = Math.min(Math.max(hy - h / 2, area.t), Math.max(area.t, area.b - h));
        Object.assign(card.style, {left: `${left}px`, top: `${top}px`, right: '', bottom: '', maxHeight: maxH});
      }
    }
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
    const el = event.target?.closest?.('[data-bind]');
    if (!el) return;
    const bind = el.dataset.bind, value = el.value;
    if (bind === 'actorId') { this.plan.actorId = value; this.forms.delete(this.view.cardId); this.planError = ''; return this.render(); }
    this.form[bind] = value;
    this.planError = '';
    if (typing ? bind === 'level' : ['level', 'spell', 'effort'].includes(bind)) this.render(); // the time and gold line, and the fields an effort needs
  }
  onKey(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    if (event.target?.tagName === 'SELECT') return; // Esc closes an open list first
    this.escape();
    event.preventDefault?.();
    event.stopPropagation?.(); // keep Foundry's main menu from opening on the same press
  }
  /** Esc closes the top layer; with nothing open it hides the camp on this screen only. */
  escape() {
    const step = escapeStep({card: this.view.cardId, drawer: this.view.drawer});
    if (step === 'card') return this.closeCard();
    if (step === 'drawer') return this.toggleDrawer(false);
    return this.hide();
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
      case 'hide': return this.hide();
      case 'window': return this.openWindow();
      case 'mode': this.ui.set('camp-mode', data.type === 'list' ? 'list' : 'picture'); s.cardId = null; this.focusNext = `button[data-action="mode"][data-type="${data.type}"]`; return this.render();
      case 'days': s.bandOpen = !s.bandOpen; this.focusNext = 'button[data-action="days"]'; return this.render();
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
      case 'release': await this.gm.release(); return this.render();
      case 'deliver': await this.gm.deliver(); return this.render();
      case 'camp-close': await this.gm.closeCamp(); return this.render();
      case 'announce': await this.service.announce(data.id); this.notify('info', 'Announced to the table.'); return this.render();
      default: return undefined;
    }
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
    const r = checkPlanEntry({character: ch, offered: m.offered, drafts: this.plan.drafts, form, settings: m.settings, max: m.period.maxActivities});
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
