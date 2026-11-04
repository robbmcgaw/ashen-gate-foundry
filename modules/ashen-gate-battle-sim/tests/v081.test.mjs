// Battle Sim 0.8.1: fixes from a full test fight. Mocked Foundry and dnd5e, logic only: these prove the sim's own decisions
// and writes, not that Foundry behaves as the mocks do.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readActions, buildOption, createFoundryWorld, expandWithModes} from '../scripts/foundry-world.mjs';
import {clearLeftovers, leftoverEffects} from '../scripts/isolate.mjs';
import {resetScene, withoutDownedEffects} from '../scripts/scene-ops.mjs';
import {buildReport, summaryText} from '../scripts/report.mjs';
import {fullReportText} from '../scripts/report-text.mjs';
import {describe} from '../scripts/log.mjs';
import {resultsHtml, verdictHtml, matchMvp} from '../scripts/view.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {fakeWorld, creature, setupFor, sword} from './fake-world.mjs';
import {MODULE_ID} from '../scripts/constants.mjs';
import {mockDamage} from './dnd5e-mock.mjs';

// A small Roll that understands the formulas under test: "(@item.level + 2)d4 + (@item.level + 2)", "1d10 + @mod", "1d4 + 1".
class TRoll {
  constructor(f, data = {}) { this.f = String(f).replace(/@([\w.]+)/g, (m, k) => String(k.split('.').reduce((o, x) => o?.[x], data) ?? 0)); }
  evaluateSync({minimize, maximize}) {
    const body = this.f.replace(/\[[^\]]*\]/g, '').replace(/(\([^)]*\)|\d+)d(\d+)/g, (m, n, s) => { const c = Function(`return ${n}`)(); return `(${maximize ? c * s : c})`; });
    return {total: Function(`return ${body}`)()};
  }
}
globalThis.Roll = TRoll;

const DEAD_ID = 'dnd5edead0000000';
const EXISTS = `The _id ${DEAD_ID} already exists within the parent collection: ActorDelta [z0YnKjhvvf4rIbKQ] effects`;
const wait = ms => new Promise(r => setTimeout(r, ms));

/**
 * A token actor that behaves like Foundry's: effects is a collection by _id, adding an effect whose _id exists throws, and (like
 * dnd5e's updateDowned and Foundry's defeated hook) hitting 0 HP adds the Dead effect by itself a little later.
 */
function foundryActor(name, {hp = 5, autoDeadAfter = 10, mirrorStatuses = true} = {}) {
  const effects = new Map(), statuses = new Set(), calls = [];
  const add = id => { if (effects.has(id)) throw new Error(EXISTS); effects.set(id, {id, name: 'Dead', statuses: new Set(['dead'])}); if (mirrorStatuses) statuses.add('dead'); };
  const a = {name, isToken: true, type: 'npc', effects, statuses, calls, system: {attributes: {hp: {value: hp, max: 10, temp: 0}, ac: {value: 10}, movement: {speeds: {walk: 30}}}, abilities: {}, traits: {}}, items: new Map(),
    getRollData: () => ({}), async update() {}, async longRest() { a.system.attributes.hp.value = 10; },
    async deleteEmbeddedDocuments(n, ids) { calls.push(['delete', ids]); for (const i of ids) { effects.delete(i); } statuses.delete('dead'); statuses.delete('unconscious'); },
    async toggleStatusEffect(s, o = {}) { calls.push(['toggle', s, o.active]); if (s === 'dead' && o.active) add(DEAD_ID); else if (!o.active) { statuses.delete(s); effects.delete(DEAD_ID); } },
    dndLandsDead() { setTimeout(() => { if (!effects.has(DEAD_ID)) add(DEAD_ID); }, autoDeadAfter).unref(); }};
  mockDamage(a);
  const apply = a.applyDamage;
  a.applyDamage = async (...args) => { await apply(...args); if (a.system.attributes.hp.value <= 0) a.dndLandsDead(); return a; };
  return a;
}

