// 0.1.0 What Shops saved inside Ashen Gate | Utilities is read safely and copied once, under Merchants' own id: settings, shop and service
// records with their logs, merchant lists and retired ids. The Utilities data is never changed, running again adds nothing and
// overwrites nothing, a player cannot run it, and Merchants waits while Utilities 0.48.x still runs the shops.
// Mocked Foundry globals: proves the logic, not the live world.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID, LEGACY_ID} from '../scripts/core.mjs';
import {planSettings, readLegacyPages, planRecords, importSummary, SETTING_PAIRS} from '../scripts/legacy-core.mjs';

const shop = (id, extra = {}) => ({id, name: id, schema: 'ag-utilities-shop/1', kind: 'shop', merchant: {name: 'M', img: ''}, lines: [], ...extra});
const page = (flags, name = 'p') => ({name, flags: {[LEGACY_ID]: flags}});

// ---- Pure rules ----
test('settings: a Utilities value is carried over only when it was saved and Merchants has none of its own', () => {
  const legacy = k => ({playerAccessEnabled: {found: true, value: true}, shopsEnabled: {found: true, value: true}, shopPurseVote: {found: false}, electrumEnabled: {found: true, value: null}})[k] ?? {found: false};
  const own = k => (k === 'shopsEnabled' ? {found: true, value: false} : {found: false});
  assert.deepEqual(planSettings({legacy, own}), [{key: 'playerAccessEnabled', value: true}], 'shopsEnabled is Merchants\' own now; null and unsaved values are not copied');
  assert.deepEqual(SETTING_PAIRS.map(([from]) => from).sort(), ['electrumEnabled', 'playerAccessEnabled', 'shopPurseVote', 'shopsEnabled']);
  assert.deepEqual(planSettings({legacy: () => ({found: false}), own: () => ({found: false})}), []);
});
test('records: shops, services, lists and retired ids are matched by permanent id; what Merchants has is left alone', () => {
  const legacy = readLegacyPages([page({shop: shop('SHOP-A'), log: [{id: 'l1'}]}), page({shop: shop('SHOP-B')}), page({service: {id: 'SVC-BANK', kind: 'service'}, log: [{id: 'b1'}]}),
    page({meta: {retiredIds: ['SHOP-OLD', 'SHOP-OLDER'], lists: [{id: 'MLIST-1', name: 'One'}, {id: 'MLIST-2', name: 'Two'}]}}), page({shop: {name: 'no id'}}), page({}), {name: 'x', flags: {}}]);
  assert.deepEqual([legacy.shops.map(x => x.record.id), legacy.services.map(x => x.record.id)], [['SHOP-A', 'SHOP-B'], ['SVC-BANK']]);
  assert.deepEqual(legacy.shops[0].log, [{id: 'l1'}]);
  const own = {shops: [{record: shop('SHOP-A')}], services: [], meta: {retiredIds: ['SHOP-OLD'], lists: [{id: 'MLIST-1'}]}};
  const plan = planRecords({legacy, own});
  assert.deepEqual([plan.shops.map(x => x.record.id), plan.services.map(x => x.record.id), plan.meta.retiredIds, plan.meta.lists.map(l => l.id)], [['SHOP-B'], ['SVC-BANK'], ['SHOP-OLDER'], ['MLIST-2']]);
  assert.deepEqual(plan.skipped, {shops: 1, services: 0, lists: 1});
  assert.equal(importSummary(plan, [{key: 'a', value: 1}]), '1 shop, 1 service, 1 merchant list, 1 setting');
  const done = planRecords({legacy, own: {shops: legacy.shops, services: legacy.services, meta: legacy.meta}});
  assert.equal(done.nothing, true, 'nothing is missing once everything is here');
  assert.deepEqual(planRecords({legacy: readLegacyPages([]), own}).nothing, true);
});

