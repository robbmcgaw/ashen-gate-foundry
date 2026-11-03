import test from 'node:test';
import assert from 'node:assert/strict';
import {validateActivity, validateSource, planImport, applyPlan, normalizeActivity} from '../scripts/source.mjs';
import {STARTER_ACTIVITIES} from '../scripts/starter.mjs';

const rec = (over = {}) => ({id: 'DT-ACT-TEST-ONE', status: 'draft', name: '[TEST] Tinkering', kind: 'custom', slots: 2, gold: 5, pay_source: 'character', requires_approval: null, visibility: 'players', ...over});
const pkg = (activities = [rec()], over = {}) => ({schema_version: 'ag-downtime-source/0.1', package: {id: 'DT-PKG-TEST', name: '[TEST] Package'}, activities, ...over});

test('the starter activities and a minimal package are valid, and the starters carry no invented numbers', () => {
  for (const a of STARTER_ACTIVITIES) assert.deepEqual(validateActivity(a), [], a.id);
  assert.deepEqual(validateSource(pkg()).errors, []);
  assert.equal(STARTER_ACTIVITIES.length, 4);
  for (const a of STARTER_ACTIVITIES) { assert.equal(a.slots, null); assert.equal(a.gold, null); }
  assert.deepEqual(STARTER_ACTIVITIES.map(a => a.kind), ['crafting', 'research', 'scribing', 'working']);
});

test('optional text defaults to empty; nothing else is filled in', () => {
  const n = normalizeActivity(rec());
  assert.equal(n.summary, ''); assert.equal(n.adapter, null); assert.equal(n.slots, 2);
});

const BAD = [
  ['unknown field', rec({color: 'red'}), /unknown field "color"/],
  ['missing required', (() => { const r = rec(); delete r.gold; return r; })(), /gold is required/],
  ['lower-case id', rec({id: 'dt-act-x'}), /id must look like/],
  ['wrong prefix', rec({id: 'NPC-X'}), /id must look like/],
  ['status', rec({status: 'canon'}), /status must be/],
  ['empty name', rec({name: ''}), /name is required/],
  ['spaces around name', rec({name: ' Padded '}), /leading or trailing spaces/],
  ['markup in text', rec({description: '<b>bold</b>'}), /plain text/],
  ['kind', rec({kind: 'brewing'}), /kind must be/],
  ['zero slots', rec({slots: 0}), /slots must be/],
  ['fractional slots', rec({slots: 1.5}), /slots must be/],
  ['slots as text', rec({slots: '2'}), /slots must be/],
  ['negative gold', rec({gold: -1}), /gold must be/],
  ['gold as text', rec({gold: '5'}), /gold must be/],
  ['pay source', rec({pay_source: 'bank'}), /pay_source must be/],
  ['approval as text', rec({requires_approval: 'yes'}), /requires_approval/],
  ['visibility', rec({visibility: 'secret'}), /visibility must be/],
  ['adapter', rec({adapter: 'Craft'}), /adapter must be/],
  ['scribing with slots', rec({kind: 'scribing', slots: 1, gold: null}), /scribing activity takes its time/],
  ['crafting with slots', rec({kind: 'crafting', slots: 2}), /crafting activity takes its time from the effort/],
  ['scribing with gold', rec({kind: 'scribing', slots: null, gold: 50}), /scribing activity takes its time/],
];
for (const [name, r, re] of BAD) test(`refused: ${name}`, () => {
  const errors = validateActivity(r);
  assert.ok(errors.some(e => re.test(e)), errors.join(' | '));
  const s = validateSource(pkg([r]));
  assert.ok(s.errors.length && s.records.length === 0, 'a bad record stops the whole file; nothing is repaired');
});

test('package rules: schema, ids, duplicates, size, closed top level', () => {
  assert.match(validateSource(pkg([rec()], {schema_version: 'ag-downtime-source/0.2'})).errors[0], /schema_version/);
  assert.match(validateSource(pkg([rec()], {package: {id: 'PKG', name: 'x'}})).errors[0], /package.id/);
  assert.match(validateSource(pkg([rec(), rec()])).errors.join(' '), /used twice/);
  assert.match(validateSource(pkg([])).errors[0], /non-empty/);
  assert.match(validateSource({...pkg(), extra: 1}).errors[0], /unknown top-level/);
  assert.match(validateSource([]).errors[0], /one JSON object/);
  assert.match(validateSource(pkg(Array.from({length: 101}, (_, i) => rec({id: `DT-ACT-X${i}`})))).errors[0], /more than 100/);
});

test('import plan: add, update, same; apply never removes anything', () => {
  const lib = {'DT-ACT-TEST-ONE': normalizeActivity(rec()), 'DT-ACT-KEEP': normalizeActivity(rec({id: 'DT-ACT-KEEP'}))};
  const plan = planImport(pkg([rec(), rec({id: 'DT-ACT-TEST-TWO'}), rec({id: 'DT-ACT-KEEP', name: '[TEST] Changed'})]), lib);
  assert.deepEqual(plan.items.map(i => i.action), ['same', 'add', 'update']);
  const next = applyPlan(plan, lib);
  assert.deepEqual(Object.keys(next).sort(), ['DT-ACT-KEEP', 'DT-ACT-TEST-ONE', 'DT-ACT-TEST-TWO']);
  assert.equal(next['DT-ACT-KEEP'].name, '[TEST] Changed');
  assert.throws(() => applyPlan(planImport(pkg([rec({id: 'bad'})]), lib), lib), /nothing was changed/);
});
