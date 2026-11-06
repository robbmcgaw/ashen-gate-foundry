/**
 * Performance pass: each optimized path must give exactly the answers it gave before (same results, same order, same ties).
 * Mocked Foundry and Node only: this proves the logic, not the live Forge UI. The golden values below were produced by the
 * code as it was before the pass.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createManagerDefinitionReader} from '../scripts/native-definition-reader.mjs';
import {searchIndex, mergeEntries, fold} from '../scripts/browse.js';
import {matchActors} from '../scripts/actor-update.js';
import {createIconIndex, resolveIcon, pickRecordIcon} from '../scripts/smart-icons.js';

// ---------- definition reader: lookups by id ----------
const gm = {id: 'GM', isGM: true}, player = {id: 'P1', isGM: false};
const source = (id, extra = {}) => ({sourceId: id, entityType: 'Recipe', status: 'approved', version: '1.0.0', visibility: 'player', provenance: {sources: ['t']}, refs: [], scope: 'generic_rules', ...extra});
const doc = (id, extra = {}, src = {}, kind = 'Item', n = 0) => ({id: `${id}-${n}`.toLowerCase(), documentName: kind, uuid: `${kind}.${id.replaceAll('-', '')}${n}`, name: id, flags: {'ashen-gate-manager': {source: source(id, src)}}, testUserPermission: () => true, ...extra});
function world(user = gm) {
  const docs = [
    doc('REC-ALPHA'), doc('REC-BETA', {}, {entityType: 'Material'}), doc('MAT-GAMMA', {}, {entityType: 'Material', visibility: 'gm'}),
    doc('REC-DUP', {}, {}, 'Item', 1), doc('REC-DUP', {}, {}, 'Item', 2),                                  // two active copies: a conflict
    doc('REC-OLD', {}, {status: 'retired'}, 'Item', 1), doc('REC-OLD', {}, {}, 'Item', 2),                 // one retired, one active: the active one is chosen
    doc('REC-GONE', {}, {status: 'retired'}, 'Item', 1), doc('REC-GONE', {}, {status: 'superseded'}, 'Item', 2), // every copy inactive
    doc('REC-ONLYRET', {}, {status: 'retired'}),
    doc('REC-HIDE', {testUserPermission: () => false}),
    doc('REC-LATE', {}, {version: '2.0.0'})
  ];
  const game = {user, items: {contents: docs}, actors: {contents: [doc('NPC-ORIN', {}, {entityType: 'NPC'}, 'Actor')]}, journal: {contents: [doc('HANDOUT-X', {}, {entityType: 'Handout'}, 'JournalEntry')]}, tables: {contents: []}, macros: {contents: []}, packs: new Map()};
  const handlers = new Map(); let next = 0;
  const hooks = {on: (name, cb) => { handlers.set(++next, {name, cb}); return next; }, off: (name, key) => handlers.delete(key)};
  return {reader: createManagerDefinitionReader({game, hooks}), game, docs, fire: (name, d) => { for (const h of handlers.values()) if (h.name === name) h.cb(d); }};
}
const IDS = ['REC-ALPHA', 'REC-BETA', 'MAT-GAMMA', 'REC-DUP', 'REC-OLD', 'REC-GONE', 'REC-ONLYRET', 'REC-HIDE', 'REC-LATE', 'NPC-ORIN', 'HANDOUT-X', 'REC-MISSING', 'bad id'];
const answers = reader => Object.fromEntries(IDS.map(id => [id, reader.resolve(id)]));

test('reader: resolve() answers, for every kind of id, are exactly what they were', () => {
  const {reader} = world();
  const got = answers(reader);
  assert.deepEqual(Object.entries(got).map(([id, a]) => [id, a.status]), GOLDEN.statuses);
  assert.deepEqual(got['REC-OLD'].binding.uuid, 'Item.RECOLD2');
  assert.equal(got['REC-DUP'].count, 2);
  assert.deepEqual(got['REC-DUP'].candidates.map(c => c.uuid), ['Item.RECDUP1', 'Item.RECDUP2']);
  assert.deepEqual(reader.resolve('REC-LATE', {expectedVersion: '1'}), {status: 'stale', expectedVersion: '1', actualVersion: '2.0.0'});
  assert.equal(reader.resolve('REC-BETA', {entityType: 'Recipe'}).status, 'type_mismatch');
});

test('reader: list() keeps its order, its filter and its conflicts out; a player sees only what is readable', () => {
  const {reader, game} = world();
  assert.deepEqual(reader.list().map(b => b.id), GOLDEN.gmList);
  assert.deepEqual(reader.list({entityType: 'Material'}).map(b => b.id), ['MAT-GAMMA', 'REC-BETA']);
  game.user = player;
  assert.deepEqual(reader.list().map(b => b.id), GOLDEN.playerList);
  game.user = gm;
  const audit = reader.audit();
  assert.deepEqual(audit.duplicates.map(d => d.id), ['REC-DUP', 'REC-GONE']);
  assert.deepEqual(audit.worldOverrides.map(d => d.id), ['REC-OLD']);
});

test('reader: the id lookup follows every rebuild (a document added, archived or removed is seen at once)', () => {
  const {reader, game, docs, fire} = world();
  assert.equal(reader.resolve('REC-NEW').status, 'not_found');
  const added = doc('REC-NEW');
  game.items.contents.push(added); fire('createItem', added);
  assert.equal(reader.resolve('REC-NEW').status, 'ok');
  assert.ok(reader.list().some(b => b.id === 'REC-NEW'));
  const twin = doc('REC-NEW', {}, {}, 'Item', 9);
  game.items.contents.push(twin); fire('createItem', twin);
  assert.equal(reader.resolve('REC-NEW').status, 'conflict');
  twin.flags['ashen-gate-manager'].lifecycle = {archived: true}; fire('updateItem', twin);
  assert.equal(reader.resolve('REC-NEW').status, 'ok');
  game.items.contents.splice(game.items.contents.indexOf(added), 1); fire('deleteItem', added);
  assert.equal(reader.resolve('REC-NEW').status, 'not_found');
  assert.equal(reader.readSource('REC-ALPHA').status, 'ok');
  reader.dispose();
  assert.equal(reader.resolve('REC-ALPHA').status, 'not_found');
  assert.deepEqual(reader.list(), []);
  assert.ok(docs.length > 0);
});

// ---------- Browse: grouped, numeric-aware sort ----------
const entry = (name, over = {}) => ({key: `k-${name}-${over.n ?? ''}`, name, kind: 'Item', entityType: null, owner: 'world', ag: false, managed: false, unlinked: false, tags: [], kinds: ['Item'], chips: [], extraFields: [],
  refIds: [], sources: [], hay: fold(name), idFold: '', modified: 0, docType: null, status: null, visibility: null, folder: null, category: null, tier: null, quality: null, profession: null, ...over});
const TIERS = ['Tier 10', 'Tier 2', 'Tier 1', 'Tier 2', 'tier 3', 'Tier 20', null];
const entries = Array.from({length: 120}, (_, i) => entry(`Thing ${i % 17}`, {n: i, tier: TIERS[i % TIERS.length], kind: ['Item', 'Actor', 'JournalEntry'][i % 3], owner: ['world', 'ashen-gate-manager', 'ashen-gate-locations'][i % 3], modified: (i * 37) % 11, folder: `Folder ${(i * 7) % 12}`, category: i % 5 ? 'loot' : null}));
// The pre-pass ordering, written the way it was: the group label worked out on every comparison, localeCompare with the numeric option.
const OLD_LABEL = {owner: e => ({'ashen-gate-manager': 'General Manager', 'ashen-gate-locations': 'Codex', world: 'World'}[e.owner] ?? e.owner)};
const oldOrder = (group, sort) => {
  const groupOf = e => group === 'none' ? '' : group === 'owner' ? OLD_LABEL.owner(e) : String(e[group] ?? '—');
  const cmp = {name: (a, b) => a.name.localeCompare(b.name), changed: (a, b) => (b.modified || 0) - (a.modified || 0) || a.name.localeCompare(b.name),
    type: (a, b) => a.kind.localeCompare(b.kind) || (a.entityType ?? '').localeCompare(b.entityType ?? '') || a.name.localeCompare(b.name)}[sort];
  return [...entries].sort((a, b) => group === 'none' ? cmp(a, b) : groupOf(a).localeCompare(groupOf(b), undefined, {numeric: true}) || cmp(a, b)).map(e => e.key);
};
for (const group of ['none', 'kind', 'owner', 'tier', 'folder', 'category']) for (const sort of ['name', 'type', 'changed']) {
  test(`browse: sort ${sort} grouped by ${group} lists rows in the same order, with the same group totals`, () => {
    const out = searchIndex(entries, {group, sort, pageSize: 1000});
    assert.deepEqual(out.groups.flatMap(g => g.rows.map(r => r.key)), oldOrder(group, sort), 'rows, ties included');
    const labels = out.groups.map(g => g.label);
    assert.equal(new Set(labels).size, labels.length, 'one block per label');
    for (const g of out.groups) assert.equal(g.total, g.rows.length);
    // A paged view cuts the same sequence.
    const paged = searchIndex(entries, {group, sort, pageSize: 25, page: 2});
    assert.deepEqual(paged.groups.flatMap(g => g.rows.map(r => r.key)), oldOrder(group, sort).slice(50, 75));
  });
}
test('browse: facet values stay in numeric label order, with their counts', () => {
  const out = searchIndex(entries, {});
  assert.deepEqual(out.facets.tier.map(f => [f.value, f.count]), GOLDEN.tierFacet);
  assert.deepEqual(out.facets.folder.map(f => f.value), [...new Set(entries.map(e => e.folder))].sort((a, b) => a.localeCompare(b, undefined, {numeric: true})));
});
test('browse: mergeEntries is untouched by the pass (same canonical id merges, order kept)', () => {
  const a = entry('A', {id: 'MAT-A', n: 1, uuid: 'u1', refIds: [], hay: 'a'}), b = entry('A', {id: 'MAT-A', n: 2, provenance: 'Codex', refIds: ['X'], hay: 'b'});
  assert.equal(mergeEntries([a], [b]).length, 1);
});

// ---------- Actor matching reads flags, not a full copy ----------
test('matchActors: a live Actor is matched on its flags without being copied, a document without flags still goes through toObject', () => {
  let copies = 0;
  const live = (id, sid) => ({id, flags: {'ashen-gate-manager': {source: {sourceId: sid}}}, toObject() { copies++; return {flags: this.flags}; }});
  const actors = [live('a', 'NPC-ONE'), live('b', 'NPC-TWO'), live('c', undefined), live('d', 'NPC-ONE')];
  assert.deepEqual(matchActors({id: 'NPC-ONE'}, actors).map(a => a.id), ['a', 'd']);
  assert.equal(copies, 0, 'no document was copied');
  const bare = {id: 'e', toObject: () => ({flags: {'ashen-gate-manager': {source: {sourceId: 'NPC-ONE'}}}})};
  assert.deepEqual(matchActors({id: 'NPC-ONE'}, [bare, actors[1]]).map(a => a.id), ['e']);
  assert.deepEqual(matchActors({id: 'NPC-ONE'}, [{id: 'plain'}]), []);
});

// ---------- Smart icons ----------
const DIRS = ['consumables/potions', 'weapons/swords', 'weapons/axes', 'tools/hand', 'commodities/materials', 'containers/bags', 'magic/fire', 'environment/wilderness'];
const WORDS = ['red', 'blue', 'iron', 'sword', 'potion', 'bottle', 'axe', 'herb', 'leaf', 'gem', 'bag', 'fire', 'shield', 'ring', 'rope', 'hammer', 'steel', 'bone'];
const PATHS = Array.from({length: 900}, (_, i) => `icons/${DIRS[i % 8]}/${WORDS[i % 18]}-${WORDS[(i * 7) % 18]}${i % 4 ? '' : `-${i}`}.${i % 3 ? 'webp' : 'png'}`);
const NAMES = ['Iron Sword', 'Red Potion', 'Steel Hammer', 'Bundle of Herbs', 'Hemp Rope', 'Bone Axes', 'Silver Ring', 'Leaves of Fire', 'Ember Bottle', 'Wolf Pelt', 'Berries', 'Tower Shield', 'Strange Orb', 'Bag of Gems'];
test('icons: the picked file, reason and confidence are the ones the earlier code picked', () => {
  const index = createIconIndex(PATHS);
  const picked = NAMES.map((name, i) => { const r = resolveIcon({seed: `MAT-${i}`, name, tags: i % 2 ? ['potion'] : []}, index); return r && [r.img, r.reason, r.confidence]; });
  assert.deepEqual(picked, GOLDEN.icons);
  // A second index gets its own answers (nothing carried over from the first).
  const small = createIconIndex(PATHS.slice(0, 40));
  assert.deepEqual(NAMES.slice(0, 5).map((name, i) => resolveIcon({seed: `MAT-${i}`, name, tags: []}, small)?.img ?? null), GOLDEN.small);
  assert.equal(pickRecordIcon({id: 'MAT-1', foundry: {data: {name: 'Iron Sword', img: ''}}}, {index}).source, 'smart');
});

const GOLDEN = {
  statuses: [["REC-ALPHA","ok"],["REC-BETA","ok"],["MAT-GAMMA","ok"],["REC-DUP","conflict"],["REC-OLD","ok"],["REC-GONE","conflict"],["REC-ONLYRET","inactive"],["REC-HIDE","ok"],["REC-LATE","ok"],["NPC-ORIN","ok"],["HANDOUT-X","ok"],["REC-MISSING","not_found"],["bad id","invalid_id"]],
  gmList: ["HANDOUT-X","MAT-GAMMA","NPC-ORIN","REC-ALPHA","REC-BETA","REC-HIDE","REC-LATE","REC-OLD"],
  playerList: ["HANDOUT-X","NPC-ORIN","REC-ALPHA","REC-BETA","REC-LATE","REC-OLD"],
  tierFacet: [["Tier 1",17],["Tier 2",34],["tier 3",17],["Tier 10",18],["Tier 20",17]],
  icons: [["icons/weapons/swords/sword-sword.png","matched: sword","high"],["icons/consumables/potions/steel-potion-520.webp","matched: potion","high"],["icons/tools/hand/hammer-hammer.png","matched: smithing","high"],["icons/consumables/potions/leaf-iron-512.webp","matched: herb","high"],["icons/magic/fire/iron-rope.webp","matched: rope","high"],["icons/weapons/axes/axe-axe.png","matched: axe","high"],["icons/environment/wilderness/herb-ring.webp","matched: ring","high"],["icons/magic/fire/rope-leaf.webp","matched: fire","high"],["icons/magic/fire/leaf-iron.webp","matched: jar","medium"],["icons/consumables/potions/steel-potion-664.webp","matched: creature","medium"],null,["icons/consumables/potions/shield-shield-264.png","matched: shield","high"],null,["icons/containers/bags/gem-gem.png","matched: gem","high"]],
  small: ["icons/weapons/swords/bone-fire.webp","icons/consumables/potions/steel-potion-16.webp","icons/tools/hand/fire-bottle.webp","icons/environment/wilderness/herb-ring.webp","icons/magic/fire/iron-rope.webp"]
};
