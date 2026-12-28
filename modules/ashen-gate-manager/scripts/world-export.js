/**
 * World records: every Ashen Gate tagged world document plus the definitions the other modules expose through their public
 * GM-only APIs, read by the Browse index (collectModuleSections); contentHash is Sync's change detector. Definitions only: no actor progress, stash, party
 * notes or quest status. (The old "Export everything", "Back up before play" and "changed since last export" files were removed
 * in 0.113.0; Back up content to GitHub… and Export edited records… replace them.) Pure logic with injected Foundry globals.
 */
/** Legacy stored setting (the old "changed since last export" baseline). Nothing reads or writes it any more; it stays registered so the saved value is kept untouched. */
export const SNAPSHOT_SETTING = 'worldExportSnapshot';
const MODULE_ID = 'ashen-gate-manager';
const DOC_TYPES = ['Item', 'JournalEntry', 'Actor', 'RollTable', 'Macro'];
const COLLECTIONS = {Item: 'items', JournalEntry: 'journal', Actor: 'actors', RollTable: 'tables', Macro: 'macros'};
export const MANAGER_FOLDER_NAMES = Object.freeze({Item: 'Ashen Gate — Imported Items', JournalEntry: 'Ashen Gate — Imported Journals',
  Actor: 'Ashen Gate — Imported Actors', RollTable: 'Ashen Gate — Imported Roll Tables', Macro: 'Ashen Gate — Imported Macros'});
/** Actor types whose system data is play state (HP, spell slots, currency), so it is never exported. */
const PLAY_ACTOR_TYPES = new Set(['character', 'group']);
/** Keys that hold play or edit-session state inside another module's definition records; dropped at any depth. */
const PLAY_KEYS = new Set(['exhausted', 'available', 'lock', 'updatedBy', 'updatedAt', 'rev', 'partyNotes', 'progress', 'stash',
  'party_notes', 'play_state', 'sceneUuids']);

/** Deep copy with object keys sorted, so the same data always serialises the same way. */
export function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) if (value[key] !== undefined) out[key] = sortKeys(value[key]);
    return out;
  }
  return value;
}
export const stableStringify = value => JSON.stringify(sortKeys(value));

/** Short change-detection hash (two 53-bit cyrb53 passes). Not cryptographic; it only has to notice edits. */
export function contentHash(value) {
  const text = typeof value === 'string' ? value : stableStringify(value);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57, g1 = 0x9e3779b9, g2 = 0x85ebca6b;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
    g1 = Math.imul(g1 ^ c, 2246822507); g2 = Math.imul(g2 ^ c, 3266489909);
  }
  const mix = (a, b) => {
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
  };
  return `h1:${mix(h1, h2)}${mix(g1, g2)}`;
}

/** Removes play and edit-session state from a definition record (loot status is play state too). */
export function stripPlayState(value, key = '') {
  if (Array.isArray(value)) return value.map(v => stripPlayState(v, key));
  if (!value || typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (PLAY_KEYS.has(k)) continue;
    if (key === 'loot' && k === 'status') continue;
    out[k] = stripPlayState(v, k);
  }
  return out;
}

const plain = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const folderChain = doc => {
  const names = [];
  for (let f = doc.folder && typeof doc.folder === 'object' ? doc.folder : null, n = 0; f && n < 20; f = f.folder && typeof f.folder === 'object' ? f.folder : null, n++) names.unshift(f.name);
  return names.join('/');
};
const OBSERVER = 2;
const accessOf = doc => (doc.ownership?.default ?? 0) >= OBSERVER ? 'visible' : 'gm';

/** A document is Ashen Gate tagged when Manager's source flag carries a permanent source id. */
export const sourceFlagOf = doc => doc?.flags?.[MODULE_ID]?.source ?? doc?.getFlag?.(MODULE_ID, 'source') ?? null;
export const isTagged = doc => Boolean(sourceFlagOf(doc)?.sourceId);

function docRecord(doc) {
  const source = sourceFlagOf(doc);
  const data = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const system = doc.documentName === 'Actor' && PLAY_ACTOR_TYPES.has(doc.type) ? undefined : plain(data.system);
  const flags = plain(data.flags?.[MODULE_ID] ?? doc.flags?.[MODULE_ID] ?? {});
  // NPC Codex reveals, learned text and GM notes are play state (0.33.0); the Codex export carries them. 0.104.0: the same state now lives in
  // flags.ashen-gate-locations.people (Codex > People), which is never exported from here either (only Manager's own flag namespace is read).
  delete flags.codex;
  delete flags.people;
  const body = {kind: doc.documentName, type: doc.type ?? null, name: doc.name, folder_path: folderChain(doc), access: accessOf(doc),
    visibility: source.visibility ?? null, flags: {[MODULE_ID]: flags}, ...(system !== undefined ? {system} : {system_omitted: 'actor play state'})};
  return {key: `world/${doc.documentName}/${source.sourceId}`, section: 'world', id: source.sourceId, name: doc.name,
    hash: contentHash(body), uuid: doc.uuid ?? null, ...body};
}

