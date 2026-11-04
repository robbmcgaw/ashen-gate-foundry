/**
 * Ashen Gate | Dock: the player dock, the GM dock and the player-screen chrome that goes with them (sidebar tabs, players list, scene
 * controls, collapse). See README.md. Exactly one dock runs: the ownership switch (presets/ashen-handshake.js) is read once at `init`.
 *
 * Presentation only: nothing here writes a Foundry document. Every step is guarded, so a failure leaves players with a plain, un-hidden
 * Foundry (fail open) and the GM with a console message.
 */
import { MODULE_ID, VERSION, CONTRACT, LOG } from './config.js';
import { registerDockSettings } from './settings.js';
import { createDockState } from './state.js';
import { createRegistry } from './registry.js';
import { createApi } from './api.js';
import { ashenFallbackEntries } from './presets/ashen-fallback.js';
import { ashenSource } from './presets/ashen-source.js';
import { decideOwnership } from './presets/ashen-handshake.js';
import { runMigration } from './presets/ashen-migration.js';
import { installSidebarTabHider } from './sidebar-tabs.js';
import { installSceneToolPolicy } from './scene-tools.js';
import { clearPosition } from './dock-position.js';
import { startSidebarCollapsed } from './sidebar-collapse.js';
import { installSidebarIdleCollapse } from './sidebar-idle.js';
import { installPlayerDock } from './player-dock.js';
import { installGmDock } from './gm-dock.js';
import { setEntrySource, CORE_GM_ENTRIES } from './gm-dock-layout.js';
import { getSetupWindowClass } from './setup-window.js';
import { createWindowTracker } from './window-tracker.js';
import { createSetupForm } from './setup-form.js';
import { openMaintenance } from './maintenance.js';
import { installWindowClearance } from './window-clearance.js';

const toast = (message, warn = false) => { try { globalThis.ui?.notifications?.[warn ? 'warn' : 'info']?.(message); } catch { /* nothing to show it with */ } };
const STANDBY_BANNER = 'Update General Manager to use the Dock. Until then General Manager keeps drawing its own dock and this module stays idle.';

let mode = { mode: 'standby', reason: 'not-started' };
let running = 'idle'; // idle | running | standby | failed
let failure = '';
let state = null, registry = null, api = null;
const stops = [];
let setupWindow = null;

const status = () => ({ state: running, reason: running === 'failed' ? failure : mode.reason, version: VERSION, contract: CONTRACT });

function openSetup({ tab } = {}) {
  const Window = getSetupWindowClass();
  if (!Window) throw new Error('The Dock settings need Foundry V14 windows, which are not available here.');
  const deps = { game, state, doc: document, resetPosition, fromUuid: globalThis.fromUuid, notify: m => toast(m), banner: running === 'standby' ? STANDBY_BANNER : '', openMaintenance: () => openMaintenance({ game, notify: m => toast(m), resetGmView: () => api.resetGmView() }) };
  if (!setupWindow) setupWindow = new Window({ deps, tab: tab ?? 'player' });
  const win = setupWindow;
  return Promise.resolve(win.render({ force: true })).then(() => { if (tab) win.form?.show(tab); return win; });
}

/** For General Manager's Modules area later (ag-dock-setup/1): renders the same form into a container the host supplies. */
function mountSetup({ container, tab = 'player', onDirty = () => {}, hideTabs = false } = {}) {
  if (!container) throw new TypeError('mount needs a container');
  const form = createSetupForm(container.ownerDocument ?? document, { game, state, fromUuid: globalThis.fromUuid, notify: m => toast(m), onDirty, tab, hideTabs, resetPosition });
  container.append(form.root);
  return form;
}

/** This person's dock back at its preset on this device. */
function resetPosition() {
  const profile = game.user?.isGM ? 'gm' : 'player';
  const dock = document.getElementById(profile === 'gm' ? 'agm-gm-dock' : 'agm-player-dock');
  if (dock?.agmPositioner) { dock.agmPositioner.reset(); return true; }
  return clearPosition(globalThis.localStorage, profile, game.user?.id);
}

