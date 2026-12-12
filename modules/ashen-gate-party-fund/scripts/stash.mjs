/**
 * The party stash (moved here from Ashen Gate | Utilities 0.50.x with its behaviour unchanged): one NPC Actor that holds the
 * party's items (and, as its coins, the purse). Players never edit it; the primary GM client moves items for them. Taking an item
 * out needs every other connected player to accept (unless the GM turned the vote off). The GM can Delete… items for good, and
 * every move is recorded in the stash history.
 *
 * Gates (checked on the GM client too, never only in the UI): the GM always passes; a player needs Player Access and the stash
 * on for players. Delete additionally needs a character the player owns. Creating the stash, switching it on or off, the vote
 * setting and clearing the history are GM only.
 */
import {ID, CONSENT_TIMEOUT_MS, DEFAULT_STASH_NAME, isLevelBackup, LEVEL_BACKUP_REFUSAL, consentVoters, createPoll} from './core.mjs';
import {stashRow, historyEntry, containedItems, moveBundle, contentsNote, appendHistory, planStashDelete, STASH_HISTORY_CAP, isStashEntry} from './stash-core.mjs';
import {isGM, accessFor, stashActor, stashEnabled, stashVoteRequired, stashGate, targetActor, isOwned, takers} from './state.mjs';
import {electrumOn} from './electrum.mjs';
import {requestGM, runConsent} from './socket.mjs';
import {formDialog, confirmDanger} from './ag-dialogs.mjs';
import {grantBundle, resolveItemDrop} from './ag-item-drop.mjs';
import {pickStashDeposit} from './keyboard-add.mjs';
import {stashFolderId} from './folder-nesting.mjs';

const warn = (...a) => console.warn(`[${ID}]`, ...a);
export const OBSERVER = () => globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
export const itemTypeLabel = t => { const l = globalThis.CONFIG?.Item?.typeLabels?.[t]; return l ? globalThis.game.i18n.localize(l) : t; };
const randomId = () => globalThis.foundry?.utils?.randomID?.(16) ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b % 62]).join('');

/* ---------- Settings the GM changes ---------- */
export async function setStashEnabled(on) {
  if (!isGM()) throw Error('GM only.');
  if (typeof on !== 'boolean') throw TypeError('Boolean required.');
  await game.settings.set(ID, 'stashEnabled', on);
  // Observer lets players open stash item sheets read-only; it never lets them edit the stash.
  const stash = stashActor();
  if (stash) await stash.update({'ownership.default': on ? OBSERVER() : 0});
}
export async function setStashVoteRequired(on) {
  if (!isGM()) throw Error('GM only.');
  if (typeof on !== 'boolean') throw TypeError('Boolean required.');
  await game.settings.set(ID, 'stashVoteRequired', on);
}
/** GM only: creates the stash character (the purse is its coins). Refuses when one exists. */
export async function createStash() {
  if (!isGM()) throw Error('GM only.');
  if (stashActor()) throw Error('The stash already exists.');
  return Actor.create({name: DEFAULT_STASH_NAME, type: 'npc', folder: await stashFolderId(), ownership: {default: stashEnabled() ? OBSERVER() : 0}, flags: {[ID]: {partyStash: true}}});
}

/* ---------- History: read-modify-write is queued so two moves can't overwrite each other's entry ---------- */
let historyQueue = Promise.resolve();
export const queueHistory = run => { const next = historyQueue.then(run); historyQueue = next.catch(() => {}); return next; };
export const rawStashHistory = () => { const v = game.settings.get(ID, 'stashHistory'); return Array.isArray(v) ? v : []; };
/** Appends one entry to the stash history (inside the history queue). GM only. */
export const appendStashEntry = entry => game.settings.set(ID, 'stashHistory', appendHistory(rawStashHistory(), entry, STASH_HISTORY_CAP));
export function logStash({kind, approval, user, actor, item}) {
  if (!isGM()) return Promise.reject(Error('GM only.'));
  return queueHistory(async () => {
    await appendStashEntry(historyEntry({id: crypto.randomUUID(), kind, approval, user, actor, item, worldTime: game.time?.worldTime ?? null, realTime: Date.now()}));
  });
}
/** A move already happened or was already refused, so a failed log write is reported, not thrown. */
const logQuietly = args => logStash(args).catch(e => warn(`Could not write stash history: ${e.message}`));
/** The item history (deposits, take-outs, deletes, gold awards) as `user` may see it. The GM sees all of it. Players see only gold awards the GM made public, without anyone's coin totals. */
export function stashHistory() {
  if (!isGM()) stashGate(game.user);
  const list = structuredClone(rawStashHistory()).filter(isStashEntry);
  if (isGM()) return list;
  return list.filter(h => h.kind !== 'gold-award' || h.public === true).map(h => h.kind !== 'gold-award' ? h : {...h, recipients: (h.recipients ?? []).map(r => ({actorId: r.actorId, actorName: r.actorName, added: r.added, undone: r.undone})), undo: []});
}
export async function clearStashHistory() {
  if (!isGM()) throw Error('GM only.');
  await historyQueue.catch(() => {});
  await game.settings.set(ID, 'stashHistory', []);
}

