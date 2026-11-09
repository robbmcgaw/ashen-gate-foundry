/** 0.59.0: the location card's Travel button. Mocked data and a tiny fake document: logic only, not the live canvas. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLocation, publishable, playerView} from '../scripts/model.mjs';
import {buildCardView, cardHtml} from '../scripts/card-view.mjs';
import {createPinCard} from '../scripts/pin-card.mjs';

const loc = (id, extra = {}) => normalizeLocation({id, name: `[TEST] ${id}`, state: 'revealed', type: 'Ruin', sceneUuids: ['Scene.SCENEA'], ...extra});
const view = l => playerView({...l, published: publishable(l)}, []);
const P = {isGM: false}, G = {isGM: true};

test('the card shows Travel only when this user has a scene to go to; the label follows the count', () => {
  const one = cardHtml(buildCardView(P, view(loc('LOC-A')), {canOpenCodex: true, travel: 1}));
  assert.match(one, /data-act="travel"[^>]*>.*Travel<\/button>/s);
  assert.match(one, /data-act="travel"[\s\S]*data-act="codex"/, 'Travel sits before Open in Codex…');
  assert.match(cardHtml(buildCardView(P, view(loc('LOC-A')), {canOpenCodex: true, travel: 2})), /Travel to scene…<\/button>/);
  for (const travel of [0, undefined, -1, 'x']) assert.equal(cardHtml(buildCardView(P, view(loc('LOC-A')), {canOpenCodex: true, travel})).includes('data-act="travel"'), false);
  const onlyTravel = cardHtml(buildCardView(P, view(loc('LOC-A')), {canOpenCodex: false, travel: 1}));
  assert.match(onlyTravel, /<div class="agl-card__foot">.*data-act="travel"/s, 'Travel alone still gets the footer');
  assert.match(cardHtml(buildCardView(G, loc('LOC-A'), {canOpenCodex: true, travel: 1})), /data-act="travel"/, 'the GM card too');
});

// The same tiny fake document as the 0.57.0 card tests.
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.dataset = {}; this.style = {}; this.attrs = {}; this.children = []; this.l = {}; this.hidden = false; this.innerHTML = ''; this.offsetHeight = 200; this.focused = 0; }
  setAttribute(k, v) { this.attrs[k] = v; } hasAttribute(k) { return k in this.attrs; }
  addEventListener(t, f) { (this.l[t] ??= new Set()).add(f); } removeEventListener(t, f) { this.l[t]?.delete(f); }
  append(c) { this.children.push(c); c.parent = this; } remove() { this.removed = true; }
  contains(n) { return n === this; } querySelector() { return null; } closest() { return null; }
  focus() { this.focused++; } getBoundingClientRect() { return {left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600}; }
}
function rig(over = {}) {
  const doc = new El('document'); doc.body = new El('body'); doc.createElement = t => new El(t); doc.querySelectorAll = () => [];
  const win = new El('window'); win.innerWidth = 1000; win.innerHeight = 600;
  const note = {document: {id: 'N1', x: 300, y: 300}, controlIcon: {width: 40, height: 40}};
  const canvas = {app: {view: new El('canvas')}, stage: {worldTransform: {a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0}}};
  const went = [], counts = {K1: 1, K2: 0};
  const card = createPinCard({doc, win, canvas: () => canvas, isGM: () => false, read: ref => ({K1: view(loc('LOC-A')), K2: view(loc('LOC-B'))}[ref] ?? null),
    canOpenCodex: () => true, openCodex: () => {}, travelCount: ref => counts[ref] ?? 0, travel: async ref => { went.push(ref); }, ...over});
  return {card, note, went, counts};
}
const fire = (el, type, e) => [...(el.l[type] ?? [])].forEach(f => f(e));

test('a pin the player can travel to gets Travel; clicking it runs the Codex travel for that pin', async () => {
  const r = rig();
  r.card.open(r.note, 'K1');
  assert.match(r.card.element.innerHTML, /data-act="travel"/);
  fire(r.card.element, 'click', {target: {closest: () => ({dataset: {act: 'travel'}})}});
  await Promise.resolve();
  assert.deepEqual(r.went, ['K1']);
});

test('no scene for this user, a throwing count, or no travel function: no Travel button', () => {
  let r = rig(); r.card.open(r.note, 'K2');
  assert.equal(r.card.element.innerHTML.includes('data-act="travel"'), false);
  r = rig({travelCount: () => { throw new Error('[TEST] boom'); }}); r.card.open(r.note, 'K1');
  assert.equal(r.card.element.innerHTML.includes('data-act="travel"'), false, 'never throws');
  r = rig({travel: undefined}); r.card.open(r.note, 'K1');
  assert.equal(r.card.element.innerHTML.includes('data-act="travel"'), false);
});

test('the button follows a change: refresh shows Travel once the place gets a scene', () => {
  const r = rig(); r.card.open(r.note, 'K2');
  assert.equal(r.card.element.innerHTML.includes('data-act="travel"'), false);
  r.counts.K2 = 1; r.card.refresh();
  assert.match(r.card.element.innerHTML, /data-act="travel"/);
});

test('0.59.2: a scene a player may travel to (in the navigation bar) gives the banner; travel and banner agree', async () => {
  const {mayReadSceneArt} = await import('../scripts/card-view.mjs');
  const {sceneViewable} = await import('../scripts/travel.mjs');
  const user = {isGM: false};
  for (const scene of [{view() {}, navigation: true, testUserPermission: () => false}, {view() {}, navigation: false, testUserPermission: () => true}, {view() {}, navigation: false, testUserPermission: () => false}])
    assert.equal(mayReadSceneArt(scene, user), sceneViewable(scene, user), JSON.stringify({nav: scene.navigation}));
});

test('0.59.2: a banner scene the player cannot read falls back to a scene they may travel to; never without the Image toggle', () => {
  const l = loc('LOC-A', {sceneUuids: ['Scene.GMONLY', 'Scene.TRAVEL']});
  const v = {...view(l), bannerSceneUuid: 'Scene.GMONLY', travelScenes: ['Scene.TRAVEL']};
  const art = uuid => ({'Scene.TRAVEL': 'scenes/travel.webp'}[uuid] ?? '');
  assert.equal(buildCardView(P, v, {resolveSceneArt: art}).banner.src, 'scenes/travel.webp');
  const off = {...v}; delete off.bannerSceneUuid;
  assert.equal(buildCardView(P, off, {resolveSceneArt: art}).banner.source, 'none', 'Image toggle off at Publish: no scene banner at all');
  assert.equal(buildCardView(P, {...v, bannerSceneUuid: 'Scene.TRAVEL'}, {resolveSceneArt: art}).banner.src, 'scenes/travel.webp');
});
