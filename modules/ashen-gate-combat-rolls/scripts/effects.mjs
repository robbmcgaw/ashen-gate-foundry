/* ---- 0.4.0 Effects to apply: the Foundry side. ----
   Reads the chat message, the Item and the targets; builds the rows with effects-core.mjs; lists them in the GM's "Effects to apply" tray (a whispered card if the
   tray cannot open); writes an ActiveEffect only when a GM clicks Apply or the GM turned on "Apply effects automatically from Combat Rolls". Effects on a creature
   the user does not own are written by a GM client only: a player's client sends a request naming ids (see main.mjs), the GM client re-derives the plan from the
   message and the Item, and the write function checks game.user.isGM itself. dnd5e's own apply path (EffectApplicationElement#_applyEffectToActor) is used when it
   exists and no status has to be left out; otherwise the effect is created from buildEffectData. */
import {guardedWrite} from './write-guard.mjs';
import {ID, escapeHTML as E} from './constants.mjs';
import {effectLinks, conditionImmunities, autoFailSave} from './ag-rules-conditions.mjs';
import {AUTO_APPLY, REQUEST, itemSnapshot, attackResult, outcomesFrom, buildRows, overrideImmunity, decide, mayApply, verifyApplyRequest, createQueue, buildEffectData, parseRowId} from './effects-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
export const queue = createQueue();
let bridge = {requestGM: null, isCoordinator: () => true, openTray: null, warn: m => console.warn(`[${ID}] ${m}`)};
/** main.mjs hands in the GM request channel, "am I the one GM client that acts?", and the tray opener. */
export const setEffectsBridge = b => { bridge = {...bridge, ...b}; };
export const isGM = () => safe(() => game.user?.isGM === true, false);
export const autoApplyOn = () => safe(() => game.settings.get(ID, AUTO_APPLY) === true, false);
export function registerEffectsSettings() {
  game.settings.register(ID, AUTO_APPLY, {name: 'Combat Rolls: apply effects automatically', scope: 'world', config: false, type: Boolean, default: false});
}

/* ---------- reading the world ---------- */
export function kindOf(message) {
  if (message?.type === 'attack') return 'attack';
  if (message?.type === 'save' && (message.system?.type ?? 'ability') === 'ability') return 'save';
  if (message?.flags?.[ID]?.autoFail) return 'save'; // 0.5.0: "X automatically fails the save" (save-ends.mjs); the GM client checks the condition is real
  return null;
}
const originMessage = m => { const af = m?.flags?.[ID]?.autoFail; if (af) return safe(() => game.messages.get(af.origin), null); const o = m?.system?.origin; return typeof o === 'string' ? safe(() => game.messages.get(o), null) : o ?? null; };
const labelOf = s => {
  const c = safe(() => globalThis.CONFIG?.DND5E?.conditionTypes?.[s] ?? globalThis.CONFIG?.statusEffects?.find?.(x => x.id === s), null);
  const raw = c?.name ?? s, loc = safe(() => game.i18n.localize(raw), raw);
  return (loc && loc !== raw ? loc : String(s).replace(/^./, x => x.toUpperCase()));
};
/** The automatic failures posted for this usage whose claim holds now: the creature really has the condition and its owner (or a GM) posted it. */
function autoFailsOf(usage) {
  return safe(() => [...game.messages].filter(m => m.flags?.[ID]?.autoFail?.origin === usage.id), []).map(m => {
    const f = m.flags[ID].autoFail, actor = safe(() => fromUuidSync(f.token, {strict: false})?.actor, null);
    const real = Boolean(actor && autoFailSave({statuses: [...(actor.statuses ?? [])]}, f.ability) && safe(() => m.author?.isGM === true || actor.testUserPermission(m.author, 'OWNER'), false));
    return {message: m, token: f.token, autoFail: real};
  });
}
/** Every save message of a usage that can decide a target's outcome (rolled saves and checked automatic failures). */
export const saveMessagesFor = usage => [...(safe(() => usage.getAssociatedRolls?.('save'), null) ?? safe(() => [...game.messages].filter(m => m.type === 'save' && originMessage(m)?.id === usage.id), [])), ...autoFailsOf(usage).map(x => x.message)];
function savesOf(usage) {
  const fails = autoFailsOf(usage).map(({token, autoFail}) => ({token, autoFail}));
  const list = safe(() => usage.getAssociatedRolls?.('save'), null) ?? safe(() => [...game.messages].filter(m => m.type === 'save' && originMessage(m)?.id === usage.id), []);
  return list.map(m => ({token: safe(() => m.getAssociatedToken()?.uuid, null), success: m.rolls?.[0]?.isSuccess === true, failure: m.rolls?.[0]?.isFailure === true, forceSuccess: m.system?.forceSuccess === true})).concat(fails);
}
function linksOf(activity, item) {
  return effectLinks(activity).map(l => {
    const e = item?.effects?.get?.(l.id);
    return {id: l.id, onSave: l.onSave, found: Boolean(e), name: e?.name ?? '', statuses: [...(e?.statuses ?? [])], duration: e ? {value: e.duration?.value, units: e.duration?.units, expiry: e.duration?.expiry} : null};
  });
}
const actorOfToken = key => safe(() => fromUuidSync(key, {strict: false})?.actor, null);

