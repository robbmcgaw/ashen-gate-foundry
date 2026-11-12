/**
 * The Foundry side of outcomes: adds an item to a character, pays gold, and reaches the party fund. Everything is read from `game` at call time
 * and runs on the GM's client. Items come from ag-item-drop.mjs (the shared standard), so a container arrives with what is inside it and the
 * stored reference is found again by permanent id first, then uuid. The party fund is Ashen Gate | Party Fund's public purse API, with Utilities'
 * older `purse` (up to 0.48.1) as the second choice, both feature-detected: nothing of either is imported, and without one every fund path
 * reports "not available" and the option is hidden.
 *
 * Costs (0.6.0) are taken the same way: from the character's dnd5e coins in one Actor update, or from the party purse. When the Party Fund
 * offers its one-step `purse.pay({amountCp, reason})` (it takes the whole amount and gives change in one update), that is used; otherwise
 * its public `purse.totals()` and `purse.adjust({coin, op: 'remove' | 'add', amount, reason})` (GM only, one coin per call, each in the fund
 * log). Nothing of the Party Fund is written directly.
 */
import {MODULE_ID} from './constants.mjs';
import {resolveRef, grantBundle} from './ag-item-drop.mjs';
import {COINS, planCoinPayment, gpToCp, cpText, coinsText, valueCp} from './cost.mjs';

export const PARTY_FUND_ID = 'ashen-gate-party-fund';
export const UTILITIES_ID = 'ashen-gate-utilities';

/** The purse API of `id` when that module is active and offers the GM-only adjust call; otherwise null. */
function purseOf(game, id) {
  const mod = game?.modules?.get?.(id);
  return mod?.active === true && typeof mod.api?.purse?.adjust === 'function' ? mod.api.purse : null;
}
/** The party fund's purse API: Ashen Gate | Party Fund first, Utilities' older one second; otherwise null. */
export function fundPurse(game = globalThis.game) {
  return purseOf(game, PARTY_FUND_ID) ?? purseOf(game, UTILITIES_ID);
}

/** The module whose purse Downtime pays into, as shown to the GM ("Ashen Gate | Party Fund", or the older "Ashen Gate | Utilities"); null when neither is active. */
export function fundModuleName(game = globalThis.game) {
  return purseOf(game, PARTY_FUND_ID) ? 'Ashen Gate | Party Fund' : purseOf(game, UTILITIES_ID) ? 'Ashen Gate | Utilities' : null;
}

const held = coins => (coinsText(coins) === 'nothing' ? 'no coins' : coinsText(coins));
const plainCoins = v => (v && typeof v === 'object' && !Array.isArray(v) && typeof v.then !== 'function' ? v : null);

/**
 * What a payer holds, read-only, on any client (for the affordability hint while planning): the character's dnd5e coins when this user
 * owns the character (or is the GM), and the party purse through the Party Fund's public `purse.totals()` (feature-detected; the Party Fund
 * applies its own player gate, and a refusal reads as "cannot tell"). Never writes. Each returns coins {cp, sp, ep, gp, pp} or null.
 */
