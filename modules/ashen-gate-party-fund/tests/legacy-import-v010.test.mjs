// 0.1.0 What the Party Fund saved inside Ashen Gate | Utilities is read safely and copied once, under the Party Fund's own id: the coin log
// (purse moves, exchanges, and the shop and bank entries paid from or into the purse) and the settings. Utilities' data is never changed,
// running again adds nothing and overwrites nothing, a player cannot run it, and the Party Fund waits while Utilities 0.48.x still runs it.
// The purse itself is the party stash's coins and needs no copy. Mocked Foundry globals: proves the logic, not the live world.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID, LEGACY_ID} from '../scripts/core.mjs';
import {planSettings, planLog, importSummary, isMovedEntry, MOVED_LOG_KINDS, SETTING_PAIRS} from '../scripts/legacy-core.mjs';

test('settings: copied only when Utilities saved a value and the Party Fund has none; an unsaved purse vote follows the saved item vote',() => {
  const legacy = k => ({playerAccessEnabled: {found: true, value: true}, stashEnabled: {found: true, value: true}, exchangeFeePercent: {found: true, value: 5}, electrumEnabled: {found: true, value: null}, stashVoteRequired: {found: true, value: false}})[k] ?? {found: false};
  const own = k => (k === 'exchangeFeePercent' ? {found: true, value: 0} : {found: false});
  assert.deepEqual(planSettings({legacy, own}), [{key: 'playerAccessEnabled', value: true}, {key: 'fundEnabled', value: true}, {key: 'purseVoteRequired', value: 'off'}]);
  assert.deepEqual(planSettings({legacy: k => k === 'purseVoteRequired' ? {found: true, value: 'on'} : {found: true, value: false}, own: () => ({found: false})}).filter(w => w.key === 'purseVoteRequired'), [{key: 'purseVoteRequired', value: 'on'}], 'a saved purse vote beats the item vote');
  assert.deepEqual(planSettings({legacy: () => ({found: false}), own: () => ({found: false})}), []);
  assert.deepEqual(SETTING_PAIRS.map(([a, b]) => `${a}>${b}`).sort(), ['electrumEnabled>electrumEnabled', 'exchangeFeePercent>exchangeFeePercent', 'playerAccessEnabled>playerAccessEnabled', 'purseVoteRequired>purseVoteRequired', 'stashEnabled>fundEnabled']);
});
test('the log: only the purse\'s own kinds move; the stash\'s item and gold entries stay in Utilities; matched by id',() => {
  assert.deepEqual([...MOVED_LOG_KINDS].sort(), ['bank-exchange', 'coin-exchange', 'purse-adjust', 'purse-convert', 'purse-deposit', 'purse-take', 'shop-purchase', 'shop-sale']);
  const legacyLog = [{id: 'a', kind: 'deposit'}, {id: 'b', kind: 'gold-award'}, {id: 'c', kind: 'purse-take'}, {id: 'd', kind: 'shop-sale'}, {id: 'e', kind: 'delete'}, {kind: 'purse-take'}, null];
  const plan = planLog({legacyLog, ownLog: [{id: 'd', kind: 'shop-sale'}]});
  assert.deepEqual(plan.log.map(h => h.id), ['c']); assert.equal(plan.skipped, 1); assert.equal(plan.nothing, false);
  assert.equal(planLog({legacyLog, ownLog: [{id: 'c'}, {id: 'd'}]}).nothing, true);
  assert.equal(isMovedEntry({id: 'x', kind: 'purse-adjust'}), true); assert.equal(isMovedEntry({kind: 'purse-adjust'}), false);
  assert.equal(importSummary({log: plan.log}, [{key: 'a'}, {key: 'b'}]), '1 log entry, 2 settings'); assert.equal(importSummary({log: []}, []), 'nothing');
});

const gm = {id: 'gm', isGM: true, active: true}, alice = {id: 'alice', isGM: false, active: true};
const stored = new Map(), registered = new Map(), settings = new Map(), modules = new Map();
globalThis.game = {user: gm, users: [gm, alice], modules,
  settings: {settings: {has: k => registered.has(k)}, storage: {get: () => ({getSetting: key => stored.has(key) ? {key, _source: {value: JSON.stringify(stored.get(key))}} : undefined})},
    register: (ns, k, o) => registered.set(`${ns}.${k}`, o), get: (ns, k) => settings.has(`${ns}.${k}`) ? settings.get(`${ns}.${k}`) : registered.get(`${ns}.${k}`)?.default, set: async (ns, k, v) => { settings.set(`${ns}.${k}`, v); stored.set(`${ns}.${k}`, v); }}};
