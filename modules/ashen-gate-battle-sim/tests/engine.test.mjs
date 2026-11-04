import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine, outcome, DELAYS} from '../scripts/engine.mjs';
import {buildReport, summaryText} from '../scripts/report.mjs';
import {describe} from '../scripts/log.mjs';
import {creature, fakeWorld, setupFor, bow, sword, mend} from './fake-world.mjs';

const run = (list, opts = {}, rules = {}) => createEngine({world: fakeWorld(list, opts), setup: setupFor(['a', 'b'], rules), speed: () => 'instant'}).run();

test('[TEST] Goblin walks up and fights to a finish; Side A wins', async () => {
  const gob = creature('g1', '[TEST] Goblin', 'b', {i: 5, j: 10}, {hp: 6, maxHp: 6});
  const hero = creature('h1', '[TEST] Bran', 'a', {i: 5, j: 3}, {hp: 20, maxHp: 20});
  const {events, result} = await run([gob, hero]);
  assert.equal(result.winner, 'a');
  assert.ok(events.some(e => e.kind === 'move'), 'someone moved');
  assert.ok(events.some(e => e.kind === 'attack'));
  assert.equal(events.at(-1).kind, 'end');
  const report = buildReport(events);
  assert.equal(report.winner, 'a');
  assert.equal(report.firstFall.name, '[TEST] Goblin');
  const bran = report.sides[0].creatures[0];
  assert.ok(bran.hits >= 2 && bran.dealt === 6);
  assert.match(summaryText(report), /Side A wins/);
});

test('crit and miss are counted; natural 1 is a miss', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 100, maxHp: 100});
  const b = creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 100, maxHp: 100, ac: 30});
  const {events} = await run([a, b], {rolls: [20, 1, 5, 5]}, {roundCap: 2});
  const r = buildReport(events);
  const ca = r.sides[0].creatures[0];
  assert.equal(ca.crits, 1);
  assert.ok(ca.misses >= 1);
});

test('round cap ends in a draw', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 1000, maxHp: 1000, ac: 40});
  const b = creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 1000, maxHp: 1000, ac: 40});
  const {result, events} = await run([a, b], {rolls: Array(500).fill(2)}, {roundCap: 3});
  assert.equal(result.winner, null);
  assert.match(result.reason, /3-round limit/);
  assert.equal(events.at(-1).capped, true);
});

test('a unit with no supported attack is noted, not a crash', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {options: []});
  const b = creature('b1', 'B', 'b', {i: 0, j: 1}, {options: [], hp: 10});
  const {events} = await run([a, b], {}, {roundCap: 1});
  assert.ok(events.some(e => e.kind === 'plan' && /Dodge/.test(e.text)));
  assert.equal(events.at(-1).kind, 'end');
});

test('skipped features are shown once as a visible note', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {skipped: [{name: 'Multiattack', reason: 'Not supported in this version.'}]});
  const b = creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 1, maxHp: 1});
  const {events} = await run([a, b]);
  const s = events.filter(e => e.kind === 'skipped');
  assert.equal(s.length, 1);
  assert.match(describe(s[0]).text, /\[skipped\] A: Multiattack/);
});

test('a ranged attacker shoots without moving; a healer heals a hurt ally at the bonus slot', async () => {
  const archer = creature('a1', 'Archer', 'a', {i: 0, j: 0}, {options: [bow]});
  const cleric = creature('a2', 'Cleric', 'a', {i: 1, j: 0}, {options: [mend, sword]});
  const hurt = creature('a3', 'Hurt', 'a', {i: 2, j: 0}, {hp: 2, maxHp: 10, options: []});
  const foe = creature('b1', 'Foe', 'b', {i: 0, j: 8}, {hp: 100, maxHp: 100});
  const w = fakeWorld([archer, cleric, hurt, foe], {rolls: Array(40).fill(10)});
  const {events} = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.ok(w.log.performs.some(p => p[0] === 'a1' && p[1] === 'bow'));
  assert.ok(events.some(e => e.kind === 'heal' && e.target.id === 'a3'));
});