function installChrome() {
  const doc = document, getUi = () => globalThis.ui;
  const keep = fn => { try { const stop = fn(); if (typeof stop === 'function') stops.push(stop); return stop; } catch (error) { console.warn(`${LOG} A part of the dock was not installed`, error); return null; } };
  let sidebarTabs = null, sidebarIdle = null;
  const tracker = createWindowTracker({ hooks: Hooks });
  stops.push(() => tracker.dispose());
  sidebarTabs = keep(() => installSidebarTabHider({ game, hooks: Hooks, doc, getUi, appearance: state }));
  keep(() => { startSidebarCollapsed({ game, hooks: Hooks, getUi, appearance: state }).run(); return null; });
  sidebarIdle = keep(() => installSidebarIdleCollapse({ game, hooks: Hooks, doc, getUi, appearance: state, onCollapsed: () => sidebarTabs?.apply?.(), isDockMenuOpen: () => Boolean(doc.getElementById('agm-player-dock')?.agmIsOpen?.()) }));
  const sceneTools = keep(() => { const t = installSceneToolPolicy({ game, hooks: Hooks, getUi }); t.attach(state); return () => t.stop(); });
  keep(() => installPlayerDock({ game, hooks: Hooks, doc, getUi, appearance: state, registry, tracker, tabs: sidebarTabs, idle: sidebarIdle?.idle }));
  keep(() => installWindowClearance({ doc, hooks: Hooks }));
  keep(() => installGmDock({ game, hooks: Hooks, doc, getUi, registry, tracker, getSetting: key => state.read(key), tabs: sidebarTabs, openCustomize: () => api.customize(), appearance: state }));
}

Hooks.once('init', () => {
  mode = decideOwnership(game);
  state = createDockState({ game, source: ashenSource });
  registry = createRegistry({ game, fallback: ashenFallbackEntries(() => game.modules) });
  registerDockSettings({ game, onChange: (key, value, userId) => state.noteChange(key, value, userId) });
  setEntrySource(() => [...CORE_GM_ENTRIES, ...registry.entries('gm')]);
  api = createApi({ game, registry, state, status, openSetup, mountSetup, resetPosition, notify: m => toast(m) });
  const self = game.modules.get(MODULE_ID);
  if (self) self.api = api;
  // The Dock's own entry in Configure Settings > Module Settings. The window it opens is the same one api.open() shows.
  const Base = foundry?.applications?.api?.ApplicationV2;
  if (Base) {
    class DockSettingsMenu extends Base {
      async render() { try { await api.open(); } catch (error) { toast(error?.message ?? String(error), true); } return this; }
    }
    game.settings.registerMenu(MODULE_ID, 'setup', { name: 'Ashen Gate | Dock', label: 'Dock settings…', hint: 'The player dock, the GM dock and what players see on their own screen.', icon: 'fa-solid fa-grip', type: DockSettingsMenu, restricted: true });
  }
  // Recovery path: a keybinding (unbound by default; shown in Configure Controls) next to the Configure Settings button above.
  try {
    game.keybindings?.register?.(MODULE_ID, 'openSetup', { name: 'Open Dock settings', hint: 'Opens the Dock settings, even when the docks and tools are hidden.', editable: [], restricted: true,
      onDown: () => { api.open().catch(error => toast(error?.message ?? String(error), true)); return true; } });
  } catch (error) { console.warn(`${LOG} Keybinding not registered`, error); }
});

Hooks.once('ready', () => {
  running = mode.mode === 'run' ? 'idle' : 'standby';
  if (mode.mode !== 'run') { running = 'standby'; Hooks.callAll('ag-dock.ready', api); return; }
  try {
    installChrome();
    running = 'running';
    // Automatic, on a GM's load only. Copy-only; players see the same thing through the read-through before it runs.
    if (game.user?.isGM) void runMigration({ game, notify: m => toast(m) }).catch(error => console.warn(`${LOG} Settings not copied`, error));
  } catch (error) {
    running = 'failed'; failure = error?.message ?? String(error);
    console.error(`${LOG} The dock did not start; Foundry is shown as it is`, error);
    for (const stop of stops.splice(0)) { try { stop(); } catch { /* already gone */ } }
  }
  Hooks.callAll('ag-dock.ready', api);
});

