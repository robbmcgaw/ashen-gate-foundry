/** 0.73.0: Ashen Gate → Locations is the current-location card plus Open Locations…. Mocked Foundry: proves the markup, the API calls, the permission
 *  fallbacks and the saved-state fallback; it does not prove how the live Hub looks or that Locations' real API answers this way. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import {ashenGateTab, openPartner, panelState, PANELS, AG_PANELS} from '../scripts/partners.mjs';
import {ACTIONS, EDITS} from '../scripts/sheet.mjs';

const ID = 'ashen-gate-locations';
const calls = [];
const view = (over = {}) => ({id: 'LOC-TEST-MILL', key: 'pin-mill', state: 'revealed', name: '[TEST] Millbrook <b>', active: true, description: 'A quiet mill.\nSmoke on the hill.',
  conditions: [{label: 'Harsh Weather', text: 'Rain all day'}], children: [{id: 'LOC-TEST-LOFT', key: 'pin-loft', name: '[TEST] Loft'}, {key: 'pin-x', name: 'Someone\'s Place'}], ...over});
function mods({views = [view()], extra = {}, gm = false} = {}) {
  const api = {
    activeLocations: () => { calls.push(['active']); return views.map(v => ({id: gm ? v.id : undefined, key: v.key, name: v.name, state: v.state})); },
    getLocation: ref => { calls.push(['get', ref]); const v = views.find(x => x.key === ref || x.id === ref); return v ? (gm ? {...v, published: {...v}} : v) : null; },
    childrenOf: ref => { calls.push(['children', ref]); return views.find(x => x.key === ref || x.id === ref)?.children ?? []; },
    openLocation: ref => calls.push(['openLocation', ref]), open: () => calls.push(['open']),
    listModel: () => { throw new Error('the Hub must not draw the Locations list any more'); },
    embed: {modes: ['character'], mount: () => { throw new Error('the embed must not be used'); }}, ...extra};
  return {[ID]: {active: true, api}};
}
const tab = (sheet = {agTab: ID}) => ashenGateTab({actor: makeActor(), sheet});
const reset = () => { calls.length = 0; };

test('shows the current location card (escaped, description, conditions, Places Here) and one primary Open Locations… button', () => {
  reset(); installGlobals({user: users.owner, modules: mods()});
  const html = tab();
  assert.match(html, /\[TEST\] Millbrook &lt;b&gt;/);
  assert.match(html, /A quiet mill\.<br>Smoke on the hill\./);
  assert.match(html, /<strong>Harsh Weather<\/strong><br>Rain all day/);
  assert.match(html, /Places Here[\s\S]*\[TEST\] Loft[\s\S]*Someone&#39;s Place|Places Here[\s\S]*\[TEST\] Loft[\s\S]*Someone's Place/);
  assert.match(html, /Here now/);
  assert.equal((html.match(/Open Locations…/g) ?? []).length, 1, 'exactly one Open button');
  assert.match(html, /class="ag-btn ag-btn--primary" data-action="partner-open" data-partner="ashen-gate-locations"[^>]*data-ag-always/);
  assert.doesNotMatch(html, /data-agch-embed|agch-loc__|data-agch-loc|Filters|Sort by/, 'no embedded list, filters or sorting');
  assert.deepEqual(calls.filter(c => c[0] === 'get'), [['get', 'pin-mill']], 'a player is asked by the pin key');
});

test('the place name and Places Here entries open Locations\' own record window; the button opens its window', async () => {
  reset(); installGlobals({user: users.owner, modules: mods()});
  const html = tab();
  assert.match(html, /data-action="partner-open" data-partner="ashen-gate-locations" data-ref="LOC-TEST-MILL"/);
  assert.match(html, /data-ref="LOC-TEST-LOFT"/); assert.match(html, /data-ref="pin-x"/, 'an unidentified child opens by its pin key');
  reset();
  await openPartner(makeActor(), ID, 'LOC-TEST-MILL'); await openPartner(makeActor(), ID);
  assert.deepEqual(calls, [['openLocation', 'LOC-TEST-MILL'], ['open']]);
  assert.ok(ACTIONS['partner-open']);
});

test('an unidentified place shows only its label and teaser; a hidden one (null view) never shows', () => {
  reset(); installGlobals({user: users.owner, modules: mods({views: [
    view({key: 'pin-u', id: undefined, state: 'unidentified', name: 'A ruined mill', teaser: 'Smoke over the hill.', description: 'SECRET', conditions: [{label: 'Secret', text: 'x'}], children: [{key: 'k', name: 'SECRET CHILD'}]}),
    view({key: 'pin-h', name: 'Hidden Keep', description: 'HIDDEN TEXT'})]})});
  const api = globalThis.game.modules.get(ID).api; const real = api.getLocation;
  api.getLocation = ref => ref === 'pin-h' ? null : real(ref);
  const html = tab();
  assert.match(html, /A ruined mill/); assert.match(html, /Smoke over the hill\./); assert.match(html, /Unidentified/);
  assert.doesNotMatch(html, /SECRET|Hidden Keep|HIDDEN TEXT/);
});

test('no current location: a short empty state and the button; no Locations: disabled button with a reason; older Locations without activeLocations', () => {
  installGlobals({user: users.owner, modules: mods({views: []})});
  let html = tab(); assert.match(html, /No current location/); assert.match(html, /Open Locations…/);
  installGlobals({user: users.gm, modules: {}});
  html = ashenGateTab({actor: makeActor(), sheet: {agTab: ID}});   // GM keeps the tab (module off)
  assert.match(html, /Locations is not active in this world\./); assert.match(html, /data-partner="ashen-gate-locations"[^>]*disabled/);
  installGlobals({user: users.owner, modules: mods({extra: {activeLocations: undefined}})});
  html = tab(); assert.match(html, /Open Locations to see where the party is\./); assert.match(html, /Open Locations…/);
});

test('Player Access off: Locations refuses, the tab drops out for a player (no error), the GM still sees a message', () => {
  const refuse = {activeLocations: () => { throw new Error('Locations is not available to you.'); }};
  const warn = console.warn; console.warn = () => {};
  try {
    installGlobals({user: users.owner, modules: mods({extra: refuse})});
    const html = ashenGateTab({actor: makeActor(), sheet: {agTab: ID}});
    assert.doesNotMatch(html, /Locations<\/span>|Open Locations/, 'dropped like a hidden tab');
    assert.match(html, /Nothing here yet/, 'only Locations is installed in this mock, so the tab area shows its empty state, not an error');
    installGlobals({user: users.gm, modules: mods({extra: refuse})});
    assert.match(ashenGateTab({actor: makeActor(), sheet: {agTab: ID}}), /Not available to you right now/);
  } finally { console.warn = warn; }
});

test('GM: shows the published part of the record by its LOC id; no conditions are guessed from the draft', () => {
  reset(); installGlobals({user: users.gm, modules: mods({gm: true})});
  const html = tab();
  assert.deepEqual(calls.filter(c => c[0] === 'get'), [['get', 'LOC-TEST-MILL']]);
  assert.match(html, /A quiet mill\./); assert.doesNotMatch(html, /Harsh Weather/);
});

test('saved state: a last-open sub-tab that no longer exists falls back to the first available tab; stored keys are untouched', () => {
  installGlobals({user: users.owner, modules: mods()});
  for (const stale of ['ashen-gate-locations-list', 'locations', undefined, null, 42]) {
    assert.doesNotThrow(() => tab({agTab: stale}));
    assert.match(tab({agTab: stale}), /role="tabpanel" aria-labelledby="agch-ag-tab-ashen-gate-[a-z-]+"/);
  }
  assert.deepEqual(AG_PANELS.map(p => p.tab), ['Professions', 'Skill Trees', 'Cinders', 'Renown', 'Quest Log', 'Locations', 'Headquarters'], 'same seven tabs in the same order');
  assert.ok(AG_PANELS.length <= 7);
  // Only Locations is active in this mock, so it is the first available tab; the stale id does not select anything else.
  assert.match(tab({agTab: 'nope'}), /data-tab="ashen-gate-locations"[^>]*aria-selected="true"|aria-selected="true"[^>]*data-tab="ashen-gate-locations"/);
});

test('the old list code is gone: no list settings, handlers or file; the visibility key is unchanged', () => {
  for (const k of ['loc-fold', 'loc-filters', 'loc-sortdir', 'loc-clear']) assert.equal(ACTIONS[k], undefined, k);
  for (const k of ['loc-filter', 'loc-sort']) assert.equal(EDITS[k], undefined, k);
  assert.equal(fs.existsSync(new URL('../scripts/locations-list.mjs', import.meta.url)), false);
  assert.ok(PANELS.find(p => p.id === ID).noEmbed);
  assert.match(fs.readFileSync(new URL('../scripts/visibility.mjs', import.meta.url), 'utf8'), /key: 'locations'/);
});

test('re-render on change: the Hub still listens to ashen-gate-locations.listChanged', () => {
  assert.match(fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8'), /Hooks\.on\('ashen-gate-locations\.listChanged', \(\) => renderAllHubs\(\)\)/);
});
