import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createFoundryWorld} from '../scripts/foundry-world.mjs';

test('no script calls endCombat or opens a Foundry dialog from the run path (V14 endCombat asks "End Combat?")', () => {
  const dir = new URL('../scripts/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.mjs') && !f.startsWith('ag-'))) {
    const text = fs.readFileSync(new URL(f, dir), 'utf8').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    assert.doesNotMatch(text, /\.endCombat\s*\(|endCombat\?\.\(/, `${f} must not call endCombat`);
    if (['engine.mjs', 'foundry-world.mjs', 'runner.mjs', 'scene-ops.mjs'].includes(f)) assert.doesNotMatch(text, /DialogV2|confirmDialog|confirmDanger|\.prompt\(/, `${f} must not open dialogs`);
  }
});

test('world.end deletes the combat, and a failing delete does not throw', async () => {
  const deleted = [];
  const mkCombat = fail => ({round: 1, combatants: [], combatant: null, async createEmbeddedDocuments() {}, async rollInitiative() {}, async startCombat() {}, async delete() { deleted.push(1); if (fail) throw new Error('nope'); }});
  for (const fail of [false, true]) {
    const combat = mkCombat(fail);
    const scene = {id: 'S', tokens: new Map(), grid: {distance: 5}};
    const world = createFoundryWorld({scene, parts: [], rules: {}, env: {Combat: {create: async () => combat}}});
    await world.start({fullStart: false});
    await world.end();
    await world.end();
  }
  assert.equal(deleted.length, 2, 'deleted once per run, never twice');
});
