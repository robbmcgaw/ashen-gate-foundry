/**
 * Screen helpers for the docks (Manager 0.82.0; the Dock 0.2.0 serves both profiles). Presentation only: nothing is written, no document, permission or flag
 * changes. The state these functions read is already resolved for the current user's profile (state.js), so the same code serves a player's view and a GM's own view
 * (which hides nothing unless the GM chose to).
 *
 *  1. Players list: `body.agm-hide-players` hides the bottom-left players / latency / FPS panel (`#players`, unconfirmed V14 id)
 *     through styles/player-dock.css. Only a class is toggled; the element is neither moved nor removed, so Foundry keeps
 *     updating it.
 *  2. Scene controls under the dock: the existing `#scene-controls` element is NOT rebuilt or re-parented. While the setting
 *     is on, `body.agm-controls-docked` makes the stylesheet re-anchor it with position:fixed beneath the dock, and this code
 *     only measures the dock and the controls and publishes `--agm-dock-h` / `--agm-controls-h` on <html> so the stylesheet can
 *     stack them (a ResizeObserver, feature-detected, keeps the numbers current). Tool buttons, the active-tool highlight and
 *     flyout sub-tools stay Foundry's own, with their handlers intact. When the setting goes off, the class and variables are
 *     removed and Foundry's layout returns by itself.
 *  3. (Dock 0.2.1) Two rows: docked, the stylesheet lays Foundry's two menus out as rows, the group buttons on top and the open group's tools below
 *     (styles/player-dock.css). No script touches the buttons: nothing is hidden, moved or reordered here, so the tab order is the DOM order (groups, then
 *     tools). WHICH groups and tools exist is decided by the scene tool policy (tool-policy.js / scene-tools.js) in the data layer through
 *     `getSceneControlButtons`. Same for the player and the GM profile.
 *  4. (0.85.0, 0.85.3) Scene navigation: left exactly where Foundry (or Monk's Scene Navigation) puts it. Only when the dock is in
 *     the top-left corner AND the navigation's own rect would overlap the dock column (dock plus docked controls) are
 *     `body.agm-nav-offset` and `--agm-nav-shift` set, moving it right by the overlap and nothing more. Never set on the navigation element itself. Nothing is reserved above, below or for its
 *     expanded scene list, and in any other corner nothing is touched. (0.83.0's "bottom-left stack" setting was reverted.)
 *     (0.85.4) The real cause of a bar stuck far from the left: core's #ui-left reserves `--control-columns` control-column
 *     widths in #ui-left-column-1 (width = n*32px + (n-1)*8px) and the bar lives in #ui-left-column-2 after that block.
 *     SceneControls#setPosition sets n = ceil(tools*40 / #scene-controls-tools.clientHeight) + 1 inline on #ui-left, so the one-row
 *     docked controls (height about 32px) make n large (8 = 312px) while the controls themselves are position:fixed elsewhere.
 *     player-dock.css collapses that column while body.agm-controls-docked. The bar is found with getElementById/querySelector,
 *     never by assuming its parent; `data-agm-nav-parent` on <body> names the parent id.
 *  5. User Configuration (0.85.0 toggle): `foundry.applications.sheets.UserConfig` (ApplicationV2, `{document: user}`, confirmed in
 *     Foundry 14.367). The open window is found in the core registry `foundry.applications.instances` (instance of that class,
 *     `document === game.user`, `rendered`), so the state is the real one: the first press opens, the next press calls its
 *     `close()`, and closing it any other way (its own X) simply makes it not found. The older global `UserConfig` is the fallback
 *     for opening only. It never throws.
 */
export const PLAYERS_LIST_CLASS = 'agm-hide-players';
export const CONTROLS_DOCKED_CLASS = 'agm-controls-docked';
export const CONTROLS_SELECTOR = '#scene-controls';
export const NAV_OFFSET_CLASS = 'agm-nav-offset';
/** Diagnostic on <body>: present (value in px) only while Manager is nudging the navigation. */
export const NAV_ATTR = 'data-agm-nav-shift';
/** Diagnostic on <body> (0.85.4): the id (else the tag name) of the scene navigation's parent element, so it shows where the bar lives. */
export const NAV_PARENT_ATTR = 'data-agm-nav-parent';
/** V14 (14.367) id first, the V11 to V13 id second. The one place that names the scene navigation. */
export const NAVIGATION_SELECTORS = Object.freeze(['#scene-navigation', '#navigation']);  // Monk's Scene Navigation keeps #scene-navigation (adds .monks-navigation)

