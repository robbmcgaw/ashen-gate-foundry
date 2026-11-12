/** 0.54.0 Codex > Things: "Everyone else sees it as unidentified" (a companion page per Thing) and no Secret button in the lore editor.
 *  Mocked Foundry, synthetic [TEST] data: proves logic, ownership and markup, not the live Foundry UI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installFoundry, gm, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {readThings, writeThings, readThingViews} from '../scripts/things-store.mjs';
import {normalizeThing, itemAccess, companionActive, hasUnpublishedChanges} from '../scripts/things.mjs';
import {MODULE_ID} from '../scripts/model.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
const {ThingsPane, hideSecretControl, watchSecretControl} = await import('../scripts/things-ui.mjs');
const p2 = {id: 'p2', isGM: false}, p3 = {id: 'p3', isGM: false};
const SWORD = {documentName: 'Item', uuid: 'Actor.fighter1.Item.sword1', name: '[TEST] Ember Blade', img: 'icons/svg/sword.svg', type: 'weapon', system: {description: {value: '<p>REAL-DESC</p>'}}};

async function world() {
  const game = installFoundry();
  game.users = [gm, player, p2, p3]; game.user = gm;
  const mod = {version: MODULE_VERSION, active: true};
  const playerIds = () => [player.id, p2.id, p3.id];
  mod.api = createApi({version: MODULE_VERSION, isGM: () => game.user.isGM, playerAccessEnabled: () => true, thingsForPlayers: () => true, setPlayerAccess: async () => {}, readAll, writeAll, readViews, placeNote,
    open: () => {}, openLocation: () => {}, playerIds,
    things: {readAll: readThings, writeAll: writeThings, readViews: readThingViews, playerIds, resolveItem: async uuid => (uuid === SWORD.uuid ? SWORD : null),
      canOpen: uuid => itemAccess(uuid, game.user, {fromUuidSync: () => SWORD}), open: async () => {}}});
  game.modules = {get: id => id === MODULE_ID ? mod : null};
  game.settings = {get: () => false};
  return {game, api: mod.api};
}
const as = (game, u) => { game.user = u; };
const journal = game => game.journal.find(j => j.getFlag(MODULE_ID, 'role') === 'things-view');
/** A revealed Thing for p1 only, with REAL-* text everywhere an outsider must never see. */
async function secretThing(api, over = {}) {
  const t = await api.things.save({name: 'REAL-NAME', group: 'REAL-GROUP', img: 'REAL-IMG.webp', lore: '<p>REAL-LORE</p>', itemUuid: SWORD.uuid, unidentifiedLabel: 'Wrapped bundle', teaser: 'Tied with oilcloth.', ...over});
  await api.things.setAudience(t.id, {mode: 'selected', userIds: [player.id]});
  return t;
}
const noReal = x => assert.doesNotMatch(typeof x === 'string' ? x : JSON.stringify(x), /REAL-|Ember|sword1|fighter1/);

test('default off: audience, pages and views are exactly what 0.53.0 made (no companion page, no extra keys)', async () => {
  const {game, api} = await world();
  const t = await secretThing(api);
  await api.things.setState(t.id, 'revealed');
  const rec = api.things.get(t.id);
  assert.deepEqual(rec.audience, {mode: 'selected', userIds: ['p1']}); assert.equal('companionKey' in rec, false); assert.equal('othersPublished' in rec, false);
  assert.equal(journal(game).pages.length, 1);
  as(game, p2); assert.deepEqual(api.things.mine(), [], 'an outsider holds nothing');
  await assert.rejects(() => api.things.setAudience(t.id, {othersUnidentified: true}), /Only the GM/);
});

