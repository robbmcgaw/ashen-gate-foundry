import {test} from 'node:test';
import assert from 'node:assert/strict';

// Minimal Foundry globals: hooks are recorded, ApplicationV2 is a stub that renders through _renderHTML/_replaceHTML.
const hooks = {};
const notes = [];
globalThis.Hooks = {on: (n, fn) => { (hooks[n] ??= []).push(fn); }, once: (n, fn) => { (hooks[n] ??= []).push(fn); }};
const mod = {version: '0.0.0-test'};
let gm = true;
globalThis.game = {modules: {get: id => (id === 'ashen-gate-auto-walls' ? mod : null)}, get user() { return {isGM: gm, id: 'u1'}; }};
globalThis.ui = {notifications: {info: m => notes.push(m), warn: m => notes.push(m), error: m => notes.push(m)}};
let rendered = 0;
class FakeApp {
  constructor(options) { this.options = options; this.rendered = false; }
  render() { rendered++; this.rendered = true; return this; }
  close() { this.rendered = false; return this; }
}
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}, utils: {randomID: () => 'BATCH'}};

await import('../scripts/main.mjs');
for (const fn of hooks.init ?? []) fn();

test('the Walls controls get the Auto Walls button for the GM only', () => {
  const controls = {walls: {tools: {select: {}}}};
  for (const fn of hooks.getSceneControlButtons) fn(controls);
  assert.ok(controls.walls.tools['ashen-gate-auto-walls']);
  gm = false;
  const players = {walls: {tools: {select: {}}}};
  for (const fn of hooks.getSceneControlButtons) fn(players);
  assert.ok(!players.walls.tools['ashen-gate-auto-walls']);
  gm = true;
});

test('api.open opens one window for the GM and refuses players', () => {
  gm = false;
  assert.equal(mod.api.open(), null);
  assert.match(notes.at(-1), /for the GM/);
  gm = true;
  const app = mod.api.open();
  assert.ok(app);
  assert.equal(rendered, 1);
  assert.equal(mod.api.open(), app, 'a second open brings the same window forward');
});

test('a broken controls object never throws out of the hook', () => {
  assert.doesNotThrow(() => { for (const fn of hooks.getSceneControlButtons) fn(null); });
});
