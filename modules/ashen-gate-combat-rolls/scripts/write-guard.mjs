/* ---- 0.10.2 Write guard: the Foundry side. Every world write this module makes goes through `guardedWrite` (see write-guard-core.mjs). ---- */
import {ID} from './constants.mjs';
import {createBudget} from './write-guard-core.mjs';

const TRIP_TEXT = 'Ashen Gate | Combat Rolls made too many changes in a few seconds and has paused its own changes for a minute to protect the game. Rolls still work; apply markers and effects by hand for now.';
const onTrip = () => {
  try { console.error(`[${ID}] Write guard tripped: more than the allowed number of world writes in a few seconds. Module writes are paused for a minute.`, new Error('write guard').stack); } catch { /* no console */ }
  try { globalThis.ui?.notifications?.error?.(TRIP_TEXT, {permanent: true}); } catch { /* no ui */ }
};
let budget = createBudget({onTrip});

/** Runs `write` (a function returning a promise) when the budget allows; otherwise skips it and resolves `skipped`. `label` names the write in the log. */
export async function guardedWrite(label, write, skipped = null) {
  if (!budget.allow()) {
    try { console.warn(`[${ID}] Skipped a change (${label}): module changes are paused.`); } catch { /* no console */ }
    return skipped;
  }
  return write();
}
export const writesPaused = () => budget.blocked();
/** Tests: a fresh budget, optionally with other limits or clock. */
export function resetWriteGuardForTests(options = {}) { budget = createBudget({onTrip, ...options}); }
