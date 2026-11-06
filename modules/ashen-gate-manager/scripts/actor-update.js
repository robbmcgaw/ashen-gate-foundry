import {plural} from './labels.js';
import {MODULE_ID, planRecord, flatten, getPath, equal, isPlainObject, baselineFields} from './core.js';
import {normalFormOfData, lazyForm, matchesNormal} from './normal-form.js';
import {withSourceLabel} from './source-label.js';
import {canonicalDefinition, replacingSourceFlag} from './source-projection.mjs';
import {isArtPath, artDecision, artLabel, artSentence} from './art-fields.js';
import {keptEdit, keptSentence} from './kept-edits.js';
import {planItemFlags, itemFlagPath, addedFlagsNote} from './item-flags.js';
import {planEmbeddedEffects, effectKeptEdit, effectsWords, addedEffectsNote, applyEmbeddedEffects} from './actor-item-effects.js';
export {ITEM_FLAG_NAMESPACES, itemFlagLeaves, itemFlagPath, parseItemFlagPath, planItemFlags, addedFlagsNote} from './item-flags.js';
export {planEmbeddedEffects, effectPath, effectLeaves, effectKeptEdit, applyEmbeddedEffects} from './actor-item-effects.js';
/**
 * Opt-in update of existing Actors on re-import (0.19.0).
 * An Actor is matched only by the canonical id in Manager's source flag, never by name.
 * Only definition fields the package owns are written: name, img (if the package gives one),
 * the prototypeToken values the package defines, and embedded Items the package put there.
 * system data (HP, XP, level, …), Actor-level effects/conditions (0.110.0: the package's own effects on its embedded Items are carried), player-added Items, folder, ownership and
 * every other module's flags are never touched.
 */
export const ITEM_FLAG = 'packageItem';      // on embedded Items Manager owns: the package item key
export const ACTOR_ITEMS_FLAG = 'actorItems'; // on Actors whose package Items are all marked
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// Embedded Item values that are play state, never definition.
export const ITEM_PLAY_STATE = new Set(['system.quantity', 'system.equipped', 'system.attuned', 'system.identified',
  'system.prepared', 'system.preparation.prepared', 'system.uses.spent', 'system.uses.value',
  'system.recharge.charged', 'system.hp.value', 'system.container']);
export const ITEM_SKIP = new Set(['_id', 'flags', 'effects', 'sort', 'folder', 'ownership', '_stats']);