test('switch on: outsiders get ONLY the unidentified label and teaser, on a separate page they own; chosen players keep the real card', async () => {
  const {game, api} = await world();
  const t = await secretThing(api);
  await api.things.setState(t.id, 'revealed');
  const on = await api.things.setAudience(t.id, {othersUnidentified: true});
  assert.equal(on.audience.othersUnidentified, true); assert.ok(on.companionKey && on.companionKey !== on.key);
  const pages = journal(game).pages;
  assert.equal(pages.length, 2);
  const real = pages.find(p => p.getFlag(MODULE_ID, 'thingKey')), comp = pages.find(p => p.getFlag(MODULE_ID, 'companionKey'));
  // ownership: Foundry decides who can read which page
  assert.deepEqual([real.testUserPermission(player, 'OBSERVER'), real.testUserPermission(p2, 'OBSERVER'), real.testUserPermission(p3, 'OBSERVER')], [true, false, false]);
  assert.deepEqual([comp.testUserPermission(player, 'OBSERVER'), comp.testUserPermission(p2, 'OBSERVER'), comp.testUserPermission(p3, 'OBSERVER')], [false, true, true]);
  assert.equal(comp.ownership.default, 2, 'a player created later is covered');
  // nothing real in the companion page: name, content, flags, ownership
  noReal({name: comp.name, text: comp.text, flags: comp.flags, ownership: comp.ownership});
  assert.equal(comp.name, 'Wrapped bundle');
  assert.notEqual(comp.getFlag(MODULE_ID, 'companionKey'), on.key); assert.ok(!JSON.stringify(comp.flags).includes(on.key) && !JSON.stringify(comp.flags).includes(on.id));
  assert.deepEqual(JSON.parse(comp.getFlag(MODULE_ID, 'view')), {key: on.companionKey, unidentified: true, name: 'Wrapped bundle', teaser: 'Tied with oilcloth.'});
  as(game, p2);
  const mine = api.things.mine();
  assert.deepEqual(mine, [{key: on.companionKey, unidentified: true, name: 'Wrapped bundle', teaser: 'Tied with oilcloth.'}]); noReal(mine);
  assert.deepEqual(api.things.get(on.companionKey), mine[0]); assert.equal(api.things.get(on.key), null, 'the real key is not readable');
  assert.equal(api.things.canOpenItem(on.companionKey), false);
  await assert.rejects(api.things.openItem(on.companionKey), /can't open/);
  as(game, player);
  const chosen = api.things.mine();
  assert.equal(chosen.length, 1); assert.equal(chosen[0].name, 'REAL-NAME'); assert.equal(chosen[0].key, on.key); assert.equal(chosen[0].lore, '<p>REAL-LORE</p>');
  as(game, gm);
  assert.equal(readThingViews().length, 1, 'the GM list is the records, not a second card');
  assert.equal(api.things.list().length, 1);
});

test('the companion follows the state: Unidentified shows the same, Hidden shows nobody anything, and back again', async () => {
  const {game, api} = await world();
  const t = await secretThing(api);
  await api.things.setAudience(t.id, {othersUnidentified: true});
  as(game, p2); assert.deepEqual(api.things.mine(), [], 'hidden: nobody sees anything');
  as(game, gm); assert.equal(journal(game)?.pages.filter(p => p.getFlag(MODULE_ID, 'companionKey')).length ?? 0, 0);
  await api.things.setState(t.id, 'unidentified');
  as(game, p2); assert.equal(api.things.mine()[0].name, 'Wrapped bundle'); noReal(api.things.mine());
  as(game, player); assert.deepEqual(api.things.mine().map(v => [v.name, v.unidentified]), [['Wrapped bundle', true]], 'chosen players see the unidentified card too while it is Unidentified');
  as(game, gm); await api.things.setState(t.id, 'hidden');
  as(game, p2); assert.deepEqual(api.things.mine(), []);
  as(game, gm); await api.things.setState(t.id, 'revealed');
  as(game, p2); assert.equal(api.things.mine().length, 1);
});

test('label falls back to the world default; label and teaser edits reach outsiders only after Publish', async () => {
  const {game, api} = await world();
  const t = await secretThing(api, {unidentifiedLabel: '', teaser: ''});
  await api.things.setState(t.id, 'revealed'); await api.things.setAudience(t.id, {othersUnidentified: true});
  as(game, p2); assert.deepEqual(api.things.mine().map(v => v.name), ['Unknown thing']); assert.equal('teaser' in api.things.mine()[0], false);
  as(game, gm);
  const saved = await api.things.save({id: t.id, name: 'REAL-NAME', unidentifiedLabel: 'Oilcloth bundle', teaser: 'Heavy.'});
  assert.equal(saved.unpublished, true); assert.equal(hasUnpublishedChanges(api.things.get(t.id)), true);
  as(game, p2); assert.equal(api.things.mine()[0].name, 'Unknown thing');
  as(game, gm); await api.things.publish(t.id);
  as(game, p2); assert.deepEqual(api.things.mine().map(v => [v.name, v.teaser]), [['Oilcloth bundle', 'Heavy.']]);
});

test('toggling off, switching to Everyone, or deleting the Thing removes the outsider page; the stored key goes with it', async () => {
  const {game, api} = await world();
  const t = await secretThing(api);
  await api.things.setState(t.id, 'revealed');
  const comps = () => journal(game).pages.filter(p => p.getFlag(MODULE_ID, 'companionKey')).length;
  await api.things.setAudience(t.id, {othersUnidentified: true}); assert.equal(comps(), 1);
  await api.things.setAudience(t.id, {othersUnidentified: false}); assert.equal(comps(), 0);
  const off = api.things.get(t.id); assert.equal('companionKey' in off, false); assert.equal(off.audience.othersUnidentified, undefined);
  as(game, p2); assert.deepEqual(api.things.mine(), []);
  as(game, gm);
  await api.things.setAudience(t.id, {othersUnidentified: true}); assert.equal(comps(), 1);
  const key1 = api.things.get(t.id).companionKey;
  await api.things.setAudience(t.id, {mode: 'everyone'}); assert.equal(comps(), 0, 'with Everyone the option has no meaning');
  assert.equal(api.things.get(t.id).audience.othersUnidentified, undefined);
  await api.things.setAudience(t.id, {mode: 'selected', userIds: ['p1'], othersUnidentified: true}); assert.equal(comps(), 1);
  assert.notEqual(api.things.get(t.id).companionKey, key1, 'a new key every time it is switched on');
  await api.things.remove(t.id); assert.equal(journal(game).pages.length, 0);
  await assert.rejects(api.things.setAudience('THING-NOPE1234', {}), /No Thing/);
});

test('the option is kept by Save Changes, dropped by Duplicate and Import, and never exported', async () => {
  const {api} = await world();
  const t = await secretThing(api);
  await api.things.setState(t.id, 'revealed'); const on = await api.things.setAudience(t.id, {othersUnidentified: true});
  const re = await api.things.save({id: t.id, name: 'REAL-NAME renamed'});
  assert.equal(re.audience.othersUnidentified, true); assert.equal(re.companionKey, on.companionKey); assert.deepEqual(re.othersPublished, on.othersPublished);
  const copy = await api.things.duplicate(t.id);
  assert.equal('companionKey' in copy, false); assert.deepEqual(copy.audience, {mode: 'everyone', userIds: []});
  const exported = api.things.exportThings();
  assert.doesNotMatch(JSON.stringify(exported), /companion|othersPublished|othersUnidentified/);
  const imp = await api.things.importThings([{...exported[0], id: 'THING-IMPORTED1', itemUuid: '', companionKey: 'abcdefghijklmnop', audience: {mode: 'selected', othersUnidentified: true}}]);
  assert.deepEqual(imp.created, ['THING-IMPORTED1']);
  assert.equal('companionKey' in api.things.get('THING-IMPORTED1'), false);
  await assert.rejects(api.things.setAudience(t.id, {othersUnidentified: 'yes'}), /true or false/);
});

test('pure model: only chosen players with the switch on, not Hidden and published, have a companion; the audience record stays small otherwise', () => {
  const base = {id: 'THING-AAAA1111', key: 'k'.repeat(16), name: 'REAL-NAME', state: 'revealed', audience: {mode: 'selected', userIds: ['p1'], othersUnidentified: true}, published: {name: 'REAL-NAME'}};
  const on = normalizeThing({...base, othersPublished: {label: 'L', teaser: ''}});
  assert.equal(companionActive(on), true);
  assert.equal(companionActive(normalizeThing({...base})), false, 'never published for outsiders yet');
  assert.equal(companionActive(normalizeThing({...base, state: 'hidden', othersPublished: {label: 'L'}})), false);
  assert.deepEqual(normalizeThing({...base, audience: {mode: 'everyone', othersUnidentified: true}}).audience, {mode: 'everyone', userIds: []});
  assert.deepEqual(normalizeThing({...base, audience: {mode: 'selected', userIds: ['p1']}}).audience, {mode: 'selected', userIds: ['p1']});
});

test('the Who Can See It card offers the switch only for chosen players, with Locations\' wording', async () => {
  const { api, game } = await world();
  const t = await secretThing(api);
  const pane = new ThingsPane({element: null, render: async () => {}, focusBack() {}, confirmDiscard: async () => true, saveFirst: async () => true, searchSoon() {}},
    {btn: (a, l) => `<button data-action="${a}">${l}</button>`, tip: () => '', mark: () => '', notifyError() {}, NOW: ''});
  pane.select(t.id);
  let html = pane.audienceHtml(pane.draft);
  assert.match(html, /data-thing-audience="others"[^>]*> Everyone else sees it as unidentified<\/label>/);
  assert.match(html, /cannot open the real card/); assert.match(html, /Everyone else sees nothing, exactly as if it were Hidden/);
  pane.draft.audience = {mode: 'everyone', userIds: []};
  assert.doesNotMatch(pane.audienceHtml(pane.draft), /Everyone else sees it as unidentified/);
  void game;
});

test('Things lore editor: the Secret control is hidden wherever Foundry puts it; the sanitizer still strips secret blocks', () => {
  const mk = (attrs, text = '', tag = 'button') => { const el = {tagName: tag.toUpperCase(), hidden: false, attrs: {...attrs}, textContent: text, children: [], style: {},
    getAttribute: n => (n in el.attrs ? el.attrs[n] : null), setAttribute: (n, v) => { el.attrs[n] = v; }, dataset: {action: attrs['data-action']}}; return el; };
  const secretA = mk({'data-action': 'secret'}), secretB = mk({'data-tooltip': 'Secret'}), secretC = mk({}, 'Secret', 'li'), bold = mk({'data-action': 'bold'}, 'B'), other = mk({'aria-label': 'Secrets of the sea'}, 'Secrets');
  const root = {querySelectorAll: () => [secretA, secretB, secretC, bold, other]};
  assert.equal(hideSecretControl(root), 3);
  assert.deepEqual([secretA.hidden, secretB.hidden, secretC.hidden, bold.hidden, other.hidden], [true, true, true, false, false]);
  assert.equal(secretA.attrs['aria-hidden'], 'true'); assert.equal(hideSecretControl(root), 0, 'again: nothing new');
  assert.equal(hideSecretControl(null), 0); assert.equal(hideSecretControl({querySelectorAll() { throw new Error('boom'); }}), 0);
  // the menu draws later (dropdowns): a MutationObserver keeps it hidden
  let cb; const had = globalThis.MutationObserver; globalThis.MutationObserver = class { constructor(f) { cb = f; } observe() {} };
  const late = mk({'data-action': 'secret'}), host = {querySelectorAll: () => [late]};
  watchSecretControl(host); assert.equal(late.hidden, true); late.hidden = false; cb(); assert.equal(late.hidden, true);
  if (had) globalThis.MutationObserver = had; else delete globalThis.MutationObserver;
  const css = fs.readFileSync(new URL('../styles/locations.css', import.meta.url), 'utf8');
  assert.match(css, /\.agl-thing__editor \[data-action="secret"\][^}]*display: none/);
  const ui = fs.readFileSync(new URL('../scripts/things-ui.mjs', import.meta.url), 'utf8');
  assert.match(ui, /watchSecretControl\(editor\)/);
});
