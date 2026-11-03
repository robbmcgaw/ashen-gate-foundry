// The scene tool policy (pure logic) and its application to the controls object the getSceneControlButtons hook receives.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanToolPolicy, serializeToolPolicy, toolVisible, groupVisible, planHiding, applyPlan, SCENE_CATALOG, hidesNothing, hiddenCount, MAX_GROUPS, MAX_TOOLS} from '../scripts/tool-policy.js';
import {matrixRows, setGroupShow, setToolShown, setOthers, tokenToolsOnly} from '../scripts/scene-matrix.js';

// The Foundry 14.367 groups and tools, copied from each layer's prepareSceneControls (checked when this module was written).
const V14 = {
  tokens: ['select', 'target', 'ruler', 'unconstrainedMovement'], templates: [],
  tiles: ['select', 'tile', 'browse', 'snap', 'togglePalette'],
  drawings: ['select', 'rect', 'ellipse', 'polygon', 'freehand', 'text', 'snap', 'togglePalette', 'clear'],
  walls: ['select', 'wall', 'solid', 'terrain', 'invisible', 'ethereal', 'doors', 'secret', 'window', 'snap', 'togglePalette', 'closeDoors', 'clear'],
  lighting: ['select', 'light', 'day', 'night', 'reset', 'togglePalette', 'clear'], sounds: ['select', 'sound', 'preview', 'togglePalette', 'clear'],
  regions: ['select', 'templateMode', 'rectangle', 'circle', 'ellipse', 'cone', 'ring', 'line', 'emanation', 'polygon', 'hole', 'snap', 'togglePalette', 'clear'],
  notes: ['select', 'journal', 'toggle', 'togglePalette', 'clear']
};
const controls = (extra = {}) => {
  const out = {};
  for (const [g, tools] of Object.entries({...V14, ...extra})) out[g] = {name: g, tools: Object.fromEntries(tools.map(t => [t, {name: t}]))};
  return out;
};

test('the catalog lists every V14 group and tool', () => {
  assert.deepEqual(SCENE_CATALOG.map(g => g.id).sort(), Object.keys(V14).sort());
  for (const g of SCENE_CATALOG) assert.deepEqual(g.tools.map(([id]) => id), V14[g.id], g.id);
});

test('cleanToolPolicy: empty and {} hide nothing; wrong version, types, ids and sizes read as "not valid" (null) and are never repaired', () => {
  assert.deepEqual(cleanToolPolicy(''), {v: 1, groups: {}}); assert.deepEqual(cleanToolPolicy('{"v":1}'), {v: 1, groups: {}}); assert.deepEqual(cleanToolPolicy({v: 1, groups: {}}), {v: 1, groups: {}});
  for (const bad of ['{nope', '[]', 5, null, {v: 2, groups: {}}, {v: 1, groups: []}, {v: 1, groups: {'bad id': {}}}, {v: 1, groups: {a: {show: 'no'}}}, {v: 1, groups: {a: {others: 'maybe'}}},
    {v: 1, groups: {a: {tools: {'x y': true}}}}, {v: 1, groups: {a: {tools: {t: 'yes'}}}}, {v: 1, groups: {a: {tools: []}}}]) assert.equal(cleanToolPolicy(bad), null, JSON.stringify(bad));
  const many = Object.fromEntries(Array.from({length: MAX_GROUPS + 1}, (_, i) => [`g${i}`, {show: false}])); assert.equal(cleanToolPolicy({v: 1, groups: many}), null);
  const tools = Object.fromEntries(Array.from({length: MAX_TOOLS + 1}, (_, i) => [`t${i}`, false])); assert.equal(cleanToolPolicy({v: 1, groups: {a: {tools}}}), null);
});

test('stored as deviations only: redundant entries are dropped and an empty policy serialises to an empty string', () => {
  assert.equal(serializeToolPolicy({v: 1, groups: {tokens: {show: true, tools: {select: true}}}}), '{"v":1,"groups":{"tokens":{"tools":{"select":true}}}}', 'explicit true is kept (it matters under others:"hide")');
  assert.equal(serializeToolPolicy({v: 1, groups: {tokens: {show: true, others: 'show'}}}), '');
  assert.equal(serializeToolPolicy('garbage'), ''); assert.ok(hidesNothing('')); assert.ok(!hidesNothing('{"v":1,"groups":{"walls":{"show":false}}}'));
});

test('visibility rule: a tool is shown when its group is shown and (its own entry, else the group default)', () => {
  const p = cleanToolPolicy({v: 1, groups: {walls: {show: false}, tokens: {tools: {target: false}}, drawings: {others: 'hide', tools: {select: true}}}});
  assert.equal(groupVisible(p, 'walls'), false); assert.equal(toolVisible(p, 'walls', 'wall'), false);
  assert.equal(toolVisible(p, 'tokens', 'target'), false); assert.equal(toolVisible(p, 'tokens', 'select'), true); assert.equal(toolVisible(p, 'tokens', 'brand-new'), true);
  assert.equal(toolVisible(p, 'drawings', 'select'), true); assert.equal(toolVisible(p, 'drawings', 'rect'), false); assert.equal(toolVisible(p, 'drawings', 'brand-new'), false);
  assert.equal(toolVisible(p, 'unknown', 'x'), true); assert.equal(hiddenCount(p, 'walls'), 1); assert.equal(hiddenCount(p, 'tokens'), 1);
});