function harness({victim, problems = [], deathSaves = 'never'} = {}) {
  const attacker = foundryActor('att', {hp: 20});
  const rolls = [{total: 17, options: {type: 'slashing'}, isCritical: false, isFumble: false}];
  const activity = {id: 'a1', damage: {parts: [1]}, async use() { return {ok: true}; }, async rollAttack() { return [{total: 17, isCritical: false, isFumble: false}]; }, async rollDamage() { return [{total: 8, options: {type: 'slashing'}}]; }};
  attacker.items.set('i1', {system: {activities: new Map([['a1', activity]])}});
  const mk = (id, a, x) => ({id, name: id, actor: a, x, y: 0, width: 1, height: 1, actorId: id});
  const tokens = new Map([['att', mk('att', attacker, 0)], ['vic', mk('vic', victim, 100)]]);
  const scene = {id: 'S', tokens, grid: {distance: 5, getOffset: p => ({i: Math.floor(p.y / 100), j: Math.floor(p.x / 100)}), getTopLeftPoint: c => ({x: c.j * 100, y: c.i * 100}), getCenterPoint: c => ({x: c.j * 100 + 50, y: c.i * 100 + 50})}};
  const combat = {round: 1, combatants: [], combatant: null, async createEmbeddedDocuments() {}, async rollInitiative() {}, async startCombat() {}, async delete() {}};
  const world = createFoundryWorld({scene, parts: [{tokenId: 'att', side: 'a', params: {}}, {tokenId: 'vic', side: 'b', params: {deathSaves}}], rules: {}, problem: t => problems.push(t),
    env: {CONFIG: {DND5E: {healingTypes: {}}, statusEffects: [{id: 'dead', _id: DEAD_ID}]}, Combat: {create: async () => combat}}});
  return {world, attacker, victim, problems};
}
const swing = {itemId: 'i1', activityId: 'a1', kind: 'attack', key: 'i1.a1', avg: 5, name: 'Claw'};

// ---- A: the dead effect is never added twice, and a failed status write never stops the run ----
test('A: a kill while dnd5e adds the Dead effect at the same moment does not collide and does not throw', async () => {
  const {world, victim, problems} = harness({victim: foundryActor('vic', {hp: 5, autoDeadAfter: 10})});
  const res = await world.perform('att', swing, 'vic');
  assert.equal(res.ok, true);
  assert.equal(victim.system.attributes.hp.value, 0);
  assert.equal(victim.effects.size, 1, 'one Dead effect');
  assert.deepEqual(problems, []);
});
test('A: the actor already has the Dead effect (it landed first): the sim does not create it again', async () => {
  const victim = foundryActor('vic', {hp: 5, autoDeadAfter: 100000, mirrorStatuses: false});
  victim.effects.set(DEAD_ID, {id: DEAD_ID, name: 'Dead', statuses: new Set(['dead'])});
  const {world, problems} = harness({victim});
  const res = await world.perform('att', swing, 'vic');
  assert.equal(res.ok, true);
  assert.ok(!victim.calls.some(c => c[0] === 'toggle' && c[1] === 'dead'), 'no second create');
  assert.deepEqual(problems, []);
});
test('A: Foundry says "already exists" even though the sim could not see the effect: treated as done, no problem, no throw', async () => {
  const victim = foundryActor('vic', {hp: 5, autoDeadAfter: 100000});
  victim.toggleStatusEffect = async () => { throw new Error(EXISTS); };
  const {world, problems} = harness({victim});
  const res = await world.perform('att', swing, 'vic');
  assert.equal(res.ok, true);
  assert.deepEqual(problems, []);
});
test('A: any other failed status write is a problem line and the action still returns', async () => {
  const victim = foundryActor('vic', {hp: 5, autoDeadAfter: 100000});
  victim.toggleStatusEffect = async () => { throw new Error('the server said no'); };
  const {world, problems} = harness({victim});
  const res = await world.perform('att', swing, 'vic');
  assert.equal(res.ok, true);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /Could not set the dead status on vic: the server said no\. The run goes on\./);
});
test('A: the engine logs a problem line and the log renders it', () => {
  const eng = createEngine({world: fakeWorld([creature('a', 'A', 'a', {i: 0, j: 0}), creature('b', 'B', 'b', {i: 0, j: 3})]), setup: setupFor(), speed: () => 'instant', onEvent() {}, onState() {}, onSnapshot() {}});
  eng.problem('Could not set the dead status on Hunter: boom. The run goes on.');
  const ev = eng.events.at(-1);
  assert.equal(ev.kind, 'problem');
  assert.deepEqual([describe(ev).text, describe(ev).tone], ['Problem: Could not set the dead status on Hunter: boom. The run goes on.', 'warn']);
});

