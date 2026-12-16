/* ---- 0.2.0 Auto reveal and the Action marker: the Foundry side. ----
   Auto reveal: once a hit lands on a target, its AC is shown to players for the rest of the combat. Only a flag (the target's key set to true) is stored on
   the combat, never an AC value, and only a GM client writes it: a player's client asks the active GM client, which checks the hit against the chat message
   (verifyReveal). With no combat running the reveal is kept in this client's memory until the page reloads.
   Action marker: a flag on the actor saying its Action was used this round of the combat; it is read against the current round, so nothing has to clear it. */
import {guardedWrite} from './write-guard.mjs';
import {ID} from './constants.mjs';
import {REVEAL_FLAG, revealKey, revealedKeys, verifyReveal} from './visibility-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
const memory = new Set();
export const resetRevealMemory = () => memory.clear();

/** The keys revealed now: the combat flag plus this client's memory (used when no combat is running). */
export function currentReveals() {
  const combat = safe(() => game.combat, null);
  const keys = combat ? revealedKeys(combat.flags?.[ID]?.[REVEAL_FLAG]) : new Set();
  for (const k of memory) keys.add(k);
  return keys;
}
/** Records that a hit revealed this target. GM clients write the combat flag; others return false and the caller asks the GM (see requestReveal). */
export async function writeReveal(targetUuid) {
  const key = revealKey(targetUuid); if (!key) return false;
  memory.add(key);
  const combat = safe(() => game.combat, null);
  if (!combat || !safe(() => game.user.isGM === true, false)) return false;
  if (combat.flags?.[ID]?.[REVEAL_FLAG]?.[key] === true) return true;
  await guardedWrite('reveal AC', () => combat.update({[`flags.${ID}.${REVEAL_FLAG}.${key}`]: true}));
  return true;
}
/** The GM client's side of a player's request (main.mjs calls this once the sender is known). */
export async function executeRevealAc(msg, user) {
  const key = await verifyReveal(msg, user, {getMessage: async id => { for (let i = 0; i < 4; i++) { const m = game.messages.get(id); if (m) return m; await new Promise(r => setTimeout(r, 400)); } return null; }});
  const combat = safe(() => game.combat, null);
  memory.add(key);
  if (combat && combat.flags?.[ID]?.[REVEAL_FLAG]?.[key] !== true) await guardedWrite('reveal AC', () => combat.update({[`flags.${ID}.${REVEAL_FLAG}.${key}`]: true}));
  return 'Revealed.';
}
export function installRevealHooks() {
  Hooks.on('deleteCombat', () => memory.clear());
}

/* ---------- the Action marker ---------- */
export const ACTION_FLAG = 'actionUsed';
const inCombat = () => { const c = safe(() => game.combat, null); return c?.started ? c : null; };
/** true / false when a combat is running, null outside combat (the panel then shows no Action marker). */
export function actionUsed(actor) {
  const c = inCombat(); if (!c) return null;
  const m = safe(() => actor?.flags?.[ID]?.[ACTION_FLAG], null);
  return Boolean(m && m.combat === c.id && m.round === c.round);
}
/** Marks the Action as used for this round of the running combat; nothing outside combat. */
export async function markActionUsed(actor) {
  const c = inCombat(); if (!c || typeof actor?.update !== 'function') return false;
  // 0.10.2: already marked for this round: no write (each actor update wakes every module's updateActor hook on every client).
  if (actionUsed(actor) === true) return true;
  await guardedWrite('Action marker', () => actor.update({[`flags.${ID}.${ACTION_FLAG}`]: {combat: c.id, round: c.round}}));
  return true;
}