test('planHiding + applyPlan: each toggle sets visible=false in the data layer, only where asked, idempotently', () => {
  const c = controls(); const policy = cleanToolPolicy({v: 1, groups: {tiles: {show: false}, tokens: {tools: {target: false, ruler: false}}, drawings: {tools: {clear: false}}}});
  const plan = planHiding(c, policy);
  assert.deepEqual(plan.groups, ['tiles']); assert.deepEqual(plan.tools, {tokens: ['target', 'ruler'], drawings: ['clear']});
  assert.equal(applyPlan(c, plan), true); assert.equal(c.tiles.visible, false); assert.equal(c.tokens.tools.target.visible, false); assert.equal(c.tokens.tools.select.visible, undefined);
  assert.equal(applyPlan(c, plan), false, 'second run changes nothing');
  const fresh = controls(); assert.equal(fresh.tiles.visible, undefined, 'a rebuilt controls object starts clean: the effect is reversible by turning the setting off');
  assert.deepEqual(planHiding(fresh, cleanToolPolicy('')), {groups: [], tools: {}});
});

test('Region and Note switches hide those groups only; the policy does not write them; a module-added group and tool are handled by id', () => {
  const c = controls({extras: ['alpha', 'beta']});
  const plan = planHiding(c, cleanToolPolicy({v: 1, groups: {extras: {tools: {beta: false}}}}), {switches: {regions: true, notes: false}});
  assert.deepEqual(plan.groups, ['regions']); assert.deepEqual(plan.tools, {extras: ['beta']});
  applyPlan(c, plan); assert.equal(c.regions.visible, false); assert.equal(c.notes.visible, undefined); assert.equal(c.extras.tools.beta.visible, false);
  assert.deepEqual(planHiding(c, cleanToolPolicy(''), {switches: {regions: true, notes: true}}).groups, ['regions', 'notes']);
});

test('an array-shaped controls list (older cores) works too', () => {
  const list = Object.values(controls()).map(g => ({name: g.name, tools: Object.values(g.tools)}));
  const plan = planHiding(list, cleanToolPolicy({v: 1, groups: {walls: {show: false}, tokens: {tools: {ruler: false}}}}));
  applyPlan(list, plan); assert.equal(list.find(g => g.name === 'walls').visible, false); assert.equal(list.find(g => g.name === 'tokens').tools.find(t => t.name === 'ruler').visible, false);
});

test('lockout guards: a GM\'s Tokens group and Select tool are never hidden; docked controls keep Select', () => {
  const policy = cleanToolPolicy({v: 1, groups: {tokens: {show: false, others: 'hide'}, walls: {show: false}}});
  const protect = {groups: ['tokens'], tools: {tokens: ['select']}};
  const plan = planHiding(controls(), policy, {protect});
  assert.ok(!plan.groups.includes('tokens')); assert.deepEqual(plan.groups, ['walls']);
  assert.ok(!plan.tools.tokens?.includes('select')); assert.deepEqual(plan.tools.tokens, ['target', 'ruler', 'unconstrainedMovement']);
  const docked = planHiding(controls(), policy, {keepTokens: true});
  assert.ok(!docked.groups.includes('tokens')); assert.ok(!docked.tools.tokens?.includes('select'));
});

test('matrix editing keeps the draft in deviation form (defaults are removed) and the presets', () => {
  const p = cleanToolPolicy('');
  setToolShown(p, 'tokens', 'target', false); assert.deepEqual(p.groups.tokens.tools, {target: false});
  setToolShown(p, 'tokens', 'target', true); assert.deepEqual(p.groups, {}, 'back to the default leaves no trace');
  setGroupShow(p, 'walls', false); assert.equal(p.groups.walls.show, false); setGroupShow(p, 'walls', true); assert.deepEqual(p.groups, {});
  setOthers(p, 'drawings', 'hide'); setToolShown(p, 'drawings', 'select', true); assert.deepEqual(p.groups.drawings, {others: 'hide', tools: {select: true}});
  setOthers(p, 'drawings', 'show'); assert.deepEqual(p.groups, {}, 'explicit entries equal to the new default are dropped');
  const rows = matrixRows({profile: 'gm'}); const only = tokenToolsOnly(rows);
  assert.deepEqual(only.groups.tokens, {tools: {select: true, target: true, ruler: true}, others: 'hide'}); assert.equal(only.groups.walls.show, false); assert.ok(!only.groups.regions && !only.groups.notes, 'regions and notes follow the switches');
});

test('matrix rows: players do not get GM-only groups or tools; modules\' groups and tools are found live and labelled with Foundry\'s title', () => {
  const player = matrixRows({profile: 'player'}).map(r => r.id);
  assert.deepEqual(player, ['tokens', 'drawings', 'regions', 'notes']);
  assert.ok(!matrixRows({profile: 'player'})[0].tools.some(t => t.id === 'unconstrainedMovement'));
  const live = {...controls(), gizmo: {name: 'gizmo', title: 'GIZ.Title', tools: {a: {name: 'a', title: 'GIZ.A'}}}, tokens: {name: 'tokens', tools: {select: {name: 'select'}, findMy: {name: 'findMy', title: 'FM.Title'}}}};
  const rows = matrixRows({profile: 'gm', live, localize: s => `L:${s}`});
  assert.deepEqual(rows.find(r => r.id === 'gizmo').tools, [{id: 'a', label: 'L:GIZ.A', extra: true}]); assert.equal(rows.find(r => r.id === 'gizmo').label, 'L:GIZ.Title');
  assert.deepEqual(rows.find(r => r.id === 'tokens').tools.at(-1), {id: 'findMy', label: 'L:FM.Title', extra: true});
  assert.ok(matrixRows({profile: 'gm'}).some(r => r.id === 'templates'), 'listed for the GM with a note');
});
