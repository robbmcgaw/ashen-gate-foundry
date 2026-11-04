import {keptEdit} from './kept-edits.js';
import {normalizeType, upgradeEffectChanges, liveEffectValue} from './item-effects.js';
/**
 * Package-owned ActiveEffects on an Actor's embedded Items (0.110.0). Pure; Import and Sync share it.
 *
 * Creating an Actor writes its Items' `effects` as the package gives them, with the package's own `_id` (the activities
 * link to them as system.activities.<id>.effects = [{_id}]). Updating an existing Actor used to skip `effects`, so such an
 * Actor never received a new effect. The identity is that same `_id`; nothing else is matched, and nothing is invented.
 *
 * Per package effect on a package-owned embedded Item:
 *  - the live Item has no effect with that `_id`: added (whatever the last-import baseline says);
 *  - it has one: each field Manager compares (name, img, description, disabled, transfer, statuses, duration, changes) follows
 *    the three-way rule: equal = nothing; the package changed it since the last import = the package wins; the package did not
 *    change it but the live value differs = the GM's edit, kept and reported (Sync can opt in to the package value);
 *  - an effect the baseline never had, found live with the package's `_id`: kept (it is not known to be the package's).
 * A live effect the package lacks, an effect without a package `_id`, Actor-level effects and effects on Items the package did
 * not put there are never touched. Nothing here deletes anything.
 */
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
const same = (a, b) => JSON.stringify(sortKeys(a ?? null)) === JSON.stringify(sortKeys(b ?? null));
const leaves = (value, prefix = '', out = {}) => {
  if (isObj(value) && Object.keys(value).length) for (const [k, v] of Object.entries(value)) leaves(v, prefix ? `${prefix}.${k}` : k, out);
  else if (prefix) out[prefix] = value;
  return out;
};
/** A Foundry document id: 16 letters or digits. Only an effect with one can be matched or linked. */
export const EFFECT_ID = /^[A-Za-z0-9]{16}$/;
/** The id the preview and the opt-in use for one effect: the same for every Actor that carries the same Item. */
export const effectPath = (itemKey, effectId) => `item:${itemKey}:effect.${effectId}`;

/** The comparable leaves of a package effect: {'name': ..., 'changes': [...], 'duration.units': ...}. Nulls carry nothing and are left out. */
export function effectLeaves(e) {
  const d = {};
  if (typeof e?.name === 'string') d.name = e.name;
  for (const k of ['img', 'description']) if (typeof e?.[k] === 'string') d[k] = e[k];
  for (const k of ['disabled', 'transfer']) if (typeof e?.[k] === 'boolean') d[k] = e[k];
  if (Array.isArray(e?.statuses)) d.statuses = [...e.statuses].sort();
  if (isObj(e?.duration)) d.duration = e.duration;
  if (Array.isArray(e?.changes)) d.changes = e.changes.filter(isObj).map(c => ({key: String(c.key ?? '').trim(), type: normalizeType(own(c, 'type') ? c.type : c.mode), value: String(c.value ?? ''), priority: Number.isFinite(c.priority) ? c.priority : null}));
  return Object.fromEntries(Object.entries(leaves(d)).filter(([, v]) => v !== null && v !== undefined));
}
const liveLeaf = (raw, path) => { const v = liveEffectValue(raw, path); return path === 'statuses' && Array.isArray(v) ? [...v].sort() : v; };
const fieldLabel = path => path.replace(/^duration\./, 'duration ');

/**
 * The decision for one embedded Item's package effects. `def` is the package Item, `liveItem` the world Item (toObject data),
 * `baseDef` the package Item at the last import (or undefined), `optIn(effectPath)` whether the GM chose the package value.
 * Returns {create: [effect data], update: [{_id, ...fields}], kept: [{path, id, name, live, incoming}], opted: [same],
 *          skipped: [names without a usable _id], added, updated}.
 */
