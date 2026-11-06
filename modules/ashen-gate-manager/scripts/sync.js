/**
 * Sync from package (0.56.0): planning. One or more package files (a sync set) replace the content Manager imported
 * earlier, as if the new files were literally the old ones. Pure logic: Foundry documents arrive as the snapshots
 * makeSnapshot() builds, so the Node suite covers it; the writes are in sync-apply.js.
 *
 * Rules (Robb's decisions):
 *  - By default a record edited in this world since its import is KEPT (listed, with what would differ); with
 *    "Also overwrite records I edited" the PACKAGE WINS. A record matches a world document by Manager's permanent source id, never by name. Everything the
 *    package defines is overwritten, GM edits included; play state (current HP, quantities, uses, ...) is kept.
 *  - A character sheet is NEVER touched: no Actor of type 'character', nothing embedded on one, no hotbar.
 *  - Delete only what Manager imported: documents carrying Manager's source flag whose package line (flag.packageId) is
 *    one of the lines in this sync and whose id is in none of the sync's files. Unflagged documents are never read.
 *  - Records other modules own go through those modules' import APIs; they are never deleted from here.
 */
import {plural} from './labels.js';
import {MODULE_ID, BLOCKED_STATUSES, canonical, equal, flatten, getPath, isPlainObject, exportedFields, baselineFields, validatePackage} from './core.js';
import {canonicalDefinition} from './source-projection.mjs';
import {itemKeys, ITEM_FLAG, ACTOR_ITEMS_FLAG, ITEM_PLAY_STATE, itemLeaves, keyOf} from './actor-update.js';
import {effectDefinition, effectCreateData, effectFields, liveEffectValue, effectFlagOf, upgradeBaseline, upgradeEffectChanges} from './item-effects.js';
import {resultMatches, resultCreateData} from './table-results.js';
import {wantsSmartIcon, plannerIcon} from './smart-icons.js';
import {domainHandoff} from './delivery.js';
import {richTextMatches, hasLinkable, quoteForm, htmlForm} from './rich-link-match.js';
import {normalForm, normalFormOfData, lazyForm, matchesNormal, resetNormalForms} from './normal-form.js';
import {contentHash} from './world-export.js';
import {dependencyOrder} from './workflows.js';
import {isArtPath, artDecision, liveArt, artLabel, artSentence} from './art-fields.js';
import {activityLinksNeeded} from './activity-effects.js';
import {planItemFlags, itemFlagPath, addedFlagsNote} from './item-flags.js';
import {planEmbeddedEffects, effectKeptEdit, effectsWords, addedEffectsNote} from './actor-item-effects.js';
import {keptEdit, keptSentence, canUsePackageValue, useMap, replacementSummary} from './kept-edits.js';
import {isLocationRecord, planLocation, isRouteRecord, planRoute} from './location-handoff.js';
import {isShopRecord, planShop} from './shop-handoff.js';
import {SPECIALISTS, planSpecialist, updatesExisting, filterSpecialist} from './specialist-handoff.js';
import {bundleRecordIds} from './zip-import.js';
import {offerFor, supersedeMap, adjustRebindOps, collectSpecialistSupersedes} from './supersedes.js';
import {PARTNERS, isPartnerKind, referenceMap, archiveBlock, ARCHIVE_EXPLAIN} from './sync-archive.js';

export const SYNC_NAME = 'Sync from package';
export const SYNC_PHRASE = 'Replace content from package';
export const SYNC_RETIRED_SETTING = 'syncRetiredIds';
export const HANDOFF_LEDGER_SETTING = 'handoffLedger';
/** Under the source flag: JSON text {path: {raw, live}} for fields Foundry stores differently from the package (rich-text links, normalised numbers). */
export const MEMO_KEY = 'syncMemo';
/** Per ZIP the reader keeps its 50-file limit; a sync may join several ZIPs (a pack can be several ZIPs, each under the 50-file reader limit). */
export const SYNC_MAX_FILES = 150;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** A list from a document or flag that may be missing, null or hold null entries (a damaged or hand-edited world): only the object entries. */
/** Set by planSync for the plan being built (the planners are called without a context): ctx.replaceArt = "Also replace art I set". */
const artMode = {replace: false};
const objects = list => (Array.isArray(list) ? list : []).filter(v => v && typeof v === 'object');
const same = (a, b) => equal(a ?? null, b ?? null);
/**
 * 0.71.5: Foundry stores the same HTML with its quotes written another way (a package's `&#x27;` comes back as `'`). Text that differs only
 * in how an apostrophe or quote is written is the same text, so it is not a difference and not a "GM edit". Rich text only; never writes.
 */
export {quoteForm};
const bothText = (a, b) => typeof a === 'string' && typeof b === 'string';
/** Same text once quotes, entities and markup are written the way the browser stores them (rich-link-match.js htmlForm). */
const sameHtml = (a, b) => bothText(a, b) && (quoteForm(a) === quoteForm(b) || ((a.includes('&') || b.includes('&')) && htmlForm(a) === htmlForm(b)));
export const sameText = (a, b) => same(a, b) || sameHtml(a, b);
const emptyObject = v => isPlainObject(v) && !Object.keys(v).length;
const show = value => { const t = JSON.stringify(value ?? null); return t.length > 160 ? `${t.slice(0, 157)}…` : t; };
const hasMarker = v => typeof v === 'string' && v.includes('[[AGREF:');
/**
 * 0.70.5: hand-off records have no per-field preview, so "did this change?" is answered from a fingerprint Manager stores
 * (handoffLedger[<line or specialist>][id].fp = hash of the record exactly as handed over). Same fingerprint and the module's own copy not edited
 * since = Unchanged (not passed on again). A module that exposes `contentFingerprint(id)` (feature-detected) also lets Manager see edits made in
 * that module's own window: the value stored after the last hand-off (`held`) must still be the module's current one.
 */
export const handoffFingerprint = value => contentHash(value ?? null);
export function handoffDecision({fp, entry, held = null, overwriteEdited = false}) {
  const edited = Boolean(entry?.held && held && entry.held !== held);
  if (edited && !overwriteEdited) return {group: 'untouched', keptEdited: true};
  if (!entry?.fp) return {group: 'overwrite', first: true};
  if (entry.fp === fp && !edited) return {group: 'untouched', unchanged: true};
  return {group: 'overwrite'};
}
/** 0.76.0: Sync's switch for hand-offs to Locations and Merchants (Locations, Routes, Shops, Services, Merchant Lists). Off by default. */
export const UPDATE_EXTERNAL_LABEL = 'Also update existing locations, routes and shops';
export const UPDATE_EXTERNAL_EXPLAIN = 'Reveal and play state is always kept.';
export const ledgerKey = (packageId, kind = null) => kind ? `specialist:${kind}` : String(packageId);

/** Actor system data that is play state for an NPC: kept on an overwrite, never written from the package. */
const ACTOR_KEEP = [/^system\.attributes\.hp\.(value|temp|tempmax)$/, /^system\.attributes\.death\./, /^system\.attributes\.(exhaustion|inspiration)$/,
  /^system\.spells\.[^.]+\.(value|spent)$/, /^system\.resources\.[^.]+\.(value|spent)$/, /^system\.currency\./,
  // The biography is where the GM writes notes about the NPC (Manager has always kept it on an update).
  /^system\.details\.biography\.value$/];
const keptActorPath = path => ACTOR_KEEP.some(re => re.test(path));

