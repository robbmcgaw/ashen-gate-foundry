/**
 * Legacy NPC Codex state, READ ONLY (Manager 0.104.0). The NPC Codex moved to Codex > People (Ashen Gate | Codex, `api.people`).
 * This file only exists so the world backup can still write the `npc_codex` layer when Codex is missing or too old to supply it
 * (github-backup.js asks `api.people.backupLayer()` first). It reads `flags.ashen-gate-manager.codex` and the stored NPC definition,
 * and never writes, edits or deletes either. Pure model, no Foundry globals except through the `game` handed to legacyBackupLayer.
 */
export const CODEX_FLAG = 'codex';
/** The old world setting (kept registered and stored, never read or written by Manager any more). */
export const CODEX_ACCESS_SETTING = 'codexPlayerAccess';
export const CODEX_STATE_VERSION = 1;
export const REVEAL_FIELDS = Object.freeze(['role', 'status', 'appearance', 'signature_line', 'wants', 'knows', 'learned', 'links']);
export const EDIT_FIELDS = Object.freeze(['name', 'role', 'appearance', 'signature_line', 'wants', 'knows', 'portrayal', 'session_role', 'gm_notes']);
export const EDIT_LIMITS = Object.freeze({name: 200, role: 400, gm_notes: 8000});
export const EDIT_LIMIT_DEFAULT = 4000;
const editLimit = key => EDIT_LIMITS[key] ?? EDIT_LIMIT_DEFAULT;
export const STATUS_VALUES = Object.freeze(['alive', 'deceased', 'unknown']);
export const DEFAULT_STATUS = 'alive';
export const normalizeStatus = v => STATUS_VALUES.includes(v) ? v : DEFAULT_STATUS;
export const LINK_PREFIXES = Object.freeze(['LOC', 'FAC', 'FACTION', 'RENOWN', 'DEITY', 'QUEST', 'ORDER', 'CONTRACT', 'NPC']);
const ID_RE = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/;

const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
const uniq = list => [...new Set(list)];

export function isNpcDefinition(def) {
  return Boolean(def && typeof def === 'object' && def.entity_type === 'NPC' && typeof def.id === 'string');
}
export function isLinkId(id) {
  return typeof id === 'string' && ID_RE.test(id) && LINK_PREFIXES.includes(id.split('-')[0]);
}
export function emptyRule() { return {party: false, actors: []}; }
export function normalizeRule(raw) {
  if (raw === 'party') return {party: true, actors: []};
  if (!raw || typeof raw !== 'object') return emptyRule();
  return {party: Boolean(raw.party), actors: Array.isArray(raw.actors) ? uniq(raw.actors.filter(a => typeof a === 'string' && a)) : []};
}
export function ruleMode(rule) {
  const r = normalizeRule(rule);
  return r.party ? 'party' : r.actors.length ? 'actors' : 'hidden';
}
export function knowsRule(rule, actorIds = []) {
  const r = normalizeRule(rule);
  return r.party || actorIds.some(id => r.actors.includes(id));
}

/**
 * Saved state, or the record's codex.default_reveal when nothing is saved yet. Unknown keys are dropped.
 * default_reveal: {discovery: 'hidden'|'party', fields: {role: 'party', ...}}. Only used before the GM saves anything.
 */
export function normalizeState(raw, def = null) {
  const saved = raw && typeof raw === 'object' && !Array.isArray(raw);
  const dflt = !saved && def?.codex?.default_reveal && typeof def.codex.default_reveal === 'object' ? def.codex.default_reveal : {};
  const src = saved ? raw : {discovery: dflt.discovery, fields: dflt.fields};
  const fields = {};
  for (const key of REVEAL_FIELDS) fields[key] = normalizeRule(src.fields?.[key]);
  return {
    version: CODEX_STATE_VERSION,
    discovery: normalizeRule(src.discovery),
    fields,
    learned: str(saved ? raw.learned : ''),
    links: uniq((saved && Array.isArray(raw.links) ? raw.links : []).filter(isLinkId)),
    notes: str(saved ? raw.notes : ''),
    status: normalizeStatus(saved ? raw.status : undefined),
    edits: normalizeEdits(saved ? raw.edits : undefined)
  };
}
const nl = v => str(v).replace(/\r\n?/g, '\n');
/** Stored edits: only EDIT_FIELDS, only strings, cut to the field's cap. A blank name is not an edit. */
export function normalizeEdits(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const key of EDIT_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key) || typeof raw[key] !== 'string') continue;
    const text = nl(raw[key]).slice(0, editLimit(key));
    if (key === 'name' && !text.trim()) continue;
    out[key] = text;
  }
  return out;
}
/** The pack record's text for an editable field, as the editor shows it (gm_notes: one note per line). The name falls back to the Actor name. */
export function packTextOf(npc, key) {
  const def = npc?.def ?? {};
  const v = def[key];
  if (key === 'gm_notes') return (Array.isArray(v) ? v.map(str).filter(Boolean) : str(v) ? [str(v)] : []).join('\n');
  if (key === 'name') return str(v) || str(npc?.name);
  return nl(v);
}
/** What the Codex shows for an editable field: the world edit when there is one, else the pack text. */
export function effectiveText(npc, state, key) {
  const edits = state?.edits;
  return edits && Object.prototype.hasOwnProperty.call(edits, key) ? edits[key] : packTextOf(npc, key);
}
/** Display name everywhere the Codex names an NPC. */
export const displayName = (npc, state = normalizeState(npc?.state, npc?.def)) => effectiveText(npc, state, 'name') || 'Unnamed NPC';


/**
 * 0.96.0: the Codex layer for the world backup (`npc_codex` in manager-edits.json), an additive key beside `records` and `world_only`.
 * Per NPC that has saved Codex state: edits, status, learned, notes, GM-added links, discovery and per-field reveals. GM file only.
 * Actor ids in reveals are world-local; `actor_names` names them. Sorted by id so a re-run changes only what changed.
 */
export function buildCodexBackupLayer(npcs, characters = []) {
  const name = id => characters.find(c => c.id === id)?.name ?? null;
  return [...npcs].filter(n => n.state && typeof n.state === 'object').sort((a, b) => str(a.def?.id).localeCompare(str(b.def?.id))).map(n => {
    const state = normalizeState(n.state, n.def);
    const ids = uniq([...state.discovery.actors, ...Object.values(state.fields).flatMap(r => r.actors)]);
    return {
      id: n.def.id, name: displayName(n, state), pack_name: packTextOf(n, 'name'), status: state.status,
      edits: state.edits, learned: state.learned, notes: state.notes, links: state.links,
      discovery: state.discovery, reveals: state.fields,
      actor_names: Object.fromEntries(ids.map(id => [id, name(id)]).filter(([, v]) => v))
    };
  });
}

/** GM only, read only: the legacy `npc_codex` layer from Manager's own flags (the fallback when Codex cannot supply People). */
export function legacyBackupLayer({game, moduleId}) {
  if (!game.user?.isGM) throw new Error('Only a GM can read the NPC Codex layer.');
  const actors = game.actors?.contents ?? [];
  const npcs = actors.filter(a => isNpcDefinition(a.getFlag?.(moduleId, 'source')?.definition) && !a.getFlag(moduleId, 'lifecycle')?.archived)
    .map(a => ({def: a.getFlag(moduleId, 'source')?.definition, state: a.getFlag(moduleId, CODEX_FLAG) ?? null, name: a.name}));
  const characters = actors.filter(a => a.type === 'character' && a.hasPlayerOwner).map(a => ({id: a.id, name: a.name}));
  return buildCodexBackupLayer(npcs, characters);
}
