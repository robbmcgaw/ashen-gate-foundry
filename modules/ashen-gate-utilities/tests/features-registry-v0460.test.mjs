// 0.46.0 The Features registry (pure logic). Mocked Foundry: logic, not the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FEATURE_DEFS, FEATURE_IDS, RETIRED_FEATURE_IDS, FEATURE_NEW_DEFAULT, FEATURES_CONTRACT, cleanFeatureMap, featureEnabled, featureStates, applyFeaturePatch, createFeatureRegistry, isFeatureId} from '../scripts/features.mjs';

test('the registry lists the three features, every existing one defaulting to ON; Combat Rolls, the stash and item tooltips are not among them', () => {
  assert.deepEqual(FEATURE_IDS, ['groupRolls', 'rollTables', 'conditions']);
  assert.deepEqual([...RETIRED_FEATURE_IDS], ['stashFund', 'itemTips'], 'moved to Party Fund in 0.51.0');
  assert.ok(FEATURE_DEFS.every(d => d.default === true && d.label && d.description && !d.description.includes('\n')));
  assert.ok(!FEATURE_IDS.some(id => /combat/i.test(id)));
  assert.equal(FEATURES_CONTRACT, 'ag-utilities-features/1');
  assert.equal(FEATURE_NEW_DEFAULT, false, 'a feature added later defaults to OFF');
});
test('with no saved setting every feature is ON (defaults)', () => {
  for (const raw of [undefined, null, {}, [], 'x', 5]) for (const id of FEATURE_IDS) assert.equal(featureEnabled(raw, id), true);
  assert.ok(featureStates(undefined).every(f => f.enabled && !f.saved));
});
test('a missing key means the default; an explicit value wins; non-boolean values read as missing', () => {
  const raw = {conditions: false, rollTables: 'no', groupRolls: 0};
  assert.equal(featureEnabled(raw, 'conditions'), false);
  assert.equal(featureEnabled(raw, 'rollTables'), true);
  assert.equal(featureEnabled(raw, 'groupRolls'), true);
  assert.equal(featureEnabled({stashFund: false}, 'stashFund'), false, 'a retired id is no feature, so it is never on');
});
test('unknown keys are ignored and unknown ids are never on', () => {
  assert.deepEqual(cleanFeatureMap({conditions: false, nope: true, combatRolls: true}), {conditions: false});
  assert.equal(featureEnabled({nope: true}, 'nope'), false);
  assert.equal(isFeatureId('nope'), false);
  assert.deepEqual(applyFeaturePatch({a: 1}, {nope: true, rollTables: false}), {rollTables: false});
});
test('a retired switch the GM had saved survives a save: Party Fund reads stashFund once when it adopts the stash', () => {
  assert.deepEqual(applyFeaturePatch({stashFund: false, itemTips: false, bogus: true, conditions: false}, {rollTables: false}), {conditions: false, rollTables: false, stashFund: false, itemTips: false});
  assert.deepEqual(applyFeaturePatch({stashFund: 'no'}, {}), {}, 'only real booleans');
  assert.deepEqual(cleanFeatureMap({stashFund: false, conditions: false}), {conditions: false}, 'the live map has no retired ids');
});
test('a patch changes only the named features, rejects non-booleans, never mutates', () => {
  const raw = Object.freeze({rollTables: false});
  assert.deepEqual(applyFeaturePatch(raw, {conditions: false}), {rollTables: false, conditions: false});
  assert.throws(() => applyFeaturePatch(raw, {conditions: 'off'}), /true or false/);
  assert.throws(() => applyFeaturePatch(raw, null), /object/);
  assert.deepEqual(raw, {rollTables: false});
});

function harness(saved) {
  const registered = new Map(); let nextId = 1; const store = {value: saved};
  const hooks = {on: (event, fn) => { const id = nextId++; registered.set(id, {event, fn}); return id; }, off: (event, id) => { registered.delete(id); }};
  const api = {version: '0'}; const tables = {gm: {}, poll: {}};
  const reg = createFeatureRegistry({getRaw: () => store.value, hooks, getApi: () => api, socketTables: tables});
  return {reg, hooks, registered, api, tables, store};
}
function bindAll(h, data) {
  const shared = () => 'shared';
  h.reg.bind('conditions', {install: c => { c.api('conditions', {x: 1}); c.hook('updateActor', () => data.log.push('u')); c.socket('gm', 'apply-status', () => 1); }});
  h.reg.bind('groupRolls', {install: c => { c.api('rolls', {}); c.hook('createChatMessage', () => {}); c.socket('poll', 'vote', shared); }});
  h.reg.bind('rollTables', {install: c => { c.api('tables', {}); c.hook('createJournalEntryPage', () => {}); c.socket('poll', 'vote', shared); }});
}
test('only enabled features install: no hooks, api group or socket handler for an OFF feature', () => {
  const h = harness({conditions: false}); bindAll(h, {log: []});
  assert.deepEqual(h.reg.installAll(), ['groupRolls', 'rollTables']);
  assert.equal(h.api.conditions, undefined); assert.ok(h.api.rolls && h.api.tables);
  assert.ok(![...h.registered.values()].some(r => r.event === 'updateActor'));
  assert.equal(h.tables.gm['apply-status'], undefined);
  assert.equal(h.reg.isInstalled('conditions'), false);
});
test('uninstall removes exactly what install added, and a socket handler two features share stays until both are gone', () => {
  const h = harness({}); bindAll(h, {log: []}); h.reg.installAll();
  assert.ok(h.api.conditions && h.tables.gm['apply-status'] && h.tables.poll.vote);
  assert.equal(h.reg.uninstall('conditions'), true);
  assert.equal(h.api.conditions, undefined); assert.equal(h.tables.gm['apply-status'], undefined);
  assert.ok(![...h.registered.values()].some(r => r.event === 'updateActor'));
  assert.equal(h.api.version, '0', 'unrelated api keys stay');
  h.reg.uninstall('groupRolls'); assert.ok(h.tables.poll.vote, 'rollTables still needs the shared handler');
  h.reg.uninstall('rollTables'); assert.equal(h.tables.poll.vote, undefined);
  assert.equal(h.reg.uninstall('conditions'), false);
});
test('installing twice does nothing; an install that throws is contained; a throwing reader means defaults', () => {
  const h = harness({}); let n = 0; h.reg.bind('conditions', {install: () => { n++; throw Error('boom'); }});
  const err = console.error; console.error = () => {};
  try { assert.equal(h.reg.install('conditions'), true); assert.equal(h.reg.install('conditions'), false); } finally { console.error = err; }
  assert.equal(n, 1);
  const reg = createFeatureRegistry({getRaw: () => { throw Error('no settings yet'); }, hooks: {on() {}, off() {}}});
  assert.equal(reg.isEnabled('conditions'), true);
  assert.throws(() => reg.bind('nope', {}), /Unknown feature/);
});
