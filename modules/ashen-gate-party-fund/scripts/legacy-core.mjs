/**
 * Pure rules for reading what Ashen Gate | Utilities saved for the Party Fund: the purse's settings and coin log (up to 0.48.1) and,
 * since the stash moved here, the stash's settings and item history (up to 0.50.x). No Foundry globals: the Foundry side
 * (legacy-import.mjs) hands these the raw values it read and does the writing.
 *
 * The legacy data is only ever READ. Everything imported is a copy under this module's own id, matched by permanent id, so running
 * the import again never duplicates and never overwrites. Nothing in the Utilities namespace is changed or deleted.
 */
/** Settings copied once, only when Utilities saved a value and this module has not saved its own. [legacy key, own key]. */
export const SETTING_PAIRS = Object.freeze([
  ['playerAccessEnabled', 'playerAccessEnabled'],
  ['purseVoteRequired', 'purseVoteRequired'],
  ['exchangeFeePercent', 'exchangeFeePercent'],
  ['electrumEnabled', 'electrumEnabled'],
  // Players could see the stash and the purse together; the purse stays visible to exactly the people who saw it.
  ['stashEnabled', 'fundEnabled'],
  // The stash itself: its own on/off for players and its take-out vote, both kept as the GM left them.
  ['stashEnabled', 'stashEnabled'],
  ['stashVoteRequired', 'stashVoteRequired']
]);
/** The stash item vote: the purse vote follows it until the GM saved a purse vote of their own. */
export const STASH_VOTE_KEY = 'stashVoteRequired';
/**
 * Stash History entry kinds that belong to the purse: its own moves, coin exchanges, and the shop entries (and exchanges an older Bank service logged) paid from or into
 * it. (The stash's own item and gold-award entries stay in Utilities.)
 */
export const MOVED_LOG_KINDS = Object.freeze(['purse-deposit', 'purse-take', 'purse-adjust', 'purse-convert', 'coin-exchange', 'bank-exchange', 'shop-purchase', 'shop-sale']);
export const isMovedEntry = h => Boolean(h) && typeof h === 'object' && typeof h.id === 'string' && MOVED_LOG_KINDS.includes(h.kind);

/** The kinds the stash history holds (item moves and gold awards); everything else in the copied Utilities history is the purse's. */
export const STASH_LOG_KINDS = Object.freeze(['deposit', 'withdraw', 'delete', 'gold-award']);
export const isStashLogEntry = h => Boolean(h) && typeof h === 'object' && typeof h.id === 'string' && STASH_LOG_KINDS.includes(h.kind);

/**
 * Settings to write: [{key, value}]. `legacy(key)` and `own(key)` return {found, value} for what is SAVED (a registered default is not saved).
 * `refreshElectrum` (the one-time adoption while Utilities is active): while Utilities ran the electrum switch this module followed it
 * and its own copy may be stale, so Utilities' saved value wins once. `stashOff`: the GM had switched Utilities' stash feature off, so
 * the stash starts off for players here too.
 */
export function planSettings({legacy, own, refreshElectrum = false, stashOff = false}) {
  const writes = [];
  for (const [from, to] of SETTING_PAIRS) {
    const l = legacy(from);
    if (!l?.found || l.value === undefined || l.value === null) continue;
    const mine = own(to);
    if (refreshElectrum && to === 'electrumEnabled' && typeof l.value === 'boolean') { if (mine?.value !== l.value) writes.push({key: to, value: l.value}); continue; }
    if (mine?.found) continue;
    writes.push({key: to, value: l.value});
  }
  if (stashOff && !own('stashEnabled')?.found) {
    const i = writes.findIndex(w => w.key === 'stashEnabled');
    if (i >= 0) writes[i] = {key: 'stashEnabled', value: false}; else writes.push({key: 'stashEnabled', value: false});
  }
  // A purse vote the GM never saved followed the item vote. Keep that, as a saved value, so removing Utilities cannot flip it.
  if (!own('purseVoteRequired')?.found && !writes.some(w => w.key === 'purseVoteRequired')) {
    const stashVote = legacy(STASH_VOTE_KEY);
    if (stashVote?.found && typeof stashVote.value === 'boolean') writes.push({key: 'purseVoteRequired', value: stashVote.value ? 'on' : 'off'});
  }
  return writes;
}

/** The log entries to add: the moved kinds whose id this module's log does not have. Returns {log, skipped, nothing}. */
export function planLog({legacyLog = [], ownLog = []}) {
  const have = new Set((ownLog ?? []).filter(h => h && typeof h.id === 'string').map(h => h.id));
  const moved = (legacyLog ?? []).filter(isMovedEntry);
  const log = moved.filter(h => !have.has(h.id));
  return {log, skipped: moved.length - log.length, nothing: !log.length};
}
/** The stash history entries to add: the stash kinds whose id this module's stash history does not have. Returns {history, skipped, nothing}. */
export function planStashHistory({legacyLog = [], ownHistory = []}) {
  const have = new Set((ownHistory ?? []).filter(h => h && typeof h.id === 'string').map(h => h.id));
  const kept = (legacyLog ?? []).filter(isStashLogEntry);
  const history = kept.filter(h => !have.has(h.id));
  return {history, skipped: kept.length - history.length, nothing: !history.length};
}
export function importSummary(plan, settings = [], stash = {history: []}) {
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  return [[plan.log.length, 'log entry', 'log entries'], [stash.history.length, 'stash history entry', 'stash history entries'], [settings.length, 'setting', 'settings']].filter(([count]) => count > 0).map(([count, one, many]) => n(count, one, many)).join(', ') || 'nothing';
}