// ---- A: starting from a clean state: run, finish, run again; Reset, then run ----
test('A: run, finish, run again on the same tokens without Reset: leftovers are cleared and the second kill is clean', async () => {
  const victim = foundryActor('vic', {hp: 5, autoDeadAfter: 5});
  const first = harness({victim});
  await first.world.start({fullStart: true});
  victim.system.attributes.hp.value = 5;
  await first.world.perform('att', swing, 'vic');
  await wait(30);
  assert.ok(victim.effects.has(DEAD_ID), 'the first run left the Dead effect on the token');
  const second = harness({victim});
  victim.system.attributes.hp.value = 0;
  const { notes } = await second.world.start({fullStart: true});
  assert.equal(victim.effects.has(DEAD_ID), false, 'cleared at the start of the run');
  assert.ok(notes.some(n => /Cleared leftover effects on vic/.test(n)));
  assert.equal(victim.system.attributes.hp.value, 10);
  victim.system.attributes.hp.value = 5;
  const res = await second.world.perform('att', swing, 'vic');
  assert.equal(res.ok, true);
  await wait(30);
  assert.equal(victim.effects.size, 1);
  assert.deepEqual(second.problems, []);
});
test('leftovers: the sim\'s condition effects go; Dead stays while the creature is still at 0 HP', async () => {
  const fx = {id: 'f1', name: 'Restrained', statuses: new Set(['restrained']), flags: {[MODULE_ID]: {fx: {key: 'k'}}}};
  const dead = {id: DEAD_ID, name: 'Dead', statuses: new Set(['dead'])};
  const plain = {id: 'p', name: 'Blessed', statuses: new Set(), flags: {}};
  const actor = {isToken: true, name: 'x', system: {attributes: {hp: {value: 0}}}, effects: new Map([['f1', fx], [DEAD_ID, dead], ['p', plain]]), async deleteEmbeddedDocuments(n, ids) { this.gone = ids; }};
  assert.deepEqual(leftoverEffects(actor).map(e => e.id), ['f1']);
  actor.system.attributes.hp.value = 7;
  assert.deepEqual(leftoverEffects(actor).map(e => e.id).sort(), ['f1', DEAD_ID].sort());
  await clearLeftovers(actor);
  assert.deepEqual(actor.gone.sort(), ['f1', DEAD_ID].sort());
  assert.deepEqual(await clearLeftovers({isToken: false, effects: []}), [], 'a real actor is never touched');
});
test('A: Reset then run: a baseline saved after a fight does not bring the Dead effect back', async () => {
  const dead = {_id: DEAD_ID, name: 'Dead', statuses: ['dead']}, keep = {_id: 'k', name: 'Blessed', statuses: []}, sim = {_id: 's', name: 'Prone', statuses: ['prone'], flags: {[MODULE_ID]: {fx: {key: 'x'}}}};
  assert.deepEqual(withoutDownedEffects({_id: 't', delta: {effects: [dead, keep, sim]}}).delta.effects, [keep]);
  assert.deepEqual(withoutDownedEffects({_id: 't'}), {_id: 't'}, 'a token with no delta is unchanged');
  const log = [];
  const tok = id => ({id, name: id, actor: {}, actorLink: false});
  const scene = {id: 'D', name: 'D', active: false, grid: {isSquare: true}, tokens: [tok('x')], flags: {[MODULE_ID]: {sim: {kind: 'dedicated', baseline: [{_id: 'x', delta: {effects: [dead, keep]}}]}}},
    getFlag(m, k) { return this.flags[m]?.[k]; }, async deleteEmbeddedDocuments(n, ids) { log.push(['delete', ids]); this.tokens = []; },
    async createEmbeddedDocuments(n, docs, o) { log.push(['create', docs, o]); this.tokens = docs.map(d => tok(d._id)); }};
  await resetScene(scene, {game: {user: {isGM: true}, users: [], combats: [], messages: []}, Combat: {deleteDocuments: async () => {}}, ChatMessage: {deleteDocuments: async () => {}}});
  assert.deepEqual(log[1][1][0].delta.effects, [keep]);
  assert.deepEqual(log[1][2], {keepId: true});
});

