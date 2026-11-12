/** 0.107.0: re-importing an untouched record is 'unchanged' even though its description now holds links. Mocked Foundry: proves the planner, not live V14. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {planRecord, exportedFields} from '../scripts/core.js';
import {markerTextMatches} from '../scripts/sync.js';
import {richTextMatches} from '../scripts/rich-link-match.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const D = 'system.description.value';
const UUIDS = new Map([['Item.aaa', 'MAT-IRON-001'], ['Item.bbb', 'MAT-OTHER-001'], ['Item.ccc', 'REC-CALTROPS-001']]);
function record(text, refs) {
  return {id: 'REC-X-001', status: 'approved', scope: 'content', visibility: 'player', entity_type: 'recipe', refs: refs ?? [{relation: 'created_by', target_id: 'REC-CALTROPS-001', mode: 'optional'}],
    foundry: {document_type: 'Item', data: {name: 'X', type: 'loot', system: {description: {value: text}}}}};
}
function world(rec, {live, baseline}) {
  const data = JSON.parse(JSON.stringify(rec.foundry.data)); data.system.description.value = live;
  return {documentName: 'Item', type: 'loot', flag: {managedFields: {...exportedFields(rec), [D]: baseline ?? live}, pagesDefinition: []}, get: p => p.split('.').reduce((v, k) => v?.[k], data)};
}
const CELL = name => `<table><tr><td data-ag-ref="created_by">${name}</td></tr></table>`;
const LINKED = id => `<table><tr><td data-ag-ref="created_by">@UUID[Item.${id}]{Iron Caltrops}</td></tr></table>`;
const plan = (rec, doc) => planRecord(rec, [doc], false, false, {idOfUuid: UUIDS});

test('(1) an untouched record with a ref cell is unchanged after the link pass; so is an [[AGREF]] marker', () => {
  const rec = record(CELL('Iron Caltrops'));
  assert.equal(plan(rec, world(rec, {live: LINKED('ccc')})).action, 'unchanged');
  const marked = record('Made from [[AGREF:MAT-IRON-001|Iron]] and fire.');
  assert.equal(plan(marked, world(marked, {live: 'Made from @UUID[Item.aaa]{Iron} and fire.'})).action, 'unchanged');
  const plain = record(CELL('Iron Caltrops')); // target could not be linked: plain text stays plain
  assert.equal(plan(plain, world(plain, {live: CELL('Iron Caltrops')})).action, 'unchanged');
});

test('(2) a changed source text is still an update', () => {
  const rec = record(CELL('Iron Caltrops') + '<p>New line.</p>');
  const out = plan(rec, world(record(CELL('Iron Caltrops')), {live: LINKED('ccc')}));
  assert.equal(out.action, 'update'); assert.deepEqual(Object.keys(out.patch), [D]);
  const renamed = record(CELL('Steel Caltrops'));
  assert.equal(plan(renamed, world(renamed, {live: LINKED('ccc'), baseline: LINKED('ccc')})).action, 'update');
});

test('(3) a link pointing at the wrong document is a change', () => {
  const rec = record(CELL('Iron Caltrops'));
  assert.equal(plan(rec, world(rec, {live: LINKED('bbb')})).action, 'update');
  const marked = record('Made from [[AGREF:MAT-IRON-001|Iron]].');
  assert.equal(plan(marked, world(marked, {live: 'Made from @UUID[Item.bbb]{Iron}.'})).action, 'update');
  assert.equal(richTextMatches(LINKED('ccc'), CELL('Iron Caltrops'), UUIDS, new Map([['gathered_by', new Set(['REC-CALTROPS-001'])]])), false, 'relation must match');
});

test('(4) a local in-world description edit is preserved or a conflict, as before', () => {
  const rec = record(CELL('Iron Caltrops'));
  const edited = world(rec, {live: LINKED('ccc') + '<p>GM note.</p>', baseline: LINKED('ccc')});
  assert.equal(plan(rec, edited).action, 'local');
  const changed = record(CELL('Iron Caltrops') + '<p>Source news.</p>');
  assert.equal(plan(changed, edited).action, 'conflict');
});

test('(5) import -> link pass -> preview gives no updates; then a source edit updates and re-links to unchanged', () => {
  const pack = JSON.parse(fs.readFileSync(new URL('../samples/demo-package.json', import.meta.url), 'utf8'));
  const text = '<p>Uses [[AGREF:MAT-IRON-001|Iron]].</p>' + CELL('Iron Caltrops');
  const link = t => t.replace(/\[\[AGREF:([A-Z0-9-]+)\|([^\]]+)\]\]/g, (m, id, l) => `@UUID[${[...UUIDS].find(([, v]) => v === id)[0]}]{${l}}`).replace(/(<td data-ag-ref="created_by">)[^<]+/, '$1@UUID[Item.ccc]{Iron Caltrops}');
  assert.ok(pack.records.length);
  const rec = record(text);
  const live = link(text); // what the post-import link pass writes into doc and baseline
  assert.notEqual(live, text);
  assert.equal(plan(rec, world(rec, {live})).action, 'unchanged');
  const v2 = record(text + '<p>More.</p>');
  assert.equal(plan(v2, world(rec, {live})).action, 'update');
  assert.equal(plan(v2, world(v2, {live: link(text + '<p>More.</p>')})).action, 'unchanged');
});

test('Sync keeps its behaviour: markerTextMatches still compares markers with links; version is 0.110.1', () => {
  assert.equal(markerTextMatches('a @UUID[Item.aaa]{Iron} b', 'a [[AGREF:MAT-IRON-001|Iron]] b', UUIDS), true);
  assert.equal(markerTextMatches('a @UUID[Item.bbb]{Iron} b', 'a [[AGREF:MAT-IRON-001|Iron]] b', UUIDS), false);
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`));
  assert.match(fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`));
});
