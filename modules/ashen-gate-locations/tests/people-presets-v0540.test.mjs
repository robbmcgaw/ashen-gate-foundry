import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeFlag} from './foundry-mock.mjs'; // setFlag merges like Foundry (0.61.2)
import fs from 'node:fs';
import {createPeopleService} from '../scripts/people-service.mjs';
const CODEX_ACCESS_SETTING = 'codexPlayerAccess';
const createCodexService = ({game, moduleId}) => createPeopleService({game, moduleId, sourceModuleId: moduleId, access: () => Boolean(game.settings.get(moduleId, CODEX_ACCESS_SETTING))});
import {runBulkReveal, bulkProblem, NO_AUDIENCE, NO_FIELDS} from '../scripts/people-reveal-dialog.mjs';

// Synthetic data only.
const def = () => ({id: 'NPC-TEST-MIRA', entity_type: 'NPC', name: '[TEST] Mira', role: 'Ferry clerk', appearance: 'Ink-stained cuffs.',
  signature_line: 'Coin or names.', portrayal: 'SECRET-PORTRAYAL', gm_notes: ['SECRET']});
function world({isGM = true, failWrite = false} = {}) {
  const flags = new Map();
  const mira = {id: 'mira', uuid: 'Actor.mira', name: 'Mira', type: 'npc',
    getFlag: (m, k) => k === 'source' ? {definition: def()} : flags.get(k) ?? null,
    setFlag: async (m, k, v) => { if (failWrite) throw new Error('Write refused'); flags.set(k, mergeFlag(flags.get(k), v)); }};
  const pc = (id, name) => ({id, name, type: 'character', hasPlayerOwner: true, getFlag: () => null, testUserPermission: () => false});
  const game = {user: {id: 'gm', isGM}, actors: {contents: [mira, pc('a1', '[TEST] Ash')]}, users: new Map(), modules: new Map(), settings: {get: () => true}};
  return {flags, svc: createCodexService({game, moduleId: 'ashen-gate-manager'})};
}
const bulk = (over = {}) => ({keys: new Set(), mode: 'party', chars: new Set(), ...over});
const ID = 'NPC-TEST-MIRA';

test('0.70.2: a preset with the whole party reveals and says so', async () => {
  const {svc, flags} = world();
  const out = await runBulkReveal({svc, id: ID, bulk: bulk(), preset: 'basics'});
  assert.equal(out.ok, true); assert.equal(out.tone, 'ok');
  assert.equal(out.message, 'Revealed 3 fields to the whole party.');
  assert.equal(flags.get('people').fields.role.party, true);
  assert.equal(flags.get('people').discovery.party, true);
  const every = await runBulkReveal({svc, id: ID, bulk: bulk(), preset: 'everything'});
  assert.match(every.message, /^Revealed 4 fields to the whole party/);
  assert.equal(flags.get('people').fields.signature_line.party, true);
});

test('0.70.2: a preset with chosen characters reveals to them only', async () => {
  const {svc, flags} = world();
  const out = await runBulkReveal({svc, id: ID, bulk: bulk({mode: 'actors', chars: new Set(['a1'])}), preset: 'basics'});
  assert.equal(out.message, 'Revealed 3 fields to [TEST] Ash.');
  assert.deepEqual(flags.get('people').fields.role, {party: false, actors: ['a1']});
});

test('0.70.2: no audience gives a visible message and writes nothing', async () => {
  const {svc, flags} = world();
  for (const b of [bulk({mode: 'actors'}), bulk({mode: 'hidden'})]) {
    const out = await runBulkReveal({svc, id: ID, bulk: b, preset: 'basics'});
    assert.deepEqual([out.ok, out.tone, out.message], [false, 'warn', NO_AUDIENCE]);
  }
  const none = await runBulkReveal({svc, id: ID, bulk: bulk(), preset: null});
  assert.deepEqual([none.ok, none.message], [false, NO_FIELDS]);
  assert.equal(flags.has('people'), false);
  assert.equal(bulkProblem({mode: 'party', preset: 'basics'}), '');
});

test('0.70.2: nothing to reveal is said out loud', async () => {
  const {svc} = world();
  await runBulkReveal({svc, id: ID, bulk: bulk(), preset: 'everything'});
  const again = await runBulkReveal({svc, id: ID, bulk: bulk(), preset: 'basics'});
  assert.deepEqual([again.ok, again.tone], [true, 'info']);
  assert.equal(again.message, 'Nothing to reveal: those fields are already revealed or empty.');
  const hide = await runBulkReveal({svc, id: ID, bulk: bulk({mode: 'hidden', keys: new Set(['wants'])}), preset: null});
  assert.equal(hide.message, 'Nothing to hide: those fields are already hidden.');
});

test('0.70.2: failures are surfaced, never swallowed; a player cannot do it; hiding asks first', async () => {
  const failing = await runBulkReveal({svc: world({failWrite: true}).svc, id: ID, bulk: bulk(), preset: 'basics'});
  assert.deepEqual([failing.ok, failing.tone], [false, 'danger']);
  assert.match(failing.message, /Nothing was changed: Write refused/);
  const player = await runBulkReveal({svc: world({isGM: false}).svc, id: ID, bulk: bulk(), preset: 'basics'});
  assert.equal(player.tone, 'danger'); assert.match(player.message, /Only a GM/);
  const missing = await runBulkReveal({svc: world().svc, id: 'NPC-TEST-NOPE', bulk: bulk(), preset: 'basics'});
  assert.match(missing.message, /not in this world/);
  const {svc, flags} = world();
  const declined = await runBulkReveal({svc, id: ID, bulk: bulk({mode: 'hidden', keys: new Set(['role'])}), confirmHide: async () => false});
  assert.equal(declined.cancelled, true); assert.equal(flags.has('people'), false);
});