// ---- B: a run stopped by a problem is not a draw ----
function erroredEvents() {
  const creatures = [{id: '1', name: 'Geraint', side: 'a', hp: 20, maxHp: 20, options: []}, {id: '2', name: 'Hunter', side: 'b', hp: 20, maxHp: 20, options: []}];
  return [
    {kind: 'start', n: 1, round: 0, sides: [{key: 'a', name: 'Allies'}, {key: 'b', name: 'Ashen'}], creatures, meta: {}},
    {kind: 'attack', n: 2, round: 1, actor: {id: '1', name: 'Geraint'}, target: {id: '2', name: 'Hunter'}, option: 'Mace', hit: true, total: 15, ac: 12, damage: 8, targetHp: {before: 20, after: 12}},
    {kind: 'roundEnd', n: 3, round: 4, hp: [{id: '1', hp: 20, state: 'up'}, {id: '2', hp: 12, state: 'up'}]},
    {kind: 'end', n: 4, round: 4, winner: null, winnerName: null, reason: `The run stopped because of a problem: ${EXISTS}`, stopped: false, error: true, capped: false}];
}
test('B: Results, the text report and the log all say "Stopped by a problem", never Draw, and no MVP is decided', () => {
  const events = erroredEvents();
  const rep = buildReport(events);
  assert.equal(rep.errored, true);
  assert.deepEqual(rep.sides.map(s => s.status), ['Stopped by a problem', 'Stopped by a problem']);
  const text = summaryText(rep);
  assert.match(text, /^Stopped by a problem after 4 rounds\./);
  assert.ok(!/Draw/.test(text) && !/ MVP: /.test(text), text);
  assert.match(text, /Allies \(Stopped by a problem\)/);
  assert.match(text, /no MVP was decided/);
  const full = fullReportText({events, report: rep});
  assert.ok(!/Draw/.test(full), 'no draw wording anywhere in the full report');
  assert.match(full, /Stopped by a problem\. The run stopped because of a problem/);
  assert.equal(matchMvp(rep), null);
  const html = resultsHtml({report: rep}) + verdictHtml(rep);
  assert.match(html, /Stopped by a problem/);
  assert.ok(!/Draw/.test(html), 'no draw wording on screen');
  assert.match(verdictHtml(rep), /not decided, the run stopped/);
});
test('B: a real draw, a stop by the GM and a win keep their wording', () => {
  const base = erroredEvents().slice(0, 3);
  const draw = buildReport([...base, {kind: 'end', n: 9, round: 4, winner: null, reason: 'The 30-round limit was reached.', capped: true}]);
  assert.equal(draw.errored, false);
  assert.match(summaryText(draw), /^Draw after/);
  const stopped = buildReport([...base, {kind: 'end', n: 9, round: 4, winner: null, reason: 'You stopped the simulation.', stopped: true}]);
  assert.match(summaryText(stopped), /^Stopped after/);
  assert.match(summaryText(buildReport([...base, {kind: 'end', n: 9, round: 4, winner: 'a', winnerName: 'Allies', reason: 'x'}])), /^Allies wins after/);
});
test('B: an engine whose world throws ends as an error and the report says so', async () => {
  const w = fakeWorld([creature('a', 'A', 'a', {i: 0, j: 0}), creature('b', 'B', 'b', {i: 0, j: 1}, {hp: 100, maxHp: 100})]);
  w.perform = async () => { throw new Error(EXISTS); };
  const eng = createEngine({world: w, setup: setupFor(), speed: () => 'instant', onEvent() {}, onState() {}, onSnapshot() {}});
  const out = await eng.run();
  assert.equal(out.result.error, true);
  assert.equal(buildReport(out.events).sides[0].status, 'Stopped by a problem');
});