/** The context of a roll message: what rows are built from. Null when the message is not an attack or a save of an activity with linked effects. */
export function contextOf(message) {
  const kind = kindOf(message); if (!kind) return null;
  let usage = message, targets;
  if (kind === 'save') { usage = originMessage(message); if (!usage || usage.type !== 'usage') return null; }
  const activity = safe(() => usage.getAssociatedActivity(), null) ?? safe(() => message.getAssociatedActivity(), null);
  if (!activity || (kind === 'save' && activity.type !== 'save')) return null;
  const item = activity.item; if (!item) return null;
  const links = linksOf(activity, item); if (!links.length) return null;
  const sourceId = activity.actor?.uuid ?? safe(() => usage.getAssociatedActor()?.uuid, '') ?? '';
  let outcomes = {};
  if (kind === 'attack') {
    const roll = message.rolls?.[0];
    targets = [...(message.system?.targets ?? [])].filter(t => t?.token).map(t => ({key: t.token, name: t.name ?? '', immune: conditionImmunities(actorOfToken(t.token) ?? safe(() => fromUuidSync(t.actor, {strict: false}), null)), hit: attackResult(roll, t.ac)}));
  } else {
    const tok = safe(() => message.getAssociatedToken(), null); if (!tok) return null;
    targets = [{key: tok.uuid, name: tok.name, immune: conditionImmunities(tok.actor)}];
    outcomes = outcomesFrom(savesOf(usage));
  }
  return {kind, message, usage, activity, item, links, sourceId, targets, outcomes};
}
/** The rows for a roll message (re-derived every time from the message and the Item). */
export function deriveRows(message, {playerView = false} = {}) {
  const c = contextOf(message); if (!c) return [];
  // A player's view never carries a creature's condition immunities (GM data); the GM client works the real plan out.
  if (playerView) c.targets = c.targets.map(t => ({...t, immune: []}));
  return buildRows({kind: c.kind, messageId: c.usage.id, item: itemSnapshot(c.item), links: c.links, sourceId: c.sourceId, targets: c.targets, outcomes: c.outcomes, applied: queue.appliedIds(), labelOf});
}
/** A row from ids only: the message it belongs to is read again and the plan derived again. */
export function rowFromId(id) {
  const p = parseRowId(id); if (!p) return null;
  const usage = safe(() => game.messages.get(p.messageId), null); if (!usage) return null;
  const sources = usage.type === 'usage' ? safe(() => saveMessagesFor(usage), []) : [usage];
  const candidates = usage.type === 'usage' ? sources.filter(m => safe(() => m.getAssociatedToken()?.uuid ?? m.flags?.[ID]?.autoFail?.token, null) === p.targetKey) : [usage];
  for (const m of candidates.reverse()) { const row = deriveRows(m).find(r => r.id === id); if (row) return row; }
  return null;
}

/* ---------- writing ---------- */
const effectOf = (item, id) => item?.effects?.get?.(id) ?? null;
/**
 * Applies one row to its target. Callable by a GM client, or by the owner of the target; it checks that itself (the buttons are not the lock).
 * Returns a short sentence for the tray.
 */