/* ---------- Reading the stash ---------- */
/** Read-only item list for partner modules. Same gate as the Items tab: GM always; players need Player Access and the stash on. */
export function listStashItems() {
  if (!isGM()) stashGate(game.user);
  const stash = stashActor();
  if (!stash) return [];
  return [...stash.items].map(i => stashRow(i, {typeLabel: itemTypeLabel, electrum: electrumOn()})).sort((a, b) => a.typeLabel.localeCompare(b.typeLabel) || a.name.localeCompare(b.name));
}

/* ---------- Moving items ---------- */
/** Removes copies made by a move that is being called off. A failure here leaves duplicates, never a loss. */
async function removeCopies(target, data) {
  const ids = data.map(d => d._id).filter(id => target.items.get(id));
  if (ids.length) await target.deleteEmbeddedDocuments('Item', ids).catch(e => console.error(`[${ID}] Could not remove partial copies from ${target.name}: ${e.message}`));
}
/**
 * Moves an item and everything inside it (dnd5e keeps a container's contents as separate Items pointing at it).
 * All or nothing: every copy is created in one call and checked on the target before anything is deleted from the
 * source; if any part fails the copies are removed again and the source is left as it was.
 */
export async function moveItem(item, target) {
  const source = item.parent, {sourceIds, data, contents} = moveBundle(item, source.items, {randomId});
  const nothing = `Nothing was moved; ${item.name} stays with ${source.name}.`;
  try { await target.createEmbeddedDocuments('Item', data, {keepId: true}); }
  catch (e) { await removeCopies(target, data); throw Error(`Could not move ${item.name}: ${e?.message ?? e}. ${nothing}`); }
  const missing = data.filter(d => !target.items.get(d._id)).length;
  if (missing) { await removeCopies(target, data); throw Error(`Could not move ${item.name}: ${missing} of ${data.length} items did not arrive in ${target.name}. ${nothing}`); }
  // Something else moved or deleted (part of) it meanwhile: the copies are taken back, so the move is refused rather than duplicating it.
  const gone = sourceIds.filter(id => !source.items.get(id)).length;
  if (gone) { await removeCopies(target, data); throw Error(`${item.name} is no longer with ${source.name}. Nothing was moved.`); }
  try { await source.deleteEmbeddedDocuments('Item', sourceIds); }
  catch (e) {
    const left = sourceIds.filter(id => source.items.get(id)).length;
    if (left === sourceIds.length) { await removeCopies(target, data); throw Error(`Could not move ${item.name}: ${e?.message ?? e}. ${nothing}`); }
    if (left) throw Error(`${item.name} reached ${target.name}, but ${left} of ${sourceIds.length} items could not be removed from ${source.name}. Nothing was lost; delete the leftover copies there by hand.`);
  }
  return {made: target.items.get(data[0]._id), contents};
}
/**
 * Every stash move on this client (deposit, take-out, delete) runs one at a time through this queue, and each step looks the item
 * up again first, so two overlapping moves of the same item can't both succeed: the second finds it gone and is refused.
 * A take-out's party vote runs before its turn in the queue, so a vote never holds up other moves.
 */
let stashQueue = Promise.resolve();
export const queueStash = run => { const next = stashQueue.then(run); stashQueue = next.catch(() => {}); return next; };

