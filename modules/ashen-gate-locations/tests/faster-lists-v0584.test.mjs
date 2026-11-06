/** 0.58.4 Faster lists: the answers are exactly the ones the slower code gave (same rows, order, counts, names, text). Mocked Foundry globals and synthetic [TEST]
 *  data; this proves the logic, not the live Forge window or its timing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeLocation, hasUnpublishedChanges} from '../scripts/model.mjs';
import {applyFilters, filterOptions, emptyFilters, comparator, unpublishedMemo, STATUS_FILTERS} from '../scripts/list-filter.mjs';
import {buildListModel} from '../scripts/list-model.mjs';
import {plainText, recordMatches, emptyLayout} from '../scripts/things-layout.mjs';
import {createPeopleService} from '../scripts/people-service.mjs';
import {displayName, linkKind, linksOf, normalizeState, gmEntry} from '../scripts/people.mjs';

const STATES = ['hidden', 'unidentified', 'revealed'];
/** Places with ties on name, a mix of states, and a third of them edited after publishing. */
const places = n => Array.from({length: n}, (_, i) => {
  const l = normalizeLocation({id: `LOC-TEST-${String(i).padStart(3, '0')}`, name: `[TEST] Place ${i % 9}`, region: `[TEST] Region ${i % 4}`, state: STATES[i % 3],
    threat: ['normal', 'hot', 'deadly'][i % 3], resources: [{label: `Node ${i}`, skill: 'Mining'}], quests: i % 5 === 0 ? [{questId: `QUEST-TEST-${i % 3}`}] : []});
  return i % 3 === 1 ? {...l, description: `${l.description} edited after publishing`} : l;
});

test('unpublishedMemo answers like hasUnpublishedChanges, for every row', () => {
  const rows = places(40), changed = unpublishedMemo();
  assert.deepEqual(rows.map(changed), rows.map(hasUnpublishedChanges));
  assert.deepEqual(rows.map(changed), rows.map(hasUnpublishedChanges), 'a second ask gives the same answers');
  assert.ok(rows.some(changed) && rows.some(l => !changed(l)), 'the fixture has both kinds');
});

test('a new memo (one per draw) sees an edit made between two draws', () => {
  const row = normalizeLocation({id: 'LOC-TEST-EDIT', name: '[TEST] Edit', state: 'revealed'});
  const first = unpublishedMemo();
  assert.equal(first(row), false);
  const edited = {...row, description: 'changed'};
  assert.equal(unpublishedMemo()(edited), true);
  assert.equal(hasUnpublishedChanges(edited), true);
});

test('applyFilters and filterOptions return the same rows, order and counts with or without the shared memo', () => {
  const rows = places(60);
  const filterSets = [emptyFilters(), {...emptyFilters(), status: 'unpublished'}, {...emptyFilters(), status: 'revealed'}, {...emptyFilters(), status: 'unpublished', threat: 'hot', region: '[TEST] Region 1'},
    {...emptyFilters(), quest: '__has', status: 'unpublished'}];
  for (const f of filterSets) {
    const plain = applyFilters(rows, f), shared = applyFilters(rows, f, null, unpublishedMemo());
    assert.deepEqual(shared.map(l => l.id), plain.map(l => l.id), JSON.stringify(f));
    const opts = filterOptions(rows, f), optsShared = filterOptions(rows, f, id => id, unpublishedMemo());
    assert.deepEqual(optsShared, opts, JSON.stringify(f));
    // The Unpublished count is what hasUnpublishedChanges says over the rows that pass the other filters.
    const others = applyFilters(rows, f, 'status');
    assert.equal(opts.status.find(o => o.value === 'unpublished').count, others.filter(hasUnpublishedChanges).length);
    assert.deepEqual(opts.status.map(o => o.value), STATUS_FILTERS.map(s => s.value));
  }
  const f = {...emptyFilters(), status: 'unpublished'};
  assert.deepEqual(applyFilters(rows, f).map(l => l.id), rows.filter(hasUnpublishedChanges).map(l => l.id), 'same rows, same order');
  assert.deepEqual(applyFilters(rows, f).sort(comparator('name')).map(l => l.id), rows.filter(hasUnpublishedChanges).sort(comparator('name')).map(l => l.id), 'ties keep their order');
});

test('listModel (Hub) is unchanged: Unpublished filter and status counts', () => {
  const rows = places(30).map(l => ({...l, archived: false}));
  const model = buildListModel(structuredClone(rows), {gm: true, filters: {status: 'unpublished'}});
  const expected = rows.filter(hasUnpublishedChanges).sort(comparator('name')).map(l => l.id);
  const seen = JSON.stringify(model);
  for (const id of expected) assert.ok(seen.includes(id), id);
  assert.equal(model.shown, expected.length);
  assert.equal(model.total, rows.length);
});

