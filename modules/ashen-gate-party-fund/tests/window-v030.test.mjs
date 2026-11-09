// 0.3.0 The window: Purse / Items / History tabs, the merged History (newest first, Show filter, paging, what each user may read), GM Setup saving the stash
// and purse switches, and the render rules from the UI guidelines: scroll position and focus survive a re-render, unsaved GM Setup edits are guarded.
// Mocked Foundry globals and a small fake DOM: proves the logic and the markup, not the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';
import {buildWorld, gm, alice} from './helpers/world.mjs';

const w = buildWorld();
await import('../scripts/main.mjs');
const api = w.boot();
const {as, stash} = w;
const set = (k, v) => game.settings.set(ID, k, v);
await set('playerAccessEnabled', true); await set('fundEnabled', true); await api.stash.setEnabled(true);
stash.items.add({id: 'dagger', name: '[TEST] Dagger', type: 'weapon', img: 'd.webp', system: {quantity: 1, weight: {value: 1, units: 'lb'}, price: {value: 2, denomination: 'gp'}}});
stash.items.add({id: 'rope', name: '[TEST] Rope', type: 'loot', img: 'r.webp', system: {quantity: 4}});
const render = async (user, tab, setup = () => {}) => as(user, async () => { const app = await api.open(); app.tab = tab; setup(app); return {app, html: await app._renderHTML()}; });
const order = html => [...html.matchAll(/ag-row__title">([^<]*)</g)].map(m => m[1]);

test('Items: the GM gets the stash line and Create/On badge; both see the same table with Take and Delete…; the drop zone and search are there', async () => {
  const g = (await render(gm, 'items')).html;
  assert.match(g, /<div class="ag-toolbar agpf-stash-bar"><span class="agpf-stash-bar__name"><strong>Party<\/strong> · 2 items<\/span><span class="ag-badge ag-badge--ok">[\s\S]*Stash on for players<\/span>[\s\S]*Change in GM Setup/);
  for (const s of ['id="agpf-stash-search"', 'Take into', 'Add to stash…', 'Drop items anywhere on this tab', 'Weapon · 1', 'Loot · 1', 'data-action="stash-delete"', 'draggable="true"']) assert.ok(g.includes(s), s);
  const p = (await render(alice, 'items')).html;
  assert.doesNotMatch(p, /agpf-stash-bar|Change in GM Setup/); assert.match(p, /data-action="stash-take"[^>]*aria-label="Take \[TEST\] Dagger"/);
  assert.match(p, /Use Add to stash…, or drag an item from your character sheet onto this tab/);
});

test('History merges the coin log and the item history, newest first; Show narrows it; paging; a player sees only what each source lets them', async () => {
  await set('fundLog', [{id: 'c1', kind: 'purse-deposit', approval: 'not-required', moved: true, userName: 'Alice', actorName: '[TEST] Wren', coin: 'gp', amount: 3, realTime: 1000},
    {id: 'c2', kind: 'purse-adjust', approval: 'gm', moved: true, userName: 'GM', op: 'add', coin: 'gp', amount: 1, purseBefore: 3, purseAfter: 4, realTime: 3000}]);
  await set('stashHistory', [{id: 's1', kind: 'deposit', approval: 'not-required', moved: true, userName: 'Alice', actorName: '[TEST] Wren', itemName: '[TEST] Rope', quantity: 1, realTime: 2000},
    {id: 's2', kind: 'gold-award', approval: 'gm', moved: true, userName: 'GM', mode: 'each', amount: 5, share: 5, coin: 'gp', public: true, recipients: [{actorId: 'pcA', actorName: '[TEST] Wren', before: 1, added: 5, after: 6}], undo: [], realTime: 4000},
    {id: 's3', kind: 'delete', approval: 'gm', moved: true, userName: 'GM', itemName: '[TEST] Oil', quantity: 1, realTime: 500}]);
  const all = (await render(gm, 'history')).html;
  const rows = order(all);
  assert.match(rows[0], /GM awarded 5 gp each/); assert.match(rows[1], /GM changed|GM added|GM.*purse/i); assert.match(rows[2], /put \[TEST\] Rope in the stash/); assert.match(rows[3], /Alice/); assert.match(rows[4], /deleted \[TEST\] Oil/);
  assert.match(all, /5 entries, newest first/); assert.match(all, /role="radio" data-history-filter="all" aria-checked="true"/);
  const coins = await render(gm, 'history', app => { app.historyFilter = 'coins'; });
  assert.equal(order(coins.html).length, 3, 'two coin entries and the gold award'); assert.doesNotMatch(coins.html, /put \[TEST\] Rope/); assert.match(coins.html, /data-action="fund-log-clear"/); assert.doesNotMatch(coins.html, /data-action="stash-history-clear"/);
  const items = await render(gm, 'history', app => { app.historyFilter = 'items'; });
  assert.equal(order(items.html).length, 2); assert.match(items.html, /data-action="stash-history-clear"/); assert.doesNotMatch(items.html, /data-action="fund-log-clear"/);
  // a player with the purse off sees only the item history, with no Show filter (one source)
  await set('fundEnabled', false);
  const p = (await render(alice, 'history')).html;
  assert.doesNotMatch(p, /data-history-filter/); assert.match(p, /put \[TEST\] Rope in the stash/); assert.ok(order(p).length > 0 && order(p).every(t => /stash|gp each/.test(t)), 'item entries and the public gold award only');
  await set('fundEnabled', true);
  // paging: 60 entries show 50, Show more adds 50
  await set('fundLog', Array.from({length: 60}, (_, i) => ({id: `m${i}`, kind: 'purse-adjust', approval: 'gm', moved: true, userName: 'GM', op: 'add', coin: 'gp', amount: 1, purseBefore: i, purseAfter: i + 1, realTime: 10000 + i})));
  const paged = await render(gm, 'history', app => { app.historyFilter = 'all'; app.historyShown = 50; });
  assert.equal(order(paged.html).length, 50); assert.match(paged.html, /Show more \(13 older\)/);
  paged.app.historyShown += 50; assert.equal(order(await paged.app._renderHTML()).length, 63);
});

test('GM Setup lists Purse, Stash and Coins; Save Changes writes each (the stash switch also sets the Actor\'s permission); Cancel and the unsaved guard work', async () => {
  const { html, app } = await render(gm, 'setup');
  for (const id of ['agpf-access', 'agpf-fund-enabled', 'agpf-purse-vote', 'agpf-exchange-fee', 'agpf-stash-enabled', 'agpf-stash-vote', 'agpf-electrum']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /<h3>Purse<\/h3>[\s\S]*<h3>Stash<\/h3>[\s\S]*<h3>Coins<\/h3>/); assert.doesNotMatch(html, /Utilities → GM Setup|Follows Ashen Gate/);
  const boxes = {'#agpf-access': {checked: true}, '#agpf-fund-enabled': {checked: true}, '#agpf-purse-vote': {checked: false}, '#agpf-stash-enabled': {checked: false}, '#agpf-stash-vote': {checked: false}, '#agpf-electrum': {checked: true, disabled: false}, '#agpf-exchange-fee': {value: '4'}};
  const root = {querySelector: sel => boxes[sel] ?? null, querySelectorAll: () => []};
  await app.handle('save-access', {disabled: false, dataset: {}}, root);
  assert.deepEqual([game.settings.get(ID, 'stashEnabled'), game.settings.get(ID, 'stashVoteRequired'), game.settings.get(ID, 'purseVoteRequired'), game.settings.get(ID, 'electrumEnabled'), game.settings.get(ID, 'exchangeFeePercent')], [false, false, 'off', true, 4]);
  assert.equal(stash.ownership.default, 0, 'Observer is taken away with the switch');
  assert.equal(app.setupStatus, 'Saved');
  boxes['#agpf-exchange-fee'].value = '99';
  await assert.rejects(app.handle('save-access', {disabled: false, dataset: {}}, root), /0 to 50/); assert.equal(game.settings.get(ID, 'exchangeFeePercent'), 4, 'nothing saved on a bad fee');
  // guarded tab switch
  app.setupGuard.markDirty(); assert.equal(app.setupStatus, 'Unsaved changes');
  foundry.applications.api.DialogV2 = {wait: async o => o.buttons.find(b => b.action === 'cancel').callback()};
  try { await app.selectTab('purse'); assert.equal(app.tab, 'setup', 'Keep editing stays'); } finally { delete foundry.applications.api.DialogV2; }
  await set('playerAccessEnabled', true); await api.stash.setEnabled(true); await set('fundEnabled', true); await set('electrumEnabled', false);
});

// ---- A small fake DOM for the re-render rules ----
const fakeContent = ({scroll = 0, focusId = ''} = {}) => {
  const els = new Map(); const mk = id => { const e = {id, focused: false, disabled: false, focus() { this.focused = true; }, addEventListener() {}, getAttribute: () => null, attributes: []}; els.set(id, e); return e; };
  let main = {scrollTop: scroll};
  const content = {
    contains: el => el && el.id === focusId,
    get innerHTML() { return ''; }, set innerHTML(html) { main = {scrollTop: 0}; for (const id of ['agpf-stash-search', 'agpf-purse-amount']) if (html.includes(`id="${id}"`)) mk(id); },
    querySelector(sel) { if (sel === '.agpf-main') return main; if (sel.startsWith('#')) return els.get(sel.slice(1)) ?? null; return null; },
    querySelectorAll: () => []
  };
  return {content, els, get main() { return main; }};
};
test('a re-render keeps the scroll position and puts focus back on the same control (Items search, Purse amount)', async () => {
  const { app } = await render(gm, 'items');
  const html = await app._renderHTML();
  const f = fakeContent({scroll: 240, focusId: 'agpf-stash-search'});
  globalThis.document = {activeElement: {id: 'agpf-stash-search', getAttribute: () => null, attributes: [], tagName: 'INPUT'}};
  try { app._replaceHTML(html, f.content); } finally { delete globalThis.document; }
  assert.equal(f.main.scrollTop, 240, 'scroll position restored'); assert.equal(f.els.get('agpf-stash-search').focused, true, 'focus restored');
  // no active control: scroll still restored, nothing focused
  const f2 = fakeContent({scroll: 90}); app._replaceHTML(html, f2.content); assert.equal(f2.main.scrollTop, 90);
  // a scroll position of 0 is left alone
  const f3 = fakeContent({scroll: 0}); app._replaceHTML(html, f3.content); assert.equal(f3.main.scrollTop, 0);
});

test('the search box re-renders in place and puts the caret back; Take and Delete… give focus back to the nearest Take or Add to stash…', async () => {
  const { app } = await render(gm, 'items');
  const src = (await import('node:fs')).readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(src, /setSelectionRange\?\.\(at, at\)/); assert.match(src, /takeFocusKeys\(b, focusKey\)/);
  const { takeFocusKeys } = await import('../scripts/stash.mjs');
  const mkBtn = (id, near) => ({dataset: {action: 'stash-take', item: id}, attributes: [{name: 'data-action', value: 'stash-take'}, {name: 'data-item', value: id}], tagName: 'BUTTON', id: '', getAttribute: () => null, closest: () => ({nextElementSibling: near ? {querySelector: () => near} : null, previousElementSibling: null})});
  const next = mkBtn('rope'), me = mkBtn('dagger', next);
  const keys = takeFocusKeys(me, el => `${el.dataset.item}`);
  assert.deepEqual(keys, ['dagger', 'rope', 'button[data-action="stash-add"]', '#agpf-stash-search']);
  assert.ok(app);
});
