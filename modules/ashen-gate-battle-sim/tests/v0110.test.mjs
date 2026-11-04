// 0.11.0: the targeting selectors "marked" and "lastAttacker", and spellPrefs.opener, are now evaluated. Synthetic [TEST] creatures; mocked Foundry shapes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {pickTarget, chooseAction} from '../scripts/ai.mjs';
import {readActions, createFoundryWorld} from '../scripts/foundry-world.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {creature, fakeWorld, setupFor, sword, breath, bow} from './fake-world.mjs';

const view = (list, extra = {}) => ({cellFt: 5, creatures: list, grid: openGrid(), lastTargets: new Map(), lastDamagedBy: new Map(), reachFor: () => new Map(), round: 1, ...extra});
const boom = () => { throw new Error('Flag scope ashen-gate-battle-sim is not valid or not currently active'); };

// ---------- marked ----------
test('marked: the target carrying this creature\'s concentration effect is chosen over a nearer one; marked by someone else does not count', () => {
  const me = creature('m', 'Warlock', 'a', {i: 0, j: 0}, {targeting: {order: [{by: 'marked'}, {by: 'nearest'}]}});
  const near = creature('n', 'Near', 'b', {i: 0, j: 1}), far = creature('f', 'Far', 'b', {i: 0, j: 5}, {markedBy: ['m']}), other = creature('o', 'Other', 'b', {i: 0, j: 3}, {markedBy: ['someone-else']});
  const p = pickTarget(me, [near, far, other], view([me, near, far, other]));
  assert.equal(p.target.id, 'f'); assert.match(p.why, /marked/);
  // nobody marked by this creature: the selector is skipped and the next one decides
  const none = pickTarget(me, [near, other], view([me, near, other]));
  assert.equal(none.target.id, 'n'); assert.doesNotMatch(none.why, /marked/);
  // a creature without the field (older snapshot) is simply not marked
  assert.equal(pickTarget(me, [near, {...far, markedBy: undefined}], view([me, near, far])).target.id, 'n');
});

// ---------- lastAttacker ----------
test('lastAttacker: the creature that last damaged this one is chosen; unknown or out of the pool skips the selector', () => {
  const me = creature('m', 'Brute', 'a', {i: 0, j: 0}, {targeting: {order: [{by: 'lastAttacker'}, {by: 'nearest'}]}});
  const near = creature('n', 'Near', 'b', {i: 0, j: 1}), far = creature('f', 'Far', 'b', {i: 0, j: 5});
  const v = view([me, near, far]); v.lastDamagedBy.set('m', 'f');
  const p = pickTarget(me, [near, far], v);
  assert.equal(p.target.id, 'f'); assert.match(p.why, /last hit it/);
  assert.equal(pickTarget(me, [near, far], view([me, near, far])).target.id, 'n', 'nobody has damaged it yet');
  assert.equal(pickTarget(me, [near], v).target.id, 'n', 'the last attacker is not a legal target now');
  const w = view([me, near, far]); w.lastDamagedBy.set('n', 'f');
  assert.equal(pickTarget(me, [near, far], w).target.id, 'n', 'what damaged someone else is not what damaged this one');
  const noMap = view([me, near, far]); delete noMap.lastDamagedBy;
  assert.equal(pickTarget(me, [near, far], noMap).target.id, 'n');
});
test('lastAttacker in a run: the engine records who damaged whom, and the next turn goes for that creature', async () => {
  // Round 1 in id order: a1 (the archer, far from b1, shoots c1), b1 acts next. b1 was never damaged by c1, but by a1, so it answers a1 although c1 is nearer.
  const archer = creature('a1', 'Archer', 'a', {i: 0, j: 0}, {options: [bow], hp: 100, maxHp: 100});
  const brute = creature('b1', 'Brute', 'b', {i: 0, j: 6}, {options: [sword, bow], hp: 100, maxHp: 100, targeting: {order: [{by: 'lastAttacker'}, {by: 'nearest'}]}});
  const guard = creature('c1', 'Guard', 'a', {i: 0, j: 5}, {options: [sword], hp: 100, maxHp: 100});
  const w = fakeWorld([archer, brute, guard], {rolls: Array(40).fill(15)});
  // the archer shoots the brute: make that its only legal target by putting the guard out of its sight
  const { events } = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  const firstHit = events.find(e => e.kind === 'attack' && e.actor.id === 'a1');
  assert.equal(firstHit.target.id, 'b1');
  const answer = events.find(e => e.kind === 'attack' && e.actor.id === 'b1');
  assert.equal(answer.target.id, 'a1', 'it answers the creature that hurt it, though the guard is nearer');
});
test('lastAttacker in a run: a miss (no damage) and a heal do not count', async () => {
  const archer = creature('a1', 'Archer', 'a', {i: 0, j: 0}, {options: [bow], hp: 100, maxHp: 100});
  const brute = creature('b1', 'Brute', 'b', {i: 0, j: 6}, {options: [sword, bow], hp: 100, maxHp: 100, targeting: {order: [{by: 'lastAttacker'}, {by: 'nearest'}]}});
  const guard = creature('c1', 'Guard', 'a', {i: 0, j: 5}, {options: [sword], hp: 100, maxHp: 100});
  const w = fakeWorld([archer, brute, guard], {rolls: Array(40).fill(1)});
  const { events } = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  const answer = events.find(e => e.kind === 'attack' && e.actor.id === 'b1');
  assert.equal(answer.target.id, 'c1', 'nobody damaged it, so the nearest');
  assert.doesNotMatch(answer.why, /last hit it/);
});

