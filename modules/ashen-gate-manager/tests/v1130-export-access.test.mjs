/** 0.113.0: one export/backup story and one Player access section. Mocked Foundry data only: proves the rules and the wiring, not the live window. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {LEVEL, BASELINE_FLAG, MODULE_ID, setItemsPolicy} from '../scripts/release.js';
import {planVisibility, applyVisibility, VISIBILITY_KINDS, KIND_CHOICES} from '../scripts/item-visibility.js';
import {scanWorldEdits, previewHtml} from '../scripts/world-edits.js';
import * as worldExport from '../scripts/world-export.js';
import {moduleCards} from '../scripts/module-cards.js';
import {BACKUP_TITLE} from '../scripts/backup-view.js';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const main = read('../scripts/main.js'), tpl = read('../templates/manager.hbs');
const GM = {isGM: true}, PLAYER = {isGM: false};
const approved = (entityType, over = {}) => ({status: 'approved', visibility: 'player', entityType, sourceId: `${entityType.toUpperCase()}-X`, ...over});
const mk = (documentName, id, name, src, {def = 0, f = null, flags = {}} = {}) =>
  ({documentName, id, uuid: `${documentName}.${id}`, name, folder: f, ownership: {default: def}, flags, src});
const sourceOf = d => d.src;
const world = () => [
  mk('Item', 'i1', 'Rope', approved('Item')), mk('Item', 'i2', 'Open Rope', approved('Item'), {def: 2}),
  mk('JournalEntry', 'j1', 'Handout A', approved('Handout')), mk('JournalEntry', 'j2', 'GM notes', approved('Handout', {visibility: 'gm'})),
  mk('JournalEntry', 'j3', 'Lowered on purpose', approved('Handout'), {flags: {[MODULE_ID]: {[BASELINE_FLAG]: LEVEL.OBSERVER}}}),
  mk('Actor', 'a1', 'Warden', approved('NPC')), mk('Actor', 'a2', 'Draft NPC', approved('NPC', {status: 'draft'}))
];

test('kind filter: each kind lists only its own records, by the same rules as before', () => {
  setItemsPolicy('gm');
  assert.deepEqual(VISIBILITY_KINDS, ['Item', 'JournalEntry', 'Actor']);
  assert.deepEqual(KIND_CHOICES.map(k => k.label), ['Items', 'Journal entries', 'Actors']);
  const names = kind => planVisibility('release', world(), sourceOf, LEVEL, kind).groups.flatMap(g => g.items.map(i => i.name));
  assert.deepEqual(names('Item'), ['Rope']);
  assert.deepEqual(names('JournalEntry'), ['Handout A'], 'GM-only and lowered-on-purpose journals are not offered');
  assert.deepEqual(names('Actor'), ['Warden'], 'drafts are not offered');
  assert.equal(planVisibility('release', world(), sourceOf, LEVEL).kind, 'Item', 'Items is the default kind');
  assert.throws(() => planVisibility('release', world(), sourceOf, LEVEL, 'RollTable'), /Unknown kind/);
});

test('Hide stays Items only: other kinds are refused in the data layer', () => {
  assert.throws(() => planVisibility('hide', world(), sourceOf, LEVEL, 'JournalEntry'), /Hide works on Items only/);
  assert.throws(() => planVisibility('hide', world(), sourceOf, LEVEL, 'Actor'), /Hide works on Items only/);
  const plan = planVisibility('hide', world(), sourceOf, LEVEL, 'Item');
  assert.deepEqual(plan.groups.flatMap(g => g.items.map(i => i.name)), ['Open Rope']);
});

test('Release for Journals and Actors writes the same update as the old scan, per kind, GM only, re-checking at apply', async () => {
  const docs = world();
  const plan = planVisibility('release', docs, sourceOf, LEVEL, 'JournalEntry');
  const writes = [];
  const all = new Set(plan.groups.flatMap(g => g.items.map(i => i.uuid)));
  await assert.rejects(applyVisibility(plan, all, {user: PLAYER, sourceOf, write: async () => { writes.push('x'); }}), /Only a GM/);
  assert.equal(writes.length, 0);
  // a record changed after the preview is left alone
  docs[2].ownership.default = LEVEL.OBSERVER;
  const out = await applyVisibility(plan, all, {user: GM, sourceOf, write: async (u, kind) => { writes.push([kind, u]); }, yieldToUI: async () => {}});
  assert.equal(out.changed, 0); assert.equal(out.skipped, 1);
  docs[2].ownership.default = LEVEL.NONE;
  const plan2 = planVisibility('release', docs, sourceOf, LEVEL, 'Actor');
  const out2 = await applyVisibility(plan2, new Set(plan2.groups.flatMap(g => g.items.map(i => i.uuid))), {user: GM, sourceOf, write: async (u, kind) => { writes.push([kind, u]); }, yieldToUI: async () => {}});
  assert.equal(out2.changed, 1); assert.match(out2.message, /Released 1 Actor to players/);
  assert.deepEqual(writes, [['Actor', [{_id: 'a1', 'ownership.default': LEVEL.OBSERVER, [`flags.${MODULE_ID}.${BASELINE_FLAG}`]: LEVEL.OBSERVER}]]]);
});

test('Items release/hide messages and writes are unchanged (kind defaults to Item, write gets the kind second)', async () => {
  const docs = world();
  const plan = planVisibility('release', docs, sourceOf, LEVEL);
  const seen = [];
  const out = await applyVisibility(plan, new Set(['Item.i1']), {user: GM, sourceOf, write: async (u, kind) => seen.push([u.length, kind]), yieldToUI: async () => {}});
  assert.match(out.message, /^Released 1 Item to players/);
  assert.deepEqual(seen, [[1, 'Item']]);
});

test('api.backup is gone; exportEdits stays; the removed export tools have no handler, button or helper', () => {
  assert.doesNotMatch(main, /backup:\s*\(\)\s*=>\s*saveBackup/);
  assert.doesNotMatch(main, /\bsaveBackup\b|saveWorldExport|buildWorldExport|#worldExport|#exportManaged/);
  assert.match(main, /exportEdits:options=>saveWorldEdits\(game,options/);
  for (const gone of ['world-export-everything', 'world-backup', 'world-export-changed', 'world-export-copy', 'library-export', 'release-scan', 'release-commit', 'matvis-run'])
    for (const [name, text] of [['main.js', main], ['manager.hbs', tpl]]) assert.ok(!text.includes(`"${gone}"`) && !text.includes(`'${gone}'`), `${gone} still in ${name}`);
  for (const label of ['Export everything', 'Back up before play', 'Export changed since last export', 'Copy summary', 'Export selected / local edits', 'Release player-visible records', 'Make materials visible to players'])
    assert.ok(!tpl.includes(label), `${label} still in the template`);
  for (const gone of ['buildWorldExport', 'saveWorldExport', 'buildBackup', 'saveBackup', 'diffRecords', 'makeSnapshot'])
    assert.equal(worldExport[gone], undefined, gone);
  // The helpers used elsewhere stay, and the stored setting's name is kept so the saved value is untouched.
  for (const kept of ['contentHash', 'collectModuleSections', 'collectWorldRecords', 'isTagged', 'sortKeys']) assert.equal(typeof worldExport[kept], 'function', kept);
  assert.equal(worldExport.SNAPSHOT_SETTING, 'worldExportSnapshot');
  assert.match(main, /register\(MODULE_ID,SNAPSHOT_SETTING,/);
});

test('Items > Export: Back up world now… first, Export edited records… second', () => {
  const exportAt = main.indexOf('#backupExportHtml()');
  assert.ok(exportAt > 0);
  const section = tpl.slice(tpl.indexOf('{{#if libraryExportActive}}'), tpl.indexOf('{{#if organizeActive}}'));
  assert.ok(section.indexOf('{{{backupExportHtml}}}') < section.indexOf('data-ag-action="world-edits-export"'), 'backup comes first');
  assert.match(read('../scripts/backup-view.js'), /data-ag-action="backup-run"[^>]*>[\s\S]*\$\{BACKUP_TITLE\}…/); // the button is the one name (BACKUP_TITLE) plus "…"
});

test('Export edited records: "selected only" lists just the ticked records, edited or not; players are refused', () => {
  const M = MODULE_ID;
  const doc = (id, uuid, extra = {}) => ({documentName: 'Item', id, uuid, name: `Doc ${id}`, type: 'loot', system: {description: {value: 'text'}}, flags: {[M]: {source: {sourceId: `MAT-${id}`}, ...extra}},
    ownership: {default: 0}, getFlag(m, k) { return this.flags[m]?.[k]; }, toObject() { return {name: this.name, type: this.type, system: this.system, flags: this.flags}; }});
  const game = isGM => ({user: {isGM}, items: {contents: [doc('a', 'Item.a'), doc('b', 'Item.b')]}, journal: {contents: []}, actors: {contents: []}, tables: {contents: []}, macros: {contents: []}, modules: new Map()});
  const all = scanWorldEdits(game(true), {types: ['Item']});
  assert.equal(all.selectedOnly, false);
  const one = scanWorldEdits(game(true), {types: ['Item'], onlyUuids: ['Item.b']});
  assert.equal(one.selectedOnly, true);
  assert.deepEqual(one.records.map(r => r.name), ['Doc b'], 'only the ticked record, even though it is unchanged');
  assert.equal(one.includeWorldOnly, false);
  assert.match(previewHtml(one), /ticked under Records/);
  assert.throws(() => scanWorldEdits(game(false), {onlyUuids: ['Item.b']}), /Only the GM/);
  assert.match(main, /\.\.\.\(selectedOnly\?\{onlyUuids:ticked\.map\(r=>r\.uuid\)\}:\{\}\)/);
});

test('Items > Checks: one Player access section with a kind filter, Hide…, Release… and the in-use preset; old sections are gone', () => {
  const checks = tpl.slice(tpl.indexOf('{{#if libraryCheckActive}}'), tpl.indexOf('{{#if libraryExportActive}}'));
  assert.equal((checks.match(/aria-label="Player access"/g) ?? []).length, 1);
  for (const s of ['data-ag-itemvis-kind', 'data-ag-action="itemvis-hide-scan"', 'data-ag-action="itemvis-release-scan"', 'data-ag-action="inuse-run"', '{{#each itemvis.kinds}}'])
    assert.ok(checks.includes(s), s);
  assert.ok(!/agrelease|agmatvis|Items your players use|Materials visible to players/.test(checks));
  assert.match(main, /case "inuse-run": await this\.#inUseReleaseAction\(\)/);
  assert.match(main, /write:\(updates,kind\)=>CONFIG\[kind\|\|'Item'\]\.documentClass\.updateDocuments\(updates\)/);
  // Pointers: Pre-session check and Help name the new section.
  assert.match(read('../scripts/pre-session-check.js'), /Items → Checks → Player access/);
  assert.match(main, /<strong>Items → Checks → Player access<\/strong> \(the one place to hide or release records\)/);
  assert.doesNotMatch(main, /Release player-visible records|Materials visible to players →/);
});

test('Modules tab: "Hide from players" is gone; the buttons are Turn on / Turn off for players', () => {
  const mods = tpl.slice(tpl.indexOf('\n  {{#if modulesActive}}'), tpl.indexOf('\n  {{#if scenesActive}}'));
  for (const s of ['Turn on for players', 'Turn off for players', 'Turn off all (']) assert.ok(mods.includes(s), s);
  for (const s of ['Hide from players', 'Reveal to players', 'Hide all']) assert.ok(!mods.includes(s), s);
  const cards = moduleCards([{id: 'ashen-gate-skill-trees', title: 'Skill Trees', version: '1.0.0', state: 'Ready', canOpen: true, role: 'r'}],
    [{id: 'ashen-gate-skill-trees', title: 'Skill Trees', state: 'Hidden', canToggle: true, playerAccessEnabled: false, reason: 'ok'}]);
  assert.equal(cards[0].badge.label, 'Off for players');
});
