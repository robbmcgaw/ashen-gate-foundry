// What Ashen Gate | Utilities saved for the purse and the stash is read safely and copied once, under the Party Fund's own id: the coin log
// (purse moves, exchanges, and the shop and bank entries paid from or into the purse), the stash history (0.3.0) and the settings. Utilities'
// data is never changed, running again adds nothing and overwrites nothing, a player cannot run it, and the Party Fund waits while Utilities
// 0.50.x or earlier still runs the stash. The purse and the stash are the stash character's coins and items and need no copy.
// Mocked Foundry globals: proves the logic, not the live world.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID, LEGACY_ID} from '../scripts/core.mjs';
import {planSettings, planLog, planStashHistory, importSummary, isMovedEntry, isStashLogEntry, MOVED_LOG_KINDS, STASH_LOG_KINDS, SETTING_PAIRS} from '../scripts/legacy-core.mjs';

test('settings: copied only when Utilities saved a value and the Party Fund has none; an unsaved purse vote follows the saved item vote',() => {
  const legacy = k => ({playerAccessEnabled: {found: true, value: true}, stashEnabled: {found: true, value: true}, exchangeFeePercent: {found: true, value: 5}, electrumEnabled: {found: true, value: null}, stashVoteRequired: {found: true, value: false}})[k] ?? {found: false};
  const own = k => (k === 'exchangeFeePercent' ? {found: true, value: 0} : {found: false});
  assert.deepEqual(planSettings({legacy, own}), [{key: 'playerAccessEnabled', value: true}, {key: 'fundEnabled', value: true}, {key: 'stashEnabled', value: true}, {key: 'stashVoteRequired', value: false}, {key: 'purseVoteRequired', value: 'off'}]);
  assert.deepEqual(planSettings({legacy: k => k === 'purseVoteRequired' ? {found: true, value: 'on'} : {found: true, value: false}, own: () => ({found: false})}).filter(w => w.key === 'purseVoteRequired'), [{key: 'purseVoteRequired', value: 'on'}], 'a saved purse vote beats the item vote');
  assert.deepEqual(planSettings({legacy: () => ({found: false}), own: () => ({found: false})}), []);
  assert.deepEqual(SETTING_PAIRS.map(([a, b]) => `${a}>${b}`).sort(), ['electrumEnabled>electrumEnabled', 'exchangeFeePercent>exchangeFeePercent', 'playerAccessEnabled>playerAccessEnabled', 'purseVoteRequired>purseVoteRequired', 'stashEnabled>fundEnabled', 'stashEnabled>stashEnabled', 'stashVoteRequired>stashVoteRequired']);
});
test('the log: only the purse\'s own kinds go to the fund log; the stash\'s item and gold entries go to the stash history; matched by id',() => {
  assert.deepEqual([...MOVED_LOG_KINDS].sort(), ['bank-exchange', 'coin-exchange', 'purse-adjust', 'purse-convert', 'purse-deposit', 'purse-take', 'shop-purchase', 'shop-sale']);
  const legacyLog = [{id: 'a', kind: 'deposit'}, {id: 'b', kind: 'gold-award'}, {id: 'c', kind: 'purse-take'}, {id: 'd', kind: 'shop-sale'}, {id: 'e', kind: 'delete'}, {kind: 'purse-take'}, null];
  const plan = planLog({legacyLog, ownLog: [{id: 'd', kind: 'shop-sale'}]});
  assert.deepEqual(plan.log.map(h => h.id), ['c']); assert.equal(plan.skipped, 1); assert.equal(plan.nothing, false);
  assert.equal(planLog({legacyLog, ownLog: [{id: 'c'}, {id: 'd'}]}).nothing, true);
  assert.equal(isMovedEntry({id: 'x', kind: 'purse-adjust'}), true); assert.equal(isMovedEntry({kind: 'purse-adjust'}), false);
  assert.equal(importSummary({log: plan.log}, [{key: 'a'}, {key: 'b'}]), '1 log entry, 2 settings'); assert.equal(importSummary({log: []}, []), 'nothing');
  assert.equal(importSummary({log: plan.log}, [{key: 'a'}], {history: [{}, {}]}), '1 log entry, 2 stash history entries, 1 setting');
  assert.deepEqual([...STASH_LOG_KINDS].sort(), ['delete', 'deposit', 'gold-award', 'withdraw']);
  const st = planStashHistory({legacyLog, ownHistory: [{id: 'b', kind: 'gold-award'}]});
  assert.deepEqual(st.history.map(h => h.id), ['a', 'e']); assert.equal(st.skipped, 1); assert.equal(st.nothing, false);
  assert.equal(planStashHistory({legacyLog, ownHistory: [{id: 'a'}, {id: 'b'}, {id: 'e'}]}).nothing, true);
  assert.equal(isStashLogEntry({id: 'x', kind: 'deposit'}), true); assert.equal(isStashLogEntry({id: 'x', kind: 'purse-take'}), false); assert.equal(isStashLogEntry({kind: 'deposit'}), false);
  // the two lists never overlap: an entry goes to exactly one of them
  assert.deepEqual(MOVED_LOG_KINDS.filter(k => STASH_LOG_KINDS.includes(k)), []);
});
test('electrum: Utilities\' saved value wins once at the adoption (the purse followed it); a stash feature switched off starts the stash off',() => {
  const legacy = k => ({electrumEnabled: {found: true, value: true}, stashEnabled: {found: true, value: true}})[k] ?? {found: false};
  const stale = k => (k === 'electrumEnabled' ? {found: true, value: false} : {found: false});
  assert.deepEqual(planSettings({legacy, own: stale}).filter(w => w.key === 'electrumEnabled'), [], 'a plain copy never overwrites');
  assert.deepEqual(planSettings({legacy, own: stale, refreshElectrum: true}).filter(w => w.key === 'electrumEnabled'), [{key: 'electrumEnabled', value: true}]);
  assert.deepEqual(planSettings({legacy, own: k => (k === 'electrumEnabled' ? {found: true, value: true} : {found: false}), refreshElectrum: true}).filter(w => w.key === 'electrumEnabled'), [], 'already equal: nothing to write');
  assert.deepEqual(planSettings({legacy, own: () => ({found: false}), stashOff: true}).filter(w => w.key === 'stashEnabled'), [{key: 'stashEnabled', value: false}]);
  assert.deepEqual(planSettings({legacy: () => ({found: false}), own: () => ({found: false}), stashOff: true}), [{key: 'stashEnabled', value: false}], 'off even when Utilities never saved the switch');
  assert.deepEqual(planSettings({legacy, own: k => (k === 'stashEnabled' ? {found: true, value: true} : {found: false}), stashOff: true}).filter(w => w.key === 'stashEnabled'), [], 'a stash switch the GM already saved here stays');
});

