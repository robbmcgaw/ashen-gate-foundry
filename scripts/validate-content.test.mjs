// scripts/validate-content.mjs: authored files go through the real module validators. Proves logic, not the live Foundry UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkContent, validateTargets, actorMultiattackErrors, saveEndsErrors, combatDataErrors, COMBAT_DATA_RULE_FATAL, combatFlagErrors, COMBAT_FLAGS_RULE_FATAL, SAVE_ENDS_RULE_FATAL, provenanceApprovalErrors, folderPathWarnings, MULTIATTACK_RULE_FATAL, PROVENANCE_RULE_FATAL } from './validate-content.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const playtest = path.join(root, 'test-fixtures/playtest');
const pack = records => ({manifest: {schema_version: 'ag-foundry-import/0.2', package_id: 'AG-TEST-CONTENT', version: '1.0.0'}, records});
const item = (over = {}) => ({id: 'ITEM-TEST-LANTERN', entity_type: 'Item', status: 'approved', version: '1.0.0',
  provenance: {sources: ['[TEST] synthetic']}, visibility: 'player', refs: [],
  foundry: {document_type: 'Item', folder_path: 'Ashen Gate/Test', data: {name: '[TEST] Lantern', type: 'loot'}}, ...over});
const location = node => ({id: 'LOC-TEST-FIELD', entity_type: 'Location', status: 'approved', version: '1.0.0',
  provenance: {sources: ['[TEST] synthetic']}, visibility: 'player', refs: [],
  location: {name: '[TEST] Field', threat: 'hot', state: 'revealed', resources: [node]}});
const node = (over = {}) => ({id: 'n1', label: '[TEST] Herbs', skill: 'Herbalism', tier: 2, dc: 12, materialId: 'MAT-TEST-HERB', ...over});

test('the committed playtest files are accepted, and their ZIP bundle imports Manager first', async () => {
  const {ok, lines} = await validateTargets([playtest]);
  assert.ok(ok, lines.join('\n'));
  assert.match(lines.at(-1), /ZIP of .*AG_Playtest_Pack_[\d.]+\.json \(Manager package, \d+\) -> .*Quest Log/);
});

test('a valid package passes; the documented common mistakes are rejected with the validator message', async () => {
  assert.deepEqual((await checkContent(pack([item()]))).errors, []);
  const cases = [
    [pack([item({provenance: {source: '[TEST] notes'}})]), 'provenance.sources: array of source identifiers required'],
    [pack([item({visibility: 'reveal-gated'})]), 'visibility: expected player/gm/reveal_gated'],
    [pack([item({refs: [{relation: 'x', target_id: 'MAT-TEST-A', mode: 'hard_requirement'}]})]), 'mode:required|optional'],
    [pack([item({foundry: {document_type: 'Item', folder_path: 'Test', data: {name: 'x', type: 'loot'}}})]), 'must begin with "Ashen Gate/"'],
    [pack([location(node({exotics: [{materialId: 'MAT-TEST-STAR', mode: 'random'}]}))]), 'exotics normalised differently'],
    [pack([location(node({tier: 9}))]), 'tier 9 was changed to 1'],
    [pack([item({id: 'REC-TEST-BREW', entity_type: 'Recipe', ingredients: ['2 herbs']})]), 'Ledger cannot craft it'],
    [{records: [item()]}, 'manifest: an object is required']
  ];
  for (const [data, message] of cases) {
    const {errors} = await checkContent(data);
    assert.ok(errors.some(e => e.includes(message)), `expected "${message}", got ${JSON.stringify(errors)}`);
  }
});

test('activity recipes (Ledger 0.28.0) need no ingredients or result item; craft recipes still do', async () => {
  const recipe = over => item({id: 'REC-TEST-BALLAD', entity_type: 'Recipe', ...over});
  for (const over of [{kind: 'activity', ingredients: []}, {kind: 'activity'}, {kind: 'Activity', ingredients: [], result_item_id: undefined}]) {
    const {errors} = await checkContent(pack([recipe(over)]));
    assert.ok(!errors.some(e => e.includes('Ledger cannot craft it')), `${JSON.stringify(over)}: ${JSON.stringify(errors)}`);
  }
  // Regression: a craft recipe (no kind, or kind "craft") without a structured ingredient list is still rejected.
  for (const over of [{ingredients: []}, {}, {kind: 'craft', ingredients: []}, {kind: 'craft', ingredients: ['2 herbs']}]) {
    const {errors} = await checkContent(pack([recipe(over)]));
    assert.ok(errors.some(e => e.includes('REC-TEST-BALLAD: Ledger cannot craft it')), `${JSON.stringify(over)}: ${JSON.stringify(errors)}`);
  }
  const ok = await checkContent(pack([recipe({ingredients: [{material_id: 'MAT-TEST-HERB', quantity: 2}]})]));
  assert.ok(!ok.errors.some(e => e.includes('Ledger cannot craft it')), JSON.stringify(ok.errors));
});

test('effect notes (Ledger 0.29.0) on activities are accepted; malformed ones are notes, not errors', async () => {
  const recipe = over => item({id: 'REC-TEST-BALLAD', entity_type: 'Recipe', kind: 'activity', ...over});
  const check = async over => checkContent(pack([recipe(over)]));
  const noteOf = r => r.notes.filter(n => /effect_?note/i.test(n)).join(' | ');
  for (const over of [{effect_note: '[TEST] A small boon'}, {effectNote: '[TEST] A small boon'}, {effect_note: 'x'.repeat(400)}, {effect_note: `  ${'x'.repeat(400)}  `}]) {
    const r = await check(over);
    assert.deepEqual(r.errors, [], JSON.stringify(over));
    assert.equal(noteOf(r), '', JSON.stringify(over));
  }
  const tooLong = await check({effect_note: 'x'.repeat(401)});
  assert.deepEqual(tooLong.errors, []);
  assert.match(noteOf(tooLong), /REC-TEST-BALLAD: effect_note is over 400 characters/);
  const wrongType = await check({effectNote: 42});
  assert.deepEqual(wrongType.errors, []);
  assert.match(noteOf(wrongType), /REC-TEST-BALLAD: effectNote must be text/);
  const craft = await checkContent(pack([recipe({kind: undefined, ingredients: [{material_id: 'MAT-TEST-HERB', quantity: 2}], effect_note: '[TEST] A boon'})]));
  assert.deepEqual(craft.errors, []);
  assert.match(noteOf(craft), /REC-TEST-BALLAD: effect_note is only shown on activity recipes/);
  // Regression: craft recipes and activities without a note get exactly what they got before.
  const plainCraft = await checkContent(pack([recipe({kind: undefined, ingredients: [{material_id: 'MAT-TEST-HERB', quantity: 2}]})]));
  const plainActivity = await check({});
  assert.deepEqual([plainCraft.errors, noteOf(plainCraft), plainActivity.errors, noteOf(plainActivity)], [[], '', [], '']);
});

