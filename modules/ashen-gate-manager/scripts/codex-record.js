/**
 * Pure NPC Codex record helpers kept after the NPC Codex moved to Codex > People (0.104.0): the content validator
 * (scripts/validate-content.mjs, also run by the private repo's validate-all.mjs) checks `*.npc-codex.json` exports and NPC
 * `codex` blocks with these. Behaviour is identical to the pre-0.104.0 codex.js. No Foundry globals, no writes.
 */
import {normalizeState, isLinkId, REVEAL_FIELDS, LINK_PREFIXES} from './legacy-codex-backup.js';

export {isLinkId, REVEAL_FIELDS, LINK_PREFIXES};
export const CODEX_EXPORT_SCHEMA = 'ag-npc-codex-export/0.1';

/** Plan a reveals restore from a Codex export. Returns {apply:[{id,state}], missing:[id], errors:[]}. */
export function planRevealsImport(file, knownIds = []) {
  const errors = [];
  if (!file || typeof file !== 'object') return {apply: [], missing: [], errors: ['Not a JSON object.']};
  if (file.schema_version !== CODEX_EXPORT_SCHEMA) errors.push(`schema_version must be ${CODEX_EXPORT_SCHEMA}.`);
  const reveals = file.reveals && typeof file.reveals === 'object' && !Array.isArray(file.reveals) ? file.reveals : null;
  if (!reveals) errors.push('reveals must be an object keyed by NPC id.');
  if (errors.length) return {apply: [], missing: [], errors};
  const known = new Set(knownIds), apply = [], missing = [];
  for (const [id, raw] of Object.entries(reveals)) {
    if (!known.has(id)) { missing.push(id); continue; }
    apply.push({id, state: normalizeState(raw && typeof raw === 'object' ? raw : {})});
  }
  return {apply, missing, errors};
}
