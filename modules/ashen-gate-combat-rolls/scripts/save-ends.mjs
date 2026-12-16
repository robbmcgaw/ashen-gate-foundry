/* ---- 0.5.0 Save-ends prompts and automatic-failure notices: the Foundry side. ----
   At the end of an affected creature's own turn the owner (or the GM) is asked "Roll Constitution save DC 13 to end Frightened?" with Roll / Skip; nothing is rolled or
   written without that click. A success removes the effect after a GM confirmation, or at once only when "Apply effects automatically from Combat Rolls" is on. A player's
   success reaches the GM as a request naming ids only; the GM client re-reads the save message, the effect and the Item and checks game.user.isGM inside the function.
   Strength and Dexterity saves of a paralyzed, stunned, unconscious or petrified creature get an "Automatically fails" notice (dnd5e.preRollSavingThrowV2). */
import {guardedWrite} from './write-guard.mjs';
import {ID} from './constants.mjs';
import {itemSnapshot} from './effects-core.mjs';
import {FAIL_AUTO, END_REQUEST, sourceEffectId, savePrompts, promptHere, endSaveResult, verifyEndRequest, autoFailNotice, autoFailMode, autoFailLine, ABILITY_NAMES} from './save-ends-core.mjs';
import {confirmDialog} from './ag-dialogs.mjs';
import {autoApplyOn, isGM} from './effects.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
let bridge = {requestGM: null, warn: m => console.warn(`[${ID}] ${m}`)};
export const setSaveEndsBridge = b => { bridge = {...bridge, ...b}; };
export const failAutomaticallyOn = () => safe(() => game.settings.get(ID, FAIL_AUTO) === true, false);
export function registerSaveEndsSettings() {
  game.settings.register(ID, FAIL_AUTO, {name: 'Combat Rolls: fail automatically without asking', scope: 'world', config: false, type: Boolean, default: false});
}

/* ---------- the end-of-turn prompt ---------- */
/** Whose turn just ended, read in updateCombat from `combat.previous` ({round, turn, combatantId, tokenId}), which Foundry sets on every client before the
 *  hook fires (preUpdateCombat runs only on the client that made the update, so a player's client never saw it when the GM pressed Next Turn).
 *  The creature is the combatant's own actor: for an unlinked token that is the token's synthetic actor, which carries the effects. */
export function endedTurn(combat) {
  const p = safe(() => combat?.previous ?? null, null);
  if (!p || !Number.isFinite(p.round)) return null;
  const combatant = safe(() => (p.combatantId ? combat.combatants?.get?.(p.combatantId) : null) ?? (Number.isInteger(p.turn) ? combat.turns?.[p.turn] : null) ?? null, null);
  const actor = safe(() => combatant?.actor ?? null, null);
  if (!actor) return null;
  return {actor, actorId: safe(() => combatant.actorId ?? actor.id ?? null, null), round: p.round};
}
const itemOfEffect = effect => {
  const uuid = effect?.system?.origin?.activity ?? effect?.origin ?? effect?.system?.origin?.item;
  const doc = uuid ? safe(() => fromUuidSync(uuid, {strict: false}), null) : null;
  return doc?.item ?? (doc?.documentName === 'Item' ? doc : null);
};
function startOf(effect, combat) {
  const s = effect?.start; if (!s || s.combat !== combat.id || !Number.isFinite(s.round)) return null;
  return {round: s.round, actingId: safe(() => combat.turns?.[s.turn]?.actorId ?? null, null)};
}
/** The effects on `actor` due a save prompt now (pure rules in save-ends-core). */
export function duePrompts(actor, combat, endedActorId, round) {
  const effects = [...(actor?.effects ?? [])].filter(e => !e.disabled).map(e => {
    const item = itemOfEffect(e); if (!item) return null;
    return {id: e.id, name: e.name, statuses: [...(e.statuses ?? [])], item: itemSnapshot(item), sourceEffect: sourceEffectId(e), start: startOf(e, combat)};
  }).filter(Boolean);
  const down = safe(() => actor.system.attributes.hp.value <= 0, false);
  return savePrompts({effects, endedActorId, bearerId: actor.id, round, bearerState: down ? 'down' : 'up'});
}
const activeNonGmOwner = actor => safe(() => [...game.users].some(u => u.active && !u.isGM && actor.testUserPermission(u, 'OWNER')), false);
/** updateCombat on every client: at the end of a creature's own turn, its owner here is asked about each save-ends effect that is due. */
export async function onUpdateCombat(combat, changes) {
  if (!changes || !('turn' in changes || 'round' in changes)) return;
  const p = endedTurn(combat);
  if (!p?.actorId) return;
  const actor = p.actor;
  if (!promptHere({isGM: isGM(), isOwner: safe(() => actor.isOwner === true, false), activeNonGmOwner: activeNonGmOwner(actor)})) return;
  const {prompts, problems} = duePrompts(actor, combat, p.actorId, p.round);
  for (const m of problems) bridge.warn(`Save ends ignored (needs data): ${m}`);
  for (const d of prompts) await runPrompt(actor, d);
}
/** One prompt: Roll / Skip. A success asks for the effect to end; a failure leaves it. */
export async function runPrompt(actor, d, {ask = confirmDialog} = {}) {
  const yes = await ask(d.text, {title: 'Save ends', yes: 'Roll', no: 'Skip'});
  if (!yes) return 'skipped';
  const rolls = await actor.rollSavingThrow({ability: d.ability, target: d.dc}, {}, {data: {flavor: `${d.name}: save ends`}});
  const roll = rolls?.[0];
  const res = endSaveResult({total: roll ? roll.total : null, dc: d.dc, statuses: actor.statuses, ability: d.ability});
  if (!res.success) return 'failed';
  const effect = actor.effects.get(d.effectId);
  return effect ? endEffect(effect, roll?.parent ?? null) : 'gone';
}
/** A success: a GM client removes the effect after a confirmation (or at once with auto-apply on); a player's client asks the GM, ids only. */
async function endEffect(effect, message) {
  if (isGM()) return endEffectAsGM(effect, {confirm: !autoApplyOn()});
  if (typeof bridge.requestGM !== 'function' || !message?.id) throw Error('The GM cannot be reached.');
  try { return await bridge.requestGM(END_REQUEST, {messageId: message.id, effectUuid: effect.uuid}, 120000, {timeoutMessage: 'The GM did not answer. The effect was not removed.'}); }
  catch (e) { throw Error(/GM must be connected/.test(e?.message) ? 'No GM is connected, so the effect was not removed.' : e?.message ?? String(e)); }
}
/** Removes the effect. The permission check is here, not in the button. */
export async function endEffectAsGM(effect, {confirm = true, ask = confirmDialog} = {}) {
  if (!isGM()) throw Error('Only a GM can remove an effect from a creature.');
  if (confirm && !(await ask(`${effect.parent?.name ?? 'The creature'} made the save. Remove ${effect.name}?`, {title: 'Remove effect', yes: 'Remove', no: 'Keep'}))) return 'kept';
  await guardedWrite('save ends', () => effect.delete());
  return `${effect.name} ended on ${effect.parent?.name ?? 'the creature'}.`;
}
/** The GM client's side of a player's request (main.mjs calls this once the sender is known). */
export async function executeEndRequest(msg, user, {ask = confirmDialog} = {}) {
  if (!isGM()) throw Error('Only a GM client can handle this request.');
  const {effect} = await verifyEndRequest(msg, user, {
    getMessage: async id => { for (let i = 0; i < 4; i++) { const m = game.messages.get(id); if (m) return m; await new Promise(r => setTimeout(r, 400)); } return null; },
    resolveEffect: async uuid => {
      const e = await fromUuid(uuid); if (!e || e.documentName !== 'ActiveEffect') return null;
      const item = itemOfEffect(e); const actor = e.parent;
      return {effect: e, item: item ? itemSnapshot(item) : null, sourceEffect: sourceEffectId(e), bearerId: actor?.id, statuses: [...(actor?.statuses ?? [])]};
    }
  });
  return endEffectAsGM(effect, {confirm: !autoApplyOn(), ask});
}

