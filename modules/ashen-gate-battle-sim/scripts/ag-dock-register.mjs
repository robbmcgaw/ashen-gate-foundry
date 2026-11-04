/**
 * Ashen Gate shared helper: register a module's own entries with the Ashen Gate | Dock (contract ag-dock/1).
 * One identical copy ships in every module that has a dock entry (scripts/check.mjs keeps the copies identical).
 *
 * Nothing here depends on the Dock: this file never imports it. With the Dock missing, inactive or on another contract,
 * nothing happens and nothing throws, and the module keeps its own launcher. Listening starts at load time, so both load
 * orders work: the `ag-dock.ready` hook when the Dock starts after this module, and a check at `ready` when it is already up.
 * Registering is idempotent (the same id replaces itself), and each Dock api object is only registered with once.
 */
export const DOCK_MODULE_ID = 'ashen-gate-dock';
export const DOCK_CONTRACT = 'ag-dock/1';

/** An entry whose open() calls the owning module's own public api.open() when clicked. */
export function launcherEntry({id, moduleId, label, icon, tooltip, group, order, gmOrder, audience = 'both', gating = 'player-access', placement = 'menu'}) {
  return {
    id, moduleId, label, icon, tooltip, group, placement, audience, gating, order, gmOrder,
    open: async () => {
      const mod = globalThis.game?.modules?.get?.(moduleId);
      if (!mod?.active || typeof mod.api?.open !== 'function') return false;
      await mod.api.open();
      return true;
    },
  };
}

/** Register entries with a Dock api. Returns how many were registered; 0 when the Dock is missing or on another contract. Never throws. */
export function registerEntries(dockApi, entries) {
  let count = 0;
  try {
    if (!dockApi || dockApi.contract !== DOCK_CONTRACT || typeof dockApi.register !== 'function') return 0;
    for (const entry of entries) {
      try { dockApi.register(entry); count++; } catch (error) { console.warn(`${entry?.moduleId ?? 'ashen-gate'} | the Dock refused ${entry?.id}`, error); }
    }
  } catch (error) { console.warn('ashen-gate | could not register with the Dock', error); }
  return count;
}

/**
 * Call once while the module loads. `entries` is an array or a function returning one. Registers on `ag-dock.ready` and,
 * at `ready`, when the Dock is already active.
 */
export function adoptDock(entries, {hooks = globalThis.Hooks, getGame = () => globalThis.game} = {}) {
  const seen = new WeakSet();
  const list = () => (typeof entries === 'function' ? entries() : entries) ?? [];
  const attempt = dockApi => {
    try {
      if (!dockApi || typeof dockApi !== 'object' || seen.has(dockApi)) return;
      if (registerEntries(dockApi, list())) seen.add(dockApi);
    } catch (error) { console.warn('ashen-gate | Dock registration skipped', error); }
  };
  try {
    hooks?.on?.('ag-dock.ready', attempt);
    hooks?.once?.('ready', () => {
      try { const dock = getGame()?.modules?.get?.(DOCK_MODULE_ID); if (dock?.active) attempt(dock.api); } catch (error) { console.warn('ashen-gate | Dock check skipped', error); }
    });
  } catch (error) { console.warn('ashen-gate | could not listen for the Dock', error); }
}
