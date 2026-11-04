/** Small helpers the Party Fund shares between its purse moves and the coin exchange: chat cards, whispers and who may pay. */
import {ID, readCoins, tradeCardHTML, isLevelBackup} from './core.mjs';
import {isGM, accessFor, fundActor, fundEnabled} from './state.mjs';
import {icon, button} from './ui-parts.mjs';

export {accessFor, icon, button};
export const gmIds = () => [...(game.users ?? [])].filter(u => u.isGM).map(u => u.id);
export const warn = what => e => console.warn(`[${ID}] ${what}: ${e?.message ?? e}`);
export const randomId = () => foundry.utils?.randomID?.(16) ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b % 62]).join('');
export const owns = (actor, user) => Boolean(actor && !isLevelBackup(actor) && (user?.isGM || actor.testUserPermission?.(user, 'OWNER')));
export const whisper = (content, ids) => ChatMessage.create({content, whisper: [...new Set(ids)], speaker: {alias: 'Party Fund'}});
/** The coin card, whispered to the player who made the change and the GM (never public). A chat failure is only a console warning. */
export function postTradeCard(entry, user) {
  void whisper(tradeCardHTML(entry), [user?.id, ...gmIds()].filter(Boolean)).catch(warn('Could not post the chat card'));
}
/** Characters this user may use for coin moves (D9): owned characters; the GM: every character. Never the party stash. */
export function receivers(user = game.user) {
  const stash = fundActor();
  return [...(game.actors ?? [])].filter(a => a.type === 'character' && a.id !== stash?.id && owns(a, user)).sort((a, b) => a.name.localeCompare(b.name));
}
/** The party purse when this user may use it, else null. */
export function readablePurse(user = game.user) { const s = fundActor(); if (!s || !readCoins(s)) return null; return user?.isGM || fundEnabled() ? s : null; }
/** Whose coins a Party Fund exchange uses: the user's own character, or the party purse (no vote). Throws the refusal. */
export function exchangePayer(r, user, {forQuote = false} = {}) {
  const stash = fundActor();
  if (r.payFrom === 'purse') {
    if (forQuote) { const p = readablePurse(user); if (!p) throw Error('The party purse is not available.'); return p; }
    if (!stash || !readCoins(stash)) throw Error('There is no party purse yet.');
    if (!user.isGM && !fundEnabled()) throw Error('The GM has turned the Party Fund off.');
    return stash;
  }
  const a = game.actors?.get(r.actorId);
  if (!a || a.type !== 'character' || a.id === stash?.id || !owns(a, user)) throw Error('You can only change the coins of a character you own.');
  return a;
}