export async function applyRow(rowOrId, {override = false} = {}) {
  let row = typeof rowOrId === 'string' ? rowFromId(rowOrId) : rowOrId && rowFromId(rowOrId.id);
  if (!row) throw Error('That roll or effect is no longer available, so nothing was applied.');
  const doc = safe(() => fromUuidSync(row.targetKey, {strict: false}), null), actor = doc?.actor ?? doc;
  if (!actor) throw Error('The target could not be found.');
  const ownsTarget = safe(() => actor.isOwner === true, false);
  if (!mayApply({isGM: isGM(), ownsTarget})) throw Error('Only a GM can apply an effect to a creature you do not own.');
  if (override) { if (!isGM()) throw Error('Only a GM can override an immunity.'); row = overrideImmunity(row); }
  if (!row.apply) throw Error(row.reason || 'That effect does not apply.');
  if (row.applied) throw Error('That effect was already applied.');
  const usage = safe(() => game.messages.get(row.messageId), null);
  const c = usage && (usage.type === 'usage' ? contextOf(safe(() => saveMessagesFor(usage).find(m => (m.getAssociatedToken?.()?.uuid ?? m.flags?.[ID]?.autoFail?.token) === row.targetKey), null) ?? usage) : contextOf(usage));
  const item = c?.item ?? safe(() => usage.getAssociatedItem(), null), effect = effectOf(item, row.effectId);
  if (!effect) throw Error('The effect is no longer on the item.');
  const origin = safe(() => c?.message?.getOriginatingMessage?.() ?? usage, usage);
  const Tag = safe(() => globalThis.customElements?.get('effect-application'), null);
  const native = Tag && typeof Tag.prototype?._applyEffectToActor === 'function' && !row.partial && !row.overridden;
  if (native) {
    const el = globalThis.document.createElement('effect-application');
    el.chatMessage = origin;
    await guardedWrite('apply effect', () => el._applyEffectToActor(effect, actor));
  } else {
    const activity = c?.activity;
    const changes = safe(() => activity?.getAppliedEffectChanges?.(effect, {chatMessage: origin, target: actor}), {}) ?? {};
    const concentration = safe(() => origin?.getAssociatedActor?.()?.effects.get(origin.system.concentration)?.uuid, undefined);
    const data = buildEffectData({source: effect.toObject(), applies: row.applies, duplicateSource: effect.uuid, changes,
      origin: {activity: activity?.uuid, item: item?.uuid, message: origin?.uuid, concentration, scaling: origin?.system?.scaling, level: origin?.system?.level, profile: row.effectId}});
    const existing = [...actor.effects].find(e => e._stats?.duplicateSource === effect.uuid);
    if (existing) await guardedWrite('apply effect', () => existing.update({...data, _id: existing.id, disabled: false}));
    else await guardedWrite('apply effect', () => ActiveEffect.implementation.create(data, {parent: actor}));
  }
  return `${row.effectName} applied to ${row.targetName}.`;
}

/* ---------- the GM client: proposals ---------- */
/** Adds rows to the queue; applies the ones that pass every check when auto-apply is on; opens the tray for the rest. Returns {added, applied, asked}. */
export async function propose(rows) {
  if (!isGM()) throw Error('Only a GM client lists effects to apply.');
  const out = {added: 0, applied: 0, asked: 0};
  for (const row of rows) {
    if (!queue.add(row)) continue;
    out.added++;
    const d = decide(row, autoApplyOn());
    if (d === 'skip') { queue.mark(row.id, 'skipped', row.reason || 'Nothing to apply.'); continue; }
    if (d === 'apply') {
      try { queue.mark(row.id, 'applied', await applyRow(row.id)); out.applied++; } catch (e) { queue.mark(row.id, 'pending', e?.message ?? String(e)); out.asked++; }
    } else out.asked++;
  }
  if (queue.pending().length) await showTray(); // rows that are applied or skipped need no window
  return out;
}
async function showTray() {
  try { if (typeof bridge.openTray === 'function') { await bridge.openTray(); return; } throw Error('no tray'); }
  catch (e) { bridge.warn('The Effects to apply tray could not open; a whispered card is used instead.'); await postCard(); }
}
const cardRows = () => queue.pending().map(r => `<li data-ag-fx-row="${E(r.id)}"><strong>${E(r.effectName)}</strong> on ${E(r.targetName)} (${E(r.duration)}). <button type="button" data-ag-fx="apply" data-row="${E(r.id)}">Apply</button> <button type="button" data-ag-fx="dismiss" data-row="${E(r.id)}">Dismiss</button></li>`).join('');
export async function postCard() {
  const gm = safe(() => [...game.users].filter(u => u.isGM).map(u => u.id), []);
  if (!gm.length || !queue.pending().length) return null;
  return safe(() => guardedWrite('Effects to apply card', () => ChatMessage.create({whisper: gm, content: `<div class="agcr-fx-card"><p><strong>Effects to apply</strong></p><ul>${cardRows()}</ul></div>`, flags: {[ID]: {effectsCard: true}}})), null);
}
/** Clicks on the whispered card's buttons. */
export function bindCard(html) {
  const root = html?.querySelector ? html : html?.[0];
  for (const b of root?.querySelectorAll?.('[data-ag-fx]') ?? []) b.addEventListener('click', async () => {
    const id = b.dataset.row;
    try { if (b.dataset.agFx === 'apply') { b.disabled = true; queue.mark(id, 'applied', await applyRow(id)); } else queue.mark(id, 'dismissed', 'Dismissed.'); b.closest('li')?.remove(); }
    catch (e) { b.disabled = false; globalThis.ui?.notifications?.warn?.(e?.message ?? String(e)); }
  });
}

