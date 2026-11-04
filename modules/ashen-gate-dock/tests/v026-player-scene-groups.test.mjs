// Dock 0.2.6: the player dock showed only the Tokens group even when other groups were allowed. The cause was a Token-only filter (`tokensOnly`) that hid every
// other group for a docked player. Now the Dock hides only what the policy hides, and what Foundry itself keeps from a player stays Foundry's call.
// Mocked controls: this proves the Dock's logic, not the live V14 UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {registerDockSettings} from '../scripts/settings.js';
import {createDockState} from '../scripts/state.js';
import {ashenSource} from '../scripts/presets/ashen-source.js';
import {installSceneToolPolicy} from '../scripts/scene-tools.js';
import {accessNote, gmOnlyGroupLabels} from '../scripts/scene-matrix.js';
import {SCENE_CATALOG} from '../scripts/tool-policy.js';
import {playerAccessFromUsers} from '../scripts/setup-form.js';
import {makeGame} from './helpers.mjs';

const D = 'ashen-gate-dock';
const drow = (key, value) => ({key: `${D}.${key}`, value, user: null});
const hooks = () => { const list = []; return {on: (n, fn) => { list.push([n, fn]); return list.length; }, off() {}, call: (n, ...a) => list.forEach(([name, fn]) => name === n && fn(...a))}; };
function player(rows) {
  const storage = fakeStorage(), game = makeGame({isGM: false, userId: 'p1', rows, storage}); registerDockSettings({game});
  return {game, state: createDockState({game, source: ashenSource, storage})};
}
// What Foundry's SceneControls#prepareControls hands the hook to a NON-GM in 14.367: an object keyed by group name. The groups a player may not use
// carry `visible: false` (Foundry sets that itself; the Dock never sets `visible = true`). Core then deletes every invisible control.
const playerControls = () => ({
  tokens: {name: 'tokens', visible: true, tools: {select: {name: 'select'}, target: {name: 'target'}, ruler: {name: 'ruler'}}},
  drawings: {name: 'drawings', visible: true, tools: {select: {name: 'select'}, rect: {name: 'rect'}}},
  notes: {name: 'notes', visible: true, tools: {select: {name: 'select'}, journal: {name: 'journal'}}},
  walls: {name: 'walls', visible: false, tools: {select: {name: 'select'}}}
});

test('a docked player keeps every group Foundry offers them (Tokens, Drawings, Notes), and the Dock never makes a Foundry-hidden group visible', () => {
  const e = player([drow('dockSceneControls', true)]), h = hooks();
  installSceneToolPolicy({game: e.game, hooks: h}).attach(e.state);
  const c = playerControls(); h.call('getSceneControlButtons', c);
  assert.equal(e.state.getState().dockSceneControls, true);
  assert.equal(c.tokens.visible, true); assert.equal(c.drawings.visible, true); assert.equal(c.notes.visible, true, 'before 0.2.6 these two were set to false for a docked player');
  assert.equal(c.walls.visible, false, 'Foundry keeps Walls from players; the Dock leaves that alone');
});

test('the same player undocked sees exactly the same groups (docking is layout only)', () => {
  const docked = player([drow('dockSceneControls', true)]), plain = player([]);
  const out = [];
  for (const e of [docked, plain]) { const h = hooks(); installSceneToolPolicy({game: e.game, hooks: h}).attach(e.state); const c = playerControls(); h.call('getSceneControlButtons', c); out.push(JSON.stringify(c)); }
  assert.equal(out[0], out[1]);
});

test('the GM policy still hides what it is told to, docked or not; the Tokens switch of the list works for players', () => {
  const e = player([drow('dockSceneControls', true), drow('playerTools', JSON.stringify({v: 1, groups: {drawings: {show: false}}})), drow('hideNoteControls', true)]), h = hooks();
  installSceneToolPolicy({game: e.game, hooks: h}).attach(e.state);
  const c = playerControls(); h.call('getSceneControlButtons', c);
  assert.equal(c.drawings.visible, false); assert.equal(c.notes.visible, false); assert.equal(c.tokens.visible, true);
});

test('honesty: the player list says which groups are GM-only and which need a Foundry permission, with the live count of players', () => {
  assert.deepEqual(gmOnlyGroupLabels(), SCENE_CATALOG.filter(g => g.gmOnly || g.id === 'templates').map(g => g.label));
  assert.ok(['Tiles', 'Walls', 'Lighting', 'Ambient Sounds'].every(l => gmOnlyGroupLabels().includes(l)));
  const drawings = SCENE_CATALOG.find(g => g.id === 'drawings');
  assert.match(accessNote(drawings, {yes: 0, total: 4}), /Create Drawings.*Configure Permissions.*0 of 4 players have it/s);
  assert.match(accessNote(drawings, {yes: 1, total: 1}), /1 of 1 player has it/);
  assert.doesNotMatch(accessNote(drawings, null), /Right now/);
  assert.equal(accessNote(SCENE_CATALOG.find(g => g.id === 'tokens'), null), '');
  assert.match(accessNote(SCENE_CATALOG.find(g => g.id === 'regions'), null), /Foundry decides/);
  const users = [{isGM: true, can: () => true}, {isGM: false, can: p => p === 'NOTE_CREATE'}, {isGM: false, can: () => false}];
  assert.deepEqual(playerAccessFromUsers('NOTE_CREATE', users), {yes: 1, total: 2});
  assert.deepEqual(playerAccessFromUsers('DRAWING_CREATE', users), {yes: 0, total: 2});
  assert.equal(playerAccessFromUsers('X', []), null); assert.equal(playerAccessFromUsers('X', null), null);
});

test('no hard-coded Token-only filter remains in the scene tool code', () => {
  for (const f of ['scene-tools.js', 'tool-policy.js']) assert.doesNotMatch(readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), /tokensOnly/);
});
