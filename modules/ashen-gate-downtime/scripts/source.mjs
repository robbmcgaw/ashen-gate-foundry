/**
 * ag-downtime-source/0.1: the activity records this module imports (its own format; General Manager does not import it).
 * Pure: no Foundry globals. The validator REFUSES a bad record with a per-record reason and never repairs it
 * (no trimming of messy text, no guessing a missing value). Optional text fields default to empty, nothing else is defaulted.
 *
 *   { "schema_version": "ag-downtime-source/0.1",
 *     "package": { "id": "DT-PKG-EXAMPLE", "name": "..." },
 *     "activities": [ { id, status, name, kind, slots, gold, pay_source, requires_approval, visibility,
 *                       summary?, description?, category?, outcome_text?, adapter? } ] }
 */
import {SOURCE_SCHEMA, KINDS, PAY_SOURCES, VISIBILITIES, LIMITS} from './constants.mjs';

export const ACTIVITY_ID = /^DT-ACT-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const PACKAGE_ID = /^DT-PKG-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const ADAPTER = /^[a-z0-9-]+\.[a-z0-9-]+$/;
export const STATUSES = Object.freeze(['draft', 'approved']);
const REQUIRED = ['id', 'status', 'name', 'kind', 'slots', 'gold', 'pay_source', 'requires_approval', 'visibility'];
const OPTIONAL_TEXT = ['summary', 'description', 'category', 'outcome_text'];
const KNOWN = new Set([...REQUIRED, ...OPTIONAL_TEXT, 'adapter']);
const plain = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const TEXT_LIMITS = {name: LIMITS.maxName, summary: 200, description: LIMITS.maxText, category: 40, outcome_text: LIMITS.maxText};

/** Plain text only: no markup, no leading/trailing space (we refuse it, we do not trim it). */
function textProblem(field, value, {required = false} = {}) {
  if (typeof value !== 'string') return `${field} must be text.`;
  if (required && !value.trim()) return `${field} is required.`;
  if (value !== value.trim()) return `${field} has leading or trailing spaces; fix the text.`;
  if (/[<>]/.test(value)) return `${field} must be plain text (no < or > markup).`;
  if (value.length > (TEXT_LIMITS[field] ?? LIMITS.maxText)) return `${field} is longer than ${TEXT_LIMITS[field] ?? LIMITS.maxText} characters.`;
  return '';
}

/** Problems with one activity record, each starting with the record id. Empty array means valid. */
export function validateActivity(rec, {where = ''} = {}) {
  const at = plain(rec) && typeof rec.id === 'string' && rec.id ? rec.id : where || 'activity';
  const errors = [];
  const bad = msg => errors.push(`${at}: ${msg}`);
  if (!plain(rec)) { bad('must be an object.'); return errors; }
  for (const key of Object.keys(rec)) if (!KNOWN.has(key)) bad(`unknown field "${key}" (the record is closed; remove it).`);
  for (const key of REQUIRED) if (!(key in rec)) bad(`${key} is required (use null where the GM should be asked).`);
  if ('id' in rec && !(typeof rec.id === 'string' && ACTIVITY_ID.test(rec.id))) bad('id must look like DT-ACT-SOMETHING (upper case letters, digits, hyphens).');
  if ('status' in rec && !STATUSES.includes(rec.status)) bad(`status must be one of ${STATUSES.join(', ')}.`);
  if ('name' in rec) { const p = textProblem('name', rec.name, {required: true}); if (p) bad(p); }
  for (const key of OPTIONAL_TEXT) if (key in rec) { const p = textProblem(key, rec[key]); if (p) bad(p); }
  if ('kind' in rec && !KINDS.includes(rec.kind)) bad(`kind must be one of ${KINDS.join(', ')}.`);
  if ('slots' in rec && rec.slots !== null && !(Number.isSafeInteger(rec.slots) && rec.slots >= 1 && rec.slots <= LIMITS.maxSlots)) bad(`slots must be null (the player proposes it) or a whole number from 1 to ${LIMITS.maxSlots}.`);
  if ('gold' in rec && rec.gold !== null && !(typeof rec.gold === 'number' && Number.isFinite(rec.gold) && rec.gold >= 0 && rec.gold <= 1e9)) bad('gold must be null (the GM is asked at approval) or a number of 0 or more.');
  if ('pay_source' in rec && !PAY_SOURCES.includes(rec.pay_source)) bad(`pay_source must be one of ${PAY_SOURCES.join(', ')}.`);
  if ('requires_approval' in rec && rec.requires_approval !== null && typeof rec.requires_approval !== 'boolean') bad('requires_approval must be true, false or null (follow the module setting).');
  if ('visibility' in rec && !VISIBILITIES.includes(rec.visibility)) bad(`visibility must be one of ${VISIBILITIES.join(', ')}.`);
  if ('adapter' in rec && rec.adapter !== null && !(typeof rec.adapter === 'string' && ADAPTER.test(rec.adapter))) bad('adapter must be null or look like module.action.');
  if (rec.kind === 'crafting' && rec.slots !== null) bad('a crafting activity takes its time from the effort the player picks (Short, Long or Extended), so slots must be null.');
  if (rec.kind === 'scribing' && (rec.slots !== null || rec.gold !== null)) bad('a scribing activity takes its time and gold from GM Setup, so slots and gold must be null.');
  return errors;
}