for (const [k, d] of Object.entries({playerAccessEnabled: false, fundEnabled: false, purseVoteRequired: '', exchangeFeePercent: 0, electrumEnabled: false, fundLog: [], legacyImport: {}})) registered.set(`${ID}.${k}`, {default: d});
const imp = await import('../scripts/legacy-import.mjs');
const legacyLog = [{id: 'h1', kind: 'purse-deposit', realTime: 30}, {id: 'h2', kind: 'coin-exchange', realTime: 10}, {id: 'h3', kind: 'deposit', realTime: 20}, {id: 'h4', kind: 'shop-purchase', realTime: 40, payFrom: 'purse'}];
stored.set(`${LEGACY_ID}.stashHistory`, structuredClone(legacyLog)); stored.set(`${LEGACY_ID}.playerAccessEnabled`, true); stored.set(`${LEGACY_ID}.stashEnabled`, true);
stored.set(`${LEGACY_ID}.exchangeFeePercent`, 10); stored.set(`${LEGACY_ID}.stashVoteRequired`, false);
const legacySnapshot = () => JSON.stringify([...stored].filter(([k]) => k.startsWith(`${LEGACY_ID}.`)));

test('the preview reads only and names what would be copied',() => {
  const before = legacySnapshot(); const p = imp.previewLegacyImport();
  assert.equal(p.summary, '3 log entries, 4 settings'); assert.equal(p.nothing, false); assert.equal(legacySnapshot(), before); assert.equal(settings.size, 0);
  assert.equal(imp.hasLegacyData(), true);
});
test('only a GM can run it', async () => {
  game.user = alice; await assert.rejects(imp.runLegacyImport(), /GM only/); assert.equal(await imp.firstLegacyImport(), null); game.user = gm; assert.equal(settings.size, 0);
});
test('the copy: the log (oldest first) and the settings arrive under the Party Fund\'s id; Utilities\' data is untouched; the purse vote keeps following the item vote as a saved value',async () => {
  const before = legacySnapshot(); const r = await imp.runLegacyImport();
  assert.equal(r.summary, '3 log entries, 4 settings'); assert.equal(legacySnapshot(), before);
  assert.deepEqual(game.settings.get(ID, 'fundLog').map(h => h.id), ['h2', 'h1', 'h4'], 'sorted by time; the stash\'s own item entry stays in Utilities');
  assert.deepEqual([game.settings.get(ID, 'playerAccessEnabled'), game.settings.get(ID, 'fundEnabled'), game.settings.get(ID, 'exchangeFeePercent'), game.settings.get(ID, 'purseVoteRequired')], [true, true, 10, 'off']);
});
test('running again is a no-op, and a log entry or setting the Party Fund already has is never overwritten',async () => {
  await game.settings.set(ID, 'exchangeFeePercent', 25); stored.set(`${LEGACY_ID}.exchangeFeePercent`, 40);
  const log = structuredClone(game.settings.get(ID, 'fundLog')); log[0].undone = true; await game.settings.set(ID, 'fundLog', log);
  const r = await imp.runLegacyImport(); assert.equal(r.nothing, true);
  assert.equal(game.settings.get(ID, 'exchangeFeePercent'), 25); assert.equal(game.settings.get(ID, 'fundLog')[0].undone, true); assert.equal(game.settings.get(ID, 'fundLog').length, 3);
});
test('an entry Utilities writes later is copied by the next run; the first run happens once',async () => {
  stored.set(`${LEGACY_ID}.stashHistory`, [...legacyLog, {id: 'h5', kind: 'purse-take', realTime: 50}]);
  settings.delete(`${ID}.legacyImport`); stored.delete(`${ID}.legacyImport`);
  const first = await imp.firstLegacyImport(); assert.equal(first.summary, '1 log entry'); assert.equal(game.settings.get(ID, 'legacyImport').done, true);
  stored.set(`${LEGACY_ID}.stashHistory`, [...legacyLog, {id: 'h5', kind: 'purse-take', realTime: 50}, {id: 'h6', kind: 'purse-take', realTime: 60}]);
  assert.equal(await imp.firstLegacyImport(), null); assert.equal(game.settings.get(ID, 'fundLog').some(h => h.id === 'h6'), false);
});
test('the Party Fund waits while Utilities 0.48.x still runs it, and not when Stash and fund is off there or Utilities is gone',() => {
  modules.clear(); assert.equal(imp.legacyFundLive(), false, 'no Utilities');
  modules.set(LEGACY_ID, {active: true}); assert.equal(imp.legacyFundLive(), false, '0.49.0 registers no exchangeFeePercent');
  registered.set(`${LEGACY_ID}.exchangeFeePercent`, {}); assert.equal(imp.legacyFundLive(), true, '0.48.x registers it');
  stored.set(`${LEGACY_ID}.features`, {stashFund: false}); assert.equal(imp.legacyFundLive(), false);
  stored.set(`${LEGACY_ID}.features`, {shops: false}); assert.equal(imp.legacyFundLive(), true, 'only the stash and fund switch counts');
  modules.set(LEGACY_ID, {active: false}); assert.equal(imp.legacyFundLive(), false);
});
