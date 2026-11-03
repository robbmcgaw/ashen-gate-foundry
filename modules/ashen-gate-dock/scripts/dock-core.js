/**
 * The dock core (Manager 0.105.0): the parts the player dock (player-dock.js) and the GM dock (gm-dock.js) share, so the two
 * behave the same way and cannot drift apart. Nothing here is specific to one audience.
 *
 *  - element helpers (`make`, `iconButton`, `roundToggle`): the same buttons, classes and ARIA attributes in both docks
 *  - per-user minimized memory (`readMinimized` / `writeMinimized`, localStorage, any failure reads as "not minimized")
 *  - `createDockShell`: the root, the head row (portrait slot, tools group, minimize handle), the body and the minimize behaviour
 *  - `createPressedSync`: re-reads the real open state of every toggle and sets `aria-pressed` (a stale answer never wins)
 *  - `createRunner`: runs a button's action, reports a refusal or an error through `notify`, then syncs the pressed states
 *  - `createTabToggler`: the Combat / Settings / Playlists / Macros sidebar tab toggles (pop-out or peeked tab, second press closes)
 *  - `installDockHooks`: the live hooks, the outside click and the clean-up shared by both docks
 *
 * Presentation only: nothing here writes a world setting, a document or a flag.
 */
import { openSidebarTab, closeSidebarTab, isSidebarTabOpen } from './sidebar-tabs.js';

export function make(doc, tag, attrs = {}, kids = []) {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
    if (k === 'class') el.className = v;
  }
  if (kids.length) el.append(...kids);
  return el;
}
export function iconButton(doc, { action, icon, label, tooltip, extra = {} }) {
  const glyph = make(doc, 'i', { class: icon, 'aria-hidden': 'true' });
  const text = make(doc, 'span', { class: 'agm-dock__label' });
  text.textContent = label;
  return make(doc, 'button', { type: 'button', class: 'ag-btn agm-dock__btn', 'data-agm-dock': action, 'data-tooltip': tooltip, ...extra }, [glyph, text]);
}
/** The small round icon-only toggles (Music, Macros) that sit in the tools group beside the portrait slot. */
export function roundToggle(doc, action, icon, label, tooltip) {
  return make(doc, 'button', { type: 'button', class: 'ag-btn agm-dock__btn agm-dock__round agm-dock__round--small', 'data-agm-dock': action, 'aria-label': label, 'data-tooltip': tooltip, 'aria-pressed': 'false' },
    [make(doc, 'i', { class: icon, 'aria-hidden': 'true' })]);
}

/** Per-user minimized state in localStorage (any failure reads as "not minimized" and is ignored on write). */
export function readMinimized(storage, prefix, userId) {
  try { return storage?.getItem?.(`${prefix}${userId ?? ''}`) === '1'; } catch { return false; }
}
export function writeMinimized(storage, prefix, userId, minimized) {
  try {
    if (minimized) storage?.setItem?.(`${prefix}${userId ?? ''}`, '1');
    else storage?.removeItem?.(`${prefix}${userId ?? ''}`);
    return true;
  } catch { return false; }
}
export const localStore = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

/**
 * Builds the shell. `slotDefs` = [{id, order}] (the slot with id 'portrait' goes in the head row, the others in the body, by order).
 * `noun` names the dock in the minimize handle's label ("Minimize the player dock"). `onMinimize()` runs first on every change
 * (the player dock closes its Ashen Gate menu there). Returns {root, head, body, tools, toggle, slots, setMinimized, isMinimized}.
 */
