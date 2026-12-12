/** 0.63.0 Codex: Things and People share one folder tree, one row anatomy, one card grid and the same toolbar spacing; a player's Things and People tabs are wired up.
 *  Mocked Foundry and synthetic [TEST] data for the markup and source checks; the folder clicks and the spacing are also checked in headless Chromium with the real
 *  kit and Codex CSS and the real tree script (skipped where Playwright is not installed). Not verified in live Foundry. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {installFoundry, gm, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {readThings, writeThings, readThingViews, readThingsLayout, writeThingsLayout} from '../scripts/things-store.mjs';
import {itemAccess} from '../scripts/things.mjs';
import {MODULE_ID} from '../scripts/model.mjs';
import {openKey, TREE_CLASS} from '../scripts/things-tree-ui.mjs';
import {peopleTree, renderPlayerPeopleHtml} from '../scripts/people-render.mjs';

const MODULE_VERSION = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const css = read('styles/locations.css').replace(/\/\*[\s\S]*?\*\//g, '');
const kit = read('styles/ag-ui.css');
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }, DialogV2: {wait: async () => null}}}};
const {ThingsPane} = await import('../scripts/things-ui.mjs');
const {PeoplePane} = await import('../scripts/people-ui.mjs');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const h = {
  btn: (a, l, o = {}) => `<button type="button" class="ag-btn" data-action="${a}"${Object.entries(o.data ?? {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}${!l && o.title ? ` aria-label="${esc(o.title)}"` : ''}>${l ? `<span>${esc(l)}</span>` : ''}</button>`,
  tip: t => (t ? ` data-tooltip="${esc(t)}"` : ''), mark: (i, t) => `<i class="${i}"></i><span class="ag-sr-only">${esc(t)}</span>`, notifyError() {}, NOW: ''};
globalThis.CSS ??= {escape: v => String(v).replace(/[^\w-]/g, c => `\\${c}`)};
const store = {};
globalThis.localStorage = {getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; }};
globalThis.ui = {notifications: {info() {}, warn() {}, error() {}}};
const fakeApp = () => ({element: null, async render() {}, focusBack() {}, confirmDiscard: async () => true, searchSoon() {}});
const PEOPLE = [
  {id: 'NPC-TEST-A', name: '[TEST] Oren', group: 'Watch', img: '', discoveryMode: 'party', discoveryLabel: 'Whole party', discovery: {party: true, actors: []}, revealedCount: 2, fields: [{key: 'role', value: 'Captain'}]},
  {id: 'NPC-TEST-B', name: '[TEST] Mira', group: 'Watch', img: '', discoveryMode: 'hidden', discoveryLabel: 'Hidden', discovery: {party: false, actors: []}, revealedCount: 0, fields: [{key: 'role', value: 'Clerk'}]},
  {id: 'NPC-TEST-C', name: '[TEST] Loose', group: '', img: '', discoveryMode: 'hidden', discoveryLabel: 'Hidden', discovery: {party: false, actors: []}, revealedCount: 0, fields: []},
];
const CARDS = PEOPLE.slice(0, 2).map(p => ({...p, fields: [{key: 'role', value: p.fields[0].value}, {key: 'appearance', label: 'Appearance', value: 'A grey cloak.'}]}));

async function world() {
  const game = installFoundry();
  game.users = [gm, player]; game.user = gm;
  Object.keys(store).forEach(k => delete store[k]);
  const ITEM = {documentName: 'Item', uuid: 'Item.lamp1', name: '[TEST] Lamp', img: 'icons/svg/light.svg', type: 'loot', system: {description: {value: '<p>Brass</p>'}}};
  const playerIds = () => [player.id];
  const api = createApi({version: MODULE_VERSION, isGM: () => game.user.isGM, playerAccessEnabled: () => true, thingsForPlayers: () => true, setPlayerAccess: async () => {}, readAll, writeAll, readViews, placeNote,
    open: () => {}, openLocation: () => {}, playerIds,
    things: {readAll: readThings, writeAll: writeThings, readLayout: readThingsLayout, writeLayout: writeThingsLayout, readViews: readThingViews, playerIds,
      resolveItem: async uuid => (uuid === ITEM.uuid ? ITEM : null), canOpen: uuid => itemAccess(uuid, game.user, {fromUuidSync: () => ITEM}), open: async () => {}}});
  const people = {list: () => PEOPLE, playersCanSee: () => true, deityLinks: () => () => ({open: false}), forPlayer: async () => CARDS, canUndoReveal: () => false};
  const mod = {version: MODULE_VERSION, active: true, api: {things: api.things, people}};
  game.modules = {get: id => (id === MODULE_ID ? mod : null)}; game.settings = {get: () => false};
  const t = api.things;
  const rev = async d => { const x = await t.save({show: {img: true, group: true, lore: true, itemDescription: false}, ...d}); await t.setState(x.id, 'revealed'); return x; };
  const items = await t.addTab('Items');
  const lamps = await t.addFolder({name: 'Lamps', tabId: items.id});
  const lamp = await rev({name: '[TEST] Brass Lamp', lore: '<p>Glass chimney</p>'});
  await t.save({name: '[TEST] Hidden Map'});
  await t.moveThings([lamp.id], {folderId: lamps.id});
  return {game, t, lamps};
}

// ---------- the player wiring (the folders that did not fold) ----------
test('the Codex window binds the Things and People panes before its GM-only return, so a player\'s folders, search, tabs and filters work', () => {
  const app = read('scripts/app.mjs');
  const start = app.indexOf('  bind(root) {'), body = app.slice(start, app.indexOf('\n  bindReorder(root) {', start));
  const gate = body.indexOf('    if (!this.gm) return;');
  assert.ok(gate > 0, 'bind() still has its GM-only section');
  for (const call of ['this.things.bind(root);', 'this.people.bind(root);']) {
    const at = body.indexOf(call);
    assert.ok(at > 0 && at < gate, `${call} runs for players too`);
    assert.equal(body.split(call).length, 2, `${call} is called once`);
  }
});

// ---------- one tree for both tabs ----------
test('People groups are folders of the shared tree: same toggle, keys and memory as Things; loose people sit above the folders like loose Things', async () => {
  await world();
  const root = peopleTree(PEOPLE);
  assert.deepEqual(root.items.map(p => p.id), ['NPC-TEST-C']);
  assert.deepEqual(root.children.map(c => [c.kind, c.id, c.name, c.total]), [['folder', 'people:g-watch', 'Watch', 2]]);
  const pane = new PeoplePane(fakeApp(), h);
  let html = pane.gmHtml();
  assert.match(html, new RegExp(`<div class="${TREE_CLASS}">`));
  assert.match(html, /data-action="people-fold" data-tree-fold data-node="people:g-watch" aria-expanded="true" aria-label="Folder Watch, 2 people"/);
  assert.match(html, /<span class="agl-count ag-fold__count">2<\/span>/, 'the count is the kit count pill, as on Things folders');
  assert.match(html, /class="ag-row agl-row agl-tnav agl-prow__row"/, 'people rows join the tree\'s arrow-key order');
  assert.doesNotMatch(html, /<details class="ag-fold"|agl-groups/, 'no more details folds in the list');
  store[`ag-ui:${MODULE_ID}:${gm.id}`] = JSON.stringify({[openKey('people:g-watch')]: false});
  html = pane.gmHtml();
  assert.match(html, /data-node="people:g-watch" aria-expanded="false"/, 'a folder the GM closed stays closed');
  pane.query = 'oren'; assert.match(pane.gmHtml(), /data-node="people:g-watch" aria-expanded="true"/, 'a search shows every folder open');
  assert.equal(await pane.onAction('people-fold', {dataset: {}}), undefined, 'the toggle needs nothing from the pane');
});
test('Things and People rows have one anatomy: picture, name, then a wrapping line of text badges (state in the same tones as "who knows")', async () => {
  await world();
  const things = new ThingsPane(fakeApp(), h).gmHtml(), people = new PeoplePane(fakeApp(), h).gmHtml();
  for (const html of [things, people]) {
    assert.match(html, /class="ag-row agl-row agl-tnav agl-prow__row/);
    assert.match(html, /class="ag-row__main agl-prow__main"/);
    assert.match(html, /class="agl-prow__chips"/);
    assert.match(html, /class="agl-portrait/);
    assert.match(html, /<ul class="agl-titems ag-rows">/);
  }
  assert.match(things, /<span class="ag-badge ag-badge--ok"><i class="fa-solid fa-eye" aria-hidden="true"><\/i> Revealed<\/span>/);
  assert.match(things, /<span class="ag-badge"><i class="fa-solid fa-eye-slash" aria-hidden="true"><\/i> Hidden<\/span>/);
  assert.match(things, /class="agl-portrait agl-portrait--sq" src="[^"]+" alt=""/);
  assert.match(people, /<span class="ag-badge ag-badge--ok">Whole party<\/span>/);
});
test('player views: both tabs have a toolbar with a count, then folders of cards in one card grid; People folders remember a closed choice', async () => {
  const {game} = await world();
  game.user = player;
  const things = new ThingsPane(fakeApp(), h).playerHtml();
  const pane = new PeoplePane(fakeApp(), h);
  let people = await pane.playerHtml();
  assert.match(things, /<div class="agl-tabpanel" id="agl-things-panel-all" role="tabpanel"/, 'the Things panel lays out like the pane');
  assert.match(things, /class="ag-toolbar__count" aria-live="polite">1 thing</);
  assert.match(people, /class="ag-toolbar__count" aria-live="polite">2 people</);
  pane.query = 'oren'; assert.match(await pane.playerHtml(false), /1 result</); pane.query = '';
  for (const html of [things, people]) assert.match(html, new RegExp(`<div class="${TREE_CLASS}">`));
  assert.match(people, /<div class="agl-cardgrid"><article class="ag-card agl-person"/);
  assert.match(people, /class="agl-portrait agl-portrait--lg"/, 'a person\'s card portrait is the large size, the size of a Thing picture');
  store[`ag-ui:${MODULE_ID}:${player.id}`] = JSON.stringify({[openKey('people:g-watch')]: false});
  people = await pane.playerHtml(false);
  assert.match(people, /data-node="people:g-watch" aria-expanded="false"[\s\S]*<div class="agl-tbody" hidden>/);
  assert.match(renderPlayerPeopleHtml(CARDS, {isOpen: () => false, query: 'mira'}), /aria-expanded="true"/);
});
test('api.people.mount draws the same tree and wires it (no details folds left)', () => {
  const src = read('scripts/people-api.mjs');
  assert.match(src, /renderPlayerPeopleHtml\(entries, \{message, deityLink: svc\(\)\.deityLinks\(\), isOpen: id => state\.get\(openKey\(id\), true\) !== false\}\)/);
  assert.match(src, /unbind = bindTree\(element, \{state\}\)/);
  assert.doesNotMatch(src, /bindFolds/);
});

// ---------- spacing ----------
const rule = sel => { const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); return m ? m[1] : ''; };
test('CSS: the Things panel toolbar and filter row get the pane padding; People cards get the Things card padding; one card grid; same list column', () => {
  assert.match(rule('.agl-pane > .ag-toolbar, .agl-tabpanel > .ag-toolbar'), /padding:\s*var\(--ag-space-2\) var\(--ag-space-4\)/);
  assert.match(rule('.agl-pane > .agl-filter-row, .agl-tabpanel > .agl-filter-row'), /padding-top:\s*0/);
  assert.match(rule('.agl-tabpanel'), /flex-direction:\s*column/);
  assert.match(rule('.agl-things--cards, .agl-people--cards'), /padding:\s*var\(--ag-space-3\) var\(--ag-space-4\)/);
  assert.match(rule('.agl-thing__grid, .agl-cardgrid'), /minmax\(min\(100%, 22rem\), 1fr\)/);
  assert.match(rule('.agl-things.ag-split'), /grid-template-columns:\s*minmax\(17rem, 22rem\) minmax\(0, 1fr\)/);
  assert.doesNotMatch(read('scripts/things-ui.mjs') + read('scripts/people-ui.mjs'), /agl-filterrow/, 'one filter-row class across the Codex');
});
test('CSS: the Places tree (.agl-tree) no longer picks up the Things tree box (gap, minimum height); the shared tree box is .agl-ttree', () => {
  for (const m of css.matchAll(/(?:^|\n)([^{}\n]*\.agl-tree(?![\w-])[^{}]*)\{([^}]*)\}/g)) assert.doesNotMatch(m[2], /min-height|display:\s*flex/, m[1]);
  assert.match(rule('.agl-ttree'), /min-height:\s*3rem/);
  assert.doesNotMatch(read('scripts/things-ui.mjs'), /class="agl-tree"/);
});

// ---------- in Chromium ----------
let chromium = null;
for (const base of ['/opt/node-tools/node_modules/x.js', import.meta.url]) { try { chromium = createRequire(base)('playwright').chromium; break; } catch { /* next */ } }
test('Chromium: Things and People folders fold for a player with a mouse click and the arrow keys; both toolbars start at the same left edge', {skip: !chromium && 'Playwright is not installed here'}, async () => {
  const {game} = await world();
  game.user = player;
  const thingsHtml = new ThingsPane(fakeApp(), h).playerHtml(), peopleHtml = await new PeoplePane(fakeApp(), h).playerHtml();
  const page = inner => `<!doctype html><meta charset=utf-8><style>${kit}\n${read('styles/locations.css')}</style><body style="margin:0"><div class="ag-app agl-app" style="width:900px;height:700px">
    <div class="agl-root ag-window" style="height:100%"><div class="agl-pane" id="agl-pane">${inner}</div></div></div>
    <script type="module">import {bindTree} from '/scripts/things-tree-ui.mjs'; const st = {}; bindTree(document.body, {state: {get: k => st[k], set: (k, v) => { st[k] = v; }}}); window.__st = st; window.__ready = true;</script>`;
  const pages = {'/things': page(thingsHtml), '/people': page(peopleHtml)};
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    if (pages[u]) { res.setHeader('content-type', 'text/html'); return res.end(pages[u]); }
    if (/^\/scripts\/[\w-]+\.mjs$/.test(u)) { res.setHeader('content-type', 'text/javascript'); return res.end(read(u.slice(1))); }
    res.statusCode = 404; res.end();
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  try {
    const lefts = {};
    for (const [where, folder] of [['/things', 'Lamps'], ['/people', 'Watch']]) {
      const p = await browser.newPage({viewport: {width: 900, height: 700}});
      await p.goto(`http://127.0.0.1:${srv.address().port}${where}`); await p.waitForFunction(() => window.__ready === true);
      const b = p.locator('[data-tree-fold]', {hasText: folder}).first();
      const body = () => b.evaluate(el => getComputedStyle(el.closest('.agl-tnode').querySelector(':scope > .agl-tbody')).display);
      assert.equal(await b.getAttribute('aria-expanded'), 'true'); assert.notEqual(await body(), 'none');
      await b.click();
      assert.equal(await b.getAttribute('aria-expanded'), 'false', `${where}: a click closes ${folder}`); assert.equal(await body(), 'none');
      await b.focus(); await p.keyboard.press('ArrowRight');
      assert.equal(await b.getAttribute('aria-expanded'), 'true', `${where}: Right opens it`); assert.notEqual(await body(), 'none');
      assert.equal(Object.values(await p.evaluate(() => window.__st)).filter(v => v === false).length, 0, 'the open choice is remembered');
      lefts[where] = await p.evaluate(() => { const s = document.querySelector('.ag-toolbar .ag-search'); return Math.round(s.getBoundingClientRect().left); });
      const cardLeft = await p.evaluate(() => Math.round(document.querySelector('.ag-card').getBoundingClientRect().left));
      assert.ok(cardLeft >= lefts[where], `${where}: cards are not further left than the toolbar (${cardLeft} < ${lefts[where]})`);
      await p.close();
    }
    assert.equal(lefts['/things'], lefts['/people'], 'the Things and People search boxes start at the same left edge');
  } finally { await browser.close(); srv.close(); }
});
