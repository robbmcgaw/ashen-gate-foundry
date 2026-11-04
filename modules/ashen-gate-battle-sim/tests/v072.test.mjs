// Battle Sim 0.7.2: areas never drop a nearly-dead ally. Synthetic [TEST] data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseAction, evaluate, allyBlockers} from '../scripts/ai.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {normalizeSetup, DEFAULT_RULES} from '../scripts/plan.mjs';
import {creature, sword} from './fake-world.mjs';

const wave = {key: 'wave', name: 'Thunderwave', kind: 'save', slot: 'action', melee: false, range: 0, leveled: true, avg: 14, saveDc: 14, saveAbility: 'con', onSave: 'half', affordable: true, area: {shape: 'sphere', size: 15, origin: 'self'}};
const cubeWave = {...wave, key: 'cube', name: 'Cube Wave', area: {shape: 'cube', size: 15, origin: 'self'}};
// The self-centred sphere has exactly one placement (everything within 15 ft), which makes the scenarios deterministic.
const ff = (over = {}) => ({avoid: true, weight: 1, margin: 20, ...over});
const view = (list, f = ff()) => ({cellFt: 5, creatures: list, grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map(), friendlyFire: f});
const foe = (id, i, j) => creature(id, id, 'b', {i, j}, {saves: {con: 0}, hp: 40, maxHp: 40});
const caster = () => creature('m', 'FaceStomper', 'a', {i: 0, j: 0}, {options: [{...sword, melee: true, avg: 3, toHit: 2}, wave], params: {target: 'nearest', stance: 'aggressive', spells: 'always', healBelow: 0, fleeAt: 0, prefer: 'any'}});

test('the log scenario: Thunderwave catching two enemies and an ally at 4 HP is skipped, with a Why', () => {
  const me = caster();
  const e1 = foe('e1', 1, 0), e2 = foe('e2', 1, 1);
  const ally = creature('b', 'Belwar Pickshine', 'a', {i: 0, j: 1}, {hp: 4, maxHp: 30, saves: {con: 0}});
  const v = view([me, e1, e2, ally]);
  const old = chooseAction(me, view([me, e1, e2, ally], ff({neverDrop: false})), 'action');
  assert.equal(old.option.key, 'wave', 'with the rule off the area is still chosen (the 0.7.1 behaviour)');
  const now = chooseAction(me, v, 'action');
  assert.notEqual(now.option.key, 'wave');
  assert.match(now.why, /FaceStomper skips Thunderwave: it could drop Belwar Pickshine \(4 HP\)/);
});

test('an area that only hits enemies is unchanged', () => {
  const me = caster();
  const e1 = foe('e1', 1, 0), e2 = foe('e2', 1, 1), healthy = creature('b', 'Belwar', 'a', {i: 5, j: 5}, {hp: 4, maxHp: 30});
  const on = chooseAction(me, view([me, e1, e2, healthy]), 'action');
  const off = chooseAction(me, view([me, e1, e2, healthy], ff({neverDrop: false})), 'action');
  assert.equal(on.option.key, 'wave');
  assert.equal(on.ev, off.ev);
  assert.doesNotMatch(on.why, /skips/);
});

test('a healthy ally in the area still counts by weight and margin, as before', () => {
  const me = caster();
  const e1 = foe('e1', 1, 0), e2 = foe('e2', 1, 1), e3 = foe('e3', 2, 0);
  const ally = creature('b', 'Belwar', 'a', {i: 0, j: 1}, {hp: 40, maxHp: 40, saves: {con: 0}});
  const a = evaluate(me, wave, e1, view([me, e1, e2, e3, ally]));
  const b = evaluate(me, wave, e1, view([me, e1, e2, e3, ally], ff({neverDrop: false})));
  assert.equal(a.ev, b.ev);
  assert.ok(a.why.includes('1 ally'));
});

test('a placement that avoids the weak ally is still used', () => {
  const me = caster();
  const e1 = foe('e1', 1, 0), e2 = foe('e2', 1, 1);
  const ally = creature('b', 'Belwar', 'a', {i: 0, j: 3}, {hp: 4, maxHp: 30, saves: {con: 0}});
  const r = evaluate(me, cubeWave, e1, view([me, e1, e2, ally]));
  assert.ok(r && !r.placement.targets.some(t => t.id === 'b'));
});

test('HP exactly at the average counts; one above does not; a damage-only area and a no-damage area', () => {
  const me = caster();
  const mk = hp => [creature('b', 'Belwar', 'a', {i: 0, j: 1}, {hp, maxHp: 30}), foe('e', 1, 0)];
  assert.equal(allyBlockers(me, wave, mk(14), {}).length, 1);
  assert.equal(allyBlockers(me, wave, mk(15), {}).length, 0);
  assert.equal(allyBlockers(me, {...wave, kind: 'damage', saveDc: undefined}, mk(10), {}).length, 1);
  assert.equal(allyBlockers(me, {...wave, avg: 0}, mk(1), {}).length, 0, 'no damage, nothing to drop');
  assert.equal(allyBlockers(me, {...wave, area: undefined}, mk(1), {}).length, 0, 'not an area');
});

test('dying allies at 0 HP exclude the area unless allowed; stable and dead are not counted', () => {
  const me = caster();
  const t = state => [creature('b', 'Belwar', 'a', {i: 0, j: 1}, {hp: 0, maxHp: 30, state}), foe('e', 1, 0)];
  assert.equal(allyBlockers(me, wave, t('down'), {}).length, 1);
  assert.equal(allyBlockers(me, wave, t('down'), {allowDowned: true}).length, 0);
  assert.equal(allyBlockers(me, wave, t('stable'), {}).length, 0);
  assert.equal(allyBlockers(me, wave, t('dead'), {}).length, 0);
  const e = foe('e', 1, 0), d = creature('b', 'Belwar', 'a', {i: 0, j: 1}, {hp: 0, maxHp: 30, state: 'down'});
  assert.equal(evaluate(me, wave, e, view([me, e, d])), null);
  assert.ok(evaluate(me, wave, e, view([me, e, d], ff({allowDowned: true}))));
});

test('enemies at low HP never block, and the caster is never its own blocker', () => {
  const me = creature('m', 'FaceStomper', 'a', {i: 0, j: 0}, {hp: 2, maxHp: 30, options: [wave]});
  const weakFoe = creature('e', 'e', 'b', {i: 1, j: 0}, {hp: 1, maxHp: 30, saves: {con: 0}});
  assert.ok(evaluate(me, wave, weakFoe, view([me, weakFoe])));
});

test('the rules: defaults, normalisation and a plain-language switch', () => {
  assert.equal(DEFAULT_RULES.neverDropAlly, true);
  assert.equal(DEFAULT_RULES.allowDownedAllyHits, false);
  const r = normalizeSetup({rules: {neverDropAlly: false, allowDownedAllyHits: true}}, []).rules;
  assert.equal(r.neverDropAlly, false); assert.equal(r.allowDownedAllyHits, true);
  const d = normalizeSetup({rules: {}}, []).rules;
  assert.equal(d.neverDropAlly, true); assert.equal(d.allowDownedAllyHits, false);
});
