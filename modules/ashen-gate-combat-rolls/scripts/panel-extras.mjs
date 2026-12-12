/* ---- 0.41.0 Combat Rolls panel extras: the Foundry side. ----
   Reads tokens and the once-per-turn markers, writes the markers, spends effects, and listens to combat. Everything is fail-soft: a missing API gives
   null/false and the matching reminder or option is simply absent. The rules live in panel-extras-core.mjs. */
import {guardedWrite} from './write-guard.mjs';
import {ID, LEGACY_ID} from './constants.mjs';
import {verifyConsume} from './roll-grants-core.mjs';
import {riderMarkers, combatEvent, tokenDistanceFeet, hostileAdjacent, COVER_BONUS} from './panel-extras-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
export const MARKER_FLAG = 'oncePerTurn';

/* ---------- once-per-turn markers (an actor flag, so every client sees the same) ---------- */
const plain = v => (v && typeof v === 'object' ? v : {});
/** The markers on an actor, from this module's namespace and the older Utilities one (read only; the Utilities ones are never migrated). */
export const readMarkers = actor => safe(() => ({...plain(actor?.flags?.[LEGACY_ID]?.[MARKER_FLAG]), ...plain(actor?.flags?.[ID]?.[MARKER_FLAG])}), {});
const legacyMarkers = actor => safe(() => plain(actor?.flags?.[LEGACY_ID]?.[MARKER_FLAG]), {});
async function writeMarkers(actor, next) {
  const prev = readMarkers(actor);
  const update = {};
  const legacy = legacyMarkers(actor);
  for (const k of Object.keys(prev)) if (!(k in next)) {
    update[`flags.${ID}.${MARKER_FLAG}.-=${k}`] = null;
    if (k in legacy) update[`flags.${LEGACY_ID}.${MARKER_FLAG}.-=${k}`] = null; // a cleared marker must not come back from the older namespace
  }
  for (const [k, v] of Object.entries(next)) update[`flags.${ID}.${MARKER_FLAG}.${k}`] = v;
  if (Object.keys(update).length) await guardedWrite('once-per-turn marker', () => actor.update(update));
}
export async function markRiderUsed(actor, key) {
  const combat = safe(() => game.combat, null);
  const next = riderMarkers(readMarkers(actor), {type: 'used', combat: combat?.started ? combat.id : null, round: combat?.round, turn: combat?.turn}, key);
  await writeMarkers(actor, next);
}
export async function resetRider(actor, key) { await writeMarkers(actor, riderMarkers(readMarkers(actor), {type: 'reset', key})); }

/** Actors that may carry a marker: world actors with the flag, plus the actors of the combat's combatants (unlinked tokens included). */
function markerActors(combat) {
  const out = new Set(safe(() => [...game.actors].filter(a => Object.keys(readMarkers(a)).length), []));
  for (const c of safe(() => [...(combat?.combatants ?? [])], [])) { const a = c.actor; if (a && Object.keys(readMarkers(a)).length) out.add(a); }
  return [...out];
}
const isActiveGM = () => safe(() => game.user.isActiveGM === true, false);
/** Only the active GM client clears markers, so a change is written once. */
export async function onUpdateCombat(combat, changes) {
  if (!isActiveGM()) return;
  const current = safe(() => combat.combatant, null);
  for (const actor of markerActors(combat)) {
    const mine = Boolean(current && (current.actor === actor || current.actorId === actor.id));
    const ev = combatEvent(changes, combat, mine); if (!ev) continue;
    const prev = readMarkers(actor), next = riderMarkers(prev, ev);
    if (JSON.stringify(prev) !== JSON.stringify(next)) await writeMarkers(actor, next).catch(() => {});
  }
}
export async function onDeleteCombat(combat) {
  if (!isActiveGM()) return;
  for (const actor of markerActors(combat)) {
    const prev = readMarkers(actor), next = riderMarkers(prev, {type: 'end', combat: combat.id});
    if (JSON.stringify(prev) !== JSON.stringify(next)) await writeMarkers(actor, next).catch(() => {});
  }
}
export function installExtraHooks() {
  Hooks.on('updateCombat', (c, ch) => { onUpdateCombat(c, ch).catch(() => {}); });
  Hooks.on('deleteCombat', c => { onDeleteCombat(c).catch(() => {}); });
}