/** Numeric dotted-version compare (1.10.0 > 1.9.0); non-numeric parts compare as text. */
export function compareVersions(a, b) {
  const pa = String(a ?? '').split('.'), pb = String(b ?? '').split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? '0', y = pb[i] ?? '0', nx = Number(x), ny = Number(y);
    const d = Number.isFinite(nx) && Number.isFinite(ny) ? nx - ny : (x < y ? -1 : x > y ? 1 : 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

// ---------- the sync set: every file the GM chose, as one union ----------
/**
 * sources: [{filename, origin, kind, payload}] with kind 'manager' (ag-foundry-import package) or a specialist kind
 * (quests, skill-trees, headquarters, factions, strain). Returns the union the "missing" comparison uses.
 * An id in two files with identical content counts once; with different content it is refused everywhere (and
 * its existing document is neither overwritten nor deleted).
 */
export function buildSyncSet(sources) {
  const set = {files: [], managerFiles: [], specialistFiles: [], supersedes: new Map(), records: new Map(), lines: new Map(), allIds: new Set(), refusedIds: new Map(), duplicates: [], errors: []};
  if (sources.length > SYNC_MAX_FILES) set.errors.push(`This sync holds ${sources.length} files; the limit is ${SYNC_MAX_FILES}. Put the files in a ZIP with an import-order manifest, or sync in parts.`);
  for (const src of sources) {
    const entry = {filename: src.filename, origin: src.origin ?? src.filename, kind: src.kind, records: 0, packageId: null, version: null};
    set.files.push(entry);
    if (src.kind === 'manager') {
      const manifest = src.payload?.manifest ?? {}, records = Array.isArray(src.payload?.records) ? src.payload.records : [];
      entry.records = records.length; entry.packageId = manifest.package_id ?? null; entry.version = manifest.version ?? null;
      set.managerFiles.push({...entry, payload: src.payload});
      const line = set.lines.get(manifest.package_id) ?? {packageId: manifest.package_id, versions: new Set(), files: [], ids: new Set()};
      line.versions.add(manifest.version); line.files.push(src.filename); set.lines.set(manifest.package_id, line);
      for (const [old, next] of supersedeMap(records)) set.supersedes.set(old, next);
      for (const record of records) {
        if (typeof record?.id !== 'string') continue;
        set.allIds.add(record.id); line.ids.add(record.id);
        const prior = set.records.get(record.id);
        if (!prior) { if (!set.refusedIds.has(record.id)) set.records.set(record.id, {record, manifest, filename: src.filename}); continue; }
        const identical = canonical(prior.record) === canonical(record);
        set.duplicates.push({id: record.id, files: [prior.filename, src.filename], identical});
        if (!identical) { set.records.delete(record.id); set.refusedIds.set(record.id, `${record.name ?? 'A record'} is in ${prior.filename} and ${src.filename} with different content; Sync cannot choose, so it leaves the world's copy alone.`); }
      }
    } else {
      const ids = bundleRecordIds(src.kind, src.payload);
      entry.records = ids.length;
      set.specialistFiles.push({...entry, payload: src.payload, ids, supersedes: collectSpecialistSupersedes(src.kind, src.payload)});
      for (const id of ids) set.allIds.add(id);
    }
  }
  return set;
}

// ---------- world snapshots ----------
/** The facts the planner needs about one Manager-flagged world document. `raw` (toObject) is read lazily. */
export function makeSnapshot(doc, ctx = {}) {
  let raw = null;
  const flagRaw = doc.getFlag?.(MODULE_ID, 'source') ?? null;
  const flag = flagRaw?.managedFields ? {...flagRaw, managedFields: baselineFields(flagRaw.managedFields)} : flagRaw;
  const kind = doc.documentName;
  return {
    doc, documentName: kind, id: doc.id, uuid: doc.uuid, name: doc.name, type: doc.type, flag,
    get raw() { return raw ??= doc.toObject?.() ?? {}; },
    coreLink: doc.getFlag?.(MODULE_ID, 'coreLink') ?? null,
    archived: Boolean(doc.getFlag?.(MODULE_ID, 'lifecycle')?.archived),
    lifecycle: doc.getFlag?.(MODULE_ID, 'lifecycle') ?? null,
    keep: Boolean(doc.getFlag?.(MODULE_ID, 'keepFolder')),
    inProtectedFolder: Boolean(ctx.isProtectedFolder?.(doc.folder?.id ?? null)),
    playerOwned: kind === 'Actor' && Boolean(doc.hasPlayerOwner),
    onScene: kind === 'Actor' && Boolean(ctx.sceneActorIds?.has(doc.id)),
    onHotbar: kind === 'Macro' && Boolean(ctx.hotbarMacroIds?.has(doc.id))
  };
}
/** Names of world documents Manager did not import, per document type, so a new record never duplicates one of them. */
export function nameIndex(docs) {
  const out = {};
  for (const d of docs) if (!d.getFlag?.(MODULE_ID, 'source')?.sourceId) (out[d.documentName] ??= new Set()).add(d.name);
  return out;
}
/**
 * 0.113.2: where each unmanaged world document of a name sits, so a refusal can name it: {documentName: Map(name -> ["Folder, id XYZ", ...])}.
 * Same selection as nameIndex. A document with no folder reads "no folder".
 */
export function nameLocations(docs) {
  const out = {};
  for (const d of docs) if (!d.getFlag?.(MODULE_ID, 'source')?.sourceId) {
    const byName = (out[d.documentName] ??= new Map());
    (byName.get(d.name) ?? byName.set(d.name, []).get(d.name)).push(`${d.folder?.name ?? 'no folder'}, id ${d.id}`);
  }
  return out;
}
/** " (Alchemy - Items, id XYZ)" for the unmanaged document(s) holding a name; empty when the world did not supply locations. */
const blockerAt = (world, type, name) => {
  const where = world.unflaggedWhere?.[type]?.get?.(name);
  return where?.length ? ` (${where.slice(0, 3).join('; ')}${where.length > 3 ? `; and ${where.length - 3} more` : ''})` : '';
};
/** Set by planSync (the planners are called without a context): ctx.recreateTypeChange = "Also recreate Items whose type changed". */
const recreateMode = {on: false};
/** Set by planSync: ctx.useKeptEdits = {recordId: [paths]} the GM chose to replace with the package value (0.108.1); only with updateActors. */
const keptUseMode = {use: {}};
/** Set by planSync: ctx.updateActors = "Also update Actors from the package" (0.74.0). Off: Actors are planned exactly as before. */
const actorMode = {update: false};
const memoOf = snap => { try { return JSON.parse(snap.flag?.[MEMO_KEY] ?? 'null') ?? {}; } catch { return {}; } };

// ---------- field comparison ----------
/**
 * Foundry and dnd5e store some package values in a different shape the moment a document is created. Comparing those
 * shapes literally made a record that nobody touched look edited (0.60.14), so these pairs count as equal:
 *  - system.weight: the package's plain number 0.1 and dnd5e's {value: 0.1, units: 'lb'} (a missing unit means pounds);
 *  - system.rarity: "Very Rare", "very rare" and "veryRare" are one rarity; a word dnd5e has no rarity for (for example
 *    "Exotic") that dnd5e left blank is not an edit either.
 * Anything else (another number, another unit, another valid rarity) still differs. Pure; the Node suite covers it.
 */
const RARITY_KEYS = new Set(['common', 'uncommon', 'rare', 'veryrare', 'legendary', 'artifact']);
const rarityWord = v => String(v ?? '').replace(/[\s_-]+/g, '').toLowerCase();
const weightParts = v => {
  if (v === null || v === undefined || v === '') return {value: 0, units: 'lb'};
  if (isPlainObject(v)) return {value: Number(v.value ?? 0), units: String(v.units ?? 'lb').toLowerCase()};
  return {value: Number(v), units: 'lb'};
};
export function equivalentValue(path, live, incoming) {
  if (same(live, incoming)) return true;
  if (sameHtml(live, incoming)) return true;
  if (path === 'system.weight') {
    const a = weightParts(live), b = weightParts(incoming);
    return Number.isFinite(a.value) && Number.isFinite(b.value) && a.value === b.value && a.units === b.units;
  }
  if (path === 'system.rarity' && (typeof live === 'string' || live == null) && (typeof incoming === 'string' || incoming == null)) {
    const a = rarityWord(live), b = rarityWord(incoming);
    if (a === b) return true;
    return a === '' && !RARITY_KEYS.has(b);
  }
  return false;
}
/**
 * Rich text: the package carries [[AGREF:ID|Label]] markers and the world holds the @UUID[...]{label} links an import turned
 * them into. The pair is equal when the text between the markers is identical and every link points at the document that
 * has the marker's id (known from the snapshots of this world; a link to anything else is a real change).
 */
let uuidSourceIds = new Map();
// 0.106.1: the comparison itself lives in rich-link-match.js (the import planner in core.js uses it too).
export const markerTextMatches = (live, incoming, idOfUuid = uuidSourceIds) => richTextMatches(live, incoming, idOfUuid);
/** The ref relations a record's typed refs name (relation -> Set of target ids): the data-ag-ref cells of its text link to these. */
export function cellIdsOf(record) {
  const out = new Map();
  for (const ref of Array.isArray(record?.refs) ? record.refs : []) if (typeof ref?.relation === 'string' && typeof ref.target_id === 'string') (out.get(ref.relation) ?? out.set(ref.relation, new Set()).get(ref.relation)).add(ref.target_id);
  return out;
}
const docForms = (record, snap, fields, baseline) => ({
  normal: lazyForm(() => normalForm(snap.documentName, record.foundry.data?.type, fields)),
  baselineNormal: lazyForm(() => normalForm(snap.documentName, record.foundry.data?.type, baseline)),
  cellIds: cellIdsOf(record)
});
const equalOrEquivalent = path => (a, b) => same(a, b) || equivalentValue(path, a, b);
/**
 * `normal` is a lazy accessor for the normal form of the package's fields (normal-form.js): the shape dnd5e itself stores them in.
 * A world value equal to that is the package's value as the system keeps it, not a difference.
 */
function matches(path, live, incoming, memo, normal = null, cellIds = null, normalPath = path) {
  if (same(live, incoming) || equivalentValue(path, live, incoming)) return true;
  if (hasLinkable(incoming, cellIds) && (richTextMatches(live, incoming, uuidSourceIds, cellIds) || (bothText(live, incoming) && richTextMatches(htmlForm(live), htmlForm(incoming), uuidSourceIds, cellIds)))) return true;
  const m = memo?.[path];
  if (Boolean(m) && m.raw === contentHash(incoming ?? null) && m.live === contentHash(live ?? null)) return true;
  return Boolean(normal) && matchesNormal(normal(), normalPath, live, equalOrEquivalent(normalPath));
}
/**
 * Differences between live data and the package's flat fields. `baseline` is the last import (flat); a changed live value
 * that is neither the baseline nor the incoming value is a GM edit this sync will replace.
 */
export function diffFields(raw, fields, {baseline = {}, memo = {}, skip = () => false, keep = () => false, label = p => p, kind = 'Actor', normal = null, baselineNormal = null, cellIds = null} = {}) {
  const changes = [], patch = {}, artKept = [];
  for (const [path, incoming] of Object.entries(fields)) {
    if (emptyObject(incoming) || skip(path)) continue;
    const live = getPath(raw, path);
    if (!isArtPath(path) && matches(path, live, incoming, memo, normal, cellIds)) continue;
    if (isArtPath(path)) {
      // 0.70.0 "art is always yours": the GM's art is kept (and is never an edit); art he never changed follows the package.
      const decision = artDecision(path, liveArt(path, raw, baseline, getPath), incoming, baseline);
      if (decision === 'same') continue;
      if (decision === 'keep' && !artMode.replace) { artKept.push({path, label: artLabel(path, kind), live: show(live), package: show(incoming)}); continue; }
      patch[path] = incoming;
      changes.push({path, label: label(path), from: show(live), to: show(incoming), gmEdited: decision === 'keep', art: true});
      continue;
    }
    if (keep(path, live, incoming)) continue; // 0.74.0: a three-way rule (the package did not change it, or it is the GM's to keep)
    const gmEdited = own(baseline, path) && !same(live, baseline[path]) && !equivalentValue(path, live, baseline[path]) && !(baselineNormal && matchesNormal(baselineNormal(), path, live, equalOrEquivalent(path)));
    patch[path] = incoming;
    changes.push({path, label: label(path), from: hasMarker(incoming) ? '(text with links)' : show(live), to: hasMarker(incoming) ? '(text with links)' : show(incoming), gmEdited});
  }
  return {changes, patch, artKept};
}
const lostOf = changes => changes.filter(c => c.gmEdited).length;

// ---------- what a record defines, as flat paths (the plan and the post-write stamp both read it) ----------
export function incomingFields(record) {
  const data = record.foundry.data, type = record.foundry.document_type;
  if (type === 'Item') { const f = exportedFields(record); if (wantsSmartIcon(record)) delete f.img; return f; }
  if (type === 'JournalEntry') return exportedFields(record);
  if (type === 'RollTable') return flatten(Object.fromEntries(Object.entries(data).filter(([k]) => k !== 'results')));
  if (type === 'Macro') return flatten(data);
  const fields = {name: data.name};
  if (own(data, 'img') && !wantsSmartIcon(record)) fields.img = data.img;
  Object.assign(fields, flatten({prototypeToken: data.prototypeToken ?? {}, system: data.system ?? {}}));
  if (isPlainObject(data.flags)) { const { [MODULE_ID]: _own, ...others } = data.flags; Object.assign(fields, flatten({flags: others})); }
  for (const path of Object.keys(fields)) if (keptActorPath(path)) delete fields[path];
  return fields;
}
/** A Journal's pages by name key (a repeat gets #2, #3): {key: {name, text}}. */
export function pageFields(record) {
  const pages = objects(record.foundry.data.pages), keys = nameKeys(pages.map(p => p.name));
  return Object.fromEntries(keys.map((k, i) => [k, pages[i]]));
}

// ---------- per-type overwrite plans ----------
const refuse = reason => ({refuse: reason});
const nameKeys = names => { const seen = new Map(); return names.map(n => { const c = (seen.get(n) ?? 0) + 1; seen.set(n, c); return c === 1 ? n : `${n}#${c}`; }); };

function effectsPlan(defs, liveRaw) {
  const live = objects(liveRaw), ours = live.filter(e => effectFlagOf(e)?.effId);
  const out = {create: [], update: [], delete: [], notes: []};
  for (const def of defs) {
    const found = ours.filter(e => effectFlagOf(e).effId === def.eff_id);
    if (found.length > 1) { out.notes.push(`effect ${def.eff_id}: two effects share it; left alone`); continue; }
    if (!found.length) { out.create.push(effectCreateData(def)); continue; }
    const want = effectDefinition(def), fields = effectFields(want), raw = found[0], patch = {};
    for (const [path, value] of Object.entries(fields)) {
      const cur = liveEffectValue(raw, path);
      if (!sameText(path === 'statuses' ? [...value].sort() : value, cur)) patch[path] = value;
    }
    let baselineSame = false, base = null;
    try { base = upgradeBaseline(JSON.parse(effectFlagOf(raw).baseline ?? 'null')); baselineSame = same(base, want); } catch { baselineSame = false; }
    // 0.71.5: "edited" only when the live value is neither what the package says nor what the last import wrote (a baseline that is
    // missing, or a value Foundry rewrote, is not a GM edit).
    const baseFields = isPlainObject(base) ? effectFields(base) : null;
    const edited = Object.keys(patch).filter(path => baseFields && own(baseFields, path) && !sameText(liveEffectValue(raw, path), baseFields[path]));
    if (Object.keys(patch).length || !baselineSame) out.update.push({_id: raw._id, ...patch, [`flags.${MODULE_ID}.effect.baseline`]: JSON.stringify(want), changed: Object.keys(patch), edited});
  }
  const inFile = new Set(defs.map(d => d.eff_id));
  for (const raw of ours) if (!inFile.has(effectFlagOf(raw).effId)) out.delete.push(raw._id);
  return out;
}

function planItem(record, snap) {
  const data = record.foundry.data, raw = snap.raw;
  if (raw.type !== data.type) {
    // 0.72.2: dnd5e Item types cannot be changed in place. With the switch on, the Item is recreated (new document, same record id).
    if (recreateMode.on) return {recreate: {from: raw.type, to: data.type}};
    return refuse(`The world Item is a ${raw.type} and the package says ${data.type}; Sync does not change an Item's type. Tick "Also recreate Items whose type changed" to replace them.`);
  }
  const baseline = snap.flag?.managedFields ?? {}, memo = memoOf(snap);
  const fields = incomingFields(record);
  const link = snap.coreLink?.adopted ? snap.coreLink : null;
  const coreOwned = path => Boolean(link) && (link.adoptedPaths ?? []).some(p => path === p || path.startsWith(`${p}.`));
  const {changes, patch, artKept} = diffFields(raw, fields, {baseline, memo, skip: coreOwned, kind: 'Item', ...docForms(record, snap, fields, baseline)});
  const notes = [];
  const kept = Object.keys(fields).filter(coreOwned).filter(p => !matches(p, getPath(raw, p), fields[p], memo));
  if (kept.length) notes.push(`${plural(kept.length, 'field')} adopted from a 2024 core item are kept (Core links owns them)`);
  const removed = Object.keys(baseline).filter(p => !own(fields, p) && !coreOwned(p) && p !== 'img');
  if (removed.length) notes.push(`${plural(removed.length, 'field')} the package no longer defines are left as they are`);
  const defs = objects(data.effects);
  const fx = effectsPlan(defs, raw.effects);
  if (fx.create.length) changes.push({path: 'effects', label: 'effects', from: '—', to: `${fx.create.length} new`, gmEdited: false});
  for (const u of fx.update) if (u.changed.length) changes.push({path: 'effects', label: `effect ${u._id}`, from: 'edited or older', to: u.changed.join(', '), gmEdited: u.edited.length > 0});
  if (fx.delete.length) changes.push({path: 'effects', label: 'effects', from: `${plural(fx.delete.length, 'Manager-made effect')} no longer in the package`, to: 'removed', gmEdited: false});
  notes.push(...fx.notes);
  return {fields: patch, effects: fx, changes, notes, artKept, contentChange: changes.length > 0 || fx.update.length > 0};
}

function planJournal(record, snap) {
  const data = record.foundry.data, raw = snap.raw, baseline = snap.flag?.managedFields ?? {}, memo = memoOf(snap);
  const fields = incomingFields(record);
  const {changes, patch, artKept} = diffFields(raw, fields, {baseline, memo, kind: 'JournalEntry', ...docForms(record, snap, fields, baseline)});
  const defs = objects(data.pages), keys = nameKeys(defs.map(p => p.name));
  const live = objects(raw.pages), liveKeys = nameKeys(live.map(p => p.name));
  const liveByKey = new Map(liveKeys.map((k, i) => [k, live[i]]));
  const basePages = objects(snap.flag?.pagesDefinition), baseKeys = nameKeys(basePages.map(p => p.name));
  const pages = {create: [], update: [], delete: []};
  const baseByKey = new Map(baseKeys.map((k, i) => [k, basePages[i]]));
  defs.forEach((def, i) => {
    const key = keys[i], page = liveByKey.get(key);
    if (!page) { pages.create.push({name: def.name, type: 'text', text: structuredClone(def.text), sort: (i + 1) * 100000}); changes.push({path: `pages.${key}`, label: `page "${def.name}"`, from: '—', to: 'new page', gmEdited: false}); return; }
    const upd = {_id: page._id}, bits = [];
    for (const [path, value] of [['text.content', def.text.content], ...(own(def.text, 'format') ? [['text.format', def.text.format]] : [])]) {
      const cur = getPath(page, path);
      if (matches(`page:${key}:${path}`, cur, value, memo, null, cellIdsOf(record))) continue;
      upd[path] = value; bits.push(path);
      const baseText = getPath(baseByKey.get(key) ?? {}, path);
      changes.push({path: `pages.${key}`, label: `page "${def.name}" ${path}`, from: hasMarker(value) ? '(text with links)' : '(text)', to: hasMarker(value) ? '(text with links)' : '(text)',
        gmEdited: baseText !== undefined && !hasMarker(value) && !same(cur, baseText) && !same(cur, value)});
    }
    if (bits.length) { upd.key = key; pages.update.push(upd); }
  });
  for (const [key, def] of baseByKey) if (!keys.includes(key) && liveByKey.has(key)) {
    pages.delete.push(liveByKey.get(key)._id);
    changes.push({path: `pages.${key}`, label: `page "${def.name}"`, from: 'in the old package', to: 'removed', gmEdited: false});
  }
  return {fields: patch, pages, changes, notes: [], artKept, contentChange: changes.length > 0};
}

function planTable(record, snap) {
  const data = record.foundry.data, raw = snap.raw, baseline = snap.flag?.managedFields ?? {}, memo = memoOf(snap);
  const fields = incomingFields(record);
  const {changes, patch, artKept} = diffFields(raw, fields, {baseline, memo, kind: 'RollTable', ...docForms(record, snap, fields, baseline)});
  let results = null;
  if (Array.isArray(data.results)) {
    const sortR = list => [...list].sort((a, b) => (a.range?.[0] ?? 0) - (b.range?.[0] ?? 0));
    const want = sortR(objects(data.results)), have = sortR(objects(raw.results));
    const identical = want.length === have.length && want.every((w, i) => resultMatches(w, have[i], sameText, globalThis.game?.packs));
    if (!identical) {
      results = {create: want.map(w => resultCreateData(w, globalThis.game?.packs)), deleteIds: have.map(h => h._id)};
      changes.push({path: 'results', label: 'results', from: `${plural(have.length, 'result')}`, to: `${plural(want.length, 'result')} (the table's draw history resets)`, gmEdited: false});
    }
  }
  return {fields: patch, results, changes, notes: [], artKept, contentChange: changes.length > 0};
}

const normLines = s => String(s ?? '').replace(/\r\n?/g, '\n');
function planMacro(record, snap) {
  const data = record.foundry.data, raw = snap.raw, baseline = snap.flag?.managedFields ?? {}, memo = memoOf(snap);
  const fields = incomingFields(record);
  const {changes, patch, artKept} = diffFields({...raw, command: normLines(raw.command)}, {...fields, command: normLines(fields.command)}, {baseline: {...baseline, command: normLines(baseline.command)}, memo, kind: 'Macro'});
  if (own(patch, 'command')) patch.command = data.command;
  const notes = own(patch, 'command') ? ['Macro code will be replaced (it is stored, never run, by Sync)'] : [];
  return {fields: patch, changes, notes, artKept, contentChange: changes.length > 0};
}

const BIO_PATH = 'system.details.biography.value', HP_PATH = 'system.attributes.hp.value', HP_MAX = 'system.attributes.hp.max';
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/**
 * 0.74.0 "Also update Actors from the package": the three-way rule for one Actor field. The last import (baseline), the world and the
 * package are compared; a field the package did not change since the last import is never written (a GM edit stays, and so does
 * a value dnd5e stored differently), a field the package changed is written (replacing a GM edit, which the row counts), and the
 * GM's own things win even when the package changed them: token settings and the biography are written only while they are still
 * as the last import left them.
 */
const packageUnchanged = baseline => (path, incoming) => own(baseline, path) && (same(baseline[path], incoming) || equivalentValue(path, baseline[path], incoming));
function actorKeep(baseline) {
  const unchangedByPackage = packageUnchanged(baseline);
  return (path, live, incoming) => {
    if (unchangedByPackage(path, incoming)) return true;
    if ((path === BIO_PATH || path.startsWith('prototypeToken.')) && own(baseline, path)) return !(same(live, baseline[path]) || equivalentValue(path, live, baseline[path]));
    return false;
  };
}
/** Current HP: follows the package while the NPC is still at the HP the last import gave it; otherwise kept, and never above the new maximum. */
function hpPatch(raw, data, baseline, patch, changes) {
  const live = num(getPath(raw, HP_PATH)), incoming = num(getPath(data, HP_PATH)), max = num(own(patch, HP_MAX) ? patch[HP_MAX] : getPath(raw, HP_MAX));
  if (live === null) return;
  if (incoming !== null && own(baseline, HP_PATH) && same(live, baseline[HP_PATH]) && live !== incoming) {
    patch[HP_PATH] = incoming; changes.push({path: HP_PATH, label: HP_PATH, from: show(live), to: show(incoming), gmEdited: false});
  } else if (max !== null && live > max) {
    patch[HP_PATH] = max; changes.push({path: HP_PATH, label: HP_PATH, from: show(live), to: show(max), gmEdited: false});
  }
}

function planActor(record, snap) {
  const data = record.foundry.data, raw = snap.raw, baseline = snap.flag?.managedFields ?? {}, memo = memoOf(snap);
  const upd = actorMode.update;
  if (raw.type === 'character') return refuse('Character sheets are never changed by Sync.');
  if (data.type === 'character') return refuse('The package record is a character; Sync never writes characters.');
  if (raw.type !== data.type) return refuse(`The world Actor is a ${raw.type} and the package says ${data.type}.`);
  const fields = incomingFields(record);
  // The biography is where the GM writes notes: Sync has always kept it. With the switch it follows the package only while it is untouched.
  if (upd && typeof getPath(data, BIO_PATH) === 'string') fields[BIO_PATH] = getPath(data, BIO_PATH);
  // 0.108.1: a field the GM changed that the package did not change since the last import is kept, but now reported ("kept edits"),
  // and the GM can opt in to the package value per field. Art is decided before this rule and is never offered; the biography is listed only.
  const keptEdits = [], opted = new Set(keptUseMode.use[record.id] ?? []);
  let keep;
  if (upd) {
    const base = actorKeep(baseline), unchanged = packageUnchanged(baseline);
    keep = (path, live, incoming) => {
      if (!base(path, live, incoming)) return false;
      if (!unchanged(path, incoming)) return true; // the package did change it; the GM's token/biography still wins (as before)
      const use = opted.has(path) && canUsePackageValue(path);
      keptEdits.push(keptEdit(path, live, incoming, show, use));
      return !use;
    };
  }
  const {changes, patch, artKept} = diffFields(raw, fields, {baseline, memo, kind: 'Actor', ...docForms(record, snap, fields, baseline), ...(upd ? {keep} : {})});
  for (const c of changes) if (keptEdits.some(e => e.use && e.path === c.path)) c.replacesEdit = true;
  if (upd) hpPatch(raw, data, baseline, patch, changes);
  const notes = [];
  if (objects(data.effects).length) notes.push('Actor-level effects are not synced (conditions are play state)');
  // Embedded Items: the package's own (marked) Items follow it; anything the GM added stays.
  const defs = objects(data.items), keys = itemKeys(defs);
  const baseDefs = objects(baseline.items);
  const baseByKey = new Map(itemKeys(baseDefs).map((k, i) => [k, baseDefs[i]]));
  const liveItems = objects(raw.items), marked = new Map(liveItems.filter(keyOf).map(i => [keyOf(i), i]));
  const unmarked = (type, name) => liveItems.filter(i => !keyOf(i) && i.type === type && i.name === name);
  const legacy = !raw.flags?.[MODULE_ID]?.[ACTOR_ITEMS_FLAG];
  const items = {create: [], update: [], adopt: [], delete: [], effects: []}, flagsAdded = [];
  let effectsAdded = 0;
  const flagged = def => {
    const copy = structuredClone(def);
    if (Array.isArray(copy.effects)) copy.effects = upgradeEffectChanges(copy.effects);
    return copy;
  };
  defs.forEach((def, i) => {
    const key = keys[i];
    let liveItem = marked.get(key);
    if (!liveItem && legacy) {
      const found = unmarked(def.type, def.name);
      if (found.length > 1) { notes.push(`item "${def.name}": ${found.length} unmarked copies; left alone`); return; }
      if (found.length === 1) { liveItem = found[0]; items.adopt.push({_id: liveItem._id, key}); }
    }
    if (!liveItem) {
      const copy = flagged(def);
      copy.flags = {...(copy.flags ?? {}), [MODULE_ID]: {...(copy.flags?.[MODULE_ID] ?? {}), [ITEM_FLAG]: key}};
      items.create.push(copy); changes.push({path: `items.${key}`, label: `item "${def.name}"`, from: '—', to: 'added', gmEdited: false});
      return;
    }
    const baseLeaves = baseByKey.has(key) ? itemLeaves(baseByKey.get(key)) : {};
    const itemPatch = {}, bits = [];
    let edited = false;
    // The Item as dnd5e itself stores it (a legacy field the system dropped, a number it holds as text): not a difference, not a GM edit.
    const itemNormal = lazyForm(() => normalFormOfData('Item', def)), baseItemNormal = lazyForm(() => (baseByKey.has(key) ? normalFormOfData('Item', baseByKey.get(key)) : null));
    for (const [path, incoming] of Object.entries(itemLeaves(def))) {
      if (ITEM_PLAY_STATE.has(path) || emptyObject(incoming)) continue;
      const cur = getPath(liveItem, path);
      if (matches(`item:${key}:${path}`, cur, incoming, memo, itemNormal, null, path)) continue;
      if (upd && own(baseLeaves, path) && (same(baseLeaves[path], incoming) || equivalentValue(path, baseLeaves[path], incoming))) continue; // the package did not change it
      itemPatch[path] = incoming; bits.push(path);
      if (own(baseLeaves, path) && !same(cur, baseLeaves[path]) && !matchesNormal(baseItemNormal(), path, cur, equalOrEquivalent(path))) edited = true;
    }
    // 0.108.2: allow-listed package-owned Item flags (Battle Sim multiattack, ...), only with "Also update Actors from the package".
    let replacesEdit = false;
    if (upd) {
      const flagPlan = planItemFlags(def, liveItem, baseByKey.get(key), p => opted.has(itemFlagPath(key, p)));
      for (const w of flagPlan.write) {
        itemPatch[w.path] = w.value; bits.push(w.path);
        if (w.added) flagsAdded.push(w.path);
        if (w.replacesEdit) edited = true;
        if (w.optedIn) replacesEdit = true;
      }
      for (const k of flagPlan.kept) keptEdits.push(keptEdit(itemFlagPath(key, k.path), k.live, k.incoming, show, false));
      for (const w of flagPlan.write) if (w.optedIn) keptEdits.push(keptEdit(itemFlagPath(key, w.path), getPath(liveItem, w.path), w.value, show, true));
    }
    // 0.110.0: package-owned ActiveEffects on the embedded Item, matched by the package's effect _id (added, updated by the three-way rule, never deleted).
    if (upd) {
      const fx = planEmbeddedEffects(def, liveItem, baseByKey.get(key), key, p => opted.has(p));
      effectsAdded += fx.added;
      for (const name of fx.skipped) notes.push(`item "${def.name}": effect "${name}" has no usable _id in the package; not carried`);
      for (const k of fx.kept) keptEdits.push(effectKeptEdit(key, k, show, false));
      for (const k of fx.opted) keptEdits.push(effectKeptEdit(key, k, show, true));
      if (fx.create.length || fx.update.length) items.effects.push({_id: liveItem._id, key, create: fx.create, update: fx.update});
      const words = effectsWords(fx.create.length, fx.update.length);
      if (words) bits.push(words);
      if (fx.opted.length) { replacesEdit = true; edited = true; }
    }
    if (bits.length) { if (Object.keys(itemPatch).length) items.update.push({_id: liveItem._id, ...itemPatch}); changes.push({path: `items.${key}`, label: `item "${def.name}"`, from: 'edited or older', to: bits.join(', '), gmEdited: edited, ...(replacesEdit ? {replacesEdit: true} : {})}); }
  });
  if (flagsAdded.length) notes.push(addedFlagsNote(flagsAdded));
  if (effectsAdded) notes.push(addedEffectsNote(effectsAdded));
  for (const [key, item] of marked) if (!keys.includes(key)) { items.delete.push(item._id); changes.push({path: `items.${key}`, label: `item "${item.name}"`, from: 'in the old package', to: 'removed from the Actor', gmEdited: false}); }
  const stored = snap.flag?.definition, incomingDef = canonicalDefinition(record);
  if (isPlainObject(stored)) {
    const textKeys = [...new Set([...Object.keys(stored), ...Object.keys(incomingDef)])].filter(k => !same(stored[k], incomingDef[k])).sort();
    if (textKeys.length) changes.push({path: 'definition', label: 'record text', from: 'older', to: textKeys.join(', '), gmEdited: false});
  }
  return {fields: patch, items, changes, notes, artKept, keptEdits, contentChange: changes.length > 0, ...(upd ? {actorUpdate: true} : {})};
}

/**
 * Fields of this world document changed since Manager last wrote it: the live value is neither the last import's value
 * nor what the previous sync stored (a value Foundry normalised). Paths the package no longer defines, play state and the
 * icon Manager picked itself are not edits. A document with no record of its last import cannot be judged, so it counts as
 * edited (kept) rather than guessed at. Embedded changes (Actor items, Journal pages, effects) come from the plan itself.
 */
export function editedFields(record, snap, plannedChanges = []) {
  // record === null: a document the package no longer carries; every baseline path counts and Actor play state is skipped.
  const isActor = snap.documentName === 'Actor';
  const baseline = snap.flag?.managedFields;
  if (!isPlainObject(baseline)) return ['(no record of the last import, so edits cannot be told apart)'];
  const raw = snap.raw, memo = memoOf(snap), fields = record ? incomingFields(record) : null, out = [];
  const baseNormal = lazyForm(() => normalForm(snap.documentName, snap.type ?? raw.type, baseline));
  for (const [path, base] of Object.entries(baseline)) {
    if ((fields ? !own(fields, path) : isActor && keptActorPath(path)) || emptyObject(base) || path === 'items') continue;
    if (record && isArtPath(path)) continue; // 0.70.0: art is never an edit of a record the package still carries (art-fields.js); a record it dropped is still kept when it has your art
    let live = getPath(raw, path);
    if (path === 'img') live = plannerIcon(live, raw.flags?.[MODULE_ID], base);
    if (same(live, base) || equivalentValue(path, live, base)) continue;
    const m = memo[path];
    if (m && m.live === contentHash(live ?? null)) continue;
    // What dnd5e stores for the value the last import wrote is the import's own value, not an edit.
    if (matchesNormal(baseNormal(), path, live, equalOrEquivalent(path))) continue;
    out.push(path);
  }
  for (const c of plannedChanges) if (c.gmEdited && !c.art && !out.includes(c.path)) out.push(c.path);
  return out;
}
const PLANNERS = {Item: planItem, JournalEntry: planJournal, RollTable: planTable, Macro: planMacro, Actor: planActor};
/**
 * Replace-in-place plan (0.64.0): the old document's snapshot is read as if it were already bound to the new record, and the
 * ordinary planner says what differs. Package wins (the GM chose Yes); the biography follows the new record, a token ring that
 * is already on is kept, GM-added embedded items and pages stay. Returns the planner's ops or {refuse}.
 */
export function planRebind(record, snap) {
  const type = record.foundry?.document_type, planner = PLANNERS[type];
  if (!planner || !['Actor', 'JournalEntry', 'Item'].includes(type)) return refuse(`A ${type ?? 'record'} cannot be replaced in place.`);
  const virtual = {...snap, raw: snap.raw, flag: {...(snap.flag ?? {}), sourceId: record.id}};
  const was = actorMode.update; actorMode.update = false; // a replace-in-place has its own rules (the package wins)
  let p;
  try { p = planner(record, virtual); } finally { actorMode.update = was; }
  if (p.refuse) return p;
  if (p.recreate) return refuse(`The world Item is a ${p.recreate.from} and the package says ${p.recreate.to}; a replaced-in-place Item cannot change type.`);
  adjustRebindOps(p, record, snap.raw);
  return p;
}
/**
 * 0.74.0: a content-driven rename. The package's name for a record differs from the world document's, and the world document still
 * carries the name the last import gave it (the GM did not rename it by hand). Without that baseline name the two cannot be told apart,
 * so nothing is called safe. Only the name is judged here; the rest of the record is planned as always.
 */
const RENAME_OK = new Set(['name', 'definition']);
export function renameOf(snap, p) {
  const to = p?.fields?.name;
  if (typeof to !== 'string' || !(p.changes ?? []).some(c => c.path === 'name' && !c.art)) return null;
  const from = snap.raw?.name, base = snap.flag?.managedFields;
  return {from, to, safe: isPlainObject(base) && own(base, 'name') && same(from, base.name)};
}
const META_KEYS = ['entityType', 'status', 'visibility', 'version', 'sourceVersion', 'provenance', 'scope', 'schemaVersion', 'ownerSystemId', 'objectiveKind', 'definition', 'packageId', 'packageVersion', 'ownedResourceIds'];
const metaDiff = (flag, expected) => META_KEYS.filter(k => canonical(flag?.[k] ?? null) !== canonical(expected?.[k] ?? null));

// ---------- the plan ----------
const rowKey = (group, kind, id) => `${group}|${kind}|${id}`;
function untouched(id, name, kind, reason, extra = {}) { return {group: 'untouched', key: rowKey('untouched', kind, id), id, name, kind, reason, changes: [], lost: 0, ...extra}; }

function deletable(snap, dependents) {
  const f = snap.flag;
  if (snap.archived) return 'archived in Manager; restore or delete it from Items → Records';
  if (snap.keep) return 'marked Keep here';
  if (snap.inProtectedFolder) return 'in a protected folder';
  if (snap.documentName === 'Actor') {
    if (snap?.type !== 'npc') return snap?.type === 'character' ? 'a character sheet: never touched' : `a ${snap.type} Actor: only NPC Actors are removed`;
    if (snap.playerOwned) return 'owned by a player';
    if (snap.onScene) return 'has tokens on a scene: remove the tokens first';
  }
  if (snap.onHotbar) return 'on a hotbar';
  const refs = dependents.get(f.sourceId);
  if (refs?.length) return `still referenced by ${refs.slice(0, 3).join(', ')}${refs.length > 3 ? ', …' : ''}`;
  return null;
}

/**
 * Builds the preview for a sync set against the world. world: {docs: [snapshots], characterCount}.
 * ctx: {includeDrafts, deleteUnscoped, retiredIds:Set, ledger:{}, buildFlag(record, manifest), externalIds:Set,
 *   locationIds:Set|null, routeIds:Set|null, shopIds:Set|null, specialistApi(kind), moduleHas(kind, id), validateExtra(records),
 *   copyCount(sourceId)}.
 */
export function planSync(set, world, ctx = {}) {
  const errors = [...set.errors], rows = [], notes = [];
  const docs = (world.docs ?? []).filter(Boolean);
  const failures = [];
  const bySource = new Map();
  for (const snap of docs) { const id = snap.flag?.sourceId; if (id) (bySource.get(id) ?? bySource.set(id, []).get(id)).push(snap); }
  // A Map, because contract (0.2) packages resolve cross-file refs through checkContractGraph, which ignores a plain Set.
  // Later entries win: world documents, then other Manager/specialist ids, then the records in this sync set.
  const knownIds = new Map();
  for (const id of ctx.externalIds ?? []) knownIds.set(id, {});
  for (const [id, snaps] of bySource) knownIds.set(id, {entity_type: snaps[0]?.flag?.entityType, scope: snaps[0]?.flag?.scope});
  for (const id of set.allIds) if (!knownIds.has(id)) knownIds.set(id, {});
  for (const [id, {record}] of set.records) knownIds.set(id, {entity_type: record.entity_type, scope: record.scope});

  // 1. every Manager file must validate as it would on a normal import; one bad file stops the whole sync.
  for (const file of set.managerFiles) {
    for (const e of validatePackage(file.payload, knownIds)) errors.push(`${file.filename}: ${e}`);
  }
  if (!errors.length) errors.push(...(ctx.validateExtra?.([...set.records.values()].map(r => r.record)) ?? []));
  resetNormalForms();
  uuidSourceIds = new Map(docs.filter(d => d.uuid && d.flag?.sourceId).map(d => [d.uuid, d.flag.sourceId]));
  artMode.replace = Boolean(ctx.replaceArt);
  recreateMode.on = Boolean(ctx.recreateTypeChange);
  actorMode.update = Boolean(ctx.updateActors);
  keptUseMode.use = actorMode.update ? useMap(ctx.useKeptEdits) : {};
  const plan = {ok: !errors.length, errors, rows, notes, set, counts: {}, lost: 0, metadataRefreshes: 0, scope: {}, characterCount: world.characterCount ?? 0, deleteUnscoped: Boolean(ctx.deleteUnscoped), overwriteEdited: Boolean(ctx.overwriteEdited), replaceArt: Boolean(ctx.replaceArt), updateActors: Boolean(ctx.updateActors), archiveMissing: false, archive: {on: false}, updateExternal: ctx.updateExternal === true};
  const lines = [...set.lines.values()];
  plan.scope = {
    files: set.files.map(f => ({filename: f.filename, origin: f.origin, kind: f.kind, records: f.records, packageId: f.packageId, version: f.version})),
    lines: lines.map(l => ({packageId: l.packageId, versions: [...l.versions], files: l.files, records: l.ids.size, inWorld: docs.filter(s => s.flag?.packageId === l.packageId).length})),
    totalIds: set.allIds.size
  };
  if (errors.length) return finish(plan);

  // Version guard: syncing an older package over newer content is allowed but called out.
  for (const l of lines) {
    const newest = docs.filter(s => s.flag?.packageId === l.packageId).map(s => s.flag.packageVersion).filter(Boolean).sort(compareVersions).at(-1);
    const mine = [...l.versions].sort(compareVersions).at(-1);
    if (newest && mine && compareVersions(mine, newest) < 0) notes.push(`${l.packageId}: this sync is version ${mine} but the world has version ${newest}. Package wins, so the older content will replace it.`);
  }

  // 2. records that become world documents
  const recordList = [...set.records.values()].map(r => r.record);
  const order = dependencyOrder(recordList).order;
  const have = new Set(), planned = new Set();
  const available = new Set([...bySource.keys(), ...set.allIds]);
  const kinds = {create: 0, overwrite: 0, rebind: 0};
  const offers = [], rebindOld = new Set();
  for (const [id, reason] of set.refusedIds) rows.push(untouched(id, id, 'Record', reason, {refused: true}));
  for (const id of order) {
    const {record, manifest, filename} = set.records.get(id);
    if (isLocationRecord(record) || isRouteRecord(record) || isShopRecord(record)) continue; // handed to their module below
    const kind = record.foundry?.document_type ?? `${record.entity_type} (unmapped)`;
    const name = record.foundry?.data?.name ?? record.name ?? id;
    const base = {id, name, kind, record, manifest, filename};
    const handoff = domainHandoff(record);
    if (record.scope === 'campaign_state') { rows.push(untouched(id, name, kind, 'Campaign state belongs to its own module; Manager never imports it.', base)); continue; }
    if (handoff) { rows.push(untouched(id, name, kind, handoff, {...base, refused: true})); continue; }
    if (!record.foundry?.data) { rows.push(untouched(id, name, kind, 'No Foundry projection; the record stays view-only.', base)); continue; }
    const snaps = bySource.get(id) ?? [];
    if (BLOCKED_STATUSES.has(record.status)) { rows.push(untouched(id, name, kind, `${record.status} records are not synced; any world copy is left as it is.`, base)); continue; }
    if (record.status !== 'approved' && !ctx.includeDrafts) { rows.push(untouched(id, name, kind, 'Unapproved record; the Import profile leaves drafts out. Any world copy is left as it is.', base)); continue; }
    if (record.foundry.document_type === 'Actor' && record.foundry.data?.type === 'character') { rows.push(untouched(id, name, kind, 'Player characters are never created or changed by Sync.', {...base, refused: true})); continue; }
    if (snaps.length > 1) { rows.push(untouched(id, name, kind, `${snaps.length} world documents share this id; resolve that in Foundry first.`, {...base, refused: true})); continue; }
    if (!snaps.length) {
      // 0.64.0: `supersedes`. An old id bound in this world offers to be replaced in place; the GM picks per row.
      const offer = offerFor(record, bySource);
      if (offer) {
        const choice = ['yes', 'no', 'skip'].includes(ctx.supersedeChoices?.[id]) ? ctx.supersedeChoices[id] : 'yes';
        const oldName = offer.snap?.name ?? offer.oldId;
        offers.push({newId: id, oldId: offer.oldId, oldName, newName: name, kind, choice, state: offer.state, reason: offer.reason ?? null});
        if (offer.state !== 'offer') { rows.push(untouched(id, name, kind, offer.reason, {...base, refused: true})); continue; }
        if (choice === 'skip') { rows.push(untouched(id, name, kind, `Skipped: you chose to leave ${oldName} and this replacement for later. Neither is changed.`, base)); continue; }
        if (choice === 'yes') {
          try {
            const p = planRebind(record, offer.snap);
            if (p.refuse) { rows.push(untouched(id, name, kind, p.refuse, {...base, refused: true})); continue; }
            const lost = lostOf(p.changes);
            rows.push({group: 'rebind', key: rowKey('rebind', kind, id), id, name, kind, snap: offer.snap, ops: p, changes: p.changes, lost, artKept: p.artKept?.length ? p.artKept : null,
              supersedes: {oldId: offer.oldId, oldName}, reason: `Replaces ${oldName} in place (same document, tokens, ownership and folder kept): ${plural(p.changes.length, 'difference')}.${p.notes?.length ? ` ${p.notes.join('; ')}.` : ''}`, ...base});
            kinds.rebind++; planned.add(id); rebindOld.add(offer.oldId);
          } catch (error) {
            failures.push({id, name, step: 'compare', message: String(error?.message ?? error), stack: error?.stack ?? null});
            rows.push(untouched(id, name, kind, `Could not compare this record with ${oldName} (${String(error?.message ?? error)}); nothing is changed.`, {...base, refused: true, failed: true}));
          }
          continue;
        }
        // 'no': import the new record as its own document below; the old one is kept (never deleted by this sync).
      }
      if (ctx.retiredIds?.has(id)) { rows.push(untouched(id, name, kind, 'This id was deleted by an earlier sync and stays retired (ids are never reused). Give the record a new id.', {...base, refused: true, retired: true, allowable: !set.supersedes.has(id) && !ctx.supersededIds?.has(id)})); continue; }
      const sameName = (world.unflaggedNames?.[record.foundry.document_type] ?? new Set());
      if (sameName.has?.(record.foundry.data.name)) { rows.push(untouched(id, name, kind, `An unmanaged document with this name exists${blockerAt(world, record.foundry.document_type, record.foundry.data.name)}; delete or rename it first.`, {...base, refused: true})); continue; }
      rows.push({group: 'create', key: rowKey('create', kind, id), id, name, kind, reason: 'New record.', changes: [], lost: 0, ...base});
      kinds.create++; planned.add(id); continue;
    }
    const snap = snaps[0];
    if (snap.documentName !== record.foundry.document_type) { rows.push(untouched(id, name, kind, `The world document is a ${snap.documentName}, not a ${record.foundry.document_type}.`, {...base, refused: true})); continue; }
    if (snap.archived) {
      // 0.75.0: a document an earlier Sync archived comes back by itself now that a ticked pack carries its record again; one archived by hand does not.
      if (snap.lifecycle?.archivedBy !== 'sync') { rows.push(untouched(id, name, kind, 'Archived in Manager; restore it before it can be synced.', {...base, refused: true})); continue; }
      rows.push({group: 'restore', key: rowKey('restore', kind, id), id, name: snap.name ?? name, kind, snap, changes: [], lost: 0, record, manifest, filename,
        reason: 'Archived by an earlier Sync and now in the chosen packs again: restored to its folder and readable as before. Its content is then compared as usual.'});
    }
    const rowsBefore = rows.length;
    let artKept = null, keptEdits = null;
    try {
      const p = PLANNERS[record.foundry.document_type](record, snap);
      if (p.refuse) { rows.push(untouched(id, name, kind, p.refuse, {...base, refused: true})); continue; }
      if (p.recreate) {
        rows.push({group: 'recreate', key: rowKey('recreate', kind, id), id, name, kind, snap, recreate: p.recreate,
          reason: `The world Item is a ${p.recreate.from}; the package says ${p.recreate.to}. It is deleted and created again from the package (copies on character sheets are untouched).`,
          changes: [{path: 'type', label: 'Item type', from: p.recreate.from, to: p.recreate.to, gmEdited: false}], lost: 0, ...base});
        planned.add(id); continue;
      }
      if (p.artKept?.length) artKept = p.artKept;
      if (p.keptEdits?.length) keptEdits = p.keptEdits;
      const meta = metaDiff(snap.flag, ctx.buildFlag?.(record, manifest, available) ?? snap.flag);
      // 0.71.0: an activity whose effect link is missing or points at an old id is a quiet refresh, not a content difference.
      if (record.foundry.document_type === 'Item' && activityLinksNeeded(record, snap.raw)) meta.push('activity effect links');
      const stillKept = (p.keptEdits ?? []).filter(e => !e.use);
      if (!p.contentChange && !meta.length && stillKept.length) {
        // 0.108.1: not "already matches": the Actor differs from the package in fields you changed, and Sync is keeping them.
        const artWords = p.artKept?.length ? ` ${artSentence(p.artKept.map(a => a.path), kind)}.` : '';
        rows.push(untouched(id, name, kind, `No package changes since your last import. Kept your values: ${keptSentence(stillKept)}.${artWords}`, {...base, keptEdited: true, keptActor: true, editedFields: stillKept.map(e => e.label), snap}));
        have.add(id); continue;
      }
      if (!p.contentChange && !meta.length) { rows.push(untouched(id, name, kind, `Already matches the package.${p.notes.length ? ` ${p.notes.join('; ')}.` : ''}`, {...base, unchanged: true})); have.add(id); continue; }
      const lost = lostOf(p.changes);
      // 0.74.0: with "Also update Actors from the package" the three-way rule (planActor) already protects what is the GM's, so an Actor is not kept for an edit.
      const edited = p.contentChange && !p.actorUpdate ? editedFields(record, snap, p.changes) : [];
      const rn = p.contentChange ? renameOf(snap, p) : null;
      const renameRow = partial => ({group: 'rename', renameOnly: !partial, partial, key: rowKey('rename', kind, id), id, kind, snap, changes: partial ? [] : p.changes.filter(c => c.path === 'name'), lost: 0,
        ops: partial ? {rename: {from: rn.from, to: rn.to}} : p, rename: {from: rn.from, to: rn.to},
        reason: `Renamed in the package: ${rn.from} → ${rn.to}. The same ${kind === 'JournalEntry' ? 'journal' : kind === 'RollTable' ? 'roll table' : kind.toLowerCase()} keeps its id, links, folder, ownership and sheets.${partial ? ' Your other edits to it are kept.' : ''}`, ...base, name: rn.to});
      const nameTaken = rn?.safe && Boolean(world.unflaggedNames?.[record.foundry.document_type]?.has?.(rn.to));
      if (edited.length && !ctx.overwriteEdited) {
        // Edited in this world since the import: left alone, with what would differ available on expand.
        let shown = p.changes;
        if (rn?.safe) {
          // 0.74.0: a rename the GM did not make by hand follows the package even when the rest of the record is kept (only the name is written).
          if (nameTaken) rows.push(untouched(id, name, kind, `Not renamed to ${rn.to}: an unmanaged document with that name exists${blockerAt(world, record.foundry.document_type, rn.to)}; delete or rename it first.`, {...base, refused: true}));
          else { rows.push(renameRow(true)); shown = p.changes.filter(c => c.path !== 'name'); }
        }
        rows.push(untouched(id, name, kind, `Kept: edited in your world (${edited.slice(0, 4).join(', ')}${edited.length > 4 ? `, +${edited.length - 4} more` : ''}). Tick "Also overwrite records I edited" to replace it with the package's version.`,
          {...base, keptEdited: true, changes: shown, editedFields: edited, snap}));
        have.add(id); continue;
      }
      if (rn?.safe && !edited.length && p.changes.every(c => RENAME_OK.has(c.path))) {
        // Only the name (and stored record text) differs: a rename, not a replacement.
        if (nameTaken) { rows.push(untouched(id, name, kind, `Not renamed to ${rn.to}: an unmanaged document with that name exists${blockerAt(world, record.foundry.document_type, rn.to)}; delete or rename it first.`, {...base, refused: true})); have.add(id); continue; }
        rows.push(renameRow(false)); continue;
      }
      if (!p.contentChange) {
        rows.push({group: 'overwrite', metadataOnly: true, key: rowKey('overwrite', kind, id), id, name, kind, reason: `Content already matches; refreshes ${meta.join(', ')}.`, changes: [], lost: 0, snap, ops: p, ...base});
        plan.metadataRefreshes++; continue;
      }
      rows.push({group: 'overwrite', key: rowKey('overwrite', kind, id), id, name, kind, ...(p.actorUpdate ? {actorUpdate: true} : {}), reason: `${rn?.safe ? `Also renamed: ${rn.from} → ${rn.to}. ` : ''}${plural(p.changes.length, 'difference')} from the package${lost ? `, ${lost} of them replace a GM edit` : ''}.${stillKept.length ? ` Kept your values: ${keptSentence(stillKept)}.` : ''}${p.notes.length ? ` ${p.notes.join('; ')}.` : ''}`,
        changes: p.changes, lost: Math.max(lost, edited.length), snap, ops: p, ...base});
      kinds.overwrite++; plan.lost += Math.max(lost, edited.length);
    } catch (error) {
      // One document that cannot be compared must not stop the whole preview: it is left exactly as it is (never written, never deleted).
      failures.push({id, name, step: 'compare', message: String(error?.message ?? error), stack: error?.stack ?? null});
      rows.push(untouched(id, name, kind, `Could not compare this record with the world copy (${String(error?.message ?? error)}); it is left as it is.`, {...base, refused: true, failed: true}));
    } finally {
      // 0.70.0: whatever happened to the record, the row says whose art it is keeping.
      if (artKept) for (const row of rows.slice(rowsBefore)) row.artKept = artKept;
      if (keptEdits) for (const row of rows.slice(rowsBefore)) row.keptEdits = keptEdits;
    }
  }

  // 0.111.1: a required link to a record this Sync will not write (refused: retired id, an unmanaged document with the same name, archived by
  // hand ...) and that no live world document carries would fail to bind after the write ("Required link X: missing"). Say so in the preview.
  {
    const blocked = new Map(rows.filter(r => r.group === 'untouched' && r.refused && r.id && r.reason && !(bySource.get(r.id) ?? []).some(sn => !sn.archived)).map(r => [r.id, r]));
    const written = rows.filter(r => ['create', 'overwrite', 'rebind', 'recreate', 'rename'].includes(r.group) && r.record);
    for (const row of written) for (const ref of row.record.refs ?? []) {
      const target = typeof ref === 'string' ? ref : ref?.target_id ?? ref?.id, optional = ref?.mode === 'optional' || ref?.optional === true;
      const why = !optional && target ? blocked.get(target) : null;
      if (why) notes.push(`${row.name}: its required link ${target} (${why.name}) will not bind because this Sync does not write that record: ${why.reason}`);
    }
  }

  // 3. records other modules own: passed on in update mode, never deleted from here
  planModuleRows(set, ctx, rows, errors, notes);

  // 4. deletions: Manager-flagged documents of these package lines that no sync file mentions
  const lineIds = new Set(lines.map(l => l.packageId));
  // "Also delete records not in these files" only means something when a Manager package is part of the sync;
  // with specialist files alone it would call every older record missing.
  const unscoped = Boolean(ctx.deleteUnscoped) && set.managerFiles.length > 0;
  if (ctx.deleteUnscoped && !unscoped) notes.push('"Also delete records not in these files" is ignored: this sync has no Manager package, so Sync cannot tell which records are missing.');
  plan.deleteUnscoped = unscoped;
  // 0.64.0: a document whose id a package record supersedes is never "missing from the package": it is replaced (Yes) or kept.
  const held = new Set(set.supersedes.keys());
  for (const snap of docs) {
    const id = snap.flag?.sourceId;
    if (!id || !held.has(id) || rebindOld.has(id)) continue;
    rows.push(untouched(id, snap.name, snap.documentName, `Not removed: ${set.supersedes.get(id)} supersedes it. Replace it from the Replaces list, or delete it yourself.`, {kept: true, snap}));
  }
  // 0.75.0: with "Also archive records that are no longer in the package" a missing record is archived (reversible), never deleted.
  const archiveOn = Boolean(ctx.archiveMissing) && set.managerFiles.length > 0;
  if (ctx.archiveMissing && !archiveOn) notes.push('"Also archive records that are no longer in the package" is ignored: this sync has no Manager package, so Sync cannot tell which records are missing.');
  plan.archiveMissing = archiveOn;
  const candidates = archiveOn ? [] : docs.filter(s => {
    const f = s.flag;
    if (!f?.sourceId || set.allIds.has(f.sourceId) || held.has(f.sourceId)) return false;
    const line = f.packageId && f.packageId !== 'unknown' ? f.packageId : null;
    return line ? lineIds.has(line) : unscoped;
  });
  const doomed = new Set(candidates.map(s => s.flag.sourceId));
  const dependents = new Map();
  for (const s of docs) {
    const id = s.flag?.sourceId;
    if (!id || doomed.has(id)) continue; // a document that is itself going away cannot block
    if (set.records.has(id)) continue;   // the package's own refs are validated above
    for (const ref of Array.isArray(s.flag.refs) ? s.flag.refs : []) { const target = typeof ref === 'string' ? ref : ref?.id ?? ref?.target_id; if (target && doomed.has(target)) (dependents.get(target) ?? dependents.set(target, []).get(target)).push(id); }
  }
  let outOfScope = 0, noLine = 0;
  for (const s of docs) {
    const f = s.flag;
    if (!f?.sourceId || set.allIds.has(f.sourceId) || doomed.has(f.sourceId) || held.has(f.sourceId) || archiveOn) continue;
    outOfScope++;
    if (!f.packageId || f.packageId === 'unknown') noLine++;
  }
  for (const snap of candidates) {
    const f = snap.flag, kind = snap.documentName;
    try {
      const edited = ctx.overwriteEdited ? [] : editedFields(null, snap);
      const block = (bySource.get(f.sourceId)?.length ?? 0) > 1 ? `${bySource.get(f.sourceId).length} world documents share this id; resolve that in Foundry first` : deletable(snap, dependents);
      if (block) { rows.push(untouched(f.sourceId, snap.name, kind, `Not removed: ${block}.`, {kept: true, snap})); continue; }
      if (edited.length) {
        rows.push(untouched(f.sourceId, snap.name, kind, `Kept: edited in your world, no longer in the package (${edited.slice(0, 4).join(', ')}${edited.length > 4 ? `, +${edited.length - 4} more` : ''}). Tick "Also overwrite records I edited" to delete it too.`,
          {keptEdited: true, keptRemoved: true, snap, editedFields: edited}));
        continue;
      }
      const copies = ctx.copyCount?.(f.sourceId) ?? 0;
      rows.push({group: 'delete', key: rowKey('delete', kind, f.sourceId), id: f.sourceId, name: snap.name, kind, snap, changes: [], lost: 0,
        reason: `Imported by Manager from ${f.packageId ?? 'an earlier import'} and not in this sync.${copies ? ` ${copies} copy/copies on character sheets stay exactly as they are.` : ''}`, copies});
    } catch (error) {
      // Never delete a document that could not be checked.
      failures.push({id: f.sourceId, name: snap.name, step: 'delete check', message: String(error?.message ?? error), stack: error?.stack ?? null});
      rows.push(untouched(f.sourceId, snap.name, kind, `Not removed: could not be checked (${String(error?.message ?? error)}).`, {kept: true, snap, failed: true}));
    }
  }
  if (archiveOn) planArchive(plan, set, docs, ctx, {held, rows, notes, failures});
  planPartnerRestores(plan, set, ctx, rows);
  plan.outOfScope = {records: outOfScope, withoutLine: noLine};
  if (noLine && !unscoped) notes.push(`${plural(noLine, 'Manager-imported record')} have no package line (imported by an older version). They are kept; tick "Also delete records not in these files" to let Sync remove those that no file mentions.`);
  if (unscoped && noLine) notes.push(`"Also delete records not in these files" is on: Manager-imported records without a package line that no chosen file mentions are deleted (${candidates.filter(c => !c.flag.packageId || c.flag.packageId === 'unknown').length} of them are in the Delete list or marked Not removed).`);
  plan.kinds = kinds;
  plan.offers = offers;
  // Specialist files that carry `supersedes` (Renown entries): the owning module re-keys its own state before its import.
  plan.specialistSupersedes = set.specialistFiles.filter(f => f.supersedes?.items?.length).map(f => ({filename: f.filename, kind: f.kind, items: f.supersedes.items, map: f.supersedes.map,
    pending: ctx.supersedePreview ? ctx.supersedePreview(f.kind, f.supersedes) : null}));
  for (const sp of plan.specialistSupersedes) notes.push(`${sp.filename}: ${plural(sp.items.length, 'id')} are superseded (${sp.items.slice(0, 4).map(i => `${i.old} → ${i.new}`).join(', ')}${sp.items.length > 4 ? ', …' : ''}). ${SPECIALISTS[sp.kind]?.label ?? 'The owning module'} re-keys its own saved state first, keeping progress.`);
  plan.failures = failures;
  if (failures.length) notes.unshift(`${plural(failures.length, 'record')} could not be compared and were left exactly as they are (${failures.slice(0, 3).map(x => `${x.id}: ${x.message}`).join('; ')}${failures.length > 3 ? '; …' : ''}). Nothing was written for them.`);
  return finish(plan);
}

/**
 * 0.75.0: "Also archive records that are no longer in the package". Managed documents (Manager source flag with a sourceId) whose id is in
 * none of the chosen files become Archive rows. Never: unflagged documents (never read), Character Actors, Actors a player owns, documents
 * marked Keep, in a protected folder, on a hotbar or with tokens on a scene, and anything a record in the chosen packs still needs
 * (hard references, followed through the world documents they need): those are listed as Kept. Records Locations and Quest Log own are
 * asked through their archive API when it exists, and listed as "Not archived" when it does not.
 */
function planArchive(plan, set, docs, ctx, {held, rows, notes, failures}) {
  const info = plan.archive = {on: true, explain: ARCHIVE_EXPLAIN, byKind: {}, byLine: {}, keptReferenced: 0, kept: 0, already: 0, notArchived: 0, partner: {}, referencedIds: new Set()};
  const referenced = referenceMap(set, docs);
  info.referencedIds = new Set(referenced.keys());
  const bump = (map, key) => { map[key] = (map[key] ?? 0) + 1; };
  const byId = new Map();
  for (const s of docs) { const id = s.flag?.sourceId; if (id) (byId.get(id) ?? byId.set(id, []).get(id)).push(s); }
  const names = list => `${list.slice(0, 3).join(', ')}${list.length > 3 ? ', …' : ''}`;
  for (const snap of docs) {
    const f = snap.flag, id = f?.sourceId, kind = snap.documentName;
    if (!id || set.allIds.has(id) || held.has(id)) continue;
    if (snap.archived) { info.already++; continue; }
    try {
      const refs = referenced.get(id);
      if (refs?.length) { info.keptReferenced++; rows.push(untouched(id, snap.name, kind, `Kept: still referenced by ${names(refs)} in the chosen packs.`, {kept: true, keptReferenced: true, snap})); continue; }
      if ((byId.get(id)?.length ?? 0) > 1) { info.kept++; rows.push(untouched(id, snap.name, kind, `Not archived: ${byId.get(id).length} world documents share this id; resolve that in Foundry first.`, {kept: true, snap})); continue; }
      const block = archiveBlock(snap);
      if (block) { info.kept++; rows.push(untouched(id, snap.name, kind, `Not archived: ${block}.`, {kept: true, snap})); continue; }
      const line = f.packageId && f.packageId !== 'unknown' ? f.packageId : 'no package line';
      bump(info.byKind, kind); bump(info.byLine, line);
      rows.push({group: 'archive', key: rowKey('archive', kind, id), id, name: snap.name, kind, snap, changes: [], lost: 0, line,
        reason: `Imported by Manager from ${line} and not in the chosen packs. Archived, not deleted: hidden from players, restorable, its id stays live.`});
    } catch (error) {
      failures.push({id, name: snap.name, step: 'archive check', message: String(error?.message ?? error), stack: error?.stack ?? null});
      rows.push(untouched(id, snap.name, kind, `Not archived: could not be checked (${String(error?.message ?? error)}).`, {kept: true, snap, failed: true}));
    }
  }
  // Locations and Quest Log: the ledger lists what Manager handed over. Only those ids are ever asked about.
  const handled = new Set(), ledger = ctx.ledger ?? {};
  for (const [key, entries] of Object.entries(ledger)) for (const [id, entry] of Object.entries(entries ?? {})) {
    const kind = entry?.kind;
    if (!isPartnerKind(kind) || handled.has(`${kind}|${id}`)) continue;
    if (set.allIds.has(id) || held.has(id)) continue;
    if (ctx.moduleHas?.(kind, id) === false) continue; // already gone from that module
    handled.add(`${kind}|${id}`);
    const spec = PARTNERS[kind], name = entry.name ?? id, part = info.partner[kind] ??= {label: spec.label, archive: 0, already: 0, kept: 0, notArchived: 0, api: Boolean(ctx.partnerArchive?.(kind))};
    if (entry.archived) { part.already++; info.already++; continue; }
    const refs = referenced.get(id);
    if (refs?.length) { part.kept++; info.keptReferenced++; rows.push(untouched(id, name, kind, `Kept: still referenced by ${names(refs)} in the chosen packs.`, {kept: true, keptReferenced: true, external: true, module: spec.label})); continue; }
    if (!part.api) { part.notArchived++; info.notArchived++; rows.push(untouched(id, name, kind, `Not archived: needs a ${spec.label} update (${spec.label} has no ${spec.archive}/${spec.restore} yet). It stays as it is.`, {notArchived: true, external: true, module: spec.label})); continue; }
    part.archive++; bump(info.byKind, kind); bump(info.byLine, key.startsWith('specialist:') ? key.slice(11) : key);
    rows.push({group: 'archive', key: rowKey('archive', kind, id), id, name, kind, external: true, partner: true, module: spec.label, ledgerKey: key, ledgerInfo: entry, changes: [], lost: 0, line: key.startsWith('specialist:') ? key.slice(11) : key,
      reason: `Handed to ${spec.label} by an earlier import and not in the chosen packs. ${spec.label} archives it (hidden, restorable); it deletes nothing.`});
  }
  // The generic "Not removed: remove it in X" line is replaced by the archive rows above for the ids handled here.
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].notRemoved && handled.has(`${rows[i].kind}|${rows[i].id}`)) rows.splice(i, 1);
  info.total = rows.filter(r => r.group === 'archive').length;
}