// ---- The Foundry side ----
const gm = {id: 'gm', isGM: true, active: true}, alice = {id: 'alice', isGM: false, active: true};
const journals = [], world = new Map(), settings = new Map();
let pageN = 0, jN = 0;
const mkPage = (d, j) => { const p = {id: `pg${++pageN}`, parent: j, ...structuredClone(d), testUserPermission: () => true}; p.update = async (u) => { Object.assign(p, structuredClone(u)); }; p.delete = async () => { j.pages.splice(j.pages.indexOf(p), 1); }; return p; };
globalThis.JournalEntry = {create: async d => { const j = {id: `j${++jN}`, ...structuredClone(d), pages: [], createEmbeddedDocuments: async (t, list) => { for (const p of list) j.pages.push(mkPage(p, j)); }}; journals.push(j); return j; }};
globalThis.foundry = {utils: {randomID: () => 'r'.repeat(16)}, applications: {api: {ApplicationV2: class {}}}};
globalThis.CONST = {DOCUMENT_OWNERSHIP_LEVELS: {NONE: 0, OBSERVER: 2}};
// Saved world settings, as Foundry's storage holds them (a JSON string in _source.value); `registered` are what modules registered.
const stored = new Map(); const registered = new Map(); const modules = new Map();
globalThis.game = {user: gm, users: [gm, alice], journal: journals, actors: [], modules, folders: new Map(), time: {worldTime: 0}, i18n: {localize: x => x},
  settings: {settings: {has: k => registered.has(k)}, storage: {get: () => ({getSetting: key => stored.has(key) ? {key, _source: {value: JSON.stringify(stored.get(key))}} : undefined})},
    register: (ns, k, o) => registered.set(`${ns}.${k}`, o), get: (ns, k) => settings.has(`${ns}.${k}`) ? settings.get(`${ns}.${k}`) : registered.get(`${ns}.${k}`)?.default, set: async (ns, k, v) => { settings.set(`${ns}.${k}`, v); stored.set(`${ns}.${k}`, v); }}};
globalThis.Folder = {create: async () => { throw Error('no folders here'); }};
const imp = await import('../scripts/legacy-import.mjs');
const shops = await import('../scripts/shops.mjs');
for (const k of ['playerAccessEnabled', 'shopsEnabled', 'shopPurseVote', 'electrumEnabled', 'legacyImport', 'folderNesting']) registered.set(`${ID}.${k}`, {default: k === 'legacyImport' ? {} : k === 'shopPurseVote' || k === 'folderNesting' ? '' : false});

const legacyJournal = {id: 'legacy', name: 'Utilities Shops (GM Data)', flags: {[LEGACY_ID]: {store: 'shops-gm'}}, pages: [
  {id: 'lp1', ...page({shop: shop('SHOP-KETTLE', {name: 'The Kettle', rev: 3}), log: [{id: 'e1', note: 'sold'}]})},
  {id: 'lp2', ...page({service: {id: 'SVC-BANK', kind: 'service', name: 'Bank', schema: 'ag-utilities-service/1'}, log: [{id: 'b1'}]})},
  {id: 'lp3', ...page({meta: {retiredIds: ['SHOP-GONE'], lists: [{id: 'MLIST-MARKET', name: 'Market', shopIds: ['SHOP-KETTLE']}]}})}]};
const snapshot = () => JSON.stringify([legacyJournal, [...stored].filter(([k]) => k.startsWith(`${LEGACY_ID}.`))]);
journals.push(legacyJournal);
stored.set(`${LEGACY_ID}.playerAccessEnabled`, true); stored.set(`${LEGACY_ID}.shopsEnabled`, true); stored.set(`${LEGACY_ID}.shopPurseVote`, 'off'); stored.set(`${LEGACY_ID}.stashHistory`, [{id: 'h1', kind: 'shop-purchase'}]);
const mine = () => journals.find(j => j.flags?.[ID]?.store === 'shops-gm');