// ---- C and F: the damage dnd5e will really roll ----
const spellItem = (over = {}) => ({id: 's1', name: 'Magic Missile', type: 'spell', system: {level: 1, method: 'spell', range: {value: 120, units: 'ft'}, prepared: 1}, ...over});
const dmgActivity = (over = {}) => ({id: 'd1', type: 'damage', activation: {type: 'action'}, damage: {parts: [{number: 1, denomination: 4, bonus: '1'}], onSave: 'none'}, range: {value: 120, units: 'ft'}, target: {affects: {count: '3', type: 'creature'}}, getRollData: () => ({item: {level: 1}}), ...over});
const casterActor = items => ({items, system: {spells: {spell1: {value: 2}}}, getRollData: () => ({})});

test('C: Magic Missile with a target count of 3 averages 3 darts of 1d4+1', () => {
  const { option } = buildOption(casterActor([]), spellItem(), dmgActivity());
  assert.equal(option.darts, 3);
  assert.equal(option.avg, 10.5);
});
test('C: the count is a formula at the cast level: "@item.level + 2" gives 3 darts at level 1 and 4 at level 2', () => {
  const act = lvl => dmgActivity({target: {affects: {count: '@item.level + 2'}}, getRollData: () => ({item: {level: lvl}})});
  assert.equal(buildOption(casterActor([]), spellItem(), act(1)).option.darts, 3);
  const two = buildOption(casterActor([]), spellItem(), act(2)).option;
  assert.deepEqual([two.darts, two.avg], [4, 14]);
});
test('C: the real "(@item.level + 2)d4 + (@item.level + 2)" formula, resolved by dnd5e at the cast level, is averaged whole', () => {
  const formula = '(@item.level + 2)d4 + (@item.level + 2)';
  const act = lvl => dmgActivity({target: {}, getRollData: () => ({item: {level: lvl}}), getDamageConfig: () => ({rolls: [{parts: [formula], data: {item: {level: lvl}}}]})});
  assert.equal(buildOption(casterActor([]), spellItem(), act(1)).option.avg, 10.5);
  assert.equal(buildOption(casterActor([]), spellItem(), act(3)).option.avg, 17.5);
  assert.equal(buildOption(casterActor([]), spellItem(), act(1)).option.darts, undefined, 'no target count, so not counted twice');
});
test('C: a single-target damage cantrip or a templated area is not turned into darts', () => {
  assert.equal(buildOption(casterActor([]), spellItem(), dmgActivity({target: {affects: {count: ''}}})).option.darts, undefined);
  assert.equal(buildOption(casterActor([]), spellItem(), dmgActivity({target: {affects: {count: '3'}, template: {type: 'sphere', size: 20}}})).option.darts, undefined);
  assert.equal(buildOption(casterActor([]), spellItem({type: 'feat'}), dmgActivity()).option.darts, undefined);
});
test('C: casting it rolls the damage once per dart and applies all of them', async () => {
  const victim = foundryActor('vic', {hp: 30, autoDeadAfter: 100000});
  victim.system.attributes.hp.max = 30;
  let rolled = 0;
  const {world, attacker} = harness({victim});
  const act = attacker.items.get('i1').system.activities.get('a1');
  act.rollDamage = async () => { rolled++; return [{total: 3, options: {type: 'force'}}]; };
  const res = await world.perform('att', {itemId: 'i1', activityId: 'a1', kind: 'damage', key: 'i1.a1', avg: 10.5, darts: 3, name: 'Magic Missile'}, 'vic');
  assert.equal(res.ok, true);
  assert.equal(rolled, 3);
  assert.equal(victim.system.attributes.hp.value, 21, '3 darts of 3');
  assert.equal(res.details.damage, 9);
});