/** Stable key per package Item: type and name, with #2, #3… for repeats. */
export function itemKeys(defs = []) {
  const seen = new Map();
  return defs.map(def => {
    const base = `${def?.type}:${def?.name}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  });
}
const isObjectLike = v => Boolean(v) && typeof v === 'object';
export const keyOf = item => item?.flags?.[MODULE_ID]?.[ITEM_FLAG] ?? null;
export const itemLeaves = def => flatten(Object.fromEntries(Object.entries(def).filter(([k]) => !ITEM_SKIP.has(k))));

/** Package-owned Actor leaf paths. */
export function ownedActorFields(data) {
  const owned = {name: data.name};
  if (own(data, 'img')) owned.img = data.img;
  if (isPlainObject(data.prototypeToken)) owned.prototypeToken = data.prototypeToken;
  return flatten(owned);
}

/**
 * World Actors bound to this record's canonical id. Name is never used. Only the flags are read, so a live Actor is read as it is:
 * toObject() deep-copies the whole Actor (items, effects, system), and this runs once per Actor per record.
 */
export function matchActors(record, actors, read = a => a.flags !== undefined ? a : a.toObject?.() ?? a) {
  return actors.filter(actor => read(actor)?.flags?.[MODULE_ID]?.source?.sourceId === record.id);
}

const show = value => {
  const text = JSON.stringify(value ?? null);
  return text.length > 120 ? '(long text)' : text;
};

/**
 * Preview decision for one Actor record. raws are the matched Actors' toObject() data.
 * Returns {action, reason, patch, changes}; patch is {fields, items:{create, update, adopt}, touched}.
 */
export function planActor(record, raws, {updateExisting = false, includeDrafts = false, sameNameUnmanaged = false, isBundled = () => false} = {}) {
  const base = planRecord(record, [], raws.length ? false : sameNameUnmanaged, includeDrafts);
  if (!raws.length || base.action !== 'create') return {...base, changes: []};
  if (raws.length > 1) return {action: 'blocked', reason: 'Two or more existing Actors share this permanent ID.', changes: []};
  if (!updateExisting) return {action: 'skipped', reason: 'Actor already exists; kept unchanged. Turn on "Update existing actors" to update its definition.', changes: []};
  const raw = raws[0], data = record.foundry.data;
  const baseline = baselineFields(raw.flags?.[MODULE_ID]?.source?.managedFields);
  if (!isPlainObject(baseline)) return {action: 'blocked', reason: 'No record of the last import on this Actor, so GM edits cannot be told apart from package changes. Update it by hand.', changes: []};
  if (raw.type !== data.type) return {action: 'blocked', reason: `Actor type differs (${raw.type} in the world, ${data.type} in the package).`, changes: []};

  const changes = [], notes = [], fields = {}, artKept = [], keptEdits = [];
  for (const [path, incoming] of Object.entries(ownedActorFields(data))) {
    const live = getPath(raw, path);
    if (equal(live, incoming)) continue;
    // 0.70.0 "art is always yours": a portrait, token image or ring the GM changed is kept, never replaced by an update.
    if (isArtPath(path) && artDecision(path, live, incoming, baseline) === 'keep') { artKept.push({path, label: artLabel(path, 'Actor'), live: show(live), package: show(incoming)}); continue; }
    if (own(baseline, path) && equal(baseline[path], incoming)) { keptEdits.push(keptEdit(path, live, incoming, show)); continue; } // GM edit; package unchanged (0.108.1: reported, not silent)
    if (typeof incoming === 'string' && isBundled(incoming)) {notes.push(`${path} points to ZIP artwork; not changed on update`); continue;}
    fields[path] = incoming;
    const gmEdit = own(baseline, path) && !equal(live, baseline[path]);
    changes.push(`${path}: ${show(live)} → ${show(incoming)}${gmEdit ? ' (replaces a GM edit)' : ''}`);
  }

  const defs = (Array.isArray(data.items) ? data.items : []).filter(isObjectLike), keys = itemKeys(defs);
  const baseDefs = (Array.isArray(baseline.items) ? baseline.items : []).filter(isObjectLike);
  const baseByKey = new Map(itemKeys(baseDefs).map((k, i) => [k, baseDefs[i]]));
  const liveItems = (Array.isArray(raw.items) ? raw.items : []).filter(item => item && typeof item === 'object');
  const marked = new Map(liveItems.filter(keyOf).map(item => [keyOf(item), item]));
  const unmarked = (type, name) => liveItems.filter(item => !keyOf(item) && item?.type === type && item.name === name);
  const legacy = !raw.flags?.[MODULE_ID]?.[ACTOR_ITEMS_FLAG];
  const items = {create: [], update: [], adopt: [], effects: []}, touched = [], flagsAdded = [];
  let effectsAdded = 0;
  defs.forEach((def, i) => {
    const key = keys[i], baseDef = baseByKey.get(key);
    let live = marked.get(key);
    // Actors imported before 0.19.0 have unmarked Items: adopt the one Manager created, if unambiguous.
    if (!live && legacy && baseDef) {
      const found = unmarked(baseDef.type, baseDef.name);
      if (found.length > 1) {notes.push(`item "${def.name}": ${found.length} unmarked copies on the Actor; left alone`); return;}
      if (found.length === 1) {live = found[0]; items.adopt.push({_id: live._id, key});}
    }
    if (!live) {
      if (baseDef) {notes.push(`item "${def.name}" is no longer on this Actor; not re-added`); return;}
      if (unmarked(def.type, def.name).length) {notes.push(`item "${def.name}": the Actor already has its own item with this name; not added`); return;}
      const copy = structuredClone(def);
      copy.flags = {...(copy.flags ?? {}), [MODULE_ID]: {...(copy.flags?.[MODULE_ID] ?? {}), [ITEM_FLAG]: key}};
      items.create.push(copy); touched.push(key);
      changes.push(`add item "${def.name}"`);
      return;
    }
    const baseLeaves = baseDef ? itemLeaves(baseDef) : {};
    const patch = {};
    // 0.108.2: allow-listed package-owned Item flags (Battle Sim multiattack, ...).
    const flagPlan = planItemFlags(def, live, baseDef);
    for (const w of flagPlan.write) {patch[w.path] = w.value; if (w.added) flagsAdded.push(w.path);}
    for (const k of flagPlan.kept) keptEdits.push(keptEdit(itemFlagPath(key, k.path), k.live, k.incoming, show));
    const itemNormal = lazyForm(() => normalFormOfData('Item', def)); // the Item as dnd5e itself stores it (normal-form.js)
    for (const [path, incoming] of Object.entries(itemLeaves(def))) {
      if (ITEM_PLAY_STATE.has(path)) continue;
      if (equal(getPath(live, path), incoming) || matchesNormal(itemNormal(), path, getPath(live, path), equal)) continue;
      if (own(baseLeaves, path) && equal(baseLeaves[path], incoming)) continue; // edited in Foundry; package unchanged
      patch[path] = incoming;
    }
    // 0.110.0: package-owned ActiveEffects on the embedded Item, matched by the package's effect _id (never deleted, never created for an Item the package did not put there).
    const fx = planEmbeddedEffects(def, live, baseDef, key); // no opt-in on Import: a kept edit is reported (Sync can replace it)
    effectsAdded += fx.added;
    for (const name of fx.skipped) notes.push(`item "${def.name}": effect "${name}" has no usable _id in the package; not carried`);
    for (const k of fx.kept) keptEdits.push(effectKeptEdit(key, k, show, false));
    if (fx.create.length || fx.update.length) items.effects.push({_id: live._id, key, create: fx.create, update: fx.update});
    const fxWords = effectsWords(fx.create.length, fx.update.length);
    if (Object.keys(patch).length || fxWords) {
      if (Object.keys(patch).length) items.update.push({_id: live._id, ...patch});
      touched.push(key);
      changes.push(`update item "${def.name}": ${[...Object.keys(patch), fxWords].filter(Boolean).join(', ')}`);
    }
  });
  if (flagsAdded.length) notes.push(addedFlagsNote(flagsAdded));
  if (effectsAdded) notes.push(addedEffectsNote(effectsAdded));
  const kept = [...marked.keys()].filter(key => !keys.includes(key));
  if (kept.length) notes.push(`${plural(kept.length, 'item')} no longer in the package kept on the Actor`);

  // 0.41.2: record text the Actor projection does not hold (an NPC's role, wants, codex block, ...) lives in the stored
  // source definition, which the NPC Codex reads. A change there alone is still an update: only the source flag is rewritten.
  const stored = raw.flags?.[MODULE_ID]?.source?.definition;
  const incomingDef = canonicalDefinition(record);
  if (isPlainObject(stored)) {
    const textKeys = [...new Set([...Object.keys(stored), ...Object.keys(incomingDef)])].filter(k => !equal(stored[k], incomingDef[k])).sort();
    if (textKeys.length) changes.push(`record text: ${textKeys.join(', ')} (NPC Codex and other readers see the new text)`);
  }
  if (artKept.length) notes.push(`${artSentence(artKept.map(a => a.path), 'Actor')} (${artKept.map(a => a.label).join(', ')})`);
  if (!changes.length && keptEdits.length) return {action: 'local', reason: `No package changes since your last import. Kept your values: ${keptSentence(keptEdits)}.${notes.length ? ` ${notes.join('; ')}.` : ''}`, changes: [], artKept, keptEdits};
  if (!changes.length) return {action: 'unchanged', reason: `Actor already matches the package.${notes.length ? ` ${notes.join('; ')}.` : ''}`, changes: [], artKept};
  if (keptEdits.length) notes.push(`Kept your values: ${keptSentence(keptEdits)}`);
  return {action: 'update', reason: `Updates ${plural(changes.length, 'definition change')}; HP, XP, level, conditions, player items, folder, ownership and other modules' data are kept.${notes.length ? ` ${notes.join('; ')}.` : ''}`,
    patch: {fields, items, touched}, changes, artKept, keptEdits};
}

/** Writes a planned update. GM only. Items first, so a failed run leaves the old baseline and can be re-run. */
export async function applyActorUpdate(doc, plan, {user, source}) {
  if (!user?.isGM) throw new Error('Only a GM can update Actors.');
  if (plan?.action !== 'update') throw new Error('Nothing to update.');
  const {fields, items} = plan.patch;
  // Effects first, so an activity link written below points at an effect that exists. A created effect keeps its package _id.
  if (items.effects?.length) await applyEmbeddedEffects(doc, items.effects);
  const updates = [...items.adopt.map(a => ({_id: a._id, [`flags.${MODULE_ID}.${ITEM_FLAG}`]: a.key})), ...items.update];
  if (updates.length) await doc.updateEmbeddedDocuments('Item', updates);
  if (items.create.length) await doc.createEmbeddedDocuments('Item', items.create.map(withSourceLabel));
  await doc.update({...fields, [`flags.${MODULE_ID}.source`]: replacingSourceFlag(doc.getFlag?.(MODULE_ID, 'source'), source), [`flags.${MODULE_ID}.${ACTOR_ITEMS_FLAG}`]: {version: 1}});
  return doc;
}
