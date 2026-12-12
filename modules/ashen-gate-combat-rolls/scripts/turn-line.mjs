/* ---- 0.7.0 The GM's turn line: the Foundry half. ----
   Runs on the coordinating GM client only (main.mjs decides). At the start of an NPC's turn it reads the creature's combat data as plain properties (the shared
   rules; never getFlag) and whispers one card to the GMs. Reading writes nothing; the card's "Target it" button sets this GM's own targets, and that is all. */
import {guardedWrite} from './write-guard.mjs';
import {ID, escapeHTML} from './constants.mjs';
import {TURN_LINES, buildTurnLines, turnCardHTML, lastAttackerOf} from './turn-line-core.mjs';
import {markedBy} from './ag-rules-contracts.mjs';
import {tokenDistanceFeet} from './panel-extras-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
export const turnLinesOn = () => safe(() => game.settings.get(ID, TURN_LINES) !== false, true);
export function registerTurnLineSettings() {
  game.settings.register(ID, TURN_LINES, {name: 'Combat Rolls: GM turn line for NPCs', scope: 'world', config: false, type: Boolean, default: true});
}
const isGM = () => safe(() => game.user?.isGM === true, false);
/** The GM's last "Target it" per combat and token, for a sticky targeting order. Memory only: nothing is stored. */
const picks = new Map();
const posted = new Set();
export const resetTurnLinesForTests = () => { picks.clear(); posted.clear(); };

const gridOf = () => safe(() => ({size: canvas.grid.size, distance: canvas.scene.grid.distance, units: canvas.scene.grid.units, square: canvas.grid.type === CONST.GRID_TYPES.SQUARE}), null);
const rectOf = (t, size) => ({x: t.x, y: t.y, width: t.width * size, height: t.height * size});
const hpPctOf = actor => safe(() => { const hp = actor.system.attributes.hp; return hp.max > 0 ? (hp.value / hp.max) * 100 : 100; }, 100);
/**
 * Who last damaged this NPC in this combat, read from the chat log (dnd5e damage messages created since the combat was; see lastAttackerOf). Returns
 * {token, actor} or null when it is not known, and then the "lastAttacker" selector is skipped.
 */
export function lastAttackerFor(combat, combatant) {
  return safe(() => {
    const since = Number(combat?._stats?.createdTime);
    const t = combatant.token, a = combatant.actor;
    const me = {tokens: [t?.id, t?.uuid], actors: [a?.id, a?.uuid]};
    return lastAttackerOf([...(game.messages ?? [])].slice(-400), {me, since});
  }, null);
}
/** The creatures this NPC could target: the other combatants on the opposing side that are standing and not hidden. */
export function candidatesFor(combat, combatant) {
  const grid = gridOf(), me = combatant.token, out = [];
  const last = lastAttackerFor(combat, combatant);
  const mine = safe(() => me?.disposition, 0);
  for (const c of combat.combatants ?? []) {
    if (c.id === combatant.id || c.isDefeated || !c.token || c.token.hidden || !c.actor) continue;
    if (mine * c.token.disposition !== -1) continue;
    const a = c.actor, hp = safe(() => a.system.attributes.hp, {}), st = safe(() => a.statuses, new Set());
    out.push({
      id: c.token.id, name: c.token.name ?? c.name, distFt: grid && me ? tokenDistanceFeet(rectOf(me, grid.size), rectOf(c.token, grid.size), grid) : null,
      hp: Number(hp.value), maxHp: Number(hp.max), ac: safe(() => Number(a.system.attributes.ac.value), null),
      concentrating: st.has?.('concentrating') === true, restrained: st.has?.('restrained') === true,
      marked: markedBy(combatant.actor, a), lastAttacker: Boolean(last) && (last.token ? last.token === c.token.id : last.actor === a.id), classes: safe(() => Object.keys(a.classes ?? {}).map(k => k.toLowerCase()), [])
    });
  }
  return out;
}
const autoRechargeOn = () => safe(() => game.settings.get('dnd5e', 'autoRecharge') !== 'no', true);

