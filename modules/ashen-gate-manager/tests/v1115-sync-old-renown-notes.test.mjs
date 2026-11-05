import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSyncSet, planSync, nameIndex} from '../scripts/sync.js';
import {RENOWN_OLD_NOTE} from '../scripts/specialist-handoff.js';

// An older Renown: it previews but does not offer update mode (no importOptions.modes with 'update').
const oldRenown = {
  previewFactionsImport: () => ({errors: [], rows: [
    {id: 'FACTION-QA-A', name: '[TEST] Guild A', kind: 'faction', action: 'skipped', reason: 'Already in this world.'},
    {id: 'FACTION-QA-C', name: '[TEST] Guild C', kind: 'faction', action: 'new', reason: ''}]}),
  importFactions: async () => ({})
};

test('planSync keeps going and reports the Renown-needs-an-update note when Renown cannot update existing records', () => {
  const files = [{filename: 'factions.json', kind: 'factions', label: 'Renown', payload: {schema_version: 'ag-renown-import/1', definitions: []}}];
  const set = buildSyncSet(files);
  const ctx = {includeDrafts: true, deleteUnscoped: false, overwriteEdited: false, retiredIds: new Set(), ledger: {}, buildFlag: () => ({}), externalIds: new Set(), sceneActorIds: new Set(), hotbarMacroIds: new Set(),
    isProtectedFolder: () => false, locationIds: null, routeIds: null, shopIds: null, specialistApi: () => oldRenown};
  const plan = planSync(set, {docs: [], characterCount: 0, unflaggedNames: nameIndex([])}, ctx);
  assert.ok(plan.notes.some(n => n.includes('factions.json') && n.includes(RENOWN_OLD_NOTE)), 'the note reaches the plan');
  assert.deepEqual(plan.rows.filter(r => r.external).map(r => r.id).sort(), ['FACTION-QA-A', 'FACTION-QA-C']);
});