export const shouldHidePlayersList = ({ setting }) => setting === true;
export const shouldDockControls = ({ setting, dockShown }) => setting === true && dockShown === true;
/** 0.85.0: the scene navigation is nudged only for a player whose dock is showing in the top-left corner. */
export const shouldOffsetNavigation = ({ corner, dockShown }) => dockShown === true && corner === 'top-left';
export const NAV_GAP_PX = 8;
export const NAV_EDGE_PX = 8;

/** The scene navigation element (the only place that knows its selector), or null. */
export function sceneNavigationElement(doc) {
  for (const selector of NAVIGATION_SELECTORS) {
    try { const el = doc?.querySelector?.(selector); if (el) return el; } catch { /* try the next selector */ }
  }
  return null;
}

/** Adds or removes a class on <body>; works with classList.toggle or, failing that, add/remove. Returns true when it is set. */
export function setBodyClass(doc, name, on) {
  const list = doc?.body?.classList;
  if (!list) return false;
  if (typeof list.toggle === 'function') list.toggle(name, Boolean(on));
  else if (on) list.add?.(name); else list.remove?.(name);
  return Boolean(on);
}

/** Players list: hide for a non-GM player while the setting is on. Idempotent; live. */
export function applyPlayersList({ game, doc, state }) {
  return setBodyClass(doc, PLAYERS_LIST_CLASS, shouldHidePlayersList({ setting: state?.hidePlayersList === true }));
}

/** The hook on <body> that styles/player-dock.css reads to hide the Actors-sidebar launcher group (0.107.0). */
export const LAUNCHERS_HIDDEN_ATTR = 'data-agm-hide-launchers';
/** The shared kit launcher group (every module's ag-launchers.mjs mounts its button in it). Read as an id only; no module's code is touched. */
export const LAUNCHER_GROUP_ID = 'ashen-gate-launchers';
/** The dock's own Ashen Gate button: where keyboard focus goes if it was on a launcher that just hid. */
const DOCK_ASHEN_BUTTON = '[data-agm-dock="ashen-gate"]';

/**
 * Launcher group in the Actors sidebar (0.107.0): hidden for a non-GM while the player dock is showing (a minimized dock still counts as
 * showing: its handle is there and the Ashen Gate menu is one press away) and the GM Setup switch is on. Anything else leaves the launchers as they are.
 */
export function shouldHideLaunchers({ isGM, dockShown, setting }) { return !isGM && dockShown === true && setting === true; }

/**
 * Sets or clears the hook on <body>. Idempotent; live. The hiding itself is CSS (display: none on the group), so the group leaves no gap, drops out of the
 * tab order and the accessibility tree, and reappears the moment the hook is cleared. If keyboard focus was on a launcher, it moves to the dock's Ashen Gate
 * button (else it is released) so focus is never left on a hidden control. Returns true when the launchers are hidden.
 */
export function applyLauncherHiding({ game, doc, dockShown, state }) {
  const hide = shouldHideLaunchers({ isGM: Boolean(game?.user?.isGM), dockShown, setting: state?.hideLaunchersWithDock === true });
  try {
    const body = doc?.body;
    if (!body) return hide;
    if (!hide) { body.removeAttribute?.(LAUNCHERS_HIDDEN_ATTR); return false; }
    const active = doc.activeElement;
    const group = doc.getElementById?.(LAUNCHER_GROUP_ID) ?? null;
    if (body.getAttribute?.(LAUNCHERS_HIDDEN_ATTR) !== '') body.setAttribute?.(LAUNCHERS_HIDDEN_ATTR, '');
    if (active && group?.contains?.(active)) {
      const target = doc.querySelector?.(DOCK_ASHEN_BUTTON);
      if (target?.focus) target.focus(); else active.blur?.();
    }
  } catch (error) { console.warn('[ashen-gate-dock] Launchers not updated', error); }
  return hide;
}

/** Variables published for the transformed containing block of #scene-controls (0.2.4); all cleared with the rest. */
export const UI_VARS = Object.freeze(['--agm-ui-scale', '--agm-ui-x', '--agm-ui-y', '--agm-ui-h']);

