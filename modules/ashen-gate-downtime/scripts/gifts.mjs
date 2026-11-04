/**
 * The Foundry side of outcomes: adds an item to a character, pays gold, and reaches the party fund. Everything is read from `game` at call time
 * and runs on the GM's client. Items come from ag-item-drop.mjs (the shared standard), so a container arrives with what is inside it and the
 * stored reference is found again by permanent id first, then uuid. The party fund is Ashen Gate | Utilities' public purse API, feature-detected:
 * nothing of Utilities is imported, and without it every fund path reports "not available" and the option is hidden.
 */
import {MODULE_ID} from './constants.mjs';
import {resolveRef, grantBundle} from './ag-item-drop.mjs';

export const UTILITIES_ID = 'ashen-gate-utilities';

/** Utilities' purse API when the module is active and offers the GM-only adjust call; otherwise null. */
export function utilitiesPurse(game = globalThis.game) {
  const mod = game?.modules?.get?.(UTILITIES_ID);
  return mod?.active === true && typeof mod.api?.purse?.adjust === 'function' ? mod.api.purse : null;
}

export function createGifts({game = globalThis.game} = {}) {
  const actorOf = id => { const a = game.actors?.get(id); if (!a) throw new Error('The character was not found.'); return a; };
  async function findItem(line) {
    const found = await resolveRef({itemId: line.itemId, uuid: line.uuid});
    if (found.status === 'conflict') return {ok: false, reason: `Two items use the same id as ${line.name}, so none was chosen.`};
    if (found.status === 'missing') return {ok: false, reason: `${line.name} no longer exists in the world or its compendium.`};
    return {ok: true, item: found.item, name: found.item.name};
  }
  return {
    findItem,
    /** Adds the item (and what is inside a container) in one step. A copy carrying this grant key on the actor means it was already given. */
    async giveItem(actorId, line, grantKey) {
      const actor = actorOf(actorId);
      if ([...(actor.items ?? [])].some(i => i.flags?.[MODULE_ID]?.outcome?.grantKey === grantKey)) return {already: true};
      const found = await findItem(line);
      if (!found.ok) throw new Error(found.reason);
      const {data} = await grantBundle(found.item, {quantity: line.quantity, scope: MODULE_ID, tag: {outcome: {grantKey}}});
      await actor.createEmbeddedDocuments('Item', data, {keepId: true});
      return {already: false};
    },
    async payCharacter(actorId, amount) {
      const actor = actorOf(actorId);
      const held = Number(actor.system?.currency?.gp);
      if (!Number.isFinite(held)) throw new Error(`${actor.name} has no gold to add to (system.currency.gp).`);
      await actor.update({'system.currency.gp': held + amount});
    },
    fund: {
      available: () => utilitiesPurse(game) !== null,
      async pay(amount, reason) {
        const purse = utilitiesPurse(game);
        if (!purse) throw new Error('Ashen Gate | Utilities is not active, so the party fund is not available.');
        await purse.adjust({coin: 'gp', op: 'add', amount, reason});
      },
    },
  };
}
