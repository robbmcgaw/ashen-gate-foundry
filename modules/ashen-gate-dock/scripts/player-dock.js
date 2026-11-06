/**
 * The player dock (Manager 0.81.0): a small group of buttons fixed in a screen corner, for the things "Show players only the
 * Chat tab" hides. Presentation only: it writes nothing, shows nothing a player could not already open, and is never drawn
 * for the GM or while the world setting is off. Styling is styles/player-dock.css (shared-kit tokens with a default fallback).
 *
 * Slots, top to bottom in a corner column, by `order` (0.85.2 order: Combat, Conditions, Quest Log, User Settings,
 * Foundry Settings, Ashen Gate last; ids and attributes are unchanged, only the labels and order):
 *   10 portrait       RESERVED and empty. The Character Hub puts its player-portrait button in `[data-agm-dock-slot="portrait"]`.
 *   20 combat         toggles the combat tracker (pop-out if this Foundry has one, else the sidebar tab); a second press closes it
 *   30 conditions     (0.82.0) toggles Utilities' Conditions overlay (`conditions.toggleOverlay`, else `openOverlay`)
 *   40 quest-tracker  (0.82.0; labelled Quest Log from 0.85.2, Objectives from Dock 0.2.14 (Objectives overlay in 0.2.10 to 0.2.13) so the name "Quest Log" is only the window) shows or hides Quest Log's "Tracked objectives" overlay, through its public `tracking` API
 *   50 user-config    (0.82.0; labelled User Settings since 0.85.2) the player's own User Configuration window (always shown; 0.83.0: a pill like the others;
 *                     0.85.0: a real toggle, the second press closes it)
 *   60 settings       (labelled Foundry Settings since 0.85.2) toggles the sidebar Settings tab (Configure Settings, Manage Modules, Players, Log Out)
 *   70 ashen-gate     a menu of the Ashen Gate windows this player may open.
 *   (0.104.0) Music (toggles Foundry's Playlists sidebar tab) and Macros (toggles the Macros tab) are small round icon buttons in
 *                     `.agm-dock__tools`, a Manager-owned group in the head row right after the portrait slot (Music first, then Macros).
 *                     Ashen Gate and Combat are plain full-width buttons again.
 *
 * SLOT CONTRACT (stable; the Character Hub adds its portrait button here): `[data-agm-dock-slot="portrait"]` is a <span>. Since
 * 0.83.0 it is the first child of `.agm-dock__head`, the top row of the dock (directly under `#agm-player-dock`), with the
 * minimize button on the same row at the right. It is empty and takes no space until a module appends to it; the minimize
 * button then sits alone, right-aligned. The other slots are inside `.agm-dock__body`. When the dock is minimized the body and
 * the portrait slot are hidden and only the minimize handle stays.
 *
 * Minimize (0.82.0): a small icon button in `.agm-dock__head` hides the body and portrait, leaving only that handle; pressing it
 * again restores. The choice is kept per user in localStorage (try/catch; the dock works without it).
 *
 * Toggles (0.83.0; User Configuration joined in 0.85.0): Combat, Conditions, Quest Log, User Settings and Foundry Settings are real toggles: the first press opens, the second closes,
 * and `aria-pressed` follows the real open state (re-read after each press and on every refresh).
 *
 * Live (0.83.0): module buttons and the Ashen Gate menu are re-checked against the CURRENT module state (nothing is cached)
 * on `ready`, on any `updateSetting` / `createSetting` / `deleteSetting` for an ashen-gate module (a GM changing Player Access
 * reaches connected players this way, in both directions), on sidebar and scene-controls renders, and, while a gated module
 * is active but its API is not there yet, on a short bounded retry.
 *
 * Ashen Gate menu and the Conditions / Quest Log buttons (Dock 0.1.0): they come from the registry (registered entries, else the fallback
 * table). An entry shows only while its module is active and, for gating 'player-access', its public `playerAccess` (ag-player-access/1) says
 * this user may open it: the same gate each module uses for its own launcher. An absent, disabled or unreadable module is skipped.
 *
 * Keyboard: the menu opens on Enter/Space/click and focuses its first item; Arrow Up/Down, Home and End move; Escape closes
 * and returns focus to the Ashen Gate button; Tab or a click outside closes. Escape is only swallowed while a menu is open.
 */