test('structured effect (Ledger 0.47.0): the documented shape passes; every other shape is an error', async () => {
  const fx = over => ({family: 'inspire', check: "Charisma (Performance) against the GM's DC", success: ['Allies gain a small boon'], lasts: '1 hour', limit: 'Once per Long Rest', earn: 'The tips cover a Poor lifestyle for the day.', ...over});
  const recipe = (effect, over = {}) => item({id: 'REC-TEST-BALLAD', entity_type: 'Recipe', kind: 'activity', effect_note: '[TEST] note', ...over, effect});
  const errs = async (effect, over) => (await checkContent(pack([recipe(effect, over)]))).errors.filter(e => e.includes('effect'));
  for (const ok of [fx(), {check: 'c', success: ['a']}, fx({family: 'win_over'}), fx({success: ['a', 'b', 'c', 'd']}), fx({check: 'x'.repeat(200), lasts: 'x'.repeat(80), limit: 'x'.repeat(80), earn: 'x'.repeat(200), success: ['x'.repeat(240)]})])
    assert.deepEqual(await errs(ok), [], JSON.stringify(ok));
  for (const fam of ['inspire', 'win_over', 'deceive', 'soothe', 'unsettle']) assert.deepEqual(await errs(fx({family: fam})), [], fam);
  const bad = [
    [fx({family: 'charm'}), 'effect.family "charm" must be one of'],
    [fx({extra: 'x'}), 'effect.extra is not read'],
    [fx({check: ''}), 'effect.check must be non-empty text'],
    [{success: ['a']}, 'effect.check must be non-empty text'],
    [fx({check: 'x'.repeat(201)}), 'effect.check is 201 characters; the limit is 200'],
    [fx({success: []}), 'effect.success must be a list of 1 to 4'],
    [fx({success: ['a', 'b', 'c', 'd', 'e']}), 'effect.success must be a list of 1 to 4'],
    [fx({success: 'one string'}), 'effect.success must be a list of 1 to 4'],
    [fx({success: ['ok', '  ']}), 'effect.success[1] must be non-empty text'],
    [fx({success: ['x'.repeat(241)]}), 'effect.success[0] is 241 characters; the limit is 240'],
    [fx({lasts: 'x'.repeat(81)}), 'effect.lasts is 81 characters; the limit is 80'],
    [fx({limit: 7}), 'effect.limit must be non-empty text'],
    [fx({earn: 'x'.repeat(201)}), 'effect.earn is 201 characters; the limit is 200'],
    [fx({check: 'Roll <b>hard</b>'}), 'effect.check must be plain text'],
    ['text', 'effect must be an object'],
    [[], 'effect must be an object']
  ];
  for (const [effect, message] of bad) {
    const e = await errs(effect);
    assert.ok(e.some(x => x.includes(`REC-TEST-BALLAD: ${message}`)), `expected "${message}", got ${JSON.stringify(e)}`);
  }
  // Activity only: a craft recipe (even with ingredients) may not carry one; effect_note alone is unchanged.
  const craft = await errs(fx(), {kind: undefined, ingredients: [{material_id: 'MAT-TEST-HERB', quantity: 2}]});
  assert.ok(craft.some(e => e.includes('effect is only allowed on activity recipes')), JSON.stringify(craft));
  assert.deepEqual((await checkContent(pack([recipe(undefined)]))).errors.filter(e => e.includes('effect')), [], 'no effect key: nothing to say');
});

test('recipe labels (Ledger 0.29.0) on professions are accepted; malformed ones are notes, not errors', async () => {
  const prof = over => item({id: 'PROF-TEST-ALCHEMY', entity_type: 'Profession', name: '[TEST] Alchemy', ...over});
  const check = async over => checkContent(pack([prof(over)]));
  const noteOf = r => r.notes.filter(n => /recipeLabel/.test(n)).join(' | ');
  const plain = await check({});
  for (const over of [{recipeLabel: 'Formula', recipeLabelPlural: 'Formulas'}, {recipeLabel: 'x'.repeat(30)}, {recipeLabelPlural: ' Formulas '}]) {
    const r = await check(over);
    assert.deepEqual(r.errors, [], JSON.stringify(over));
    assert.deepEqual(r.notes, plain.notes, JSON.stringify(over));
  }
  const tooLong = await check({recipeLabel: 'x'.repeat(31)});
  assert.deepEqual(tooLong.errors, []);
  assert.match(noteOf(tooLong), /PROF-TEST-ALCHEMY: recipeLabel must be text of 1-30 characters/);
  const bad = await check({recipeLabel: '   ', recipeLabelPlural: 5});
  assert.deepEqual(bad.errors, []);
  assert.match(noteOf(bad), /recipeLabel must be text.*recipeLabelPlural must be text/);
  // Regression: a plain profession gets no recipe-label note and no errors.
  assert.deepEqual([plain.errors, noteOf(plain)], [[], '']);
});

test('the exotic and gathering fields Locations keeps are accepted unchanged', async () => {
  const exotics = [{materialId: 'MAT-TEST-STAR', mode: 'designated', chance: 15, condition: 'rare'}, {materialId: 'MAT-TEST-MOON', mode: 'discovery'}];
  assert.deepEqual((await checkContent(pack([location(node({exotics, quantity: 2, rareMaterialId: 'MAT-TEST-RARE', rareQuantity: 1}))]))).errors, []);
});

