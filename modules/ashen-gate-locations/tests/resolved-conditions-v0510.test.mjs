/** 0.51.0: api.resolvedConditions(ref). Mocked Foundry, synthetic [TEST] data: proves logic and permissions, not the live window. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createApi} from '../scripts/api.mjs';
import {normalizeLocation, publishable, playerView} from '../scripts/model.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const rec = (id, name, state, extra = {}) => { const r = normalizeLocation({id, name, state, ...extra}); return {...r, published: state === 'hidden' ? null : publishable(r)}; };
const cond = (key, label) => ({key, label, text: `${label} text`, visible: true});
const ov = (o) => ({from: 'LOC-T-FOSS', conditionKey: 'fog', ...o});
const build = (extra = {}) => {
  const L = (id, parent, e = {}) => rec(id, `[TEST] ${id}`, 'revealed', {parentLocationId: parent, sections: {conditions: true}, ...e});
  return [
    L('LOC-T-FOSS', '', {isRegion: true, passConditions: true, conditions: [cond('fog', 'Fog'), cond('ash', 'Ashfall'), {key: 'secret', label: 'Secret', text: 'x', visible: false}], ...extra.region}),
    L('LOC-T-DIST', 'LOC-T-FOSS', {isRegion: true, passConditions: true, conditions: [cond('own', 'Own')], ...extra.mid}),
    L('LOC-T-QTR', 'LOC-T-DIST', extra.leaf),
    rec('LOC-T-HID', '[TEST] hid', 'hidden', {parentLocationId: 'LOC-T-FOSS', sections: {conditions: true}}),
    rec('LOC-T-UNID', '[TEST] unid', 'unidentified', {parentLocationId: 'LOC-T-FOSS', sections: {conditions: true}, conditions: [cond('u', 'U')]}),
    rec('LOC-T-ARCH', '[TEST] arch', 'revealed', {parentLocationId: 'LOC-T-FOSS', sections: {conditions: true}, archived: true})
  ];
};
const apis = locs => {
  const views = () => locs.filter(l => l.published && !l.archived).map(l => (l.state === 'revealed' ? playerView(l, locs) : l.state === 'unidentified' ? playerView(l, locs) : null)).filter(Boolean);
  const mk = (isGM, access = true) => createApi({version: MODULE_VERSION, isGM: () => isGM, playerAccessEnabled: () => access, readAll: () => structuredClone(locs), readViews: () => structuredClone(views())});
  return {gm: mk(true), player: mk(false), off: mk(false, false)};
};
const pairs = r => r.map(c => `${c.label}|${c.text}`);

test('GM and player get the same resolved [{label, text}]; GM by id or pin key', () => {
  const locs = build(); const {gm, player} = apis(locs);
  const expected = [['Fog|Fog text', 'Ashfall|Ashfall text', 'Own|Own text']][0];
  assert.deepEqual(pairs(gm.resolvedConditions('LOC-T-QTR')), expected);
  assert.deepEqual(pairs(gm.resolvedConditions(locs[2].pinKey)), expected);
  assert.deepEqual(pairs(player.resolvedConditions(locs[2].pinKey)), expected);
  assert.deepEqual(player.resolvedConditions('LOC-T-QTR'), gm.resolvedConditions('LOC-T-QTR'));
  assert.deepEqual(player.resolvedConditions(locs[2].pinKey), player.getLocation(locs[2].pinKey).conditions);
});
test('no override, key, source or disabled fields; invisible entries never appear', () => {
  const locs = build({mid: {conditionOverrides: [ov({disabled: true})]}}); const {gm} = apis(locs);
  for (const c of gm.resolvedConditions('LOC-T-QTR')) assert.deepEqual(Object.keys(c).sort(), ['label', 'text']);
  assert.doesNotMatch(JSON.stringify(gm.resolvedConditions('LOC-T-QTR')), /Secret|LOC-T|fog|disabled|by/);
});
test('cascade: off above removes it below; rewrite follows nearest; reenable restores; rewrite alone never re-enables', () => {
  let a = apis(build({mid: {conditionOverrides: [ov({disabled: true})]}}));
  assert.deepEqual(pairs(a.gm.resolvedConditions('LOC-T-QTR')), ['Ashfall|Ashfall text', 'Own|Own text']);
  assert.deepEqual(pairs(a.player.resolvedConditions(build()[2].pinKey ? 'LOC-T-QTR' : '')), pairs(a.gm.resolvedConditions('LOC-T-QTR')));
  a = apis(build({mid: {conditionOverrides: [ov({disabled: true})]}, leaf: {conditionOverrides: [ov({reenable: true})]}}));
  assert.deepEqual(pairs(a.gm.resolvedConditions('LOC-T-QTR')), ['Fog|Fog text', 'Ashfall|Ashfall text', 'Own|Own text']);
  assert.deepEqual(pairs(a.gm.resolvedConditions('LOC-T-DIST')), ['Ashfall|Ashfall text', 'Own|Own text']);
  a = apis(build({mid: {conditionOverrides: [ov({label: 'Mist'})]}, leaf: {conditionOverrides: [ov({text: 'Thin here'})]}}));
  assert.deepEqual(pairs(a.gm.resolvedConditions('LOC-T-QTR')).slice(0, 1), ['Mist|Thin here']);
  a = apis(build({mid: {conditionOverrides: [ov({disabled: true})]}, leaf: {conditionOverrides: [ov({label: 'Mist'})]}}));
  assert.ok(!pairs(a.gm.resolvedConditions('LOC-T-QTR')).some(s => s.startsWith('Mist') || s.startsWith('Fog')));
});
test('section player-visibility flag off => []', () => {
  const {gm, player} = apis(build({leaf: {sections: {conditions: false}}}));
  assert.deepEqual(gm.resolvedConditions('LOC-T-QTR'), []);
  assert.deepEqual(player.resolvedConditions('LOC-T-QTR'), []);
});
test('hidden, unidentified, archived, unknown and empty refs give [] for GM and player alike', () => {
  const locs = build(); const {gm, player} = apis(locs);
  for (const ref of ['LOC-T-HID', 'LOC-T-UNID', 'LOC-T-ARCH', 'LOC-NOPE', '', undefined, locs[3].pinKey, locs[4].pinKey, locs[5].pinKey]) {
    assert.deepEqual(gm.resolvedConditions(ref), [], `gm ${ref}`);
    assert.deepEqual(player.resolvedConditions(ref), [], `player ${ref}`);
  }
});
test('Player Access off: a player is refused, the GM is not; returns copies', () => {
  const {gm, off} = apis(build());
  assert.throws(() => off.resolvedConditions('LOC-T-QTR'), /hidden from players/);
  const r = gm.resolvedConditions('LOC-T-QTR'); r[0].label = 'changed';
  assert.equal(gm.resolvedConditions('LOC-T-QTR')[0].label, 'Fog');
});