export function planEmbeddedEffects(def, liveItem, baseDef, itemKey, optIn = () => false) {
  const out = {create: [], update: [], kept: [], opted: [], skipped: [], added: 0, updated: 0};
  const defs = (Array.isArray(def?.effects) ? def.effects : []).filter(isObj);
  if (!defs.length) return out;
  const live = (Array.isArray(liveItem?.effects) ? liveItem.effects : []).filter(isObj);
  const base = (Array.isArray(baseDef?.effects) ? baseDef.effects : []).filter(isObj);
  const seen = new Set();
  for (const e of defs) {
    const id = e._id;
    if (typeof id !== 'string' || !EFFECT_ID.test(id)) { out.skipped.push(typeof e.name === 'string' ? e.name : '(unnamed)'); continue; }
    if (seen.has(id)) continue;
    seen.add(id);
    const raw = live.find(x => x._id === id);
    if (!raw) { out.create.push(structuredClone(upgradeEffectChanges([e])[0])); out.added++; continue; }
    const was = base.find(x => x._id === id), old = was ? effectLeaves(was) : null;
    const patch = {}, kept = {}, edited = [];
    for (const [path, incoming] of Object.entries(effectLeaves(e))) {
      const cur = liveLeaf(raw, path);
      if (same(cur, incoming)) continue;
      if (!old) { kept[path] = {live: cur, incoming}; continue; }                    // not known to be the package's
      if (own(old, path) && same(old[path], incoming)) { kept[path] = {live: cur, incoming}; continue; } // GM edit; package unchanged
      patch[path] = incoming;
      if (own(old, path) && !same(cur, old[path])) edited.push(path);
    }
    const keptPaths = Object.keys(kept), path = effectPath(itemKey, id);
    if (keptPaths.length) {
      const entry = {path, id, name: e.name, live: Object.fromEntries(keptPaths.map(p => [fieldLabel(p), kept[p].live ?? null])), incoming: Object.fromEntries(keptPaths.map(p => [fieldLabel(p), kept[p].incoming]))};
      if (optIn(path)) { for (const p of keptPaths) patch[p] = kept[p].incoming; out.opted.push(entry); }
      else out.kept.push(entry);
    }
    if (Object.keys(patch).length) { out.update.push({_id: id, ...patch}); out.updated++; }
  }
  return out;
}
/** The kept-edit row for one effect (label: "<effect> effect on <Item>"). `use` is true when the package value was chosen. */
export function effectKeptEdit(itemKey, entry, show, use = false) {
  const label = `${entry.name} effect on ${itemKey.replace(/^[^:]*:/, '').replace(/#(\d+)$/, ' #$1')}`;
  return {...keptEdit(entry.path, entry.live, entry.incoming, show, use), label};
}
/** The preview words for a plan's effect work ("2 effects added, 1 updated") or ''. */
export function effectsWords(created, updated) {
  const parts = [];
  if (created) parts.push(`${created} added`);
  if (updated) parts.push(`${updated} updated`);
  return parts.length ? `effects ${parts.join(', ')}` : '';
}
/** "Added effects" for the rows that filled in a missing one. */
export const addedEffectsNote = created => created ? 'Added effects' : '';

/**
 * Writes the effects of one Actor update (GM checks happen in the callers). `ops` is [{_id: itemId, create, update}].
 * Effects are embedded documents of their Item; a created effect keeps its package `_id` (activity links point at it).
 * Returns {created, updated}.
 */
export async function applyEmbeddedEffects(doc, ops = [], options = () => ({})) {
  let created = 0, updated = 0;
  for (const op of ops) {
    const item = doc.items?.get?.(op._id);
    if (!item) throw new Error(`Item ${op._id} is no longer on the Actor; run the update again.`);
    if (op.create?.length) { await item.createEmbeddedDocuments('ActiveEffect', structuredClone(op.create), {...options(), keepId: true}); created += op.create.length; }
    if (op.update?.length) { await item.updateEmbeddedDocuments('ActiveEffect', structuredClone(op.update), options()); updated += op.update.length; }
  }
  return {created, updated};
}