/* ---------- automatic failure ---------- */
/** The class dnd5e asks to configure the roll: it asks about the automatic failure and, when the player rolls anyway, hands over to the class dnd5e had chosen. */
export function failClass(original, {notice, actor, ability, message, ask = confirmDialog, post}) {
  return class AutoFailConfigure {
    static async configure(config, dialog, msg) {
      const fall = () => (original ?? globalThis.CONFIG?.Dice?.D20Roll?.DefaultConfigurationDialog).configure(config, dialog, msg);
      try {
        const fail = autoFailMode(failAutomaticallyOn()) === 'fail' || await ask(`${notice.text}. The roll cannot succeed.`, {title: `${ABILITY_NAMES[ability]} saving throw`, yes: 'Fail automatically', no: 'Roll anyway'});
        if (!fail) return fall();
        await post(actor, ability, notice.status, message);
        return [];
      } catch (e) { bridge.warn(`The automatic failure could not be handled: ${e?.message ?? e}`); return fall(); }
    }
  };
}
/** The chat line (also what Effects to apply reads as a failed save, once the GM client has checked the creature really has the condition). */
export async function postAutoFail(actor, ability, status, message) {
  const origin = safe(() => message?.data?.system?.origin ?? null, null);
  const token = safe(() => actor.getActiveTokens?.()[0]?.document ?? actor.token, null);
  return guardedWrite('automatic failed save', () => ChatMessage.create({speaker: ChatMessage.getSpeaker({actor}), content: `<p>${autoFailLine(actor.name, ability, status)}</p>`,
    flags: {[ID]: {autoFail: {origin: typeof origin === 'string' ? origin : origin?.id ?? null, ability, status, token: token?.uuid ?? null}}}}));
}
/** dnd5e.preRollSavingThrowV2(config, dialog, message): the "roll step" of a save. */
export function onPreRollSave(config, dialog, message) {
  try {
    const actor = config?.subject; if (!actor?.statuses || config.saveType === 'death') return;
    const ability = config.ability;
    const notice = autoFailNotice({statuses: actor.statuses, ability, saveType: config.saveType});
    if (!notice) return;
    if (config.agAutoFail === true) return;
    const D = globalThis.CONFIG?.Dice?.D20Roll;
    dialog.configure = true;
    dialog.applicationClass = failClass(dialog.applicationClass ?? D?.DefaultConfigurationDialog, {notice, actor, ability, message, post: postAutoFail});
  } catch (e) { bridge.warn(`Automatic failure notice skipped: ${e?.message ?? e}`); }
}
export function installSaveEndsHooks() {
  Hooks.on('updateCombat', (c, ch) => { onUpdateCombat(c, ch).catch(e => bridge.warn(`Save ends: ${e?.message ?? e}`)); });
  Hooks.on('dnd5e.preRollSavingThrowV2', onPreRollSave);
}
