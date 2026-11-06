/**
 * Ashen Gate | Dock entries (contract ag-dock/1). Utilities registers its own two entries, so they appear in the Dock without
 * the Dock naming it. The values match the Dock's built-in Ashen table; when the Dock is missing nothing happens (see ag-dock-register.mjs).
 */
import {launcherEntry} from './ag-dock-register.mjs';
import {featureEnabled} from './features.mjs';

const MODULE_ID = 'ashen-gate-utilities';
const conditionsApi = () => globalThis.game?.modules?.get?.(MODULE_ID)?.api?.conditions;

/** Show or hide the Conditions overlay: toggleOverlay() when there is one, else openOverlay(). */
async function toggleConditions() {
  const api = conditionsApi();
  if (typeof api?.toggleOverlay === 'function') { await api.toggleOverlay(); return true; }
  if (typeof api?.openOverlay !== 'function') return false;
  await api.openOverlay();
  return true;
}
async function conditionsOpen() {
  try { const fn = conditionsApi()?.isOverlayOpen; return typeof fn === 'function' ? (await fn()) === true : false; } catch { return false; }
}

export const DOCK_ENTRIES = [
  launcherEntry({id: 'utilities', moduleId: MODULE_ID, label: 'Utilities', icon: 'fa-solid fa-dice-d20', tooltip: 'Open Utilities: party stash, Award Gold, group rolls and conditions', group: 'run', order: 100, gmOrder: 40}),
  {
    id: 'conditions', moduleId: MODULE_ID, label: 'Conditions', icon: 'fa-solid fa-heart-pulse', tooltip: 'Show or hide the conditions window',
    group: 'run', placement: 'button', audience: 'both', gating: 'player-access', order: 30, gmOrder: 20,
    open: toggleConditions,
    toggle: {isOpen: conditionsOpen, close: toggleConditions},
  },
];

/**
 * 0.46.0: the entries to register for the saved Features map `raw`. The Utilities launcher is always there; the Conditions entry only
 * while the Conditions feature is on (a missing key means on). Read at registration time, so an OFF feature registers nothing.
 */
export const dockEntriesFor = raw => DOCK_ENTRIES.filter(entry => entry.id !== 'conditions' || featureEnabled(raw, 'conditions'));