/** Runs on the GM client (directly, or for a player's request after re-checking everything). */
export async function executeDeposit(uuid, user) {
  stashGate(user);
  return queueStash(() => depositNow(uuid, user));
}
async function depositNow(uuid, user) {
  stashGate(user);
  const stash = stashActor();
  if (!stash) throw Error('There is no stash yet.');
  const item = await fromUuid(uuid);
  if (!item) throw Error('That item is no longer there. Nothing was moved.');
  if (item.documentName !== 'Item') throw Error('Only items can go in the stash.');
  const from = item.parent;
  if (from === stash || from?.id === stash.id) return `${item.name} is already in the stash.`;
  if (!from) {
    if (!user.isGM) throw Error('Only items from your own character sheet can go in the stash.');
    // A world or compendium item is copied, not moved; a container comes with everything inside it (from its own pack too).
    const {data, contents} = await grantBundle(item, {quantity: item.system?.quantity});
    try { await stash.createEmbeddedDocuments('Item', data, {keepId: true}); }
    catch (e) { await removeCopies(stash, data); throw Error(`Could not copy ${item.name}: ${e?.message ?? e}. Nothing was added.`); }
    const missing = data.filter(d => !stash.items.get(d._id)).length;
    if (missing) { await removeCopies(stash, data); throw Error(`Could not copy ${item.name}: ${missing} of ${data.length} items did not arrive. Nothing was added.`); }
    await logQuietly({kind: 'deposit', approval: 'gm', user, actor: null, item: {...stashRow(item), contents}});
    return `Copied ${item.name}${contentsNote(contents)} into the stash.`;
  }
  if (isLevelBackup(from)) throw Error(LEVEL_BACKUP_REFUSAL);
  if (from.documentName !== 'Actor' || !(user.isGM || from.testUserPermission?.(user, 'OWNER'))) throw Error('You can only stash items from a character you own.');
  const row = stashRow(item), {made, contents} = await moveItem(item, stash);
  await logQuietly({kind: 'deposit', approval: user.isGM ? 'gm' : 'not-required', user, actor: from, item: {...row, uuid: made?.uuid ?? row.uuid, contents}});
  return `${from.name} put ${item.name}${contentsNote(contents)} in the stash.`;
}
const takingItems = new Set();
export async function executeWithdraw(itemId, actorId, user) {
  stashGate(user);
  const stash = stashActor(), item = stash?.items.get(itemId), actor = targetActor(actorId);
  if (!item) throw Error('That item is no longer in the stash.');
  if (!actor || actor.id === stash.id) throw Error('Choose a character to receive the item.');
  if (!(user.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw Error(`You do not own ${actor.name}.`);
  const row = {...stashRow(item), contents: containedItems(item, stash.items).length - 1};
  // The move itself waits its turn in the stash queue and finds the item again there, so a GM Take racing a player's is refused, not doubled.
  const move = (approval, goneMessage) => queueStash(async () => {
    const now = stashActor()?.items.get(itemId);
    if (!now) throw Error(goneMessage);
    const {made, contents} = await moveItem(now, actor);
    await logQuietly({kind: 'withdraw', approval, user, actor, item: {...row, uuid: made?.uuid ?? row.uuid, contents}});
    return `${actor.name} took ${now.name}${contentsNote(contents)} from the stash.`;
  });
  if (user.isGM) return move('gm', 'That item is no longer in the stash.');
  if (takingItems.has(item.id)) throw Error(`${item.name} already has a request waiting for the party.`);
  takingItems.add(item.id);
  try {
    let approval = 'not-required';
    if (stashVoteRequired()) {
      const outcome = await runConsent(createPoll({id: crypto.randomUUID(), requesterId: user.id, voters: consentVoters(game.users, user.id)}),
        {purpose: 'items', requester: user.name, item: item.name, quantity: row.quantity, contents: row.contents, actor: actor.name});
      if (outcome !== 'approved') {
        await logQuietly({kind: 'withdraw', approval: outcome === 'denied' ? 'denied' : 'timed-out', user, actor, item: row});
        throw Error(outcome === 'denied' ? `The party denied taking ${item.name}. It stays in the stash.` : `Not every player answered in time. ${item.name} stays in the stash.`);
      }
      approval = 'accepted';
    }
    return await move(approval, 'That item left the stash while the party was voting.');
  } finally { takingItems.delete(item.id); }
}
const deletingItems = new Set();
/** Only the GM client calls this (a player's request is checked here against the sender): the GM, or a player with Player Access, the stash on and a character they own. No party vote. */
export async function executeDelete(itemId, quantity, user) {
  stashGate(user);
  return queueStash(() => deleteNow(itemId, quantity, user));
}
async function deleteNow(itemId, quantity, user) {
  stashGate(user);
  if (!user.isGM && ![...game.actors].some(a => a.type === 'character' && isOwned(a, user))) throw Error('You need a character you own to delete from the stash.');
  const stash = stashActor(), item = stash?.items.get(itemId);
  if (!item) throw Error('That item is no longer in the stash.');
  if (takingItems.has(item.id) || deletingItems.has(item.id)) throw Error(`${item.name} has another request in progress. Try again in a moment.`);
  const inside = containedItems(item, stash.items), contents = inside.length - 1;
  const plan = planStashDelete({quantity: item.system?.quantity, requested: quantity, contents, name: item.name});
  if (!plan.ok) throw Error(plan.reason);
  deletingItems.add(item.id);
  try {
    const row = {...stashRow(item), quantity: plan.remove, contents: plan.whole ? contents : 0, left: plan.left};
    if (plan.whole) {
      const ids = inside.map(i => i.id);
      try { await stash.deleteEmbeddedDocuments('Item', ids); }
      catch (e) { const left = ids.filter(id => stash.items.get(id)).length; throw Error(left === ids.length ? `Could not delete ${item.name}: ${e?.message ?? e}. Nothing was deleted.` : `${left} of ${ids.length} items could not be deleted from the stash. See the History.`); }
    } else await item.update({'system.quantity': plan.left});
    let note = '';
    try { await logStash({kind: 'delete', approval: user.isGM ? 'gm' : 'not-required', user, actor: null, item: row}); }
    catch (e) { warn(`Could not write stash history: ${e.message}`); note = ' The History entry could not be saved.'; }
    return `${user.name} deleted ${plan.whole ? '' : `${plan.remove} of `}${item.name}${contentsNote(plan.whole ? contents : 0)} from the stash.${note}`;
  } finally { deletingItems.delete(item.id); }
}

/* ---------- Public entry points: a GM acts directly; a player asks the primary GM client ---------- */
const permitted = () => isGM() || accessFor();
export async function depositItem(uuid) {
  if (!permitted()) throw Error('Party Fund access is hidden by the GM.');
  if (isGM()) return executeDeposit(uuid, game.user);
  stashGate(game.user);
  return requestGM('stash-deposit', {itemUuid: uuid});
}
export async function withdrawItem(itemId, actorId) {
  if (!permitted()) throw Error('Party Fund access is hidden by the GM.');
  if (isGM()) return executeWithdraw(itemId, actorId, game.user);
  stashGate(game.user);
  const actor = game.actors.get(actorId);
  if (!isOwned(actor)) throw Error('Choose a character you own.');
  if (!stashActor()?.items.get(itemId)) throw Error('That item is no longer in the stash.');
  ui.notifications?.info('Asking the party to approve…');
  return requestGM('stash-withdraw', {itemId, actorId}, CONSENT_TIMEOUT_MS + 15000);
}
/** API: delete a stash item, or `quantity` of a stack (omit for all). Same gate as taking out: the GM, or a player with Player Access and a character they own. No party vote. */
export async function deleteItem(itemId, quantity) {
  if (!permitted()) throw Error('Party Fund access is hidden by the GM.');
  if (isGM()) return executeDelete(String(itemId ?? ''), quantity, game.user);
  stashGate(game.user);
  if (!takers().length) throw Error('You need a character you own to delete from the stash.');
  if (!stashActor()?.items.get(itemId)) throw Error('That item is no longer in the stash.');
  return requestGM('stash-delete', {itemId, quantity});
}
/** The Delete… button: a number first for a stack, then the labelled confirmation. Cancel is the default; nothing is deleted before the last click. */
export async function deleteStashItem(itemId) {
  const stash = stashActor(), item = stash?.items.get(itemId);
  if (!item) throw Error('That item is no longer in the stash.');
  const contents = containedItems(item, stash.items).length - 1, have = Number(item.system?.quantity) || 1;
  let n = have;
  if (have > 1 && contents === 0) {
    const r = await formDialog(`Delete from ${item.name}`, [{name: 'count', label: `How many to delete (1 to ${have})`, type: 'number', value: have, hint: `${have} deletes the whole stack.`}], {ok: 'Continue…'});
    if (!r) return;
    const p = planStashDelete({quantity: have, requested: r.count, name: item.name});
    if (!p.ok) throw Error(p.reason);
    n = p.remove;
  }
  const what = n === have ? (have > 1 ? `all ${have} of ${item.name}` : item.name) : `${n} of ${item.name}`;
  const message = `This permanently deletes ${what}${contentsNote(contents)} from the stash. It cannot be undone.${contents ? `\nEverything inside ${item.name} is deleted with it.` : ''}\nTo keep it, choose Cancel and use Take to move it to a character instead.`;
  if (!await confirmDanger(message, {title: `Delete ${item.name}?`, yes: `Delete ${item.name}`})) return;
  return deleteItem(itemId, n === have ? undefined : n);
}

/* ---------- Drag and drop, Add to stash… ---------- */
export const stashItemFromUuid = uuid => {
  const stash = stashActor();
  if (!stash || typeof uuid !== 'string') return null;
  let doc = null;
  try { doc = fromUuidSync(uuid); } catch { /* not a document */ }
  return doc?.parent && doc.parent.id === stash.id ? doc : null;
};
const error = e => { console.error(`[${ID}]`, e); globalThis.ui?.notifications?.error?.(e?.message || String(e)); };
export const notifyResult = p => p.then(msg => { if (msg) ui.notifications?.info(msg); }, error);
/**
 * A drop on the stash list (window or embed): one Item, not a folder; dragging a stash row onto the list does nothing.
 * Add to stash… hands its pick to this same function. Resolves once the deposit has been reported.
 */
export async function stashListDrop(data) {
  const {ok, items: [item], reason} = await resolveItemDrop(data);
  if (!ok) return ui.notifications?.warn(reason);
  if (stashItemFromUuid(item.uuid)) return;
  return notifyResult(depositItem(item.uuid));
}
/**
 * Add to stash…, the keyboard way to drop an item on the stash (window and embed). The player picks from their own characters
 * (the GM from any, or the Items sidebar), then the pick goes through stashListDrop, so the deposit is checked again exactly as a
 * drop is. Focus goes back to the button (the window's handle).
 */
export async function addToStash(app) {
  if (!permitted()) throw Error('Party Fund access is hidden by the GM.');
  if (!isGM()) stashGate(game.user);
  if (!stashActor()) throw Error(isGM() ? 'Create the stash first.' : 'There is no stash yet.');
  try {
    const characters = takers();
    const data = await pickStashDeposit({characters, gm: isGM(), worldItems: isGM() ? game.items?.contents ?? [] : [], preferred: app.takeActorId});
    if (data) await stashListDrop(data);
  } finally { await app.render?.(); }
}
/** Native actor-sheet drops: out of the stash goes through consent, into the stash is a move, not a copy. */
export function onSheetDrop(actor, sheet, data) {
  if (data?.type !== 'Item' || !actor) return;
  const stash = stashActor();
  if (!stash) return;
  if (actor.id !== stash.id) { const item = stashItemFromUuid(data.uuid); if (!item) return; notifyResult(withdrawItem(item.id, actor.id)); return false; }
  if (stashItemFromUuid(data.uuid)) return; // sorting inside the stash sheet
  notifyResult(depositItem(data.uuid)); return false;
}

/**
 * The stash buttons shared by the window and the embed: Take, Delete…, Add to stash… and Create Stash. `ctx` is the window (or the
 * embed's controller): it holds the picked "Take into" character and re-renders itself. Returns true when `action` was one of these.
 */
export async function runStashAction(ctx, action, b, root) {
  if (action === 'stash-take') { try { await notifyResult(withdrawItem(b.dataset.item, root.querySelector('#agpf-stash-target')?.value)); } finally { await ctx.render?.(); } return true; }
  if (action === 'stash-delete') { try { await notifyResult(deleteStashItem(b.dataset.item)); } finally { await ctx.render?.(); } return true; }
  if (action === 'stash-add') { await addToStash(ctx); return true; }
  if (action === 'create-stash') { await createStash(); await ctx.render?.(); return true; }
  return false;
}
/** After Take: the same button if the item is still there (refused or kept), else the next row's Take, else Add to stash…. */
export function takeFocusKeys(b, focusKey) {
  const sel = `[data-action="${b?.dataset?.action ?? 'stash-take'}"]`, row = b?.closest?.('tr'), near = row?.nextElementSibling?.querySelector?.(sel) ?? row?.previousElementSibling?.querySelector?.(sel);
  return [focusKey(b), near ? focusKey(near) : null, 'button[data-action="stash-add"]', '#agpf-stash-search'];
}