import { isSidebarTabOpen, sharedPeek } from './sidebar-tabs.js';
import { createPopoutPositions } from './popout-position.js';
import { createDockPositioner } from './dock-position.js';
import { applyLauncherHiding, applyPlayersList, createControlsLayout, shouldDockControls, toggleUserConfiguration, userConfigurationOpen } from './dock-controls.js';
import { make, iconButton, roundToggle, readMinimized, writeMinimized, localStore, createDockShell, createPressedSync, createRunner, createTabToggler, installDockHooks, activateEntry, entryIsOpen,
  LIVE_HOOKS as CORE_LIVE_HOOKS, POPOUT_CLOSE_HOOKS as CORE_POPOUT_CLOSE_HOOKS, ACCESS_KEY_PREFIX as CORE_ACCESS_KEY_PREFIX } from './dock-core.js';

export const DOCK_ID = 'agm-player-dock';
export const DOCK_SLOTS = Object.freeze([
  Object.freeze({ id: 'portrait', order: 10, reserved: true }),
  Object.freeze({ id: 'combat', order: 20 }),
  Object.freeze({ id: 'user-config', order: 50 }),
  Object.freeze({ id: 'settings', order: 60 }),
  Object.freeze({ id: 'ashen-gate', order: 70 })
]);
/** Setting keys that can change a gate: any world setting of an Ashen Gate module (Player Access lives in each module's own namespace). */
export const ACCESS_KEY_PREFIX = CORE_ACCESS_KEY_PREFIX;
export const RETRY_DELAYS_MS = Object.freeze([250, 500, 1000, 2000, 4000, 8000]);
export const MINIMIZED_KEY_PREFIX = 'agm-player-dock-minimized:';
/** The label of the launcher menu button. */
export const MENU_TITLE = 'Ashen Gate';

/** Show for a non-GM user with the setting on. */
export const shouldShowDock = ({ isGM, setting }) => !isGM && setting === true;

/** Per-user minimized state in localStorage (any failure reads as "not minimized" and is ignored on write). */
export function readDockMinimized(storage, userId) { return readMinimized(storage, MINIMIZED_KEY_PREFIX, userId); }
export function writeDockMinimized(storage, userId, minimized) { return writeMinimized(storage, MINIMIZED_KEY_PREFIX, userId, minimized); }

/**
 * The player's entries right now: { menu: [{id, moduleId, label, icon, open}], buttons: [{...entry}], waiting }. Nothing is cached; never throws.
 * `registry` is the Dock registry; an entry not available to this user is left out.
 */
export async function evaluatePlayerEntries({ registry, isGM = false }) {
  const out = { menu: [], buttons: [], waiting: false };
  if (!registry) return out;
  try {
    const { rows, waiting } = await registry.evaluate({ profile: 'player', isGM });
    out.waiting = waiting;
    for (const { entry, ok } of rows) {
      if (!ok) continue;
      if (entry.placement === 'button') out.buttons.push(entry);
      else out.menu.push(entry);
    }
  } catch (error) { console.warn('[ashen-gate-dock] Player entries not read', error); }
  return out;
}

/**
 * Builds the dock element. `actions` = {combat(), settings(), userConfig(), listEntries() -> Promise<{menu, buttons, waiting}>,
 * activate(entry) -> Promise, entryOpen(entry) -> Promise<bool>, isOpen(id), setMinimized(bool), notify(message), setTimer?, clearTimer?};
 * `minimized` is the starting state. Every entry is a toggle: its button (or menu item) is pressed while its window is open.
 */
