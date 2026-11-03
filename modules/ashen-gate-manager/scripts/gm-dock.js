/**
 * The GM dock (Manager 0.105.0): the player dock's twin for the GM. Same shell (dock-core.js), same look (styles/player-dock.css),
 * same keyboard and ARIA behaviour, floating in a screen corner, with a minimize handle whose state is remembered per user in this
 * browser, and the GM's own navigation inside. It only adds: nothing in Foundry's sidebar, hotbar, scene controls or players list is
 * hidden, moved or changed. Never drawn for a player, and the player dock is never drawn for the GM.
 *
 * Contents, top to bottom, in the order the GM chose (default: gm-dock-layout.js GM_DOCK_ENTRIES under three headings):
 *   Run the table   Combat, Conditions, Codex, Utilities, Quest Log, Renown, Battle Sim
 *   Prep and rules  Professions, Skill Trees, Cinders, Headquarters
 *   Setup           Manager, Foundry Settings, User Settings
 *   then always last: Customize... (not hideable, so the GM cannot lock himself out)
 * Head row: the GM's portrait (character portrait if the GM has one, else the user avatar), the small round Music and Macros toggles
 * (the player dock's `.agm-dock__tools` group), then the minimize handle.
 * Module entries call that module's public `api.open()` (GM always allowed, no Player Access gating) and are left out while the module is
 * not active or has no open(). Custom entries (the GM's own) open a document's sheet or run a macro, found with `fromUuid`; one that no longer
 * resolves is drawn as a disabled "(Missing)" button. Nothing here throws.
 *
 * Settings (registerGmDockSettings): `gmDock` (client, Boolean, default on: "Show the GM dock"), `gmDockCorner` (client, String, default top-left),
 * `gmDockLayout` (user scope, JSON text, default empty = built-in layout). Minimized state: localStorage `agm-gm-dock-minimized:<userId>`.
 */
import { resolveLayout, serializeLayout, builtinEntry, GM_DOCK_ENTRIES, GM_DOCK_CORNERS, cleanGmDockCorner } from './gm-dock-layout.js';
import { createPopoutPositions } from './popout-position.js';
import { toggleUserConfiguration, userConfigurationOpen } from './dock-controls.js';
import { sharedPeek } from './sidebar-tabs.js';
import { make, iconButton, roundToggle, readMinimized, writeMinimized, localStore, createDockShell, createPressedSync, createRunner, createTabToggler, sidebarToggleOpen, installDockHooks } from './dock-core.js';
import { toggleConditions, conditionsOpen } from './player-dock.js';

/** fromUuid that never throws: the document, or null when it is missing, the lookup fails or fromUuid is not there. */
export async function fromUuidSafe(fromUuid, uuid) {
  try { return typeof fromUuid === 'function' ? (await fromUuid(uuid)) ?? null : null; } catch { return null; }
}

export const GM_DOCK_ID = 'agm-gm-dock';
export const GM_MINIMIZED_KEY_PREFIX = 'agm-gm-dock-minimized:';
export const GM_DOCK_KEY = 'gmDock';
export const GM_DOCK_CORNER_KEY = 'gmDockCorner';
export const GM_DOCK_LAYOUT_KEY = 'gmDockLayout';
export const GM_DOCK_SETTING_KEYS = Object.freeze([GM_DOCK_KEY, GM_DOCK_CORNER_KEY, GM_DOCK_LAYOUT_KEY]);
export const GM_RETRY_DELAYS_MS = Object.freeze([250, 500, 1000, 2000, 4000, 8000]);
/** Toggles whose pressed state follows a real open state. The other entries just open something. */
const TOGGLE_IDS = Object.freeze(['combat', 'conditions', 'foundry-settings', 'user-settings']);