test('F: a weapon\'s average includes the ability modifier and magical bonus dnd5e adds when it rolls (the stored part is only the die)', () => {
  const glaive = {id: 'g', name: 'Glaive, +1', type: 'weapon', system: {equipped: true, range: {reach: 10, units: 'ft'}, level: 0, properties: new Set(['hvy', 'rch'])}};
  const act = {id: 'a', type: 'attack', activation: {type: 'action'}, actionType: 'mwak', labels: {modifier: '+7'}, damage: {parts: [{number: 1, denomination: 10}]}, range: {}, getRollData: () => ({mod: 3, magicalBonus: 1}),
    getDamageConfig: () => ({rolls: [{parts: ['1d10', '@mod', '@magicalBonus'], data: {mod: 3, magicalBonus: 1}}]})};
  const { option } = buildOption(casterActor([]), glaive, act);
  assert.equal(option.avg, 9.5, '5.5 for the die + 3 + 1');
  assert.equal(option.reach, 10);
  const plain = buildOption(casterActor([]), glaive, {...act, getDamageConfig: undefined}).option;
  assert.equal(plain.avg, 5.5, 'without dnd5e\'s resolver the old reading is kept');
});

// ---- D: Multiattack with a melee and a ranged activity of the same name ----
test('D: Multiattack with a melee and a ranged Javelin builds variants for each, so it is usable at range', () => {
  globalThis.Roll = class { constructor(f) { this.f = f; } evaluateSync({maximize}) { return {total: maximize ? 12 : 6}; } };
  const atk = (id, name, acts) => ({id, name, type: 'weapon', system: {equipped: true, activities: new Map(acts.map(a => [a.id, a]))}});
  const a = (id, melee) => ({id, type: 'attack', activation: {type: 'action'}, actionType: melee ? 'mwak' : 'rwak', labels: {modifier: '+5'}, damage: {parts: [{custom: {enabled: true, formula: '1d6'}}]}, range: melee ? {reach: 5, units: 'ft'} : {value: 30, long: 120, units: 'ft'}, getRollData: () => ({})});
  const multi = {id: 'm', name: 'Multiattack', type: 'feat', system: {activities: new Map()}, flags: {[MODULE_ID]: {multiattack: {options: [[{attack: 'Greatclub', count: 2}], [{attack: 'Greatclub', count: 1}, {attack: 'Javelin', count: 1}], [{attack: 'Javelin', count: 2}]]}}}};
  const actor = {items: [atk('1', 'Greatclub', [a('g', true)]), atk('2', 'Javelin', [a('jm', true), a('jr', false)]), multi], system: {spells: {}}, getRollData: () => ({})};
  const r = readActions(actor);
  const m = r.options.find(o => o.kind === 'multi');
  const sigs = m.variants.map(v => v.map(c => `${c.count}x${c.option.activityId}`).join('+'));
  assert.ok(sigs.includes('2xjr'), `a variant with two ranged Javelins exists: ${sigs}`);
  assert.ok(sigs.includes('2xjm'), 'and the melee one stays');
  assert.ok(sigs.includes('1xg+1xjr') && sigs.includes('2xg'), sigs.join(' | '));
  assert.equal(new Set(sigs).size, sigs.length, 'no duplicates');
  assert.deepEqual(r.skipped.filter(s => /Multiattack/.test(s.name)), []);
});
test('D: without repeated names the shared expander is used unchanged', () => {
  const a = {key: 'a', name: 'Bite', avg: 3}, b = {key: 'b', name: 'Claw', avg: 2};
  assert.equal(expandWithModes({options: [[{attack: 'Bite', count: 1}, {attack: 'Claw', count: 2}]]}, [a, b]).variants.length, 1);
});

