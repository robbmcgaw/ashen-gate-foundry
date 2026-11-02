/** 0.47.0: the scene picker (sort, group, search, link markers, Suggest matches). Mocked Foundry and synthetic [TEST] data:
 *  proves the logic, the markup and the permission rules, not the live window, thumbnails or Forge asset URLs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installFoundry, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {tokens, baseName, scoreScene, suggestScenes, describeScene, markLinks, sortScenes, groupScenes, filterScenes, pickerModel, safeImageSrc, THRESHOLD} from '../scripts/scene-match.mjs';

const folder = (name, parent = null) => ({name, folder: parent});
const mkScene = (id, name, {f = null, art = '', navName = '', thumb = ''} = {}) => ({uuid: `Scene.${id}`, id, name, navName, folder: f, background: {src: art}, thumb});
const town = folder('[TEST] Fosstryn'), docks = folder('Docks', town), cafés = folder('Café Row', town);
const SCENES = [
  mkScene('a', '[TEST] Greyhand Post - Exterior', {f: town, art: 'worlds/test/greyhand_post_map.webp', thumb: 'worlds/test/thumbs/a.webp'}),
  mkScene('b', '[TEST] Old Mill Interior', {f: town, art: 'worlds/test/oldMillInterior.webp'}),
  mkScene('c', '[TEST] Quay', {f: docks, art: 'worlds/test/quay.png', thumb: 'https://evil.example/x.png'}),
  mkScene('d', '[TEST] Zebra Stables', {f: cafés, art: 'worlds/test/stable.webp'}),
  mkScene('e', '[TEST] Orchard', {art: 'worlds/test/orchard_final.jpg', navName: 'Apple Grove'}),
];
const rows = () => SCENES.map(describeScene);

test('tokens: camelCase, underscores, dashes, extensions and stop words', () => {
  assert.deepEqual(tokens('greyhand_post_map'), ['greyhand', 'post']);
  assert.deepEqual(tokens('oldMillInterior'), ['old', 'mill', 'interior']);
  assert.deepEqual(tokens('The Map of Café-Row'), ['cafe', 'row']);
  assert.equal(baseName('worlds/a%20b/greyhand_post_map.webp?x=1'), 'greyhand_post_map');
});

test('scoring: the name and art file of Greyhand Post rank it top; unrelated scenes stay under the threshold', () => {
  const loc = {name: 'Greyhand Post', region: 'Fosstryn'};
  const {suggested, none} = suggestScenes(loc, rows());
  assert.equal(none, false);
  assert.equal(suggested[0].row.uuid, 'Scene.a');
  assert.ok(suggested[0].score >= 0.95, `score ${suggested[0].score}`);
  assert.deepEqual(suggested[0].reasons.slice(0, 2), ['name matches', 'art file matches']);
  for (const r of rows().filter(r => r.uuid !== 'Scene.a')) assert.ok(scoreScene(loc, r).score < THRESHOLD, r.name);
  assert.equal(suggested.length, 1);
});

test('scoring: art file only, prefix, near miss and navigation name; exact beats prefix beats near miss', () => {
  const art = scoreScene({name: 'Quay'}, {name: 'Scene 12', artName: 'quay', folderPath: ''});
  assert.deepEqual(art.reasons, ['art file matches']); assert.ok(art.score >= 0.9);
  const exact = scoreScene({name: 'Greyhand'}, {name: 'Greyhand', folderPath: ''}).score;
  const prefix = scoreScene({name: 'Grey'}, {name: 'Greyhand Post', folderPath: ''}).score;
  const near = scoreScene({name: 'Greyhand Post'}, {name: 'Greyhnd Post', folderPath: ''}).score;
  assert.ok(exact > prefix && prefix > 0 && near >= THRESHOLD && near < 0.95, `${exact} ${prefix} ${near}`);
  assert.equal(suggestScenes({name: 'Apple Grove'}, rows()).suggested[0].row.uuid, 'Scene.e');
  assert.deepEqual(suggestScenes({name: 'Apple Grove'}, rows()).suggested[0].reasons, ['navigation name matches']);
});

test('scoring: a folder match alone is not enough; a folder match backs up another field', () => {
  const lone = scoreScene({name: '[TEST] Fosstryn'}, {name: 'Zebra', folderPath: '[TEST] Fosstryn / Docks', artName: 'x'});
  assert.ok(lone.score < THRESHOLD);
  assert.deepEqual(lone.reasons, ['folder matches']);
  const both = scoreScene({name: 'Docks'}, {name: 'Docks', folderPath: 'Fosstryn / Docks', artName: ''});
  assert.ok(both.reasons.includes('folder matches') && both.score > 1 - 0.0001 - 0.2);
});

test('scoring: no close match gives none, never more than 3 suggested, linked-here scenes are skipped', () => {
  assert.equal(suggestScenes({name: 'Zzyzx Keep'}, rows()).none, true);
  assert.equal(suggestScenes({name: ''}, rows()).none, true);
  const many = Array.from({length: 6}, (_, i) => describeScene(mkScene(`m${i}`, `Harbor ${i}`)));
  assert.equal(suggestScenes({name: 'Harbor'}, many).suggested.length, 3);
  const linked = markLinks(rows(), {linked: ['Scene.a']});
  assert.equal(suggestScenes({name: 'Greyhand Post'}, linked).none, true);
});

test('sort and group: A to Z, Z to A, nested folder path as label, no-folder last, None is one group', () => {
  const r = rows();
  assert.deepEqual(sortScenes(r).map(x => x.uuid), ['Scene.a', 'Scene.b', 'Scene.e', 'Scene.c', 'Scene.d']);
  assert.deepEqual(sortScenes(r, 'za').map(x => x.uuid), ['Scene.d', 'Scene.c', 'Scene.e', 'Scene.b', 'Scene.a']);
  const g = groupScenes(sortScenes(r), 'folder');
  assert.deepEqual(g.map(x => x.label), ['[TEST] Fosstryn', '[TEST] Fosstryn / Café Row', '[TEST] Fosstryn / Docks', 'No folder']);
  assert.deepEqual(g[2].rows.map(x => x.uuid), ['Scene.c']);
  assert.equal(groupScenes(r, 'none').length, 1);
});

test('search: scene, folder, art file and navigation names; case and accents ignored; every word must match', () => {
  const r = rows(), ids = q => filterScenes(r, q).map(x => x.uuid);
  assert.deepEqual(ids('GREYHAND'), ['Scene.a']);
  assert.deepEqual(ids('cafe row'), ['Scene.d']);
  assert.deepEqual(ids('CAFÉ'), ['Scene.d']);
  assert.deepEqual(ids('oldmillinterior'), ['Scene.b']);
  assert.deepEqual(ids('orchard_final'), ['Scene.e']);
  assert.deepEqual(ids('apple'), ['Scene.e']);
  assert.deepEqual(ids('docks quay'), ['Scene.c']);
  assert.equal(ids('').length, 5);
  const m = pickerModel(r, {query: 'post'});
  assert.equal(`${m.count} of ${m.total}`, '1 of 5');
});

test('link markers: linked here and linked elsewhere (other locations only)', () => {
  const marked = markLinks(rows(), {thisId: 'LOC-TEST-ME', linked: ['Scene.a'], locations: [
    {id: 'LOC-TEST-ME', name: 'Me', sceneUuids: ['Scene.b']}, {id: 'LOC-TEST-O', name: '[TEST] Other', sceneUuids: ['Scene.b', 'Scene.c']}]});
  const by = Object.fromEntries(marked.map(r => [r.uuid, r]));
  assert.equal(by['Scene.a'].linkedHere, true);
  assert.deepEqual(by['Scene.b'].elsewhere, ['[TEST] Other'], 'this location\'s own saved links are not "elsewhere"');
  assert.deepEqual(by['Scene.c'].elsewhere, ['[TEST] Other']);
});

test('thumbnails: local paths and Forge asset URLs only; other hosts, data:, protocol-relative, traversal and non-images are skipped', () => {
  assert.equal(safeImageSrc('worlds/x/a b.webp'), 'worlds/x/a b.webp');
  assert.equal(safeImageSrc('/modules/x/a.png'), '/modules/x/a.png');
  assert.equal(safeImageSrc('https://assets.forge-vtt.com/abc/a.webp'), 'https://assets.forge-vtt.com/abc/a.webp');
  for (const bad of ['https://evil.example/x.png', 'http://assets.forge-vtt.com/a.png', 'https://assets.forge-vtt.com.evil.example/a.png', '//evil.example/a.png', 'data:image/png;base64,AAAA', 'javascript:alert(1)', '../a.png', 'worlds/a.webm', 'a"onerror=x.png', '']) assert.equal(safeImageSrc(bad), null, bad);
  assert.equal(rows().find(r => r.uuid === 'Scene.c').thumb, 'worlds/test/quay.png', 'an external thumb falls back to the local art');
  assert.equal(rows().find(r => r.uuid === 'Scene.d').thumb, 'worlds/test/stable.webp');
});

// ---------- the window ----------
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
const {LocationsApp} = await import('../scripts/app.mjs');

globalThis.CSS ??= {escape: s => String(s).replace(/[^\w-]/g, c => '\\' + c)};
const ids = {};
async function world(gmMode = true) {
  const game = installFoundry();
  game.scenes = SCENES.map(s => ({...s, documentName: 'Scene'}));
  const mod = {version: '0.50.0', active: true};
  mod.api = createApi({version: '0.50.0', isGM: () => game.user.isGM, playerAccessEnabled: () => true, setPlayerAccess: async () => {}, readAll, writeAll, readViews, placeNote, open: () => {}, openLocation: () => {}});
  game.modules = {get: id => id === 'ashen-gate-locations' ? mod : null};
  const me = await mod.api.saveLocation({name: 'Greyhand Post', region: 'Fosstryn', sceneUuids: []});
  await mod.api.saveLocation({name: '[TEST] Other Place', sceneUuids: ['Scene.b']});
  ids.me = me.id;
  if (!gmMode) game.user = player;
  return {game, mod};
}
const editor = async app => { app.select(ids.me); app.editorTab = 'visibility'; return app._renderHTML(); };

test('window (GM): rows, folds, link notes, Link buttons, count, no auto-link', async () => {
  await world();
  const app = new LocationsApp();
  const html = await editor(app);
  assert.match(html, /id="agl-scene-q"/);
  assert.match(html, /5 of 5 scenes/);
  assert.match(html, /Group by<select id="agl-scene-group">/);
  assert.match(html, /data-ag-fold-key="scenes:\[TEST\] Fosstryn\/Docks"/);
  assert.match(html, /Linked to \[TEST\] Other Place/);
  assert.match(html, /<img class="agl-scene__thumb" src="worlds\/test\/thumbs\/a\.webp" alt="" loading="lazy"/);
  assert.doesNotMatch(html, /evil\.example/);
  assert.equal((html.match(/data-action="add-scene"/g) ?? []).length, 5);
  assert.deepEqual(app.draft.sceneUuids, [], 'opening and rendering link nothing');
  app.sceneSuggest = true;
  const sug = await app._renderHTML();
  assert.match(sug, /Suggested<\/h4>/);
  assert.match(sug, /Suggested: name matches, art file matches/);
  assert.deepEqual(app.draft.sceneUuids, [], 'Suggest matches links nothing');
  app.sceneQuery = 'zzzz';
  assert.match(await app._renderHTML(), /0 of 5 scenes/);
});

test('window (GM): Link adds one scene only on click; the badge replaces the button; the saved shape is unchanged', async () => {
  await world();
  const app = new LocationsApp();
  await editor(app);
  app.render = async () => {}; app.focusBack = () => {};
  await app.onAction({dataset: {action: 'add-scene', uuid: 'Scene.a'}});
  assert.deepEqual(app.draft.sceneUuids, ['Scene.a']);
  await app.onAction({dataset: {action: 'add-scene', uuid: 'Scene.a'}});
  assert.deepEqual(app.draft.sceneUuids, ['Scene.a'], 'no double link');
  const html = await app._renderHTML();
  assert.match(html, /Linked here/);
  assert.equal((html.match(/data-action="add-scene"/g) ?? []).length, 4);
  assert.match(html, /data-travel-scene="Scene\.a"/, 'the per-scene travel switch is still there');
  await app.onAction({dataset: {action: 'remove-scene', uuid: 'Scene.a'}});
  assert.deepEqual(app.draft.sceneUuids, []);
});

test('sort, group and search choices are remembered per user, not saved on the location', async () => {
  const store = {};
  globalThis.localStorage = {getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }};
  try {
    await world();
    const a = new LocationsApp(); await editor(a);
    a.element = null;
    a.redrawScenePicker = () => {};
    const el = id => ({addEventListener: (ev, fn) => { handlers[id] = fn; }});
    const handlers = {};
    a.bind({querySelector: s => ['#agl-scene-q', '#agl-scene-sort', '#agl-scene-group'].includes(s) ? el(s) : null, querySelectorAll: () => []});
    handlers['#agl-scene-sort']({target: {value: 'za'}}); handlers['#agl-scene-group']({target: {value: 'none'}}); handlers['#agl-scene-q']({target: {value: 'quay'}});
    const b = new LocationsApp();
    assert.deepEqual([b.sceneSort, b.sceneGroup, b.sceneQuery], ['za', 'none', 'quay']);
    const html = await editor(b);
    assert.match(html, /<option value="za" selected>/);
    assert.match(html, /1 of 5 scenes/);
    assert.doesNotMatch(JSON.stringify(b.draft), /quay|"za"/);
  } finally { delete globalThis.localStorage; }
});

test('GM only: a player window renders no picker, no scene names, no link notes', async () => {
  await world(false);
  const app = new LocationsApp();
  assert.equal(app.scenePickerHtml({sceneUuids: []}, []), '');
  assert.deepEqual(app.sceneRows({sceneUuids: []}, []), []);
  const html = await app._renderHTML();
  for (const needle of ['agl-scene-q', 'Greyhand Post - Exterior', 'Linked to', 'Old Mill Interior']) assert.ok(!html.includes(needle), needle);
});

test('redraw in place keeps the list scroll and the focused control (mocked DOM stand-ins)', async () => {
  await world();
  const app = new LocationsApp(); await editor(app);
  let scroll = 180, inner = '';
  const list = {get scrollTop() { return scroll; }, set scrollTop(v) { scroll = v; }, scrollLeft: 0, classList: ['agl-scenelist'], getAttribute: k => k === 'id' ? 'agl-scene-list' : null,
    get innerHTML() { return inner; }, set innerHTML(v) { inner = v; scroll = 0; },   // a redraw resets the scroll, as a browser does
    querySelector: () => null, querySelectorAll: () => [], contains: () => false};
  const count = {textContent: ''};
  const wrap = {querySelector: s => s === '#agl-scene-list' ? list : s === '#agl-scene-count' ? count : null, querySelectorAll: () => [], contains: () => false, scrollTop: 0};
  app.element = {querySelector: s => s === '#agl-scene-picker' ? wrap : null};
  app.sceneQuery = 'o';
  app.redrawScenePicker({listOnly: true});
  assert.equal(scroll, 180);
  assert.match(inner, /agl-scene/);
  assert.match(count.textContent, /of 5 scenes/);
  const src = fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8');
  assert.match(src, /case 'add-scene'[\s\S]*?this\.focusBack\(next \?/, 'Link puts focus on the next Link button');
  assert.match(src, /case 'remove-scene'[\s\S]*?focusBack\(`\[data-action="add-scene"\]/);
});

test('no browsing of the assets folder, no external hosts in the picker code', () => {
  const m = fs.readFileSync(new URL('../scripts/scene-match.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(m, /FilePicker|browse\(/);
  assert.doesNotMatch(fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8').split('scenePickerHtml(d, all) {')[0].split('sceneRows(d, all) {')[1] ?? '', /FilePicker/);
});