/** Registers the three GM dock settings. onChange(key, value) runs on this client when one changes (a client setting fires no updateSetting hook). */
export function registerGmDockSettings({ game, namespace, onChange = () => {} }) {
  game.settings.register(namespace, GM_DOCK_KEY, {
    name: 'Show the GM dock',
    hint: 'A small group of GM navigation buttons in a corner of your screen, like the player dock: Combat, Conditions, the Ashen Gate windows, Manager and your settings. Kept on this device. Nothing else in Foundry is hidden or moved.',
    scope: 'client', config: false, type: Boolean, default: true, onChange: value => onChange(GM_DOCK_KEY, value)
  });
  game.settings.register(namespace, GM_DOCK_CORNER_KEY, {
    name: 'GM dock corner', hint: 'Which corner of the screen the GM dock sits in. Kept on this device.',
    scope: 'client', config: false, type: String, choices: GM_DOCK_CORNERS, default: 'top-left', onChange: value => onChange(GM_DOCK_CORNER_KEY, value)
  });
  game.settings.register(namespace, GM_DOCK_LAYOUT_KEY, {
    name: 'GM dock layout', hint: 'Which entries your GM dock shows, in what order. Set with Customize in the dock. Kept for your user on every device.',
    scope: 'user', config: false, type: String, default: '', onChange: value => onChange(GM_DOCK_LAYOUT_KEY, value)
  });
}

/** Show for a GM unless the client setting is off (unset reads as on). */
export const shouldShowGmDock = ({ isGM, setting }) => isGM === true && setting !== false;

/** The GM's portrait: the character's image if the GM has a character, else the user avatar, else null. */
export function gmPortrait(user) {
  const pick = [user?.character?.img, user?.avatar].find(v => typeof v === 'string' && v.trim());
  return pick ? { src: pick.trim(), name: String(user?.name ?? 'GM') } : null;
}

/**
 * Which built-in entries can be drawn right now: {ids:Set, waiting}. `waiting` is true when a module is active but its API is not there yet,
 * so the caller looks again soon. Nothing is cached. Never throws.
 */
export function evaluateGmEntries({ modules, table = GM_DOCK_ENTRIES }) {
  const ids = new Set();
  let waiting = false;
  for (const entry of table) {
    try {
      if (entry.kind === 'sidebar' || entry.kind === 'manager' || entry.kind === 'user-config') { ids.add(entry.id); continue; }
      const moduleId = entry.kind === 'conditions' ? entry.moduleId : entry.launcher;
      const mod = modules?.get?.(moduleId);
      if (!mod?.active) continue;
      if (!mod.api) { waiting = true; continue; }
      const api = mod.api;
      const ok = entry.kind === 'conditions'
        ? typeof api?.conditions?.toggleOverlay === 'function' || typeof api?.conditions?.openOverlay === 'function'
        : typeof api?.open === 'function';
      if (ok) ids.add(entry.id);
    } catch (error) { console.warn(`[ashen-gate-manager] ${entry.id} not offered in the GM dock`, error); }
  }
  return { ids, waiting };
}

/** Calls the module's public open(). Returns false when it is not there. */
export async function openLauncher({ modules, entry }) {
  const api = modules?.get?.(entry.launcher)?.api;
  if (!modules?.get?.(entry.launcher)?.active || typeof api?.open !== 'function') return false;
  await api.open();
  return true;
}

/**
 * Resolves each custom entry now: Map id -> {ok:true, doc} or {ok:false}. A uuid that does not resolve, throws, or resolves to the wrong kind
 * (a macro entry must be a Macro; a document entry needs a sheet) is {ok:false}.
 */
export async function resolveCustomEntries(items, fromUuid) {
  const out = new Map();
  for (const item of items) {
    if (item.t !== 'c') continue;
    const doc = await fromUuidSafe(fromUuid, item.uuid);
    const usable = Boolean(doc) && (item.kind === 'macro' ? doc.documentName === 'Macro' && typeof doc.execute === 'function' : typeof doc.sheet?.render === 'function');
    out.set(item.id, usable ? { ok: true, doc } : { ok: false });
  }
  return out;
}

/** Opens a custom entry: runs the macro, or renders the document sheet. Returns false when the document is missing or cannot be opened. */
export async function activateCustom({ item, fromUuid }) {
  const doc = await fromUuidSafe(fromUuid, item.uuid);
  if (!doc) return false;
  if (item.kind === 'macro') {
    if (doc.documentName !== 'Macro' || typeof doc.execute !== 'function') return false;
    await doc.execute();
    return true;
  }
  if (typeof doc.sheet?.render !== 'function') return false;
  await doc.sheet.render({ force: true });
  return true;
}

