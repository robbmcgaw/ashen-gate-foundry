/**
 * Specialist file hand-off. Manager recognises a specialist module's own file by its shape and passes it to that
 * module's public, GM-only import API (feature-detected, like location-handoff.js). The owning module keeps
 * ownership of its data; Manager only previews and forwards. Existing records are kept unless the module can update.
 */
import {plural} from './labels.js';

const isObj = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export const SPECIALISTS = Object.freeze({
  quests: {kind: 'Quest', label: 'Quest Log', moduleId: 'ashen-gate-quest-manager', preview: 'previewQuestImport', run: 'importQuests', canUpdate: true},
  'skill-trees': {kind: 'Skill Tree', label: 'Skill Trees', moduleId: 'ashen-gate-skill-trees', preview: 'previewTreeImport', run: 'importTrees', canUpdate: true},
  headquarters: {kind: 'Facility', label: 'Headquarters', moduleId: 'ashen-gate-headquarters', preview: 'previewFacilityImport', run: 'importFacilities', canUpdate: false},
  factions: {kind: 'Faction', label: 'Renown', moduleId: 'ashen-gate-factions', preview: 'previewFactionsImport', run: 'importFactions', canUpdate: true},
  // 0.39.0: the Strain config (band names, Backfire schedule) goes to Ashen Gate | Cinders' api.strain. It never changes a character's Strain.
  strain: {kind: 'Strain config', label: 'Strain (Cinders)', moduleId: 'ashen-gate-cinders', apiPath: 'strain', preview: 'previewConfigImport', run: 'importConfig', canUpdate: false}
});
export const STRAIN_CONFIG_SCHEMA = 'ag-strain-config/0.1';
export const STRAIN_CONFIG_ID = 'STRAIN-CONFIG';

/** Renown 0.11.0+ marks each preview row 'faction' or 'deity' (ag-factions-source-export/0.4); other rows keep the specialist's kind. */
const ROW_KINDS = {deity: 'Deity', faction: 'Faction', decoration: 'Decoration'};
const rowKind = (spec, kind) => ROW_KINDS[kind] ?? spec.kind;

const QUEST_SCHEMAS = ['ag-quest-source/0.1', 'ag-source-records/0.1'];
const allType = (list, type) => list.length > 0 && list.every(r => r?.entity_type === type);
/** Headquarters files may mix Facility and Decoration records (Headquarters 0.21.0+). */
const HQ_TYPES = ['Facility', 'Decoration'];
const allOf = (list, types) => list.length > 0 && list.every(r => types.includes(r?.entity_type));

