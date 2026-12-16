/** 0.52.0 Codex > Things. Mocked Foundry, synthetic [TEST] data: proves logic, permissions and the HTML the window draws, not the live Foundry UI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installFoundry, gm, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {readThings, writeThings, readThingViews} from '../scripts/things-store.mjs';
import {sanitizeLore, itemAccess, itemDescriptionLore, normalizeThing, thingView, groupThings, foldKey, exportThings, importThings} from '../scripts/things.mjs';
import {MODULE_ID} from '../scripts/model.mjs';
import {bindFolds} from '../scripts/ag-html.mjs';
import {LOCATION_LAUNCHER} from '../scripts/launcher.js';
import {focusSelector} from '../scripts/keep-view.mjs';
import {buildPlayerTree} from '../scripts/things-layout.mjs';
import {treeHtml, toggleNode, openKey} from '../scripts/things-tree-ui.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
const {LocationsApp} = await import('../scripts/app.mjs');
const {ThingsPane} = await import('../scripts/things-ui.mjs');
const p2 = {id: 'p2', isGM: false}, p3 = {id: 'p3', isGM: false};
const SWORD = {documentName: 'Item', uuid: 'Actor.fighter1.Item.sword1', name: '[TEST] Ember Blade', img: 'icons/svg/sword.svg', type: 'weapon',
  system: {description: {value: '<p>A blade that glows.</p><section class="secret"><p>GM only: it is cursed.</p></section><script>alert(1)</script>'}}};

let access = true;
async function world() {
  const game = installFoundry();
  game.users = [gm, player, p2, p3];
  game.user = gm;
  const items = new Map([[SWORD.uuid, SWORD]]);
  const mod = {version: MODULE_VERSION, active: true};
  const playerIds = () => [player.id, p2.id, p3.id];
  mod.api = createApi({version: MODULE_VERSION, isGM: () => game.user.isGM, playerAccessEnabled: () => access, setPlayerAccess: async v => { access = v; },
    readAll, writeAll, readViews, placeNote, open: () => {}, openLocation: () => {}, playerIds,
    things: {readAll: readThings, writeAll: writeThings, readViews: readThingViews, playerIds, resolveItem: async uuid => items.get(uuid) ?? null,
      canOpen: uuid => itemAccess(uuid, game.user, {fromUuidSync: u => items.get(u)}), open: async () => {}}});
  game.modules = {get: id => id === MODULE_ID ? mod : null};
  game.settings = {get: () => false};
  return {game, api: mod.api, items};
}
const as = (game, user) => { game.user = user; };

test('lore is sanitized: plain text becomes paragraphs, HTML keeps formatting and loses unsafe links, scripts and handlers (0.55.0: rich-html.mjs)', () => {
  assert.equal(sanitizeLore('One\n\nTwo & more'), '<p>One</p><p>Two &amp; more</p>');
  const out = sanitizeLore('<p onclick="x()">Hi <b>there</b> <a href="javascript:alert(1)">link</a><img src=x onerror=y><script>bad()</script></p>');
  assert.equal(out, '<p>Hi <b>there</b> link<img src="x" alt="" loading="lazy"></p>', 'a javascript: link keeps only its text; a relative image stays; onclick, onerror and script go');
  assert.equal(sanitizeLore(''), '');
});

test('the item description is a starting point: GM-only secret blocks and scripts are left out', () => {
  const lore = itemDescriptionLore(SWORD);
  assert.match(lore, /A blade that glows/); assert.doesNotMatch(lore, /cursed|alert|secret/);
});

test('GM: addFromItem takes name and image from the item, starts Hidden for everyone, lore empty; the same item twice is refused', async () => {
  const {api} = await world();
  const t = await api.things.addFromItem(SWORD.uuid);
  assert.equal(t.name, '[TEST] Ember Blade'); assert.equal(t.img, 'icons/svg/sword.svg'); assert.equal(t.lore, '');
  assert.equal(t.itemUuid, SWORD.uuid); assert.equal(t.state, 'hidden'); assert.deepEqual(t.audience, {mode: 'everyone', userIds: []});
  assert.match(t.id, /^THING-[A-Z0-9]{8}$/);
  await assert.rejects(() => api.things.addFromItem(SWORD.uuid), /already in the Codex/);
  await assert.rejects(() => api.things.addFromItem('Item.nope'), /no longer exists/);
  assert.equal((await api.things.addFromItem(SWORD.uuid, {}).catch(() => 'dup')), 'dup');
  const withLore = await api.things.save({name: '[TEST] Lantern', lore: 'It never goes out.'});
  assert.equal(withLore.itemUuid, ''); // a plain lore card, no item
  assert.equal((await api.things.itemDescription(SWORD.uuid)).includes('cursed'), false);
});

test('players are refused every write in the API itself, and mine() needs Player Access', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Coin'});
  as(game, player);
  for (const call of [() => api.things.save({name: 'x'}), () => api.things.remove(t.id), () => api.things.setState(t.id, 'revealed'), () => api.things.setAudience(t.id, {mode: 'everyone'}),
    () => api.things.publish(t.id), () => api.things.addFromItem(SWORD.uuid), () => api.things.importThings([]), () => api.things.duplicate(t.id), () => api.things.publishAll()])
    await assert.rejects(Promise.resolve().then(call), /Only the GM/);
  assert.throws(() => api.things.exportThings(), /Only the GM/);
  assert.throws(() => api.things.hasUnpublishedChanges(t.id), /Only the GM/);
  assert.deepEqual(api.things.mine(), []);
  access = false;
  try { assert.throws(() => api.things.mine(), /hidden from players/); } finally { access = true; }
});

test('a Hidden Thing is never delivered; Revealed to everyone reaches every player; the view has no GM fields', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Ember Blade', lore: 'Draft secret lore', group: '[TEST] Weapons', itemUuid: SWORD.uuid});
  as(game, player);
  assert.deepEqual(api.things.mine(), [], 'hidden: nothing');
  as(game, gm);
  const gmPage = [...game.journal].find(j => j.getFlag(MODULE_ID, 'role') === 'things-view').pages[0];
  assert.equal(gmPage.getFlag(MODULE_ID, 'view'), '', 'a hidden Thing has a blank page');
  assert.equal(gmPage.name, 'Unrevealed thing');
  await api.things.setState(t.id, 'revealed');
  for (const u of [player, p2, p3]) {
    as(game, u);
    const mine = api.things.mine();
    assert.equal(mine.length, 1, u.id);
    assert.deepEqual(Object.keys(mine[0]).sort(), ['at', 'group', 'img', 'itemUuid', 'key', 'lore', 'name', 'sortKey'], '0.55.0 adds `at`, the time it was last published');
    assert.doesNotMatch(JSON.stringify(mine), /THING-|hidden|revealed|audience|userIds|published/);
    assert.equal(api.things.get(mine[0].key).name, '[TEST] Ember Blade');
  }
  as(game, player);
  assert.equal(api.things.get('THING-NOPE'), null);
});

test('audience: chosen players and a single player are enforced by page ownership; others get nothing; switching back to everyone reopens it', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Signet', lore: 'Only the rogue knows.'});
  await api.things.setState(t.id, 'revealed');
  await api.things.setAudience(t.id, {mode: 'selected', userIds: ['p1']});
  const seen = () => ['p1', 'p2', 'p3'].map(id => { as(game, {p1: player, p2, p3}[id]); return api.things.mine().length; });
  assert.deepEqual(seen(), [1, 0, 0], 'a single player');
  as(game, gm);
  await api.things.setAudience(t.id, {userIds: ['p1', 'p3']});
  assert.deepEqual(seen(), [1, 0, 1], 'two players');
  as(game, gm);
  await assert.rejects(() => api.things.setAudience(t.id, {userIds: ['nobody']}), /Not a player/);
  await assert.rejects(() => api.things.setAudience(t.id, {mode: 'all'}), /Unknown audience/);
  await api.things.setAudience(t.id, {mode: 'everyone'});
  assert.deepEqual(seen(), [1, 1, 1]);
  as(game, gm);
  await api.things.setState(t.id, 'hidden');
  assert.deepEqual(seen(), [0, 0, 0], 'hiding withdraws it at once');
});

test('unpublished GM edits never reach a player until Publish; the item link is left out when the GM turns it off', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Map Case', lore: 'Version one', itemUuid: SWORD.uuid});
  await api.things.setState(t.id, 'revealed');
  const saved = await api.things.save({id: t.id, name: '[TEST] Map Case (edited)', lore: 'GM draft two', itemUuid: SWORD.uuid, showLink: true});
  assert.equal(saved.state, 'revealed', 'Save keeps the state'); assert.equal(saved.unpublished, true);
  as(game, player);
  assert.equal(api.things.mine()[0].name, '[TEST] Map Case'); assert.doesNotMatch(JSON.stringify(api.things.mine()), /draft two|edited/);
  as(game, gm);
  await api.things.publish(t.id);
  as(game, player);
  assert.match(api.things.mine()[0].lore, /GM draft two/);
  as(game, gm);
  await api.things.save({id: t.id, name: 'x', lore: 'y', itemUuid: SWORD.uuid, showLink: false}); await api.things.publish(t.id);
  as(game, player);
  assert.equal('itemUuid' in api.things.mine()[0], false, 'no link is sent when Let players open the item is off');
});

test('Open Item gate: the GM always; a player only with LIMITED permission on the live item; missing or forbidden items show no button', () => {
  const doc = perm => ({testUserPermission: (u, need) => { assert.equal(need, 'LIMITED'); return perm; }});
  const from = map => ({fromUuidSync: u => map[u] ?? null});
  assert.equal(itemAccess('Item.a', {isGM: true}, from({'Item.a': doc(false)})), true);
  assert.equal(itemAccess('Item.a', {isGM: false}, from({'Item.a': doc(true)})), true);
  assert.equal(itemAccess('Item.a', {isGM: false}, from({'Item.a': doc(false)})), false);
  assert.equal(itemAccess('Item.gone', {isGM: false}, from({})), false);
  assert.equal(itemAccess('Item.gone', {isGM: true}, from({})), false);
  assert.equal(itemAccess('', {isGM: true}, from({})), false);
  assert.equal(itemAccess('Item.a', {isGM: false}, {fromUuidSync: () => { throw new Error('boom'); }}), false);
  assert.equal(itemAccess('Compendium.p.k.Item.i', {isGM: false}, {fromUuidSync: () => ({name: 'idx'}), packs: {get: () => ({visible: true})}}), true);
  assert.equal(itemAccess('Compendium.p.k.Item.i', {isGM: false}, {fromUuidSync: () => ({name: 'idx'}), packs: {get: () => ({visible: false})}}), false);
});

test('the fighter holds the sword: another player reads the card without item permission and gets no Open Item button; the holder does', async () => {
  const {game, api, items} = await world();
  const t = await api.things.addFromItem(SWORD.uuid, {useDescription: true, group: '[TEST] Weapons'});
  await api.things.setState(t.id, 'revealed');
  const perms = {p1: true, p2: false};
  items.get(SWORD.uuid).testUserPermission = u => perms[u.id] === true;
  globalThis.fromUuidSync = u => items.get(u) ?? null;
  const htmlFor = user => {
    as(game, user);
    const pane = new ThingsPane({}, {btn: (a, l) => `<button data-action="${a}">${l}</button>`, tip: () => '', mark: () => '', notifyError() {}});
    return pane.playerHtml();
  };
  const holder = htmlFor(player), other = htmlFor(p2);
  assert.match(holder, /Open Item…/); assert.doesNotMatch(other, /Open Item…/);
  for (const html of [holder, other]) { assert.match(html, /\[TEST\] Ember Blade/); assert.match(html, /A blade that glows/); assert.doesNotMatch(html, /cursed|alert/); }
  as(game, p2);
  assert.equal(api.things.canOpenItem(api.things.mine()[0].key), false);
  await assert.rejects(() => api.things.openItem(api.things.mine()[0].key), /can't open/);
  as(game, player);
  assert.equal(api.things.canOpenItem(api.things.mine()[0].key), true);
  items.delete(SWORD.uuid); // the item is deleted: the card stays readable, no button
  assert.doesNotMatch(htmlFor(player), /Open Item…/); assert.match(htmlFor(player), /\[TEST\] Ember Blade/);
});

test('a lore card renders without any item, with the default image and an empty-lore note', () => {
  const pane = new ThingsPane({}, {btn: () => '', tip: () => '', mark: () => '', notifyError() {}});
  const html = pane.cardHtml({key: 'abcdefghijkl', name: '[TEST] Old Letter', img: '', group: '', lore: '', itemUuid: ''}, {canOpen: false});
  assert.match(html, /\[TEST\] Old Letter/); assert.match(html, /icons\/svg\/item-bag\.svg/); assert.match(html, /Nothing is written about this yet/); assert.doesNotMatch(html, /Open Item/);
  assert.match(html, /<img[^>]*alt=""/);
});

test('0.55.0: a snapshot from before folders (a `group` only) is a one-level folder; the folders open and close in place from the stored choice', () => {
  const views = [{key: 'aaaaaaaaaaaa', name: 'B', group: '[TEST] Weapons'}, {key: 'bbbbbbbbbbbb', name: 'A', group: '[TEST] Weapons'}, {key: 'cccccccccccc', name: 'C', group: ''}];
  const g = groupThings(views);
  assert.deepEqual(g.map(x => [x.label, x.items.map(i => i.name)]), [['[TEST] Weapons', ['A', 'B']], ['Other things', ['C']]], 'the 0.52.0 helper still groups');
  const pane = new ThingsPane({}, {btn: () => '', tip: () => '', mark: () => '', notifyError() {}});
  const tree = buildPlayerTree(views, {});
  assert.deepEqual(tree.children.map(f => [f.name, f.items.map(i => i.name)]), [['[TEST] Weapons', ['A', 'B']]]);
  assert.deepEqual(tree.items.map(i => i.name), ['C'], 'no group means the top level');
  const html = treeHtml(tree, {isOpen: () => true, itemsHtml: n => n.items.map(v => pane.cardHtml(v)).join('')});
  assert.match(html, /data-action="thing-fold" data-tree-fold data-node="root\/\[TEST\] Weapons" aria-expanded="true"/);
  assert.equal(foldKey('[TEST] Weapons'), 'things:g-test-weapons');
  // remembered per user and in place: the stored choice closes the folder; toggling stores the new one
  const store = {}, state = {get: (n, f) => (n in store ? store[n] : f), set: (n, v) => { store[n] = v; return v; }};
  const body = {hidden: false}, chev = {classList: {toggle() {}}};
  const btn = {dataset: {node: 'root/[TEST] Weapons'}, getAttribute: () => 'true', setAttribute(k, v) { this[k] = v; }, closest: () => ({querySelector: () => body}), querySelector: () => chev};
  assert.equal(toggleNode(btn, state), false); assert.equal(body.hidden, true); assert.equal(store[openKey('root/[TEST] Weapons')], false);
});

test('the GM list and editor sit in the standard split; the editor has Cancel left, Save Changes right and the delete is a labelled danger button', async () => {
  const {game, api} = await world();
  const app = new LocationsApp(); app.element = null; app.render = async () => {}; app.tab = 'things';
  await api.things.save({name: '[TEST] Ember Blade', itemUuid: SWORD.uuid});
  let html = await app._renderHTML();
  assert.match(html, /ag-split agl-body/); assert.match(html, /class="agl-list ag-split__list"/); assert.match(html, /class="agl-detail ag-split__detail"/);
  assert.match(html, /<span>Add Thing…<\/span>/); assert.match(html, /id="agl-things-filters-toggle"/);
  assert.doesNotMatch(html, /data-thing-filter/, 'extra filters sit behind Filters (n)');
  app.things.select(api.things.list()[0].id);
  html = await app._renderHTML();
  assert.match(html, /data-editor="thing"/);
  assert.ok(html.indexOf('data-action="thing-cancel"') < html.indexOf('class="ag-footer__status"') && html.indexOf('class="ag-footer__status"') < html.indexOf('data-action="thing-save"'));
  assert.match(html, /<span>Delete thing…<\/span>/); assert.match(html, /ag-btn--danger/);
  assert.match(html, /Applies now/); assert.match(html, /Open Item…/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /THING-[A-Z0-9]{8}/, 'no raw ids in the visible text');
});

test('delete asks first with a labelled confirmation, never touching the item; Cancel keeps the Thing', async () => {
  const {api} = await world();
  const t = await api.things.save({name: '[TEST] Ember Blade'});
  const app = new LocationsApp(); app.element = null; app.render = async () => {};
  app.things.select(t.id);
  globalThis.ui = {notifications: {info() {}, warn() {}, error() {}}};
  const seen = [];
  globalThis.foundry.applications.api.DialogV2 = {wait: async o => { seen.push(o); return false; }};
  try {
    await app.things.deleteOne();
    assert.equal(seen[0].window.title, 'Delete [TEST] Ember Blade?'); assert.equal(seen[0].buttons.find(b => b.action === 'confirm').label, 'Delete thing');
    assert.equal(seen[0].buttons.find(b => b.default).action, 'cancel');
    assert.equal(api.things.list().length, 1);
    globalThis.foundry.applications.api.DialogV2 = {wait: async () => true};
    await app.things.deleteOne();
    assert.equal(api.things.list().length, 0);
  } finally { delete globalThis.foundry.applications.api.DialogV2; }
});

test('dropping an item on the Things tab adds a Hidden Thing; a second drop selects the existing one; non-items are refused; own drags are ignored', async () => {
  const {api} = await world();
  const notes = [];
  globalThis.ui = {notifications: {info: t => notes.push(['info', t]), warn: t => notes.push(['warn', t]), error() {}}};
  globalThis.Item = {implementation: {fromDropData: async d => (d.uuid === SWORD.uuid ? SWORD : null)}};
  const app = new LocationsApp(); app.element = null; app.render = async () => {}; app.focusBack = () => {};
  await app.things.onDrop('add', {type: 'Item', uuid: SWORD.uuid});
  assert.equal(api.things.list().length, 1); assert.equal(api.things.list()[0].state, 'hidden'); assert.equal(app.things.draft.name, '[TEST] Ember Blade');
  await app.things.onDrop('add', {type: 'Item', uuid: SWORD.uuid});
  assert.equal(api.things.list().length, 1); assert.ok(notes.some(n => /already in the Codex/.test(n[1])));
  await app.things.onDrop('add', {type: 'Actor', uuid: 'Actor.x'});
  assert.ok(notes.some(n => n[0] === 'warn' && /Drop an item/.test(n[1])));
  await app.things.onDrop('add', {type: 'AshenGateLocation', uuid: 'x'});
  assert.equal(api.things.list().length, 1);
  // a drop on the Item card of a lore-only draft links it and fills the blanks from the item
  await api.things.remove(api.things.list()[0].id); // an item can be in the Codex only once (0.53.0)
  app.things.startNew();
  globalThis.fromUuid = async () => SWORD;
  await app.things.onDrop('link', {type: 'Item', uuid: SWORD.uuid});
  assert.equal(app.things.draft.itemUuid, SWORD.uuid); assert.equal(app.things.draft.name, '[TEST] Ember Blade'); assert.equal(app.things.dirty, true);
  delete globalThis.Item; delete globalThis.fromUuid;
});

test('unsaved edits are guarded: the window refuses to leave while the Things draft is dirty (Keep editing), and says so in the footer', async () => {
  await world();
  const app = new LocationsApp(); app.element = null; app.render = async () => {};
  app.things.startNew();
  app.things.touch();
  assert.equal(app.dirty, true); assert.equal(app.things.dirty, true);
  assert.equal(await app.confirmDiscard(), false, 'no dialog available here, so the default Keep editing wins');
  assert.match(await (async () => { app.tab = 'things'; return app._renderHTML(); })(), /Unsaved changes[\s\S]*Save Changes •/);
  app.things.guard.markClean();
  assert.equal(await app.confirmDiscard(), true);
});

test('a re-render keeps scroll and focus: the Things regions are the ones keep-view restores, and rows/buttons can be found again', async () => {
  const {api} = await world();
  const t = await api.things.save({name: '[TEST] Ember Blade'});
  const app = new LocationsApp(); app.element = null; app.render = async () => {}; app.tab = 'things';
  app.things.select(t.id);
  const html = await app._renderHTML();
  for (const cls of ['agl-list', 'agl-detail', 'agl-pane']) assert.match(html, new RegExp(`class="[^"]*${cls}`), cls);
  const el = a => ({getAttribute: n => a[n] ?? null, tagName: 'BUTTON'});
  assert.equal(focusSelector(el({'data-action': 'thing-select', 'data-id': t.id})), `button[data-action="thing-select"][data-id="${t.id}"]`);
  assert.equal(focusSelector(el({id: 'agl-thing-lore'})), '#agl-thing-lore');
  assert.equal(focusSelector(el({id: 'agl-things-search'})), '#agl-things-search');
  assert.match(fs.readFileSync(new URL('../scripts/things-ui.mjs', import.meta.url), 'utf8'), /app\.render\(\)|this\.app\.render\(\)/, 'redraws go through the window render, which captures and restores view');
});

test('rename: header, launcher, help, tabs and manifest say Codex; the id, namespace and API are unchanged', async () => {
  const {api} = await world();
  const manifest = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(manifest.id, 'ashen-gate-locations'); assert.equal(manifest.title, 'Ashen Gate | Codex'); assert.equal(MODULE_ID, 'ashen-gate-locations');
  assert.equal(LOCATION_LAUNCHER.label, 'Codex'); assert.equal(LOCATION_LAUNCHER.moduleId, 'ashen-gate-locations');
  const main = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /label: 'Codex', icon/); assert.match(main, /name: 'Codex — Player Access'/);
  assert.equal(typeof api.things, 'object'); assert.equal(typeof api.listLocations, 'function'); assert.equal(api.things.contract, 'ag-codex-things/1');
  const app = new LocationsApp(); app.element = null;
  const html = await app._renderHTML();
  assert.match(html, /<h1><span class="ag-header__brand">Ashen Gate<\/span> \| Codex<\/h1>/);
  assert.deepEqual([...html.matchAll(/role="tab" data-tab="(\w+)"/g)].map(m => m[1]), ['locations', 'people', 'things', 'travel', 'setup']);
  assert.match(html, /fa-map-location-dot" aria-hidden="true"><\/i> Places</); assert.match(html, /<\/i> Things</);
  assert.doesNotMatch(html, /\| Locations<\/h1>/);
  assert.match(fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8'), /title: 'Ashen Gate \| Codex'/);
  assert.doesNotMatch(fs.readFileSync(new URL('../scripts/launcher.js', import.meta.url), 'utf8'), /<span>Locations<\/span>/);
});

test('Help explains Things; the player view is the same tabs minus the GM ones', async () => {
  const { game } = await world();
  const seen = [];
  globalThis.foundry.applications.api.DialogV2 = {prompt: async o => { seen.push(o); }};
  try {
    await new LocationsApp().help();
    assert.equal(seen[0].window.title, 'Codex Help'); assert.match(seen[0].content, /<strong>Things<\/strong> are lore cards/); assert.match(seen[0].content, /Open Item…/);
    as(game, player);
    await new LocationsApp().help();
    assert.match(seen[1].content, /lore cards for items and objects your GM has shared/);
  } finally { delete globalThis.foundry.applications.api.DialogV2; }
});

test('export carries a top-level things list only when there are Things; older files import unchanged; imports arrive Hidden and unpublished; existing ids win', async () => {
  const {api} = await world();
  const empty = api.exportPackage();
  assert.equal('things' in empty, false);
  const t = await api.things.addFromItem(SWORD.uuid, {lore: 'Real lore', group: '[TEST] Weapons'});
  await api.things.setState(t.id, 'revealed'); await api.things.setAudience(t.id, {mode: 'selected', userIds: ['p1']});
  const pkg = api.exportPackage();
  assert.equal(pkg.things.length, 1);
  assert.deepEqual(Object.keys(pkg.things[0]).sort(), ['group', 'id', 'img', 'itemUuid', 'lore', 'name', 'schema', 'show', 'showLink', 'state', 'teaser', 'unidentifiedLabel']);
  assert.equal(api.exportPackage({ids: []}).things, undefined, 'a partial export (bulk delete backup) is locations only');
  // import into a fresh world
  const w2 = await world();
  const res = await w2.api.importPackage(JSON.parse(JSON.stringify(pkg)));
  assert.deepEqual(res.things.created, [t.id]);
  const got = w2.api.things.list()[0];
  assert.equal(got.state, 'hidden'); assert.equal(got.published, null); assert.deepEqual(got.audience, {mode: 'everyone', userIds: []}); assert.equal(got.lore, 'Real lore');
  assert.notEqual(got.key, t.key);
  const again = await w2.api.things.importThings(pkg.things);
  assert.deepEqual(again.created, []); assert.equal(again.skipped[0].reason, 'Already in the Codex.');
  // an older package (no things key) still imports as before
  const old = {manifest: pkg.manifest, records: []};
  assert.deepEqual((await w2.api.importPackage(old)).things, undefined);
  assert.equal(importThings([{id: 'bad'}], []).skipped.length, 1);
  assert.equal(exportThings([]).length, 0);
});

test('a missing things flag means no Things; existing location data is untouched by Things writes', async () => {
  const {api} = await world();
  assert.deepEqual(api.things.list(), []);
  await writeAll([]);
  const before = JSON.stringify(readAll());
  await api.things.save({name: '[TEST] Coin'});
  assert.equal(JSON.stringify(readAll()), before);
  assert.deepEqual(normalizeThing(undefined).state, 'hidden');
  assert.equal(thingView({...normalizeThing({}), state: 'revealed'}), null);
});

test('duplicate makes a Hidden copy; remove deletes the player page too', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Coin', lore: 'Shiny'});
  await api.things.setState(t.id, 'revealed');
  const copy = await api.things.duplicate(t.id);
  assert.equal(copy.state, 'hidden'); assert.equal(copy.name, '[TEST] Coin (copy)'); assert.notEqual(copy.key, t.key); assert.equal(copy.published, null);
  const journal = [...game.journal].find(j => j.getFlag(MODULE_ID, 'role') === 'things-view');
  assert.equal(journal.pages.length, 2);
  await api.things.remove(t.id);
  assert.equal(journal.pages.length, 1);
  assert.equal((await api.things.publishAll()).published, 0);
});
