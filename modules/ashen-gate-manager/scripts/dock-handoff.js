/**
 * The Dock hand-off (0.108.0). When the Dock module (`ashen-gate-dock`) is active it draws the player dock, the GM dock and the player-screen chrome,
 * and this module stands down: it installs none of them and shows a pointer in GM Setup instead. Disable the Dock and everything here runs as it did.
 *
 * Reads only `game.modules.get(id).active`, the Dock's manifest `flags` and its public `api` (checked by contract string, never by version).
 * Nothing is imported from the Dock. Decided once, at ready: a manifest flag and an `active` state do not change while the world runs.
 */
export const DOCK_MODULE_ID = 'ashen-gate-dock';
export const DOCK_CONTRACT = 'ag-dock/1';
export const DOCK_SETUP_CONTRACT = 'ag-dock-setup/1';

/** true when the Dock is installed, enabled and says (manifest flag) that it provides ag-dock/1. A manifest that cannot be read counts as "no". */
export function dockOwnsChrome(game) {
  try {
    const mod = game?.modules?.get?.(DOCK_MODULE_ID);
    if (mod?.active !== true) return false;
    const provides = mod.flags?.[DOCK_MODULE_ID]?.provides;
    return Array.isArray(provides) && provides.includes(DOCK_CONTRACT);
  } catch { return false; }
}

/** The Dock's public api when it speaks ag-dock/1, else null. */
export function dockApi(game) {
  try {
    const api = game?.modules?.get?.(DOCK_MODULE_ID)?.api;
    return api?.contract === DOCK_CONTRACT ? api : null;
  } catch { return null; }
}

/**
 * The Dock's setup hosting hook (ag-dock-setup/1) when this General Manager can show the form in its Modules area: the Dock must own the docks and offer
 * `mount` and `registerHost` (Dock 0.2.0 and later). Otherwise null, and the Modules area shows nothing new.
 */
export function dockSetup(game) {
  try {
    if (!dockOwnsChrome(game)) return null;
    const setup = dockApi(game)?.setup;
    return setup?.contract === DOCK_SETUP_CONTRACT && typeof setup.mount === 'function' && typeof setup.registerHost === 'function' ? setup : null;
  } catch { return null; }
}

/** Opens the Dock's settings window (GM only; the Dock refuses anyone else). Resolves true when it was asked. */
export async function openDockSettings(game, {tab} = {}) {
  const api = dockApi(game);
  if (typeof api?.open !== 'function') return false;
  await api.open(tab ? {tab} : undefined);
  return true;
}