/**
 * The nearest ancestor of the controls that is their containing block because of a transform (or perspective / filter), else null. In V14 this is `section#ui-left`,
 * which carries `transform: scale(uiScale)`: a position:fixed descendant is then positioned and sized in THAT box's pixels, not the viewport's.
 */
export function scaledAncestor({ doc, win = globalThis.window ?? globalThis, controls }) {
  try {
    const view = typeof win?.getComputedStyle === 'function' ? win : doc?.defaultView;
    for (let a = controls?.parentElement; a && a !== doc?.body && a !== doc?.documentElement; a = a.parentElement) {
      const cs = view?.getComputedStyle?.(a);
      if (!cs) return controls?.closest?.('#ui-left') ?? null;
      if ([cs.transform, cs.perspective, cs.filter].some(v => v && v !== 'none')) return a;
    }
  } catch { /* treated as not transformed */ }
  return null;
}

/**
 * (0.2.4) How a viewport pixel maps into the controls' containing block: `viewport = origin + scale * local` for a pure scale, whatever its transform-origin. The scale
 * is the box's drawn width over its layout width (the matrix `a` is the fallback); the origin is the drawn box's top-left; `height` is the layout (unscaled) height.
 * Returns null when there is no transformed block or it is the identity (scale 1 at 0,0), so at interface scale 1 nothing is published and the stylesheet's fallbacks
 * reproduce the 0.2.3 placement exactly. Re-parenting the controls out of #ui-left was NOT chosen: core styles and re-inserts them by id inside #ui-left
 * (ApplicationV2 render), so moving them would fight Foundry; Foundry's element, ids and handlers are untouched.
 */