export function createDockShell(doc, { id, corner = 'top-left', ariaLabel, noun, slotDefs, minimized = false, actions = {}, onMinimize = () => {}, extraClass = '' }) {
  const root = make(doc, 'div', { id, class: `agm-dock${extraClass ? ` ${extraClass}` : ''}`, role: 'group', 'aria-label': ariaLabel, 'data-corner': corner });
  const head = make(doc, 'div', { class: 'agm-dock__head' });
  const toggleGlyph = make(doc, 'i', { class: 'fa-solid fa-grip', 'aria-hidden': 'true' });
  // Dock 0.2.0: the handle that moves the dock (drag, arrow keys, or its menu). dock-position.js wires it.
  const move = make(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--ghost ag-btn--icon agm-dock__move', 'data-agm-dock': 'move', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    'aria-label': `Move the ${noun}`, 'data-tooltip': `Move the ${noun}: drag, use the arrow keys, or press Enter for the position menu` }, [make(doc, 'i', { class: 'fa-solid fa-up-down-left-right', 'aria-hidden': 'true' })]);
  const toggle = make(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--ghost ag-btn--icon agm-dock__toggle', 'data-agm-dock': 'minimize', 'aria-controls': `${id}-body` }, [toggleGlyph]);
  const body = make(doc, 'div', { id: `${id}-body`, class: 'agm-dock__body' });
  root.append(head, body);
  // 0.104.0: Music and Macros sit in Manager's own small group right after the portrait slot (never inside the Hub-filled element), so they stay put whether or not a portrait is there.
  const tools = make(doc, 'span', { class: 'agm-dock__tools', 'data-agm-dock-tools': '', role: 'group', 'aria-label': 'Music and macros' });
  const slots = {};
  for (const slot of [...slotDefs].sort((a, b) => a.order - b.order)) {
    slots[slot.id] = make(doc, 'span', { class: 'agm-dock__slot', 'data-agm-dock-slot': slot.id });
    if (slot.id === 'portrait') head.append(slots[slot.id], tools, move, toggle); else body.append(slots[slot.id]);
  }
  // Minimize: only .agm-dock__body hides; the handle (this button) stays, keeps focus and restores the dock.
  let min = false;
  const setMinimized = (value, { persist = true } = {}) => {
    min = Boolean(value);
    onMinimize();
    body.hidden = min;
    slots.portrait.hidden = min; tools.hidden = min; move.hidden = min;
    root.setAttribute('data-minimized', min ? 'true' : 'false');
    toggle.setAttribute('aria-expanded', String(!min));
    const label = min ? `Show the ${noun}` : `Minimize the ${noun}`;
    toggle.setAttribute('aria-label', label); toggle.setAttribute('data-tooltip', label);
    toggleGlyph.className = min ? 'fa-solid fa-grip' : 'fa-solid fa-minus';
    if (persist) { try { actions.setMinimized?.(min); } catch { /* the choice just is not remembered */ } }
    return min;
  };
  toggle.addEventListener('click', event => { event.preventDefault?.(); setMinimized(!min); });
  setMinimized(minimized, { persist: false });
  root.agmSetMinimized = setMinimized;
  root.agmIsMinimized = () => min;
  return { root, head, body, tools, toggle, move, slots, setMinimized, isMinimized: () => min };
}

/** Sets aria-pressed on each toggle from the real open state (`isOpen(id)`, sync or async). Never throws; a stale pass stops early. */
export function createPressedSync(toggles, isOpen) {
  let token = 0;
  return async function syncPressed() {
    const mine = ++token;
    for (const [id, button] of Object.entries(toggles)) {
      let on = false;
      try { on = (await isOpen?.(id)) === true; } catch { on = false; }
      if (mine !== token) return;
      button.setAttribute('aria-pressed', String(on));
    }
  };
}

/** `run(work, sync)`: calls work(), tells the user when it refused (false) or threw, and re-syncs the pressed states when asked. */
export function createRunner(notify, syncPressed) {
  return (work, sync = false) => {
    try {
      Promise.resolve(work())
        .then(ok => { if (ok === false) notify('That window is not available right now.'); })
        .catch(error => notify(error?.message ?? String(error)))
        .finally(() => { if (sync) void syncPressed(); });
    } catch (error) { notify(error?.message ?? String(error)); }
  };
}

/** The sidebar-tab toggle both docks use: second press closes what the first opened. `idle` (players only) arms or cancels the auto-collapse for Settings. */
export function createTabToggler({ getUi, peek, tabs = null, notify, memory, positions, idle = null }) {
  const reapply = () => { try { tabs?.apply?.(); } catch { /* the tab hider reports its own errors */ } };
  const mem = { ...(memory ? { memory } : {}), positions };
  return (tabId, prefer, what) => {
    const ui = getUi();
    if (isSidebarTabOpen(tabId, { ui })) {
      closeSidebarTab(tabId, { ui, peek, reapply, ...mem });
      if (tabId === 'settings') idle?.cancel?.();
      return;
    }
    if (!openSidebarTab(tabId, { ui, peek, prefer, reapply, ...mem })) notify(`${what} could not be opened from here.`);
    else if (tabId === 'settings') idle?.arm?.();
  };
}

/**
 * Runs a dock entry's action as a toggle. An entry that registered its own `toggle: {isOpen, close}` uses it (first click opens, a click
 * while open closes). Any other entry opens through the window tracker, which closes the windows that open() created on the next click.
 * Without a tracker the entry just opens. Returns false when it cannot.
 */
export async function activateEntry(entry, tracker = null) {
  if (!entry) return false;
  if (entry.toggle) {
    if ((await entry.toggle.isOpen()) === true) { await entry.toggle.close(); return true; }
    return (await entry.open()) !== false;
  }
  if (tracker) return tracker.toggle(entry);
  return (await entry.open()) !== false;
}

/** Is the entry's window open right now? Its own toggle answers when it has one, else the tracker. Never throws. */
export async function entryIsOpen(entry, tracker = null) {
  try {
    if (!entry) return false;
    if (entry.toggle) return (await entry.toggle.isOpen()) === true;
    return tracker ? tracker.isOpen(entry.id) === true : false;
  } catch { return false; }
}

/** Is a core sidebar tab (Combat, Settings, Music, Macros) showing? `music` is the Playlists tab. */
export const SIDEBAR_TOGGLES = Object.freeze({ combat: 'combat', settings: 'settings', music: 'playlists', macros: 'macros' });
export const sidebarToggleOpen = (id, ui) => Object.hasOwn(SIDEBAR_TOGGLES, id) ? isSidebarTabOpen(SIDEBAR_TOGGLES[id], { ui }) : null;

/** Hooks that re-check the module gates and pressed states without rebuilding a dock. */
export const LIVE_HOOKS = Object.freeze(['ready', 'updateSetting', 'createSetting', 'deleteSetting', 'collapseSidebar', 'changeSidebarTab', 'renderCombatTracker', 'closeCombatTracker', 'renderUserConfig', 'closeUserConfig']);
/** Close hooks that tell the position memory a pop-out has closed (the generic sidebar-tab one, and the combat tracker's own). */
export const POPOUT_CLOSE_HOOKS = Object.freeze(['closeAbstractSidebarTab', 'closeCombatTracker']);
/** Setting keys that can change a gate: any world setting of an Ashen Gate module (Player Access lives in each module's own namespace). */
export const ACCESS_KEY_PREFIX = 'ashen-gate';
export const isModuleSetting = setting => String(setting?.key ?? '').startsWith(ACCESS_KEY_PREFIX);

/**
 * Wires one dock to Foundry: applies on install, on the sidebar / scene controls renders and on the live hooks (a module setting change
 * refreshes in place), saves pop-out positions when a pop-out closes, closes an open menu on an outside click, and returns a function that stops all
 * of it. `apply()` draws or updates the dock, `refresh()` re-checks it in place, `dockId` finds the element, `cleanup()` runs on stop.
 */
export function installDockHooks({ hooks, doc, dockId, apply, refresh, positions, appearance = null, renderHooks = ['renderSidebar', 'renderSceneControls'], cleanup = () => {} }) {
  apply();
  const outside = event => {
    const dock = doc?.getElementById?.(dockId);
    if (dock?.agmIsOpen?.() && !dock.contains(event.target)) dock.agmClose();
  };
  doc?.addEventListener?.('click', outside, true);
  const ids = renderHooks.map(name => [name, hooks?.on?.(name, apply)]);
  for (const name of LIVE_HOOKS) {
    const handler = ['updateSetting', 'createSetting', 'deleteSetting'].includes(name) ? setting => { if (isModuleSetting(setting)) refresh(); } : refresh;
    ids.push([name, hooks?.on?.(name, handler)]);
  }
  // 0.101.0: save a pop-out's position when it closes (AppV2 runs the hook of every parent class, so one name covers every sidebar tab).
  for (const name of POPOUT_CLOSE_HOOKS) ids.push([name, hooks?.on?.(name, app => positions.onClosed(app))]);
  const stop = appearance?.subscribe?.(apply);
  return () => {
    doc?.removeEventListener?.('click', outside, true);
    for (const [name, id] of ids) if (id !== undefined) hooks?.off?.(name, id);
    if (typeof stop === 'function') stop();
    cleanup();
    const gone = doc?.getElementById?.(dockId);
    try { gone?.agmPositioner?.destroy?.(); } catch { /* nothing bound */ }
    gone?.remove();
  };
}
