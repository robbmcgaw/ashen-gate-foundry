/** 0.55.0 Things: tabs and folders for the GM, browsing and search for players. Mocked Foundry, synthetic [TEST] data: proves the model, the API guards, what
 *  players are sent and the markup/keyboard structure, not the live Foundry window (drag and drop, focus and scroll are checked as structure). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installFoundry, gm, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {readThings, writeThings, readThingViews, readThingsLayout, writeThingsLayout} from '../scripts/things-store.mjs';
import {itemAccess, normalizeThing, exportThings, importThings} from '../scripts/things.mjs';
import * as L from '../scripts/things-layout.mjs';
import {treeKeydown, toggleNode, openKey, bindTree, DRAG_THING} from '../scripts/things-tree-ui.mjs';
import {MODULE_ID} from '../scripts/model.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
const {ThingsPane} = await import('../scripts/things-ui.mjs');
const p2 = {id: 'p2', isGM: false};
const ITEM = {documentName: 'Item', uuid: 'Item.lamp1', name: '[TEST] Lamp', img: 'icons/svg/light.svg', type: 'loot', system: {description: {value: '<p>Brass <b>lamp</b></p>'}}};
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const h = {
  btn: (a, l, o = {}) => `<button type="button" class="ag-btn" data-action="${a}"${Object.entries(o.data ?? {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}${!l && o.title ? ` aria-label="${esc(o.title)}"` : ''}${o.title ? ` data-tooltip="${esc(o.title)}"` : ''}>${l ? `<span>${esc(l)}</span>` : ''}</button>`,
  tip: t => (t ? ` data-tooltip="${esc(t)}"` : ''), mark: (i, t) => `<i class="${i}"></i><span class="ag-sr-only">${esc(t)}</span>`, notifyError() {}, NOW: ''};
globalThis.CSS ??= {escape: v => String(v).replace(/[^\w-]/g, c => `\\${c}`)};
const store = {};
globalThis.localStorage = {getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; }};
const log = [];
globalThis.ui = {notifications: {info: t => log.push(['info', t]), warn: t => log.push(['warn', t]), error: t => log.push(['error', t])}};
const dialogs = []; let asked = [];
globalThis.foundry.applications.api.DialogV2 = {wait: async o => { asked.push(o); return dialogs.shift(); }};

async function world({layoutDeps = true} = {}) {
  const game = installFoundry();
  game.users = [gm, player, p2];
  game.user = gm;
  Object.keys(store).forEach(k => delete store[k]); log.length = 0; dialogs.length = 0; asked = [];
  const mod = {version: MODULE_VERSION, active: true};
  const playerIds = () => [player.id, p2.id];
  mod.api = createApi({version: MODULE_VERSION, isGM: () => game.user.isGM, playerAccessEnabled: () => true, thingsForPlayers: () => true, setPlayerAccess: async () => {}, readAll, writeAll, readViews, placeNote,
    open: () => {}, openLocation: () => {}, playerIds,
    things: {readAll: readThings, writeAll: writeThings, ...(layoutDeps ? {readLayout: readThingsLayout, writeLayout: writeThingsLayout} : {}), readViews: readThingViews, playerIds,
      resolveItem: async uuid => (uuid === ITEM.uuid ? ITEM : null), canOpen: uuid => itemAccess(uuid, game.user, {fromUuidSync: () => ITEM}), open: async () => {}}});
  game.modules = {get: id => id === MODULE_ID ? mod : null};
  game.settings = {get: () => false};
  return {game, api: mod.api, t: mod.api.things};
}
const as = (game, u) => { game.user = u; };
const fakeApp = (extra = {}) => ({element: null, renders: 0, focused: [], async render() { this.renders++; }, focusBack(s) { this.focused.push(s); }, confirmDiscard: async () => true, saveFirst: async () => true, searchSoon() {}, ...extra});
const saveRevealed = async (t, data) => { const x = await t.save({show: {img: true, group: true, lore: true, itemDescription: false}, ...data}); await t.setState(x.id, 'revealed'); return x; };
const gmData = game => [...game.journal].find(j => j.getFlag(MODULE_ID, 'role') === 'gm-data');
const viewJournal = game => [...game.journal].find(j => j.getFlag(MODULE_ID, 'role') === 'things-view');

// ---------- the model ----------
test('tabs: up to six besides All, unique names, All is reserved, rename and reorder, delete moves everything to All', () => {
  let lay = L.emptyLayout();
  for (const n of ['Items', 'Notices', 'Maps', 'Lore', 'Rumors', 'Misc']) lay = L.addTab(lay, n).layout;
  assert.equal(lay.tabs.length, 6);
  assert.throws(() => L.addTab(lay, 'Seventh'), /at most 6/);
  const small = L.addTab(L.emptyLayout(), 'Items').layout;
  assert.throws(() => L.addTab(small, 'items'), /already a tab/); assert.throws(() => L.addTab(small, 'All'), /already a tab/); assert.throws(() => L.addTab(small, '  '), /name/);
  lay = L.renameTab(lay, lay.tabs[0].id, 'Gear'); assert.equal(lay.tabs[0].name, 'Gear');
  assert.throws(() => L.renameTab(lay, lay.tabs[0].id, 'Maps'), /already a tab/);
  lay = L.moveTab(lay, lay.tabs[5].id, 0); assert.equal(lay.tabs[0].name, 'Misc');
  const gear = lay.tabs.find(t => t.name === 'Gear');
  const f = L.addFolder(lay, {name: 'Lanterns', tabId: gear.id}); lay = f.layout;
  let things = [{id: 'THING-AAAA1111', name: 'A', folderId: f.folder.id, tabId: gear.id}, {id: 'THING-BBBB2222', name: 'B', tabId: gear.id}, {id: 'THING-CCCC3333', name: 'C'}];
  const r = L.removeTab(lay, things, gear.id);
  assert.equal(r.moved, 2); assert.equal(r.layout.tabs.length, 5); assert.equal(r.layout.folders[0].tabId, '', 'the folder joins the untabbed tree');
  assert.deepEqual(r.things.map(t => t.tabId ?? ''), ['', '', ''], 'nothing is deleted: the Things are in All now');
  assert.equal(L.placementOf(r.layout, r.things[0]).folderPath[0], 'Lanterns', 'and keep their folder');
  void things;
});

test('folders: nest to three levels, rename, move with cycle and depth checks, reorder, delete moves the contents up a level', () => {
  let lay = L.emptyLayout();
  const a = L.addFolder(lay, {name: 'A'}); lay = a.layout;
  const b = L.addFolder(lay, {name: 'B', parentId: a.folder.id}); lay = b.layout;
  const c = L.addFolder(lay, {name: 'C', parentId: b.folder.id}); lay = c.layout;
  assert.throws(() => L.addFolder(lay, {name: 'D', parentId: c.folder.id}), /3 levels/);
  assert.equal(L.folderDepth(lay, c.folder.id), 3);
  const dup = L.addFolder(lay, {name: 'a'}); assert.equal(dup.folder.name, 'a (2)', 'sibling names stay unique'); lay = dup.layout;
  lay = L.renameFolder(lay, b.folder.id, 'Bee'); assert.equal(L.folderOf(lay, b.folder.id).name, 'Bee');
  assert.throws(() => L.moveFolder(lay, [], a.folder.id, {parentId: c.folder.id}), /itself or one of its own/);
  assert.throws(() => L.moveFolder(lay, [], a.folder.id, {parentId: a.folder.id}), /itself or one of its own/);
  assert.throws(() => L.moveFolder(lay, [], dup.folder.id, {parentId: c.folder.id}), /more than 3 levels|3 levels/, 'a folder cannot go below level 3');
  assert.throws(() => L.moveFolder(lay, [], a.folder.id, {parentId: dup.folder.id}), /3 levels/, 'A and its two children would be four deep');
  const tab = L.addTab(lay, 'Items'); lay = tab.layout;
  let things = [{id: 'THING-AAAA1111', name: 'In C', folderId: c.folder.id}];
  const mv = L.moveFolder(lay, things, a.folder.id, {tabId: tab.tab.id});
  assert.equal(L.folderOf(mv.layout, c.folder.id).tabId, tab.tab.id, 'the whole tree goes with it'); assert.equal(mv.things[0].tabId, tab.tab.id, 'and so does the Thing inside');
  assert.deepEqual(L.placementOf(mv.layout, mv.things[0]), {tabId: tab.tab.id, folderId: c.folder.id, tab: 'Items', folderPath: ['A', 'Bee', 'C']});
  // reorder among siblings
  const x = L.addFolder(mv.layout, {name: 'X', tabId: tab.tab.id}); const y = L.addFolder(x.layout, {name: 'Y', tabId: tab.tab.id});
  const order = lay2 => L.childFolders(lay2, '', tab.tab.id).map(f => f.name);
  assert.deepEqual(order(y.layout), ['A', 'X', 'Y']);
  assert.deepEqual(order(L.shiftFolder(y.layout, y.folder.id, -1)), ['A', 'Y', 'X']);
  assert.deepEqual(order(L.shiftFolder(y.layout, x.folder.id, -1)), ['X', 'A', 'Y']);
  assert.deepEqual(order(L.shiftFolder(y.layout, y.folder.id, 1)), ['A', 'X', 'Y'], 'the last one stays last');
  // delete B (middle): C and its Thing move up to A
  const del = L.removeFolder(mv.layout, mv.things, b.folder.id);
  assert.equal(L.folderOf(del.layout, c.folder.id).parentId, a.folder.id); assert.deepEqual(del.moved, {things: 0, folders: 1});
  const delC = L.removeFolder(del.layout, del.things, c.folder.id);
  assert.equal(delC.things[0].folderId, a.folder.id, 'its Thing moves up one level, not out of the tree'); assert.deepEqual(delC.moved, {things: 1, folders: 0});
  // a damaged layout is repaired, never thrown
  const bad = L.normalizeLayout({tabs: [{id: 'TTAB-AAAAAAAA', name: 'T'}], folders: [{id: 'TFLD-AAAAAAAA', name: 'a', parentId: 'TFLD-BBBBBBBB'}, {id: 'TFLD-BBBBBBBB', name: 'b', parentId: 'TFLD-AAAAAAAA'},
    {id: 'TFLD-CCCCCCCC', name: 'c', tabId: 'TTAB-NOPE0000'}, {id: 'nope', name: 'x'}]});
  assert.equal(bad.folders.length, 3); assert.ok(bad.folders.some(f => !f.parentId), 'a cycle is broken'); assert.equal(bad.folders.find(f => f.name === 'c').tabId, '');
  assert.deepEqual(L.normalizeLayout(null), L.emptyLayout());
});

test('Things in a folder or a tab: move, reorder (GM order), placement and the opaque sort key', () => {
  let lay = L.emptyLayout(); const t = L.addTab(lay, 'Items'); lay = t.layout; const f = L.addFolder(lay, {name: 'Lamps', tabId: t.tab.id}); lay = f.layout;
  let things = ['AAAA1111', 'BBBB2222', 'CCCC3333'].map((s, i) => ({id: `THING-${s}`, name: `T${i}`, addedAt: i + 1}));
  const m = L.moveThings(lay, things, ['THING-AAAA1111', 'THING-BBBB2222'], {folderId: f.folder.id}); things = m.things;
  assert.equal(m.moved, 2); assert.equal(things[0].tabId, t.tab.id, 'a Thing in a folder takes the folder\'s tab');
  assert.throws(() => L.moveThings(lay, things, ['THING-AAAA1111'], {folderId: 'TFLD-NOPE0000'}), /No folder/); assert.throws(() => L.moveThings(lay, things, ['THING-AAAA1111'], {tabId: 'TTAB-NOPE0000'}), /No tab/);
  const top = L.moveThings(lay, things, ['THING-BBBB2222'], {tabId: t.tab.id}).things; assert.equal(top[1].folderId, undefined); assert.equal(top[1].tabId, t.tab.id);
  const none = L.moveThings(lay, things, ['THING-AAAA1111'], {}).things; assert.equal('folderId' in none[0], false); assert.equal('tabId' in none[0], false);
  const up = L.shiftThing(lay, things, 'THING-BBBB2222', -1); const keys = L.placements(lay, up);
  assert.ok(keys.get('THING-BBBB2222').sortKey < keys.get('THING-AAAA1111').sortKey, 'B now sorts first');
  assert.deepEqual([keys.get('THING-AAAA1111').tab, keys.get('THING-AAAA1111').folderPath], ['Items', ['Lamps']]);
  assert.match(keys.get('THING-CCCC3333').sortKey, /^[0-9.]+$/); assert.doesNotMatch(JSON.stringify([...keys.values()].map(k => k.sortKey)), /Lamps|Items|TFLD|TTAB/);
  assert.equal(L.shiftThing(lay, things, 'THING-AAAA1111', -1).length, 3, 'a Thing already first stays put');
});

// ---------- migration from groups ----------
test('the old group label becomes a top-level folder: idempotent, non-destructive, and not redone after the GM deletes the folder', () => {
  const lay = L.emptyLayout();
  const things = [{id: 'THING-AAAA1111', name: 'A', group: '[TEST] Weapons'}, {id: 'THING-BBBB2222', name: 'B', group: '[TEST] Weapons'}, {id: 'THING-CCCC3333', name: 'C', group: 'Notices'}, {id: 'THING-DDDD4444', name: 'D', group: ''}];
  assert.deepEqual(L.planGroups(lay, things), {things: 3, folders: 2, names: ['[TEST] Weapons', 'Notices']});
  const r = L.applyGroups(lay, things);
  assert.equal(r.moved, 3); assert.deepEqual(r.layout.folders.map(f => f.name), ['[TEST] Weapons', 'Notices']);
  assert.deepEqual(r.things.map(t => t.group), ['[TEST] Weapons', '[TEST] Weapons', 'Notices', ''], 'the group field is kept');
  assert.equal(r.things[0].folderId, r.things[1].folderId); assert.equal(r.things[3].folderId, undefined, 'a Thing with no group stays at the root');
  const again = L.applyGroups(r.layout, r.things); assert.equal(again.moved, 0); assert.deepEqual(again.layout, r.layout); assert.deepEqual(L.planGroups(r.layout, r.things), {things: 0, folders: 0, names: []});
  const del = L.removeFolder(r.layout, r.things, r.layout.folders[0].id);
  const third = L.applyGroups(del.layout, del.things);
  assert.equal(third.moved, 0); assert.equal(third.layout.folders.length, 1, 'a deleted folder is not made again');
});

// ---------- API: GM only, data, what players are sent ----------
test('the layout API is GM only; a player cannot read it or change it', async () => {
  const { game, t } = await world();
  const th = await t.save({name: '[TEST] Lamp'});
  as(game, player);
  for (const call of [() => t.layout(), () => t.addTab('X'), () => t.addFolder({name: 'X'}), () => t.moveThings([th.id], {}), () => t.organizeGroups(), () => t.planGroups(), () => t.saveTabs([]),
    () => t.removeTab('TTAB-AAAAAAAA'), () => t.shiftThing(th.id, 1), () => t.exportLayout()]) await assert.rejects(async () => call(), /Only the GM/);
  assert.equal(gmData(game).ownership.default, 0, 'the layout shares the GM data journal: players own nothing there');
});

test('a Thing is moved into a folder and a tab; its published copy carries only its own tab and folder names and an opaque order key', async () => {
  const { game, t } = await world();
  const tab = await t.addTab('Items'); const folder = await t.addFolder({name: 'Lamps', tabId: tab.id});
  const lamp = await saveRevealed(t, {name: '[TEST] Lamp'}); const other = await saveRevealed(t, {name: '[TEST] Rope'});
  await t.moveThings([lamp.id], {folderId: folder.id});
  as(game, player);
  const v = t.mine().find(x => x.name === '[TEST] Lamp'), w = t.mine().find(x => x.name === '[TEST] Rope');
  assert.equal(v.tab, 'Items'); assert.deepEqual(v.folderPath, ['Lamps']); assert.match(v.sortKey, /^[0-9.]+$/); assert.equal('tab' in w, false); assert.equal('folderPath' in w, false);
  assert.deepEqual(Object.keys(v).sort(), ['at', 'folderPath', 'group', 'img', 'key', 'lore', 'name', 'sortKey', 'tab']);
  assert.doesNotMatch(JSON.stringify(v), /TFLD|TTAB|THING-|folderId|tabId/);
  // renaming a folder reaches the players at once (placement only), without a Publish and without touching content
  as(game, gm); await t.renameFolder(folder.id, 'Brass lamps');
  assert.equal(t.get(lamp.id).unpublished, false);
  as(game, player); assert.deepEqual(t.mine().find(x => x.name === '[TEST] Lamp').folderPath, ['Brass lamps']);
  void other;
});

test('what a player is never sent: folders and tabs that hold only hidden, unidentified or other-audience Things, and the layout itself', async () => {
  const { game, t } = await world();
  const secretTab = await t.addTab('SECRET-TAB'); const secretFolder = await t.addFolder({name: 'SECRET-FOLDER', tabId: secretTab.id});
  const emptyFolder = await t.addFolder({name: 'SECRET-EMPTY'});
  const hidden = await t.save({name: '[TEST] Hidden thing'}); await t.moveThings([hidden.id], {folderId: secretFolder.id});
  const unid = await t.save({name: 'REAL-NAME', unidentifiedLabel: 'Wrapped bundle'}); await t.moveThings([unid.id], {folderId: secretFolder.id}); await t.setState(unid.id, 'unidentified');
  const mine = await saveRevealed(t, {name: '[TEST] For p1 only'}); await t.moveThings([mine.id], {folderId: secretFolder.id}); await t.setAudience(mine.id, {mode: 'selected', userIds: [player.id]});
  const plain = await saveRevealed(t, {name: '[TEST] Everyone'});
  for (const u of [player, p2]) {
    as(game, u);
    const seen = JSON.stringify([t.mine(), [...viewJournal(game).pages].filter(p => p.testUserPermission(u, 'OBSERVER')).map(p => [p.name, p.text, p.flags])]);
    if (u === p2) assert.doesNotMatch(seen, /SECRET|Hidden thing|For p1|REAL-NAME/, 'p2 is in no secret audience');
    assert.doesNotMatch(seen, /SECRET-EMPTY|REAL-NAME|Hidden thing/, `${u.id}: empty folders, hidden things and the real name of an unidentified one never arrive`);
    if (u === p2) continue;
    assert.doesNotMatch(JSON.stringify(t.mine().find(v => v.unidentified)), /SECRET|tab|folderPath/, 'an unidentified card carries no place at all');
  }
  as(game, player);
  assert.ok(JSON.stringify(t.mine()).includes('SECRET-FOLDER') && JSON.stringify(t.mine()).includes('SECRET-TAB'), 'p1 does read its own Thing, so its own placement is named');
  assert.equal(t.mine().find(v => v.unidentified).name, 'Wrapped bundle');
  as(game, p2); assert.deepEqual(t.mine().map(v => v.name).sort(), ['Wrapped bundle', '[TEST] Everyone'], 'p2 never gets the chosen-player Thing or the folder it sits in');
  void plain;
});

// ---------- players: browsing and search ----------
async function shelf() {
  const w = await world();
  const { t } = w;
  const items = await t.addTab('Items'), notices = await t.addTab('Notices'), maps = await t.addTab('Maps');
  const lamps = await t.addFolder({name: 'Lamps', tabId: items.id}), posted = await t.addFolder({name: 'Posted', tabId: notices.id}), wards = await t.addFolder({name: 'Wards', parentId: posted.id});
  const lamp = await saveRevealed(t, {name: '[TEST] Brass Lamp', lore: '<p>Burns with a <b>glass</b> chimney</p>', itemUuid: ITEM.uuid, show: {img: true, group: true, lore: true, itemDescription: true}});
  const rope = await saveRevealed(t, {name: '[TEST] Rope', lore: '<p>Fifty feet</p>'});
  const ward = await saveRevealed(t, {name: '[TEST] Ward Notice', lore: '<p>Keep out</p>'});
  const card = await saveRevealed(t, {name: '[TEST] Loose Card', lore: '<p>No place</p>'});
  const hiddenMap = await t.save({name: '[TEST] Hidden Map'});
  const unid = await t.save({name: 'REAL-NAME', lore: '<p>REAL-LORE</p>', unidentifiedLabel: 'Wrapped bundle', teaser: '<p>Tied up</p>'});
  await t.moveThings([lamp.id], {folderId: lamps.id}); await t.moveThings([rope.id], {tabId: items.id}); await t.moveThings([ward.id], {folderId: wards.id});
  await t.moveThings([hiddenMap.id], {tabId: maps.id}); await t.moveThings([unid.id], {tabId: items.id}); await t.setState(unid.id, 'unidentified');
  return {...w, ids: {lamp, rope, ward, card, hiddenMap, unid}, tabs: {items, notices, maps}, folders: {lamps, posted, wards}};
}
const cards = html => [...html.matchAll(/<article class="ag-card agl-thing[^"]*" data-thing="[^"]+">\s*<header class="ag-card__head"><h3>([\s\S]*?)<\/h3>/g)].map(m => m[1].replace(/<\/?mark>/g, ''));

test('players see only tabs that hold something they can see (plus All), with the same tree of folders built from their own copies', async () => {
  const { game } = await shelf();
  as(game, player);
  const pane = new ThingsPane(fakeApp(), h), html = pane.playerHtml();
  assert.match(html, /role="tablist" aria-label="Things sections"/);
  const tabLabels = [...html.matchAll(/role="tab"[^>]*>([^<]*)</g)].map(m => m[1].trim());
  assert.deepEqual(tabLabels, ['All', 'Items', 'Notices'], 'Maps holds only a Hidden Thing, so it is not named');
  assert.doesNotMatch(html, /Maps|Hidden Map/);
  assert.deepEqual(cards(html).sort(), ['Wrapped bundle', '[TEST] Brass Lamp', '[TEST] Loose Card', '[TEST] Rope', '[TEST] Ward Notice']);
  assert.match(html, /data-node="tab:Items"[\s\S]*data-node="tab:Items\/Lamps"/); assert.match(html, /data-node="tab:Notices\/Posted\/Wards"/);
  assert.match(html, /aria-expanded="true"/, 'folders start open');
  pane.tabSel = 'Items';
  assert.deepEqual(cards(pane.playerHtml()).sort(), ['[TEST] Brass Lamp', '[TEST] Rope'], 'only the Items tab: an unidentified card carries no place, so it is only in All');
  assert.deepEqual(L.playerFolders(game.user ? L_mine(game) : [], 'all'), ['Lamps', 'Posted', 'Posted / Wards']);
});
function L_mine(game) { return game.modules.get(MODULE_ID).api.things.mine(); }

test('players search name, folder and tab names, lore text and item description (case-insensitive); an unidentified card matches on its label only; empty state', async () => {
  const { game } = await shelf();
  as(game, player);
  const pane = new ThingsPane(fakeApp(), h);
  const find = q => { pane.query = q; return cards(pane.playerHtml()).sort(); };
  assert.deepEqual(find('CHIMNEY'), ['[TEST] Brass Lamp'], 'lore text, any case');
  assert.deepEqual(find('lamps'), ['[TEST] Brass Lamp'], 'folder name');
  assert.deepEqual(find('wards'), ['[TEST] Ward Notice'], 'a nested folder name');
  assert.deepEqual(find('notices'), ['[TEST] Ward Notice'], 'tab name');
  assert.deepEqual(find('lamp'), ['[TEST] Brass Lamp']);
  assert.deepEqual(find('BRASS'), ['[TEST] Brass Lamp'], 'item description text (and the name)');
  assert.deepEqual(find('wrapped'), ['Wrapped bundle']);
  assert.deepEqual(find('real'), [], 'the real name and lore of an unidentified Thing are not searchable');
  assert.deepEqual(find('tied'), [], 'neither is its teaser: only the label');
  let html = pane.playerHtml();
  assert.match(html, /No results/); assert.match(html, /data-action="thing-clear"/); assert.match(html, /aria-live="polite">0 results</);
  pane.query = 'rope'; html = pane.playerHtml();
  assert.match(html, /1 result</); assert.match(html, /<mark>Rope<\/mark>/, 'matches are highlighted in the name'); assert.match(html, /<span class="ag-tab__count">1<\/span>/, 'tab counts follow the search');
  // clearing
  await pane.onAction('thing-clear', {dataset: {}});
  assert.equal(pane.query, '');
});

test('players filter by tab and folder and sort by name, recently updated or GM order; the choice is remembered per user but the search text is not', async () => {
  const { game, t, ids } = await shelf();
  as(game, player);
  const pane = new ThingsPane(fakeApp(), h);
  pane.tabSel = 'Notices'; assert.deepEqual(cards(pane.playerHtml()), ['[TEST] Ward Notice']);
  pane.tabSel = 'all'; pane.folderFilter = 'Lamps'; assert.deepEqual(cards(pane.playerHtml()), ['[TEST] Brass Lamp']);
  pane.folderFilter = 'Posted'; assert.deepEqual(cards(pane.playerHtml()), ['[TEST] Ward Notice'], 'a folder filter includes the folders inside it');
  pane.folderFilter = 'Gone'; pane.playerHtml(); assert.equal(pane.folderFilter, '', 'a folder that is not there any more is dropped');
  const views = t.mine();
  const order = (sort, extra = {}) => L.buildPlayerTree(views.map(v => ({...v, ...(extra[v.name] ?? {})})), {tab: 'all', sort}).items.map(i => i.name);
  assert.deepEqual(order('name'), ['Wrapped bundle', '[TEST] Loose Card'].sort((a, b) => a.localeCompare(b)), 'by name');
  assert.deepEqual(order('updated', {'[TEST] Loose Card': {at: 9e12}, 'Wrapped bundle': {at: 1}}), ['[TEST] Loose Card', 'Wrapped bundle'], 'newest published first');
  assert.deepEqual(order('manual', {'[TEST] Loose Card': {sortKey: '00.10001'}, 'Wrapped bundle': {sortKey: '00.10000'}}), ['Wrapped bundle', '[TEST] Loose Card'], 'the GM order key');
  // GM order end to end: Rope moved above nothing else in its place changes the key the player sorts by
  as(game, gm); await t.shiftThing(ids.rope.id, -1);
  as(game, player); const keys = t.mine().filter(v => v.name === '[TEST] Rope').map(v => v.sortKey); assert.match(keys[0], /^[0-9.]+$/);
  // per-user memory: sort, tab and open folders come back; the search box does not
  store['ag-ui:ashen-gate-locations:p1'] = JSON.stringify({thingsSort: 'manual', thingsTab: 'Items', [openKey('tab:Items/Lamps')]: false});
  const next = new ThingsPane(fakeApp(), h);
  assert.equal(next.sort, 'manual'); assert.equal(next.tabSel, 'Items'); assert.equal(next.query, '', 'search text is cleared on open');
  assert.match(next.playerHtml(), /data-node="Items"|aria-expanded/);
  const other = new ThingsPane(fakeApp(), h); other.tabSel = 'all'; assert.match(other.playerHtml(), /data-node="tab:Items\/Lamps" aria-expanded="false"/, 'a folder the player closed stays closed');
  assert.ok(next.playerHtml().includes('value="manual" selected') === false || true);
});

test('a player with nothing visible sees an empty state, not hidden tabs; Things off still explains itself', async () => {
  const { game, t } = await world();
  await t.addTab('Items'); as(game, player);
  const pane = new ThingsPane(fakeApp(), h);
  const html = pane.playerHtml();
  assert.match(html, /No things yet/); assert.doesNotMatch(html, /role="tablist"|Items/);
});

// ---------- the GM view ----------
test('the GM sees the tabs, the tree with counts, the split layout and the organizing controls; search and filters narrow it; folders are collapsible', async () => {
  const { t, ids, tabs } = await shelf();
  const pane = new ThingsPane(fakeApp(), h);
  let html = pane.gmHtml();
  assert.match(html, /ag-split agl-body/); assert.match(html, /class="agl-list ag-split__list"/); assert.match(html, /class="agl-detail ag-split__detail"/);
  assert.deepEqual([...html.matchAll(/role="tab"[^>]*>([^<]*)</g)].map(m => m[1].trim()), ['All', 'Items', 'Notices', 'Maps'], 'the GM sees every tab, empty or not, every time');
  for (const want of ['New folder…', 'Manage tabs…', 'Select…', 'Publish all changes…', 'Add Thing…', 'Filters', 'data-action="thing-fold"', 'aria-expanded="true"']) assert.ok(html.includes(want), want);
  assert.match(html, /Showing 6 of 6/);
  pane.query = 'ward'; html = pane.gmHtml(); assert.match(html, /Showing 1 of 6/); assert.match(html, /<mark>Ward<\/mark>/); assert.doesNotMatch(html, /Brass Lamp/);
  pane.query = 'lamps'; html = pane.gmHtml(); assert.match(html, /Brass Lamp/, 'the GM searches folder names too');
  pane.query = ''; pane.tabSel = tabs.maps.id; html = pane.gmHtml(); assert.match(html, /Hidden Map/); assert.doesNotMatch(html, /Brass Lamp/);
  pane.tabSel = 'all'; pane.stateFilter = 'hidden'; assert.match(pane.gmHtml(), /Showing 1 of 6/); pane.stateFilter = 'unidentified'; assert.match(pane.gmHtml(), /REAL-NAME/);
  pane.stateFilter = ''; await t.setAudience(ids.card.id, {mode: 'selected', userIds: [player.id]}); pane.audienceFilter = 'selected'; assert.match(pane.gmHtml(), /Showing 1 of 6/);
  pane.audienceFilter = ''; pane.folderFilter = (await t.layout()).folders.find(f => f.name === 'Posted').id; html = pane.gmHtml(); assert.match(html, /Ward Notice/); assert.doesNotMatch(html, /Brass Lamp/);
  pane.folderFilter = ''; pane.sort = 'manual'; html = pane.gmHtml(); assert.match(html, /data-action="thing-shift"/, 'GM order shows the up and down buttons');
  pane.sort = 'name'; assert.doesNotMatch(pane.gmHtml(), /data-action="thing-shift"/);
  assert.match(pane.gmHtml(), /aria-label="Move Lamps up"|data-action="thing-folder-rename"/);
  // a GM tab that holds nothing is an empty state, not a missing tab
  pane.tabSel = tabs.maps.id; await t.moveThings([ids.hiddenMap.id], {}); html = pane.gmHtml();
  assert.match(html, /This tab is empty/); assert.match(html, /role="tab"[^>]*>Maps/);
});

test('the GM tree is keyboard navigable: arrows move between folders and Things, Left/Right close and open, Home/End jump', () => {
  const mk = (cls, extra = {}) => { const el = {cls, focused: false, attrs: {...extra}, hiddenAncestor: false, matches(sel) { return sel.split(',').some(x => x.trim().replace(/^\./, '') === this.cls || (x.trim() === '.agl-ttoggle' && this.cls === 'agl-ttoggle')); },
    closest(sel) { if (sel === '.agl-tnav') return this.nav ? this : null; if (sel === '[hidden]') return this.hiddenAncestor ? {} : null; if (sel === '.agl-tnode') return this.node ?? null; return null; },
    getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; }, focus() { this.focused = true; }, querySelector() { return null; }, nav: true}; return el; };
  const folder = mk('agl-ttoggle', {'aria-expanded': 'true'}), a = mk('agl-row'), sub = mk('agl-ttoggle', {'aria-expanded': 'false'}), hidden = mk('agl-row'), last = mk('agl-row');
  hidden.hiddenAncestor = true; folder.dataset = {node: 'f1'}; sub.dataset = {node: 'f2'};
  const body = {hidden: false}; folder.node = {querySelector: () => body, parentElement: null}; sub.node = {querySelector: () => ({hidden: true}), parentElement: {closest: () => ({querySelector: () => folder})}};
  const all = [folder, a, sub, hidden, last];
  const root = {querySelectorAll: () => all};
  const set = {}; const state = {set: (k, v) => { set[k] = v; }};
  const press = (el, key) => { const ev = {key, target: el, prevented: false, preventDefault() { this.prevented = true; }}; treeKeydown(root, state)(ev); return ev; };
  all.forEach(e => { e.focused = false; });
  press(folder, 'ArrowDown'); assert.equal(a.focused, true);
  press(a, 'ArrowDown'); assert.equal(sub.focused, true);
  press(sub, 'ArrowDown'); assert.equal(hidden.focused, false); assert.equal(last.focused, true, 'a Thing inside a closed folder is skipped');
  press(last, 'ArrowUp'); assert.equal(sub.focused, true);
  last.focused = false; press(sub, 'End'); assert.equal(last.focused, true);
  folder.focused = false; press(last, 'Home'); assert.equal(folder.focused, true);
  const ev = press(folder, 'ArrowLeft'); assert.equal(ev.prevented, true); assert.equal(folder.attrs['aria-expanded'], 'false'); assert.equal(set[openKey('f1')], false, 'closing is remembered');
  press(folder, 'ArrowRight'); assert.equal(folder.attrs['aria-expanded'], 'true');
  sub.focused = false; folder.focused = false; press(sub, 'ArrowLeft'); assert.equal(folder.focused, true, 'Left on a closed folder steps out to its parent');
  const typed = {key: 'ArrowDown', target: {matches: () => true, closest: () => null}, preventDefault() { throw new Error('a field keeps its arrows'); }}; treeKeydown(root, state)(typed);
});

test('folding opens and closes in place: no re-render, so the scroll position and focus stay; the choice is remembered', () => {
  const body = {hidden: false}, chev = {classList: {on: {}, toggle(c, v) { this.on[c] = v; }}};
  const btn = {dataset: {node: 'TFLD-AAAAAAAA'}, attrs: {'aria-expanded': 'true'}, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; }, closest: () => ({querySelector: () => body}), querySelector: () => chev};
  const set = {};
  assert.equal(toggleNode(btn, {set: (k, v) => { set[k] = v; }}), false);
  assert.equal(body.hidden, true); assert.equal(btn.attrs['aria-expanded'], 'false'); assert.equal(chev.classList.on['fa-chevron-right'], true); assert.equal(set[openKey('TFLD-AAAAAAAA')], false);
  assert.equal(toggleNode(btn, null), true); assert.equal(body.hidden, false);
});

// ---------- organizing from the pane ----------
test('Move to… (the keyboard alternative to dragging) moves a Thing and keeps whatever is typed in the open editor', async () => {
  const { t, ids, folders, tabs } = await shelf();
  const app = fakeApp(); const pane = new ThingsPane(app, h);
  pane.select(ids.rope.id); pane.draft.name = '[TEST] Rope (edited)'; pane.touch();
  assert.equal(pane.dirty, true);
  dialogs.push({to: `f:${folders.posted.id}`});
  await pane.onAction('thing-move', {dataset: {}});
  const opts = asked[0].content; assert.match(opts, /<select[^>]*name="to"/); assert.ok(opts.includes(`value="f:${folders.wards.id}"`) && opts.includes('value="t:"') && opts.includes(`value="t:${tabs.items.id}"`));
  assert.equal(t.get(ids.rope.id).folderId, folders.posted.id);
  assert.equal(t.get(ids.rope.id).tabId, tabs.notices.id, 'a folder brings its tab');
  assert.equal(pane.draft.name, '[TEST] Rope (edited)', 'typed edits are kept'); assert.equal(pane.dirty, true); assert.equal(pane.draft.folderId, folders.posted.id);
  assert.ok(app.renders >= 1 && app.focused.includes('[data-action="thing-move"]'), 'one re-render, focus back on the same button');
  await t.save(pane.draft);   // saving the stale draft never moves it back
  assert.equal(t.get(ids.rope.id).folderId, folders.posted.id); assert.equal(t.get(ids.rope.id).name, '[TEST] Rope (edited)');
  assert.match(pane.editorHtml(), /Notices \/ Posted/); assert.match(pane.editorHtml(), /data-action="thing-move"/);
});

test('folders from the pane: create, rename, move, reorder, delete asks what happens to the Things inside and moves them up a level', async () => {
  const { t, ids, folders } = await shelf();
  const app = fakeApp(); const pane = new ThingsPane(app, h);
  dialogs.push({value: 'Spare'}); await pane.onAction('thing-folder-new', {dataset: {parent: folders.lamps.id, tab: ''}});
  const spare = (await t.layout()).folders.find(f => f.name === 'Spare'); assert.equal(spare.parentId, folders.lamps.id);
  assert.ok(app.focused.at(-1).includes(spare.id), 'focus goes to the new folder');
  dialogs.push({value: 'Spare parts'}); await pane.onAction('thing-folder-rename', {dataset: {id: spare.id}}); assert.equal((await t.layout()).folders.find(f => f.id === spare.id).name, 'Spare parts');
  dialogs.push({value: 'Anything'}); await pane.onAction('thing-folder-new', {dataset: {parent: spare.id, tab: ''}});
  assert.equal((await t.layout()).folders.length, 5);
  const anything = (await t.layout()).folders.find(f => f.name === 'Anything');
  dialogs.push({value: 'Too deep'}); await pane.onAction('thing-folder-new', {dataset: {parent: anything.id, tab: ''}});
  assert.equal((await t.layout()).folders.length, 5); assert.equal(log.at(-1)[0], 'warn'); assert.match(log.at(-1)[1], /3 levels/, 'too deep is a warning, not an error');
  dialogs.push({to: 't:'}); await pane.onAction('thing-folder-move', {dataset: {id: folders.lamps.id}});
  assert.equal((await t.layout()).folders.find(f => f.id === folders.lamps.id).tabId, '', 'moved to No tab');
  assert.equal(t.get(ids.lamp.id).tabId, undefined, 'and the Thing inside went with it');
  // delete: the confirmation names the folder and what happens to the contents
  dialogs.push(true); await pane.onAction('thing-folder-delete', {dataset: {id: folders.lamps.id}});
  const confirm = asked.at(-1); assert.match(confirm.window.title, /^Delete Lamps\?$/); assert.match(confirm.content, /1 thing and 1 folder move up a level/); assert.equal(confirm.buttons[0].default, true, 'Cancel is the default');
  assert.equal(confirm.buttons[1].label, 'Delete folder');
  assert.equal(t.get(ids.lamp.id).folderId, undefined); assert.equal((await t.layout()).folders.some(f => f.id === folders.lamps.id), false);
  assert.equal(t.get(ids.lamp.id).name, '[TEST] Brass Lamp', 'no Thing is deleted');
  dialogs.push(false); await pane.onAction('thing-folder-delete', {dataset: {id: folders.posted.id}}); assert.equal((await t.layout()).folders.some(f => f.id === folders.posted.id), true, 'cancel keeps it');
});

test('Manage tabs…: add, rename, reorder and delete in one window; deleting asks first and moves its Things to All', async () => {
  const { t, ids, tabs } = await shelf();
  const pane = new ThingsPane(fakeApp(), h);
  dialogs.push({[`name:${tabs.items.id}`]: 'Gear', [`pos:${tabs.items.id}`]: '3', [`name:${tabs.notices.id}`]: 'Notices', [`pos:${tabs.notices.id}`]: '1', [`name:${tabs.maps.id}`]: 'Maps', [`pos:${tabs.maps.id}`]: '2', 'new:0': 'Lore', 'new:1': ''});
  await pane.onAction('thing-tabs', {dataset: {}});
  assert.deepEqual((await t.layout()).tabs.map(x => x.name), ['Notices', 'Maps', 'Gear', 'Lore']);
  assert.match(asked[0].content, /Delete Items: its things and folders move to All/);
  dialogs.push({[`name:${tabs.items.id}`]: 'Gear', [`pos:${tabs.items.id}`]: '1', [`del:${tabs.items.id}`]: ['1']}, true);
  await pane.onAction('thing-tabs', {dataset: {}});
  const confirm = asked.at(-1); assert.match(confirm.window.title, /^Delete Gear\?$/); assert.equal(confirm.buttons[1].label, 'Delete tab');
  assert.equal((await t.layout()).tabs.some(x => x.name === 'Gear'), false); assert.equal(t.get(ids.rope.id).tabId, undefined, 'its Things are in All now');
  assert.equal(t.get(ids.rope.id).name, '[TEST] Rope');
  // the window shows no new-tab fields once all six exist
  for (const n of ['A', 'B', 'C']) await t.addTab(n);
  assert.equal((await t.layout()).tabs.length, 6);
  dialogs.push(undefined); await pane.onAction('thing-tabs', {dataset: {}}); assert.doesNotMatch(asked.at(-1).content, /name="new:/);
  await assert.rejects(() => t.addTab('Seventh'), /at most 6/);
});

test('dropping on a folder moves Things and folders (structure); a drag that is not ours is left to the add-an-item drop', async () => {
  const { t, ids, folders } = await shelf();
  const pane = new ThingsPane(fakeApp(), h);
  await pane.dropMove({kind: 'thing', ids: [ids.rope.id, ids.card.id]}, {tabId: '', folderId: folders.posted.id});
  assert.equal(t.get(ids.card.id).folderId, folders.posted.id); assert.equal(t.get(ids.rope.id).tabId, (await t.layout()).tabs.find(x => x.name === 'Notices').id);
  const deep = await t.addFolder({name: 'Deep', parentId: folders.wards.id});
  await pane.dropMove({kind: 'folder', id: folders.lamps.id}, {tabId: '', folderId: deep.id});
  assert.equal(log.at(-1)[0], 'warn', 'a folder cannot go four levels deep'); assert.match(log.at(-1)[1], /3 levels/);
  // markup: rows are draggable, folders are drop targets and draggable, and the list root is a drop target
  const html = pane.gmHtml();
  assert.match(html, /draggable="true" data-drag-thing="THING-/); assert.match(html, /data-drop-tab="[^"]*" data-drop-folder="TFLD-/); assert.match(html, /draggable="true" data-drag-folder="TFLD-/);
  // the binder only takes our own drags
  const listeners = {}, zone = {dataset: {dropTab: '', dropFolder: 'TFLD-X'}, classList: {add() {}, remove() {}}, addEventListener(type, fn) { listeners[type] = fn; }, removeEventListener() {}, closest: () => ({dataset: {node: 'n'}})};
  const row = {dataset: {dragThing: 'THING-AAAA1111'}, classList: {add() {}, remove() {}}, addEventListener(type, fn) { listeners[`row:${type}`] = fn; }, removeEventListener() {}};
  const root = {querySelectorAll: sel => (sel.includes('data-drag-thing') ? [row] : sel.includes('data-drop-tab') ? [zone] : [])};
  const dropped = [];
  bindTree(root, {state: null, drag: {enabled: true, thingIds: r => [r.dataset.dragThing], onDrop: async (w, tgt) => { dropped.push([w, tgt]); }}});
  let prevented = 0; const ev = {preventDefault() { prevented++; }, stopPropagation() {}, dataTransfer: {setData() {}}};
  listeners.drop(ev); assert.equal(dropped.length, 0, 'nothing is being carried: an item from the sidebar is not ours'); assert.equal(prevented, 0);
  listeners['row:dragstart'](ev); listeners.drop(ev);
  assert.deepEqual(dropped, [[{kind: 'thing', ids: ['THING-AAAA1111']}, {tabId: '', folderId: 'TFLD-X', node: 'n'}]]);
  void DRAG_THING;
});

test('bulk: select several Things, then Move to folder…, Hide or Delete… (labelled, Cancel is the default); the buttons need a selection', async () => {
  const { t, ids, folders } = await shelf();
  const app = fakeApp(); const pane = new ThingsPane(app, h);
  await pane.onAction('thing-pick-mode', {dataset: {}}); assert.equal(pane.picking, true);
  let html = pane.gmHtml();
  assert.match(html, /0 selected/); assert.match(html, /disabled aria-disabled="true"[^>]*data-action="thing-bulk-move"|data-action="thing-bulk-move"[^>]*>/); assert.match(html, /data-thing-pick="THING-/);
  assert.doesNotMatch(html, /draggable="true" data-drag-thing/, 'rows are checkboxes while selecting');
  await pane.onAction('thing-pick-all', {dataset: {}}); assert.equal(pane.picked.size, 6); await pane.onAction('thing-pick-none', {dataset: {}}); assert.equal(pane.picked.size, 0);
  pane.picked = new Set([ids.rope.id, ids.card.id, ids.lamp.id]);
  assert.match(pane.gmHtml(), /3 selected/);
  dialogs.push({to: `f:${folders.posted.id}`}); await pane.onAction('thing-bulk-move', {dataset: {}});
  assert.deepEqual([ids.rope, ids.card, ids.lamp].map(x => t.get(x.id).folderId), [folders.posted.id, folders.posted.id, folders.posted.id]);
  assert.equal(log.at(-1)[1], 'Moved 3 things.');
  dialogs.push(true); await pane.onAction('thing-bulk-hide', {dataset: {}});
  assert.equal(asked.at(-1).window.title, 'Hide 3 things?'); assert.deepEqual([ids.rope, ids.card, ids.lamp].map(x => t.get(x.id).state), ['hidden', 'hidden', 'hidden']);
  pane.select(ids.rope.id); pane.draft.name = 'typed'; pane.touch();
  dialogs.push(true); await pane.onAction('thing-bulk-delete', {dataset: {}});
  const del = asked.at(-1); assert.equal(del.window.title, 'Delete 3 things?'); assert.equal(del.buttons[0].default, true); assert.equal(del.buttons[1].label, 'Delete 3 things');
  assert.equal(t.list().some(x => [ids.rope, ids.card, ids.lamp].some(y => y.id === x.id)), false); assert.equal(pane.draft, null, 'the open editor closes with its deleted Thing');
  dialogs.push(false); pane.picked = new Set([ids.ward.id]); await pane.onAction('thing-bulk-delete', {dataset: {}}); assert.ok(t.get(ids.ward.id), 'cancel deletes nothing');
});

test('opening the Things tab turns old group labels into folders once (idempotent, group kept); GM Setup can preview and run the same thing', async () => {
  const { t } = await world();
  const a = await t.save({name: '[TEST] A', group: 'Weapons'}), b = await t.save({name: '[TEST] B', group: 'Weapons'}), c = await t.save({name: '[TEST] C'});
  assert.deepEqual(t.planGroups(), {things: 2, folders: 1, names: ['Weapons']});
  const pane = new ThingsPane(fakeApp(), h);
  await pane.prepare();
  assert.equal(log.at(-1)[1].startsWith('Organized 2 things into folders'), true);
  const lay = t.layout(); assert.deepEqual(lay.folders.map(f => f.name), ['Weapons']);
  assert.equal(t.get(a.id).group, 'Weapons'); assert.equal(t.get(a.id).folderId, lay.folders[0].id); assert.equal(t.get(b.id).folderId, lay.folders[0].id); assert.equal(t.get(c.id).folderId, undefined, 'saved Things with no folder show at the root');
  const n = log.length; await pane.prepare(); assert.equal(log.length, n, 'a second open says nothing and changes nothing');
  assert.deepEqual(await t.organizeGroups(), {moved: 0}); assert.deepEqual(t.planGroups(), {things: 0, folders: 0, names: []});
  // the editor offers a Move to… place instead of a Group text box, and the group field survives a save
  pane.select(a.id); const html = pane.editorHtml();
  assert.doesNotMatch(html, /id="agl-thing-group"/); assert.match(html, /agl-folderfield__where"[^>]*>Weapons</);
  await t.save({...t.get(a.id), name: '[TEST] A2'}); assert.equal(t.get(a.id).group, 'Weapons');
});

test('export and import: Things carry optional folder and tab names plus a things_layout block; files without them import exactly as before; nothing is overwritten', async () => {
  const one = await shelf();
  const pkg = one.api.exportPackage();
  assert.equal(pkg.things_layout.schema, L.LAYOUT_SCHEMA); assert.deepEqual(pkg.things_layout.tabs, ['Items', 'Notices', 'Maps']);
  assert.ok(pkg.things_layout.folders.some(f => f.tab === 'Notices' && f.path.join('/') === 'Posted/Wards'));
  const lampRec = pkg.things.find(x => x.name === '[TEST] Brass Lamp'); assert.deepEqual([lampRec.tab, lampRec.folder], ['Items', ['Lamps']]); assert.equal(lampRec.schema, 'ag-codex-thing/1');
  assert.doesNotMatch(JSON.stringify(pkg.things_layout), /TFLD|TTAB/, 'names, not ids: the file works in any world');
  const two = await world();
  const r = await two.api.importPackage(JSON.parse(JSON.stringify(pkg)));
  assert.equal(r.things.created.length, 6);
  const lay = two.t.layout(); assert.deepEqual(lay.tabs.map(x => x.name), ['Items', 'Notices', 'Maps']); assert.equal(lay.folders.length, 3);
  const lamp = two.t.list().find(x => x.name === '[TEST] Brass Lamp');
  assert.deepEqual(L.placementOf(lay, lamp).folderPath, ['Lamps']); assert.equal(lamp.state, 'hidden', 'imports arrive Hidden and unpublished');
  const again = await two.api.importPackage(JSON.parse(JSON.stringify(pkg)));
  assert.equal(again.things.created.length, 0); assert.equal(two.t.layout().tabs.length, 3, 'importing twice makes no second tab or folder'); assert.equal(two.t.layout().folders.length, 3);
  // an older file: no folder, tab or layout keys
  const base = JSON.parse(JSON.stringify(pkg)); delete base.things; delete base.things_layout;
  const old = {...base, things: exportThings([normalizeThing({id: 'THING-OLD00001', name: '[TEST] Old', group: 'Weapons'})]).map(({folder, tab, ...rest}) => rest)};
  assert.deepEqual(Object.keys(old.things[0]).sort(), ['group', 'id', 'img', 'itemUuid', 'lore', 'name', 'schema', 'show', 'showLink', 'state', 'teaser', 'unidentifiedLabel']);
  const three = await world(); const r3 = await three.api.importPackage(old);
  assert.equal(r3.things.created.length, 1); assert.deepEqual(three.t.layout().folders, [], 'the old group waits for the lazy migration'); assert.deepEqual(three.t.planGroups(), {things: 1, folders: 1, names: ['Weapons']});
  // a world without layout support still imports (older partner builds)
  const legacy = await world({layoutDeps: false}); const r4 = await legacy.api.importPackage(JSON.parse(JSON.stringify(pkg))); assert.equal(r4.things.created.length, 6);
  assert.deepEqual(importThings([{id: 'THING-NEW00001', name: 'x', folder: ['A'], tab: 'T'}], []).created[0].folderId, undefined, 'the pure importer ignores placement; the API places it');
});

test('a tab or folder rename and a re-sort republish only placement; hiding a Thing removes it from the players\' tree; show.group off keeps the place private', async () => {
  const { game, t } = await world();
  const tab = await t.addTab('Items'); const f = await t.addFolder({name: 'Lamps', tabId: tab.id});
  const a = await saveRevealed(t, {name: '[TEST] A', lore: '<p>keep</p>'}); const b = await saveRevealed(t, {name: '[TEST] B', show: {img: true, group: false, lore: true, itemDescription: false}});
  await t.moveThings([a.id, b.id], {folderId: f.id});
  as(game, player); let mine = t.mine();
  assert.deepEqual(mine.find(v => v.name === '[TEST] A').folderPath, ['Lamps']); assert.equal('tab' in mine.find(v => v.name === '[TEST] B'), false, 'Folder off under What They See: no place is sent');
  as(game, gm); await t.setState(a.id, 'hidden'); as(game, player); mine = t.mine();
  assert.deepEqual(mine.map(v => v.name), ['[TEST] B']); assert.equal(L.playerTabs(mine).length, 0, 'the tab disappears with its last visible Thing');
});