/** 0.75.0: a Location or Quest that an earlier Sync had the owning module archive, and that the chosen packs carry again, is restored there first. */
function planPartnerRestores(plan, set, ctx, rows) {
  const seen = new Set();
  for (const [key, entries] of Object.entries(ctx.ledger ?? {})) for (const [id, entry] of Object.entries(entries ?? {})) {
    const kind = entry?.kind;
    if (!entry?.archived || !isPartnerKind(kind) || !set.allIds.has(id) || seen.has(`${kind}|${id}`)) continue;
    seen.add(`${kind}|${id}`);
    const spec = PARTNERS[kind], name = entry.name ?? id;
    if (!ctx.partnerArchive?.(kind)) { rows.push(untouched(id, name, kind, `Archived in ${spec.label} by an earlier Sync; update ${spec.label} so Sync can restore it.`, {notArchived: true, external: true, module: spec.label})); continue; }
    rows.push({group: 'restore', key: rowKey('restore', kind, id), id, name, kind, external: true, partner: true, module: spec.label, ledgerKey: key, ledgerInfo: entry, changes: [], lost: 0,
      reason: `Archived in ${spec.label} by an earlier Sync and now in the chosen packs again: ${spec.label} restores it before the record is handed over.`});
  }
}

function planModuleRows(set, ctx, rows, errors, notes) {
  const records = [...set.records.values()].map(r => r.record);
  const upd = true, drafts = Boolean(ctx.includeDrafts);
  const map = (action, reason) => action === 'create' ? 'create' : action === 'update' ? 'overwrite' : 'untouched';
  const push = (record, moduleLabel, kind, res, extra = {}) => {
    let group = map(res.action), more = {}, reason = res.reason;
    const name = record.location?.name ?? record.route?.name ?? record.name ?? record.id;
    // 0.76.0: with "Also update existing locations, routes and shops" off, an existing record is never handed on again: no ledger look-up, no first-time overwrite.
    if (group === 'overwrite' && ctx.updateExternal !== true) {
      rows.push({group: 'untouched', key: rowKey('untouched', kind, record.id), id: record.id, name, kind, record, external: true, module: moduleLabel, keptSwitchOff: true,
        reason: `Kept: update switch off. ${moduleLabel} keeps its copy; turn on "${UPDATE_EXTERNAL_LABEL}" to replace its definition.`, changes: [], lost: 0, refused: false, ...extra});
      return;
    }
    if (group === 'create') more = {fp: handoffFingerprint(record)}; // remembered after the hand-off, so the next sync can say Unchanged
    if (group === 'overwrite') {
      const fp = handoffFingerprint(record), entry = ctx.ledger?.[ledgerKey(extra.line)]?.[record.id];
      const d = handoffDecision({fp, entry, held: ctx.heldFingerprint?.(moduleLabel === 'Merchants' ? 'shops' : 'locations', record.id) ?? null, overwriteEdited: ctx.overwriteEdited});
      group = d.group; more = {fp, ...(d.unchanged ? {unchanged: true} : {}), ...(d.keptEdited ? {keptEdited: true} : {})};
      const renamed = entry?.name && name && entry.name !== name && !d.unchanged && !d.keptEdited ? `Renamed in the package: ${entry.name} → ${name}. ` : '';
      reason = d.unchanged ? `Already matches the package (last handed to ${moduleLabel} unchanged).` : d.keptEdited ? `Kept: edited in ${moduleLabel}. Tick "Also overwrite records I edited" to replace it.`
        : `${renamed}${res.reason} ${d.first ? 'No earlier import is recorded for this record, so it is passed on once and remembered. ' : ''}Passed to ${moduleLabel}, which keeps its own state; no per-field preview is available.`;
    }
    rows.push({group, key: rowKey(group, kind, record.id), id: record.id, name, kind, record, external: true, module: moduleLabel,
      reason, changes: [], lost: 0, refused: res.action === 'blocked', ...more, ...extra});
  };
  const locationIds = ctx.locationIds ?? null;
  const endpoints = new Set(locationIds ?? []);
  for (const r of records) if (isLocationRecord(r) && ['create', 'update'].includes(planLocation(r, {existingIds: locationIds, includeDrafts: drafts, updateExisting: upd}).action)) endpoints.add(r.id);
  for (const r of records) {
    if (isLocationRecord(r)) push(r, 'Codex', 'Location', planLocation(r, {existingIds: locationIds, includeDrafts: drafts, updateExisting: upd}), {line: set.records.get(r.id).manifest.package_id});
    else if (isRouteRecord(r)) push(r, 'Codex', 'Route', planRoute(r, {existingIds: ctx.routeIds ?? null, locationIds: endpoints, includeDrafts: drafts, updateExisting: upd}), {line: set.records.get(r.id).manifest.package_id});
    else if (isShopRecord(r)) push(r, 'Merchants', r.entity_type, planShop(r, {existingIds: ctx.shopIds ?? null, includeDrafts: drafts, updateExisting: upd}), {line: set.records.get(r.id).manifest.package_id});
  }
  for (const file of set.specialistFiles) {
    const spec = SPECIALISTS[file.kind], api = ctx.specialistApi?.(file.kind) ?? null;
    const canUpdate = Boolean(api) && updatesExisting(file.kind, api) || (!api && spec.canUpdate);
    const res = planSpecialist(file.kind, file.payload, api, {updateExisting: canUpdate, overwriteEdited: Boolean(ctx.overwriteEdited)});
    for (const e of res.errors ?? []) errors.push(`${file.filename}: ${e}`);
    for (const n of res.notes ?? []) notes.push(`${file.filename}: ${n}`);
    for (const r of res.rows) {
      let group = r.action === 'create' ? 'create' : r.action === 'update' ? 'overwrite' : 'untouched', more = {}, note = '';
      if (group === 'create') more = {fp: handoffFingerprint(filterSpecialist(file.kind, file.payload, [r.id]))};
      if (group === 'overwrite') {
        const fp = handoffFingerprint(filterSpecialist(file.kind, file.payload, [r.id])), entry = ctx.ledger?.[ledgerKey(null, file.kind)]?.[r.id];
        const d = handoffDecision({fp, entry, held: ctx.heldFingerprint?.(file.kind, r.id) ?? null, overwriteEdited: ctx.overwriteEdited});
        group = d.group; more = {fp, ...(d.unchanged ? {unchanged: true} : {}), ...(d.keptEdited ? {keptEdited: true} : {})};
        if (d.unchanged) note = `Already matches the package (last handed to ${spec.label} unchanged).`;
        else if (d.keptEdited) note = `Kept: edited in ${spec.label}. Tick "Also overwrite records I edited" to replace it.`;
        else if (d.first) note = 'No earlier import is recorded for this record, so it is passed on once and remembered.';
      }
      const reason = group === 'untouched' && !canUpdate && !spec.canUpdate && /exist|kept/i.test(r.reason ?? '') ? `${spec.label} does not update records that already exist; kept as they are. ${r.reason}` : r.reason;
      // Renown reports what an update changes (field names, counts of milestones, rewards, entries), so its rows say that instead of "no preview".
      const detailed = file.kind === 'factions' && group === 'overwrite' && canUpdate;
      rows.push({group, key: rowKey(group, r.kind, r.id), id: r.id, name: r.name, kind: r.kind, external: true, module: spec.label, specialist: file.kind, filename: file.filename, ...more,
        reason: more.unchanged || (more.keptEdited && group === 'untouched' && note) ? note : group === 'overwrite' ? `${note ? note + ' ' : ''}` + `${reason} ${detailed ? `Passed to ${spec.label}, which saves a snapshot of the old definition first and keeps standings, claims, requests, choices and what the party learned.` : `Passed to ${spec.label}, which keeps its own state; no per-field preview is available.`}` : reason,
        changes: [], lost: 0, refused: r.action === 'blocked', ...(r.keptEdited ? {keptEdited: true} : {})});
    }
  }
  // Records an earlier import passed on that these files no longer carry: Manager never reaches into the other module to remove them.
  const wanted = new Set(rows.filter(r => r.external).map(r => r.id));
  const keys = [...[...set.lines.keys()].map(p => ledgerKey(p)), ...[...new Set(set.specialistFiles.map(f => f.kind))].map(k => ledgerKey(null, k))];
  for (const key of keys) {
    for (const [id, info] of Object.entries(ctx.ledger?.[key] ?? {})) {
      if (set.allIds.has(id) || wanted.has(id)) continue;
      if (ctx.moduleHas?.(info.kind, id) === false) continue; // already gone from that module
      rows.push(untouched(id, info.name ?? id, info.kind ?? 'Record', `Not removed: remove it in ${info.module ?? 'its module'} (Manager never deletes another module's records).`, {notRemoved: true, module: info.module}));
    }
  }
}