/* ---------- tokens ---------- */
const gridOf = () => safe(() => ({size: canvas.grid.size, distance: canvas.scene.grid.distance, units: canvas.scene.grid.units, square: canvas.grid.type === CONST.GRID_TYPES.SQUARE}), null);
const rectOf = (t, size) => ({x: t.x, y: t.y, width: t.width * size, height: t.height * size, disposition: t.disposition, statuses: new Set(t.actor?.statuses ?? [])});
/** The attacker's token on the current scene: the roll's speaker, else the actor's first token. */
function attackerToken(speaker, actor) {
  return safe(() => canvas.scene.tokens.get(speaker?.token), null) ?? safe(() => actor?.getActiveTokens?.()[0]?.document, null);
}
/** Facts the reminders need, read lazily and only once per request. Each fact is null when it cannot be told. */
export function worldFacts({actor, speaker, targets = []}) {
  const grid = gridOf();
  const att = attackerToken(speaker, actor);
  const facts = {attackerStatuses: new Set(actor?.statuses ?? []), distances: [], hostileAdjacent: null};
  if (!grid || !att) return facts;
  const a = rectOf(att, grid.size);
  for (const t of targets) {
    const doc = safe(() => fromUuidSync(t.token, {strict: false}), null);
    if (!doc || doc.parent !== att.parent) continue;
    const d = tokenDistanceFeet(a, rectOf(doc, grid.size), grid);
    if (d !== null) facts.distances.push({name: t.name, key: t.token, feet: d});
  }
  facts.hostileAdjacent = safe(() => hostileAdjacent(a, [...att.parent.tokens].filter(x => x.id !== att.id).map(x => rectOf(x, grid.size)), grid), null);
  return facts;
}

/** dnd5e's own cover bonuses when it publishes them (config.mjs statusEffects.coverHalf.coverBonus), else the 2024 values. */
export const coverBonuses = () => safe(() => {
  const s = CONFIG.DND5E.statusEffects;
  return {half: s.coverHalf.coverBonus ?? COVER_BONUS.half, threeQuarters: s.coverThreeQuarters.coverBonus ?? COVER_BONUS.threeQuarters};
}, COVER_BONUS);

/* ---------- spending ---------- */
/** Bardic Inspiration and similar: the effect is disabled once used (reversible; nothing is deleted). */
export async function consumeEffect(actor, effectId) {
  const e = actor?.effects?.get?.(effectId) ?? safe(() => [...actor.appliedEffects].find(x => x.id === effectId), null);
  if (!e || e.disabled) return false;
  await guardedWrite('used bonus die', () => e.update({disabled: true}));
  return true;
}
export async function spendInspiration(actor) {
  if (actor?.system?.attributes?.inspiration !== true) return false;
  await guardedWrite('Heroic Inspiration', () => actor.update({'system.attributes.inspiration': false}));
  return true;
}
export async function spendLuckPoint(item) {
  const spent = item?.system?.uses?.spent ?? 0, max = Number(item?.system?.uses?.max);
  if (!(max > spent)) return false;
  await guardedWrite('Luck point', () => item.update({'system.uses.spent': spent + 1}));
  return true;
}

/** 0.41.1: ends a one-time grant (Guiding Bolt) on the target. Deleting an effect is what dnd5e does when one expires. */
export async function endGrantEffect(effect) {
  if (!effect || typeof effect.delete !== 'function') return false;
  await guardedWrite('end one-time effect', () => effect.delete());
  return true;
}
/** The GM client's side of a player's request (the socket handler in main.mjs calls this after the sender is known). */
export async function executeConsumeGrant(msg, user) {
  const effect = await verifyConsume(msg, user, {getMessage: async id => { for (let i = 0; i < 4; i++) { const m = game.messages.get(id); if (m) return m; await new Promise(r => setTimeout(r, 400)); } return null; }, resolveEffect: uuid => fromUuid(uuid)});
  await endGrantEffect(effect);
  return `Ended ${effect.name} on ${effect.parent?.name ?? 'the target'}.`;
}