export function buildDock(doc, { corner = 'top-left', actions, minimized = false }) {
  let close = () => {};
  const shell = createDockShell(doc, { id: DOCK_ID, corner, ariaLabel: 'Player dock', noun: 'player dock', slotDefs: DOCK_SLOTS, minimized, actions, onMinimize: () => close() });
  const { root, slots, tools, body } = shell;
  const combat = iconButton(doc, { action: 'combat', icon: 'fa-solid fa-swords', label: 'Combat', tooltip: 'Show or hide the combat tracker', extra: { 'aria-pressed': 'false' } });
  const settings = iconButton(doc, { action: 'settings', icon: 'fa-solid fa-gears', label: 'Foundry Settings', tooltip: 'Show or hide Foundry settings, modules, players and log out', extra: { 'aria-pressed': 'false' } });
  const ashen = iconButton(doc, { action: 'ashen-gate', icon: 'fa-solid fa-book-skull', label: MENU_TITLE, tooltip: 'Open an Ashen Gate window',
    extra: { 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': `${DOCK_ID}-menu` } });
  // 0.103.0: icon-only round toggles for the Playlists tab (Music) and the Macros tab (Macros); 0.104.0: smaller, beside the portrait; same pressed styling as the other toggles.
  const music = roundToggle(doc, 'music', 'fa-solid fa-music', 'Music', 'Show or hide music and volume');
  const macros = roundToggle(doc, 'macros', 'fa-solid fa-code', 'Macros', 'Show or hide your macros');
  const menu = make(doc, 'div', { id: `${DOCK_ID}-menu`, class: 'agm-dock__menu', role: 'menu', 'aria-label': 'Ashen Gate windows' });
  menu.hidden = true;
  const userConfig = iconButton(doc, { action: 'user-config', icon: 'fa-solid fa-user-gear', label: 'User Settings', tooltip: 'Show or hide your user settings', extra: { 'aria-pressed': 'false' } });
  tools.append(music, macros);
  slots.combat.append(combat); slots.settings.append(settings); slots['ashen-gate'].append(ashen, menu); slots['user-config'].append(userConfig);

  let open = false, token = 0;
  const items = () => menu.querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"]');
  close = ({ refocus = false } = {}) => {
    token++;
    if (!open && menu.hidden) return;
    open = false; menu.hidden = true; ashen.setAttribute('aria-expanded', 'false');
    if (refocus) ashen.focus();
  };
  const show = async ({ focus = true } = {}) => {
    const mine = ++token;
    open = true; menu.hidden = false; ashen.setAttribute('aria-expanded', 'true');
    let launchers = [];
    try { launchers = (await actions.listEntries()).menu; } catch { launchers = []; }
    const states = await Promise.all(launchers.map(async entry => { try { return (await actions.entryOpen?.(entry)) === true; } catch { return false; } }));
    if (mine !== token || !open) return;
    for (const old of [...menu.children]) old.remove();
    if (!launchers.length) {
      const none = make(doc, 'button', { type: 'button', role: 'menuitem', class: 'ag-btn ag-btn--ghost agm-dock__item', 'aria-disabled': 'true' });
      none.textContent = 'No windows available yet';
      menu.append(none);
    }
    for (const [index, entry] of launchers.entries()) {
      const text = make(doc, 'span'); text.textContent = entry.label;
      const checked = states[index];
      const item = make(doc, 'button', { type: 'button', role: 'menuitemcheckbox', 'aria-checked': String(checked), class: 'ag-btn ag-btn--ghost agm-dock__item', 'data-agm-launcher': entry.moduleId, 'data-agm-entry': entry.id, tabindex: '-1' },
        [make(doc, 'i', { class: entry.icon, 'aria-hidden': 'true' }), text]);
      item.addEventListener('click', event => {
        event.preventDefault?.();
        close({ refocus: true });
        try { Promise.resolve(actions.activate(entry)).then(ok => { if (ok === false) actions.notify('That window is not available right now.'); }).catch(error => actions.notify(error?.message ?? String(error))); } catch (error) { actions.notify(error?.message ?? String(error)); }
      });
      menu.append(item);
    }
    if (focus) items()[0]?.focus();
  };
  ashen.addEventListener('click', event => { event.preventDefault?.(); if (open) close({ refocus: true }); else void show(); });
  // The toggle buttons: fixed ones, plus one per registered 'button' entry that has a toggle (added and removed live).
  const toggles = { combat, settings, music, macros, 'user-config': userConfig };
  const dynamic = new Map(); // entry id -> { entry, slot, button }
  const isOpen = id => dynamic.has(id) ? actions.entryOpen(dynamic.get(id).entry) : actions.isOpen?.(id);
  const syncPressed = createPressedSync(toggles, isOpen);
  const run = createRunner(actions.notify, syncPressed);
  userConfig.addEventListener('click', event => { event.preventDefault?.(); close(); run(actions.userConfig, true); });
  combat.addEventListener('click', event => { event.preventDefault?.(); close(); actions.combat(); syncPressed(); });
  settings.addEventListener('click', event => { event.preventDefault?.(); close(); actions.settings(); syncPressed(); });
  macros.addEventListener('click', event => { event.preventDefault?.(); close(); actions.macros?.(); void syncPressed(); });
  music.addEventListener('click', event => { event.preventDefault?.(); close(); actions.music?.(); void syncPressed(); });
  menu.addEventListener('keydown', event => {
    const list = [...items()], at = list.indexOf(doc.activeElement);
    const move = i => { event.preventDefault?.(); list[(i + list.length) % list.length]?.focus(); };
    if (event.key === 'ArrowDown') move(at + 1);
    else if (event.key === 'ArrowUp') move(at < 0 ? -1 : at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(-1);
    else if (event.key === 'Tab') close();
  });
  root.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault?.(); event.stopPropagation?.();
    close({ refocus: true });
  });

  const buttonSig = list => list.map(e => `${e.id}|${e.label}|${e.icon}|${e.tooltip}|${e.order}`).join(';');
  let drawnSig = '';
  /** Draws the top-level 'button' entries between Combat and User Settings, by order. The focused one keeps focus. */
  const drawButtons = list => {
    const sig = buttonSig(list);
    if (sig === drawnSig) return;
    drawnSig = sig;
    const active = doc.activeElement;
    const focusId = active && root.contains(active) ? active.getAttribute?.('data-agm-dock') : null;
    for (const { slot } of dynamic.values()) slot.remove();
    for (const id of dynamic.keys()) delete toggles[id];
    dynamic.clear();
    const ordered = [...list].sort((a, b) => a.order - b.order);
    for (const entry of ordered) {
      const button = iconButton(doc, { action: entry.id, icon: entry.icon, label: entry.label, tooltip: entry.tooltip, extra: { 'aria-pressed': 'false' } });
      const slot = make(doc, 'span', { class: 'agm-dock__slot', 'data-agm-dock-slot': entry.id });
      slot.append(button);
      button.addEventListener('click', event => { event.preventDefault?.(); close(); run(() => actions.activate(entry), true); });
      dynamic.set(entry.id, { entry, slot, button });
      toggles[entry.id] = button;
      // Between Combat (20) and User Settings (50), in order; entries up to 50 sit before User Settings, the rest before Foundry Settings.
      const before = entry.order <= 50 ? slots['user-config'] : slots.settings;
      body.insertBefore(slot, before);
    }
    if (focusId) dynamic.get(focusId)?.button?.focus?.();
  };

  let extrasToken = 0;
  /** Re-checks which entries may show (module state or Player Access can change). Never throws. */
  let retryTimer = null, attempt = 0;
  const refreshExtras = async () => {
    const mine = ++extrasToken;
    let found = { menu: [], buttons: [], waiting: false };
    try { found = (await actions.listEntries?.()) ?? found; } catch { /* hidden until the next check */ }
    if (mine !== extrasToken) return;
    drawButtons(found.buttons ?? []);
    // A gated module that is active but has no API yet sets it in its own ready hook: look again soon (bounded).
    if (retryTimer !== null) { actions.clearTimer?.(retryTimer); retryTimer = null; }
    if (found.waiting && attempt < RETRY_DELAYS_MS.length && actions.setTimer) retryTimer = actions.setTimer(() => { retryTimer = null; attempt++; void refreshAll(); }, RETRY_DELAYS_MS[attempt]);
    else if (!found.waiting) attempt = 0;
  };
  /** Re-reads every gate, the open Ashen Gate menu and the pressed states. Called by the hooks; never throws. */
  const refreshAll = async () => {
    await refreshExtras();
    if (open) await show({ focus: false });
    await syncPressed();
  };
  void refreshExtras().then(syncPressed);
  root.agmRefresh = refreshAll;
  root.agmSyncPressed = syncPressed;
  root.agmClose = close;
  root.agmIsOpen = () => open;
  return root;
}

/**
 * Draws, updates or removes the dock for the current user, and applies the page-level player settings that go with it (the
 * players list, the scene controls under the dock). Idempotent: running it again changes nothing. Returns the element when
 * the dock is showing, else null.
 */
export function applyPlayerDock({ game, doc, appearance, registry, tracker = null, getUi = () => globalThis.ui, tabs = null, peek = sharedPeek, storage = localStore(), layout = null, idle = null, toggleConfig = toggleUserConfiguration, configOpen = userConfigurationOpen, setTimer = null, clearTimer = null, memory, positions = null }) {
  const state = appearance?.getState?.() ?? {};
  const isGM = Boolean(game?.user?.isGM);
  try { applyPlayersList({ game, doc, state }); } catch (error) { console.warn('[ashen-gate-dock] Players list not updated', error); }
  const show = shouldShowDock({ isGM, setting: state.playerDock === true });
  const existing = doc?.getElementById?.(DOCK_ID) ?? null;
  const corner = state.playerDockCorner ?? 'top-left';
  const place = dock => {
    let where = corner;
    try { if (dock) where = dock.agmPositioner?.apply?.() ?? corner; } catch { where = corner; }
    try {
      // 0.85.0: the corner always applies, with or without docked controls. (The removed 0.83.0 stack used to override it.)
      const controls = Boolean(dock) && shouldDockControls({ isGM, setting: state.dockSceneControls === true, dockShown: true });
      const pullNav = !isGM && state.pullSceneNavigationLeft === true;
      if (dock) layout?.enable({ dock, corner: where, controls, pullNav, owner: 'player' });
      else { layout?.disable('player'); if (pullNav) layout?.enableNavOnly?.('player'); }
    } catch (error) { console.warn('[ashen-gate-dock] Scene controls not moved', error); }
  };
  // 0.107.0: the Actors-sidebar launchers hide while the dock shows (a minimized dock still shows), when Setup says so.
  const launchers = dockShown => applyLauncherHiding({ game, doc, dockShown, state });
  if (!show) { try { existing?.agmPositioner?.destroy?.(); } catch { /* none */ } existing?.remove(); if (!isGM) place(null); launchers(false); return null; }   // a GM never touches the shared body state (the GM dock owns it)
  if (existing) {
    existing.agmRefresh?.();
    place(existing);
    launchers(true);
    return existing;
  }
  const notify = message => { try { getUi()?.notifications?.warn?.(message); } catch { /* nothing to tell the player with */ } };
  const pos = positions ?? createPopoutPositions({ storage, getUserId: () => game.user?.id });
  const toggleTab = createTabToggler({ getUi, peek, tabs, notify, memory, positions: pos, idle });
  const userId = game.user?.id;
  const dock = buildDock(doc, { corner, minimized: readDockMinimized(storage, userId), actions: {
    combat: () => toggleTab('combat', 'popout', 'The combat tracker'),
    settings: () => toggleTab('settings', 'tab', 'Settings'),
    music: () => toggleTab('playlists', 'tab', 'The music controls'),
    macros: () => toggleTab('macros', 'tab', 'The macros'),
    userConfig: () => toggleConfig({ game }),
    isOpen: id => {
      if (id === 'combat' || id === 'settings' || id === 'music' || id === 'macros') return isSidebarTabOpen(id === 'music' ? 'playlists' : id, { ui: getUi() });
      if (id === 'user-config') return configOpen({ game });
      return false;
    },
    listEntries: () => evaluatePlayerEntries({ registry, isGM }),
    activate: entry => activateEntry(registry?.byId?.(entry.id) ?? entry, tracker),
    entryOpen: entry => entryIsOpen(registry?.byId?.(entry.id) ?? entry, tracker),
    setTimer, clearTimer,
    setMinimized: minimized => { writeDockMinimized(storage, userId, minimized); try { layout?.measure(); } catch { /* sizes catch up on the next render */ } },
    notify
  } });
  doc.body.append(dock);
  try { dock.agmPositioner = createDockPositioner({ doc, win: doc.defaultView ?? globalThis.window, dock, profile: 'player', userId, storage, getPreset: () => appearance?.getState?.()?.playerDockCorner ?? 'top-left', onChange: corner => { try { if (!layout?.update?.({ corner, owner: 'player' })) layout?.measure(); } catch { /* next render */ } }, noun: 'player dock' }); } catch (error) { console.warn('[ashen-gate-dock] Dock position not wired', error); }
  place(dock);
  launchers(true);
  return dock;
}

/** Hooks that re-check the module gates and pressed states without rebuilding the dock. */
export const LIVE_HOOKS = CORE_LIVE_HOOKS;
/** Close hooks that tell the position memory a pop-out has closed (the generic sidebar-tab one, and the combat tracker's own). */
export const POPOUT_CLOSE_HOOKS = CORE_POPOUT_CLOSE_HOOKS;

/**
 * Applies on install, on a setting change (live), when the sidebar or scene controls render, on `ready` and whenever a world
 * setting of an Ashen Gate module changes (Player Access on or off reaches connected players at once) or the registry changes.
 * Returns a function that stops listening.
 */
export function installPlayerDock({ game, hooks, registry, tracker = null, storage = localStore(), doc = globalThis.document, getUi = () => globalThis.ui, appearance, tabs = null, idle = null, layout = createControlsLayout({ doc }), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id) }) {
  const positions = createPopoutPositions({ storage, getUserId: () => game.user?.id, win: doc?.defaultView ?? globalThis.window, doc, setTimer, clearTimer });
  const apply = () => { try { applyPlayerDock({ game, doc, appearance, registry, tracker, getUi, tabs, idle, layout, setTimer, clearTimer, storage, positions }); } catch (error) { console.warn('[ashen-gate-dock] Player dock not updated', error); } };
  const refresh = () => { try { const dock = doc?.getElementById?.(DOCK_ID); if (dock) void dock.agmRefresh?.(); else apply(); } catch (error) { console.warn('[ashen-gate-dock] Player dock not refreshed', error); } };
  const offRegistry = registry?.onChange?.(refresh);
  const offTracker = tracker?.onChange?.(refresh);
  const off = () => { offRegistry?.(); offTracker?.(); };
  return installDockHooks({ hooks, doc, dockId: DOCK_ID, apply, refresh, positions, appearance, cleanup: () => { off?.(); layout?.disable('player'); applyLauncherHiding({ game, doc, dockShown: false, state: {} }); } });
}
