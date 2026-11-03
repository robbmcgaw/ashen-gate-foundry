/**
 * The ownership switch's General Manager half (read at `init`, static, no timing dependence): exactly one dock runs.
 *
 *   Manager not installed or disabled       -> the Dock runs standalone
 *   Manager declares it defers (manifest flag) -> the Dock runs; Manager stands down
 *   Manager is active but does not declare it  -> the Dock stands by (draws and hides nothing); the old Manager keeps its dock
 *
 * Reads only `game.modules.get(id).active` and the manifest `flags`. Nothing from Manager is imported.
 */
import { CONTRACT } from '../config.js';

export const MANAGER_ID = 'ashen-gate-manager';
/** Manager 0.108.0 and later declare `flags: {"ashen-gate": {"defersDockTo": "ag-dock/1"}}`. */
export const DEFER_FLAG_SCOPE = 'ashen-gate';
export const DEFER_FLAG_KEY = 'defersDockTo';

export function managerDefers(mod) {
  try { return mod?.flags?.[DEFER_FLAG_SCOPE]?.[DEFER_FLAG_KEY] === CONTRACT; } catch { return false; }
}

/** {mode: 'run' | 'standby', reason}. A manifest that cannot be read counts as "does not defer", which keeps the old dock (still exactly one). */
export function decideOwnership(game) {
  try {
    const manager = game?.modules?.get?.(MANAGER_ID);
    if (!manager?.active) return { mode: 'run', reason: 'standalone' };
    if (managerDefers(manager)) return { mode: 'run', reason: 'manager-defers' };
    return { mode: 'standby', reason: 'manager-too-old' };
  } catch { return { mode: 'standby', reason: 'unreadable' }; }
}
