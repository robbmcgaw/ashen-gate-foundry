// A stand-in for Ashen Gate | Party Fund's trade api (contract ag-party-fund-trade/1), backed by the test's own stash Actor.
// `pf.enabled` / `pf.vote` are the Party Fund's "on for players" and coin-vote switches; `pf.log` collects the entries Merchants writes.
export const PARTY_FUND_ID = 'ashen-gate-party-fund';
export function installPartyFund({modules, getStash, enabled = false, vote = false, present = true} = {}) {
  const pf = {enabled, vote, log: [], present};
  const api = {purse: {trade: {contract: 'ag-party-fund-trade/1', actor: () => getStash() ?? null, isEnabled: () => pf.enabled, isVoteRequired: () => pf.vote, queue: run => run(), log: async entry => { pf.log.push(structuredClone(entry)); return entry; }}}};
  Object.defineProperty(pf, 'active', {get: () => pf.present, set: v => { pf.present = v; }});
  modules.set(PARTY_FUND_ID, {id: PARTY_FUND_ID, get active() { return pf.present; }, api});
  return pf;
}