/**
 * Builds the card for the combatant whose turn it is and whispers it to the GMs. Returns the message, or null when there is nothing to say (a player's
 * character, a creature with no combat data, the setting off, a card already posted for this turn).
 */
export async function postTurnLine(combat, {delay = 600} = {}) {
  if (!isGM() || !turnLinesOn() || !combat?.started) return null;
  const combatant = combat.combatant, actor = combatant?.actor;
  if (!actor || combatant.isDefeated || actor.type === 'character' || safe(() => actor.hasPlayerOwner, false)) return null;
  const key = `${combat.id}|${combat.round}|${combat.turn}`;
  if (posted.has(key)) return null;
  posted.add(key); if (posted.size > 200) posted.delete(posted.values().next().value);
  // dnd5e rolls a recharge at the start of the turn; give it a moment so the card reads the result.
  if (delay) await new Promise(r => { setTimeout(r, delay); });
  if (combat.combatant?.id !== combatant.id) return null;
  const items = [...(actor.items ?? [])];
  const lines = buildTurnLines({
    actor, items, candidates: candidatesFor(combat, combatant), hpPct: hpPctOf(actor), round: combat.round ?? 1,
    concentrating: safe(() => actor.statuses?.has?.('concentrating') === true, false), autoRecharge: autoRechargeOn(), previousId: picks.get(`${combat.id}|${combatant.tokenId}`) ?? null
  });
  const content = turnCardHTML({name: combatant.name ?? actor.name, lines}, escapeHTML);
  if (!content) return null;
  const whisper = safe(() => [...game.users].filter(u => u.isGM).map(u => u.id), []);
  if (!whisper.length) return null;
  try { return await guardedWrite('GM turn line', () => ChatMessage.create({content, whisper, flags: {[ID]: {turnLine: {combat: combat.id, token: combatant.tokenId}}}})); }
  catch (e) { safe(() => console.warn(`[${ID}] The GM turn line could not be posted.`, e), null); return null; }
}

/** The "Target it" click: this GM's own targets only. The permission check is here, not in the button. */
export function targetIt(tokenId, {combatId = null, fromTokenId = null} = {}) {
  if (!isGM()) throw Error('Only a GM can use the turn line.');
  const token = safe(() => canvas.tokens.get(tokenId), null);
  if (!token) throw Error('That creature is not on this scene.');
  token.setTarget(true, {releaseOthers: true, groupSelection: false});
  if (combatId && fromTokenId) picks.set(`${combatId}|${fromTokenId}`, tokenId);
  return token.name;
}
export function bindTurnCard(message, html) {
  const root = html?.querySelector ? html : html?.[0];
  const meta = message?.flags?.[ID]?.turnLine;
  for (const b of root?.querySelectorAll?.('[data-agcr-target]') ?? []) b.addEventListener('click', () => {
    try { targetIt(b.dataset.agcrTarget, {combatId: meta?.combat, fromTokenId: meta?.token}); }
    catch (e) { globalThis.ui?.notifications?.warn?.(e?.message ?? String(e)); }
  });
}

/** updateCombat: a new turn or round started on the coordinating GM client. */
export function onUpdateCombat(combat, changes, {isCoordinator = () => true, delay} = {}) {
  if (!changes || !('turn' in changes || 'round' in changes) || !isGM() || !isCoordinator()) return Promise.resolve(null);
  return postTurnLine(combat, {delay});
}
export function installTurnLineHooks({isCoordinator, warn = m => console.warn(`[${ID}] ${m}`)}) {
  Hooks.on('updateCombat', (c, ch) => { onUpdateCombat(c, ch, {isCoordinator}).catch(e => warn(`GM turn line: ${e?.message ?? e}`)); });
  Hooks.on('renderChatMessageHTML', (m, html) => { if (m?.flags?.[ID]?.turnLine && isGM()) bindTurnCard(m, html); });
}