/**
 * Builds the GM dock element. `view` = {items (resolved layout), available:Set of built-in ids, custom:Map id -> {ok}}; `actions` =
 * {activate(entry), custom(item), customize(), music(), macros(), isOpen(id), refreshView() -> Promise<view>, setMinimized(bool), notify(msg),
 * setTimer?, clearTimer?}; `portrait` = {src,name}|null.
 */
export function buildGmDock(doc, { corner = 'top-left', actions, minimized = false, portrait = null, view }) {
  const shell = createDockShell(doc, { id: GM_DOCK_ID, corner, ariaLabel: 'GM dock', noun: 'GM dock', slotDefs: [{ id: 'portrait', order: 10 }], minimized, actions, extraClass: 'agm-dock--gm' });
  const { root, body, tools, slots } = shell;
  if (portrait) {
    slots.portrait.append(make(doc, 'img', { class: 'agm-dock__portrait', src: portrait.src, alt: portrait.name, width: '28', height: '28' }));
  }
  const music = roundToggle(doc, 'music', 'fa-solid fa-music', 'Music', 'Show or hide music and volume');
  const macros = roundToggle(doc, 'macros', 'fa-solid fa-code', 'Macros', 'Show or hide your macros');
  tools.append(music, macros);

  let current = view, buttons = {};
  const syncPressed = createPressedSync({ music, macros }, id => actions.isOpen?.(id));
  const syncAll = async () => {
    await syncPressed();
    for (const id of TOGGLE_IDS) {
      const button = buttons[id];
      if (!button) continue;
      let on = false;
      try { on = (await actions.isOpen?.(id)) === true; } catch { on = false; }
      if (buttons[id] === button) button.setAttribute('aria-pressed', String(on));
    }
  };
  const run = createRunner(actions.notify, syncAll);

  const entryButton = item => {
    if (item.t === 'b') {
      const entry = builtinEntry(item.id);
      if (!entry || item.hidden || !current.available.has(entry.id)) return null;
      const toggle = TOGGLE_IDS.includes(entry.id);
      const button = iconButton(doc, { action: entry.id, icon: entry.icon, label: entry.label, tooltip: entry.tooltip, extra: toggle ? { 'aria-pressed': 'false' } : {} });
      button.addEventListener('click', event => { event.preventDefault?.(); run(() => actions.activate(entry), toggle); });
      return button;
    }
    if (item.t === 'c') {
      if (item.hidden) return null;
      // ok is null while the lookup is still running: the entry shows normally and is checked again when the click happens.
      if (current.custom.get(item.id)?.ok === false) {
        return iconButton(doc, { action: `custom-${item.id}`, icon: item.icon, label: `${item.label} (Missing)`, tooltip: 'This document or macro is not in the world any more. Remove it in Customize.',
          extra: { disabled: '', 'aria-disabled': 'true', 'data-agm-custom': item.id, 'data-agm-missing': 'true' } });
      }
      const tooltip = item.kind === 'macro' ? `Run the macro ${item.label}` : `Open ${item.label}`;
      const button = iconButton(doc, { action: `custom-${item.id}`, icon: item.icon, label: item.label, tooltip, extra: { 'data-agm-custom': item.id } });
      button.addEventListener('click', event => { event.preventDefault?.(); run(() => actions.custom(item)); });
      return button;
    }
    return null;
  };

  /** Draws the entries from `current`. Keeps the focused control and the scroll position. Never throws. */
  const render = () => {
    const active = doc.activeElement;
    const focusKey = active && body.contains(active) ? active.getAttribute?.('data-agm-dock') : null;
    const scrollTop = body.scrollTop;
    for (const old of [...body.children]) old.remove();
    buttons = {};
    let group = null, groupBody = null, headingId = 0;
    const flush = () => { if (group && groupBody.children.length) body.append(group); group = null; groupBody = null; };
    const startGroup = label => {
      flush();
      groupBody = make(doc, 'div', { class: 'agm-dock__section-body' });
      if (label) {
        const id = `${GM_DOCK_ID}-h${++headingId}`;
        group = make(doc, 'div', { class: 'agm-dock__section', role: 'group', 'aria-labelledby': id, 'data-agm-dock-section': '' });
        const heading = make(doc, 'p', { class: 'agm-dock__heading', id, 'data-agm-dock-heading': '' });
        heading.textContent = label;
        group.append(heading, groupBody);
      } else group = groupBody;
    };
    startGroup('');
    for (const item of current.items) {
      if (item.t === 'h') { startGroup(item.label); continue; }
      const button = entryButton(item);
      if (!button) continue;
      groupBody.append(button);
      if (item.t === 'b') buttons[item.id] = button;
    }
    flush();
    startGroup('');
    const customize = iconButton(doc, { action: 'customize', icon: 'fa-solid fa-sliders', label: 'Customize…', tooltip: 'Choose which entries the GM dock shows and in what order', extra: { 'aria-haspopup': 'dialog' } });
    customize.addEventListener('click', event => { event.preventDefault?.(); run(() => actions.customize()); });
    groupBody.append(customize);
    flush();
    body.scrollTop = scrollTop;
    if (focusKey) {
      const again = body.querySelector(`[data-agm-dock="${focusKey}"]`) ?? body.querySelector('[data-agm-dock="customize"]');
      again?.focus?.();
    }
  };

  music.addEventListener('click', event => { event.preventDefault?.(); actions.music?.(); void syncAll(); });
  macros.addEventListener('click', event => { event.preventDefault?.(); actions.macros?.(); void syncAll(); });

  let retryTimer = null, attempt = 0, refreshToken = 0;
  /** Re-checks module state and custom entries; redraws only when something changed. Never throws. */
  const refreshAll = async () => {
    const mine = ++refreshToken;
    let next = null, waiting = false;
    try { next = await actions.refreshView(); waiting = Boolean(next?.waiting); } catch { /* keep what is drawn */ }
    if (mine !== refreshToken) return;
    if (next) {
      const sig = v => JSON.stringify([[...v.available].sort(), [...v.custom].map(([id, r]) => [id, r.ok]), v.items]);
      if (sig(next) !== sig(current)) { current = next; render(); }
    }
    if (retryTimer !== null) { actions.clearTimer?.(retryTimer); retryTimer = null; }
    if (waiting && attempt < GM_RETRY_DELAYS_MS.length && actions.setTimer) retryTimer = actions.setTimer(() => { retryTimer = null; attempt++; void refreshAll(); }, GM_RETRY_DELAYS_MS[attempt]);
    else if (!waiting) attempt = 0;
    await syncAll();
  };
  render();
  void syncAll();
  void refreshAll();
  root.agmRefresh = refreshAll;
  root.agmSyncPressed = syncAll;
  root.agmClose = () => {};
  root.agmIsOpen = () => false;
  return root;
}