function folderRecords(game, docs) {
  const folders = [...(game.folders?.contents ?? game.folders ?? [])];
  const used = new Set();
  for (const doc of docs) for (let f = doc.folder && typeof doc.folder === 'object' ? doc.folder : null, n = 0; f && n < 20; f = f.folder && typeof f.folder === 'object' ? f.folder : null, n++) used.add(f.id ?? f.name);
  const roots = new Set(Object.values(MANAGER_FOLDER_NAMES));
  return folders.filter(f => used.has(f.id ?? f.name) || roots.has(f.name)).map(f => {
    const path = folderChain({folder: f}).split('/').filter(Boolean);
    const body = {kind: 'Folder', type: f.type ?? null, name: f.name, folder_path: path.slice(0, -1).join('/')};
    const fid = `${f.type}:${path.join('/')}`;
    return {key: `world/Folder/${fid}`, section: 'world', id: fid, name: f.name, hash: contentHash(body), uuid: f.uuid ?? null, ...body};
  });
}

/** Every Ashen Gate tagged world document (plus the folders Manager made for them), sorted by key. */
export function collectWorldRecords(game) {
  const docs = [];
  for (const type of DOC_TYPES) docs.push(...(game[COLLECTIONS[type]]?.contents ?? []).filter(isTagged));
  return [...docs.map(docRecord), ...folderRecords(game, docs)].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

const record = (section, id, name, data) => {
  const clean = sortKeys(stripPlayState(plain(data)));
  return {key: `${section}/${id}`, section, id, name: name ?? id, hash: contentHash(clean), data: clean};
};
const byKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
const activeApi = (game, id) => { const mod = game.modules?.get?.(id); return mod?.active ? {mod, api: mod.api ?? null} : {mod, api: null}; };

/** One section per partner module. A missing, inactive or too-old module is listed as not available, never an error. */
export function collectModuleSections(game) {
  const sections = {};
  const run = (name, id, need, build) => {
    const {mod, api} = activeApi(game, id);
    const head = {module_id: id, version: mod?.version ?? null};
    if (!mod?.active) { sections[name] = {...head, status: 'not available', reason: mod ? 'module is not active' : 'module is not installed', records: []}; return; }
    if (!api || need.some(fn => typeof fn(api) !== 'function')) { sections[name] = {...head, status: 'not available', reason: 'module has no export API (too old?)', records: []}; return; }
    try { sections[name] = {...head, status: 'ok', records: build(api).sort(byKey)}; }
    catch (error) { sections[name] = {...head, status: 'not available', reason: String(error?.message ?? error), records: []}; }
  };
  run('locations', 'ashen-gate-locations', [a => a.listLocations], api => api.listLocations().map(l => record('locations', l.id, l.name, l)));
  // Routes (GM records, endpoints by LOC id) when Locations has listRoutes (old 1.10.0+, every 0.18.0+). Otherwise not available.
  // Discovery, audience, the player-page key and the map-drawing binding are play/world state, not the definition.
  run('routes', 'ashen-gate-locations', [a => a.listRoutes], api => api.listRoutes().map(({viewKey, drawingUuid, state, audience, unknownPath, legs, legKmInEffect, ...r}) =>
    record('routes', r.id, r.name || r.id, {entity_type: 'Route', ...r})));
  run('quests', 'ashen-gate-quest-manager', [a => a.listQuests, a => a.getGMSource],
    api => api.listQuests().map(q => record('quests', q.id, q.name, {definitionStatus: q.definitionStatus, kind: q.kind, source: api.getGMSource(q.id)})));
  run('factions', 'ashen-gate-factions', [a => a.getFactions], api => api.getFactions().map(f => record('factions', f.id, f.name, f)));
  // Renown 0.11.0+: deities (GM gets source definitions; getFactions never lists them). Older Renown: listed as not available.
  run('deities', 'ashen-gate-factions', [a => a.getDeities], api => api.getDeities().map(d => record('deities', d.id, d.name, d)));
  run('skill_trees', 'ashen-gate-skill-trees', [a => a.listTrees], api => api.listTrees().map(t => record('skill_trees', t.id, t.name, t)));
  run('headquarters', 'ashen-gate-headquarters', [a => a.exportState], api => {
    const catalog = api.exportState()?.catalog;
    if (!Array.isArray(catalog)) throw new Error('no facility catalog in the exported state');
    return catalog.map(f => record('headquarters', f.id, f.name, f));
  });
  const {mod} = activeApi(game, 'ashen-gate-profession-ledger');
  sections.profession_ledger = {module_id: 'ashen-gate-profession-ledger', version: mod?.version ?? null,
    status: mod?.active ? 'no definitions to export' : 'not available',
    reason: 'Ledger progress is campaign state and is not exported; profession, recipe and perk definitions are the tagged world Items under "world".', records: []};
  return sections;
}