// ---------- the Foundry reader: markedBy and the opener category ----------
const mkActor = (id, {items = [], effects = [], statuses = []} = {}) => ({id, uuid: `Actor.${id}`, system: {attributes: {hp: {value: 20, max: 20, temp: 0}, ac: {value: 12}, movement: {speeds: {walk: 30}}}, abilities: {}}, items: new Map(items.map(i => [i.id, i])), effects, statuses: new Set(statuses), getRollData: () => ({})});
const hexItem = {id: 'hex', uuid: 'Actor.lock.Item.hex', name: 'Hex', type: 'spell', system: {level: 1, method: 'spell', prepared: 1, activities: new Map()}};
const conc = {id: 'conc', uuid: 'Actor.lock.ActiveEffect.conc', statuses: new Set(['concentrating']), flags: {dnd5e: {item: {id: 'hex', uuid: 'Actor.lock.Item.hex'}}}};
const hexOn = (over = {}) => ({id: 'e1', uuid: 'Actor.orc.ActiveEffect.e1', name: 'Hex', origin: 'Actor.lock.ActiveEffect.conc', statuses: new Set(), system: {origin: {activity: 'Actor.lock.Item.hex.Activity.a1', effect: 'Actor.lock.ActiveEffect.conc'}}, flags: {dnd5e: {dependentOn: 'Actor.lock.ActiveEffect.conc'}}, ...over});
const worldOf = actors => {
  const td = (id, a) => ({id, name: id, actor: a, x: 0, y: 0, width: 1, height: 1, actorLink: false});
  const scene = {id: 'S', tokens: new Map(actors.map(a => [a.id, td(a.id, a)])), grid: {distance: 5, getOffset: () => ({i: 0, j: 0}), getTopLeftPoint: () => ({x: 0, y: 0}), getCenterPoint: () => ({x: 0, y: 0})}};
  return createFoundryWorld({scene, parts: actors.map((a, i) => ({tokenId: a.id, side: i === 0 ? 'a' : 'b', params: {}})), rules: {}, env: {CONFIG: {DND5E: {healingTypes: {}}}}});
};
test('the world snapshot carries markedBy from dnd5e\'s own concentration links (Items and effects whose getFlag throws)', async () => {
  const lock = mkActor('lock', {items: [hexItem], effects: [conc], statuses: ['concentrating']});
  const orc = mkActor('orc', {effects: [hexOn()]}), elf = mkActor('elf', {effects: [hexOn({id: 'e2', uuid: 'Actor.elf.ActiveEffect.e2', flags: {dnd5e: {dependentOn: 'Actor.other.ActiveEffect.x'}}, system: {origin: {item: 'Actor.other.Item.zz'}}, origin: 'Actor.other.Item.zz'})]});
  const list = await worldOf([lock, orc, elf]).creatures();
  assert.deepEqual(list.find(c => c.id === 'orc').markedBy, ['lock']);
  assert.deepEqual(list.find(c => c.id === 'elf').markedBy, []);
  assert.deepEqual(list.find(c => c.id === 'lock').markedBy, []);
  // once the caster stops concentrating nothing is marked
  const calm = mkActor('lock', {items: [hexItem]});
  assert.deepEqual((await worldOf([calm, orc]).creatures()).find(c => c.id === 'orc').markedBy, []);
});
test('the world snapshot also counts an effect the sim itself applied from this creature\'s concentration spell', async () => {
  const lock = mkActor('lock', {items: [hexItem], statuses: ['concentrating']});
  const simFx = {id: 'e9', name: 'Held', flags: {'ashen-gate-battle-sim': {fx: {key: 'k', sourceId: 'lock', statuses: ['restrained'], concentration: true}}}, statuses: new Set(['restrained'])};
  const orc = mkActor('orc', {effects: [simFx]});
  assert.deepEqual((await worldOf([lock, orc]).creatures()).find(c => c.id === 'orc').markedBy, ['lock']);
  const notConc = {...simFx, flags: {'ashen-gate-battle-sim': {fx: {...simFx.flags['ashen-gate-battle-sim'].fx, concentration: false}}}};
  assert.deepEqual((await worldOf([lock, mkActor('orc', {effects: [notConc]})]).creatures()).find(c => c.id === 'orc').markedBy, []);
});
globalThis.Roll = class { constructor(f) { this.f = f; } evaluateSync({maximize}) { return {total: maximize ? 10 : 4}; } };
const act = (id, type, extra = {}) => [id, {id, type, activation: {type: 'action'}, range: {value: 60, units: 'ft'}, labels: {}, getRollData: () => ({}), ...extra}];
const spellOf = (id, name, acts, props = []) => ({id, name, type: 'spell', system: {level: 3, method: 'spell', prepared: 1, properties: new Set(props), activities: new Map(acts)}, effects: new Map([['f1', {id: 'f1', name: 'Fx', statuses: new Set(['paralyzed']), system: {changes: [{key: 'system.bonuses.abilities.save', type: 'add', value: '1'}]}}]])});
test('readActions gives each spell option its opener category from the dnd5e activity type', () => {
  const dmg = {parts: [{custom: {enabled: true, formula: '2d6'}}], onSave: 'half'};
  const items = [
    spellOf('s1', 'Hold Person', [act('a', 'save', {save: {ability: new Set(['wis']), dc: {value: 15}}, damage: {parts: [], onSave: 'none'}, effects: [{_id: 'f1', onSave: false}]})]),
    spellOf('s2', 'Fireball', [act('a', 'save', {save: {ability: new Set(['dex']), dc: {value: 15}}, damage: dmg})]),
    spellOf('s3', 'Fire Bolt', [act('a', 'attack', {actionType: 'rsak', damage: dmg})]),
    spellOf('s4', 'Cure Wounds', [act('a', 'heal', {healing: {custom: {enabled: true, formula: '2d8'}}, target: {affects: {type: 'creature'}}})]),
    spellOf('s5', 'Conjure Animals', [act('a', 'summon')])
  ];
  const r = readActions({items, system: {spells: {}}, getRollData: () => ({})});
  const by = n => r.options.find(o => o.name === n);
  assert.equal(by('Hold Person').opener, 'control'); assert.equal(by('Fireball').opener, 'attack'); assert.equal(by('Fire Bolt').opener, 'attack');
  assert.equal(by('Cure Wounds').opener, 'buff');
  assert.equal(by('Conjure Animals'), undefined, 'summons are not simulated, so there is no option for the opener to choose');
  // a weapon is not a spell option
  const w = readActions({items: [{id: 'w1', name: 'Dagger', type: 'weapon', system: {equipped: true, level: 0, range: {}, activities: new Map([act('a', 'attack', {actionType: 'mwak', damage: dmg, activation: {type: 'action'}})])}}], system: {spells: {}}, getRollData: () => ({})});
  assert.equal(w.options[0].opener, undefined);
});

