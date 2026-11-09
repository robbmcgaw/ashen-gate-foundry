/** 0.76.6 Maneuvers group in the Features tab. Mocked Foundry: proves the grouping logic and markup, not the live Forge UI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installGlobals, makeActor, users, FakeActorSheetV2} from './foundry-mock.mjs';
import {createHubSheetClass} from '../scripts/sheet.mjs';
import {withManeuvers, isManeuver} from '../scripts/maneuvers.mjs';

const Hub = createHubSheetClass(FakeActorSheetV2);
const feat = (id, name, extra = {}) => ({id, name, type: 'feat', system: {type: {value: 'class'}, ...(extra.system ?? {})}, flags: extra.flags});
const maneuver = (id, name) => feat(id, name, {system: {type: {value: 'class', subtype: 'maneuver'}}});
const fighter = {id: 'cls', name: 'Fighter', type: 'class', system: {identifier: 'fighter', levels: 3}};
const base = () => [fighter, feat('sw', 'Second Wind'), feat('mo', 'Maneuver Options', {system: {identifier: 'maneuver-options'}}), maneuver('m1', 'Maneuver: Riposte'), feat('as', 'Action Surge'), maneuver('m2', 'Maneuver: Precision Attack'), maneuver('m3', 'Maneuver: Trip Attack')];
const render = async items => { installGlobals({user: users.owner, settings: {}}); const s = new Hub({document: makeActor({items})}); s.tab = 'features'; return String(await s._renderHTML()); };
const names = html => [...html.matchAll(/data-item-id="([^"]+)"/g)].map(m => m[1]);
const count = (html, n) => html.split(n).length - 1;

test('fighter with maneuvers: one Maneuvers group, each maneuver once, parent stays in the list', async () => {
  const html = await render(base()), rows = names(html);
  assert.equal(count(html, '>Maneuvers<'), 1);
  assert.equal(new Set(rows).size, rows.length, 'no duplicates');
  for (const id of ['m1', 'm2', 'm3', 'mo', 'sw', 'as']) assert.equal(rows.filter(x => x === id).length, 1, id);
  const at = html.indexOf('>Maneuvers<'), pos = id => html.indexOf(`data-item-id="${id}"`);
  for (const id of ['mo', 'sw', 'as']) assert.ok(pos(id) < at, `${id} stays above`);
  for (const id of ['m1', 'm2', 'm3']) assert.ok(pos(id) > at, `${id} under Maneuvers`);
  assert.ok(pos('m2') < pos('m1') && pos('m1') < pos('m3'), 'name sort order kept');
});
test('fighter without maneuvers: no subheader', async () => {
  const html = await render(base().filter(i => !i.system.type?.subtype));
  assert.equal(count(html, '>Maneuvers<'), 0);
});
test('non-fighter with an item named like a maneuver (no structured data): no subheader; structured maneuvers still group', async () => {
  const items = [{id: 'w', name: 'Wizard', type: 'class', system: {identifier: 'wizard'}}, feat('x', 'Maneuver: Decoy')];
  assert.equal(count(await render(items), '>Maneuvers<'), 0);
  assert.equal(count(await render([...items, maneuver('m1', 'Maneuver: Real')]), '>Maneuvers<'), 1);
});
test('multiclass fighter: name fallback works; granted-by Maneuver Options works without subtype', async () => {
  const items = [fighter, {id: 'w', name: 'Wizard', type: 'class', system: {identifier: 'wizard'}}, feat('mo', 'Maneuver Options', {system: {identifier: 'maneuver-options'}}),
    feat('g', 'Grant One', {flags: {dnd5e: {advancementOrigin: 'mo.adv'}}}), feat('n', 'Maneuver: Named')];
  const html = await render(items);
  assert.equal(count(html, '>Maneuvers<'), 1);
  const a = makeActor({items});
  assert.equal(isManeuver(a.items.get('g'), a), true);
  assert.equal(isManeuver(a.items.get('mo'), a), false);
  assert.equal(isManeuver(a.items.get('n'), a, true), true);
  assert.equal(isManeuver(a.items.get('n'), a, false), false);
});
test('odd data never throws', () => {
  for (const g of [null, undefined, [], [null], [{items: null}], [{key: 'a', items: [null, {}]}]]) assert.doesNotThrow(() => withManeuvers(null, g));
  assert.doesNotThrow(() => withManeuvers({items: null}, [{key: 'a', items: [{id: 'z'}]}]));
  assert.equal(isManeuver(null, null), false);
});
test('withManeuvers keeps order and drops the emptied source group', () => {
  const a = makeActor({items: [maneuver('m1', 'A'), maneuver('m2', 'B')]});
  const out = withManeuvers(a, [{key: 'class', label: 'Class Feature', items: [{id: 'm1'}, {id: 'm2'}]}, {key: 'feat', label: 'Feats', items: [{id: 'q'}]}]);
  assert.deepEqual(out.map(g => g.key), ['maneuvers', 'feat']);
  assert.deepEqual(out[0].items.map(r => r.id), ['m1', 'm2']);
});

/* 0.79.0: the Superiority Dice count at the top of Combat. */
import {superiorityStatus} from '../scripts/maneuvers.mjs';
const pool = (left, max = 4) => feat('pool', 'Superiority Dice', {system: {identifier: 'superiority-dice', uses: {max, spent: max - left, value: left}}});
const combat = async (items, system = {}) => { installGlobals({user: users.owner, settings: {}}); const a = makeActor({items}); a.system = {...a.system, ...system}; const s = new Hub({document: a}); s.tab = 'combat'; return String(await s._renderHTML()); };
const d8 = {scale: {'battle-master': {'superiority-die': {die: 'd8', faces: 8}}}};

test('superiorityStatus: left of max and the die size; nothing without a Fighter or maneuvers', () => {
  installGlobals({user: users.owner, settings: {}});
  const a = makeActor({items: [...base(), pool(3)]}); a.system = {...a.system, ...d8};
  assert.deepEqual(superiorityStatus(a), {left: 3, max: 4, die: 'd8', text: 'Superiority Dice 3 of 4 · d8'});
  assert.equal(superiorityStatus(makeActor({items: [pool(3), maneuver('m1', 'Maneuver: Riposte')]})), null, 'not a Fighter');
  assert.equal(superiorityStatus(makeActor({items: [fighter, feat('sw', 'Second Wind')]})), null, 'no maneuvers, no dice');
});
test('Combat shows the count for a Battle Master; "None left" at zero; nothing for other characters', async () => {
  let html = await combat([...base(), pool(3)], d8);
  assert.match(html, /<p class="agch-superiority"><i[^>]*><\/i> Superiority Dice 3 of 4 · d8<\/p>/);
  html = await combat([...base(), pool(0)], d8);
  assert.match(html, /agch-superiority is-empty[^]*Superiority Dice 0 of 4 · d8 <span class="ag-badge">None left until a rest<\/span>/);
  html = await combat([fighter, feat('sw', 'Second Wind')]);
  assert.doesNotMatch(html, /agch-superiority/);
});
