import test from 'node:test';
import assert from 'node:assert/strict';
import { ownLookProblems, ownLookOf } from './appearance-rules.mjs';

const manifest = (ownLook, contract = 'ag-appearance/1') => ({ flags: { 'ashen-gate': { appearance: { contract, ownLook } } } });
const look = { id: 'ledger', label: 'Battle Ledger', description: 'Parchment and leather tones.' };
const readme = 'Battle Ledger look. api.appearanceLook has isOn, wants, setOn. Also in General Manager, My Appearance, Module looks.';

test('a module with no ownLook declaration has nothing to document', () => {
  assert.equal(ownLookOf({}), undefined);
  assert.deepEqual(ownLookProblems({}, ''), []);
  assert.deepEqual(ownLookProblems({ flags: { 'ashen-gate': { defersDockTo: 'ag-dock/1' } } }, ''), []);
});

test('a complete, documented declaration passes', () => assert.deepEqual(ownLookProblems(manifest(look), readme), []));

test('an undocumented declaration fails', () => {
  const p = ownLookProblems(manifest(look), 'Nothing here.');
  assert.equal(p.length, 2);
  assert.match(p[0], /appearanceLook/);
  assert.match(p[1], /Module looks/);
});

test('a malformed declaration or wrong contract fails', () => {
  assert.match(ownLookProblems(manifest('yes'), readme)[0], /must be an object/);
  assert.match(ownLookProblems(manifest({ id: 'x' }), readme).join('\n'), /label must be a non-empty string/);
  assert.match(ownLookProblems(manifest({ ...look, id: 'Bad Id' }), readme).join('\n'), /lower-case/);
  assert.match(ownLookProblems(manifest(look, 'ag-appearance/0.1-beta'), readme).join('\n'), /contract must be "ag-appearance\/1"/);
});
