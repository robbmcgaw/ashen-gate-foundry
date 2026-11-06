/**
 * Party Fund state and gates: which Actor is the purse, who may use it, the vote setting, and the fund log. The party stash Actor
 * belongs to Ashen Gate | Utilities; it is found by Utilities' own marker flag, read as a plain property.
 */
import {ID, LEGACY_ID, PURSE_KINDS, COIN_EXCHANGE, FUND_LOG_CAP, appendFundLog, isLevelBackup} from './core.mjs';
import {savedSetting} from './legacy-import.mjs';
import {isTestPlayer} from './ag-test-players.mjs';

export const isGM = () => Boolean(globalThis.game?.user?.isGM);
/** Player Access as `user` (default: this client) sees it: the world setting, or ON for a Test player (ag-test-players/1, set in General Manager). */
export const accessFor = (user = globalThis.game.user) => globalThis.game.settings.get(ID, 'playerAccessEnabled') === true || isTestPlayer(user, globalThis.game);

/* ---------- State ---------- */
/** The party stash Actor, found by Utilities' marker (never by name). Null when there is none yet. */
export const fundActor = () => [...(globalThis.game?.actors ?? [])].find(a => a?.flags?.[LEGACY_ID]?.partyStash === true) ?? null;
/** *Party Fund on for players*: players see and use the purse only while this and Player Access are on. */
export const fundEnabled = () => globalThis.game.settings.get(ID, 'fundEnabled') === true;
/**
 * Does taking coins out need the party's vote? 'on'/'off' once the GM saved it here; until then the item vote of the stash
 * (Utilities' setting, read from what is saved, on unless the GM turned it off) decides, as it always did.
 */
export function purseVoteRequired() {
  const own = globalThis.game.settings.get(ID, 'purseVoteRequired');
  if (own === 'on') return true;
  if (own === 'off') return false;
  return savedSetting(`${LEGACY_ID}.stashVoteRequired`).value !== false;
}
/** The Party Fund gate for `user`: the GM always passes; a player needs Player Access and the Party Fund on for players. */
export function fundGate(user = game.user) {
  if (user?.isGM) return;
  if (!accessFor(user)) throw Error('Party Fund is hidden for players.');
  if (!fundEnabled()) throw Error('The GM has turned the Party Fund off.');
}
export const targetActor = id => { const a = game.actors.get(id); if (isLevelBackup(a)) throw Error('That is a level backup copy, not a playable character.'); return a; };
export const isOwned = (actor, user = game.user) => Boolean(actor && !isLevelBackup(actor) && (user?.isGM || actor.testUserPermission?.(user, 'OWNER')));
const allCharacters = () => [...game.actors].filter(a => a.type === 'character' && !isLevelBackup(a)).sort((a, b) => a.name.localeCompare(b.name));
export const takers = () => (isGM() ? allCharacters() : allCharacters().filter(a => isOwned(a)));

/* ---------- The fund log ---------- */
let logQueue = Promise.resolve();
export const queueLog = run => { const next = logQueue.then(run); logQueue = next.catch(() => {}); return next; };
let purseQueue = Promise.resolve();
export const queuePurse = run => { const next = purseQueue.then(run); purseQueue = next.catch(() => {}); return next; };
export const rawLog = () => { const v = game.settings.get(ID, 'fundLog'); return Array.isArray(v) ? v : []; };
export const logFund = entry => queueLog(async () => { await game.settings.set(ID, 'fundLog', appendFundLog(rawLog(), entry, FUND_LOG_CAP)); return entry; });
/**
 * The fund log as `user` may see it. The GM sees all of it. A player sees coin moves of the party purse without any character's own
 * coin totals, and a coin exchange (Party Fund, or one an older Bank service logged) only when it was theirs or the party purse's.
 */
export function fundLog() {
  const list = structuredClone(rawLog());
  if (isGM()) return list;
  fundGate(game.user);
  return list.filter(h => (h?.kind !== 'bank-exchange' && h?.kind !== COIN_EXCHANGE) || h.payFrom === 'purse' || h.userId === game.user?.id)
    .map(h => PURSE_KINDS.includes(h?.kind) ? {...h, actorBefore: null, actorAfter: null, undo: []} : h?.kind === 'purse-convert' ? {...h, undo: []} : h);
}
export async function clearFundLog() {
  if (!isGM()) throw Error('GM only.');
  await logQueue.catch(() => {});
  await game.settings.set(ID, 'fundLog', []);
}

