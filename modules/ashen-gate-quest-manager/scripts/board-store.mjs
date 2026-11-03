// Bounty Board cards in the world: one small Journal per posted quest holding ONLY the card (board.mjs cardFor). Like a quest's
// player view it is a sanitized projection: the quest's GM source and state stay in the GM-only Journal. Players read a card when
// they have Observer on its Journal; a character-only quest's card is Observer for that character's players only. GM clients write
// (publish in store.mjs calls syncCard after every quest write), everyone else only reads.
import {MOD,assertGM,cleanText,projectionOwnership,accessSignature,isLevelBackup} from './core.mjs';
import {cardFor,playerCard} from './board.mjs';
import {worldItemById} from './ag-item-drop.mjs';
import {questFolderId} from './folder-nesting.mjs';

const FLAG = `flags.${MOD}`;
const QUIET = {renderSheet: false};
const itemById = id => { const item = worldItemById(id); return item ? {name: item.name, img: item.img} : null; };
const cardDocs = () => [...game.journal].filter(j => j.getFlag(MOD, 'boardCard') === true);
const cardId = doc => doc.getFlag(MOD, 'card')?.questId;
export const findCardDoc = id => cardDocs().find(j => cardId(j) === id) ?? null;
/** The cards this user may read: Observer on the card's Journal (the GM reads them all). */
export function postedCards() {
  const gm = game.user?.isGM;
  return cardDocs().filter(j => gm || j.testUserPermission(game.user, 'OBSERVER')).map(j => j.getFlag(MOD, 'card')).filter(Boolean);
}
const cardPageHtml = c => {
  const e = cleanText;
  return `<article class="ag-bounty-card"><h1>${e(c.title)}</h1>${c.pitch}${c.poster ? `<p><strong>Posted by:</strong> ${e(c.poster)}</p>` : ''}${c.reward ? `<p><strong>Reward:</strong> ${e(c.reward)}</p>` : ''}`
    + `${c.difficulty ? `<p><strong>Difficulty:</strong> ${e(c.difficulty)}</p>` : ''}${c.expiry ? `<p><strong>Expires:</strong> ${e(c.expiry)}</p>` : ''}${c.tags.length ? `<p><strong>Tags:</strong> ${c.tags.map(e).join(', ')}</p>` : ''}</article>`;
};

/** GM only. Makes, updates or removes the card Journal so it matches the quest's posting. Writes nothing when nothing changed. */
export async function syncCard(source, state) {
  assertGM(game.user);
  const card = cardFor(source, state, {itemById}), old = findCardDoc(source.id);
  const actor = state.scope === 'individual' ? game.actors.get(state.actorId) : null;
  if (!card || (state.scope === 'individual' && (!actor || isLevelBackup(actor)))) { if (old) await old.delete(); return null; }
  // What is stored is the named-field card, passed through the same filter a player's read uses.
  const stored = (({status, accepted, canOpen, ...rest}) => rest)(playerCard(card));
  const ownership = projectionOwnership(state, actor, [...game.users]);
  const sig = accessSignature(state, ownership), name = `Quest Board — ${card.title}`;
  // An audience change recreates the Journal, so no stale per-user grant survives (as the quest's own view does).
  if (old && old.getFlag(MOD, 'accessSignature') !== sig) await old.delete();
  const cur = old && old.getFlag(MOD, 'accessSignature') === sig ? old : null;
  const html = cardPageHtml(stored);
  if (!cur) {
    return JournalEntry.create({name, folder: await questFolderId('Quest Board'), ownership,
      flags: {[MOD]: {boardCard: true, card: stored, accessSignature: sig}}, pages: [{name: 'Posting', type: 'text', text: {format: 1, content: html}}]}, QUIET);
  }
  if (cur.name !== name || JSON.stringify(cur.getFlag(MOD, 'card')) !== JSON.stringify(stored)) await cur.update({name, [`${FLAG}.card`]: stored});
  const page = [...cur.pages][0];
  if (page && page.text?.content !== html) await page.update({'text.content': html});
  return cur;
}
export async function removeCard(id) {
  assertGM(game.user);
  const old = findCardDoc(id);
  if (old) await old.delete();
}
