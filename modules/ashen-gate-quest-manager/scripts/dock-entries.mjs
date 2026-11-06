/**
 * Ashen Gate | Dock entries (contract ag-dock/1). Quest Log registers its own two entries, so they appear in the Dock without
 * the Dock naming it. The values match the Dock's built-in Ashen table; when the Dock is missing nothing happens (see ag-dock-register.mjs).
 */
import {launcherEntry} from './ag-dock-register.mjs';

const MODULE_ID = 'ashen-gate-quest-manager';
const trackingApi = () => globalThis.game?.modules?.get?.(MODULE_ID)?.api?.tracking;

/** Show the tracked-objectives overlay if hidden, hide it if shown (the player's own tracker preference). */
async function toggleTracker() {
  const api = trackingApi();
  if (typeof api?.set !== 'function' || typeof api?.getState !== 'function') return false;
  const state = await api.getState();
  await api.set({visible: state?.visible !== true});
  return true;
}
async function trackerShown() {
  try { const api = trackingApi(); return typeof api?.getState === 'function' ? (await api.getState())?.visible === true : false; } catch { return false; }
}

export const DOCK_ENTRIES = [
  launcherEntry({id: 'quest-log', moduleId: MODULE_ID, label: 'Quest Log', icon: 'fa-solid fa-scroll', tooltip: 'Open the Quest Log', group: 'run', order: 10, gmOrder: 50}),
  {
    id: 'quest-tracker', moduleId: MODULE_ID, label: 'Objectives overlay', icon: 'fa-solid fa-bullseye', tooltip: 'Show or hide the tracked quest objectives on screen (the Quest Log window opens from the Ashen Gate menu)',
    group: 'run', placement: 'button', audience: 'players', gating: 'player-access', order: 40, gmOrder: 45,
    open: toggleTracker,
    toggle: {isOpen: trackerShown, close: toggleTracker},
  },
];