export function createWallet({game = globalThis.game} = {}) {
  return {
    coins(actorId) {
      try {
        const actor = game?.actors?.get?.(actorId), user = game?.user;
        if (!actor || !(user?.isGM || actor.testUserPermission?.(user, 'OWNER') === true)) return null;
        return plainCoins(actor.system?.currency);
      } catch { return null; }
    },
    party() {
      try { const purse = fundPurse(game); return typeof purse?.totals === 'function' ? plainCoins(purse.totals()) : null; } catch { return null; }
    },
  };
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
    /** What the payer holds: {cp, text} ("10 gp", "1 pp 3 gp"). from: 'character' | 'party_stash'. Throws when it cannot be read. */
    funds(actorId, from) {
      if (from === 'party_stash') {
        const purse = fundPurse(game);
        if (!purse || typeof purse.totals !== 'function') throw new Error('The party fund is not available.');
        const coins = purse.totals();
        return {cp: valueCp(coins), text: held(coins)};
      }
      const cur = actorOf(actorId).system?.currency;
      if (!cur || typeof cur !== 'object') throw new Error('No dnd5e coins.');
      return {cp: valueCp(cur), text: held(cur)};
    },
    /**
     * Takes `gp` from the payer, making change from their coins (gold first, then smaller coins, then the smallest larger coin; change
     * back largest first). Refuses with "<name> has 10 gp of 150 gp." when they hold too little. Resolves {paid: coins text, warning?}.
     */
    async charge(actorId, gp, from, reason) {
      const amountCp = gpToCp(gp);
      if (from === 'party_stash') {
        const purse = fundPurse(game);
        if (!purse) throw new Error('Ashen Gate | Party Fund is not active, so the party fund cannot pay.');
        // Item 5: the Party Fund's one-step payment, when it has it: the whole amount, change made, in one update and one log entry.
        if (typeof purse.pay === 'function') {
          const res = await purse.pay({amountCp, reason});
          if (res?.ok === true) return {paid: res.paid && typeof res.paid === 'object' ? coinsText(res.paid) : cpText(amountCp)};
          if (res?.error === 'short') {
            let have = res.before && typeof res.before === 'object' ? res.before : null;
            if (!have && typeof purse.totals === 'function') { try { have = await purse.totals(); } catch { have = null; } }
            throw new Error(have ? `The party fund has ${held(have)} of ${cpText(amountCp)}.` : String(res?.message || `The party fund has less than ${cpText(amountCp)}.`));
          }
          throw new Error(String(res?.message || 'The Party Fund did not take the payment, so nothing was taken.'));
        }
        if (typeof purse.totals !== 'function') throw new Error('This version of Ashen Gate | Party Fund cannot say what is in the purse, so nothing was taken.');
        const coins = await purse.totals();
        const plan = planCoinPayment(coins, amountCp);
        if (!plan.ok) throw new Error(plan.error === 'short' ? `The party fund has ${held(coins)} of ${cpText(amountCp)}.` : 'The party purse has no dnd5e coins.');
        // One adjust per coin: what is paid first (the purse never goes below 0), then the change. Each step is in the fund log.
        const steps = [...COINS.filter(c => plan.pay[c] > 0).map(c => ({coin: c, op: 'remove', amount: plan.pay[c]})), ...COINS.filter(c => plan.back[c] > 0).map(c => ({coin: c, op: 'add', amount: plan.back[c]}))];
        let done = 0;
        try { for (const st of steps) { await purse.adjust({...st, reason}); done += 1; } }
        catch (err) {
          if (!done) throw err;
          return {paid: plan.paid, warning: `Only part of the coin moves went through (${err?.message ?? err}). It is marked as taken so it is never taken twice: check the Party Fund log and fix the purse by hand.`};
        }
        return {paid: plan.paid};
      }
      const actor = actorOf(actorId), cur = actor.system?.currency;
      if (!cur || typeof cur !== 'object') throw new Error(`${actor.name} has no dnd5e coins (system.currency).`);
      const plan = planCoinPayment(cur, amountCp);
      if (!plan.ok) throw new Error(plan.error === 'short' ? `${actor.name} has ${held(cur)} of ${cpText(amountCp)}.` : `${actor.name}'s coins cannot be read.`);
      await actor.update(Object.fromEntries(COINS.filter(c => plan.after[c] !== Math.max(0, Math.floor(Number(cur[c]) || 0))).map(c => [`system.currency.${c}`, plan.after[c]])));
      return {paid: plan.paid};
    },
    fund: {
      available: () => fundPurse(game) !== null,
      name: () => fundModuleName(game),
      async pay(amount, reason) {
        const purse = fundPurse(game);
        if (!purse) throw new Error('Ashen Gate | Party Fund is not active, so the party fund is not available.');
        await purse.adjust({coin: 'gp', op: 'add', amount, reason});
      },
    },
  };
}
