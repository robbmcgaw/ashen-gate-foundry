/**
 * Pure rules for reading what the Party Fund saved while it was part of Ashen Gate | Utilities (up to 0.48.1). No Foundry globals:
 * the Foundry side (legacy-import.mjs) hands these the raw values it read and does the writing.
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
  ['stashEnabled', 'fundEnabled']
]);
/** The stash item vote: the purse vote follows it until the GM saved a purse vote of their own. */
export const STASH_VOTE_KEY = 'stashVoteRequired';
/**
 * Stash History entry kinds that belong to the purse: its own moves, coin exchanges, and the shop entries (and exchanges an older Bank service logged) paid from or into
 * it. (The stash's own item and gold-award entries stay in Utilities.)
 */
export const MOVED_LOG_KINDS = Object.freeze(['purse-deposit', 'purse-take', 'purse-adjust', 'purse-convert', 'coin-exchange', 'bank-exchange', 'shop-purchase', 'shop-sale']);
export const isMovedEntry = h => Boolean(h) && typeof h === 'object' && typeof h.id === 'string' && MOVED_LOG_KINDS.includes(h.kind);

/** Settings to write: [{key, value}]. `legacy(key)` and `own(key)` return {found, value} for what is SAVED (a registered default is not saved). */
export function planSettings({legacy, own}) {
  const writes = [];
  for (const [from, to] of SETTING_PAIRS) {
    const l = legacy(from);
    if (!l?.found || l.value === undefined || l.value === null) continue;
    if (own(to)?.found) continue;
    writes.push({key: to, value: l.value});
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
export function importSummary(plan, settings = []) {
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  return [[plan.log.length, 'log entry', 'log entries'], [settings.length, 'setting', 'settings']].filter(([count]) => count > 0).map(([count, one, many]) => n(count, one, many)).join(', ') || 'nothing';
}
