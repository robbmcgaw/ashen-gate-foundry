/**
 * The Ashen fallback table: entries for ids nobody registered, so the Dock alone reproduces the dock General Manager 0.107.0 drew.
 * This is the only place (besides the migration, the ownership switch and the Test players helper) that names other modules.
 * A fallback entry is used only for an id with no registration; a real registration replaces it live.
 *
 * Every entry calls the module's public `api.open()` (or its `conditions` / `tracking` API) at click time, feature-detected.
 */

/** Quest Log's tracker overlay: shows it if hidden, hides it if shown (the player's own tracker preference). */
export async function toggleQuestTracker({ modules }) {
  const api = modules?.get?.('ashen-gate-quest-manager')?.api;
  if (typeof api?.tracking?.set !== 'function' || typeof api?.tracking?.getState !== 'function') return false;
  const state = await api.tracking.getState();
  await api.tracking.set({ visible: state?.visible !== true });
  return true;
}
/** Utilities' Conditions overlay: opens it. */
export async function openConditions({ modules }) {
  const api = modules?.get?.('ashen-gate-utilities')?.api;
  if (typeof api?.conditions?.openOverlay !== 'function') return false;
  await api.conditions.openOverlay();
  return true;
}
/** Shows or hides the Conditions overlay: `toggleOverlay()` when Utilities has it, else the older `openOverlay()`. */
export async function toggleConditions({ modules }) {
  const api = modules?.get?.('ashen-gate-utilities')?.api;
  if (typeof api?.conditions?.toggleOverlay === 'function') { await api.conditions.toggleOverlay(); return true; }
  return openConditions({ modules });
}
/** Is the Conditions overlay open? Needs `isOverlayOpen()`; without it the button is never shown as pressed. */
export async function conditionsOpen({ modules }) {
  try { const fn = modules?.get?.('ashen-gate-utilities')?.api?.conditions?.isOverlayOpen; return typeof fn === 'function' ? (await fn()) === true : false; } catch { return false; }
}
/** Is Quest Log's tracker overlay shown? */
export async function questTrackerOpen({ modules }) {
  try { const api = modules?.get?.('ashen-gate-quest-manager')?.api; return typeof api?.tracking?.getState === 'function' ? (await api.tracking.getState())?.visible === true : false; } catch { return false; }
}

const hasOpen = api => typeof api?.open === 'function';

/** The table. `modules` is a getter for game.modules so a fresh read happens at click time. */
export function ashenFallbackEntries(modules) {
  const mods = () => modules();
  const launcher = (id, moduleId, label, icon, order, gmOrder, group, tooltip, audience = 'both', gating = 'player-access') => ({
    id, moduleId, label, icon, tooltip, group, placement: 'menu', audience, gating, order, gmOrder, needs: hasOpen,
    open: async () => {
      const mod = mods()?.get?.(moduleId);
      if (!mod?.active || !hasOpen(mod.api)) return false;
      await mod.api.open();
      return true;
    }
  });
  return [
    launcher('quest-log', 'ashen-gate-quest-manager', 'Quest Log', 'fa-solid fa-scroll', 10, 50, 'run', 'Open the Quest Log'),
    launcher('renown', 'ashen-gate-factions', 'Renown', 'fa-solid fa-shield-halved', 20, 60, 'run', 'Open Renown'),
    launcher('professions', 'ashen-gate-profession-ledger', 'Professions', 'fa-solid fa-book-open', 30, 80, 'prep', 'Open the Profession Ledger'),
    launcher('skill-trees', 'ashen-gate-skill-trees', 'Skill Trees', 'fa-solid fa-diagram-project', 40, 90, 'prep', 'Open Skill Trees'),
    launcher('codex', 'ashen-gate-locations', 'Codex', 'fa-solid fa-map-location-dot', 50, 30, 'run', 'Open the Codex'),
    launcher('headquarters', 'ashen-gate-headquarters', 'Headquarters', 'fa-solid fa-building', 60, 110, 'prep', 'Open Headquarters'),
    launcher('cinders', 'ashen-gate-cinders', 'Cinders', 'fa-solid fa-fire', 70, 100, 'prep', 'Open Cinders'),
    // Downtime: a player dock menu entry since Manager 0.107.1, and (Dock 0.2.0) in the GM dock's Prep and rules group, after Headquarters.
    launcher('downtime', 'ashen-gate-downtime', 'Downtime', 'fa-solid fa-campground', 80, 115, 'prep', 'Open Downtime'),
    launcher('utilities', 'ashen-gate-utilities', 'Utilities', 'fa-solid fa-dice-d20', 100, 40, 'run', 'Open Utilities: party stash, Award Gold, group rolls and conditions'),
    launcher('battle-sim', 'ashen-gate-battle-sim', 'Battle Sim', 'fa-solid fa-chess-knight', 110, 70, 'run', 'Open Battle Sim', 'gm', 'none'),
    launcher('manager', 'ashen-gate-manager', 'Manager', 'fa-solid fa-book-skull', 120, 120, 'setup', 'Open General Manager', 'gm', 'none'),
    {
      id: 'conditions', moduleId: 'ashen-gate-utilities', label: 'Conditions', icon: 'fa-solid fa-heart-pulse', tooltip: 'Show or hide the conditions window',
      group: 'run', placement: 'button', audience: 'both', gating: 'player-access', order: 30, gmOrder: 20,
      needs: api => typeof api?.conditions?.toggleOverlay === 'function' || typeof api?.conditions?.openOverlay === 'function',
      open: () => toggleConditions({ modules: mods() }),
      toggle: { isOpen: () => conditionsOpen({ modules: mods() }), close: () => toggleConditions({ modules: mods() }) }
    },
    {
      id: 'quest-tracker', moduleId: 'ashen-gate-quest-manager', label: 'Objectives overlay', icon: 'fa-solid fa-bullseye', tooltip: 'Show or hide the tracked quest objectives on screen (the Quest Log window opens from the Ashen Gate menu)',
      group: 'run', placement: 'button', audience: 'players', gating: 'player-access', order: 40, gmOrder: 45,
      needs: api => typeof api?.tracking?.set === 'function' && typeof api?.tracking?.getState === 'function',
      open: () => toggleQuestTracker({ modules: mods() }),
      toggle: { isOpen: () => questTrackerOpen({ modules: mods() }), close: () => toggleQuestTracker({ modules: mods() }) }
    }
  ];
}