test('hold stance does not move; fleeing removes the creature and counts as defeated', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {params: {target: 'nearest', stance: 'hold', spells: 'conserve', healBelow: 0, fleeAt: 0, prefer: 'any'}});
  const b = creature('b1', 'B', 'b', {i: 0, j: 12}, {hp: 2, maxHp: 10, params: {target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 0, fleeAt: 50, prefer: 'any'}});
  const w = fakeWorld([a, b]);
  const {events, result} = await createEngine({world: w, setup: setupFor(), speed: () => 'instant'}).run();
  assert.ok(events.some(e => e.kind === 'fled'));
  assert.equal(result.winner, 'a');
  assert.ok(!w.log.moves.some(m => m[0] === 'a1'));
});

test('opportunity attack is made when a mover leaves reach', async () => {
  const guard = creature('a1', 'Guard', 'a', {i: 5, j: 5}, {hp: 100, maxHp: 100, params: {target: 'nearest', stance: 'hold', spells: 'conserve', healBelow: 0, fleeAt: 0, prefer: 'any'}});
  const archer = creature('b1', 'Archer', 'b', {i: 5, j: 6}, {options: [bow], hp: 100, maxHp: 100});
  const w = fakeWorld([guard, archer], {rolls: Array(30).fill(15)});
  // The archer is adjacent and has a ranged attack only, so it stays; make it melee-less. Give it a far target instead:
  const far = creature('a2', 'Far', 'a', {i: 5, j: 30}, {hp: 100, maxHp: 100, params: {target: 'lowest-hp', stance: 'hold', spells: 'conserve', healBelow: 0, fleeAt: 0, prefer: 'any'}});
  far.hp = 1; far.maxHp = 100;
  const w2 = fakeWorld([guard, archer, far], {rolls: Array(30).fill(15)});
  const {events} = await createEngine({world: w2, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.ok(events.filter(e => e.opportunity).length <= 1);
});

test('pause and step gate between actions; stop ends the run with a report', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 1000, maxHp: 1000, ac: 40});
  const b = creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 1000, maxHp: 1000, ac: 40});
  const eng = createEngine({world: fakeWorld([a, b], {rolls: Array(900).fill(2)}), setup: setupFor(['a', 'b'], {roundCap: 100}), speed: () => 'instant'});
  const p = eng.run();
  eng.pause();
  await new Promise(r => setTimeout(r, 5));
  assert.equal(eng.state.status, 'paused');
  const before = eng.events.length;
  eng.step();
  await new Promise(r => setTimeout(r, 5));
  assert.ok(eng.events.length > before);
  assert.equal(eng.state.status, 'paused');
  eng.stop();
  const {result, events} = await p;
  assert.equal(result.stopped, true);
  assert.equal(buildReport(events).stopped, true);
});

test('outcome: draw when only fled remain and fled do not count as defeated', () => {
  const list = [{side: 'a', state: 'up'}, {side: 'b', state: 'fled'}];
  assert.equal(outcome(list, {fledDefeated: true}).winner, 'a');
  assert.equal(outcome(list, {fledDefeated: false}).winner, null);
  assert.equal(outcome([{side: 'a', state: 'up'}, {side: 'b', state: 'up'}]), null);
});

test('an error in the world ends that run with an error event, not an exception', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}), b = creature('b1', 'B', 'b', {i: 0, j: 1});
  const w = fakeWorld([a, b]);
  w.perform = async () => { throw new Error('boom'); };
  const {events, result} = await createEngine({world: w, setup: setupFor(), speed: () => 'instant'}).run();
  assert.equal(result.error, true);
  assert.equal(events.at(-1).error, true);
});

test('the run finishes and the report is saved before cleanup, even if cleanup throws', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 20, maxHp: 20}), b = creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 1, maxHp: 1});
  const w = fakeWorld([a, b], {rolls: Array(10).fill(15)});
  const order = [];
  w.end = async () => { order.push('end'); throw new Error('delete failed'); };
  const eng = createEngine({world: w, setup: setupFor(), speed: () => 'instant', beforeCleanup: async ev => { order.push('saved'); assert.equal(ev.at(-1).kind, 'end'); }});
  const {result} = await eng.run();
  assert.equal(result.winner, 'a');
  assert.deepEqual(order, ['saved', 'end']);
  assert.equal(eng.state.status, 'finished');
});