/** Reads a client/user setting of this module; any failure reads as undefined. */
const readSetting = (game, namespace, key) => { try { return game.settings.get(namespace, key); } catch { return undefined; } };

/**
 * Draws, updates or removes the GM dock for the current user. Idempotent. A changed layout redraws the dock (keeping the focused control);
 * an unchanged one is only refreshed. Returns the element when showing, else null.
 */
export function applyGmDock({ game, doc, namespace = 'ashen-gate-manager', getUi = () => globalThis.ui, tabs = null, peek = sharedPeek, storage = localStore(), memory, positions = null,
  toggleConfig = toggleUserConfiguration, configOpen = userConfigurationOpen, fromUuid = globalThis.fromUuid, openManager = () => false, openCustomize = () => false, setTimer = null, clearTimer = null, getSetting = key => readSetting(game, namespace, key) }) {
  const isGM = Boolean(game?.user?.isGM);
  const existing = doc?.getElementById?.(GM_DOCK_ID) ?? null;
  if (!shouldShowGmDock({ isGM, setting: getSetting(GM_DOCK_KEY) })) {
    existing?.remove();
    try { doc?.body?.removeAttribute?.('data-agm-gm-dock'); } catch { /* attribute already gone */ }
    return null;
  }
  const corner = cleanGmDockCorner(getSetting(GM_DOCK_CORNER_KEY));
  const rawLayout = getSetting(GM_DOCK_LAYOUT_KEY);
  const layoutSig = serializeLayout(resolveLayout(rawLayout).items);
  try { doc?.body?.setAttribute?.('data-agm-gm-dock', 'true'); } catch { /* the dialog layering rule just does not apply */ }
  if (existing && existing.getAttribute('data-layout') === layoutSig) {
    if (existing.getAttribute('data-corner') !== corner) existing.setAttribute('data-corner', corner);
    existing.agmRefresh?.();
    return existing;
  }
  const notify = message => { try { getUi()?.notifications?.warn?.(message); } catch { /* nothing to tell the GM with */ } };
  const userId = game.user?.id;
  const pos = positions ?? createPopoutPositions({ storage, getUserId: () => game.user?.id });
  const toggleTab = createTabToggler({ getUi, peek, tabs, notify, memory, positions: pos });
  const items = resolveLayout(rawLayout).items;
  const refreshView = async () => {
    const found = evaluateGmEntries({ modules: game.modules });
    return { items, available: found.ids, waiting: found.waiting, custom: await resolveCustomEntries(items, fromUuid) };
  };
  const found = evaluateGmEntries({ modules: game.modules });
  const view = { items, available: found.ids, custom: new Map(items.filter(i => i.t === 'c').map(i => [i.id, { ok: null }])) };
  const dock = buildGmDock(doc, {
    corner, minimized: readMinimized(storage, GM_MINIMIZED_KEY_PREFIX, userId), portrait: gmPortrait(game.user), view,
    actions: {
      activate: entry => {
        if (entry.kind === 'sidebar') { toggleTab(entry.tab, entry.prefer, entry.id === 'combat' ? 'The combat tracker' : 'Settings'); return true; }
        if (entry.kind === 'conditions') return toggleConditions({ modules: game.modules });
        if (entry.kind === 'user-config') return toggleConfig({ game });
        if (entry.kind === 'manager') return openManager();
        return openLauncher({ modules: game.modules, entry });
      },
      custom: item => activateCustom({ item, fromUuid }),
      customize: () => openCustomize(),
      music: () => toggleTab('playlists', 'tab', 'The music controls'),
      macros: () => toggleTab('macros', 'tab', 'The macros'),
      isOpen: id => {
        const side = sidebarToggleOpen(id === 'foundry-settings' ? 'settings' : id, getUi());
        if (side !== null) return side;
        if (id === 'conditions') return conditionsOpen({ modules: game.modules });
        if (id === 'user-settings') return configOpen({ game });
        return false;
      },
      refreshView, setTimer, clearTimer,
      setMinimized: minimized => { writeMinimized(storage, GM_MINIMIZED_KEY_PREFIX, userId, minimized); },
      notify
    }
  });
  dock.setAttribute('data-layout', layoutSig);
  if (existing) {
    // A changed layout replaces the element: keep the focus on the same control (or Customize).
    const focused = doc.activeElement && existing.contains(doc.activeElement) ? doc.activeElement.getAttribute?.('data-agm-dock') : null;
    existing.replaceWith(dock);
    if (focused) (dock.querySelector(`[data-agm-dock="${focused}"]`) ?? dock.querySelector('[data-agm-dock="customize"]'))?.focus?.();
  } else doc.body.append(dock);
  return dock;
}

/**
 * Applies on install, when a setting changes (a client setting fires no hook, so `.apply` is called by its onChange), on ready, and on the
 * live hooks. Returns a function that stops listening; `.apply` re-runs it.
 */
export function installGmDock({ game, hooks, namespace = 'ashen-gate-manager', storage = localStore(), doc = globalThis.document, getUi = () => globalThis.ui, tabs = null, fromUuid, openManager, openCustomize, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id), appearance = null }) {
  const positions = createPopoutPositions({ storage, getUserId: () => game.user?.id, win: doc?.defaultView ?? globalThis.window, doc, setTimer, clearTimer });
  const apply = () => { try { applyGmDock({ game, doc, namespace, getUi, tabs, storage, positions, fromUuid: fromUuid ?? globalThis.fromUuid, openManager, openCustomize, setTimer, clearTimer }); } catch (error) { console.warn('[ashen-gate-manager] GM dock not updated', error); } };
  const stop = installDockHooks({ hooks, doc, dockId: GM_DOCK_ID, apply, refresh: apply, positions, appearance, cleanup: () => { try { doc?.body?.removeAttribute?.('data-agm-gm-dock'); } catch { /* gone */ } } });
  stop.apply = apply;
  return stop;
}