test('reading a saved setting: the stored value, not a registered default; unsaved keys are not found', () => {
  assert.deepEqual(imp.legacySetting('shopsEnabled'), {found: true, value: true});
  assert.deepEqual(imp.legacySetting('shopPurseVote'), {found: true, value: 'off'});
  assert.deepEqual(imp.legacySetting('electrumEnabled'), {found: false, value: undefined});
  assert.equal(imp.legacyShopsJournal(), legacyJournal, 'found by its flag, never by name');
  assert.equal(imp.hasLegacyData(), true);
});
test('the preview reads only: it names what would be copied and changes nothing', () => {
  const before = snapshot();
  const p = imp.previewLegacyImport();
  assert.equal(p.summary, '1 shop, 1 service, 1 merchant list, 3 settings'); assert.equal(p.nothing, false);
  assert.equal(snapshot(), before); assert.equal(mine(), undefined, 'no journal made by a preview');
});
test('only a GM can run it', async () => {
  game.user = alice; await assert.rejects(imp.runLegacyImport(), /GM only/); assert.equal(await imp.firstLegacyImport(), null); game.user = gm;
  assert.equal(mine(), undefined);
});
test('the copy: records, logs, lists and settings arrive under Merchants\' id; Utilities\' data is untouched', async () => {
  const before = snapshot();
  const r = await imp.runLegacyImport();
  assert.equal(r.summary, '1 shop, 1 service, 1 merchant list, 3 settings');
  assert.equal(snapshot(), before, 'the Utilities journal, its pages and its settings are exactly as they were');
  assert.equal(mine().ownership.default, 0, 'GM-only data: no player permission');
  assert.deepEqual(shops.readAll().map(s => [s.id, s.name, s.rev]), [['SHOP-KETTLE', 'The Kettle', 3]]);
  assert.deepEqual(shops.logOf('SHOP-KETTLE'), [{id: 'e1', note: 'sold'}], 'the shop\'s own log comes with it');
  assert.deepEqual(shops.readServices().map(s => s.id), ['SVC-BANK']); assert.deepEqual(shops.serviceLogOf('SVC-BANK'), [{id: 'b1'}]);
  assert.deepEqual(shops.readMeta(), {retiredIds: ['SHOP-GONE'], lists: [{id: 'MLIST-MARKET', name: 'Market', shopIds: ['SHOP-KETTLE']}]});
  assert.deepEqual([game.settings.get(ID, 'playerAccessEnabled'), game.settings.get(ID, 'shopsEnabled'), game.settings.get(ID, 'shopPurseVote')], [true, true, 'off']);
});
test('running again is a no-op: nothing duplicated, nothing overwritten, even after Merchants edited its copy', async () => {
  await shops.writeShop({...shops.readAll()[0], name: 'The Kettle (renamed here)', rev: 9});
  const pages = mine().pages.length;
  const r = await imp.runLegacyImport();
  assert.equal(r.nothing, true); assert.equal(mine().pages.length, pages);
  assert.equal(shops.readAll()[0].name, 'The Kettle (renamed here)', 'a record Merchants already has is never overwritten');
  assert.equal(imp.previewLegacyImport().nothing, true);
});
test('a shop added in Utilities later is copied by the next run, and a settings value the GM saved here is kept', async () => {
  legacyJournal.pages.push({id: 'lp4', ...page({shop: shop('SHOP-NEW', {name: 'New'})})});
  stored.set(`${LEGACY_ID}.shopsEnabled`, false); // Utilities says off, Merchants already has its own saved value (true)
  const r = await imp.runLegacyImport();
  assert.equal(r.summary, '1 shop');
  assert.deepEqual(shops.readAll().map(s => s.id).sort(), ['SHOP-KETTLE', 'SHOP-NEW']); assert.equal(game.settings.get(ID, 'shopsEnabled'), true);
});
test('the first run happens once; the marker records it and later loads copy nothing', async () => {
  settings.delete(`${ID}.legacyImport`); stored.delete(`${ID}.legacyImport`);
  legacyJournal.pages.push({id: 'lp5', ...page({shop: shop('SHOP-LATER')})});
  const first = await imp.firstLegacyImport();
  assert.equal(first.summary, '1 shop'); assert.equal(game.settings.get(ID, 'legacyImport').done, true);
  legacyJournal.pages.push({id: 'lp6', ...page({shop: shop('SHOP-EVEN-LATER')})});
  assert.equal(await imp.firstLegacyImport(), null, 'automatic copy runs once; the Maintenance button is for later');
  assert.equal(shops.readAll().some(s => s.id === 'SHOP-EVEN-LATER'), false);
});

test('Merchants waits while Utilities 0.48.x still runs the shops, and not when Shops is off there or Utilities is gone', () => {
  modules.clear(); registered.delete(`${LEGACY_ID}.shopsEnabled`);
  assert.equal(imp.legacyShopsLive(), false, 'no Utilities');
  modules.set(LEGACY_ID, {active: true}); assert.equal(imp.legacyShopsLive(), false, '0.49.0 registers no shopsEnabled');
  registered.set(`${LEGACY_ID}.shopsEnabled`, {}); assert.equal(imp.legacyShopsLive(), true, '0.48.x registers it');
  stored.set(`${LEGACY_ID}.features`, {shops: false}); assert.equal(imp.legacyShopsLive(), false, 'its Shops feature is switched off');
  stored.set(`${LEGACY_ID}.features`, {shops: true}); assert.equal(imp.legacyShopsLive(), true);
  modules.set(LEGACY_ID, {active: false}); assert.equal(imp.legacyShopsLive(), false, 'Utilities inactive');
  stored.delete(`${LEGACY_ID}.features`);
});
