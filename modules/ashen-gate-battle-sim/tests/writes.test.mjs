import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyWrite, flattenPaths, originModules} from '../scripts/guards.mjs';
import {runtime, working, checkWrite, describeWrite} from '../scripts/runner.mjs';
import {buildReport, summaryText} from '../scripts/report.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';

const real = name => ({documentName: 'Actor', name, isToken: false});
const start = (over = {}) => { runtime.active = {sceneId: 'S1', chatCards: false, allowFlags: false, who: 'Crown Guard', step: 'using Longsword', blocked: new Map(), ...over}; runtime.onViolation = m => { runtime.said.push(m); }; runtime.onWrite = (e, first) => runtime.seen.push([e.kind, first]); runtime.said = []; runtime.seen = []; };
const stop = () => { runtime.active = null; runtime.onViolation = null; runtime.onWrite = null; };

test('paths are flattened and namespaces are read from flag keys', () => {
  assert.deepEqual(flattenPaths({flags: {'x-mod': {targets: ['a']}, dnd5e: {k: 1}}, _id: 'z'}).sort(), ['_id', 'flags.dnd5e.k', 'flags.x-mod.targets']);
  assert.deepEqual(flattenPaths({'flags.x-mod.k': 1}), ['flags.x-mod.k']);
  assert.deepEqual(originModules('at x (https://h/modules/some-mod/scripts/a.js:1:1)\nat y (/modules/ashen-gate-battle-sim/scripts/b.mjs)', {}, 'ashen-gate-battle-sim'), ['some-mod']);
});

test('classification: system data is blocked; third-party flag-only is flags; own, dnd5e and mixed flags are blocked', () => {
  const a = real('Face Stomper');
  assert.equal(classifyWrite(a, {changes: {system: {attributes: {hp: {value: 1}}}}}).kind, 'blocked');
  const f = classifyWrite(a, {changes: {flags: {'third-mod': {targets: 1}}}});
  assert.equal(f.kind, 'flags'); assert.deepEqual(f.namespaces, ['third-mod']); assert.equal(f.allow, false);
  assert.equal(classifyWrite(a, {changes: {flags: {dnd5e: {x: 1}}}}).kind, 'blocked');
  assert.equal(classifyWrite(a, {changes: {flags: {'ashen-gate-cinders': {x: 1}}}}).kind, 'blocked');
  assert.equal(classifyWrite(a, {changes: {flags: {'third-mod': {x: 1}}, system: {a: 1}}}).kind, 'blocked');
  assert.equal(classifyWrite(a, {changes: {flags: {'third-mod': {x: 1}, dnd5e: {y: 1}}}}).kind, 'blocked', 'mixed with dnd5e');
  assert.equal(classifyWrite({documentName: 'Item', name: 'Sword', parent: a}, {changes: {flags: {'third-mod': {x: 1}}}}).kind, 'blocked', 'items are never flag-allowed');
  assert.equal(classifyWrite(a, {changes: {}}).kind, 'blocked', 'an empty change is not a flag write');
  assert.equal(classifyWrite(a, {changes: {flags: {'third-mod': {x: 1}}, _stats: {modifiedTime: 3}}}).kind, 'flags', '_stats alone is ignored');
});

test('toggle off: a third-party flag write is cancelled and listed, the run is NOT stopped', async () => {
  start();
  await working(async () => assert.equal(checkWrite(real('Face Stomper'), 'preUpdateActor', {flags: {'third-mod': {t: 1}}}, {}), false));
  assert.equal(runtime.said.length, 0);
  const [e] = runtime.active.blocked.values();
  assert.equal(e.kind, 'flags'); assert.deepEqual(e.paths, ['flags.third-mod.t']);
  assert.equal(e.step, 'using Longsword'); assert.equal(e.who, 'Crown Guard');
  assert.match(describeWrite(e), /^Blocked a flag write on the real actor Face Stomper: flags\.third-mod\.t\. Module namespace: third-mod\. It happened during using Longsword while Crown Guard was acting\./);
  stop();
});

test('toggle on: only third-party flag namespaces pass, and each is recorded; everything else is still blocked and stops', async () => {
  start({allowFlags: true});
  await working(async () => {
    assert.equal(checkWrite(real('Quest'), 'preUpdateActor', {flags: {'third-mod': {t: 1}}}), true);
    assert.equal(checkWrite(real('Quest'), 'preUpdateActor', {flags: {dnd5e: {t: 1}}}), false);
    assert.equal(checkWrite(real('Quest'), 'preUpdateActor', {system: {attributes: {hp: {value: 1}}}}), false);
  });
  const kinds = [...runtime.active.blocked.values()].map(e => e.kind);
  assert.deepEqual(kinds, ['allowed', 'blocked', 'blocked']);
  assert.equal(runtime.said.length, 2, 'the two blocked writes stop the run');
  assert.match(describeWrite([...runtime.active.blocked.values()][0]), /^Allowed a flag write/);
  stop();
});

test('five different real actors hit by one creature give five distinct entries; repeats are counted, not repeated', async () => {
  start();
  await working(async () => {
    for (const n of ['Face Stomper', 'Geraint Wynn', 'Velwin']) for (let i = 0; i < 3; i++) checkWrite(real(n), 'preUpdateActor', {flags: {'third-mod': {t: i}}});
  });
  const list = [...runtime.active.blocked.values()];
  assert.equal(list.length, 3);
  assert.ok(list.every(e => e.count === 3));
  assert.equal(runtime.seen.filter(([, first]) => first).length, 3, 'one live notice per actor and path set');
  stop();
});

test('an item or effect change on a real actor names the document; writes outside a run are ignored', async () => {
  start();
  const eff = {documentName: 'ActiveEffect', name: 'Bless', parent: real('Quest')};
  await working(async () => assert.equal(checkWrite(eff, 'preDeleteActiveEffect'), false));
  const [e] = runtime.active.blocked.values();
  assert.deepEqual(e.paths, ['(delete ActiveEffect "Bless")']);
  assert.match(runtime.said[0], /^Guard: stopped\. Blocked a change to the real activeeffect on Quest/);
  assert.equal(checkWrite(real('Quest'), 'preUpdateActor', {system: {x: 1}}), true, 'not working: not watched');
  stop();
});

test('the report lists writes and the summary counts them', () => {
  const ev = [{kind: 'start', sides: [{key: 'a', name: 'Side A'}, {key: 'b', name: 'Side B'}], creatures: [], round: 0},
    {kind: 'write', verdict: 'flags', text: 'Blocked a flag write on the real actor Quest: flags.third-mod.t.', actor: 'Quest', count: 2, round: 1},
    {kind: 'end', winner: null, reason: 'x', round: 1}];
  const r = buildReport(ev);
  assert.equal(r.writes.length, 1); assert.equal(r.writes[0].verdict, 'flags');
  assert.match(summaryText(r), /1 write to real actors was blocked or allowed/);
});

test('the Setup rule defaults off and is kept only when exactly true', () => {
  assert.equal(normalizeSetup({}, []).rules.allowFlagWrites, false);
  assert.equal(normalizeSetup({rules: {allowFlagWrites: 'yes'}}, []).rules.allowFlagWrites, false);
  assert.equal(normalizeSetup({rules: {allowFlagWrites: true}}, []).rules.allowFlagWrites, true);
});
