/**
 * F1: the scene-view action is called "View scene" (one scene) or "View scene…" (several) everywhere: the location card, the button under a place's
 * name, the list and pin right-click menu, the chooser ("View which scene?") and Player Preview. Its tooltip says the party doesn't move.
 * The Travel tab keeps the name Travel; the API names (travelScenes, travelToLocation) stay. Mocked Foundry, synthetic [TEST] data.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {travelLabel, VIEW_SCENE_TIP, TRAVEL_UNAVAILABLE} from '../scripts/travel.mjs';
import {chooseScene, showTravelMenu, closeTravelMenu} from '../scripts/travel-ui.mjs';
import {buildCardView, cardHtml} from '../scripts/card-view.mjs';
import {travelHtml} from '../scripts/overland-view.mjs';
import {createApi} from '../scripts/api.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const btn = (action, label) => `<button type="button" class="ag-btn" data-action="${action}"><span>${esc(label)}</span></button>`;

test('View scene: one name, a dialog ellipsis only when there is a choice, and the tooltip says the party does not move', () => {
  assert.equal(travelLabel(1), 'View scene');
  assert.equal(travelLabel(3), 'View scene…');
  assert.equal(VIEW_SCENE_TIP, "Opens the place's scene for you only; the party doesn't move.");
  assert.doesNotMatch(TRAVEL_UNAVAILABLE, /Travel/);
});

test('View scene: the location card button carries the label and the tooltip; it never says Travel', () => {
  const view = {key: 'pktest000001', state: 'revealed', name: '[TEST] Ford', description: '[TEST] Water.'};
  for (const n of [1, 2]) {
    const html = cardHtml(buildCardView({isGM: false}, view, {canOpenCodex: true, travel: n}));
    const button = html.match(/<button[^>]*data-act="travel"[^>]*>[\s\S]*?<\/button>/)[0];
    assert.match(button, new RegExp(travelLabel(n)));
    assert.match(button, /data-tooltip="Opens the place&#39;s scene for you only; the party doesn&#39;t move\."/);
    assert.doesNotMatch(button.replace(/<[^>]+>/g, ' '), /Travel/);
  }
});

test('View scene: the chooser asks "View which scene?" and never says Travel', async () => {
  let seen = null;
  globalThis.foundry = {applications: {api: {DialogV2: {wait: async opts => { seen = opts; return 'Scene.b'; }}}}};
  try {
    const picked = await chooseScene([{uuid: 'Scene.a', name: '[TEST] A'}, {uuid: 'Scene.b', name: '[TEST] B'}]);
    assert.equal(picked, 'Scene.b');
    assert.equal(seen.window.title, 'View which scene?');
    assert.doesNotMatch(seen.content, /Travel/);
    assert.match(seen.content, /doesn.t move/);
  } finally { delete globalThis.foundry; }
});

test('View scene: the right-click menu item says View scene / View scene…', () => {
  class El {
    constructor(tag) { this.tagName = tag; this.children = []; this.style = {}; this.attrs = {}; this.l = {}; this.innerHTML = ''; }
    setAttribute(k, v) { this.attrs[k] = v; } append(c) { this.children.push(c); } remove() {} contains() { return false; }
    addEventListener(t, f) { this.l[t] = f; } focus() {}
  }
  const doc = {body: new El('body'), createElement: t => new El(t), addEventListener() {}, removeEventListener() {}};
  const one = showTravelMenu({ref: 'pk', count: 1, doc});
  assert.match(one.children[0].innerHTML, /<span>View scene<\/span>/);
  closeTravelMenu();
  const many = showTravelMenu({ref: 'pk', count: 2, doc});
  assert.match(many.children[0].innerHTML, /<span>View scene…<\/span>/);
  closeTravelMenu();
});

test('View scene: the Travel tab keeps the name Travel, and the API keeps travelScenes / travelToLocation', async () => {
  const st = {day: 1, left: 3, total: 3, used: 0, requests: [], journal: [], modifiers: {conditions: [], bonuses: []}, pathfinder: null, destination: '', area: ''};
  const html = travelHtml({state: st, gm: false, userId: 'p1'}, {esc, btn});
  assert.match(html, /<span>Travel<\/span>/);
  const api = createApi({version: '0.0.0-test', isGM: () => false, playerAccessEnabled: () => true, readViews: () => []});
  assert.equal(typeof api.travelScenes, 'function');
  assert.equal(typeof api.travelToLocation, 'function');
  assert.deepEqual(await api.travelToLocation('nope'), {ok: false, reason: TRAVEL_UNAVAILABLE});
});
