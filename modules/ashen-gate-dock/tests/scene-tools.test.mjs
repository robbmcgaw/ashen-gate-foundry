// The hook that hides scene groups and tools, the per-profile state it reads, and the GM lockout guards. Mocked hooks and controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {registerDockSettings, GM_VIEW_KEYS, DEF_BY_KEY} from '../scripts/settings.js';
import {createDockState, SAFE_MODE_KEY} from '../scripts/state.js';
import {ashenSource} from '../scripts/presets/ashen-source.js';
import {installSceneToolPolicy, hiddenGroupsFor, rebuildSceneControls} from '../scripts/scene-tools.js';
import {shouldHideTab} from '../scripts/sidebar-tabs.js';
import {createApi} from '../scripts/api.js';
import {createRegistry} from '../scripts/registry.js';
import {makeGame, settle} from './helpers.mjs';

const D = 'ashen-gate-dock', M = 'ashen-gate-manager';
function env({isGM = false, rows = [], safe = false} = {}) {
  const storage = fakeStorage(); if (safe) storage.setItem(SAFE_MODE_KEY, '1');
  const game = makeGame({isGM, userId: 'u1', rows, storage}); registerDockSettings({game});
  const state = createDockState({game, source: ashenSource, storage});
  return {game, state, storage};
}
const drow = (key, value, user = null) => ({key: `${D}.${key}`, value, user});
const mrow = (key, value) => ({key: `${M}.${key}`, value, user: null});
const hooks = () => { const list = []; return {list, on: (n, fn) => { list.push([n, fn]); return list.length; }, off: (n, id) => { list[id - 1] = null; }, call: (n, ...a) => list.filter(Boolean).forEach(([name, fn]) => name === n && fn(...a))}; };
const controls = () => ({tokens: {name: 'tokens', tools: {select: {name: 'select'}, target: {name: 'target'}, ruler: {name: 'ruler'}}}, regions: {name: 'regions', tools: {select: {name: 'select'}}}, notes: {name: 'notes', tools: {select: {name: 'select'}}}, walls: {name: 'walls', tools: {select: {name: 'select'}, wall: {name: 'wall'}}}});
const tools = j => JSON.stringify({v: 1, groups: j});

test('player profile defaults are today\'s Manager defaults; the GM profile hides nothing and has the GM defaults', () => {
  const p = env().state.getState();
  assert.deepEqual([p.hideRegionControls, p.hideNoteControls, p.hidePlayersList, p.collapsePlayerSidebar, p.autoCollapseSeconds, p.pullSceneNavigationLeft, p.dockSceneControls, p.hideLaunchersWithDock, p.playerDock], [false, false, false, false, 8, false, false, true, false]);
  assert.deepEqual(p.playerSidebarTabs, {keep: [], hide: [], others: 'keep'}); assert.deepEqual(p.toolPolicy, {v: 1, groups: {}}); assert.equal(p.profile, 'player');
  const g = env({isGM: true}).state.getState();
  assert.deepEqual([g.hideRegionControls, g.hideNoteControls, g.hidePlayersList, g.collapsePlayerSidebar, g.autoCollapseSeconds, g.pullSceneNavigationLeft, g.dockSceneControls], [false, false, false, false, 0, false, false]);
  assert.deepEqual(g.toolPolicy, {v: 1, groups: {}}); assert.equal(g.profile, 'gm'); assert.equal(g.gmDock, true);
});

test('the old single Region/Note switch is the starting value of both new switches only while they are unset; it is never written or removed', () => {
  const old = env({rows: [mrow('hidePlayerSceneTools', true)]});
  let s = old.state.getState(); assert.deepEqual([s.hideRegionControls, s.hideNoteControls], [true, true]);
  const own = env({rows: [mrow('hidePlayerSceneTools', true), drow('hideRegionControls', false)]}); s = own.state.getState();
  assert.deepEqual([s.hideRegionControls, s.hideNoteControls], [false, true], 'one set, the other still starts from the old key');
  const dockOld = env({rows: [drow('hidePlayerSceneTools', true), drow('migrationMarker', '{"v":2}')]}); s = dockOld.state.getState(); assert.deepEqual([s.hideRegionControls, s.hideNoteControls], [true, true]);
  assert.deepEqual(old.game.calls, []);
  const bad = env({rows: [drow('hideRegionControls', 'maybe'), drow('hidePlayerSceneTools', true)]}); assert.equal(bad.state.getState().hideRegionControls, false, 'a malformed new value reads as the default, not as the old key');
});