test('files in an "invalid" folder must be rejected, with the error they name', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-content-'));
  try {
    fs.mkdirSync(path.join(dir, 'invalid'));
    const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
    write('invalid/bad.json', {_expect_error: 'provenance.sources', ...pack([item({provenance: {source: 'x'}})])});
    assert.ok((await validateTargets([dir])).ok);
    write('invalid/wrong-reason.json', {_expect_error: 'some other message', ...pack([item({provenance: {source: 'x'}})])});
    write('invalid/actually-fine.json', pack([item()]));
    const {ok, lines} = await validateTargets([dir]);
    assert.equal(ok, false);
    assert.equal(lines.filter(l => l.startsWith('FAIL')).length, 2, lines.join('\n'));
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('moods files are checked with the Scenes import preview', async () => {
  const file = presets => ({format: 'ashen-gate.scene-moods', formatVersion: 1, presets});
  const good = file([{id: 'test-fog', label: '[TEST] Fog', kind: 'layer', set: {weather: 'fog'}}, {id: 'test-dusk', label: '[TEST] Dusk', set: {'environment.darknessLevel': 0.5}, transitionMs: 3000}]);
  assert.deepEqual((await checkContent(good, 'x.scene-moods.json')).errors, []);
  assert.match((await checkContent([good.presets[0]], 'x.scene-moods.json')).errors[0], /not an Ashen Gate moods file/);
  const bad = await checkContent(file([{id: 'Test Fog', label: '', set: {'environment.darknessLevel': 2, 'lighting.colour': 'red'}}, {id: 'test-ash', label: '[TEST] Ash', kind: 'layer', set: {weather: 'ashfall'}}]), 'x.scene-moods.json');
  assert.match(bad.errors.join(' | '), /Id must be.*Label is required.*Darkness must be a number from 0 to 1.*lighting.colour is not a supported mood field.*weather "ashfall" is not a core weather id/);
});

test('Route records are reported as skipped (Locations 0.20.0 retired routes); the locations in the file still check', async () => {
  const route = {id: 'RTE-TEST-FIELD-MILL', entity_type: 'Route', status: 'approved', version: '1.0.0', provenance: {sources: ['[TEST] synthetic']},
    visibility: 'gm', refs: [], name: '[TEST] Road', route: {from_location_id: 'LOC-TEST-FIELD', to_location_id: 'LOC-TEST-MILL', distance_km: 12}};
  const r = await checkContent(pack([location(node()), route]), 'routes.json');
  assert.deepEqual(r.errors, ['RTE-TEST-FIELD-MILL: Locations skips it: Routes are retired; make a location with type Route instead.']);
});

test('NPC Codex fields: what the Codex would drop or turn into other text is reported', async () => {
  const npc = over => ({id: 'NPC-TEST-CLERK', entity_type: 'NPC', status: 'approved', version: '1.0.0', provenance: {sources: ['[TEST] synthetic']},
    visibility: 'gm', refs: [], name: '[TEST] Clerk', role: '[TEST] Clerk', gm_notes: ['[TEST] note'],
    codex: {links: ['LOC-TEST-FIELD', 'QUEST-TEST-ONE', 'DEITY-TEST-SUN'], default_reveal: {discovery: 'hidden', fields: {role: 'party'}}},
    foundry: {document_type: 'Actor', data: {name: '[TEST] Clerk', type: 'npc'}}, ...over});
  assert.deepEqual((await checkContent(pack([npc()]))).errors, []);
  const bad = await checkContent(pack([npc({wants: ['a', 'b'], codex: {links: ['ITEM-TEST-X'], default_reveal: {discovery: 'everyone', fields: {portrayal: 'party'}}}})]));
  assert.match(bad.errors.join(' | '), /wants must be text.*codex.links "ITEM-TEST-X" is not a linkable id \(LOC, FAC, FACTION, RENOWN, DEITY, .*discovery "everyone" must be "hidden" or "party".*fields.portrayal is not revealable/);
  assert.match((await checkContent(pack([item({codex: {links: []}})]))).notes.join(' '), /codex is only read on entity_type NPC/);
});

test('crosswalk baseline files go through the Ledger parser; unknown names are reported', async () => {
  const good = {professions: {fishing: {qualifySkills: ['Survival'], items: ['Fishing Tackle']}, herbalism: {qualifyTools: ['Herbalism Kit'], advantageTools: ['herb']}}};
  const ok = await checkContent(good, 'x.crosswalk.json');
  assert.equal(ok.kind, 'crosswalk');
  assert.deepEqual(ok.errors, []);
  assert.deepEqual((await checkContent({professions: []}, 'x.crosswalk.json')).errors, ['The file needs a "professions" object.']);
  const bad = await checkContent({professions: {Skinning: {qualifySkills: ['sur']}, 'Hunting/Skinning': {}, herbalism: {qualifyTools: ['[TEST] Press'], items: ['']}, Dancing: {}}}, 'x.crosswalk.json');
  assert.match(bad.errors.join(' | '), /listed twice.*"Dancing" is not one of the Ledger's professions.*"\[TEST\] Press" matches no dnd5e tool.*empty or over 200 characters/);
});

test('gathering node files (Ledger 0.25.0) go through the Ledger parser, by name or schema, and stay out of the ZIP', async () => {
  const nodeFile = (nodes) => ({schema: 'ag-gathering-nodes/1', nodes});
  const reeds = (over = {}) => ({id: 'NODE-TEST-REEDS', name: '[TEST] Reeds', activity: 'herbalism', tier: {min: 1, max: 2},
    materials: {common: [{materialId: 'MAT-TEST-HERB', quantity: 2}], rare: [], exotic: [{materialId: 'MAT-TEST-STAR', mode: 'designated', chance: 5, condition: 'rare'}]}, ...over});
  const ok = await checkContent(nodeFile([reeds()]), 'x.gathering-nodes.json');
  assert.equal(ok.kind, 'gathering-nodes');
  assert.deepEqual(ok.errors, []);
  assert.match(ok.notes.join(' '), /Materials not defined in this folder.*MAT-TEST-HERB, MAT-TEST-STAR.*Gathering Nodes > Import nodes/);
  assert.deepEqual((await checkContent(nodeFile([reeds()]), 'x.gathering-nodes.json', {knownIds: new Set(['MAT-TEST-HERB', 'MAT-TEST-STAR'])})).notes,
    ['Imported in Profession Ledger > Gathering Nodes > Import nodes (not through Manager Import).']);
  assert.equal((await checkContent(nodeFile([reeds({activity: 'Skinning & Harvesting'})]), 'any-name.json')).kind, 'gathering-nodes', 'recognised by its schema');
  const bad = await checkContent(nodeFile([reeds({id: 'reeds'}), reeds({activity: 'dancing', tier: {min: 3, max: 1}}), reeds({name: '[TEST] Twice',
    materials: {common: [{materialId: 'MAT-TEST-A', chance: 50}, {materialId: 'MAT-TEST-B', chance: 40}]}})]), 'x.gathering-nodes.json');
  assert.match(bad.errors.join(' | '), /permanent id.*activity "dancing".*tier min 3 is above max 1.*add up to 90, not 100.*used twice in this file/);
  assert.deepEqual((await checkContent({schema: 'ag-gathering-nodes/1'}, 'x.gathering-nodes.json')).errors, ['The file needs a "nodes" list.']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-content-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify(pack([item()])));
    fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify(pack([item({id: 'ITEM-TEST-ROPE'})])));
    fs.writeFileSync(path.join(dir, 'c.gathering-nodes.json'), JSON.stringify(nodeFile([reeds()])));
    const {ok: good, lines} = await validateTargets([dir]);
    assert.ok(good, lines.join('\n'));
    assert.doesNotMatch(lines.at(-1), /gathering-nodes/);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('NPC Codex export files are checked with the restore planner and kept out of the ZIP', async () => {
  const file = {schema_version: 'ag-npc-codex-export/0.1', visibility: 'gm', definitions: [], reveals: {'NPC-TEST-CLERK': {discovery: {party: true, actors: []}}}};
  assert.deepEqual((await checkContent(file, 'x.npc-codex.json')).errors, []);
  assert.deepEqual((await checkContent({...file, schema_version: 'x', reveals: []}, 'x.npc-codex.json')).errors,
    ['schema_version must be ag-npc-codex-export/0.1.', 'reveals must be an object keyed by NPC id.']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-content-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify(pack([item()])));
    fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify(pack([item({id: 'ITEM-TEST-ROPE'})])));
    fs.writeFileSync(path.join(dir, 'c.npc-codex.json'), JSON.stringify(file));
    fs.writeFileSync(path.join(dir, 'd.crosswalk.json'), JSON.stringify({professions: {mining: {}}}));
    const {ok, lines} = await validateTargets([dir]);
    assert.ok(ok, lines.join('\n'));
    assert.match(lines.at(-1), /ZIP of .*a\.json .*-> b\.json/);
    assert.doesNotMatch(lines.at(-1), /npc-codex|crosswalk/);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('Companion slot flag (Manager 0.60.15): valid passes, bad or mismatched slot is a note and not an error', async () => {
  const gear = companion => item({id: 'ITEM-MOUNT-TEST-SADDLE', foundry: {document_type: 'Item', folder_path: 'Ashen Gate/Test',
    data: {name: '[TEST] Saddle', type: 'equipment', flags: {'ashen-gate-character-hub': {companion}}}}});
  assert.deepEqual(await checkContent(pack([gear({role: 'mount-gear', slot: 'saddle'})])), {kind: 'manager', errors: [], notes: []});
  const bad = await checkContent(pack([gear({role: 'mount-gear', slot: 'head'})]));
  assert.deepEqual(bad.errors, []);
  assert.match(bad.notes.join(' '), /companion\.slot not imported: slot head goes only with companion\.role pet-clothing/);
  assert.match((await checkContent(pack([gear({role: 'mount-gear', slot: 'crown'})]))).notes.join(' '), /"crown" is not a slot/);
});

test('Item effects (Manager 0.37.0): valid effects pass, bad ones fail with the validator message, dropped flags are notes', async () => {
  const effect = (over = {}) => ({eff_id: 'walk', name: '[TEST] Walk speed', transfer: false, changes: [{key: 'system.attributes.movement.speeds.walk', mode: 'add', value: 10}], ...over});
  const gear = (effects, flags) => item({id: 'ITEM-MOUNT-TEST-SADDLE', foundry: {document_type: 'Item', folder_path: 'Ashen Gate/Test',
    data: {name: '[TEST] Saddle', type: 'equipment', effects, ...(flags ? {flags} : {})}}});
  assert.deepEqual(await checkContent(pack([gear([effect()], {'ashen-gate-character-hub': {companion: {role: 'mount-gear'}}})])), {kind: 'manager', errors: [], notes: []});
  for (const [effects, message] of [
    [[effect({changes: [{key: 'system.attributes.ac.bonus', mode: 'plus', value: 1}]})], 'is not a mode'],
    [[effect({changes: [{key: '', mode: 'add', value: 1}]})], 'key is required'],
    [[effect({changes: [{key: 'macro.execute', mode: 'custom', value: 'x'}]})], 'may not run macros'],
    [[effect({changes: [{key: 'system.attributes.ac.bonus', mode: 2, value: [1]}]})], 'must be a string or a number'],
    [[effect({eff_id: ''})], 'eff_id is required'],
    [[effect({transfer: 'no'})], 'transfer is required']
  ]) {
    const {errors} = await checkContent(pack([gear(effects)]));
    assert.ok(errors.some(e => e.includes(message)), `expected "${message}", got ${JSON.stringify(errors)}`);
  }
  const {errors, notes} = await checkContent(pack([gear([effect({transfer: true})], {core: {statusId: 'dead'}})]));
  assert.deepEqual(errors, []);
  assert.ok(notes.some(n => /flags not imported .*core\.statusId/.test(n)), JSON.stringify(notes));
  assert.ok(notes.some(n => /transfer on/.test(n)), JSON.stringify(notes));
});

test('Cinder examples: the package, tree and Strain config pass; the documented mistakes are rejected; import order Manager → trees → Strain', async () => {
  const {ok, lines} = await validateTargets([path.join(root, 'test-fixtures/cinder')]);
  assert.ok(ok, lines.join('\n'));
  assert.match(lines.at(-1), /AG_Test_Cinder_Pack\.json \(Manager package, 8\) -> AG_Test_Cinder_Tree\.json \(Skill Trees, 1\) -> AG_Test_Strain\.json \(Strain \(Cinders\), 1\)/);
  const power = JSON.parse(fs.readFileSync(path.join(root, 'test-fixtures/cinder/AG_Test_Cinder_Pack.json'), 'utf8')).records.find(r => r.id === 'POWER-TEST-SPARK');
  const alone = await checkContent(pack([power]));
  assert.deepEqual(alone.errors, []);
  assert.ok(alone.notes.some(n => n.includes('POWER-TEST-REACH is not in this file')), 'a reference outside the file is a note');
  // Cinders 0.10.0: a Cinder's bearer items outside the file are a note; in the file they must be the right signature kind.
  const records = JSON.parse(fs.readFileSync(path.join(root, 'test-fixtures/cinder/AG_Test_Cinder_Pack.json'), 'utf8')).records;
  const ember = records.find(r => r.id === 'MUT-TEST-EMBER');
  const lone = await checkContent(pack([ember]));
  assert.deepEqual(lone.errors, []);
  assert.ok(lone.notes.some(n => n.includes('bearer_items.active POWER-TEST-FLARE is not in this file')), lone.notes.join('\n'));
  assert.ok(lone.notes.some(n => n.includes('bearer_items.passive POWER-TEST-WARD is not in this file')), lone.notes.join('\n'));
  const swapped = await checkContent(pack([{...ember, cinder: {...ember.cinder, bearer_items: {active: 'POWER-TEST-SPARK'}}}, records.find(r => r.id === 'POWER-TEST-SPARK')]));
  assert.ok(swapped.errors.some(e => e.includes('must be a signature_active Power (it is a power)')), swapped.errors.join('\n'));
  const strain = await checkContent({schema: 'ag-strain-config/0.1', bands: [{from: 0, to: 3, label: '[TEST] A'}]});
  assert.ok(strain.errors.some(e => e.includes('open-ended')));
});

test('Modifier examples: the package passes (a note until the scope owner checks modifiers); the documented mistakes are rejected', async () => {
  const {ok, lines} = await validateTargets([path.join(root, 'test-fixtures/modifiers')]);
  assert.ok(ok, lines.join('\n'));
  const file = JSON.parse(fs.readFileSync(path.join(root, 'test-fixtures/modifiers/AG_Test_Modifier_Items.json'), 'utf8'));
  const r = await checkContent(file);
  assert.deepEqual(r.errors, []);
  const lens = file.records[0];
  const bad = await checkContent(pack([{...lens, modifiers: {...lens.modifiers, list: [{target: 'push.cost', value: 1, label: 'x', op: 'multiply'}]}}]));
  assert.ok(bad.errors.some(e => e.includes('op must be "add"')), bad.errors.join('\n'));
});

test('Recipe gold flavour: the example passes; each documented mistake is rejected with its message; absent is fine', async () => {
  const {ok, lines} = await validateTargets([path.join(root, 'test-fixtures/recipe-gold-flavor')]);
  assert.ok(ok, lines.join('\n'));
  const text = lines.join('\n');
  for (const name of ['zero-gp', 'no-gp', 'markup', 'too-long', 'empty', 'upper-case', 'not-text']) assert.match(text, new RegExp(`${name}\\.json rejected as expected`));
  const file = JSON.parse(fs.readFileSync(path.join(root, 'test-fixtures/recipe-gold-flavor/AG_Test_Recipe_Gold_Flavor.json'), 'utf8'));
  const withoutField = structuredClone(file);
  delete withoutField.records.find(r => r.entity_type === 'Recipe').additional_gp_flavor;
  assert.deepEqual((await checkContent(withoutField)).errors, []);
});

test('quest item rewards: the valid example passes with a note; the note goes when the item is beside it; mistakes are rejected', async () => {
  const fixtures = path.join(root, 'modules/ashen-gate-quest-manager/docs/fixtures/item-rewards');
  const {ok, lines} = await validateTargets([fixtures]);
  assert.ok(ok, lines.join('\n'));
  const example = lines.join('\n');
  assert.match(example, /quest-item-rewards\.json \(quests\)\n  note: QUEST-TEST-BEAST-OF-THE-FEN: item reward ITEM-TEST-HEALING-DRAUGHT must be imported as an Item/);
  for (const name of ['uuid', 'quantity-zero', 'unknown-visibility', 'duplicate-id', 'unknown-key', 'wrong-prefix']) assert.match(example, new RegExp(`${name}\\.invalid\\.json rejected as expected`));
  const quests = JSON.parse(fs.readFileSync(path.join(fixtures, 'quest-item-rewards.json'), 'utf8'));
  const {notes} = await checkContent(quests, 'quest-item-rewards.json', {knownIds: new Set(['ITEM-TEST-HEALING-DRAUGHT'])});
  assert.deepEqual(notes, ['QUEST-TEST-BEAST-OF-THE-FEN: item reward ITEM-TEST-RUSTED-BLADE must be imported as an Item (in this file or already in the world).']);
  // Same folder bundle: a Manager package defining both items silences both notes.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-quest-items-'));
  try {
    fs.writeFileSync(path.join(dir, 'quests.json'), JSON.stringify(quests));
    fs.writeFileSync(path.join(dir, 'items.json'), JSON.stringify(pack([item({id: 'ITEM-TEST-HEALING-DRAUGHT'}), item({id: 'ITEM-TEST-RUSTED-BLADE', foundry: {document_type: 'Item', folder_path: 'Ashen Gate/Test', data: {name: '[TEST] Rusted Blade', type: 'weapon'}}})])));
    const res = await validateTargets([dir]);
    assert.ok(res.ok, res.lines.join('\n'));
    assert.doesNotMatch(res.lines.join('\n'), /item reward/);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('quest item rewards (Quest Log 0.18.2): REC-* recipe and MAT-* material ids pass; their notes go when the recipe or material is known', async () => {
  const fixtures = path.join(root, 'modules/ashen-gate-quest-manager/docs/fixtures/item-rewards');
  const quests = JSON.parse(fs.readFileSync(path.join(fixtures, 'quest-recipe-rewards.json'), 'utf8'));
  const res = await checkContent(quests, 'quest-recipe-rewards.json');
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.notes, ['REC-TEST-FIELD-TONIC', 'MAT-TEST-IRON-ORE'].map(id => `QUEST-TEST-HERBALISTS-DEBT: item reward ${id} must be imported as an Item (in this file or already in the world).`));
  assert.deepEqual((await checkContent(quests, 'quest-recipe-rewards.json', {knownIds: new Set(['REC-TEST-FIELD-TONIC', 'MAT-TEST-IRON-ORE'])})).notes, []);
  const wrong = structuredClone(quests);
  wrong.records[0].outcomes.item_rewards = [{item_id: 'PERK-TEST-A'}];
  assert.deepEqual((await checkContent(wrong, 'q.json')).errors, ['QUEST-TEST-HERBALISTS-DEBT: outcomes.item_rewards[0]: item_id must be an ITEM-*, REC-* or MAT-* id.']);
});

test('Shop and MerchantList records (Utilities 0.21.0): the synthetic package passes, the documented mistakes are rejected naming the record; a Service record is refused (services are retired)', async () => {
  const {ok, lines} = await validateTargets([path.join(root, 'test-fixtures/shops')]);
  assert.ok(ok, lines.join('\n'));
  assert.ok(lines.filter(l => /rejected as expected: (SHOP|SVC|MLIST|STORE)-TEST-/.test(l)).length >= 7, lines.join('\n'));
  // The GPT brief's example (docs/shopping-for-gpt.md §4) with the package keys Manager requires.
  const env = {provenance: {sources: ['[TEST] synthetic']}, visibility: 'gm', refs: []};
  const gpt = pack([
    {...env, id: 'SHOP-TEST-TANNER', entity_type: 'Shop', status: 'draft', version: '1.0.0', name: "[TEST] Tanner's Stall",
      refs: [{relation: 'located_at', target_id: 'LOC-TEST-MARKET', mode: 'optional'}],
      shop: {merchant_name: '[TEST] Hollis Reed', flavour: 'Smells of oak bark and fresh leather.', location_id: 'LOC-TEST-MARKET', purse: {cp: 50, sp: 30, gp: 20, pp: 0},
        lines: [{item_id: 'ITEM-TEST-LEATHER-ARMOR', price: {value: 10, denomination: 'gp'}, stock: 2, flavour: 'Supple and well stitched.'},
          {item_id: 'ITEM-TEST-WATERSKIN', price: {value: 2, denomination: 'sp'}},
          {item_id: 'ITEM-TEST-HIDE-BUNDLE', price: {value: 3, denomination: 'gp'}, hidden: true, cost: {value: 1, denomination: 'gp'}}]}},
    {...env, id: 'MLIST-TEST-TESTFORD', entity_type: 'MerchantList', status: 'draft', version: '1.0.0', name: '[TEST] Testford merchants',
      merchant_list: {location_id: 'LOC-TEST-TESTFORD', shop_ids: ['SHOP-TEST-TANNER']}}]);
  const r = await checkContent(gpt);
  assert.deepEqual(r.errors, []);
  assert.ok(r.notes.includes('SHOP-TEST-TANNER: line 1 item ITEM-TEST-LEATHER-ARMOR is not in this file; it must already be in the world (imported earlier).'), r.notes.join('\n'));
  const broken = (mut) => { const c = structuredClone(gpt); mut(c.records); return c; };
  for (const [data, message] of [
    [broken(rs => { rs[0].shop.lines[0].price.denomination = 'ep'; }), 'SHOP-TEST-TANNER: Utilities skips it: line 1 price: ep is refused while Use electrum is off.'],
    [broken(rs => { rs[0].shop.lines[1].stock = 1.5; }), 'SHOP-TEST-TANNER: Utilities skips it: line 2: stock must be a whole number'],
    [broken(rs => { rs[0].shop.purse.ep = 2; }), 'SHOP-TEST-TANNER: Utilities skips it: shop.purse: Electrum is turned off'],
    [broken(rs => { delete rs[0].shop.merchant_name; }), 'SHOP-TEST-TANNER: Utilities skips it: shop.merchant_name is required.'],
    [broken(rs => { rs.push({...env, id: 'SVC-TEST-COUNTING-HOUSE', entity_type: 'Service', status: 'draft', version: '1.0.0', name: '[TEST] Counting House',
      service: {type: 'bank', merchant_name: '[TEST] Clerk Ames', settings: {fee_percent: 0}}}); }), 'SVC-TEST-COUNTING-HOUSE: Utilities skips it: Services are retired. Players change coins with Change coins in the Party Fund module.'],
    [broken(rs => { rs[1].merchant_list.shop_ids = ['SHOP-TEST-TANNER', 'SVC-TEST-COUNTING-HOUSE']; }), 'MLIST-TEST-TESTFORD: Utilities skips it: merchant_list.shop_ids: 1 entry is not a SHOP-* id (1 names a retired service'],
    [broken(rs => { rs[1].merchant_list.shop_ids = 'SHOP-TEST-TANNER'; }), 'MLIST-TEST-TESTFORD: Utilities skips it: merchant_list.shop_ids must be a list.'],
    [broken(rs => { rs.push(structuredClone(rs[0])); }), 'duplicate ID SHOP-TEST-TANNER']
  ]) {
    const {errors} = await checkContent(data);
    assert.ok(errors.some(e => e.includes(message)), `${message}\n${errors.join('\n')}`);
  }
});

test('Shop related refs (Utilities 0.48.0): an NPC-* id passes, anything else in a related ref is rejected naming the shop', async () => {
  const env = {provenance: {sources: ['[TEST] synthetic']}, visibility: 'gm'};
  const shop = refs => pack([{...env, id: 'SHOP-TEST-TANNER', entity_type: 'Shop', status: 'draft', version: '1.0.0', name: "[TEST] Tanner's Stall", refs,
    shop: {merchant_name: '[TEST] Hollis Reed', lines: [{item_id: 'ITEM-TEST-WATERSKIN', price: {value: 2, denomination: 'sp'}}]}}]);
  const ok = await checkContent(shop([{relation: 'located_at', target_id: 'LOC-TEST-MARKET', mode: 'optional'}, {relation: 'related', target_id: 'NPC-TEST-HOLLIS', mode: 'optional'}]));
  assert.deepEqual(ok.errors, []);
  for (const bad of ['FAC-TEST-GUILD']) {
    const {errors} = await checkContent(shop([{relation: 'related', target_id: bad, mode: 'optional'}]));
    assert.ok(errors.some(e => e.startsWith("SHOP-TEST-TANNER:") && e.includes('related ref must be an NPC-* id')), `${bad}: ${errors.join('\n')}`);
  }
  const two = await checkContent(shop([{relation: 'related', target_id: 'NPC-TEST-A', mode: 'optional'}, {relation: 'related', target_id: 'NPC-TEST-B', mode: 'optional'}]));
  assert.deepEqual(two.errors, [], 'several NPCs may front one shop');
});

test('Work Orders: work_order_domain "creative" validates (Quest Log 0.18.0, Manager 0.51.0); an unknown domain is still rejected', async () => {
  const order = domain => ({id: 'ORDER-TEST-BALLAD', entity_type: 'Objective', objective_kind: 'work_order', status: 'draft', version: '0.1.0',
    visibility: 'player', provenance: {sources: ['[TEST] synthetic']}, refs: [], name: '[TEST] Compose a ballad',
    objectives: [{key: 'compose', goal: '[TEST] Compose the ballad.'}], source: {}, locations: [], parameters: {}, outcomes: {},
    ...(domain === undefined ? {} : {work_order_domain: domain})});
  const questFile = domain => ({schema_version: 'ag-quest-source/0.1', records: [order(domain)]});
  for (const domain of ['creative', 'crafting', 'production']) {
    const quest = await checkContent(questFile(domain), 'orders.json');
    assert.equal(quest.kind, 'quests');
    assert.deepEqual(quest.errors, [], `${domain}: ${JSON.stringify(quest.errors)}`);
    const manager = await checkContent(pack([order(domain)]));
    assert.ok(!manager.errors.some(e => e.includes('work_order_domain')), `${domain}: ${JSON.stringify(manager.errors)}`);
  }
  for (const domain of ['combat', undefined]) {
    const quest = await checkContent(questFile(domain), 'orders.json');
    assert.ok(quest.errors.some(e => e.includes('Work Order requires a crafting, production or creative domain.')), JSON.stringify(quest.errors));
    const manager = await checkContent(pack([order(domain)]));
    assert.ok(manager.errors.some(e => e.includes('work_order_domain: Work Order requires a crafting, production or creative domain.')), JSON.stringify(manager.errors));
  }
});

test('Location beasts (Locations 0.32.0, GM only) are accepted with an NPC-* sourceId and flagged when Locations would drop them', async () => {
  const withBeasts = beasts => ({...location(node()), location: {...location(node()).location, beasts, sections: {beasts: false}}});
  assert.deepEqual((await checkContent(pack([withBeasts([{key: 'b1', label: '[TEST] Wolf', sourceId: 'NPC-TEST-WOLF', docType: 'Actor'}])]))).errors, []);
  assert.deepEqual((await checkContent(pack([withBeasts([{key: 'b2', label: '[TEST] Shambler', sourceId: 'CRE-TEST-SHAMBLER', docType: 'Actor', uuid: ''}])]))).errors, [], 'CRE-* creature ids are kept');
  const dropped = (await checkContent(pack([withBeasts([{label: '[TEST] No link'}])]))).errors;
  assert.deepEqual(dropped, ['LOC-TEST-FIELD: beasts[0] dropped (needs a uuid or a sourceId like NPC-* or CRE-*).']);
  const badId = (await checkContent(pack([withBeasts([{label: '[TEST] Bear', uuid: 'Actor.bear', sourceId: 'bear'}])]))).errors;
  assert.deepEqual(badId, ['LOC-TEST-FIELD: beasts[0].sourceId "bear" is not an NPC-* or CRE-* id.']);
});

test('Location gallery (Locations 0.57.0, optional) takes safe image paths and flags what Locations would drop', async () => {
  const withG = (gallery, show) => ({...location(node()), location: {...location(node()).location, gallery, ...(show ? {show} : {})}});
  assert.deepEqual((await checkContent(pack([withG(['assets/a.webp', 'assets/b.png'], {gallery: true})]))).errors, []);
  assert.deepEqual((await checkContent(pack([withG([])]))).errors, []);
  const bad = (await checkContent(pack([withG(['assets/a.webp', 'assets/a.webp', 'data:image/png;base64,AAAA', 'notes.txt'])]))).errors;
  assert.equal(bad.length, 3, JSON.stringify(bad));
  assert.match(bad.join(' '), /gallery\[1\].*duplicate/); assert.match(bad.join(' '), /gallery\[2\].*safe path/); assert.match(bad.join(' '), /gallery\[3\].*not an image file/);
  assert.match((await checkContent(pack([withG('a.webp')]))).errors.join(' '), /gallery must be a list/);
  // 0.58.0: entries may be {path, caption, visible}
  assert.deepEqual((await checkContent(pack([withG([{path: 'assets/a.webp', caption: 'The gate', visible: false}, 'assets/b.png'])]))).errors, []);
  const obj = (await checkContent(pack([withG([{path: 'assets/a.webp', visible: 'no'}, {path: 'assets/b.png', caption: 'two\nlines'}, {path: 'x"y.png'}, {caption: 'no path'}])]))).errors.join(' ');
  assert.match(obj, /gallery\[0\]\.visible must be true or false/); assert.match(obj, /gallery\[1\]\.caption must be one line/);
  assert.match(obj, /gallery\[2\].*safe path/); assert.match(obj, /gallery\[3\].*safe path/);
  assert.match((await checkContent(pack([withG(['a.webp'], {gallery: 'yes'})]))).errors.join(' '), /show\.gallery must be true or false/);
});

test('Location overlandConditions (Locations 0.40.0, GM only, optional) takes only the six ids with whole numbers 0 to 3', async () => {
  const withOc = oc => ({...location(node()), location: {...location(node()).location, overlandConditions: oc}});
  assert.deepEqual((await checkContent(pack([withOc({'harsh-weather': 2, 'hard-ground': 0, 'ashen-menace': 3})]))).errors, []);
  assert.deepEqual((await checkContent(pack([location(node())]))).errors, [], 'the field is optional');
  assert.match((await checkContent(pack([withOc({'cold-snap': 1})]))).errors.join('\n'), /overlandConditions\.cold-snap is not one of the six condition ids/);
  assert.match((await checkContent(pack([withOc({'harsh-weather': 4})]))).errors.join('\n'), /overlandConditions\.harsh-weather 4 must be a whole number from 0 to 3/);
  assert.match((await checkContent(pack([withOc({'harsh-weather': 1.5})]))).errors.join('\n'), /whole number from 0 to 3/);
  assert.match((await checkContent(pack([withOc(['harsh-weather'])]))).errors.join('\n'), /must be an object/);
});

test('ag-downtime-source/0.1 files are checked with Downtime\'s own validator, and a bad record is refused with its reason', async () => {
  const activity = (over = {}) => ({id: 'DT-ACT-TEST-ONE', status: 'draft', name: '[TEST] Tinkering', kind: 'custom', slots: 2, gold: null, pay_source: 'gm', requires_approval: null, visibility: 'players', ...over});
  const file = activities => ({schema_version: 'ag-downtime-source/0.1', package: {id: 'DT-PKG-TEST', name: '[TEST] Package'}, activities});
  const good = await checkContent(file([activity()]), 'x.json');
  assert.equal(good.kind, 'downtime'); assert.deepEqual(good.errors, []);
  assert.match((await checkContent(file([activity({slots: 0})]), 'x.json')).errors[0], /slots must be/);
  assert.match((await checkContent(file([activity({color: 'red'})]), 'x.json')).errors[0], /unknown field "color"/);
  assert.match((await checkContent({...file([activity()]), schema_version: 'ag-downtime-source/9'}, 'x.json')).errors[0], /schema_version/);
});

const actor = (items, over = {}) => ({id: 'CRE-TEST-BEAST', entity_type: 'NPC', status: 'draft', version: '1.0.0',
  provenance: {sources: ['[TEST] synthetic']}, visibility: 'gm', refs: [],
  foundry: {document_type: 'Actor', folder_path: 'Ashen Gate/Test', data: {name: '[TEST] Beast', type: 'npc', items}}, ...over});
const feat = (name, extra = {}) => ({name, type: 'feat', system: {}, ...extra});
const withFlag = multiattack => feat('Multiattack', {flags: {'ashen-gate-battle-sim': {multiattack}}});

test('Actor Multiattack / Extra Attack features need valid Battle Sim data, named after other items on the actor', async () => {
  const errs = rec => actorMultiattackErrors(rec).join('\n');
  const ok = {options: [[{attack: 'bite', count: 2}], [{any: ['Bite', 'Claw'], count: 2}], [{any: '*', count: 1}]]};
  assert.deepEqual(actorMultiattackErrors(actor([withFlag(ok), feat('Bite'), feat('Claw')])), []);
  assert.deepEqual(actorMultiattackErrors(actor([feat('Bite')])), []);
  assert.match(errs(actor([feat('Multiattack'), feat('Bite')])), /flags\.ashen-gate-battle-sim\.multiattack is missing/);
  assert.match(errs(actor([feat('Multi-attack'), feat('Bite')])), /missing/);
  assert.match(errs(actor([feat('Extra Attack'), feat('Bite')])), /missing/);
  assert.match(errs(actor([feat('Fighting Style', {system: {identifier: 'extra-attack'}})])), /missing/);
  assert.match(errs(actor([withFlag({options: []}), feat('Bite')])), /not valid/);
  assert.match(errs(actor([withFlag({options: [[]]}), feat('Bite')])), /not valid/);
  assert.match(errs(actor([withFlag({options: [[{attack: 'Bite', count: 7}]]}), feat('Bite')])), /not valid/);
  assert.match(errs(actor([withFlag({options: [[{any: [], count: 2}]]}), feat('Bite')])), /not valid/);
  assert.match(errs(actor([withFlag({options: [[{attack: 'Tail', count: 1}]]}), feat('Bite')])), /"Tail", which is not another item/);
  assert.match(errs(actor([withFlag({options: [[{attack: 'multiattack', count: 1}]]}), feat('Bite')])), /names the feature itself/);
  assert.deepEqual(actorMultiattackErrors({...actor([feat('Multiattack')]), foundry: {document_type: 'Item', data: {name: 'Multiattack'}}}), []);
});

test('the Multiattack rule is fatal and reaches checkContent', async () => {
  assert.equal(MULTIATTACK_RULE_FATAL, true);
  const r = await checkContent(pack([actor([feat('Multiattack'), feat('Bite')])]));
  assert.ok(r.errors.some(e => /CRE-TEST-BEAST: feature "Multiattack"/.test(e)), JSON.stringify(r));
});

const withSave = (saveEnds, effects = [{_id: 'EFFECT00000001'}]) => feat('Dread Gaze', {effects, flags: {'ashen-gate-battle-sim': {saveEnds}}});
const goodSave = {effect: 'EFFECT00000001', ability: 'wis', dc: 13, timing: 'turnEnd'};

test('saveEnds flags on Items must pass Battle Sim saveEndsProblems', async () => {
  const errs = rec => saveEndsErrors(rec).join('\n');
  assert.deepEqual(saveEndsErrors(actor([withSave([goodSave])])), []);
  assert.deepEqual(saveEndsErrors(actor([feat('Bite')])), []);
  assert.match(errs(actor([withSave([{...goodSave, ability: 'luck'}])])), /CRE-TEST-BEAST: item "Dread Gaze": flags\.ashen-gate-battle-sim\.saveEnds\[0\]\.ability/);
  assert.match(errs(actor([withSave([{...goodSave, dc: 'high'}])])), /\.dc must be a number/);
  assert.match(errs(actor([withSave([{...goodSave, dc: 99}])])), /\.dc must be a number/);
  assert.match(errs(actor([withSave([{...goodSave, timing: 'turnStart'}])])), /timing must be "turnEnd"/);
  assert.match(errs(actor([withSave([{...goodSave, effect: 'NOSUCHEFFECT01'}])])), /effect the Item does not have/);
  assert.match(errs(actor([withSave([goodSave], [])])), /effect the Item does not have/);
  assert.match(errs(actor([withSave([])])), /non-empty list/);
  assert.match(errs(actor([withSave('x')])), /non-empty list/);
  assert.match(errs(actor([withSave([goodSave, goodSave])])), /same effect twice/);
  const itemRec = (flags, effects) => ({...actor([]), foundry: {document_type: 'Item', data: {name: '[TEST] Charm', type: 'feat', effects, flags}}});
  assert.deepEqual(saveEndsErrors(itemRec({'ashen-gate-battle-sim': {saveEnds: [goodSave]}}, [{_id: 'EFFECT00000001'}])), []);
  assert.match(errs(itemRec({'ashen-gate-battle-sim': {saveEnds: [{...goodSave, timing: 'x'}]}}, [{_id: 'EFFECT00000001'}])), /item "\[TEST\] Charm"/);
});

test('the saveEnds rule is fatal and reaches checkContent', async () => {
  assert.equal(SAVE_ENDS_RULE_FATAL, true);
  const r = await checkContent(pack([actor([withSave([{...goodSave, timing: 'turnStart'}])])]));
  assert.ok(r.errors.some(e => /CRE-TEST-BEAST: item "Dread Gaze": flags\.ashen-gate-battle-sim\.saveEnds\[0\]\.timing/.test(e)), JSON.stringify(r));
});

const NSP = 'ashen-gate-battle-sim';
const withFlags = (flags, items) => ({...actor(items), foundry: {...actor(items).foundry, data: {...(actor(items).foundry.data ?? {}), items, flags}}});
const chargedFeat = (name, hint) => feat(name, {flags: {[NSP]: {useHint: hint}}, system: {uses: {max: 1, recovery: [{period: 'recharge', formula: '5'}]}}});

test('useHint, spellPrefs and targeting flags must pass the shared rules, and the rule reaches checkContent', async () => {
  const errs = rec => combatDataErrors(rec).join('\n');
  assert.equal(COMBAT_DATA_RULE_FATAL, true);
  // useHint
  assert.deepEqual(combatDataErrors(actor([chargedFeat('Choking Cloud', {priority: 'save', minTargets: 2})])), []);
  assert.deepEqual(combatDataErrors(actor([feat('Bite')])), []);
  assert.match(errs(actor([chargedFeat('Choking Cloud', {priority: 'save', minTargets: 9})])), /CRE-TEST-BEAST: item "Choking Cloud": flags\.ashen-gate-battle-sim\.useHint\.minTargets/);
  assert.match(errs(actor([feat('Roar', {flags: {[NSP]: {useHint: {priority: 'spend'}}}})])), /no limited uses/);
  // spellPrefs: on the Spellcasting feat, naming spell Items on the same Actor
  const caster = flag => actor([feat('Spellcasting', {flags: {[NSP]: {spellPrefs: flag}}}), {name: 'Hold Person', type: 'spell', system: {}}, {name: 'Zone of Truth', type: 'spell', system: {}}]);
  assert.deepEqual(combatDataErrors(caster({opener: 'control', prefer: [{spell: 'Hold Person', when: 'opener'}], avoid: ['Zone of Truth']})), []);
  assert.match(errs(caster({prefer: [{spell: 'Fireball', when: 'anytime'}]})), /"Fireball", which is not a spell Item on this Actor/);
  assert.match(errs(caster({avoid: ['Hold Person'], prefer: [{spell: 'Hold Person', when: 'anytime'}]})), /both prefer and avoid/);
  assert.match(errs(actor([feat('Arcane Study', {flags: {[NSP]: {spellPrefs: {opener: 'control'}}}})])), /Spellcasting feat/);
  // targeting: on the Actor's own flags
  assert.deepEqual(combatDataErrors(withFlags({[NSP]: {targeting: {order: [{by: 'class', any: ['cleric', 'druid']}, {by: 'nearest'}]}}}, [feat('Bite')])), []);
  assert.deepEqual(combatDataErrors(withFlags({}, [])), []);
  assert.match(errs(withFlags({[NSP]: {targeting: {order: [{by: 'class', any: ['healer']}, {by: 'nearest'}]}}}, [])), /CRE-TEST-BEAST: actor: flags\.ashen-gate-battle-sim\.targeting\.order\[0\]\.any names "healer"/);
  assert.match(errs(withFlags({[NSP]: {targeting: {order: [{by: 'concentrating'}]}}}, [])), /must end with one of/);
  const itemRec = {...actor([]), foundry: {document_type: 'Item', data: {name: '[TEST] Charm', type: 'feat', flags: {[NSP]: {targeting: {order: [{by: 'nearest'}]}}}}}};
  assert.match(errs(itemRec), /targeting belongs on an Actor/);
  const r = await checkContent(pack([actor([chargedFeat('Choking Cloud', {priority: 'bogus'})])]));
  assert.ok(r.errors.some(e => /CRE-TEST-BEAST: item "Choking Cloud": flags\.ashen-gate-battle-sim\.useHint\.priority/.test(e)), JSON.stringify(r));
});

test('provenance never records approval or Robb; status is the only marker', async () => {
  const bad = ['Approved by Robb 2026-10-19', 'awaiting live verification', 'Verification pending', 'for his review', 'standing approval',
    'under review', 'draft until he says', 'proposed by GPT', 'not canon yet', 'unapproved', 'review candidate', 'draft for the table', "at Robb's direction"];
  for (const s of bad) assert.equal(provenanceApprovalErrors({id: 'X-TEST', provenance: {sources: ['[TEST] ok', s]}}).length, 1, s);
  assert.deepEqual(provenanceApprovalErrors({id: 'X-TEST', provenance: {sources: ['[TEST] synthetic', 'Synthetic test data (not canon)']}}), []);
  assert.deepEqual(provenanceApprovalErrors({id: 'X-TEST', provenance: {sources: ['Bestiary reconstruction, October 2026']}}), []);
  assert.deepEqual(provenanceApprovalErrors({id: 'X-TEST'}), []);
  for (const k of ['approval', 'prior_content_review_status', 'authoring_state'])
    assert.match(provenanceApprovalErrors({id: 'X-TEST', provenance: {sources: ['[TEST] ok'], [k]: 'x'}}).join(), new RegExp(`provenance\\.${k} records approval state`));
  assert.equal(PROVENANCE_RULE_FATAL, true);
  const r = await checkContent(pack([item({provenance: {sources: ['[TEST] ok', 'Approved by Robb']}})]));
  assert.ok(r.errors.some(e => /ITEM-TEST-LANTERN: provenance\.sources\[1\] contains approval wording/.test(e)), JSON.stringify(r));
});

test('foundry.folder_path that is deep or names a working state is a warning, never an error', async () => {
  const rec = fp => ({id: 'X-TEST', foundry: {folder_path: fp}});
  assert.deepEqual(folderPathWarnings(rec('Ashen Gate/Creatures/Beasts')), []);
  assert.match(folderPathWarnings(rec('Ashen Gate/A/B/C/D'))[0], /^WARNING X-TEST: .*5 segments/);
  for (const seg of ['Sandbox', 'Development', 'Approved', 'Draft', 'Alpha', 'Beta']) assert.match(folderPathWarnings(rec(`Ashen Gate/${seg}/Items`)).join(), /working state/, seg);
  const r = await checkContent(pack([item({foundry: {document_type: 'Item', folder_path: 'Ashen Gate/Sandbox', data: {name: '[TEST] x', type: 'loot'}}})]));
  assert.deepEqual(r.errors, []);
  assert.ok(r.notes.some(n => /^WARNING ITEM-TEST-LANTERN/.test(n)));
});

test('combat flags (reaction, onDefeat, sneakAttack, extraAction, bonusMove) must have a valid closed shape, and are fatal', async () => {
  const withFlag = (k, v, extra = {}) => feat('Guard', {flags: {'ashen-gate-battle-sim': {[k]: v}}, ...extra});
  const errs = rec => combatFlagErrors(rec).join('\n');
  assert.deepEqual(combatFlagErrors(actor([withFlag('reaction', {trigger: 'attackHitSelf', effect: {kind: 'acBonus', value: 5}})])), []);
  assert.deepEqual(combatFlagErrors(actor([withFlag('onDefeat', {trigger: 'wouldReachZero', kind: 'surviveAt', setHp: 1})])), []);
  assert.deepEqual(combatFlagErrors(actor([withFlag('bonusMove', {dash: true, disengage: true})])), []);
  assert.deepEqual(combatFlagErrors(actor([withFlag('extraAction', {count: 1})])), []);
  assert.match(errs(actor([withFlag('reaction', {trigger: 'attackHitSelf', effect: {kind: 'acBonus', value: 50}})])), /flags\.ashen-gate-battle-sim\.reaction\.effect\.value/);
  assert.match(errs(actor([withFlag('reaction', {trigger: 'oops', effect: {kind: 'acBonus', value: 2}})])), /trigger/);
  assert.match(errs(actor([withFlag('reaction', {trigger: 'attackHitSelf', effect: {kind: 'halveDamage'}, typo: 1})])), /unknown key "typo"/);
  assert.match(errs(actor([withFlag('onDefeat', {trigger: 'reachesZero', kind: 'surviveAt', setHp: 1})])), /wouldReachZero/);
  assert.match(errs(actor([withFlag('onDefeat', {trigger: 'wouldReachZero', kind: 'surviveAt', setHp: 2})])), /setHp must be 1/);
  assert.match(errs(actor([withFlag('extraAction', {count: 2})])), /count must be 1/);
  assert.match(errs(actor([withFlag('bonusMove', {})])), /at least one/);
  assert.match(errs(actor([withFlag('sneakAttack', {activity: 'nope'})])), /not a damage activity/);
  assert.deepEqual(combatFlagErrors(actor([withFlag('sneakAttack', {activity: 'dmg1'}, {system: {activities: {dmg1: {type: 'damage'}}}})])), []);
  assert.equal(COMBAT_FLAGS_RULE_FATAL, true);
  const r = await checkContent(pack([actor([withFlag('extraAction', {count: 9})])]));
  assert.ok(r.errors.some(e => /CRE-TEST-BEAST: item "Guard": flags\.ashen-gate-battle-sim\.extraAction\.count/.test(e)), JSON.stringify(r));
});