/** Which specialist module a file belongs to, judged by shape only; null when it is not one. */
export function detectSpecialistFile(input) {
  if (Array.isArray(input)) return allOf(input, HQ_TYPES) ? 'headquarters' : null;
  if (!isObj(input) || input.manifest !== undefined) return null;
  if (Array.isArray(input.trees) && /^ag-skill-trees\//.test(String(input.schema ?? ''))) return 'skill-trees';
  if (input.schema === STRAIN_CONFIG_SCHEMA) return 'strain';
  if (Array.isArray(input.definitions) && /^ag-factions-/.test(String(input.schema_version ?? ''))) return 'factions';
  if (QUEST_SCHEMAS.includes(input.schema_version) && Array.isArray(input.records) && allType(input.records, 'Objective')) return 'quests';
  if (Array.isArray(input.records) && allOf(input.records, HQ_TYPES) && input.schema_version === undefined) return 'headquarters';
  return null;
}

/** Number of records the file carries, for the preview header. */
export function specialistCount(kind, input) {
  if (kind === 'strain') return 1;
  const list = kind === 'skill-trees' ? input.trees : kind === 'factions' ? input.definitions : Array.isArray(input) ? input : input.records;
  return Array.isArray(list) ? list.length : 0;
}

/** The module's API when it is active and new enough to import; otherwise null. */
export function specialistApi(game, kind) {
  const spec = SPECIALISTS[kind];
  const mod = game?.modules?.get?.(spec.moduleId);
  const api = mod?.active ? (spec.apiPath ? mod.api?.[spec.apiPath] : mod.api) : null;
  return api && typeof api[spec.preview] === 'function' && typeof api[spec.run] === 'function' ? api : null;
}

/**
 * Whether the module behind `api` can update records that already exist. Renown 0.18.0 and later say so in api.importOptions;
 * an older Renown only adds, so it is handed the file in skip mode and the preview says it needs an update.
 */
export function updatesExisting(kind, api) {
  const spec = SPECIALISTS[kind];
  if (!spec.canUpdate) return false;
  if (kind !== 'factions') return true;
  return Boolean(api?.importOptions?.modes?.includes?.('update'));
}
export const RENOWN_OLD_NOTE = 'Renown needs an update to refresh existing factions and deities';
/** The options handed to a specialist's preview/import: only modules that can update get a mode; Renown also gets overwriteEdited. */
export function importOptions(kind, api, {updateExisting = false, overwriteEdited = false} = {}) {
  if (!updatesExisting(kind, api)) return undefined;
  return kind === 'factions' ? {mode: updateExisting ? 'update' : 'skip', overwriteEdited: Boolean(updateExisting && overwriteEdited)}
    : {mode: updateExisting ? 'update' : 'skip'};
}

/** Plain description of what a rejected file looks like and where it should go. */
export function describeUnrecognized(input) {
  const fix = 'Manager imports its own package (a manifest plus records), or a Quest, Skill Tree, Strain config, Headquarters facility and decoration or Factions file.';
  if (Array.isArray(input)) {
    const types = [...new Set(input.map(r => r?.entity_type ?? typeof r))].slice(0, 5).join(', ') || 'empty';
    return `This file is a list of ${plural(input.length, 'item')} (types: ${types}). ${fix} Facility and Decoration records belong to Headquarters; this list is not one.`;
  }
  if (!isObj(input)) return `This file's top level is ${input === null ? 'null' : typeof input}, not an object or list. ${fix}`;
  const keys = Object.keys(input).slice(0, 10).join(', ') || '(none)';
  const schema = input.schema_version ?? input.schema ?? input.manifest?.schema_version;
  const head = `This file has top-level keys: ${keys}${schema ? `; schema ${schema}` : ''}.`;
  if (Array.isArray(input.records)) {
    const types = [...new Set(input.records.map(r => r?.entity_type ?? typeof r))].slice(0, 5).join(', ') || 'none';
    const owner = types === 'Objective' ? ` Objective records belong to Quest Log, but its schema_version must be ${QUEST_SCHEMAS.join(' or ')}.`
      : /^(Facility|Decoration)(, (Facility|Decoration))?$/.test(types) ? ' Facility and Decoration records belong to Headquarters, but a schema_version is not expected on that file.' : '';
    return `${head} It has ${plural(input.records.length, 'record')} of type ${types} but no manifest, so it is not a Manager package.${owner} ${fix}`;
  }
  if (Array.isArray(input.trees)) return `${head} trees[] belongs to Skill Trees, whose schema must start with ag-skill-trees/. ${fix}`;
  if (Array.isArray(input.definitions)) return `${head} definitions[] belongs to Renown, whose schema_version must start with ag-factions-. ${fix}`;
  return `${head} ${fix}`;
}

/** Skill Trees (0.23.0+) describe each new tree in `summary`; show it when present, otherwise the plain line (older versions have none). */
const newReason = (kind, spec, row) => kind === 'skill-trees' && typeof row.summary === 'string' && row.summary.trim()
  ? row.summary.trim() : `New; imported through ${spec.label}.`;

/** Preview rows (Manager import-table shape) for a specialist file. */
export function planSpecialist(kind, input, api, {updateExisting = false, overwriteEdited = false} = {}) {
  const spec = SPECIALISTS[kind];
  if (!api) return {errors: [], rows: [{id: spec.moduleId, name: spec.label, kind: spec.kind, lifecycle: '', action: 'skipped',
    reason: `${spec.label} is not active (or too old to import): enable or update it to import this file.`, patch: {}}]};
  const old = kind === 'factions' && !updatesExisting(kind, api);
  const result = api[spec.preview](input, importOptions(kind, api, {updateExisting, overwriteEdited}));
  const rows = result.rows.map(r => {
    const action = r.action === 'new' ? 'create' : r.action === 'update' ? 'update' : 'skipped';
    const reason = action === 'create' ? newReason(kind, spec, r)
      : old && action === 'skipped' && /already/i.test(r.reason ?? '') ? `${RENOWN_OLD_NOTE}. ${r.reason}` : r.reason;
    // Renown (0.18.0+) reports 'kept' for a definition edited in the world since its last import: Sync counts it as kept: edited.
    return {id: r.id, name: r.name, kind: rowKind(spec, r.kind), lifecycle: '', action, patch: {}, reason,
      ...(r.action === 'kept' ? {keptEdited: true} : {}), ...(r.action === 'unchanged' ? {unchanged: true} : {}),
      ...(r.no_longer_defined?.length ? {noLongerDefined: r.no_longer_defined} : {})};
  });
  return {errors: result.errors ?? [], rows, notes: old && rows.some(r => r.action === 'skipped') ? [`${RENOWN_OLD_NOTE}; until then the file only adds new records.`] : []};
}

/** The part of the file that covers only the chosen record ids. */
export function filterSpecialist(kind, input, ids) {
  if (kind === 'strain') return input; // one config, no records to pick
  const keep = new Set(ids);
  const pick = list => list.filter(r => keep.has(r?.id));
  if (kind === 'skill-trees') return {...input, trees: pick(input.trees)};
  if (kind === 'factions') return {...input, definitions: pick(input.definitions),
    ...(Array.isArray(input.starting_state) ? {starting_state: input.starting_state.filter(s => keep.has(s?.faction_id))} : {})};
  if (Array.isArray(input)) return pick(input);
  return {...input, records: pick(input.records)};
}

/** Sends the chosen records to the owning module in one call and turns its report into import-log results. */
export async function applySpecialist(kind, input, api, {ids, updateExisting = false, overwriteEdited = false} = {}) {
  const spec = SPECIALISTS[kind];
  const chosen = ids ? [...ids] : [];
  const fail = (list, message) => list.map(id => ({id, kind: spec.kind, action: 'create', status: 'error', message}));
  if (!api) return chosen.map(id => ({id, kind: spec.kind, status: 'skipped', message: `${spec.label} is not active: enable it.`}));
  if (!chosen.length) return [];
  let report;
  try { report = await api[spec.run](filterSpecialist(kind, input, chosen), importOptions(kind, api, {updateExisting, overwriteEdited})); }
  catch (error) { return fail(chosen, String(error?.message ?? error)); }
  const idOf = x => typeof x === 'string' ? x : x.id;
  const created = report.created ?? report.added ?? [];
  const results = [
    ...created.map(x => ({id: idOf(x), kind: spec.kind, action: 'create', status: 'ok'})),
    ...(report.updated ?? []).map(x => ({id: idOf(x), kind: spec.kind, action: 'update', status: 'ok'})),
    ...(report.skipped ?? []).map(s => ({id: s.id, kind: spec.kind, status: 'skipped', message: s.reason})),
    ...(report.failed ?? []).map(s => ({id: s.id, kind: spec.kind, action: 'create', status: 'error', message: s.reason}))
  ];
  for (const note of report.notes ?? []) results.push({id: spec.moduleId, kind: spec.kind, status: 'note', message: note});
  for (const warning of report.warnings ?? []) results.push({id: spec.moduleId, kind: spec.kind, status: 'warning', message: warning});
  if (report.missingActors?.length) results.push({id: spec.moduleId, kind: spec.kind, status: 'skipped',
    message: `No character named: ${report.missingActors.join(', ')}. Import the Manager package first; their personal Renown was skipped.`});
  return results;
}
