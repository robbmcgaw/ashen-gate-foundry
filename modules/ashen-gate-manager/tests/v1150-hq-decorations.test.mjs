/** 0.115.1: a Headquarters file may mix Facility and Decoration records (Headquarters 0.21.0+). Manager still only previews and forwards.
 * Logic only (mocked APIs, no Foundry runtime). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {detectSpecialistFile, specialistCount, planSpecialist, filterSpecialist, describeUnrecognized} from '../scripts/specialist-handoff.js';
import {moduleRecordLookup} from '../scripts/module-records.js';
import {buildImportReport} from '../scripts/import-result.js';

const fac = id => ({id, entity_type: 'Facility', name: id});
const dec = id => ({id, entity_type: 'Decoration', name: id});
const mixed = [fac('FAC-TEST-FORGE'), dec('FAC-DECOR-TEST-RUG')];

test('a list or records[] of Facility and Decoration records goes to Headquarters', () => {
  assert.equal(detectSpecialistFile(mixed), 'headquarters');
  assert.equal(detectSpecialistFile({records: mixed}), 'headquarters');
  assert.equal(detectSpecialistFile([dec('FAC-DECOR-TEST-RUG')]), 'headquarters');
  assert.equal(detectSpecialistFile([fac('FAC-TEST-FORGE')]), 'headquarters');
  assert.equal(specialistCount('headquarters', mixed), 2);
  assert.equal(detectSpecialistFile([fac('FAC-TEST-FORGE'), {id: 'LOC-X', entity_type: 'Location'}]), null, 'any other type still makes it not a Headquarters file');
  assert.equal(detectSpecialistFile({schema_version: 'ag-quest-source/0.1', records: mixed}), null, 'a schema_version is not expected on a Headquarters file');
  assert.equal(detectSpecialistFile([]), null);
});
test('preview rows keep the module\'s kind: Decoration rows say Decoration, facility rows say Facility', () => {
  const api = {previewFacilityImport: () => ({errors: [], rows: [
    {id: 'FAC-TEST-FORGE', name: 'Forge', kind: 'facility', action: 'new', reason: ''},
    {id: 'FAC-DECOR-TEST-RUG', name: 'Rug', kind: 'decoration', action: 'new', reason: ''},
    {id: 'FAC-DECOR-TEST-OLD', name: 'Old', kind: 'decoration', action: 'skip', reason: 'Already in the catalog; kept as is.'}]}), importFacilities() {}};
  const plan = planSpecialist('headquarters', mixed, api);
  assert.deepEqual(plan.rows.map(r => [r.id, r.kind, r.action]), [['FAC-TEST-FORGE', 'Facility', 'create'], ['FAC-DECOR-TEST-RUG', 'Decoration', 'create'], ['FAC-DECOR-TEST-OLD', 'Decoration', 'skipped']]);
  // an older Headquarters sends no kind: the row stays a Facility
  const old = planSpecialist('headquarters', mixed, {previewFacilityImport: () => ({errors: [], rows: [{id: 'FAC-TEST-FORGE', name: 'Forge', action: 'new', reason: ''}]}), importFacilities() {}});
  assert.equal(old.rows[0].kind, 'Facility');
  assert.deepEqual(filterSpecialist('headquarters', mixed, ['FAC-DECOR-TEST-RUG']).map(r => r.id), ['FAC-DECOR-TEST-RUG']);
});
test('a rejected look-alike file names both record types', () => {
  assert.match(describeUnrecognized({schema_version: 'x/1', records: mixed}), /Facility and Decoration records belong to Headquarters/);
  assert.match(describeUnrecognized([fac('A'), {entity_type: 'Item'}]), /Facility and Decoration records belong to Headquarters/);
});
test('a link to a decoration resolves through Headquarters\' own list', () => {
  const world = {modules: new Map([['ashen-gate-headquarters', {active: true, api: {getState: () => ({catalog: [{id: 'FAC-TEST-FORGE'}], decor_catalog: [{id: 'FAC-DECOR-TEST-RUG'}]})}}]])};
  const look = moduleRecordLookup(world);
  assert.equal(look('FAC-TEST-FORGE').exists, true);
  assert.equal(look('FAC-DECOR-TEST-RUG').exists, true);
  assert.equal(look('FAC-DECOR-TEST-NOPE').exists, false);
  const older = {modules: new Map([['ashen-gate-headquarters', {active: true, api: {getState: () => ({catalog: [{id: 'FAC-TEST-FORGE'}]})}}]])};
  assert.equal(moduleRecordLookup(older)('FAC-DECOR-TEST-RUG').exists, false, 'an older Headquarters has no decoration list');
});
test('the result panel points a created Decoration at Headquarters', () => {
  const src = readFileSync(new URL('../scripts/import-result.js', import.meta.url), 'utf8');
  assert.match(src, /Decoration: \{label: 'Headquarters'/);
  const report = buildImportReport({file: 'f.json', results: [{id: 'FAC-DECOR-TEST-RUG', kind: 'Decoration', action: 'create', status: 'ok'}]});
  assert.ok(JSON.stringify(report).includes('Headquarters'));
  const sync = readFileSync(new URL('../scripts/sync-apply.js', import.meta.url), 'utf8');
  assert.match(sync, /'Facility', 'Decoration', 'Faction'/);
});