const gm = {id: 'gm', isGM: true, active: true}, alice = {id: 'alice', isGM: false, active: true};
const stored = new Map(), registered = new Map(), settings = new Map(), modules = new Map();
globalThis.game = {user: gm, users: [gm, alice], modules,
  settings: {settings: {has: k => registered.has(k)}, storage: {get: () => ({getSetting: key => stored.has(key) ? {key, _source: {value: JSON.stringify(stored.get(key))}} : undefined})},
    register: (ns, k, o) => registered.set(`${ns}.${k}`, o), get: (ns, k) => settings.has(`${ns}.${k}`) ? settings.get(`${ns}.${k}`) : registered.get(`${ns}.${k}`)?.default, set: async (ns, k, v) => { settings.set(`${ns}.${k}`, v); stored.set(`${ns}.${k}`, v); }}};
for (const [k, d] of Object.entries({playerAccessEnabled: false, fundEnabled: false, stashEnabled: false, stashVoteRequired: true, purseVoteRequired: '', exchangeFeePercent: 0, electrumEnabled: false, fundLog: [], stashHistory: [], legacyImport: {}, stashAdoption: {}})) registered.set(`${ID}.${k}`, {default: d});
const imp = await import('../scripts/legacy-import.mjs');
const legacyLog = [{id: 'h1', kind: 'purse-deposit', realTime: 30}, {id: 'h2', kind: 'coin-exchange', realTime: 10}, {id: 'h3', kind: 'deposit', realTime: 20}, {id: 'h4', kind: 'shop-purchase', realTime: 40, payFrom: 'purse'}];
stored.set(`${LEGACY_ID}.stashHistory`, structuredClone(legacyLog)); stored.set(`${LEGACY_ID}.playerAccessEnabled`, true); stored.set(`${LEGACY_ID}.stashEnabled`, true);
stored.set(`${LEGACY_ID}.exchangeFeePercent`, 10); stored.set(`${LEGACY_ID}.stashVoteRequired`, false);
const legacySnapshot = () => JSON.stringify([...stored].filter(([k]) => k.startsWith(`${LEGACY_ID}.`)));