// ---------- Things search text ----------
const referencePlain = html => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&(#?\w+);/g, (m, e) => ({amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'", '#39': "'"}[e] ?? m)).replace(/\s+/g, ' ').trim().toLowerCase();

test('plainText gives the same text as the plain regex passes, cold and cached, short and long', () => {
  const samples = ['', null, undefined, 42, '<p>Hi &amp; <b>BYE</b></p>', '&unknown; &#39;quoted&#39; &nbsp;gap', 'x'.repeat(39), 'y'.repeat(41),
    `<p>${'Long lore with <i>markup</i> &amp; entities. '.repeat(30)}</p>`, `<div>${'Another lore text. '.repeat(40)}</div>`];
  for (let round = 0; round < 3; round++) for (const s of samples) assert.equal(plainText(s), referencePlain(s), `round ${round}: ${String(s).slice(0, 20)}`);
});

test('plainText stays right after the memo is dropped (more than it holds)', () => {
  const make = i => `<p>${'Lore number '.repeat(8)}${i} &amp; <b>more</b></p>`;
  for (let i = 0; i < 1700; i++) assert.equal(plainText(make(i)), referencePlain(make(i)));
  for (const i of [0, 5, 1600, 1699]) assert.equal(plainText(make(i)), referencePlain(make(i)), `after the drop: ${i}`);
});

test('recordMatches finds the same Things as before, including a Thing whose lore changed between two searches', () => {
  const layout = emptyLayout();
  const lore = `<p>${'Dusty ledger of the old ferry. '.repeat(5)}</p>`;
  const things = [{id: 'THING-A', name: 'Lantern', group: 'Gear', lore}, {id: 'THING-B', name: 'Key', lore: `<p>${'A rusted key for the cellar door. '.repeat(5)}</p>`, teaser: 'Hidden teaser'},
    {id: 'THING-C', name: 'Map', unidentifiedLabel: 'Odd paper', published: {itemDescription: `<p>${'Cartographer notes about the ferry road. '.repeat(4)}</p>`}}];
  const ref = (t, q) => { const s = q.trim().toLowerCase(); return [t.name, t.group, '', referencePlain(t.lore), t.teaser, t.unidentifiedLabel, referencePlain(t.published?.itemDescription)].some(x => String(x ?? '').toLowerCase().includes(s)); };
  for (const q of ['ferry', 'FERRY ', 'rusted', 'cellar door', 'odd paper', 'hidden', 'lantern', 'nothing here', 'cartographer']) {
    assert.deepEqual(things.filter(t => recordMatches(layout, t, q)).map(t => t.id), things.filter(t => ref(t, q)).map(t => t.id), q);
  }
  things[0] = {...things[0], lore: `<p>${'Now about a lighthouse keeper. '.repeat(5)}</p>`};
  assert.deepEqual(things.filter(t => recordMatches(layout, t, 'ferry')).map(t => t.id), ['THING-B' === 'x' ? 'x' : 'THING-C'], 'the edited lore no longer matches "ferry"');
  assert.deepEqual(things.filter(t => recordMatches(layout, t, 'lighthouse')).map(t => t.id), ['THING-A']);
});

// ---------- People names ----------
const npcDef = (i, links) => ({id: `NPC-TEST-${i}`, entity_type: 'NPC', status: 'draft', name: `[TEST] Person ${i}`, role: 'Clerk', codex: {links}});
function world({failing = []} = {}) {
  const actors = [];
  const add = (i, links, id = `a${i}`) => actors.push({id, uuid: `Actor.${id}`, name: `Person ${i}`, img: '', type: 'npc', getFlag: (m, k) => k === 'source' ? {definition: npcDef(i, links)} : null, setFlag: async () => {}});
  const locs = [{id: 'LOC-TEST-A', pinKey: 'k1', name: 'Alder Gate'}, {id: 'LOC-TEST-B', pinKey: 'k2', name: 'Old Quay', archived: true}, {id: 'LOC-TEST-A', pinKey: 'k3', name: 'Duplicate Alder'}];
  add(1, ['LOC-TEST-A', 'LOC-TEST-B', 'LOC-TEST-GONE', 'NPC-TEST-2', 'NPC-TEST-9', 'DEITY-TEST-1', 'QUEST-TEST-1', 'FAC-TEST-1', 'FAC-TEST-NONE']);
  add(2, ['NPC-TEST-1', 'LOC-TEST-A', 'QUEST-TEST-2']);
  add(2, ['NPC-TEST-1', 'LOC-TEST-A', 'QUEST-TEST-2'], 'a2-twin');   // a second Actor with the same NPC record: the first one names it
  add(3, []);
  const calls = {listLocations: 0, getLocation: 0, getDeities: 0, getFactions: 0, listQuests: 0};
  const apis = {
    'ashen-gate-locations': {listLocations: ({archived} = {}) => { calls.listLocations++; assert.equal(archived, 'include'); return structuredClone(locs); },
      getLocation: ref => { calls.getLocation++; return structuredClone(locs.find(l => l.id === ref || l.pinKey === ref) ?? null); }},
    'ashen-gate-factions': {getDeities: () => { calls.getDeities++; if (failing.includes('deities')) throw new Error('boom'); return [{id: 'DEITY-TEST-1', name: 'The Tide'}]; },
      getFactions: () => { calls.getFactions++; return [{id: 'FAC-TEST-1', name: 'Ferry Guild'}]; }, getPantheon: () => []},
    'ashen-gate-quest-manager': {listQuests: () => { calls.listQuests++; return [null, {id: 'QUEST-TEST-1', name: 'Lost Ledger'}].slice(failing.includes('quests') ? 1 : 0); }}
  };
  const modules = new Map(Object.entries(apis).map(([k, api]) => [k, {active: true, api}]));
  const game = {user: {id: 'gm', isGM: true}, actors: {contents: actors}, users: new Map([['gm', {id: 'gm', isGM: true}]]), modules, settings: {get: () => true}};
  return {game, calls, svc: createPeopleService({game, moduleId: 'ashen-gate-locations', sourceModuleId: 'ashen-gate-manager', access: () => true})};
}
/** The slower code, as it was: every link asks its source again. */
function referenceNames(game, defs) {
  const partner = mid => game.modules?.get(mid)?.active ? game.modules.get(mid).api ?? null : null;
  const npcs = () => game.actors.contents.map(a => ({def: a.getFlag('ashen-gate-manager', 'source').definition, state: null, name: a.name}));
  return id => {
    try {
      const kind = linkKind(id), api = partner;
      if (kind === 'npc') { const n = npcs().find(x => x.def.id === id); return n ? displayName(n) : null; }
      if (kind === 'deity') return (api('ashen-gate-factions')?.getDeities?.() ?? []).find(d => d.id === id)?.name ?? null;
      if (kind === 'location') return api('ashen-gate-locations')?.getLocation?.(id)?.name ?? null;
      if (kind === 'quest') return (api('ashen-gate-quest-manager')?.listQuests?.() ?? []).find(q => q.id === id)?.name ?? null;
      return (api('ashen-gate-factions')?.getFactions?.() ?? []).find(f => f.id === id)?.name ?? null;
    } catch { return null; }
  };
}
const linkNames = list => list.map(e => [e.id, e.links.map(l => [l.id, l.name, l.named])]);

for (const failing of [[], ['deities'], ['quests'], ['deities', 'quests']]) {
  test(`People list names every link as before (${failing.join(' + ') || 'all sources fine'})`, () => {
    const {game, svc} = world({failing});
    const names = referenceNames(game);
    const expected = game.actors.contents.map(a => {
      const def = a.getFlag('ashen-gate-manager', 'source').definition;
      return [def.id, linksOf(def, normalizeState(null, def)).map(id => { const n = names(id); return [id, n ?? `${{location: 'Location', npc: 'Person', deity: 'Deity', quest: 'Quest', renown: 'Renown'}[linkKind(id)]} record (not in this world)`, Boolean(n)]; })];
    });
    const got = linkNames(svc.list());
    // list() is sorted by name and the two Person 2 Actors share an id; compare per Actor in first-seen order.
    const byId = new Map(); for (const [id, links] of got) if (!byId.has(id)) byId.set(id, links);
    for (const [id, links] of expected) assert.deepEqual(byId.get(id), links, id);
    assert.equal(got.length, expected.length, 'same people, same count');
    assert.deepEqual(got.map(g => g[0]), svc.list().map(e => e.id), 'same order every time');
  });
}

test('People list reads each source once, not once per link; get() keeps the per-link location lookup', () => {
  const {svc, calls} = world();
  svc.list();
  assert.deepEqual(calls, {listLocations: 1, getLocation: 0, getDeities: 1, getFactions: 1, listQuests: 1});
  const one = world();
  one.svc.get('NPC-TEST-1');
  assert.equal(one.calls.listLocations, 0, 'one person: the old per-link lookup');
  assert.equal(one.calls.getLocation, 3, 'its three Location links');
  assert.equal(one.calls.getDeities, 1);
});

test('People list falls back to getLocation when the Locations API has no listLocations', () => {
  const {game, svc, calls} = world();
  delete game.modules.get('ashen-gate-locations').api.listLocations;
  const l = svc.list().find(e => e.id === 'NPC-TEST-1');
  assert.deepEqual(l.links.filter(x => x.kind === 'location').map(x => x.name), ['Alder Gate', 'Old Quay', 'Location record (not in this world)']);
  assert.equal(calls.getLocation, 5, 'one lookup per Location link, as before');
});

test('People get() and list() agree on every link name', () => {
  const {svc} = world();
  assert.deepEqual(svc.get('NPC-TEST-1').links, svc.list().find(e => e.id === 'NPC-TEST-1').links);
});