function finish(plan) {
  const c = {create: 0, overwrite: 0, rebind: 0, rename: 0, actorUpdates: 0, delete: 0, archive: 0, restore: 0, untouched: 0, refused: 0, notRemoved: 0, keptEdited: 0, keptRemoved: 0, keptReferenced: 0, notArchived: 0};
  for (const r of plan.rows) {
    if (r.group === 'overwrite' && r.metadataOnly) { c.metadataRefreshes = (c.metadataRefreshes ?? 0) + 1; continue; }
    if (r.group === 'overwrite' && r.actorUpdate) c.actorUpdates++; // also counted as an overwrite: it is one, listed in its own group
    if (r.group === 'recreate') { c.recreate = (c.recreate ?? 0) + 1; continue; }
    c[r.group]++;
    if (r.group === 'untouched' && r.refused) c.refused++;
    if (r.notRemoved) c.notRemoved++;
    if (r.keptEdited) c.keptEdited++;
    if (r.keptSwitchOff) c.keptSwitch = (c.keptSwitch ?? 0) + 1;
    if (r.keptRemoved) c.keptRemoved++;
    if (r.keptReferenced) c.keptReferenced++;
    if (r.notArchived) c.notArchived++;
  }
  c.untouched += plan.outOfScope?.records ?? 0;
  c.metadataRefreshes ??= 0;
  const withArt = plan.rows.filter(r => r.artKept?.length && !r.external);
  c.artKept = withArt.length;
  plan.artKept = withArt.map(r => ({key: r.key, id: r.id, name: r.name, kind: r.kind, group: r.group, summary: artSentence(r.artKept.map(a => a.path), r.kind), fields: r.artKept}));
  plan.counts = c;
  plan.keptReplace = replacementSummary(plan.rows.filter(r => r.group === 'overwrite' && !r.external));
  c.keptActors = new Set(plan.rows.filter(r => r.keptEdits?.length && !r.external).map(r => r.id)).size;
  plan.fingerprint = contentHash(plan.rows.map(r => [r.group, r.key, contentHash(r.ops ? {f: r.ops.fields, i: r.ops.items, p: r.ops.pages, r: r.ops.results, e: r.ops.effects, n: r.rename} : r.reason)]));
  c.supersedeFiles = (plan.specialistSupersedes ?? []).filter(x => x.pending !== 0).length;
  plan.records = c.create + c.overwrite + c.rebind + c.rename + (c.recreate ?? 0);
  // 0.72.1: the run button says what it does. Metadata refreshes are not "replaced" records, and nothing is "deleted" unless it is.
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const parts = [];
  const basic = c.create + c.overwrite + c.rebind;
  if (basic > 0) parts.push(`${!c.overwrite && !c.rebind ? 'Create' : 'Replace'} ${plural(basic, 'record')}${c.rebind ? ` (${c.rebind} in place)` : ''}`);
  if (c.rename > 0) parts.push(`rename ${plural(c.rename, 'record')}`);
  if (c.recreate > 0) parts.push(`recreate ${plural(c.recreate, 'Item')}`);
  if (c.metadataRefreshes > 0) parts.push(`refresh metadata on ${plural(c.metadataRefreshes, 'record')}`);
  if (c.delete > 0) parts.push(`delete ${c.delete}`);
  if (c.archive > 0) parts.push(`archive ${plural(c.archive, 'record')}`);
  if (c.restore > 0) parts.push(`restore ${plural(c.restore, 'record')} from the archive`);
  const sentence = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? 'Apply changes';
  plan.buttonLabel = sentence.charAt(0).toUpperCase() + sentence.slice(1);
  plan.metadataOnly = plan.records === 0 && c.delete === 0 && c.archive === 0 && c.restore === 0 && c.metadataRefreshes > 0;
  plan.destructive = c.overwrite + c.rebind + c.delete + (c.recreate ?? 0) > 0;
  plan.renameOnly = !phraseRequired(plan);
  return plan;
}

