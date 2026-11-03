// Bounty Board (0.33.0): which quests are posted, the card a player may see, and ordering. No Foundry globals.
// A quest is on the board when its state carries `board.pinned === true` (board-posting.mjs). The board shows a posting's
// CARD only: title, short pitch, poster, reward summary, tags, difficulty, expiry note and a state word. A card never carries
// objectives, notes, locations, givers or anything from the quest's GM source; PLAYER_CARD_FIELDS below is the whole list.
import {playerRewards} from './core.mjs';
import {statusChip,isPlayerVisible,UNTITLED,KIND_LABELS} from './quests-tab.mjs';
import {renderPitch,POSTING_TEXT_FIELDS} from './board-posting.mjs';
import {sanitizeHtml} from './journal-core.mjs';

export const BOARD_CONTRACT = 'ag-bounty-board/1';
export const CARD_STATES = Object.freeze(['Open', 'Accepted', 'Completed', 'Failed']);
export const UNTAGGED = 'Other';
/** The only fields a player is ever given for a posting (plus the derived `status`, `accepted`, `canOpen`). */
export const PLAYER_CARD_FIELDS = Object.freeze(['questId', 'kind', 'title', 'pitch', 'poster', 'reward', 'tags', 'difficulty', 'expiry', 'order', 'state', 'scope', 'actorId']);
const QUEST_ID = /^(QUEST|ORDER|CONTRACT)-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const validQuestId = id => typeof id === 'string' && QUEST_ID.test(id);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export const isPinned = state => state?.board?.pinned === true;

/** Why a quest cannot be posted, or null. Posting is never a way round "drafts stay GM only" or "GM-only definition". */
export function pinRefusal(source, state) {
  if (state?.archived === true) return 'Archived quests cannot be posted. Restore it first.';
  if (source?.visibility === 'gm') return 'This quest has a GM-only definition, so it cannot be posted. Change Definition visibility in its editor first.';
  if (statusChip(source, state) === 'Draft') return 'This quest is still a draft, and drafts stay GM only. Give it a status first.';
  return null;
}

/** Open until the quest is finished; Completed and Failed follow the quest's own status. */
export const questCardState = state => (state?.status === 'Completed' ? 'Completed' : state?.status === 'Failed' ? 'Failed' : 'Open');

/** Reward line when the GM wrote none: only the item rewards a player may already see (shown ones), never the GM's outcome notes. */
export function defaultReward(source, state, itemById = () => null) {
  let rows = [];
  try { rows = playerRewards(source, state, itemById); } catch { rows = []; }
  return rows.map(r => `${r.quantity} × ${r.name}`).join(', ');
}

/**
 * The card for a posted quest (what the board journal stores and players read), or null when it must not be shown:
 * not pinned, archived, GM-only definition or still a draft. The title and reward fall back to the quest's own; the pitch falls
 * back to the public description only once players can already see the quest, so a hidden quest never gives its text away.
 */
export function cardFor(source, state, {itemById = () => null} = {}) {
  const posting = state?.board;
  if (!source || !state || posting?.pinned !== true || pinRefusal(source, state)) return null;
  const visible = isPlayerVisible(source, state);
  const pitchText = posting.pitch || (visible ? String(source.public_summary ?? '') : '');
  return {
    questId: source.id, kind: source.objective_kind,
    title: posting.title || source.name || UNTITLED,
    pitch: renderPitch(pitchText),
    poster: posting.poster || '',
    reward: posting.reward || defaultReward(source, state, itemById),
    tags: Array.isArray(posting.tags) ? [...posting.tags] : [],
    difficulty: posting.difficulty || '', expiry: posting.expiry || '',
    order: Number.isInteger(posting.order) ? posting.order : 0,
    state: questCardState(state), scope: state.scope === 'individual' ? 'individual' : 'party',
    actorId: state.scope === 'individual' ? state.actorId ?? null : null,
  };
}

/** Named-field player view of a card: copies only PLAYER_CARD_FIELDS (anything else on the stored object is dropped) and cleans each one. */
export function playerCard(raw, {acceptedIds = [], canOpen = false} = {}) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const state = ['Open', 'Completed', 'Failed'].includes(c.state) ? c.state : 'Open';
  const accepted = state === 'Open' && acceptedIds.includes(c.questId);
  return {
    questId: validQuestId(c.questId) ? c.questId : '', kind: ['quest', 'work_order', 'contract'].includes(c.kind) ? c.kind : 'quest',
    title: text(c.title, 120) || UNTITLED, pitch: sanitizeHtml(text(c.pitch, 4000)),
    poster: text(c.poster, 120), reward: text(c.reward, 300),
    tags: (Array.isArray(c.tags) ? c.tags : []).filter(t => typeof t === 'string').map(t => t.slice(0, 30)).slice(0, 6),
    difficulty: text(c.difficulty, 80), expiry: text(c.expiry, 120),
    order: Number.isInteger(c.order) ? c.order : 0, state, scope: c.scope === 'individual' ? 'individual' : 'party',
    actorId: c.scope === 'individual' && typeof c.actorId === 'string' ? c.actorId : null,
    status: accepted ? 'Accepted' : state, accepted, canOpen: canOpen === true,
  };
}