test('the preview reads only and names what would be copied',() => {
  const before = legacySnapshot(); const p = imp.previewLegacyImport();
  assert.equal(p.summary, '3 log entries, 1 stash history entry, 6 settings'); assert.equal(p.nothing, false); assert.equal(legacySnapshot(), before); assert.equal(settings.size, 0);
  assert.equal(imp.hasLegacyData(), true);
});
test('only a GM can run it', async () => {
  game.user = alice; await assert.rejects(imp.runLegacyImport(), /GM only/); assert.equal(await imp.firstLegacyImport(), null); game.user = gm; assert.equal(settings.size, 0);
});
test('the copy: the log (oldest first) and the settings arrive under the Party Fund\'s id; Utilities\' data is untouched; the purse vote keeps following the item vote as a saved value',async () => {
  const before = legacySnapshot(); const r = await imp.runLegacyImport();
  assert.equal(r.summary, '3 log entries, 1 stash history entry, 6 settings'); assert.equal(legacySnapshot(), before);
  assert.deepEqual(game.settings.get(ID, 'fundLog').map(h => h.id), ['h2', 'h1', 'h4'], 'sorted by time; the stash\'s own item entry goes to the stash history');
  assert.deepEqual(game.settings.get(ID, 'stashHistory').map(h => h.id), ['h3']);
  assert.deepEqual([game.settings.get(ID, 'playerAccessEnabled'), game.settings.get(ID, 'fundEnabled'), game.settings.get(ID, 'stashEnabled'), game.settings.get(ID, 'stashVoteRequired'), game.settings.get(ID, 'exchangeFeePercent'), game.settings.get(ID, 'purseVoteRequired')], [true, true, true, false, 10, 'off']);
});
test('running again is a no-op, and a log entry or setting the Party Fund already has is never overwritten',async () => {
  await game.settings.set(ID, 'exchangeFeePercent', 25); stored.set(`${LEGACY_ID}.exchangeFeePercent`, 40);
  const log = structuredClone(game.settings.get(ID, 'fundLog')); log[0].undone = true; await game.settings.set(ID, 'fundLog', log);
  const r = await imp.runLegacyImport(); assert.equal(r.nothing, true);
  assert.equal(game.settings.get(ID, 'exchangeFeePercent'), 25); assert.equal(game.settings.get(ID, 'fundLog')[0].undone, true); assert.equal(game.settings.get(ID, 'fundLog').length, 3);
  assert.equal(game.settings.get(ID, 'stashHistory').length, 1, 'the stash history gained nothing');
});
test('an entry Utilities writes later is copied by the next run; the first run happens once',async () => {
  stored.set(`${LEGACY_ID}.stashHistory`, [...legacyLog, {id: 'h5', kind: 'purse-take', realTime: 50}]);
  settings.delete(`${ID}.stashAdoption`); stored.delete(`${ID}.stashAdoption`);
  const first = await imp.firstLegacyImport(); assert.equal(first.summary, '1 log entry'); assert.equal(game.settings.get(ID, 'stashAdoption').done, true); assert.equal(game.settings.get(ID, 'legacyImport').done, true);
  stored.set(`${LEGACY_ID}.stashHistory`, [...legacyLog, {id: 'h5', kind: 'purse-take', realTime: 50}, {id: 'h6', kind: 'purse-take', realTime: 60}]);
  assert.equal(await imp.firstLegacyImport(), null); assert.equal(game.settings.get(ID, 'fundLog').some(h => h.id === 'h6'), false);
});
test('the Party Fund waits while Utilities 0.50.x still runs the stash, and not when its Party stash feature is off there, it is the new Utilities, or Utilities is gone',() => {
  modules.clear(); assert.equal(imp.legacyFundLive(), false, 'no Utilities');
  modules.set(LEGACY_ID, {active: true}); assert.equal(imp.legacyFundLive(), false, 'the new Utilities registers no stashEnabled');
  registered.set(`${LEGACY_ID}.exchangeFeePercent`, {}); assert.equal(imp.legacyFundLive(), false, '0.48.x registered the fund but the stash switch is what counts now');
  registered.set(`${LEGACY_ID}.stashEnabled`, {}); assert.equal(imp.legacyFundLive(), true, '0.50.x registers it');
  stored.set(`${LEGACY_ID}.features`, {stashFund: false}); assert.equal(imp.legacyFundLive(), false);
  stored.set(`${LEGACY_ID}.features`, {shops: false}); assert.equal(imp.legacyFundLive(), true, 'only the stash switch counts');
  modules.set(LEGACY_ID, {active: false}); assert.equal(imp.legacyFundLive(), false);
  registered.delete(`${LEGACY_ID}.stashEnabled`); registered.delete(`${LEGACY_ID}.exchangeFeePercent`);
});
test('the first run is the adoption: an inactive Utilities leaves the electrum switch alone, an active one refreshes it once; a re-run never overwrites',async () => {
  modules.clear(); stored.set(`${LEGACY_ID}.electrumEnabled`, true); stored.delete(`${LEGACY_ID}.features`);
  await game.settings.set(ID, 'electrumEnabled', false);
  assert.equal(imp.previewLegacyImport(game, {first: true}).writes.some(w => w.key === 'electrumEnabled'), false, 'Utilities is not active: the Party Fund\'s own value stands');
  modules.set(LEGACY_ID, {active: true});
  assert.deepEqual(imp.previewLegacyImport(game, {first: true}).writes.filter(w => w.key === 'electrumEnabled'), [{key: 'electrumEnabled', value: true}], 'Utilities is active: its saved value was the effective one');
  assert.equal(imp.previewLegacyImport().writes.some(w => w.key === 'electrumEnabled'), false, 'a later run is a plain copy');
  settings.delete(`${ID}.stashAdoption`); stored.delete(`${ID}.stashAdoption`);
  await imp.firstLegacyImport(); assert.equal(game.settings.get(ID, 'electrumEnabled'), true);
  await game.settings.set(ID, 'electrumEnabled', false);
  assert.equal(await imp.firstLegacyImport(), null, 'once'); await imp.runLegacyImport(); assert.equal(game.settings.get(ID, 'electrumEnabled'), false, 'the GM\'s later choice is never overwritten');
});
test('a world that never had Utilities adopts nothing and throws nothing',async () => {
  for (const k of [...stored.keys()]) if (k.startsWith(`${LEGACY_ID}.`)) stored.delete(k);
  modules.clear(); assert.equal(imp.hasLegacyData(), false); assert.equal(imp.previewLegacyImport().nothing, true);
  settings.delete(`${ID}.stashAdoption`); const r = await imp.firstLegacyImport(); assert.equal(r.nothing, true);
});
