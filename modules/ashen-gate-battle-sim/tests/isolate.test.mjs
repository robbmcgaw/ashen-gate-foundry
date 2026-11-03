import test from 'node:test';
import assert from 'node:assert/strict';
import {externalEffects, isolateActor, isolateTokens, changedActors, snapshotActors, diffPaths} from '../scripts/isolate.mjs';
import {runtime, working, checkWrite} from '../scripts/runner.mjs';
import {guardDecision} from '../scripts/guards.mjs';

/** A token actor that inherits a real Cleric's concentration on Bless, linked by uuid to a real Fighter effect. */
function world() {
  const real = {
    fighterBless: {id: 'fb', name: 'Bless', documentName: 'ActiveEffect', origin: 'Actor.CLERIC.ActiveEffect.conc', flags: {}, deleted: false},
    clericConc: {id: 'conc', name: 'Concentrating: Bless', documentName: 'ActiveEffect', origin: 'Actor.CLERIC.Item.bless', statuses: new Set(['concentrating']), flags: {dnd5e: {dependents: [{uuid: 'Actor.FIGHTER.ActiveEffect.fb'}]}}}
  };
  const log = [];
  const mk = (id, name, effects) => {
    const a = {id, name, documentName: 'Actor', token: {parent: {id: 'S'}}, uuid: `Scene.S.Token.T${id}.Actor.${id}`, baseActor: {uuid: `Actor.${id}`}, isToken: true, effects: new Map(effects.map(e => [e.id, e])),
      async updateEmbeddedDocuments(n, ups) { for (const u of ups) { const e = a.effects.get(u._id); if (u['flags.dnd5e.-=dependents'] === null) { delete e.flags.dnd5e.dependents; log.push(['unlink', id, u._id]); } } },
      async deleteEmbeddedDocuments(n, ids) {
        for (const i of ids) {
          const e = a.effects.get(i);
          for (const d of e.flags?.dnd5e?.dependents ?? []) log.push(['CASCADE-REAL', d.uuid]);   // what dnd5e does on delete
          a.effects.delete(i); log.push(['delete', id, i]);
        }
      }};
    for (const e of effects) e.statuses ??= new Set();
    return a;
  };
  const cleric = mk('CLERIC', '[TEST] Cleric', [real.clericConc, {id: 'local', name: 'Mage Armor', origin: 'Actor.CLERIC.Item.ma', statuses: new Set(), flags: {}}]);
  const fighter = mk('FIGHTER', '[TEST] Fighter', [real.fighterBless]);
  return {cleric, fighter, log};
}

test('concentration with outside dependents is ended on the copy only, with no cascade to the real effect', async () => {
  const {cleric, fighter, log} = world();
  assert.deepEqual(externalEffects(cleric).map(e => e.id), ['conc']);
  const notes = await isolateActor(cleric, '[TEST] Cleric');
  assert.match(notes[0], /Ended Concentrating: Bless on \[TEST\] Cleric in the copy/);
  assert.ok(!log.some(l => l[0] === 'CASCADE-REAL'), 'dependents were unlinked before the delete');
  assert.deepEqual([...cleric.effects.keys()], ['local'], 'purely local effects are kept');
  const fnotes = await isolateActor(fighter, '[TEST] Fighter');
  assert.match(fnotes[0], /Removed Bless from \[TEST\] Fighter in the copy: it came from another creature/);
  assert.equal(fighter.effects.size, 0);
});

test('a simulated concentration drop afterwards never touches a real effect; the guard stays strict', async () => {
  const {cleric, fighter} = world();
  const notes = await isolateTokens([{name: 'c', actor: cleric}, {name: 'f', actor: fighter}]);
  assert.equal(notes.length, 2);
  assert.equal(externalEffects(cleric).length, 0);
  // Anything that still reaches a real effect is cancelled, and the stop notice names the creature and the cause.
  runtime.active = {sceneId: 'S', chatCards: false, who: '[TEST] Cleric'};
  let said = '';
  runtime.onViolation = m => { said = m; };
  const realEffect = {documentName: 'ActiveEffect', name: 'Bless', parent: {documentName: 'Actor', name: 'Fighter', isToken: false}};
  await working(async () => assert.equal(checkWrite(realEffect), false));
  assert.match(said, /while \[TEST\] Cleric was acting/);
  assert.match(said, /still pointed at a real document/);
  runtime.active = null; runtime.onViolation = null;
  assert.equal(guardDecision({documentName: 'ActiveEffect', name: 'x', parent: cleric}, 'S').allow, true, 'sim token actors stay writable');
});

test('a real (linked) actor is never changed by isolation', async () => {
  const {cleric} = world();
  cleric.isToken = false; delete cleric.token;
  assert.deepEqual(await isolateActor(cleric), []);
  assert.equal(cleric.effects.size, 2);
});

test('the before/after comparison names the actor and the field', () => {
  const a = {id: '1', name: '[TEST] Bran', toObject: () => ({system: {attributes: {hp: {value: 5}}}, _stats: {modifiedTime: 1}})};
  const before = snapshotActors([a]);
  const b = {id: '1', name: '[TEST] Bran', toObject: () => ({system: {attributes: {hp: {value: 4}}}, _stats: {modifiedTime: 2}})};
  assert.deepEqual(changedActors(before, snapshotActors([b])), ['[TEST] Bran: system.attributes.hp.value']);
  assert.deepEqual(changedActors(before, snapshotActors([a])), []);
  assert.deepEqual(diffPaths({a: [1, 2]}, {a: [1, 3]}), ['a.1']);
});