/** The record as stored: optional text defaults to empty and adapter to null. Call only on a validated record. */
export function normalizeActivity(rec) {
  return {
    id: rec.id, status: rec.status, name: rec.name, summary: rec.summary ?? '', description: rec.description ?? '', category: rec.category ?? '',
    kind: rec.kind, slots: rec.slots, pay_source: rec.pay_source, gold: rec.gold, requires_approval: rec.requires_approval,
    outcome_text: rec.outcome_text ?? '', visibility: rec.visibility, adapter: rec.adapter ?? null,
  };
}

/** Validates a whole package. Returns {errors, notes, records} (records only when there are no errors). */
export function validateSource(data) {
  const errors = [], notes = [];
  if (!plain(data)) return {errors: ['The file must be one JSON object.'], notes, records: []};
  for (const key of Object.keys(data)) if (!['schema_version', 'package', 'activities'].includes(key)) errors.push(`unknown top-level field "${key}".`);
  if (data.schema_version !== SOURCE_SCHEMA) errors.push(`schema_version must be "${SOURCE_SCHEMA}".`);
  if (!plain(data.package)) errors.push('package is required: {"id": "DT-PKG-...", "name": "..."}.');
  else {
    for (const key of Object.keys(data.package)) if (!['id', 'name'].includes(key)) errors.push(`package: unknown field "${key}".`);
    if (!(typeof data.package.id === 'string' && PACKAGE_ID.test(data.package.id))) errors.push('package.id must look like DT-PKG-SOMETHING.');
    const p = textProblem('package.name', data.package.name, {required: true});
    if (p) errors.push(p);
  }
  if (!Array.isArray(data.activities) || !data.activities.length) errors.push('activities must be a non-empty list.');
  else if (data.activities.length > LIMITS.maxActivities) errors.push(`activities has more than ${LIMITS.maxActivities} records; split the file.`);
  else {
    const seen = new Set();
    data.activities.forEach((rec, i) => {
      errors.push(...validateActivity(rec, {where: `activities[${i}]`}));
      if (plain(rec) && typeof rec.id === 'string') {
        if (seen.has(rec.id)) errors.push(`${rec.id}: id is used twice in this file.`);
        seen.add(rec.id);
      }
    });
  }
  return {errors, notes, records: errors.length ? [] : data.activities.map(normalizeActivity)};
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Preview of an import against the current library ({id: record}). Never touches periods, requests or the log.
 * Returns {ok, errors, items: [{id, name, action: 'add'|'update'|'same'}], records}.
 */
export function planImport(data, library = {}) {
  const {errors, records} = validateSource(data);
  if (errors.length) return {ok: false, errors, items: [], records: []};
  const items = records.map(r => ({id: r.id, name: r.name, action: !library[r.id] ? 'add' : same(library[r.id], r) ? 'same' : 'update'}));
  return {ok: true, errors: [], items, records};
}

/** The library after applying a plan: records are added or replaced by id; nothing is removed. */
export function applyPlan(plan, library = {}) {
  if (!plan?.ok) throw new Error('The import has errors; nothing was changed.');
  const next = {...library};
  for (const r of plan.records) next[r.id] = r;
  return next;
}