test('the GM view is separate from the players\': GM keys drive a GM, world keys drive a player', () => {
  const rows = [drow('hidePlayersList', true), drow('gmHidePlayersList', false, 'u1'), drow('gmCollapseSidebar', true, 'u1'), drow('playerTools', tools({walls: {show: false}})), drow('gmTools', tools({tiles: {show: false}}), 'u1')];
  const player = env({rows}).state.getState(), gm = env({isGM: true, rows}).state.getState();
  assert.equal(player.hidePlayersList, true); assert.equal(player.collapsePlayerSidebar, false); assert.equal(player.toolPolicy.groups.walls.show, false);
  assert.equal(gm.hidePlayersList, false); assert.equal(gm.collapsePlayerSidebar, true); assert.equal(gm.toolPolicy.groups.tiles.show, false); assert.ok(!gm.toolPolicy.groups.walls);
});

test('malformed tool policies read as "hide nothing"', () => {
  for (const raw of ['{nope', '{"v":9}', '[]']) assert.deepEqual(env({rows: [drow('playerTools', raw)]}).state.getState().toolPolicy, {v: 1, groups: {}});
});

test('the hook hides groups and tools for the current profile, live, and only the profile\'s own policy applies', async () => {
  const e = env({rows: [drow('playerTools', tools({walls: {show: false}, tokens: {tools: {target: false}}})), drow('hideRegionControls', true)]});
  const h = hooks(), ui = {controls: {render: o => ui.rendered.push(o), control: {name: 'tokens'}}, rendered: []};
  const t = installSceneToolPolicy({game: e.game, hooks: h, getUi: () => ui}); t.attach(e.state);
  const c = controls(); h.call('getSceneControlButtons', c);
  assert.equal(c.walls.visible, false); assert.equal(c.regions.visible, false); assert.equal(c.notes.visible, undefined); assert.equal(c.tokens.tools.target.visible, false); assert.equal(c.tokens.tools.select.visible, undefined);
  assert.deepEqual(ui.rendered, [{reset: true}], 'attached with something to hide: rebuilt once');
  await e.state.write('hideNoteControls', true).catch(() => {});
  const gmEnv = env({isGM: true, rows: [drow('playerTools', tools({walls: {show: false}}))]}); const gh = hooks(); const g = installSceneToolPolicy({game: gmEnv.game, hooks: gh}); g.attach(gmEnv.state);
  const gc = controls(); gh.call('getSceneControlButtons', gc); assert.equal(gc.walls.visible, undefined, 'a GM is not affected by the players\' policy');
});

test('live toggle: a change rebuilds with reset, and activates Tokens when the open group is the one going away; unchanged state does not rebuild', async () => {
  const e = env({isGM: true}); e.game.user.isGM = true;
  const h = hooks(), ui = {controls: {render: o => ui.rendered.push(o), control: {name: 'walls'}}, rendered: []};
  const t = installSceneToolPolicy({game: e.game, hooks: h, getUi: () => ui}); t.attach(e.state);
  assert.deepEqual(ui.rendered, [], 'nothing to hide at attach: the controls are left as Foundry built them');
  await e.state.write('gmTools', tools({walls: {show: false}}));
  assert.deepEqual(ui.rendered, [{reset: true, control: 'tokens'}]);
  await e.state.write('gmHidePlayersList', true); assert.equal(ui.rendered.length, 1, 'an unrelated setting does not rebuild the controls');
  await e.state.write('gmTools', tools({walls: {show: false}, tiles: {show: false}}));
  ui.controls.control = {name: 'tokens'}; await e.state.write('gmTools', ''); assert.deepEqual(ui.rendered.at(-1), {reset: true});
  assert.equal(rebuildSceneControls({controls: {initialize: o => { ui.init = o; }}}), true); assert.equal(rebuildSceneControls(null), false);
});