// ---------- spellPrefs.opener ----------
const spell = (name, opener, over = {}) => ({...breath, key: name, name, leveled: true, kind: 'save', avg: 6, area: undefined, range: 60, opener, ...over});
const free = {...sword, name: 'Dagger', avg: 9, opener: undefined};
const foe = creature('f', 'Foe', 'b', {i: 0, j: 1}, {hp: 60, maxHp: 60});
const caster = (options, prefs, over = {}) => creature('m', 'Caster', 'a', {i: 0, j: 0}, {options, spellPrefs: prefs, params: {target: 'nearest', stance: 'aggressive', spells: 'nova', healBelow: 35, fleeAt: 0, prefer: 'any'}, ...over});
const hold = spell('Hold Person', 'control', {avg: 0, applies: [{statuses: ['paralyzed'], onSave: false}]}), bolt = spell('Lightning Bolt', 'attack', {avg: 28});
test('opener control: in round 1 a control spell wins over a stronger attack, and in round 2 the usual scoring returns', () => {
  const me = caster([free, hold, bolt], {opener: 'control'});
  assert.equal(chooseAction(me, view([me, foe], {round: 1}), 'action').option.name, 'Hold Person');
  assert.notEqual(chooseAction(me, view([me, foe], {round: 2}), 'action').option.name, 'Hold Person');
  const plain = caster([free, hold, bolt], undefined);
  assert.equal(chooseAction(plain, view([plain, foe], {round: 1}), 'action').option.name, 'Lightning Bolt', 'without the flag nothing changes');
});
test('opener attack: an attack-category spell wins over a stronger control spell in round 1; no match leaves the choice alone', () => {
  const strongControl = spell('Slow', 'control', {avg: 40});
  const me = caster([free, strongControl, bolt], {opener: 'attack'});
  assert.equal(chooseAction(me, view([me, foe], {round: 1}), 'action').option.name, 'Lightning Bolt');
  const noMatch = caster([free, bolt], {opener: 'control'});
  assert.equal(chooseAction(noMatch, view([noMatch, foe], {round: 1}), 'action').option.name, 'Lightning Bolt', 'no control spell is usable, so the usual choice stands');
});
test('opener respects avoid, Never, Conserve, keepConcentration and a prefer entry with when "opener"', () => {
  const noAvoid = caster([free, hold, bolt], {opener: 'control', avoid: ['Hold Person']});
  assert.equal(chooseAction(noAvoid, view([noAvoid, foe]), 'action').option.name, 'Lightning Bolt', 'avoid removes the control spell first');
  const never = caster([free, hold, bolt], {opener: 'control'}, {params: {target: 'nearest', stance: 'aggressive', spells: 'never', healBelow: 35, fleeAt: 0, prefer: 'any'}});
  assert.equal(chooseAction(never, view([never, foe]), 'action').option.name, 'Dagger', '"Never use leveled spells" is stronger');
  // Conserve: a leveled control spell worth little is not cast just because it opens; one worth over 1.5 times the free option still is
  const conserve = o => caster([free, o, bolt], {opener: 'control'}, {params: {target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 35, fleeAt: 0, prefer: 'any'}});
  assert.notEqual(chooseAction(conserve(hold), view([conserve(hold), foe]), 'action').option.name, 'Hold Person');
  const big = spell('Slow', 'control', {avg: 30});
  assert.equal(chooseAction(conserve(big), view([conserve(big), foe]), 'action').option.name, 'Slow');
  const keeping = caster([free, spell('Hold Person', 'control', {avg: 0, concentration: true, applies: [{statuses: ['paralyzed'], onSave: false}]}), bolt], {opener: 'control'}, {concentrating: true});
  assert.equal(chooseAction(keeping, view([keeping, foe]), 'action').option.name, 'Lightning Bolt', 'it keeps its concentration');
  // a prefer entry with when "opener" that is usable decides, not the opener category
  const decided = caster([free, hold, bolt], {opener: 'control', prefer: [{spell: 'Lightning Bolt', when: 'opener'}]});
  assert.equal(chooseAction(decided, view([decided, foe]), 'action').option.name, 'Lightning Bolt');
  // an anytime preference only narrows within the opener category
  const anytime = caster([free, hold, bolt], {opener: 'control', prefer: [{spell: 'Lightning Bolt', when: 'anytime'}]});
  assert.equal(chooseAction(anytime, view([anytime, foe]), 'action').option.name, 'Hold Person');
});
test('opener buff: a buff spell is used in round 1 instead of attacking; later rounds, Never and a "when opener" preference leave the usual choice', () => {
  const bless = {key: 'bless', name: 'Bless', kind: 'buff', slot: 'action', melee: false, range: 30, leveled: true, avg: 0, affordable: true, opener: 'buff', concentration: true,
    buff: {mode: 'effect', parts: {attack: 2.5, damage: 0, ac: 0, magical: 0, advantage: false}, rounds: 10, understood: ['+1d4 to attacks and saves'], ignored: [], concentration: true, effectNames: ['Bless'], profileId: 'x'}};
  const ally = creature('al', 'Ally', 'a', {i: 0, j: 2}, {hp: 20, maxHp: 20});
  const me = caster([free, bless], {opener: 'buff'}, {fx: []});
  const v = (round, list = [me, ally, foe]) => view(list, {round, ai: {useEffects: true}});
  const r1 = chooseAction(me, v(1), 'action');
  if (r1.option.name !== 'Bless') assert.fail(`expected Bless, got ${r1.option.name}: ${r1.why}`);
  assert.match(r1.why, /opens with a buff/);
  assert.equal(chooseAction(me, v(2), 'action').option.name, 'Dagger');
  const never = caster([free, bless], {opener: 'buff'}, {params: {target: 'nearest', stance: 'aggressive', spells: 'never', healBelow: 35, fleeAt: 0, prefer: 'any'}});
  assert.notEqual(chooseAction(never, v(1, [never, ally, foe]), 'action').option.name, 'Bless');
  const conserve = caster([free, bless], {opener: 'buff'}, {params: {target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 35, fleeAt: 0, prefer: 'any'}});
  assert.equal(chooseAction(conserve, v(1, [conserve, ally, foe]), 'action').option.name, 'Dagger', 'Conserve: a leveled buff worth less than 1.5 times the free attack does not open');
  const avoided = caster([free, bless], {opener: 'buff', avoid: ['Bless']});
  assert.equal(chooseAction(avoided, v(1, [avoided, ally, foe]), 'action').option.name, 'Dagger');
  const decided = caster([{...free, name: 'Shocking Grasp'}, bless], {opener: 'buff', prefer: [{spell: 'Shocking Grasp', when: 'opener'}]});
  assert.equal(chooseAction(decided, v(1, [decided, ally, foe]), 'action').option.name, 'Shocking Grasp');
});
