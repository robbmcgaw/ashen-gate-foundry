// Bounty Board API (contract ag-bounty-board/1), built from what main.mjs hands in so it can be tested with plain objects.
//   GM only (refused for anyone else, here in the data layer): list, pin, unpin, update, reorder, tags.
//   Player (needs Player Access, or being a Test player): mine() and accept(questId). A GM calling mine() gets every posted
//   card, as the board would show it to a player; a GM cannot accept.
// Pinning is the only thing that puts a quest on the board. It never reveals the quest: what a player gets is the card, and
// accepting adds the quest to the player's own tracker; the quest's text shows once the GM has revealed it (existing rules).
import {BOARD_CONTRACT,validQuestId,isPinned,pinRefusal,gmPosting,pinnedEntries,nextOrder,plannedOrder,cardFor,playerCard,sortCards} from './board.mjs';
import {normalizePosting,storedBoard,mergeKnownTags,postingFields} from './board-posting.mjs';

export const MAX_ACCEPTED = 100;
/**
 * deps: {assertGM(), assertUI(), isGM(), entries() -> [{source,state}], updateState(id, patch),
 *        postedCards() -> stored cards this user may read, canOpen(id) -> boolean, itemById(id),
 *        acceptances() -> [{userId, name, ids}] (GM), acceptedIds() -> [id], setAccepted(ids), trackAdd(id),
 *        knownTags() -> [text], setKnownTags(list)}
 */
export function createBoardApi(deps) {
  const find = id => {
    if (!validQuestId(id)) throw new Error('Choose a quest to post.');
    const e = deps.entries().find(x => x.source.id === id);
    if (!e) throw new Error('Quest not found.');
    return e;
  };
  const view = id => gmPosting(find(id), {itemById: deps.itemById, acceptances: deps.acceptances()});
  const remember = async tags => {
    if (!tags?.length) return;
    const known = deps.knownTags(), next = mergeKnownTags(known, tags);
    if (JSON.stringify(next) !== JSON.stringify(known)) await deps.setKnownTags(next);
  };
  const api = {
    contract: BOARD_CONTRACT,
    /** GM: every posted quest in board order, with its card, state and who accepted. `includeUnposted` adds quests whose posting was taken down. */
    list({includeUnposted = false} = {}) {
      deps.assertGM();
      const acceptances = deps.acceptances();
      const rows = deps.entries().filter(e => e.state.board && (includeUnposted === true || isPinned(e.state)));
      const posted = pinnedEntries(rows).map(e => gmPosting(e, {itemById: deps.itemById, acceptances}));
      const rest = rows.filter(e => !isPinned(e.state)).map(e => gmPosting(e, {itemById: deps.itemById, acceptances}));
      return structuredClone([...posted, ...rest]);
    },
    /** GM: post a quest, order or contract. `posting` may hold title, pitch, poster, reward, difficulty, expiry, tags, order; the rest default from the quest. */
    async pin(questId, posting = {}) {
      deps.assertGM();
      const e = find(questId), why = pinRefusal(e.source, e.state);
      if (why) throw new Error(why);
      const fields = normalizePosting(posting), prev = e.state.board;
      const board = storedBoard({...postingFields(prev), ...fields, pinned: true, order: fields.order ?? (prev?.pinned ? prev.order : nextOrder(deps.entries()))});
      await deps.updateState(questId, {board});
      await remember(board.tags);
      return structuredClone(view(questId));
    },
    /** GM: take a quest off the board. Its posting text is kept for the next time. Returns false when it was not posted. */
    async unpin(questId) {
      deps.assertGM();
      const e = find(questId);
      if (!isPinned(e.state)) return false;
      await deps.updateState(questId, {board: {...e.state.board, pinned: false}});
      return true;
    },
    /** GM: change a posting's fields (only the ones given). The quest must have been posted before. */
    async update(questId, posting) {
      deps.assertGM();
      const e = find(questId), prev = e.state.board;
      if (!prev) throw new Error('Post this quest to the board first.');
      const fields = normalizePosting(posting);
      const board = storedBoard({...postingFields(prev), ...fields, pinned: prev.pinned});
      await deps.updateState(questId, {board});
      await remember(board.tags);
      return structuredClone(view(questId));
    },
    /** GM: put the listed posted quests first, in that order (others keep their place after them). Only changed positions are written. */
    async reorder(ids) {
      deps.assertGM();
      const entries = deps.entries(), plan = plannedOrder(entries, ids);
      for (const {id, order} of plan) {
        const e = entries.find(x => x.source.id === id);
        if (e.state.board.order === order) continue;
        await deps.updateState(id, {board: {...e.state.board, order}});
      }
      return api.list();
    },
    /** GM: the tags used so far (for suggestions). */
    tags() { deps.assertGM(); return [...deps.knownTags()]; },
    /** Player (GM: all posted cards): the cards this user may see, named fields only, in board order. */
    mine() {
      deps.assertUI();
      if (deps.isGM()) {
        const cards = deps.entries().map(e => cardFor(e.source, e.state, {itemById: deps.itemById})).filter(Boolean);
        return sortCards(cards.map(c => playerCard(c, {canOpen: true})));
      }
      const accepted = deps.acceptedIds();
      return sortCards(deps.postedCards().map(c => playerCard(c, {acceptedIds: accepted, canOpen: deps.canOpen(c?.questId)})).filter(c => c.questId));
    },
    /** Player: accept a posting. Adds the quest to this player's tracker (the existing tracking list); it does not reveal anything. */
    async accept(questId) {
      deps.assertUI();
      if (deps.isGM()) throw new Error('Only players accept postings. Use a Test player to try it.');
      if (!validQuestId(questId)) throw new Error('Choose a posting to accept.');
      const card = api.mine().find(c => c.questId === questId);
      if (!card) throw new Error('That posting is not on the board.');
      if (card.state !== 'Open') throw new Error(`This posting is ${card.state.toLowerCase()}, so it cannot be accepted.`);
      const before = deps.acceptedIds();
      if (before.includes(questId)) { await deps.trackAdd(questId); return {status: 'already_accepted', canOpen: card.canOpen}; }
      if (before.length >= MAX_ACCEPTED) throw new Error('You have accepted as many postings as the board can remember.');
      await deps.setAccepted([...before, questId]);
      try { await deps.trackAdd(questId); } catch (err) { await deps.setAccepted(before); throw err; }
      return {status: 'accepted', canOpen: card.canOpen};
    },
  };
  return api;
}

/** A player's remembered acceptances (User flag `board`): quest ids only. */
export function acceptedState(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {accepted: [...new Set((Array.isArray(input.accepted) ? input.accepted : []).filter(validQuestId))].slice(0, MAX_ACCEPTED)};
}
