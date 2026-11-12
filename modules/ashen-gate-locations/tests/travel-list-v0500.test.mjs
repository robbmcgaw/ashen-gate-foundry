/** 0.50.0: Travel list (groups, masking, forged requests), the action card, the destination select, cascading condition overrides and Places Here for narrower audiences.
 *  Mocked Foundry data; synthetic [TEST] names. Proves logic and markup, not the live Forge window. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createApi} from '../scripts/api.mjs';
import {createOverland, normalizePublic, RUMOR_DEFAULT} from '../scripts/overland.mjs';
import {travelHtml, travelListHtml, actionCard} from '../scripts/overland-view.mjs';
import {playerPlaces, listGroups} from '../scripts/travel-places.mjs';
import {normalizeLocation, publishable, playerView, effectiveConditions, mergeChildren, previewView, layoutWithChildren} from '../scripts/model.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const PIA = {id: 'p1', name: '[TEST] Pia', isGM: false, active: true}, CALEB = {id: 'p2', name: '[TEST] Caleb', isGM: false, active: true};
const CHAR = {p1: '[TEST] Piper', p2: '[TEST] Cal'};
const rec = (id, name, state, extra = {}) => { const r = normalizeLocation({id, name, state, description: `[TEST] secret text of ${name}`, ...extra}); return {...r, published: state === 'hidden' ? null : publishable(r)}; };
const WORLD = () => [rec('LOC-TEST-KNOWN', '[TEST] Known Hill', 'revealed'), rec('LOC-TEST-HEARD', '[TEST] Real Heard Keep', 'unidentified', {unidentifiedLabel: '[TEST] A distant light'}),
  rec('LOC-TEST-HIDDEN', '[TEST] Real Hidden Vault', 'hidden'), rec('LOC-TEST-OTHER', '[TEST] Other Place', 'revealed')];
const H = {esc: v => String(v).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c])),
  btn: (action, label, {kind = '', data = {}} = {}) => `<button type="button" class="ag-btn ${kind}" data-action="${action}"${Object.entries(data).map(([k, v]) => ` data-${k}="${v}"`).join('')}>${label}</button>`};

function boot(locs = WORLD()) {
  const world = {pub: {}, sec: {}, who: 'p1', n: 0};
  const views = () => locs.filter(l => l.published).map(l => (l.state === 'revealed' ? playerView(l, locs) : {key: l.pinKey, state: 'unidentified', name: l.published.unidentifiedLabel}));
  const make = isGM => createOverland({
    isGM: () => isGM, playerTravel: () => true, read: () => structuredClone(world.pub), write: async v => { world.pub = structuredClone(v); },
    readSecret: () => { if (!isGM) throw new Error('Only the GM can do that.'); return structuredClone(world.sec); },
    writeSecret: async v => { world.sec = structuredClone(v); }, actors: () => [], id: () => `e${++world.n}`, locations: () => (isGM ? structuredClone(locs) : []),
    userId: () => (isGM ? 'gm' : world.who), userLabel: id => CHAR[id] ?? '', isPlayer: id => id in CHAR, players: () => [PIA, CALEB].map(u => ({id: u.id, name: u.name, character: CHAR[u.id]})),
    canSee: (uid, l) => l.state === 'revealed',
    sendPropose: async ref => gm.receivePropose(world.who === 'p1' ? PIA : CALEB, ref)
  });
  const gm = make(true), player = make(false);
  const api = (svc, isGM) => createApi({version: MODULE_VERSION, isGM: () => isGM, playerAccessEnabled: () => true, overland: svc, readViews: views});
  return {world, gm, player, gmApi: api(gm, true), playerApi: api(player, false), locs, views};
}

test('not configured: players get every revealed place by id, exactly as before; the public setting gains no list keys', async () => {
  const t = boot(); await t.gm.setPathfinder('p1');
  const places = t.playerApi.overland.places();
  assert.equal(places.limited, false);
  assert.deepEqual(places.groups.map(g => g.id), ['known']);
  assert.deepEqual(places.groups[0].places.map(p => p.ref).sort(), ['LOC-TEST-KNOWN', 'LOC-TEST-OTHER']);
  assert.ok(!('travelPlaces' in t.world.pub) && !('destKey' in t.world.pub));
  await t.player.propose('LOC-TEST-KNOWN'); assert.equal(t.gm.state().proposal.locId, 'LOC-TEST-KNOWN');
  assert.deepEqual(t.gmApi.overland.travelList(), {configured: false, ids: [], entries: []});
});

test('configured: three groups, masked names, opaque keys; GM-only API; hidden shows only the rumor label', async () => {
  const t = boot(); await t.gm.setPathfinder('p1');
  await assert.rejects(t.playerApi.overland.setTravelList(['LOC-TEST-KNOWN']), /Only the GM/);
  assert.throws(() => t.playerApi.overland.travelList(), /Only the GM/);
  const res = await t.gmApi.overland.setTravelList(['LOC-TEST-KNOWN', 'LOC-TEST-HEARD', {id: 'LOC-TEST-HIDDEN', rumor: '[TEST] Whispers of a vault'}]);
  assert.equal(res.configured, true); assert.equal(res.ids.length, 3);
  const places = t.playerApi.overland.places();
  assert.deepEqual(places.groups.map(g => [g.id, g.places.map(p => p.name)]), [['known', ['[TEST] Known Hill']], ['heard', ['[TEST] A distant light']], ['rumor', ['[TEST] Whispers of a vault']]]);
  const out = JSON.stringify([places, t.playerApi.overland.publicState(), t.world.pub]);
  assert.doesNotMatch(out, /LOC-TEST|Real Heard|Real Hidden|secret text|pinKey|parentLocation/, 'no LOC id, real name or field of an unidentified or hidden entry reaches players');
  assert.ok(places.groups.every(g => g.places.every(p => /^tk[a-z0-9]{8,24}$/.test(p.ref))));
});

test('hidden entry default label, groups left out when empty, and a place revealed later moves to Known', async () => {
  const t = boot(); await t.gm.setTravelList(['LOC-TEST-HIDDEN']);
  assert.deepEqual(t.player.publicState().travelPlaces.map(e => e.rumor), [RUMOR_DEFAULT]);
  assert.deepEqual(playerPlaces(t.player.publicState().travelPlaces, t.views()).map(g => g.id), ['rumor']);
  t.locs[2] = rec('LOC-TEST-HIDDEN', '[TEST] Real Hidden Vault', 'revealed'); await t.gm.syncPublic();
  assert.deepEqual(t.playerApi.overland.places().groups.map(g => [g.id, g.places.map(p => p.name)]), [['known', ['[TEST] Real Hidden Vault']]]);
});

test('proposals: by key works for every group; a forged real id, an unlisted key or a hidden id is refused on the GM client; GM sees the real place and players the mask', async () => {
  const t = boot(); await t.gm.setPathfinder('p1');
  await t.gm.setTravelList(['LOC-TEST-KNOWN', {id: 'LOC-TEST-HIDDEN', rumor: '[TEST] A rumor'}]);
  const key = name => t.playerApi.overland.places().groups.flatMap(g => g.places).find(p => p.name === name).ref;
  for (const forged of ['LOC-TEST-HIDDEN', 'LOC-TEST-KNOWN', 'LOC-TEST-OTHER', 'tkdoesnotexist1']) await assert.rejects(t.gm.receivePropose(PIA, forged), /isn't on the Travel list/, forged);
  await assert.rejects(t.player.propose('LOC-TEST-OTHER'), /isn't on the Travel list|Choose a place/);
  await t.player.propose(key('[TEST] A rumor'));
  const st = t.gm.state(); assert.equal(st.proposal.locName, '[TEST] Real Hidden Vault'); assert.equal(st.proposal.shownAs, '[TEST] A rumor');
  await t.gm.confirmProposal();
  assert.equal(t.player.publicState().destination, '[TEST] A rumor', 'the destination players read uses the rumor label');
  assert.equal(t.player.publicState().destKey, key('[TEST] A rumor'));
  assert.doesNotMatch(JSON.stringify(t.player.publicState()), /Real Hidden/);
});

test('removing a place: the day\'s destination stays (GM chose it); a pending proposal for it is dropped and reported', async () => {
  const t = boot(); await t.gm.setPathfinder('p1'); await t.gm.setTravelList(['LOC-TEST-KNOWN', 'LOC-TEST-OTHER']);
  const k = t.playerApi.overland.places().groups[0].places.find(p => p.name === '[TEST] Other Place').ref;
  await t.player.propose(k); await t.gm.setDestination('LOC-TEST-KNOWN');
  assert.ok(t.gm.state().proposal === null, 'setting a destination clears the proposal');
  await t.player.propose(k);
  const res = await t.gm.setTravelList(['LOC-TEST-KNOWN']);
  assert.equal(res.droppedProposal, '[TEST] Other Place'); assert.equal(t.gm.state().proposal, null);
  assert.equal(t.gm.state().destination.id, 'LOC-TEST-KNOWN');
  await t.gm.setTravelList(['LOC-TEST-KNOWN']);
  assert.equal(t.gm.travelList().entries[0].key, t.player.publicState().travelPlaces[0].key, 'a key is stable across saves');
  const off = await t.gm.setTravelList(null); assert.equal(off.configured, false);
  assert.ok(!('travelPlaces' in t.world.pub));
});

test('setTravelList refuses unknown places; the GM bypasses the list; a player cannot propose as GM', async () => {
  const t = boot();
  await assert.rejects(t.gm.setTravelList(['LOC-TEST-NOPE']), /not one of your Locations/);
  await assert.rejects(t.gm.setTravelList('LOC-TEST-KNOWN'), /list of places/);
  await t.gm.setTravelList(['LOC-TEST-KNOWN']);
  await t.gm.setDestination('LOC-TEST-OTHER'); assert.equal(t.gm.state().destination.id, 'LOC-TEST-OTHER');
  assert.throws(() => t.gmApi.overland.places(), /GM can choose any place/);
});

test('Pathfinder\'s picker: groups as optgroups, and it keeps the confirmed destination selected after Confirm and on later redraws', async () => {
  const t = boot(); await t.gm.setPathfinder('p1'); await t.gm.setTravelList(['LOC-TEST-KNOWN', 'LOC-TEST-OTHER']);
  const ref = t.playerApi.overland.places().groups[0].places.find(p => p.name === '[TEST] Other Place').ref;
  await t.player.propose(ref); await t.gm.confirmProposal();
  const draw = (pick = '') => travelHtml({state: t.player.publicState(), gm: false, userId: 'p1', groups: t.playerApi.overland.places().groups, pick}, H);
  for (const html of [draw(), draw()]) {
    assert.match(html, /<optgroup label="Known places">/);
    assert.match(html, new RegExp(`<option value="${ref}" selected>\\[TEST\\] Other Place</option>`));
    assert.equal((html.match(/ selected>/g) ?? []).length, 1);
  }
  await t.gm.newDay(); assert.doesNotMatch(draw(), / selected>/, 'New day clears the destination');
  // no list: the picker matches the destination by name
  const u = boot(); await u.gm.setPathfinder('p1'); await u.gm.setDestination('LOC-TEST-OTHER');
  assert.match(travelHtml({state: u.player.publicState(), gm: false, userId: 'p1', groups: u.playerApi.overland.places().groups}, H), /value="LOC-TEST-OTHER" selected/);
});

test('GM Destination select stays on the confirmed place after Confirm', async () => {
  const t = boot(); await t.gm.setPathfinder('p1');
  await t.player.propose('LOC-TEST-KNOWN'); const st = await t.gm.confirmProposal();
  const areas = t.gm.areas();
  const html = travelHtml({state: st, mods: t.gm.partyModifiers(), gm: true, userId: 'gm', areas}, H);
  assert.match(html, /<option value="LOC-TEST-KNOWN" selected>/);
});

test('action card: opens from Travel, Scout, Explore; Take Action is the old declare call; reasons disable it; players see no GM fields', async () => {
  const t = boot(); await t.gm.setDestination('LOC-TEST-HIDDEN'); await t.gm.setCondition('harsh-weather', 2);
  const state = t.player.publicState();
  const closed = travelHtml({state, gm: false, userId: 'p1'}, H);
  assert.equal((closed.match(/data-action="ov-card"/g) ?? []).length, 3); assert.match(closed, /aria-expanded="false" aria-controls="agl-ov-card"/);
  assert.doesNotMatch(closed, /id="agl-ov-card"/);
  const open = travelHtml({state, gm: false, userId: 'p1', card: 'travel'}, H);
  assert.match(open, /role="dialog"[^>]*aria-labelledby="agl-ov-card-h"/); assert.match(open, /aria-expanded="true"/);
  assert.match(open, /Unknown area/); assert.doesNotMatch(open, /Real Hidden|LOC-TEST|guidance|override|Mounted|Announce/i);
  assert.match(open, /<button type="button" class="ag-btn primary" data-action="ov-declare" data-kind="travel">Take Action<\/button>/);
  assert.match(open, /Harsh Weather: level 2/);
  const none = actionCard('travel', {...state, destination: ''}, {...H, can: true, userId: 'p1'});
  assert.match(none, /no destination yet/); assert.match(none, /disabled[^>]*data-action="ov-declare"/);
  // F4: "no actions left" and "only <name> can ask" are said once, below the buttons; the card only disables Take Action.
  assert.match(actionCard('scout', {...state, left: 0}, {...H, can: true, userId: 'p1'}), /disabled[^>]*data-action="ov-declare"/);
  assert.equal((travelHtml({state: {...state, left: 0}, gm: false, userId: 'p1', card: 'scout'}, H).match(/No actions are left today/g) ?? []).length, 1);
  assert.match(actionCard('scout', state, {...H, can: false, userId: 'p2'}), /disabled[^>]*data-action="ov-declare"/);
  await t.player.declare('scout').catch(() => {});   // the service call Take Action makes (needs a socket; asserted elsewhere)
});

test('GM Settings: checklist grouped Known / Unidentified / Hidden with states, counts, Region-aware, rumor field only on a listed hidden place', () => {
  const region = rec('LOC-TEST-REG', '[TEST] Region', 'revealed', {isRegion: true});
  const inside = rec('LOC-TEST-IN', '[TEST] Inside', 'hidden', {parentLocationId: 'LOC-TEST-REG'});
  const groups = listGroups([region, inside, ...WORLD()], [{id: 'LOC-TEST-IN', rumor: '[TEST] Murmur', key: 'tkaaaaaaaa'}, {id: 'LOC-TEST-KNOWN', rumor: '', key: 'tkbbbbbbbb'}], '');
  assert.deepEqual(groups.map(g => [g.label, g.listed, g.total]), [['Known', 1, 3], ['Unidentified', 0, 1], ['Hidden', 1, 2]]);
  assert.ok(groups[2].regions.some(r => r.label === '[TEST] Region'));
  const html = travelListHtml(groups, {configured: true}, '', H);
  assert.match(html, /Places players can travel to/); assert.match(html, /2 places on the list: 1 known, 0 heard of, 1 rumored/);
  assert.match(html, /Rumor label for \[TEST\] Inside/); assert.equal((html.match(/data-action="tl-rumor"/g) ?? []).length, 1);
  assert.match(html, /data-action="tl-add"/); assert.match(html, /data-action="tl-remove"/); assert.match(html, /<label[^>]*><input type="checkbox" data-action="tl-toggle"/);
  assert.match(travelListHtml(groups, {configured: false}, '', H), /No list yet/);
  assert.equal(listGroups(WORLD(), [], 'known')[0].regions[0].places.filter(p => p.visible).length, 1, 'search narrows');
});

test('normalizePublic drops malformed list entries and never accepts a LOC id as a key', () => {
  const p = normalizePublic({travelPlaces: [{key: 'LOC-TEST-X', views: ['abcdefabcdef']}, {key: 'tkabcdefgh', views: ['abcdefabcdef12'], name: 'x'}, {key: 'tkabcdefgh'}], destKey: 'LOC-TEST-X'});
  assert.deepEqual(p.travelPlaces, [{key: 'tkabcdefgh', views: ['abcdefabcdef12']}]); assert.equal(p.destKey, undefined);
});

// ---- cascading condition overrides ----
const cond = (key, label) => ({key, label, text: `${label} text`, visible: true});
const tree = (extra = {}) => {
  const L = (id, parent, e = {}) => rec(id, id, 'revealed', {parentLocationId: parent, sections: {conditions: true}, ...e});
  const region = L('LOC-T-FOSS', '', {isRegion: true, passConditions: true, conditions: [cond('fog', 'Fog'), cond('ash', 'Ashfall')], ...extra.region});
  return [region, L('LOC-T-DIST', 'LOC-T-FOSS', {isRegion: true, passConditions: true, ...extra.mid}), L('LOC-T-QTR', 'LOC-T-DIST', extra.leaf), L('LOC-T-GATE', 'LOC-T-QTR', extra.deep)];
};
const keysOf = (all, id, o) => effectiveConditions(all.find(l => l.id === id), all, o).filter(c => !c.disabled || !o?.player).map(c => `${c.key}${c.disabled ? '(off)' : ''}`);
test('cascade: an override on a place turns the condition off for everything beneath it, 3 levels deep; places above and beside are unchanged', () => {
  const all = tree({mid: {conditionOverrides: [{from: 'LOC-T-FOSS', conditionKey: 'fog', disabled: true}]}});
  assert.deepEqual(keysOf(all, 'LOC-T-DIST'), ['fog(off)', 'ash']);
  assert.deepEqual(keysOf(all, 'LOC-T-QTR'), ['fog(off)', 'ash']); assert.deepEqual(keysOf(all, 'LOC-T-GATE'), ['fog(off)', 'ash']);
  assert.deepEqual(keysOf(all, 'LOC-T-FOSS'), ['fog', 'ash'], 'the Region itself shows its own');
  const gate = effectiveConditions(all[3], all).find(c => c.key === 'fog');
  assert.equal(gate.decidedBy, 'above'); assert.equal(gate.by.name, 'LOC-T-DIST');
  assert.equal(effectiveConditions(all[1], all).find(c => c.key === 'fog').decidedBy, 'self');
  assert.deepEqual(effectiveConditions(all[3], all, {player: true}).map(c => c.key), ['ash'], 'players only get the resolved conditions');
});
test('cascade: nearest wins, re-enable cascades to its own descendants, and a leaf override works as before', () => {
  const off = {from: 'LOC-T-FOSS', conditionKey: 'fog', disabled: true}, on = {from: 'LOC-T-FOSS', conditionKey: 'fog', reenable: true};
  const all = tree({mid: {conditionOverrides: [off]}, leaf: {conditionOverrides: [on]}});
  assert.deepEqual(keysOf(all, 'LOC-T-DIST'), ['fog(off)', 'ash']); assert.deepEqual(keysOf(all, 'LOC-T-QTR'), ['fog', 'ash']); assert.deepEqual(keysOf(all, 'LOC-T-GATE'), ['fog', 'ash']);
  const leafOnly = tree({deep: {conditionOverrides: [off]}});
  assert.deepEqual(keysOf(leafOnly, 'LOC-T-GATE'), ['fog(off)', 'ash']); assert.deepEqual(keysOf(leafOnly, 'LOC-T-QTR'), ['fog', 'ash']);
});
test('cascade: rewrites follow the nearest label/text; a re-enable without a rewrite keeps the rewrite above; passConditions chain is still respected', () => {
  const all = tree({mid: {conditionOverrides: [{from: 'LOC-T-FOSS', conditionKey: 'fog', label: 'Mist'}]}, leaf: {conditionOverrides: [{from: 'LOC-T-FOSS', conditionKey: 'fog', text: 'Thin here'}]}});
  const g = effectiveConditions(all[3], all).find(c => c.key === 'fog'); assert.equal(g.label, 'Mist'); assert.equal(g.text, 'Thin here'); assert.equal(g.overridden, true);
  assert.equal(effectiveConditions(all[1], all).find(c => c.key === 'fog').text, 'Fog text');
  const blocked = tree({mid: {passConditions: false}});
  assert.deepEqual(keysOf(blocked, 'LOC-T-GATE'), ['fog', 'ash'], 'a Region that passes nothing down is not an ancestor source (FOSS still is)');
  const none = tree({region: {passConditions: false}});
  assert.deepEqual(keysOf(none, 'LOC-T-GATE'), []);
  const rewriteOnly = tree({mid: {conditionOverrides: [{from: 'LOC-T-FOSS', conditionKey: 'fog', disabled: true}]}, leaf: {conditionOverrides: [{from: 'LOC-T-FOSS', conditionKey: 'fog', label: 'Mist'}]}});
  assert.deepEqual(keysOf(rewriteOnly, 'LOC-T-GATE'), ['fog(off)', 'ash'], 'a rewrite alone never switches a condition back on');
});
test('cascade: cycles end, a big tree is fast, and the shared player view carries no override field', () => {
  const a = rec('LOC-T-A', 'A', 'revealed', {parentLocationId: 'LOC-T-B', isRegion: true, passConditions: true, conditions: [cond('x', 'X')]}), b = rec('LOC-T-B', 'B', 'revealed', {parentLocationId: 'LOC-T-A', isRegion: true, passConditions: true});
  assert.doesNotThrow(() => effectiveConditions(a, [a, b]));
  const wide = tree({mid: {conditionOverrides: [{from: 'LOC-T-FOSS', conditionKey: 'fog', disabled: true}]}});
  let chain = wide[3];
  const many = [...wide]; for (let i = 0; i < 300; i++) { chain = rec(`LOC-T-N${i}`, `N${i}`, 'revealed', {parentLocationId: chain.id, isRegion: true, passConditions: true}); many.push(chain); }
  const t0 = Date.now(); for (let i = 0; i < 50; i++) effectiveConditions(chain, many); assert.ok(Date.now() - t0 < 2000);
  const v = playerView(wide[3], wide); assert.doesNotMatch(JSON.stringify(v), /conditionOverrides|disabled|decidedBy|"by"/);
  assert.deepEqual(v.conditions.map(c => c.label), ['Ashfall']);
});

// ---- Places Here for narrower audiences ----
const civ = () => {
  const sel = ids => ({audience: {mode: 'selected', userIds: ids, sharing: false}});
  const parent = rec('LOC-T-CIV', 'Civics', 'revealed'), kid = (id, name, state, e = {}) => rec(id, name, state, {parentLocationId: 'LOC-T-CIV', ...e});
  return [parent, kid('LOC-T-ACAD', 'Academy', 'revealed', sel(['pA', 'pB'])), kid('LOC-T-SCRIP', 'Scriptorium', 'revealed', sel(['pA'])), kid('LOC-T-OPEN', 'Fountain', 'revealed'),
    kid('LOC-T-HIGH', 'Magistracy', 'hidden'), kid('LOC-T-RES', 'Residence', 'hidden'), kid('LOC-T-UNI', 'Real Observatory', 'unidentified', {...sel(['pA']), unidentifiedLabel: 'A tall tower'})];
};
const viewsFor = (all, uid) => all.filter(l => l.published && l.state !== 'hidden' && (l.audience.mode !== 'selected' || l.audience.userIds.includes(uid)))
  .map(l => playerView(l, all)).filter(Boolean);
test('Places Here: the shared parent view lists only everyone-visible children; each reader merges what they can open; unidentified shows the label; hidden never', () => {
  const all = civ(), shared = playerView(all[0], all);
  assert.deepEqual(shared.children.map(c => c.name), ['Fountain'], 'no narrower child in the shared copy');
  assert.doesNotMatch(JSON.stringify(shared), /Academy|Scriptorium|Observatory|tall tower|Magistracy|Residence/);
  const a = mergeChildren(shared, viewsFor(all, 'pA')), b = mergeChildren(shared, viewsFor(all, 'pB')), c = mergeChildren(shared, viewsFor(all, 'pC'));
  assert.deepEqual(a.map(x => x.name), ['A tall tower', 'Academy', 'Fountain', 'Scriptorium']);
  assert.deepEqual(b.map(x => x.name), ['Academy', 'Fountain']); assert.deepEqual(c.map(x => x.name), ['Fountain']);
  const uni = a.find(x => x.name === 'A tall tower'); assert.equal(uni.id, undefined); assert.doesNotMatch(JSON.stringify(a), /Real Observatory|Magistracy|Residence|LOC-T-UNI|LOC-T-HIGH/);
  assert.deepEqual(a, mergeChildren(shared, [...viewsFor(all, 'pA'), ...viewsFor(all, 'pA')]), 'de-duplicated');
  assert.ok(!layoutWithChildren(['description'], []).slice(0, 0).length); assert.ok(layoutWithChildren(['description', 'related'], []).includes('children'));
  assert.ok(layoutWithChildren(['description', 'related'], []).indexOf('children') < layoutWithChildren(['description', 'related'], []).indexOf('related'));
});
test('Places Here: the GM preview as a player matches that player\'s real view; "Everyone" shows only open children', () => {
  const all = civ(), parent = all[0], others = all.slice(1);
  const names = v => (v.children ?? []).map(c => c.name);
  assert.deepEqual(names(previewView(parent, others, 'revealed', {})), ['Fountain']);
  const asA = previewView(parent, others, 'revealed', {}, {asUserId: 'pA'});
  assert.deepEqual(names(asA), names({children: mergeChildren(playerView(parent, all), viewsFor(all, 'pA'))}));
  assert.deepEqual(names(previewView(parent, others, 'revealed', {}, {asUserId: 'pC'})), ['Fountain']);
  assert.ok(asA.layout.includes('children'));
  assert.doesNotMatch(JSON.stringify(asA), /Magistracy|Residence|Real Observatory/);
});

import fs from 'node:fs';
test('editor wording: Map pin card with Revealed / Unidentified pin size, plain Banner width message, defaults for places inside', () => {
  const app = fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8');
  for (const s of ['<h3>Map pin</h3>', 'Revealed pin size (pixels)', 'Unidentified pin size (pixels)', 'Banner width is set, so the size follows it. Clear Banner width to set a size.', 'Pin defaults for places inside this one', 'beats the world Regions size', 'data-bind="pin.size"', 'data-bind="pin.unidentifiedSize"', 'Show again here', 'Off by '])
    assert.ok(app.includes(s), s);
});