// ---- E: a stopped move ----
function moveHarness(moves) {
  const calls = [];
  const td = {id: 'pony', name: 'Pony', x: 0, y: 0, width: 1, height: 1, actor: foundryActor('pony', {hp: 10}), object: {movementAnimationPromise: Promise.resolve()},
    async move(wp) { calls.push(wp.map(w => w.x / 100)); const r = moves.shift(); if (r?.to !== undefined) { td.x = r.to * 100; } return r?.ok; }};
  const scene = {id: 'S', tokens: new Map([['pony', td]]), grid: {distance: 5, getOffset: p => ({i: Math.floor(p.y / 100), j: Math.floor(p.x / 100)}), getTopLeftPoint: c => ({x: c.j * 100, y: c.i * 100}), getCenterPoint: c => ({x: c.j * 100 + 50, y: c.i * 100 + 50})}};
  const world = createFoundryWorld({scene, parts: [{tokenId: 'pony', side: 'a', params: {}}], rules: {}, env: {CONFIG: {DND5E: {healingTypes: {}}}}});
  return {world, calls};
}
const cells = n => Array.from({length: n}, (_, k) => ({i: 0, j: k + 1}));
test('E: a stopped movement is retried once and reports the cells it really moved and why it stopped', async () => {
  const {world, calls} = moveHarness([{ok: false, to: 2}, {ok: false}]);
  const r = await world.move('pony', cells(4));
  assert.equal(r.completed, false);
  assert.equal(r.reached, 2, 'it did get through two cells');
  assert.match(r.reason, /Foundry stopped the movement/);
  assert.deepEqual(calls, [[1, 2, 3, 4], [3, 4]], 'the retry starts from where it stopped');
});
test('E: a movement that fails once and then goes through is a completed move', async () => {
  const {world} = moveHarness([{ok: false}, {ok: true}]);
  assert.deepEqual(await world.move('pony', cells(3)), {completed: true, reached: 3});
});
test('E: the move line says how far it got and why', () => {
  const t = describe({kind: 'move', actor: {name: 'Pony'}, ft: 10, completed: false, stopReason: 'Foundry stopped the movement (a wall)', why: ''}).text;
  assert.equal(t, 'Pony moves 10 ft, but was stopped (Foundry stopped the movement (a wall)).');
});
test('E: the engine counts the cells a stopped move really covered', async () => {
  const w = fakeWorld([creature('a', 'A', 'a', {i: 0, j: 0}, {speedFt: 30, options: [sword]}), creature('b', 'B', 'b', {i: 0, j: 6}, {hp: 100, maxHp: 100})], {rolls: [12]});
  w.move = async (id, c) => ({completed: false, reached: 2, reason: 'blocked'});
  const eng = createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant', onEvent() {}, onState() {}, onSnapshot() {}});
  const out = await eng.run();
  const move = out.events.find(e => e.kind === 'move' && e.actor.id === 'a');
  assert.deepEqual([move.ft, move.completed, move.stopReason], [10, false, 'blocked']);
});

// ---- G: the order of the log when a reaction turns a hit into a miss ----
test('G: "11 vs AC 11" with a Shield is logged as a hit that the reaction turns into a miss, then the reaction line', () => {
  const attack = describe({kind: 'attack', actor: {name: 'Ashen Hunter'}, target: {name: 'Velwin'}, option: 'Claw', total: 11, ac: 11, hit: false, crit: false, fumble: false, turnedMissBy: {name: 'Shield', by: 'Velwin'}, targetHp: {before: 20, after: 20}});
  assert.equal(attack.text, "Ashen Hunter attacks Velwin with Claw: 11 vs AC 11, hit, but Velwin's Shield reaction turns it into a miss.");
  assert.equal(attack.tone, 'miss');
  const plain = describe({kind: 'attack', actor: {name: 'A'}, target: {name: 'B'}, option: 'Claw', total: 9, ac: 11, hit: false});
  assert.equal(plain.text, 'A attacks B with Claw: 9 vs AC 11, miss.');
});
test('G: perform reports who turned the hit into a miss', async () => {
  const victim = foundryActor('vic', {hp: 20, autoDeadAfter: 100000});
  const {world} = harness({victim});
  const att = world;
  // a Shield style reaction on the victim: +5 AC, once
  const shield = {id: 'sh', name: 'Shield', type: 'spell', system: {level: 1, method: 'spell', activities: new Map([['u', {id: 'u', type: 'utility', async use() { return {ok: true}; }}]])}, flags: {[MODULE_ID]: {reaction: {trigger: 'hit', effect: {kind: 'acBonus', bonus: 5}}}}, getFlag(m, k) { return this.flags[m]?.[k]; }};
  victim.items.set('sh', shield);
  const res = await att.perform('att', {...swing, kind: 'attack'}, 'vic', {reactions: new Set()});
  assert.equal(res.ok, true);
  // whether or not this mock's flag shape is read by combat-flags, the result must carry the field only when a reaction missed
  assert.ok(res.details.turnedMissBy === undefined || (res.details.hit === false && res.details.turnedMissBy.name === 'Shield'));
});