/**
 * 0.74.0: the typed phrase guards a replacement. A plan whose only writes are renames of documents nobody renamed by hand (plus
 * rows that write nothing) is not one, so it runs without it. Computed from the rows themselves, here and again in the data layer.
 */
export function phraseRequired(plan) {
  const rows = plan?.rows ?? [];
  if (plan?.foldersOnly) return false;
  if (!rows.some(r => r.group === 'rename')) return true;
  if ((plan.specialistSupersedes ?? []).some(x => x.pending !== 0)) return true;
  return rows.some(r => ['create', 'overwrite', 'rebind', 'recreate', 'delete', 'archive', 'restore'].includes(r.group));
}

/** True when the typed text is the confirmation phrase (case and surrounding space do not matter). */
export const phraseOk = text => String(text ?? '').trim().toLowerCase() === SYNC_PHRASE.toLowerCase();

/**
 * 0.110.3: adds the folder moves Sync would make to a finished plan (read from the live world folders by `planFolderMoves`; nothing is written).
 * They are not rows: they only re-file documents Manager already imported, so they never need the typed phrase on their own. `foldersOnly` is
 * true when they are all the run would do.
 */
export function attachFolderMoves(plan, folderMoves) {
  const total = folderMoves?.total ?? 0;
  plan.folderMoves = folderMoves ?? {total: 0, moves: []};
  plan.counts.folderMoves = total;
  const others = plan.records > 0 || plan.counts.delete > 0 || plan.counts.archive > 0 || plan.counts.restore > 0 || plan.counts.metadataRefreshes > 0 || plan.counts.supersedeFiles > 0;
  plan.foldersOnly = total > 0 && !others && !plan.errors?.length;
  if (total > 0) {
    const sentence = `move ${total} document${total === 1 ? '' : 's'} to their new folders`;
    plan.buttonLabel = plan.foldersOnly ? sentence.charAt(0).toUpperCase() + sentence.slice(1) : `${plan.buttonLabel} and ${sentence}`;
  }
  return plan;
}
