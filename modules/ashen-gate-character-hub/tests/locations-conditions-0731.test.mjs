/** 0.73.1: the current-location card shows resolved conditions through Locations' api.resolvedConditions(ref) for the GM and players.
 *  Mocked Foundry: proves the calls, fallbacks and escaping; it does not prove Locations' real API answers this way. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import {ashenGateTab} from '../scripts/partners.mjs';

const ID = 'ashen-gate-locations';
const calls = [];
const v = {id: 'LOC-TEST-MILL', key: 'pin-mill', state: 'revealed', name: '[TEST] Millbrook', description: 'A quiet mill.', conditions: [{label: 'Old Player Field', text: 'fallback text'}], children: []};
function mods({gm = false, resolved} = {}) {
  const api = {
    activeLocations: () => [{id: gm ? v.id : undefined, key: v.key, name: v.name, state: v.state}],
    getLocation: () => (gm ? {...v, conditions: undefined, published: {...v, conditions: undefined}} : v),
    childrenOf: () => [], openLocation() {}, open() {}};
  if (resolved) api.resolvedConditions = ref => { calls.push(ref); return resolved(ref); };
  return {[ID]: {active: true, api}};
}
const tab = () => ashenGateTab({actor: makeActor(), sheet: {agTab: ID}});
const list = [{label: 'Harsh Weather', text: 'Rain all day'}, {label: 'Dim Light', text: ''}];

test('GM with the API: resolved conditions by LOC id, name on its own line, description below', () => {
  calls.length = 0; installGlobals({user: users.gm, modules: mods({gm: true, resolved: () => list})});
  const html = tab();
  assert.deepEqual(calls, ['LOC-TEST-MILL']);
  assert.match(html, /<h5>Conditions<\/h5>/);
  assert.match(html, /<li><strong>Harsh Weather<\/strong><br>Rain all day<\/li>/);
  assert.match(html, /<li><strong>Dim Light<\/strong><\/li>/);
});

test('GM with an older Locations (no resolvedConditions): no conditions, no error', () => {
  installGlobals({user: users.gm, modules: mods({gm: true})});
  const html = tab(); assert.doesNotMatch(html, /Conditions|Old Player Field/); assert.match(html, /A quiet mill\./);
});

test('player with the API uses it (by pin key) instead of the view conditions', () => {
  calls.length = 0; installGlobals({user: users.owner, modules: mods({resolved: () => list})});
  const html = tab();
  assert.deepEqual(calls, ['pin-mill']);
  assert.match(html, /Harsh Weather/); assert.doesNotMatch(html, /Old Player Field/);
});

test('player without the API keeps the current path', () => {
  installGlobals({user: users.owner, modules: mods()});
  assert.match(tab(), /<strong>Old Player Field<\/strong><br>fallback text/);
});

test('empty list shows no Conditions heading; a throwing or non-array API is treated as absent', () => {
  installGlobals({user: users.gm, modules: mods({gm: true, resolved: () => []})});
  assert.doesNotMatch(tab(), /Conditions/);
  installGlobals({user: users.gm, modules: mods({gm: true, resolved: () => { throw new Error('x'); }})});
  assert.doesNotMatch(tab(), /Conditions/);
  installGlobals({user: users.owner, modules: mods({resolved: () => { throw new Error('x'); }})});
  assert.match(tab(), /Old Player Field/);
});

test('labels and text are escaped for GM and player', () => {
  const bad = [{label: '<img src=x onerror=1>', text: '<script>"&\nline2'}];
  for (const [user, gm] of [[users.gm, true], [users.owner, false]]) {
    installGlobals({user, modules: mods({gm, resolved: () => bad})});
    const html = tab();
    assert.doesNotMatch(html, /<img src=x|<script>/);
    assert.match(html, /&lt;img src=x onerror=1&gt;/); assert.match(html, /&lt;script&gt;&quot;&amp;<br>line2/);
  }
});