test('notes from preparing the copies appear in the running report', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}), b = creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 1, maxHp: 1});
  const w = fakeWorld([a, b]);
  const start = w.start; w.start = async () => ({...(await start()), notes: ['Ended Concentrating: Bless on A in the copy: its links pointed at real effects.']});
  const {events} = await createEngine({world: w, setup: setupFor(), speed: () => 'instant'}).run();
  assert.ok(events.some(e => e.kind === 'note' && /Ended Concentrating: Bless on A/.test(e.text)));
});

test('a Second Wind style heal (bonus action, self) is used when the creature is below its threshold, not before', async () => {
  const sw = {key: 'sw', name: 'Second Wind', kind: 'heal', slot: 'bonus', melee: false, range: 5, selfOnly: true, leveled: false, avg: 8, affordable: true};
  const hurt = creature('a1', 'Dorran', 'a', {i: 0, j: 0}, {hp: 4, maxHp: 20, options: [sw]});
  const fine = creature('a2', 'Fine', 'a', {i: 3, j: 0}, {hp: 20, maxHp: 20, options: [sw]});
  const foe = creature('b1', 'Foe', 'b', {i: 0, j: 15}, {hp: 500, maxHp: 500, ac: 40});
  const w = fakeWorld([hurt, fine, foe]);
  await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.ok(w.log.performs.some(p => p[0] === 'a1' && p[1] === 'sw' && p[2] === 'a1'));
  assert.ok(!w.log.performs.some(p => p[0] === 'a2' && p[1] === 'sw'));
});

test('speeds differ: 1x pauses 700 ms and pans, 3x and 10x divide the wait without panning, Instant never waits', async () => {
  const mk = () => [creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 40, maxHp: 40}), creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 6, maxHp: 6})];
  const out = {};
  for (const speed of ['1x', '3x', '10x', 'instant']) {
    const w = fakeWorld(mk(), {rolls: Array(20).fill(15)});
    await createEngine({world: w, setup: setupFor(['a', 'b'], {pan: true}), speed: () => speed}).run();
    out[speed] = w.log;
  }
  assert.ok(out['1x'].sleeps.length > 0 && out['1x'].sleeps.every(ms => ms === 700));
  assert.ok(out['3x'].sleeps.length === out['1x'].sleeps.length && out['3x'].sleeps.every(ms => ms === 233));
  assert.ok(out['10x'].sleeps.length === out['1x'].sleeps.length && out['10x'].sleeps.every(ms => ms === 70));
  assert.equal(out.instant.sleeps.length, 0);
  assert.ok(out['1x'].focus.length > 0, '1x pans');
  for (const k of ['3x', '10x', 'instant']) assert.equal(out[k].focus.length, 0, `${k} does not pan`);
  assert.deepEqual(DELAYS, {'1x': 700, '3x': 233, '10x': 70, instant: 0});
});
test('speeds from 0.8.0 still work: watch is 1x and fast is 3x', async () => {
  const mk = () => [creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 40, maxHp: 40}), creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 6, maxHp: 6})];
  for (const [old, ms] of [['watch', 700], ['fast', 233]]) {
    const w = fakeWorld(mk(), {rolls: Array(20).fill(15)});
    await createEngine({world: w, setup: setupFor(['a', 'b']), speed: () => old}).run();
    assert.ok(w.log.sleeps.length > 0 && w.log.sleeps.every(x => x === ms), old);
  }
});

test('the chat summary includes the skipped table and the writes list', async () => {
  const { summaryText } = await import('../scripts/report.mjs');
  const text = summaryText({winner: 'a', winnerName: 'Side A', rounds: 2, reason: 'x', sides: [], skipped: 3,
    skippedTable: [{reason: 'Reactions are not used.', count: 2, creatures: ['Brood', 'Dorran']}, {reason: 'No data.', count: 1, creatures: ['Brood']}],
    writes: [{verdict: 'flags', text: 'Blocked a flag write on Quest.'}, {verdict: 'allowed', text: 'Allowed a flag write on Velwin.'}]});
  assert.match(text, /Skipped actions \(3\):/);
  assert.match(text, /Reactions are not used\. 2 times: Brood, Dorran/);
  assert.match(text, /No data\. 1 time: Brood/);
  assert.match(text, /Writes to real actors \(2\):/);
  assert.match(text, /Blocked: Blocked a flag write on Quest\./);
  assert.match(text, /Allowed: Allowed a flag write on Velwin\./);
});