export const kindLabel = kind => KIND_LABELS[kind] ?? 'Quest';
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.title ?? '').localeCompare(String(b.title ?? '')) || String(a.questId ?? '').localeCompare(String(b.questId ?? ''));
export const sortCards = cards => [...cards].sort(byOrder);

/** Cards grouped by their first tag (cards without one go last under "Other"); groups ordered by their best-ranked card. */
export function groupByTag(cards) {
  const groups = new Map();
  for (const c of sortCards(cards)) {
    const key = c.tags?.[0] ?? UNTAGGED;
    (groups.get(key) ?? groups.set(key, []).get(key)).push(c);
  }
  // Groups follow the order of their first card, so moving a posting up also moves its group up; "Other" stays last.
  const rank = k => groups.get(k)[0].order;
  const keys = [...groups.keys()].sort((a, b) => (a === UNTAGGED) - (b === UNTAGGED) || rank(a) - rank(b) || a.localeCompare(b));
  return keys.map(key => ({key, label: key, cards: groups.get(key)}));
}

/** Search over what a player can read on the card. */
export function matchesCard(card, search) {
  const q = String(search ?? '').trim().toLowerCase();
  if (!q) return true;
  return [card.title, card.poster, card.reward, card.difficulty, card.expiry, ...(card.tags ?? []), card.status, kindLabel(card.kind), String(card.pitch ?? '').replace(/<[^>]*>/g, ' ')]
    .some(t => t && String(t).toLowerCase().includes(q));
}

/* ---- GM side ---- */
const byBoardOrder = (a, b) => (a.state.board.order ?? 0) - (b.state.board.order ?? 0) || String(a.source.name ?? '').localeCompare(String(b.source.name ?? '')) || a.source.id.localeCompare(b.source.id);
/** Entries ({source,state}) that are posted, in board order. */
export const pinnedEntries = entries => entries.filter(e => isPinned(e.state)).sort(byBoardOrder);
export const nextOrder = entries => pinnedEntries(entries).reduce((m, e) => Math.max(m, (e.state.board.order ?? 0) + 1), 0);

/** The GM's row for a posting: the stored fields, the card players would get (or why they get none) and who accepted. */
export function gmPosting(entry, {itemById, acceptances = []} = {}) {
  const {source, state} = entry, board = state.board ?? {};
  const card = cardFor(source, state, {itemById});
  return {
    questId: source.id, name: source.name || UNTITLED, kind: source.objective_kind, pinned: board.pinned === true,
    posting: Object.fromEntries([...POSTING_TEXT_FIELDS, 'tags', 'order'].map(k => [k, k === 'tags' ? [...(board.tags ?? [])] : board[k] ?? (k === 'order' ? 0 : '')])),
    card, state: card?.state ?? questCardState(state), questStatus: state.status, playerVisible: isPlayerVisible(source, state), archived: state.archived === true,
    refusal: pinRefusal(source, state),
    acceptedBy: acceptances.filter(a => a.ids.includes(source.id)).map(a => ({userId: a.userId, name: a.name})),
  };
}

/** New ids order for reorder(ids): the listed postings first, in that order; any other posted quest keeps its place after them. */
export function plannedOrder(entries, ids) {
  const posted = pinnedEntries(entries).map(e => e.source.id);
  if (!Array.isArray(ids)) throw new Error('reorder needs a list of quest ids.');
  const seen = new Set();
  for (const id of ids) {
    if (!posted.includes(id)) throw new Error('Only quests on the board can be reordered.');
    if (seen.has(id)) throw new Error('A quest appears twice in the new order.');
    seen.add(id);
  }
  const all = [...ids, ...posted.filter(id => !seen.has(id))];
  return all.map((id, order) => ({id, order}));
}

/** The ids after moving `id` one place (delta -1 up, +1 down); unchanged at either end. */
export function moveId(ids, id, delta) {
  const i = ids.indexOf(id), j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return [...ids];
  const out = [...ids];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** What "Post to board" on several ticked quests would do. */
export function planBoardBulk(entries, ids) {
  const want = new Set(ids), out = {changes: [], skipped: []};
  for (const e of entries.filter(x => want.has(x.source.id))) {
    const id = e.source.id, name = e.source.name || UNTITLED;
    if (isPinned(e.state)) { out.skipped.push({id, name, reason: 'Already on the board.'}); continue; }
    const why = pinRefusal(e.source, e.state);
    if (why) { out.skipped.push({id, name, reason: why}); continue; }
    out.changes.push({id, name, hidden: !isPlayerVisible(e.source, e.state)});
  }
  return out;
}
export async function runBoardBulk(plan, pin) {
  const done = [], failed = [];
  for (const c of plan.changes) {
    try { await pin(c.id, {}); done.push({id: c.id, name: c.name}); } catch (err) { failed.push({id: c.id, name: c.name, reason: String(err?.message ?? err)}); }
  }
  return {done, failed};
}