/** The user's click in the tray: apply, refuse or override one row. */
export async function trayAction(action, id) {
  if (action === 'dismiss') return queue.mark(id, 'dismissed', 'Refused.');
  if (!isGM()) throw Error('Only a GM can apply effects from the tray.');
  try { const note = await applyRow(id, {override: action === 'override'}); queue.mark(id, 'applied', note); return note; }
  catch (e) { queue.mark(id, 'pending', e?.message ?? String(e)); throw e; }
}

/** The GM client's side of a player's request (main.mjs calls this once the sender is known): verify, re-derive, then list or auto-apply. */
export async function executeApplyEffects(msg, user) {
  if (!isGM()) throw Error('Only a GM client can handle this request.');
  const rows = await verifyApplyRequest(msg, user, {
    getMessage: async id => { for (let i = 0; i < 4; i++) { const m = game.messages.get(id); if (m) return m; await new Promise(r => setTimeout(r, 400)); } return null; },
    kindOf, derive: async m => deriveRows(m)
  });
  const r = await propose(rows);
  return r.applied ? `Applied ${r.applied} effect${r.applied === 1 ? '' : 's'}.` : r.added ? 'Sent to the GM to confirm.' : 'The GM already has this request.';
}

/**
 * The public function for the effects of one roll: a GM client lists (or auto-applies) them; a player's client asks the GM, naming ids only. With no GM
 * connected it says so and does nothing. Resolves with a sentence.
 */
export async function requestEffects({messageId, targetToken}) {
  if (isGM()) { const m = game.messages.get(messageId); if (!m) throw Error('That roll was not found.'); const rows = deriveRows(m).filter(r => !targetToken || r.targetKey === targetToken); const r = await propose(rows); return r.added ? 'Listed in the tray.' : 'Nothing new to list.'; }
  if (typeof bridge.requestGM !== 'function') throw Error('The GM cannot be reached.');
  try { return await bridge.requestGM(REQUEST, {messageId, targetToken}); }
  catch (e) { throw Error(/GM must be connected/.test(e?.message) ? 'No GM is connected, so no effects were applied.' : e?.message ?? String(e)); }
}

/* ---------- hooks ---------- */
/** A new roll message on the GM client: the coordinating GM lists effects for GM attacks and for every save. A player's attack arrives as their request. */
/** Battle Sim marks the chat cards of a run with this flag (its public message data; nothing else of Battle Sim is read). */
const SIM_RUN_FLAG = ['ashen-gate-battle-sim', 'runId'];
export const isSimRunMessage = message => Boolean(safe(() => message?.flags?.[SIM_RUN_FLAG[0]]?.[SIM_RUN_FLAG[1]], null));
export async function onCreateMessage(message) {
  if (!isGM() || !bridge.isCoordinator()) return;
  if (isSimRunMessage(message)) return; // a Battle Sim run applies its own effects: no tray, no auto-apply
  const kind = kindOf(message); if (!kind) return;
  if (kind === 'attack' && !safe(() => message.author?.isGM === true, false)) return;
  await new Promise(r => setTimeout(r, kind === 'save' ? 300 : 0));
  const rows = deriveRows(message);
  if (rows.length) await propose(rows);
}
export function installEffectsHooks() {
  Hooks.on('createChatMessage', m => { onCreateMessage(m).catch(e => bridge.warn(`Effects to apply: ${e?.message ?? e}`)); });
  Hooks.on('renderChatMessageHTML', (m, html) => { if (m?.flags?.[ID]?.effectsCard && isGM()) bindCard(html); });
}

/** What a player's own hit would ask the GM to apply, without anyone's immunities: [{targetKey, targetName, effectName, duration}]. */
export function offersFor(message) {
  if (isGM() || message?.type !== 'attack') return [];
  return safe(() => deriveRows(message, {playerView: true}).filter(r => r.apply).map(r => ({targetKey: r.targetKey, targetName: r.targetName, effectName: r.effectName, duration: r.duration})), []);
}
