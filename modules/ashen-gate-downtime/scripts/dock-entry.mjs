/**
 * Ashen Gate | Dock entry (contract ag-dock/1). Downtime registers for both the GM and players: the GM sets up periods and
 * approves, so the GM dock lists it too (under Prep and rules). Nothing depends on the Dock being installed: a missing Dock,
 * a different contract or a registration that throws means nothing happens and Downtime still opens from the Actors sidebar.
 */
import {MODULE_ID} from './constants.mjs';

export const DOCK_MODULE_ID = 'ashen-gate-dock';
export const DOCK_CONTRACT = 'ag-dock/1';
export const DOCK_ENTRY_ID = 'downtime';

/** The entry the Dock registers. `open` is Downtime's own open(); its refusals are shown by `onError`. */
export function dockEntry({open, onError = () => {}}) {
  return {
    id: DOCK_ENTRY_ID, moduleId: MODULE_ID, label: 'Downtime', icon: 'fa-solid fa-campground', tooltip: 'Open Downtime',
    group: 'prep', placement: 'menu', audience: 'both', gating: 'player-access', order: 80, gmOrder: 115,
    open: async () => { try { await open(); } catch (err) { onError(err); } },
  };
}

/** Register with the Dock if it is running this contract. Returns true when registered. Never throws. */
export function registerWithDock({dockApi, open, onError}) {
  try {
    if (!dockApi || dockApi.contract !== DOCK_CONTRACT || typeof dockApi.register !== 'function') return false;
    dockApi.register(dockEntry({open, onError}));
    return true;
  } catch (err) {
    console.warn(`${MODULE_ID} | could not register with the Dock`, err);
    return false;
  }
}
