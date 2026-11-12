/** 0.53.0 Codex > Things: rich lore editor, no duplicate Things, Things switch, Unidentified state and per-field visibility. Mocked Foundry, synthetic [TEST] data: proves logic, permissions and the HTML the window draws, not the live Foundry UI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installFoundry, gm, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {readThings, writeThings, readThingViews} from '../scripts/things-store.mjs';
import {sanitizeLore, stripSecretBlocks, loreForSave, normalizeThing, thingView, cleanView, hasUnpublishedChanges, itemAccess, addItemWithNotice, importThings, exportThings, THING_STATES} from '../scripts/things.mjs';
import {MODULE_ID} from '../scripts/model.mjs';
import {focusSelector} from '../scripts/keep-view.mjs';
import {isTestPlayer} from '../scripts/ag-test-players.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
const {LocationsApp} = await import('../scripts/app.mjs');
const {ThingsPane, richEditorAvailable, editorEdit} = await import('../scripts/things-ui.mjs');
const p2 = {id: 'p2', isGM: false}, p3 = {id: 'p3', isGM: false};
const SWORD = {documentName: 'Item', uuid: 'Actor.fighter1.Item.sword1', name: '[TEST] Ember Blade', img: 'icons/svg/sword.svg', type: 'weapon',
  system: {description: {value: '<p>A blade that glows.</p><section class="secret"><p>GM only: it is cursed.</p></section>'}}};
const LAMP = {documentName: 'Item', uuid: 'Item.lamp1', name: '[TEST] Lamp', img: 'icons/svg/light.svg', type: 'loot', system: {description: {value: '<p>Burns oil.</p>'}}};

let access = true, thingsOn = true, settings = {};
async function world() {
  const game = installFoundry();
  game.users = [gm, player, p2, p3];
  game.user = gm;
  access = true; thingsOn = true; settings = {};
  const items = new Map([[SWORD.uuid, SWORD], [LAMP.uuid, LAMP]]);
  const mod = {version: MODULE_VERSION, active: true};
  const playerIds = () => [player.id, p2.id, p3.id];
  mod.api = createApi({version: MODULE_VERSION, isGM: () => game.user.isGM, playerAccessEnabled: () => access, thingsForPlayers: () => thingsOn, setPlayerAccess: async v => { access = v; },
    readAll, writeAll, readViews, placeNote, open: () => {}, openLocation: () => {}, playerIds,
    things: {readAll: readThings, writeAll: writeThings, readViews: readThingViews, playerIds, resolveItem: async uuid => items.get(uuid) ?? null,
      canOpen: uuid => itemAccess(uuid, game.user, {fromUuidSync: u => items.get(u)}), open: async () => {}}});
  game.modules = {get: id => id === MODULE_ID ? mod : null};
  game.settings = {get: (m, k) => settings[k] ?? false};
  return {game, api: mod.api, items};
}
const as = (game, user) => { game.user = user; };
const h = {btn: (a, l, o = {}) => `<button data-action="${a}" title="${o.title ?? ''}">${l}</button>`, tip: () => '', mark: () => '', notifyError() {}, NOW: ''};
const fakeApp = (extra = {}) => ({element: null, render: async () => {}, focusBack() {}, confirmDiscard: async () => true, saveFirst: async () => true, searchSoon() {}, ...extra});
const noticeLog = () => { const log = []; globalThis.ui = {notifications: {info: t => log.push(['info', t]), warn: t => log.push(['warn', t]), error: t => log.push(['error', t])}}; return log; };
const withEditor = fn => async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'customElements');
  Object.defineProperty(globalThis, 'customElements', {value: {get: n => n === 'prose-mirror' ? class {} : undefined}, configurable: true, writable: true});
  try { await fn(); } finally { if (had) Object.defineProperty(globalThis, 'customElements', had); else delete globalThis.customElements; }
};

// ---------- 1. rich lore editor ----------
test('secret blocks are removed whole (nested too) by the lore whitelist, on save and on publish; plain text is not rewritten by a save', async () => {
  assert.equal(sanitizeLore('<p>Public</p><section class="secret"><p>Hidden</p></section><p>After</p>'), '<p>Public</p><p>After</p>');
  assert.equal(stripSecretBlocks('<p>a</p><section class="x secret y"><section><p>inner</p></section><p>more</p></section><p>b</p>'), '<p>a</p><p>b</p>');
  assert.equal(stripSecretBlocks('<section class="plain"><p>ok</p></section>'), '<section class="plain"><p>ok</p></section>');
  assert.equal(sanitizeLore('<p>x</p><section id="s1" class="secret">never closed <p>leak</p>'), '<p>x</p>');
  assert.doesNotMatch(sanitizeLore('<p onclick="x()">Hi <a href="javascript:x">link</a><img src=x><script>bad()</script></p>'), /onclick|href|script|bad/);
  assert.equal(loreForSave('One\n\nTwo'), 'One\n\nTwo', 'plain text is kept as typed');
  assert.equal(loreForSave('<p>One</p><section class="secret">no</section>'), '<p>One</p>');
  const {api} = await world();
  const t = await api.things.save({name: '[TEST] Letter', lore: '<p>Read me</p><section class="secret"><p>GM only</p></section><script>x()</script>'});
  assert.equal(t.lore, '<p>Read me</p>', 'sanitized when saved');
  const legacy = await api.things.save({name: '[TEST] Old note', lore: 'First.\n\nSecond.'});
  assert.equal(legacy.lore, 'First.\n\nSecond.', 'plain text lore is not rewritten');
  await api.things.setState(legacy.id, 'revealed');
  assert.deepEqual(api.things.get(legacy.id).published.lore, '<p>First.</p><p>Second.</p>');
});

test('the editor is Foundry\'s <prose-mirror> when it exists and falls back to the textarea when it does not; legacy plain text shows as paragraphs', withEditor(async () => {
  const {api} = await world();
  const t = await api.things.save({name: '[TEST] Old note', lore: 'First.\n\nSecond & more.'});
  assert.equal(richEditorAvailable(), true);
  const pane = new ThingsPane(fakeApp(), h);
  pane.select(t.id);
  let html = pane.editorHtml();
  assert.match(html, /<prose-mirror[^>]*id="agl-thing-lore"[^>]*data-thing-lore/);
  assert.match(html, /value="&lt;p&gt;First\.&lt;\/p&gt;&lt;p&gt;Second &amp;amp; more\.&lt;\/p&gt;"/);
  assert.doesNotMatch(html, /<textarea id="agl-thing-lore"/);
  assert.equal(api.things.get(t.id).lore, 'First.\n\nSecond & more.', 'showing it changes nothing stored');
  assert.equal(pane.dirty, false);
  Object.defineProperty(globalThis, 'customElements', {value: {get: () => undefined}, configurable: true, writable: true});
  assert.equal(richEditorAvailable(), false);
  html = pane.editorHtml();
  assert.match(html, /<textarea id="agl-thing-lore" rows="9" data-thing-bind="lore"/); assert.doesNotMatch(html, /<prose-mirror/);
  Object.defineProperty(globalThis, 'customElements', {value: undefined, configurable: true, writable: true});
  assert.equal(richEditorAvailable(), false, 'no customElements at all: still the textarea');
  assert.match(pane.editorHtml(), /<textarea id="agl-thing-lore"/);
}));

test('the unsaved-changes guard sees editor edits: a changed value is dirty, the editor tidying its own HTML is not, and leaving asks first', withEditor(async () => {
  const {api} = await world();
  const t = await api.things.save({name: '[TEST] Letter', lore: '<p>Original</p>'});
  const app = fakeApp(); app.confirmDiscard = async () => (await pane.guard.confirm());
  const pane = new ThingsPane(app, h);
  pane.select(t.id);
  const el = {value: '<p>Original</p>'};
  app.element = {querySelector: sel => sel === 'prose-mirror[data-thing-lore]' ? el : null};
  pane.editorBase = el.value;
  assert.equal(pane.syncEditor(el), false); assert.equal(pane.dirty, false);
  el.value = '<p>Original</p>\n';                       // tidied, not typed: still compared with what it started as
  el.value = '<p>Original</p>';
  assert.equal(pane.dirty, false);
  pane.editorTouched = true;                            // the toolbar click event marks the editor as used
  el.value = '<p>Original <strong>edited</strong></p>'; // a toolbar click fires no input event; reading `dirty` finds it
  assert.equal(pane.dirty, true);
  assert.equal(pane.draft.lore, '<p>Original <strong>edited</strong></p>');
  assert.match(pane.editorHtml(), /Unsaved changes[\s\S]*Save Changes •/);
  assert.match(pane.editorHtml(), /value="&lt;p&gt;Original &lt;strong&gt;edited/, 'a re-render keeps what was typed');
  // Keep editing is the default when no dialog can be shown
  assert.equal(await app.confirmDiscard(), false);
  const saved = await pane.save();
  assert.equal(saved.lore, '<p>Original <strong>edited</strong></p>'); assert.equal(pane.dirty, false);
  // events: toolbar clicks and typed keys count, arrow keys and plain clicks do not
  assert.equal(editorEdit({type: 'click', target: {closest: () => ({})}}), true);
  assert.equal(editorEdit({type: 'click', target: {closest: () => null}}), false);
  assert.equal(editorEdit({type: 'keyup', key: 'a'}), true); assert.equal(editorEdit({type: 'keyup', key: 'ArrowLeft'}), false); assert.equal(editorEdit({type: 'paste'}), true);
}));

test('focus inside the editor is restored on the editor element after a re-render', () => {
  const host = {getAttribute: n => (n === 'id' ? 'agl-thing-lore' : null), tagName: 'PROSE-MIRROR'};
  const inner = {getAttribute: () => null, tagName: 'DIV', closest: sel => (sel === 'prose-mirror' ? host : null)};
  assert.equal(focusSelector(inner), '#agl-thing-lore');
  assert.equal(focusSelector({getAttribute: () => null, tagName: 'DIV', closest: () => null}), null);
  const src = fs.readFileSync(new URL('../scripts/things-ui.mjs', import.meta.url), 'utf8');
  assert.match(src, /this\.app\.render\(\)/, 'redraws go through the window render, which keeps scroll and focus');
});

// ---------- 2. no duplicate Things ----------
test('API: an item that is already a Thing is refused with the reason and the existing id; linking it on save is refused too', async () => {
  const {api} = await world();
  const first = await api.things.addFromItem(SWORD.uuid);
  let err;
  try { await api.things.addFromItem(SWORD.uuid); } catch (e) { err = e; }
  assert.equal(err.message, 'That item is already in the Codex as "[TEST] Ember Blade". Open that Thing to edit it.');
  assert.equal(err.existingId, first.id); assert.deepEqual(err.existing, {id: first.id, name: '[TEST] Ember Blade'}); assert.equal(err.code, 'duplicate-item');
  assert.deepEqual(api.things.existingForItem(SWORD.uuid), {id: first.id, name: '[TEST] Ember Blade'}); assert.equal(api.things.existingForItem(LAMP.uuid), null);
  const card = await api.things.save({name: '[TEST] Lore card'});
  await assert.rejects(() => api.things.save({id: card.id, name: 'x', itemUuid: SWORD.uuid}), /already in the Codex as "\[TEST\] Ember Blade"/);
  await api.things.save({id: first.id, name: '[TEST] Ember Blade (renamed)', itemUuid: SWORD.uuid});   // its own item is fine
  assert.equal(api.things.list().length, 2);
});

test('window: Add Thing…, drop and the picker all explain the refusal, select and scroll to the existing Thing, and keep the other scroll positions', async () => {
  const {api} = await world();
  const log = noticeLog();
  globalThis.Item = {implementation: {fromDropData: async d => (d.uuid === SWORD.uuid ? SWORD : null)}};
  const existing = await api.things.addFromItem(SWORD.uuid);
  await api.things.save({name: '[TEST] Other'});
  let scrolled = 0, renders = 0;
  const row = {scrollIntoView: o => { scrolled++; assert.equal(o.block, 'nearest'); }};
  const app = fakeApp({element: {querySelector: sel => (sel === '.agl-list [aria-current="true"]' ? row : null)}, render: async () => { renders++; }});
  const pane = new ThingsPane(app, h);
  pane.query = 'zzz'; pane.stateFilter = 'revealed';
  const msg = 'That item is already in the Codex as "[TEST] Ember Blade". Open that Thing to edit it.';
  await pane.onDrop('add', {type: 'Item', uuid: SWORD.uuid});                 // drag and drop
  assert.deepEqual(log.at(-1), ['warn', msg]); assert.equal(pane.selectedId, existing.id); assert.equal(scrolled, 1); assert.equal(renders, 1);
  assert.equal(pane.query, '', 'a search that hides the answer is cleared'); assert.equal(api.things.list().length, 2);
  pane.select(null); scrolled = 0;
  pane.pickItem = async () => ({uuid: SWORD.uuid});                           // Add Thing… picker
  await pane.addDialog();
  assert.deepEqual(log.at(-1), ['warn', msg]); assert.equal(pane.selectedId, existing.id); assert.equal(scrolled, 1);
  pane.select(null);
  pane.startNew(); globalThis.fromUuid = async () => SWORD;                   // the Item card's drop/choose on a lore-only draft
  await pane.linkDraft(SWORD.uuid);
  assert.deepEqual(log.at(-1), ['warn', msg]); assert.equal(pane.draft.itemUuid, '');
  delete globalThis.Item; delete globalThis.fromUuid;
});

test('item sheet "Add to Codex": a refusal shows the reason and opens the existing Thing; a new item is added with the usual message', async () => {
  const {api} = await world();
  const log = noticeLog();
  const opened = [];
  const first = await addItemWithNotice(api.things, SWORD.uuid, {notify: globalThis.ui.notifications, open: id => opened.push(id)});
  assert.ok(first.added); assert.match(log.at(-1)[1], /^Added \[TEST\] Ember Blade to the Codex/);
  const again = await addItemWithNotice(api.things, SWORD.uuid, {notify: globalThis.ui.notifications, open: id => opened.push(id)});
  assert.equal(again.existing.id, first.added.id); assert.deepEqual(opened, [first.added.id]);
  assert.deepEqual(log.at(-1), ['warn', 'That item is already in the Codex as "[TEST] Ember Blade". Open that Thing to edit it.']);
  await assert.rejects(() => addItemWithNotice(api.things, 'Item.gone', {notify: globalThis.ui.notifications}), /no longer exists/);
  const main = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /addItemWithNotice\(api\.things, doc\.uuid/);
});

test('Duplicate thing… copies the lore and choices but not the item link, so the item stays in the Codex once; imports skip an item already present', async () => {
  const {api} = await world();
  const t = await api.things.addFromItem(SWORD.uuid, {lore: '<p>Lore</p>', group: '[TEST] Weapons'});
  const copy = await api.things.duplicate(t.id);
  assert.equal(copy.itemUuid, ''); assert.equal(copy.lore, '<p>Lore</p>'); assert.equal(copy.group, '[TEST] Weapons'); assert.equal(copy.state, 'hidden'); assert.equal(copy.name, '[TEST] Ember Blade (copy)');
  assert.equal(api.things.list().filter(x => x.itemUuid === SWORD.uuid).length, 1);
  const res = importThings([{id: 'THING-TESTDUP1', name: 'Again', itemUuid: SWORD.uuid}, {id: 'THING-TESTDUP2', name: 'Fresh', itemUuid: 'Item.new'}], api.things.list());
  assert.equal(res.created.length, 1); assert.match(res.skipped[0].reason, /already in the Codex as "\[TEST\] Ember Blade"/);
  const pane = new ThingsPane(fakeApp(), h); pane.select(t.id);
  assert.match(pane.editorHtml(), /without the item link/);
  // an older Duplicate that shares an item can still be saved
  await writeThings([...api.things.list().filter(x => x.id === t.id), {...normalizeThing(copy), itemUuid: SWORD.uuid}]);
  const legacy = api.things.list().find(x => x.id === copy.id);
  assert.equal((await api.things.save({id: legacy.id, name: 'Renamed', itemUuid: SWORD.uuid})).name, 'Renamed');
});

// ---------- 3. Things switch ----------
test('Players can see Things off: mine() and list() reject for a player, the API says why, the GM is unaffected, and Places still work', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Coin', lore: 'Shiny'});
  await api.things.setState(t.id, 'revealed');
  as(game, player);
  assert.equal(api.things.mine().length, 1); assert.equal(api.things.playersCanSee(), true);
  thingsOn = false;
  assert.equal(api.things.playersCanSee(), false);
  for (const call of [() => api.things.mine(), () => api.things.list(), () => api.things.get('x'), () => api.things.canOpenItem('x'), () => api.things.openItem('x')])
    await assert.rejects(Promise.resolve().then(call), /Things are hidden from players\. Ask your GM to enable Players can see Things/);
  assert.equal(typeof api.listLocations, 'function'); assert.doesNotThrow(() => api.listLocations());
  as(game, gm);
  assert.equal(api.things.playersCanSee(), true); assert.equal(api.things.list().length, 1); assert.equal(api.things.mine().length, 1);
  access = false; thingsOn = true; as(game, player);
  assert.equal(api.things.playersCanSee(), false); assert.throws(() => api.things.mine(), /hidden from players/);
  access = true; as(game, gm); await api.things.setState(t.id, 'hidden');
});

test('Players can see Things off: the player tab keeps its place and shows an explanation, not the cards or the search', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Coin', lore: 'Shiny'});
  await api.things.setState(t.id, 'revealed');
  const app = new LocationsApp(); app.element = null; app.tab = 'things';
  as(game, player);
  assert.match(await app._renderHTML(), /\[TEST\] Coin/);
  thingsOn = false;
  const html = await app._renderHTML();
  assert.deepEqual([...html.matchAll(/role="tab" data-tab="(\w+)"/g)].map(m => m[1]), ['locations', 'people', 'things']);
  assert.match(html, /Things are turned off/); assert.match(html, /Players can see Things in GM Setup/);
  assert.doesNotMatch(html, /\[TEST\] Coin|agl-things-search|Shiny/);
  as(game, gm); thingsOn = true;
});

test('GM Setup has the Things switch (independent of Player Access and Travel) and the default label; Test players count as on; the setting defaults on', async () => {
  const {game} = await world();
  const app = new LocationsApp(); app.element = null; app.tab = 'setup';
  const html = await app._renderHTML();
  assert.match(html, /id="agl-set-things"/); assert.match(html, /Players can see Things/); assert.match(html, /id="agl-set-thing-label"/);
  assert.ok(html.indexOf('agl-set-access') < html.indexOf('agl-set-things') && html.indexOf('agl-set-things') < html.indexOf('agl-set-travel'));
  const main = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /'thingsForPlayers', \{[^}]*type: Boolean, default: true/);
  assert.match(main, /const thingsFor = \(user = game\.user\) => thingsEnabled\(\) \|\| isTestPlayer\(user, game\)/);
  assert.match(main, /thingsForPlayers: \(\) => thingsFor\(\)/);
  assert.match(fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8'), /game\.settings\.set\(MODULE_ID, 'thingsForPlayers', thingsOn\)/);
  // ag-test-players/1: a listed Test player counts as on
  game.modules = {get: id => id === 'ashen-gate-manager' ? {active: true} : null}; game.settings = {settings: new Map([['ashen-gate-manager.testPlayers', {}]]), get: () => ['p2']};
  game.users = {get: id => ({id, isGM: false})};
  assert.equal(isTestPlayer({id: 'p2', isGM: false}, game), true); assert.equal(isTestPlayer({id: 'p3', isGM: false}, game), false);
});

// ---------- 4. Unidentified ----------
test('Unidentified: players get a snapshot with only the label and teaser; no name, image, group, lore, item or uuid reaches them anywhere', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Ember Blade', img: 'icons/svg/sword.svg', group: '[TEST] Weapons', lore: 'Secret lore', itemUuid: SWORD.uuid,
    unidentifiedLabel: 'A wrapped bundle', teaser: 'Something long and narrow.'});
  assert.deepEqual(THING_STATES, ['hidden', 'unidentified', 'revealed']);
  await api.things.setState(t.id, 'unidentified');
  as(game, player);
  const mine = api.things.mine();
  assert.deepEqual(mine, [{key: t.key, unidentified: true, name: 'A wrapped bundle', teaser: 'Something long and narrow.'}]);
  const raw = JSON.stringify(mine) + JSON.stringify([...game.journal].flatMap(j => j.pages).filter(p => p.getFlag(MODULE_ID, 'view')).map(p => [p.name, p.text.content, p.getFlag(MODULE_ID, 'view')]));
  assert.doesNotMatch(raw, /Ember|Blade|Secret lore|Weapons|sword|fighter1|Item\./);
  assert.match(raw, /A wrapped bundle/);
  assert.equal(api.things.canOpenItem(t.key), false);
  await assert.rejects(() => api.things.openItem(t.key), /can't open/);
  // the card
  const pane = new ThingsPane(fakeApp(), h);
  const html = pane.playerHtml();
  assert.match(html, /A wrapped bundle/); assert.match(html, /Something long and narrow/); assert.match(html, /mystery-man/);
  assert.doesNotMatch(html, /Ember|Secret lore|Weapons|Open Item/);
  // a hand-made page flag cannot add fields
  assert.deepEqual(cleanView({key: t.key, unidentified: true, name: 'Label', teaser: '', img: 'x.png', lore: 'L', itemUuid: 'Item.a'}), {key: t.key, unidentified: true, name: 'Label'});
});

test('Unidentified: an empty label falls back to the world default (and re-labels when it changes); audience and Hidden still decide who gets it', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Signet', lore: 'Real lore'});
  await api.things.setState(t.id, 'unidentified');
  as(game, player);
  assert.equal(api.things.mine()[0].name, 'Unknown thing'); assert.equal('teaser' in api.things.mine()[0], false);
  as(game, gm); settings.unidentifiedThingLabel = 'Something odd'; await writeThings(readThings());
  as(game, player); assert.equal(api.things.mine()[0].name, 'Something odd');
  as(game, gm); await api.things.setAudience(t.id, {mode: 'selected', userIds: ['p1']});
  const seen = () => [player, p2, p3].map(u => { as(game, u); return api.things.mine().length; });
  assert.deepEqual(seen(), [1, 0, 0], 'per-player ownership is enforced by the page, as for a revealed Thing');
  as(game, gm); await api.things.setState(t.id, 'hidden');
  assert.deepEqual(seen(), [0, 0, 0]);
  as(game, gm);
  // switching Unidentified -> Revealed publishes the real card; Revealed -> Unidentified withdraws it
  await api.things.setAudience(t.id, {mode: 'everyone'});
  await api.things.setState(t.id, 'revealed'); as(game, p2);
  assert.equal(api.things.mine()[0].name, '[TEST] Signet'); assert.equal(api.things.mine()[0].lore, '<p>Real lore</p>');
  as(game, gm); await api.things.setState(t.id, 'unidentified'); as(game, p2);
  assert.doesNotMatch(JSON.stringify(api.things.mine()), /Signet|Real lore/);
});

test('Unidentified edits stay private until Publish; the editor shows the three states, the label fields and the world default', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Signet', unidentifiedLabel: 'A ring', teaser: 'Shiny'});
  await api.things.setState(t.id, 'unidentified');
  assert.equal(api.things.get(t.id).unpublished, false);
  await api.things.save({id: t.id, name: '[TEST] Signet', unidentifiedLabel: 'A gold ring', teaser: 'Shiny'});
  assert.equal(api.things.get(t.id).unpublished, true);
  as(game, player); assert.equal(api.things.mine()[0].name, 'A ring');
  as(game, gm); await api.things.publish(t.id); as(game, player); assert.equal(api.things.mine()[0].name, 'A gold ring');
  as(game, gm);
  const pane = new ThingsPane(fakeApp(), h); pane.select(t.id);
  const html = pane.editorHtml();
  assert.deepEqual([...html.matchAll(/data-action="thing-state" data-state="(\w+)"/g)].map(m => m[1]), ['hidden', 'unidentified', 'revealed']);
  assert.match(html, /id="agl-thing-unid"[^>]*placeholder="Unknown thing \(world default\)"/); assert.match(html, /id="agl-thing-teaser"/);
  assert.match(html, /Players see only the label and the teaser, never the name/);
});

// ---------- 5. per-field visibility ----------
test('what they see: a part that is off is absent from the published snapshot and the player view, not blanked', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Ember Blade', img: 'icons/svg/sword.svg', group: '[TEST] Weapons', lore: 'Lore text', itemUuid: SWORD.uuid, showLink: true,
    show: {img: false, group: false, lore: false, itemDescription: false}});
  await api.things.setState(t.id, 'revealed');
  const {at: pubAt, ...pubRest} = api.things.get(t.id).published;
  assert.ok(pubAt > 0); assert.deepEqual(pubRest, {name: '[TEST] Ember Blade', itemUuid: SWORD.uuid});
  as(game, player);
  const {at: viewAt, ...viewRest} = api.things.mine()[0];
  assert.ok(viewAt > 0); assert.deepEqual(viewRest, {key: t.key, name: '[TEST] Ember Blade', itemUuid: SWORD.uuid});
  const page = [...game.journal].find(j => j.getFlag(MODULE_ID, 'role') === 'things-view').pages[0];
  assert.doesNotMatch(page.text.content + page.getFlag(MODULE_ID, 'view'), /Lore text|sword\.svg|Weapons/);
  const html = new ThingsPane(fakeApp(), h).playerHtml();
  assert.doesNotMatch(html, /<img|Lore text|Nothing is written about this yet/);
  // Open Item off removes the link key; the others come back when switched on and published
  as(game, gm);
  await api.things.save({id: t.id, name: '[TEST] Ember Blade', img: 'icons/svg/sword.svg', group: '[TEST] Weapons', lore: 'Lore text', itemUuid: SWORD.uuid, showLink: false,
    show: {img: true, group: true, lore: true, itemDescription: false}});
  assert.equal(api.things.get(t.id).unpublished, true);
  await api.things.publish(t.id); as(game, player);
  assert.deepEqual(Object.keys(api.things.mine()[0]).sort(), ['at', 'group', 'img', 'key', 'lore', 'name', 'sortKey']);
});

test('what they see: the item description is read from the item when published (secrets left out), needs a link, and a toggle counts as an unpublished change', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Ember Blade', lore: 'Mine', itemUuid: SWORD.uuid, show: {itemDescription: true}});
  await api.things.setState(t.id, 'revealed');
  as(game, player);
  const v = api.things.mine()[0];
  assert.equal(v.itemDescription, '<p>A blade that glows.</p>'); assert.doesNotMatch(JSON.stringify(v), /cursed/);
  assert.match(new ThingsPane(fakeApp(), h).cardHtml(v), /About the item[\s\S]*A blade that glows/);
  as(game, gm);
  await api.things.save({id: t.id, name: '[TEST] Ember Blade', lore: 'Mine', itemUuid: SWORD.uuid, show: {itemDescription: false}});
  assert.equal(api.things.get(t.id).unpublished, true);
  await api.things.publish(t.id); as(game, player); assert.equal('itemDescription' in api.things.mine()[0], false);
  as(game, gm);
  const card = await api.things.save({name: '[TEST] Plain card', show: {itemDescription: true}});
  await api.things.setState(card.id, 'revealed'); as(game, player);
  assert.equal(api.things.mine().find(x => x.name === '[TEST] Plain card').itemDescription, undefined, 'no item, no description');
  as(game, gm);
  const pane = new ThingsPane(fakeApp(), h); pane.select(t.id);
  const html = pane.editorHtml();
  for (const f of ['show.img', 'show.group', 'show.lore', 'show.itemDescription', 'showLink']) assert.match(html, new RegExp(`data-thing-bind="${f.replace('.', '\\.')}"`));
  assert.match(html, /What They See/); assert.doesNotMatch(html, /Let players open the item when Foundry allows it/);
  pane.select(card.id); assert.match(pane.editorHtml(), /data-thing-bind="show\.itemDescription"[^>]*disabled/);
});

test('per-player ownership still decides who gets a Revealed Thing, whatever the field switches say', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Signet', lore: 'Only the rogue.', show: {lore: true}});
  await api.things.setAudience(t.id, {mode: 'selected', userIds: ['p1', 'p3']});
  await api.things.setState(t.id, 'revealed');
  const seen = () => [player, p2, p3].map(u => { as(game, u); return api.things.mine().length; });
  assert.deepEqual(seen(), [1, 0, 1]);
  as(game, gm);
  const page = [...game.journal].find(j => j.getFlag(MODULE_ID, 'role') === 'things-view').pages[0];
  assert.equal(page.ownership.p2, 0); assert.equal(page.ownership.default, 0);
});

test('old data renders unchanged: a 0.52.0 record and its snapshot have the old behaviour with no migration', async () => {
  const {game, api} = await world();
  const old = {id: 'THING-OLDONE01', key: 'abcdefghijkl', name: '[TEST] Old Lantern', img: 'icons/svg/light.svg', group: '[TEST] Tools', lore: 'It never goes out.\n\nTruly.', itemUuid: '', showLink: true,
    state: 'revealed', audience: {mode: 'everyone', userIds: []}, published: {name: '[TEST] Old Lantern', img: 'icons/svg/light.svg', group: '[TEST] Tools', lore: '<p>It never goes out.</p><p>Truly.</p>', itemUuid: ''}};
  const rec = normalizeThing(old);
  assert.deepEqual(rec.show, {img: true, group: true, lore: true, itemDescription: false}); assert.equal(rec.state, 'revealed');
  assert.equal(hasUnpublishedChanges(old), false, 'no false "unpublished" flag for old data');
  assert.deepEqual(thingView(old), {key: 'abcdefghijkl', name: '[TEST] Old Lantern', img: 'icons/svg/light.svg', group: '[TEST] Tools', lore: '<p>It never goes out.</p><p>Truly.</p>'});
  await writeThings([old]);
  as(game, player);
  assert.equal(api.things.mine()[0].name, '[TEST] Old Lantern');
  const html = new ThingsPane(fakeApp(), h).playerHtml();
  assert.match(html, /It never goes out\./); assert.match(html, /icons\/svg\/light\.svg/);
  as(game, gm);
  assert.equal(api.things.list()[0].lore, 'It never goes out.\n\nTruly.', 'nothing was rewritten');
  const linked = {...old, id: 'THING-OLDTWO01', key: 'bcdefghijklm', itemUuid: SWORD.uuid, published: {...old.published, itemUuid: SWORD.uuid}};
  assert.equal(hasUnpublishedChanges(linked), false);
  assert.equal(thingView(linked).itemUuid, SWORD.uuid);
  const noLink = {...linked, showLink: false, published: {...old.published, itemUuid: ''}};
  assert.equal(hasUnpublishedChanges(noLink), false); assert.equal('itemUuid' in thingView(noLink), false);
});

// ---------- 6. export / import ----------
test('export carries the new optional keys under ag-codex-thing/1; older files import as before; new files restore the choices (Hidden, unpublished)', async () => {
  const {api} = await world();
  const t = await api.things.save({name: '[TEST] Signet', lore: 'L', unidentifiedLabel: 'A ring', teaser: 'Shiny', show: {img: false, group: true, lore: true, itemDescription: true}, itemUuid: LAMP.uuid, showLink: false});
  await api.things.setState(t.id, 'unidentified');
  const out = exportThings(api.things.list());
  assert.equal(out[0].schema, 'ag-codex-thing/1'); assert.equal(out[0].state, 'unidentified'); assert.deepEqual(out[0].show, {img: false, group: true, lore: true, itemDescription: true});
  assert.equal(out[0].unidentifiedLabel, 'A ring');
  const w2 = await world();
  const res = await w2.api.things.importThings(JSON.parse(JSON.stringify(out)));
  assert.deepEqual(res.created, [t.id]);
  const got = w2.api.things.get(t.id);
  assert.equal(got.state, 'hidden'); assert.equal(got.published, null); assert.equal(got.teaser, 'Shiny'); assert.equal(got.show.img, false); assert.equal(got.showLink, false);
  const w3 = await world();
  const old = {schema: 'ag-codex-thing/1', id: 'THING-OLDEXPRT', name: '[TEST] Old', img: '', group: '', lore: 'x', itemUuid: '', showLink: true, state: 'revealed'};
  await w3.api.things.importThings([old]);
  assert.deepEqual(w3.api.things.get('THING-OLDEXPRT').show, {img: true, group: true, lore: true, itemDescription: false});
  const doc = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(doc, /ag-codex-thing\/1/);
});

test('players are still refused every Things write in the API, new methods included', async () => {
  const {game, api} = await world();
  const t = await api.things.save({name: '[TEST] Coin'});
  as(game, player);
  await assert.rejects(Promise.resolve().then(() => api.things.setState(t.id, 'unidentified')), /Only the GM/);
  assert.throws(() => api.things.existingForItem(SWORD.uuid), /Only the GM/);
  assert.throws(() => api.openThing(t.id), /Only the GM/);
});

test('the window source: the module is 0.58.1 everywhere', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(m.version, MODULE_VERSION); assert.match(m.download, new RegExp(String.raw`ashen-gate-locations-v${MODULE_VERSION_RE}\/ashen-gate-locations\.zip$`));
  assert.match(fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8'), new RegExp(String.raw`const VERSION = '${MODULE_VERSION_RE}'`));
});

// ---------- 0.55.1: the editor tidying its HTML is not an edit ----------
const RICH = '<table><tbody><tr><td colspan="2">Cell</td></tr></tbody></table><p><span class="note">Span</span> and <a href="https://example.test/x">a link</a></p>';
const TIDIED = '<table><tbody><tr><td colspan="2"><p>Cell</p></td></tr></tbody></table><p><span class="note">Span</span> and <a href="https://example.test/x" target="_blank">a link</a></p>';
async function richPane(lore) {
  const {api} = await world();
  const t = await api.things.save({name: '[TEST] Rich', lore});
  await api.things.setState(t.id, 'revealed');
  const prompts = [];
  const app = fakeApp({saveFirst: async (...a) => { prompts.push(a); return true; }});
  const pane = new ThingsPane(app, h);
  pane.select(t.id);
  const el = {value: lore};
  app.element = {querySelector: sel => sel === 'prose-mirror[data-thing-lore]' ? el : null};
  pane.editorBase = el.value;            // what onRender reads before the editor has tidied anything
  return {pane, el, prompts, t};
}
test('0.55.1: an untouched record with rich HTML is not dirty, even after the editor tidies the HTML it was given', withEditor(async () => {
  const {pane, el} = await richPane(RICH);
  const before = pane.draft.lore;
  el.value = TIDIED;                      // <prose-mirror> normalises a moment after the render
  assert.equal(pane.dirty, false); assert.equal(pane.syncEditor(el), false);
  assert.equal(pane.draft.lore, before, 'the draft is not rewritten by the tidying');
  assert.doesNotMatch(pane.editorHtml(), /Unsaved changes/);
  el.value = TIDIED + '\n'; assert.equal(pane.dirty, false, 'a second tidy is still not an edit');
  const plain = await richPane('Plain text.\n\nSecond.');
  plain.el.value = '<p>Plain text.</p><p>Second.</p>';
  assert.equal(plain.pane.dirty, false, 'plain-text lore turned into paragraphs by the editor is not an edit either');
}));
test('0.55.1: a real edit after the editor settled is dirty, and nothing typed is lost', withEditor(async () => {
  const {pane, el} = await richPane(RICH);
  el.value = TIDIED; assert.equal(pane.dirty, false);
  pane.editorTouched = true;              // the editor listeners set this on typing, paste, drop or a toolbar button
  el.value = TIDIED + '<p>Typed</p>';
  assert.equal(pane.dirty, true); assert.equal(pane.draft.lore, TIDIED + '<p>Typed</p>');
  assert.match(pane.editorHtml(), /Unsaved changes/);
  el.value = TIDIED; assert.equal(pane.dirty, true, 'undoing to the settled HTML after an edit still counts: the draft already changed and only Save or Cancel clears it');
  pane.select(pane.selectedId);           // selecting again starts clean and untouched
  assert.equal(pane.editorTouched, false); assert.equal(pane.dirty, false);
}));
test('0.55.1: the editor listeners count typing, paste, drop and toolbar buttons, not leaving the editor', () => {
  const src = fs.readFileSync(new URL('../scripts/things-ui.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(type !== 'focusout'\) this\.editorTouched = true/);
  assert.match(src, /this\.editorTouched = false;\s*\n\s*try \{ this\.editorBase/, 'every render re-reads the baseline and starts untouched');
});
test('0.55.1: Show to Players on an untouched record with rich lore does not ask to save first', withEditor(async () => {
  noticeLog();
  const {pane, el, prompts} = await richPane(RICH);
  const shown = []; pane.showThings = async ids => { shown.push(ids); };
  el.value = TIDIED;                      // tidied before the click
  await pane.showToPlayers();
  assert.deepEqual(prompts, [['show it', false, 'thing']], 'saveFirst is called with dirty = false, so it does not prompt');
  assert.equal(shown.length, 1);
  // a real edit still asks
  prompts.length = 0; pane.editorTouched = true; el.value = TIDIED + '<p>Typed</p>';
  await pane.showToPlayers();
  assert.deepEqual(prompts, [['show it', true, 'thing']]);
}));
