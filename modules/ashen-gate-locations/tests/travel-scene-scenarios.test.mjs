/**
 * Scene Travel scenarios ("Only you move"): the map pin's location card, the Codex's own Travel flow (travel-ui.mjs) and the API rules, walked end to end
 * with the store on mocked Foundry journals, fake scenes (only Scene#view may be called) and the card's small fake document. Synthetic [TEST] data.
 * These prove the rules and the wiring, not the live canvas, the real chooser dialog or Forge.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installFoundry, gm, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {travel, travelCount} from '../scripts/travel-ui.mjs';
import {createPinCard} from '../scripts/pin-card.mjs';

const calls = [];
let viewing = null, loading = false;
const makeScene = (id, name, {navigation = false, observers = []} = {}) => ({
  documentName: 'Scene', id, uuid: `Scene.${id}`, name, navigation,
  testUserPermission: (user, need) => user.isGM || (need === 'OBSERVER' && observers.includes(user.id)),
  view: async () => { calls.push(['view', id]); viewing = id; },
  activate: async () => { calls.push(['activate', id]); }
});
let SCENES = {};
const resolveScene = uuid => SCENES[String(uuid).replace('Scene.', '')] ?? null;

function boot({access = true, testPlayers = []} = {}) {
  const game = installFoundry();
  game.users = [gm, player, {id: 'p2', isGM: false}, {id: 'p9', isGM: false}];
  calls.length = 0; viewing = null; loading = false;
  SCENES = {
    town: makeScene('town', '[TEST] Town Square', {navigation: true}),
    crypt: makeScene('crypt', '[TEST] Crypt Level', {observers: ['p1']}),
    vault: makeScene('vault', '[TEST] Secret Vault')
  };
  const world = {access, testPlayers: new Set(testPlayers)};
  const mod = {version: '0.0.0-test', active: true};
  mod.api = createApi({version: '0.0.0-test', isGM: () => game.user.isGM, playerAccessEnabled: () => world.access || world.testPlayers.has(game.user.id), setPlayerAccess: async () => {},
    readAll, writeAll, readViews, placeNote, open: () => {}, openLocation: () => {}, resolveScene, currentUser: () => game.user,
    sceneState: () => ({viewingId: viewing, loading, ready: true})});
  game.modules = {get: id => (id === 'ashen-gate-locations' ? mod : null)};
  globalThis.fromUuidSync = uuid => resolveScene(uuid);
  return {game, api: mod.api, world};
}
const asGM = game => { game.user = gm; };
const asPlayer = (game, who = player) => { game.user = who; };
async function seed(api, {id = 'LOC-TEST-HALL', state = 'revealed', scenes = ['Scene.town', 'Scene.crypt', 'Scene.vault'], travelScenes = ['Scene.town', 'Scene.crypt']} = {}) {
  await api.saveLocation({id, name: `[TEST] ${id.slice(9)}`, sceneUuids: scenes, travelSceneUuids: travelScenes, description: 'A [TEST] place.'});
  await api.setLocationState(id, state);
  return api.getLocation(id).pinKey;
}

// The card's tiny fake document (as in the 0.57.0 / 0.59.0 card tests).
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.dataset = {}; this.style = {}; this.attrs = {}; this.children = []; this.l = {}; this.hidden = false; this.innerHTML = ''; this.offsetHeight = 200; }
  setAttribute(k, v) { this.attrs[k] = v; } hasAttribute(k) { return k in this.attrs; }
  addEventListener(t, f) { (this.l[t] ??= new Set()).add(f); } removeEventListener(t, f) { this.l[t]?.delete(f); }
  append(c) { this.children.push(c); } remove() {} contains(n) { return n === this; } querySelector() { return null; } closest() { return null; }
  focus() {} getBoundingClientRect() { return {left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800}; }
}
/** The card wired the way main.mjs wires it: read() by role, the Codex's own travelCount / travel. */
function cardFor(game, api, {choose = async scenes => scenes[0].uuid, warned = [], informed = []} = {}) {
  const doc = new El('document'); doc.body = new El('body'); doc.createElement = t => new El(t); doc.querySelectorAll = () => [];
  const win = new El('window'); win.innerWidth = 1280; win.innerHeight = 800;
  const canvas = {app: {view: new El('canvas')}, stage: {worldTransform: {a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0}}};
  const card = createPinCard({doc, win, canvas: () => canvas, isGM: () => game.user.isGM,
    read: ref => (game.user.isGM ? readAll().find(l => l.pinKey === ref || l.id === ref) : readViews().find(v => v.key === ref || v.id === ref)) ?? null,
    canOpenCodex: () => true, openCodex: () => {}, label: () => '', resolveSceneArt: () => '',
    travelCount: ref => travelCount(ref, api), travel: ref => travel(ref, {api, choose, notify: t => warned.push(t), inform: t => informed.push(t)})});
  const note = {document: {id: 'N1', x: 400, y: 300}, controlIcon: {width: 40, height: 40}};
  const click = async () => { [...(card.element.l.click ?? [])].forEach(f => f({target: {closest: () => ({dataset: {act: 'travel'}})}})); for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
  return {card, note, click, warned, informed};
}

test('scenario: the pin card as GM, as a player and for a hidden place; Travel views the scene for this user only and never activates it', async () => {
  const {game, api} = boot();
  const key = await seed(api);
  const hiddenKey = await seed(api, {id: 'LOC-TEST-CELLAR', state: 'hidden', scenes: ['Scene.vault'], travelScenes: ['Scene.vault']});

  asGM(game);
  let picked = null;
  const gmCard = cardFor(game, api, {choose: async scenes => { picked = scenes.map(s => s.name); return 'Scene.vault'; }});
  gmCard.card.open(gmCard.note, key);
  assert.match(gmCard.card.element.innerHTML, /View scene…<\/button>/, 'the GM gets every linked scene: three, so a choice');
  await gmCard.click();
  assert.deepEqual(picked, ['[TEST] Crypt Level', '[TEST] Secret Vault', '[TEST] Town Square']);
  assert.deepEqual(calls, [['view', 'vault']]);
  gmCard.card.close();
  gmCard.card.open(gmCard.note, hiddenKey);
  assert.match(gmCard.card.element.innerHTML, /data-act="travel"/, 'the GM can travel to a hidden place\'s scene');

  calls.length = 0;
  asPlayer(game);
  let offered = null;
  const pCard = cardFor(game, api, {choose: async scenes => { offered = scenes.map(s => s.name); return 'Scene.crypt'; }});
  pCard.card.open(pCard.note, key);
  assert.match(pCard.card.element.innerHTML, /View scene…<\/button>/);
  await pCard.click();
  assert.deepEqual(offered, ['[TEST] Crypt Level', '[TEST] Town Square'], 'only switched-on scenes this player may view; the Vault is never named');
  assert.deepEqual(calls, [['view', 'crypt']]);
  assert.equal(calls.some(c => c[0] === 'activate'), false);
  assert.equal(pCard.card.open(pCard.note, hiddenKey), false, 'a hidden place has no card for a player at all');
});

test('scenario: a place revealed mid-session gets Travel on the open card when the GM reveals it (refresh), and loses it when hidden again', async () => {
  const {game, api} = boot();
  const key = await seed(api, {state: 'unidentified', travelScenes: ['Scene.town']});
  asPlayer(game);
  const c = cardFor(game, api);
  assert.equal(c.card.open(c.note, key), true, 'the unidentified card opens');
  assert.equal(c.card.element.innerHTML.includes('data-act="travel"'), false, 'but offers no Travel');
  asGM(game); await api.setLocationState('LOC-TEST-HALL', 'revealed'); asPlayer(game);
  c.card.refresh();
  assert.match(c.card.element.innerHTML, /data-act="travel"[^>]*>.*View scene<\/button>/s, 'one scene: plain View scene');
  await c.click();
  assert.deepEqual(calls, [['view', 'town']]);
  asGM(game); await api.setLocationState('LOC-TEST-HALL', 'hidden'); asPlayer(game);
  c.card.refresh();
  assert.equal(c.card.isOpen, false, 'hiding it closes the player\'s card');
});

test('edge: a scene deleted after linking drops out; a stale Travel button warns and views nothing', async () => {
  const {game, api} = boot();
  const key = await seed(api, {scenes: ['Scene.town'], travelScenes: ['Scene.town']});
  asPlayer(game);
  const c = cardFor(game, api);
  c.card.open(c.note, key);
  assert.match(c.card.element.innerHTML, /data-act="travel"/);
  delete SCENES.town;                     // the GM deletes the scene while the card is open
  await c.click();
  assert.deepEqual(calls, []);
  assert.deepEqual(c.warned, ["There's no scene to view for that location."], 'never silent');
  c.card.refresh();
  assert.equal(c.card.element.innerHTML.includes('data-act="travel"'), false, 'the next redraw drops the button');
  asGM(game);
  assert.deepEqual(api.travelScenes('LOC-TEST-HALL'), [], 'the GM has nothing to travel to either');
});

test('edge: several scenes and the chooser is cancelled: nothing happens and nothing is reported as a failure', async () => {
  const {game, api} = boot();
  const key = await seed(api);
  asPlayer(game);
  const c = cardFor(game, api, {choose: async () => null});
  c.card.open(c.note, key);
  await c.click();
  assert.deepEqual([calls, c.warned], [[], []]);
});

test('edge: Travel to the scene already on screen says so; a scene still loading asks to wait; neither moves anyone', async () => {
  const {game, api} = boot();
  const key = await seed(api, {scenes: ['Scene.town'], travelScenes: ['Scene.town']});
  asPlayer(game);
  const c = cardFor(game, api);
  c.card.open(c.note, key);
  await c.click();
  await c.click();
  assert.deepEqual(calls, [['view', 'town']]);
  assert.deepEqual(c.informed, ["You're already viewing that scene."]);
  viewing = null; loading = true;
  await c.click();
  assert.match(c.warned.at(-1), /finish loading/);
  assert.equal(calls.length, 1);
});

test('permissions: Player Access off gives a player no Travel on the card or through the API; a Test player keeps it', async () => {
  const {game, api, world} = boot({access: false, testPlayers: ['p9']});
  const key = await seed(api);
  asPlayer(game);
  assert.deepEqual(api.travelScenes(key), []);
  assert.equal((await api.travelToLocation(key, {sceneUuid: 'Scene.town'})).ok, false);
  const c = cardFor(game, api);
  if (c.card.open(c.note, key)) assert.equal(c.card.element.innerHTML.includes('data-act="travel"'), false, 'the card may open (it reads only the player\'s own views), without Travel');
  asPlayer(game, {id: 'p9', isGM: false});
  assert.deepEqual(api.travelScenes(key).map(s => s.uuid), ['Scene.town'], 'a Test player: only the navigation scene (no Observer on the crypt)');
  world.access = true; asPlayer(game);
  assert.deepEqual(api.travelScenes(key).map(s => s.uuid), ['Scene.crypt', 'Scene.town']);
});

test('edge: a player without the place revealed to them (Selected players) gets no card and no Travel; one in the audience does', async () => {
  const {game, api} = boot();
  const key = await seed(api, {scenes: ['Scene.town'], travelScenes: ['Scene.town']});
  asGM(game);
  await api.setAudience('LOC-TEST-HALL', {mode: 'selected', userIds: ['p2']});
  asPlayer(game);
  assert.deepEqual(api.travelScenes(key), [], 'p1 is not in the audience');
  const c = cardFor(game, api);
  assert.equal(c.card.open(c.note, key), false);
  asPlayer(game, {id: 'p2', isGM: false});
  assert.deepEqual(api.travelScenes(key).map(s => s.uuid), ['Scene.town']);
});