test('robust to other modules\' hooks: tools they add before or after are covered by id, and a throwing neighbour does not matter', () => {
  const e = env({rows: [drow('playerTools', tools({tokens: {others: 'hide', tools: {select: true}}}))]});
  const h = hooks(); h.on('getSceneControlButtons', c => { c.tokens.tools.findMy = {name: 'findMy'}; });
  const t = installSceneToolPolicy({game: e.game, hooks: h}); t.attach(e.state);
  h.on('getSceneControlButtons', c => { throw new Error('other module broke'); });
  const c = controls(); assert.throws(() => h.call('getSceneControlButtons', c), /other module/);
  assert.equal(c.tokens.tools.findMy.visible, false, 'added before ours: hidden by "new tools: Hide"'); assert.equal(c.tokens.tools.select.visible, undefined);
  const c2 = controls(); h.list[1][1](c2); assert.equal(c2.tokens.tools.ruler.visible, false);
});

test('lockout guards for the GM: Tokens, Select, Chat and Settings can never be hidden; the plan from a hostile policy still keeps them', () => {
  const e = env({isGM: true, rows: [drow('gmTools', tools({tokens: {show: false, others: 'hide'}, walls: {show: false}}), 'u1'), drow('gmSidebarTabs', JSON.stringify({keep: [], hide: ['chat', 'settings', 'journal'], others: 'hide'}), 'u1')]});
  const h = hooks(); installSceneToolPolicy({game: e.game, hooks: h}).attach(e.state);
  const c = controls(); h.call('getSceneControlButtons', c);
  assert.equal(c.tokens.visible, undefined); assert.equal(c.tokens.tools.select.visible, undefined); assert.equal(c.walls.visible, false);
  assert.ok(!hiddenGroupsFor(e.state.getState(), true).includes('tokens'));
  const policy = e.state.getState().playerSidebarTabs;
  assert.equal(shouldHideTab({isGM: true, policy, tabId: 'chat'}), false); assert.equal(shouldHideTab({isGM: true, policy, tabId: 'settings'}), false); assert.equal(shouldHideTab({isGM: true, policy, tabId: 'journal'}), true);
  assert.equal(shouldHideTab({isGM: false, policy, tabId: 'settings'}), true, 'a player keeps no protected tab but Chat');
  assert.equal(shouldHideTab({isGM: false, policy, tabId: 'chat'}), false);
});

test('safe mode (localStorage in this browser) makes the GM profile hide nothing, and does not touch the players\'', () => {
  const rows = [drow('gmTools', tools({walls: {show: false}}), 'u1'), drow('gmHidePlayersList', true, 'u1'), drow('playerTools', tools({walls: {show: false}}))];
  const gm = env({isGM: true, rows, safe: true}).state.getState(); assert.equal(gm.safeMode, true); assert.deepEqual(gm.toolPolicy, {v: 1, groups: {}}); assert.equal(gm.hidePlayersList, false);
  const player = env({rows, safe: true}).state.getState(); assert.equal(player.toolPolicy.groups.walls.show, false); assert.equal(player.safeMode, false);
});

test('api.resetGmView: GM only, puts exactly the GM-profile keys back to their defaults, leaves the players\' settings alone', async () => {
  const rows = [drow('gmTools', tools({walls: {show: false}}), 'u1'), drow('gmHidePlayersList', true, 'u1'), drow('gmAutoCollapseSeconds', 30, 'u1'), drow('playerTools', tools({tiles: {show: false}}))];
  const e = env({isGM: true, rows}); const registry = createRegistry({game: e.game, warn() {}});
  const api = createApi({game: e.game, registry, state: e.state, status: () => ({state: 'running'}), openSetup: async () => {}, mountSetup: () => ({})});
  const done = await api.resetGmView(); assert.deepEqual(done, [...GM_VIEW_KEYS]);
  const s = e.state.getState(); assert.deepEqual([s.hidePlayersList, s.autoCollapseSeconds], [false, 0]); assert.deepEqual(s.toolPolicy, {v: 1, groups: {}});
  assert.ok(e.game.calls.every(c => GM_VIEW_KEYS.includes(c[1])), 'only GM-profile keys were written'); assert.equal(e.game.settings.get(D, 'playerTools'), tools({tiles: {show: false}}));
  const p = env({rows}); const preg = createRegistry({game: p.game, warn() {}});
  const papi = createApi({game: p.game, registry: preg, state: p.state, status: () => ({state: 'running'}), openSetup: async () => {}, mountSetup: () => ({})});
  await assert.rejects(papi.resetGmView(), /Only GMs/); assert.deepEqual(p.game.calls, []);
  assert.equal(DEF_BY_KEY.get('gmAutoCollapseSeconds').default, 0); void settle;
});