export function measureContainingBlock({ doc, win = globalThis.window ?? globalThis, controls }) {
  const block = scaledAncestor({ doc, win, controls });
  if (!block) return null;
  let r = null, scale = NaN;
  try { r = block.getBoundingClientRect?.() ?? null; } catch { r = null; }
  const ow = Number(block.offsetWidth);
  if (r && Number.isFinite(r.width) && r.width > 0 && ow > 0) scale = r.width / ow;
  if (!(scale > 0)) {
    try {
      const m = /^matrix\(\s*([-\d.e]+)/.exec((win?.getComputedStyle ?? doc?.defaultView?.getComputedStyle)?.call(win?.getComputedStyle ? win : doc.defaultView, block)?.transform ?? '');
      if (m) scale = Math.abs(Number(m[1]));
    } catch { /* scale stays unknown */ }
  }
  if (!(scale > 0) || !Number.isFinite(scale)) return null;
  scale = Math.round(scale * 10000) / 10000;
  const x = r && Number.isFinite(r.left) ? Math.round(r.left * 100) / 100 : 0, y = r && Number.isFinite(r.top) ? Math.round(r.top * 100) / 100 : 0;
  const height = Number(block.clientHeight) || Number(block.offsetHeight) || (r && Number.isFinite(r.height) ? r.height / scale : 0);
  if (scale === 1 && x === 0 && y === 0) return null;
  if (!(height > 0)) return null;
  return { scale, x, y, height: Math.round(height * 100) / 100 };
}

/** Body attribute naming the profile ('player' | 'gm') that owns the shared docked state (class, corner, variables). */
export const OWNER_ATTR = 'data-agm-dock-owner';

/**
 * Keeps the layout numbers for the dock group. `enable({dock, corner, controls})` / `disable()` are idempotent; `measure()`
 * re-reads the sizes (call it after a render of the dock or the controls). `enable` always records the corner on <body>
 * (`data-agm-dock-corner`), whatever else is on; `controls` also docks the scene controls as two rows under the dock; a top-left dock also
 * slides the scene navigation to its right. `owner` ('player' | 'gm') is recorded on <body>; `disable(owner)` does nothing while the other profile owns the state.
 */
export function createControlsLayout({ doc, win = globalThis.window ?? globalThis }) {
  let observer = null, styleWatch = null, on = false, dockEl = null, corner = 'top-left', controlsOn = false, navShift = 0, pull = false, resizeBound = false;
  const root = () => doc?.documentElement ?? null;
  // Skips a write that changes nothing, so the style observer (watch) cannot loop on our own measurements.
  const setVar = (name, value) => { try { const style = root()?.style; if (style?.getPropertyValue?.(name) === value) return; style?.setProperty?.(name, value); } catch { /* the stylesheet falls back to 0 */ } };
  const clearVars = () => { try { for (const name of ['--agm-dock-h', '--agm-controls-h', '--agm-controls-w', '--agm-dock-w', '--agm-nav-shift', '--agm-dock-x', '--agm-dock-y', ...UI_VARS]) root()?.style?.removeProperty?.(name); } catch { /* nothing to clear */ } };
  const controls = () => { try { return doc?.querySelector?.(CONTROLS_SELECTOR) ?? null; } catch { return null; } };
  const rect = el => { try { return el?.getBoundingClientRect?.() ?? null; } catch { return null; } };
  const px = el => { const h = rect(el)?.height; return Number.isFinite(h) ? Math.round(h) : 0; };
  const topLeftDock = () => shouldOffsetNavigation({ corner, dockShown: on });
  const finite = n => Number.isFinite(n);
  /** Publishes (or clears) the containing block's scale, origin and height; see measureContainingBlock. */
  function publishBlock() {
    const b = measureContainingBlock({ doc, win, controls: controls() });
    if (!b) { try { for (const name of UI_VARS) root()?.style?.removeProperty?.(name); } catch { /* nothing to clear */ } return; }
    setVar('--agm-ui-scale', String(b.scale)); setVar('--agm-ui-x', `${b.x}px`); setVar('--agm-ui-y', `${b.y}px`); setVar('--agm-ui-h', `${b.height}px`);
  }
  // The shared body state (docked class, corner attribute, variables) belongs to one profile at a time. The GM and the player dock each have their own layout
  // object, so the owner lives on the body, where both can read it.
  const currentOwner = () => { try { return doc?.body?.getAttribute?.(OWNER_ATTR) || null; } catch { return null; } };
  const setOwner = owner => { try { if (owner) doc?.body?.setAttribute?.(OWNER_ATTR, owner); else doc?.body?.removeAttribute?.(OWNER_ATTR); } catch { /* diagnostic and guard only */ } };
  function measure() {
    if (!on && !pull) return false;
    let groupRight = null;
    if (on) {
      const d = rect(dockEl), c = controlsOn ? rect(controls()) : null;
      if (controlsOn) publishBlock(); else { try { for (const name of UI_VARS) root()?.style?.removeProperty?.(name); } catch { /* nothing to clear */ } }
      setVar('--agm-dock-h', `${px(dockEl)}px`);
      setVar('--agm-controls-h', `${px(controls())}px`);
      // The controls' width, so right corners can place them by `left` (position:fixed inside the transformed #ui-left is positioned from #ui-left's box, never the viewport: `right` is wrong there).
      const cw = rect(controls())?.width;
      setVar('--agm-controls-w', `${finite(cw) ? Math.ceil(cw) : 0}px`);
      const left = finite(d?.left) ? d.left : 0;
      groupRight = Math.max(finite(d?.right) ? d.right : 0, finite(c?.right) ? c.right : 0);
      setVar('--agm-dock-w', `${Math.max(0, Math.round(groupRight - left))}px`);
      // A dock moved by hand (corner 'custom'): the docked controls follow it from its measured position.
      if (corner === 'custom') { setVar('--agm-dock-x', `${finite(d?.left) ? Math.round(d.left) : 0}px`); setVar('--agm-dock-y', `${finite(d?.top) ? Math.round(d.top) : 0}px`); }
    }
    measureNav(groupRight);
    return true;
  }
  /**
   * Scene navigation (0.85.3). Its natural position is read with our class off (never from its own shifted position), then:
   *  - always (collision rule): a top-left dock whose column would overlap it pushes it right by the overlap plus NAV_GAP_PX;
   *  - when "Pull the scene navigation to the left" is on: its left edge goes to the right edge of the dock column (top-left
   *    dock), else just right of core's scene-controls column, else NAV_EDGE_PX from the screen edge (controls docked elsewhere
   *    or hidden). Pulling only moves it left, except that overlapping the dock or the controls still pushes it right.
   * The shift is a `translate` in the navigation's own (interface-scaled) pixels, so its folder menus, positioned relative to
   * it, travel with it. Nothing is ever set on the element itself.
   */
  function measureNav(groupRight) {
    const nav = sceneNavigationElement(doc);
    try {
      const parent = nav?.parentElement ?? nav?.parentNode ?? null;
      if (parent) doc.body?.setAttribute?.(NAV_PARENT_ATTR, String(parent.id || parent.tagName || 'unknown').toLowerCase());
      else doc.body?.removeAttribute?.(NAV_PARENT_ATTR);
    } catch { /* diagnostic only */ }
    const release = () => { navShift = 0; setBodyClass(doc, NAV_OFFSET_CLASS, false); try { root()?.style?.removeProperty?.('--agm-nav-shift'); doc.body?.removeAttribute?.(NAV_ATTR); } catch { /* nothing set */ } };
    if (!topLeftDock() && !pull) { release(); return; }
    setBodyClass(doc, NAV_OFFSET_CLASS, false);   // natural position: our rule off
    const r = rect(nav);
    if (!r || !finite(r.left)) { release(); return; }
    const ow = Number(nav.offsetWidth);
    const scale = ow > 0 && r.width > 0 ? r.width / ow : 1; // any ancestor scale (#ui-left / #ui-middle use the interface scale), read from the bar itself
    let shift = 0;
    const collide = topLeftDock() && finite(groupRight) ? groupRight + NAV_GAP_PX - r.left : 0;
    if (collide > 0) shift = collide / scale;
    if (pull) {
      let target = null, edge = false;
      if (topLeftDock() && finite(groupRight)) target = groupRight + NAV_GAP_PX;
      else {
        const c = !controlsOn ? rect(controls()) : null;
        if (c && finite(c.right) && c.width > 0 && c.left < r.left) target = c.right + NAV_GAP_PX;
        else { target = NAV_EDGE_PX; edge = true; }
      }
      const delta = (target - r.left) / scale;
      shift = edge ? Math.min(0, delta) : delta;   // at the bare screen edge it is never pushed right
    }
    shift = shift > 0 ? Math.ceil(shift) : Math.round(shift);
    if (shift === 0) { release(); return; }
    navShift = shift;
    setVar('--agm-nav-shift', `${navShift}px`);
    setBodyClass(doc, NAV_OFFSET_CLASS, true);
    try { doc.body?.setAttribute?.(NAV_ATTR, String(navShift)); } catch { /* diagnostic only */ }
  }
  function watch() {
    if (typeof win?.ResizeObserver === 'function') {
      try {
        observer ??= new win.ResizeObserver(() => measure());
        for (const el of [dockEl, controls(), sceneNavigationElement(doc)]) if (el) observer.observe(el);
      } catch { observer = null; }
    }
    // A change of the interface scale (core uiScale) moves no box a ResizeObserver can see: watch the style/class of the scaled block and of <html> (where core may publish --ui-scale).
    if (!styleWatch && typeof win?.MutationObserver === 'function') {
      try {
        styleWatch = new win.MutationObserver(() => { if (on) measure(); });
        const block = scaledAncestor({ doc, win, controls: controls() });
        for (const el of [block, root()]) if (el) styleWatch.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
      } catch { styleWatch = null; }
    }
    if (!resizeBound && typeof win?.addEventListener === 'function') { try { win.addEventListener('resize', measure); resizeBound = true; } catch { /* the observer still covers it */ } }
  }
  function unwatch() {
    try { observer?.disconnect?.(); } catch { /* nothing observed */ }
    observer = null;
    try { styleWatch?.disconnect?.(); } catch { /* nothing observed */ }
    styleWatch = null;
    if (resizeBound) { try { win.removeEventListener?.('resize', measure); } catch { /* gone */ } resizeBound = false; }
  }
  return {
    get active() { return on; },
    get pulling() { return pull; },
    enable({ dock, corner: where = 'top-left', controls: dockControls = false, pullNav = false, owner = null }) {
      dockEl = dock; corner = where; on = true; controlsOn = Boolean(dockControls); pull = Boolean(pullNav);
      setBodyClass(doc, CONTROLS_DOCKED_CLASS, controlsOn);
      try { doc.body?.setAttribute?.('data-agm-dock-corner', corner); } catch { /* the default corner rules apply */ }
      setOwner(owner);
      watch();
      measure();
      return true;
    },
    /**
     * (0.2.3) The dock was moved (drag, arrows, menu, Reset): record the NEW corner on <body> first, then measure, in the same tick, so the docked controls follow
     * the new placement at once instead of the previous one. A no-op unless this layout is on and `owner` (when given) still owns the shared state.
     */
    update({ corner: where, owner = null }) {
      if (!on || !where) return false;
      const current = currentOwner();
      if (owner && current && current !== owner) return false;
      corner = where;
      try { doc.body?.setAttribute?.('data-agm-dock-corner', corner); } catch { /* the default corner rules apply */ }
      if (owner) setOwner(owner);
      if (corner !== 'custom') { try { for (const name of ['--agm-dock-x', '--agm-dock-y']) root()?.style?.removeProperty?.(name); } catch { /* nothing to clear */ } }
      measure();
      return true;
    },
    /** No dock, but "Pull the scene navigation to the left" is on: the bar goes beside core's scene controls. */
    enableNavOnly(owner = null) {
      const was = on;
      if (was) this.disable(owner);
      pull = true;
      setOwner(owner);
      watch();
      measure();
      return true;
    },
    /** `owner` ('player' | 'gm'): when given, a no-op while the shared body state belongs to the other profile (a profile never tears down the other's layout). */
    disable(owner = null) {
      const current = currentOwner();
      if (owner && current && current !== owner) return false;
      const cl = doc?.body?.classList;
      if (!on && !pull && !cl?.contains?.(CONTROLS_DOCKED_CLASS) && !cl?.contains?.(NAV_OFFSET_CLASS) && !doc?.body?.hasAttribute?.('data-agm-dock-corner') && !doc?.body?.hasAttribute?.(NAV_ATTR) && !doc?.body?.hasAttribute?.(NAV_PARENT_ATTR)) return false;
      on = false; dockEl = null; controlsOn = false; navShift = 0; pull = false;
      unwatch();
      setBodyClass(doc, CONTROLS_DOCKED_CLASS, false);
      setBodyClass(doc, NAV_OFFSET_CLASS, false);
      try { doc.body?.removeAttribute?.(NAV_ATTR); doc.body?.removeAttribute?.(NAV_PARENT_ATTR); doc.body?.removeAttribute?.('data-agm-dock-corner'); } catch { /* attribute already gone */ }
      clearVars();
      setOwner(null);
      return true;
    },
    measure
  };
}

/** The user configuration class (ApplicationV2 sheet in V13/V14), or null. */
const userConfigClass = foundryNs => { const V2 = foundryNs?.applications?.sheets?.UserConfig; return typeof V2 === 'function' ? V2 : null; };

/**
 * The player's own User Configuration window if it is open right now, else null. Looked up in the core registry of rendered
 * ApplicationV2 windows (`foundry.applications.instances`, a Map): an instance of `foundry.applications.sheets.UserConfig` whose
 * `document` is this user and that is `rendered` (not closing or closed). This is the real state, so closing the window with its
 * own X needs no bookkeeping here.
 */
export function findUserConfiguration({ foundryNs = globalThis.foundry, game = globalThis.game } = {}) {
  try {
    const V2 = userConfigClass(foundryNs), user = game?.user;
    const registry = foundryNs?.applications?.instances;
    if (!V2 || !user || typeof registry?.values !== 'function') return null;
    for (const app of registry.values()) if (app instanceof V2 && app.document === user && app.rendered === true) return app;
  } catch { /* treated as not open */ }
  return null;
}
/** Is the User Configuration window open? */
export const userConfigurationOpen = args => findUserConfiguration(args) !== null;

/**
 * Opens the player's own User Configuration window, or closes it if it is already open (a true toggle). Opening: V13/V14
 * `foundry.applications.sheets.UserConfig` (`{document: user}`, `render({force: true})`), else the older global `UserConfig`
 * (`new UserConfig(user)`). Closing: the window's own `close()`. Resolves to true when it opened or closed something; never throws.
 */
export async function toggleUserConfiguration({ foundryNs = globalThis.foundry, game = globalThis.game, globals = globalThis } = {}) {
  const user = game?.user;
  if (!user) return false;
  try {
    const open = findUserConfiguration({ foundryNs, game });
    if (open) { await open.close(); return true; }
    const V2 = userConfigClass(foundryNs);
    if (V2) { await new V2({ document: user }).render({ force: true }); return true; }
    const legacy = globals?.UserConfig;
    if (typeof legacy === 'function') { new legacy(user).render(true); return true; }
  } catch (error) { console.warn('[ashen-gate-dock] User Configuration not toggled', error); }
  return false;
}
