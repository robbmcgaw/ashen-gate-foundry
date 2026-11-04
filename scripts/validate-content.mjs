// Runs authored content files through the modules' own import validators, exactly as General Manager would see them.
// Proves file shape and data-layer rules, not the live Foundry UI. Reads files only; writes nothing.
//
// Usage: node scripts/validate-content.mjs <file-or-folder> [...]
//   - every .json file is checked (folders recursively); a file is expected to be accepted...
//   - ...unless it sits in a folder named "invalid" or is named *.invalid.json: then it must be REJECTED
//     (used for "common mistakes" examples). Each such file may name the error it expects in a top-level
//     "_expect_error" string (a substring of one validator message); it is removed before validating.
//   - files the Import tab does not take are recognised by name and checked with their owner's own validator:
//     *.scene-moods.json (moods file; Manager > Scenes > Export & import, 0.35.0+), *.organize-rules.json (array of rules
//     or {rules}; Manager > Organize > Import), *.crosswalk.json (Profession Ledger baseline file; Ledger > GM Setup >
//     Tools and checks > Import baseline file) and *.npc-codex.json (ag-npc-codex-export/0.1; Library > NPC Codex >
//     Restore reveals). They are left out of the folder's ZIP bundle.
//   - gathering node files (*.gathering-nodes.json, or any file with "schema": "ag-gathering-nodes/1"; Profession Ledger 0.25.0+,
//     imported in Ledger > Gathering Nodes > Import nodes) are checked with the Ledger's own parser; a MAT-* id not defined
//     in the same folder gets a note. Also left out of the ZIP bundle.
//   - ag-downtime-source/0.1 files (activity records for Ashen Gate | Downtime; imported in Downtime > Activities > Import file…) are checked
//     with Downtime's own validator and left out of the ZIP bundle.
//   - ag-strain-config/0.1 files (Strain bands and Backfire schedule) are checked with Ashen Gate | Cinders' own validator;
//     Cinder / Power / BackfireTable records in a Manager package get Cinders' definition check (including a Cinder's
//     optional default art, cinder.art, from Cinders 0.9.0; a Cinder's bearer_items and the signature power kinds from Cinders 0.10.0).
//   - record-level modifiers blocks (ag-modifiers/0.1): Manager checks the shape, then each scope's owner checks its entries
//     (scope cinder: Cinders' exported validateModifiers; scope travel: Locations' travel-modifiers.mjs).
//   - Recipe records: the optional additional_gp_flavor (Manager 0.89.0; display flavour for the extra gold, 1-40 chars of lower-case letters,
//     digits, spaces, commas, apostrophes and hyphens; only with additional_gp > 0) is part of Manager's own package validation, so a mistake fails the file.
//   - each folder's accepted import files are also zipped together and read as a Manager ZIP bundle.
//   - quest files: an item reward (outcomes.item_rewards) whose ITEM-*, REC-* or MAT-* id is not defined in the same file or folder gets a note.
//   - Shop / Service / MerchantList records: Utilities' own import rules (shop items named by id outside the file get a note).
//   - Actor records: a Multiattack / Multi-attack / Extra Attack feature needs a valid flags.ashen-gate-battle-sim.multiattack (error). Any Item (embedded in an
//     Actor, or a standalone Item record) that carries flags.ashen-gate-battle-sim.saveEnds must pass Battle Sim's saveEndsProblems (error; data contract ag-combat-data/1). A record's provenance never
//     records approval or Robb (error; status is the only marker). The data contract additions useHint and spellPrefs on Items and targeting on the Actor (flags.ashen-gate-battle-sim) must pass
//     the shared rules' useHintProblems / spellPrefsProblems (spell names must be spell Items on the same Actor) / targetingProblems (error). foundry.folder_path deeper than 4 segments or naming Sandbox/Development/Approved/Draft/Alpha/Beta is a WARNING note.
// Exit code 1 when any file does not behave as expected.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../modules/ashen-gate-manager/scripts/vendor/jszip.min.js';
import { validatePackage } from '../modules/ashen-gate-manager/scripts/core.js';
import { compilePackage } from '../modules/ashen-gate-manager/scripts/workflows.js';
import { classifyDelivery } from '../modules/ashen-gate-manager/scripts/delivery.js';
import { markerTargets } from '../modules/ashen-gate-manager/scripts/import-fidelity.js';
import { flagWarnings } from '../modules/ashen-gate-manager/scripts/item-effects.js';
import { detectSpecialistFile, describeUnrecognized } from '../modules/ashen-gate-manager/scripts/specialist-handoff.js';
import { readImportBundle } from '../modules/ashen-gate-manager/scripts/zip-import.js';
import { createSceneMoods } from '../modules/ashen-gate-manager/scripts/scene-moods.js';
import { importRecords, GALLERY_MAX as LOCATION_GALLERY_MAX, normalizeExotics as locationExotics, NODE_ID as LOCATION_NODE_ID, ROUTES_RETIRED } from '../modules/ashen-gate-locations/scripts/model.mjs';
import { planQuestImport } from '../modules/ashen-gate-quest-manager/scripts/core.mjs';
import { validatePackage as validateTrees } from '../modules/ashen-gate-skill-trees/scripts/engine.mjs';
import { validateDefinition as validateCinderDefinition, categoriesFor } from '../modules/ashen-gate-cinders/scripts/cinder.mjs';
import * as cinderEngine from '../modules/ashen-gate-cinders/scripts/cinder.mjs';
import { modifierDefinitionChecks, MODIFIER_SCOPES } from '../modules/ashen-gate-manager/scripts/modifier-definitions.js';
import * as travelEngine from '../modules/ashen-gate-locations/scripts/travel-modifiers.mjs';
import { CONDITION_IDS as TRAVEL_CONDITION_IDS } from '../modules/ashen-gate-locations/scripts/overland-conditions.mjs';
import { validateConfig as validateStrainConfig } from '../modules/ashen-gate-cinders/scripts/strain.mjs';
import { planImport as planFactions } from '../modules/ashen-gate-factions/scripts/import.mjs';
import { planShopImport, importItemRefs, SHOP_IMPORT_TYPES } from '../modules/ashen-gate-merchants/scripts/core.mjs';
import { planFacilityImport } from '../modules/ashen-gate-headquarters/js/logic.mjs';
import { normalizeRecipe, EFFECT_NOTE_MAX } from '../modules/ashen-gate-profession-ledger/scripts/core.mjs';
import { cleanRecipeLabel, RECIPE_LABEL_MAX } from '../modules/ashen-gate-profession-ledger/scripts/recipe-labels.mjs';
import { materialMeta } from '../modules/ashen-gate-profession-ledger/scripts/exotic.mjs';
import { catalogCrosswalk, PROFESSION_KEYS } from '../modules/ashen-gate-profession-ledger/scripts/assign.mjs';
import { professionKey } from '../modules/ashen-gate-profession-ledger/scripts/checks.mjs';
import { parseBaselineFile } from '../modules/ashen-gate-profession-ledger/scripts/assign.mjs';
import { parseNodeFile, NODE_SCHEMA } from '../modules/ashen-gate-profession-ledger/scripts/nodes.mjs';
import { validateSource as validateDowntimeSource } from '../modules/ashen-gate-downtime/scripts/source.mjs';
import { validMultiattack, saveEndsProblems, useHintProblems, targetingProblems, spellPrefsProblems } from '../modules/ashen-gate-battle-sim/scripts/ag-rules-contracts.mjs';
import { featureProblems, featureReferenceProblems } from '../modules/ashen-gate-battle-sim/scripts/combat-flags.mjs';
import { planRevealsImport, isLinkId, REVEAL_FIELDS, LINK_PREFIXES } from '../modules/ashen-gate-manager/scripts/codex-record.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Core V14 weather effect ids; a world may add more. */
const CORE_WEATHER = Object.fromEntries(['leaves', 'rain', 'rainStorm', 'fog', 'snow', 'blizzard'].map(id => [id, {}]));
const JSZip = globalThis.JSZip;

/** Manager's own Organize rules validator, when this checkout has it (Manager 0.25.0+). */
async function organizeValidator() {
  const file = path.join(root, 'modules/ashen-gate-manager/scripts/organize.js');
  if (!fs.existsSync(file)) return null;
  return (await import(pathToFileURL(file))).validateRules;
}

/** NPC Codex (Manager 0.33.0) reads these without rejecting anything: a value it would drop or turn into other text is an error here. */
function codexChecks(rec) {
  const errors = [], id = rec.id;
  for (const k of ['role', 'appearance', 'signature_line', 'wants', 'knows', 'portrayal', 'session_role', 'stat_block'])
    if (rec[k] !== undefined && rec[k] !== null && typeof rec[k] !== 'string') errors.push(`${id}: ${k} must be text (the Codex would show ${JSON.stringify(String(rec[k]))}).`);
  if (rec.gm_notes !== undefined && !(Array.isArray(rec.gm_notes) && rec.gm_notes.every(n => typeof n === 'string')) && typeof rec.gm_notes !== 'string')
    errors.push(`${id}: gm_notes must be a list of strings.`);
  if (rec.codex === undefined) return errors;
  const codex = rec.codex;
  if (!codex || typeof codex !== 'object' || Array.isArray(codex)) return [...errors, `${id}: codex must be an object {links?, default_reveal?}.`];
  if (codex.links !== undefined) {
    if (!Array.isArray(codex.links)) errors.push(`${id}: codex.links must be a list of ids.`);
    else for (const l of codex.links) if (!isLinkId(l)) errors.push(`${id}: codex.links ${JSON.stringify(l)} is not a linkable id (${LINK_PREFIXES.join(', ')}); the Codex drops it.`);
  }
  const dr = codex.default_reveal;
  if (dr !== undefined) {
    if (!dr || typeof dr !== 'object' || Array.isArray(dr)) errors.push(`${id}: codex.default_reveal must be an object {discovery?, fields?}.`);
    else {
      const rule = (path, v) => { if (v !== undefined && v !== 'hidden' && v !== 'party') errors.push(`${id}: ${path} ${JSON.stringify(v)} must be "hidden" or "party" (anything else reads as hidden).`); };
      rule('codex.default_reveal.discovery', dr.discovery);
      if (dr.fields !== undefined) {
        if (!dr.fields || typeof dr.fields !== 'object' || Array.isArray(dr.fields)) errors.push(`${id}: codex.default_reveal.fields must be an object.`);
        else for (const [k, v] of Object.entries(dr.fields)) {
          if (!REVEAL_FIELDS.includes(k)) errors.push(`${id}: codex.default_reveal.fields.${k} is not revealable (use ${REVEAL_FIELDS.join(', ')}); the Codex drops it.`);
          else rule(`codex.default_reveal.fields.${k}`, v);
        }
      }
      for (const k of Object.keys(dr)) if (!['discovery', 'fields'].includes(k)) errors.push(`${id}: codex.default_reveal.${k} is not read (use discovery and fields).`);
    }
  }
  for (const k of Object.keys(codex)) if (!['links', 'default_reveal'].includes(k)) errors.push(`${id}: codex.${k} is not read (use links and default_reveal).`);
  return errors;
}

/** Extra checks on a valid Manager package: what the owning modules would make of its domain records. */
// The scope owners as Manager would find them in a world: a module whose engine exports validateModifiers counts as active.
const ownerEngines = {[MODIFIER_SCOPES.cinder.moduleId]: cinderEngine, [MODIFIER_SCOPES.travel.moduleId]: travelEngine};
const ownerGame = {modules: new Map(Object.entries(ownerEngines).map(([id, engine]) => [id,
  {active: true, api: typeof engine.validateModifiers === 'function' ? {modifiers: {validate: engine.validateModifiers}} : {}}]))};

const EFFECT_FAMILIES = ['inspire', 'win_over', 'deceive', 'soothe', 'unsettle'];
const EFFECT_KEYS = ['family', 'check', 'success', 'lasts', 'limit', 'earn'];
const EFFECT_MAX = {check: 200, success: 240, lasts: 80, limit: 80, earn: 200};
const EFFECT_SUCCESS_MAX = 4;
/** Errors for a Recipe's `effect` (Ledger 0.47.0). Plain text only; limits match the Ledger's. Exported for tests. */
export function effectErrors(rec, isActivity) {
  const errors = [], fx = rec.effect, at = `${rec.id}: effect`;
  if (!isActivity) errors.push(`${at} is only allowed on activity recipes (kind "activity").`);
  if (!fx || typeof fx !== 'object' || Array.isArray(fx)) return [...errors, `${at} must be an object {family?, check, success, lasts?, limit?, earn?}.`];
  for (const k of Object.keys(fx)) if (!EFFECT_KEYS.includes(k)) errors.push(`${at}.${k} is not read (use ${EFFECT_KEYS.join(', ')}).`);
  if (fx.family !== undefined && !EFFECT_FAMILIES.includes(fx.family)) errors.push(`${at}.family ${JSON.stringify(fx.family)} must be one of ${EFFECT_FAMILIES.join(', ')} (or left out).`);
  const text = (path, v, max) => {
    if (typeof v !== 'string' || !v.trim()) errors.push(`${at}.${path} must be non-empty text.`);
    else if (v.trim().length > max) errors.push(`${at}.${path} is ${v.trim().length} characters; the limit is ${max}.`);
    else if (/<[^>]*>/.test(v)) errors.push(`${at}.${path} must be plain text (no HTML tags).`);
  };
  for (const k of ['check', 'lasts', 'limit', 'earn']) if (k === 'check' || fx[k] !== undefined) text(k, fx[k], EFFECT_MAX[k]);
  if (!Array.isArray(fx.success) || fx.success.length < 1 || fx.success.length > EFFECT_SUCCESS_MAX) errors.push(`${at}.success must be a list of 1 to ${EFFECT_SUCCESS_MAX} short bullets.`);
  else fx.success.forEach((b, i) => text(`success[${i}]`, b, EFFECT_MAX.success));
  return errors;
}

/**
 * Rule flags. Both rules are always reported; a flag set to false reports its problems as WARNING notes instead of errors.
 * MULTIATTACK_RULE_FATAL: Actor Multiattack/Extra Attack features need valid Battle Sim data.
 * PROVENANCE_RULE_FATAL: provenance never records approval or Robb (Robb, 2026-11-03; `status` is the only marker). Flip to true
 * once the private packs are clean.
 */
export const MULTIATTACK_RULE_FATAL = true;
export const PROVENANCE_RULE_FATAL = true;
/** SAVE_ENDS_RULE_FATAL: an Item's flags.ashen-gate-battle-sim.saveEnds must be valid (Battle Sim's saveEndsProblems). */
export const SAVE_ENDS_RULE_FATAL = true;

const BATTLE_SIM_ID = 'ashen-gate-battle-sim';
const MULTIATTACK_FEATURE = /^\s*(multi-?attack|extra attack)\s*$/i;
const MULTIATTACK_IDENTIFIER = /^(multiattack|extra-attack)$/i;
const APPROVAL_WORDING = /Robb|approv|pending|await|his review|he approves|until he|unapproved|proposed|under review|standing approval|for review|review candidate|not canon|draft until|draft for/i;
/** Test data declares itself: in a string that starts with "Synthetic", "not canon" is not approval wording. */
const SYNTHETIC = /^Synthetic\b/;
const NOT_CANON = /not canon/gi;
const APPROVAL_KEYS = ['approval', 'prior_content_review_status', 'authoring_state'];
const FOLDER_SEGMENT_MAX = 4;
const FOLDER_SEGMENT_BAD = /Sandbox|Development|Approved|Draft|Alpha|Beta/i;

/** Problems with the Battle Sim Multiattack data on an Actor record's Multiattack / Extra Attack features. Exported for tests. */
export function actorMultiattackErrors(rec) {
  const items = rec?.foundry?.document_type === 'Actor' && Array.isArray(rec.foundry.data?.items) ? rec.foundry.data.items : [];
  const names = items.map(it => String(it?.name ?? '').trim().toLowerCase());
  const errors = [];
  items.forEach((it, i) => {
    const isFeature = MULTIATTACK_FEATURE.test(String(it?.name ?? '')) || MULTIATTACK_IDENTIFIER.test(String(it?.system?.identifier ?? ''));
    if (!isFeature) return;
    const at = `${rec.id}: feature "${it?.name}": flags.${BATTLE_SIM_ID}.multiattack`;
    const flag = it?.flags?.[BATTLE_SIM_ID]?.multiattack;
    if (flag === undefined) return errors.push(`${at} is missing. Battle Sim reads this structured flag, never the description (options: a list of lists of {attack|any, count}).`);
    if (!validMultiattack(flag)) return errors.push(`${at} is not valid: options must be a non-empty list of non-empty lists of {attack, count} or {any, count}; any is "*" or a non-empty list of names; count is a whole number 1 to 6.`);
    const own = names[i];
    const others = names.filter((_, j) => j !== i);
    for (const entry of flag.options.flat()) {
      for (const n of 'attack' in entry ? [entry.attack] : entry.any === '*' ? [] : entry.any) {
        const key = String(n).trim().toLowerCase();
        if (key === own) errors.push(`${at} names the feature itself ("${n}").`);
        else if (!others.includes(key)) errors.push(`${at} names "${n}", which is not another item on this actor.`);
      }
    }
  });
  return errors;
}

/** Problems with flags.ashen-gate-battle-sim.saveEnds on the Items of a record (Actor-embedded Items, or the Item record itself). Exported for tests. */
export function saveEndsErrors(rec) {
  const doc = rec?.foundry;
  const items = doc?.document_type === 'Actor' && Array.isArray(doc.data?.items) ? doc.data.items : doc?.document_type === 'Item' && doc.data ? [doc.data] : [];
  const errors = [];
  for (const it of items) {
    if (it?.flags?.[BATTLE_SIM_ID]?.saveEnds === undefined) continue;
    for (const p of saveEndsProblems({flags: it.flags, effects: Array.isArray(it.effects) ? it.effects : []}))
      errors.push(`${rec.id}: item "${it?.name}": flags.${BATTLE_SIM_ID}.${p}`);
  }
  return errors;
}

/**
 * COMBAT_DATA_RULE_FATAL: the data contract additions (ag-combat-data/1) must be valid when present: useHint on an Item that has limited uses,
 * spellPrefs on the Actor's Spellcasting feat naming spell Items of the same Actor, targeting on the Actor itself (foundry.data.flags). The checks
 * are the shared pure rules (ag-rules-contracts.mjs), the same ones Battle Sim and Combat Rolls refuse with at run time. Exported for tests.
 */
export const COMBAT_DATA_RULE_FATAL = true;
export function combatDataErrors(rec) {
  const doc = rec?.foundry;
  const isActor = doc?.document_type === 'Actor';
  const items = isActor && Array.isArray(doc.data?.items) ? doc.data.items : doc?.document_type === 'Item' && doc.data ? [doc.data] : [];
  const spellNames = isActor ? items.filter(i => i?.type === 'spell').map(i => i.name) : undefined;
  const errors = [];
  for (const it of items) {
    for (const p of useHintProblems(it)) errors.push(`${rec.id}: item "${it?.name}": flags.${BATTLE_SIM_ID}.${p}`);
    for (const p of spellPrefsProblems(it, {spellNames})) errors.push(`${rec.id}: item "${it?.name}": flags.${BATTLE_SIM_ID}.${p}`);
  }
  if (isActor) for (const p of targetingProblems(doc.data)) errors.push(`${rec.id}: actor: flags.${BATTLE_SIM_ID}.${p}`);
  else if (doc?.document_type === 'Item' && doc.data && 'flags' in doc.data && doc.data.flags?.[BATTLE_SIM_ID]?.targeting !== undefined) errors.push(`${rec.id}: item "${doc.data.name}": flags.${BATTLE_SIM_ID}.targeting belongs on an Actor, not an Item`);
  return errors;
}

/** Strings in a record's provenance that record approval or Robb. Exported for tests. */
export function provenanceApprovalErrors(rec) {
  const hits = [];
  const walk = (v, where) => {
    if (typeof v === 'string') { const m = APPROVAL_WORDING.exec(SYNTHETIC.test(v.trim()) ? v.replace(NOT_CANON, '') : v); if (m) hits.push(`${rec.id}: provenance${where} contains approval wording ("${m[0]}"). Provenance never records approval or Robb; status is the only marker (Robb, 2026-11-03). Remove the wording.`); }
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
  };
  const prov = rec?.provenance;
  if (prov && typeof prov === 'object' && !Array.isArray(prov))
    for (const k of APPROVAL_KEYS) if (k in prov) hits.push(`${rec.id}: provenance.${k} records approval state. Provenance never records approval or Robb; status is the only marker (Robb, 2026-11-03). Remove the key.`);
  walk(prov, '');
  return hits;
}

/** Warnings (never fatal) for a record's foundry.folder_path: too deep, or a working-state segment. Exported for tests. */
export function folderPathWarnings(rec) {
  const fp = rec?.foundry?.folder_path;
  if (typeof fp !== 'string') return [];
  const segs = fp.split('/').map(x => x.trim()).filter(Boolean), out = [];
  if (segs.length > FOLDER_SEGMENT_MAX) out.push(`WARNING ${rec.id}: foundry.folder_path has ${segs.length} segments (more than ${FOLDER_SEGMENT_MAX}); keep world folders shallow.`);
  const bad = segs.filter(x => FOLDER_SEGMENT_BAD.test(x));
  if (bad.length) out.push(`WARNING ${rec.id}: foundry.folder_path segment ${bad.map(x => JSON.stringify(x)).join(', ')} names a working state (Sandbox/Development/Approved/Draft/Alpha/Beta); folders describe content, not status.`);
  return out;
}

/**
 * COMBAT_FLAGS_RULE_FATAL: the Battle Sim combat flags (reaction, onDefeat, sneakAttack, extraAction, bonusMove under
 * flags.ashen-gate-battle-sim) must have a valid shape when present. Mirrors Battle Sim's combat-flags.mjs, which refuses the same cases at run time.
 */
export const COMBAT_FLAGS_RULE_FATAL = true;
export function combatFlagErrors(rec) {
  const doc = rec?.foundry;
  const items = doc?.document_type === 'Actor' && Array.isArray(doc.data?.items) ? doc.data.items : doc?.document_type === 'Item' && doc.data ? [doc.data] : [];
  const errors = [];
  for (const it of items) {
    for (const p of [...featureProblems(it), ...featureReferenceProblems(it)]) errors.push(`${rec.id}: item "${it?.name}": flags.${BATTLE_SIM_ID}.${p}`);
  }
  return errors;
}
function domainChecks(pkg, knownIds = new Set()) {
  const errors = [], notes = [];
  const ids = new Set(pkg.records.map(r => r.id));
  const owned = modifierDefinitionChecks(ownerGame, pkg.records);
  errors.push(...owned.errors); notes.push(...owned.warnings);
  for (const rec of pkg.records) {
    const ma = actorMultiattackErrors(rec), pv = provenanceApprovalErrors(rec);
    (MULTIATTACK_RULE_FATAL ? errors : notes).push(...ma.map(m => MULTIATTACK_RULE_FATAL ? m : `WARNING ${m}`));
    (PROVENANCE_RULE_FATAL ? errors : notes).push(...pv.map(m => PROVENANCE_RULE_FATAL ? m : `WARNING ${m}`));
    const se = saveEndsErrors(rec);
    (SAVE_ENDS_RULE_FATAL ? errors : notes).push(...se.map(m => SAVE_ENDS_RULE_FATAL ? m : `WARNING ${m}`));
    const cd = combatDataErrors(rec);
    (COMBAT_DATA_RULE_FATAL ? errors : notes).push(...cd.map(m => COMBAT_DATA_RULE_FATAL ? m : `WARNING ${m}`));
    const cf = combatFlagErrors(rec);
    (COMBAT_FLAGS_RULE_FATAL ? errors : notes).push(...cf.map(m => COMBAT_FLAGS_RULE_FATAL ? m : `WARNING ${m}`));
    notes.push(...folderPathWarnings(rec));
    // Apply refuses a marker whose target is neither in the package nor already in the world.
    for (const id of markerTargets(rec)) if (!ids.has(id)) notes.push(`${rec.id}: AGREF ${id} must already exist in the world (not in this package).`);
    // Item effects are checked by validatePackage (Manager 0.37.0); flags outside the allow-list import as nothing.
    notes.push(...flagWarnings(rec));
    for (const e of rec.foundry?.document_type === 'Item' && Array.isArray(rec.foundry.data?.effects) ? rec.foundry.data.effects : [])
      if (e.transfer === true && /^(ITEM|PERK)-(MOUNT|PET)-/.test(rec.id)) notes.push(`${rec.id}: effect ${e.eff_id} has transfer on, so it would also change the character carrying this companion item (the Hub warns; use transfer false).`);
    if (rec.entity_type === 'Recipe') {
      const recipe = normalizeRecipe({flags: {'ashen-gate-manager': {source: {definition: rec}}}});
      // Ledger 0.28.0: an activity (kind "activity") has no ingredients and no result item, so only craft recipes need them.
      if (recipe.kind !== 'activity' && !recipe.hasStructuredIngredients) errors.push(`${rec.id}: Ledger cannot craft it: ingredients must be a non-empty list of {material_id, quantity (whole number > 0)}.`);
      // Ledger 0.29.0: an optional effect note (display only). Malformed is a note, not an error: the Ledger just ignores or shortens it.
      for (const key of ['effect_note', 'effectNote']) {
        const value = rec[key];
        if (value === undefined || value === null) continue;
        if (typeof value !== 'string') notes.push(`${rec.id}: ${key} must be text; the Ledger ignores it.`);
        else if (value.replace(/\s+/g, ' ').trim().length > EFFECT_NOTE_MAX) notes.push(`${rec.id}: ${key} is over ${EFFECT_NOTE_MAX} characters; the Ledger cuts it short.`);
        if (recipe.kind !== 'activity') notes.push(`${rec.id}: ${key} is only shown on activity recipes (kind "activity"); the Ledger ignores it on a craft recipe.`);
      }
      // Ledger 0.47.0: the optional structured effect of an activity (the card is drawn from it). Strict: anything the Ledger would cut or ignore is an error.
      if (rec.effect !== undefined) errors.push(...effectErrors(rec, recipe.kind === 'activity'));
    }
    if (rec.entity_type === 'Profession') {
      // The Ledger matches a profession by name (tags like [TEST] ignored) and its access lists by dnd5e skill/tool name.
      if (!PROFESSION_KEYS.includes(professionKey(rec.name))) notes.push(`${rec.id}: name ${JSON.stringify(rec.name)} is not one of the Ledger's professions, so Assign and the tools table ignore it.`);
      else for (const u of catalogCrosswalk([{sourceId: rec.id, name: rec.name, access: rec.access}]).unresolved)
        errors.push(`${rec.id}: access.${u.field} "${u.name}" matches no dnd5e ${u.field === 'skillProficienciesAnyOf' ? 'skill' : 'tool'} (the Ledger ignores it).`);
      // Ledger 0.29.0: what the profession calls a recipe (display only). Malformed is a note: the Ledger falls back to its default.
      for (const key of ['recipeLabel', 'recipeLabelPlural'])
        if (rec[key] !== undefined && rec[key] !== null && !cleanRecipeLabel(rec[key])) notes.push(`${rec.id}: ${key} must be text of 1-${RECIPE_LABEL_MAX} characters; the Ledger ignores it and uses its default.`);
    }
    // Cinder (MUT-*), Power (POWER-*) and Backfire table (BF-*) blocks: Ashen Gate | Cinders' own check (Manager runs the same at import).
    if (['Mutation', 'Power', 'BackfireTable'].includes(rec.entity_type)) {
      const v = validateCinderDefinition(rec);
      errors.push(...v.errors); notes.push(...v.warnings);
      const refs = [...categoriesFor(rec, rec, null), ...(rec.power?.push_modes ?? []).flatMap(m => [...(m?.backfire_categories ?? []), ...(m?.requires?.powers ?? [])])];
      for (const id of new Set(refs)) if (typeof id === 'string' && !ids.has(id)) notes.push(`${rec.id}: ${id} is not in this file; it must already be in the world (imported earlier).`);
      // Cinders 0.10.0: a Cinder's bearer items (cinder.bearer_items) name signature_active / signature_passive powers. One in this file
      // with another kind is an error (the bearer would get nothing); one outside the file is a note (the world must have it at bind time).
      for (const [slot, kind] of [['active', 'signature_active'], ['passive', 'signature_passive']]) {
        const ref = rec.cinder?.bearer_items?.[slot];
        if (typeof ref !== 'string') continue;
        const target = pkg.records.find(r => r.id === ref);
        if (!target) notes.push(`${rec.id}: bearer_items.${slot} ${ref} is not in this file; it must already be in the world as a ${kind} Power before the Cinder is bound.`);
        else if (target.power?.kind !== kind) errors.push(`${rec.id}: bearer_items.${slot} ${ref} must be a ${kind} Power (it is ${target.power?.kind ? `a ${target.power.kind}` : 'not a Power with a power block'}).`);
      }
      if (rec.entity_type === 'BackfireTable' && rec.visibility !== 'gm') notes.push(`${rec.id}: Backfire tables are usually visibility "gm" (players see the rolled effect in chat, not the whole table).`);
    }
    if (rec.entity_type === 'NPC') errors.push(...codexChecks(rec));
    else if (rec.codex !== undefined) notes.push(`${rec.id}: codex is only read on entity_type NPC records.`);
    if (rec.core_ref !== undefined && rec.foundry?.document_type !== 'Item') notes.push(`${rec.id}: core_ref is only read on Item records.`);
    if (rec.core_ref !== undefined && !(typeof rec.core_ref === 'string' ? rec.core_ref.trim() : rec.core_ref?.name))
      errors.push(`${rec.id}: core_ref must be a core item name or {name, source?, type?, rarity?}.`);
    if (rec.entity_type === 'Material') {
      const meta = materialMeta(rec);
      if (!meta) errors.push(`${rec.id}: Ledger does not read it as a Material (needs a MAT-* id).`);
      else {
        // Manager accepts any value; the Ledger only reads these, so anything else is a warning, not an error.
        if (rec.quality !== undefined && !meta.quality) notes.push(`${rec.id}: quality ${JSON.stringify(rec.quality)} is not read by the Ledger (use Common, Rare or Exotic).`);
        if ((rec.tierId ?? rec.tier) !== undefined && meta.tier == null) notes.push(`${rec.id}: tierId ${JSON.stringify(rec.tierId ?? rec.tier)} is not read by the Ledger (use apprentice, journeyman, expert, artisan or master).`);
        if (meta.exotic && !meta.professionIds.length) errors.push(`${rec.id}: an Exotic material needs source_profession_id (or a gathered_by ref) to be findable.`);
      }
    }
  }
  const locations = pkg.records.filter(r => r.entity_type === 'Location');
  if (locations.length) {
    const r = importRecords(locations, [], {mode: 'skip'});
    for (const s of r.skipped) errors.push(`${s.id}: Locations skips it: ${s.reason}`);
    for (const loc of r.created) {
      const src = locations.find(x => x.id === loc.id)?.location ?? {};
      // A value the normaliser silently drops or changes means the author wrote something Locations does not keep.
      for (const [i, node] of (src.resources ?? []).entries()) {
        // Locations 1.18.0: an entry with a nodeId refers to a Profession Ledger node template, which owns its check and materials.
        if (node && typeof node === 'object' && node.nodeId !== undefined) {
          const where = `${loc.id}: resources[${i}]`;
          if (!LOCATION_NODE_ID.test(String(node.nodeId))) { errors.push(`${where}.nodeId ${JSON.stringify(node.nodeId)} is not a NODE-* id (NODE- then capitals, digits and single hyphens, e.g. NODE-TEST-RIVER-REEDS).`); continue; }
          const kept = loc.resources.find(r => r.nodeId === node.nodeId && r.key === String(node.key ?? node.id ?? r.key));
          const inline = ['skill', 'materialId', 'quantity', 'rareMaterialId', 'rareQuantity', 'exotics', 'uuid'].filter(k => node[k] !== undefined);
          if (inline.length) errors.push(`${where} refers to ${node.nodeId}, so ${inline.join(', ')} belong${inline.length === 1 ? 's' : ''} to the node template in Profession Ledger; Locations drops ${inline.length === 1 ? 'it' : 'them'}.`);
          for (const k of ['tier', 'dc', 'dcVisible', 'finite', 'exhausted', 'available', 'visible'])
            if (node[k] !== undefined && node[k] !== null && node[k] !== kept?.[k]) errors.push(`${where}.${k} ${JSON.stringify(node[k])} was changed to ${JSON.stringify(kept?.[k] ?? null)}.`);
          if (!knownIds.has(node.nodeId)) notes.push(`${where} refers to node template ${node.nodeId}: it must exist in Profession Ledger > Gathering Nodes (0.25.0+), or the entry shows "no longer exists" and nothing can be gathered there.`);
          continue;
        }
        const kept = loc.resources[i];
        if (!kept) { errors.push(`${loc.id}: resources[${i}] dropped (needs a label, materialId, rareMaterialId or uuid).`); continue; }
        for (const k of ['tier', 'dc', 'quantity', 'rareQuantity', 'materialId', 'rareMaterialId'])
          if (node[k] !== undefined && node[k] !== kept[k]) errors.push(`${loc.id}: resources[${i}].${k} ${JSON.stringify(node[k])} was changed to ${JSON.stringify(kept[k])}.`);
        if (node.exotics !== undefined && JSON.stringify(locationExotics(node.exotics)) !== JSON.stringify(node.exotics))
          errors.push(`${loc.id}: resources[${i}].exotics normalised differently: ${JSON.stringify(locationExotics(node.exotics))}.`);
      }
      // Locations 0.32.0: GM-only Beasts (creature Actor links). An entry needs an Actor link or a permanent NPC-* or CRE-* id, or Locations drops it.
      for (const [i, b] of (Array.isArray(src.beasts) ? src.beasts : []).entries()) {
        const kept = loc.beasts.find(x => x.key === String(b?.key ?? b?.id ?? ''));
        if (!(b && typeof b === 'object') || (!kept && !loc.beasts[i])) errors.push(`${loc.id}: beasts[${i}] dropped (needs a uuid or a sourceId like NPC-* or CRE-*).`);
        else if (b.sourceId !== undefined && b.sourceId !== '' && (kept ?? loc.beasts[i]).sourceId !== b.sourceId) errors.push(`${loc.id}: beasts[${i}].sourceId ${JSON.stringify(b.sourceId)} is not an NPC-* or CRE-* id.`);
      }
      // Locations 0.40.0: optional, GM-only overlandConditions {conditionId: 0..3}; only the six ids, whole numbers 0 to 3 (anything else is dropped or held at 3).
      if (src.overlandConditions !== undefined) {
        const oc = src.overlandConditions;
        if (!oc || typeof oc !== 'object' || Array.isArray(oc)) errors.push(`${loc.id}: location.overlandConditions must be an object like {"harsh-weather": 2} (GM only; ids: ${TRAVEL_CONDITION_IDS.join(', ')}).`);
        else for (const [k, v] of Object.entries(oc)) {
          if (!TRAVEL_CONDITION_IDS.includes(k)) errors.push(`${loc.id}: location.overlandConditions.${k} is not one of the six condition ids: ${TRAVEL_CONDITION_IDS.join(', ')}.`);
          else if (!Number.isSafeInteger(v) || v < 0 || v > 3) errors.push(`${loc.id}: location.overlandConditions.${k} ${JSON.stringify(v)} must be a whole number from 0 to 3.`);
        }
      }
      // Locations 0.57.0: optional gallery, a list of safe image paths (at most GALLERY_MAX, no duplicates); show.gallery is its player toggle. Anything Locations would drop is an error.
      // 0.58.0: an entry is a path string or {path, caption?, visible?}; visible:false keeps an image GM only (Publish never copies it); caption is a line of text.
      if (src.gallery !== undefined) {
        if (!Array.isArray(src.gallery)) errors.push(`${loc.id}: location.gallery must be a list of image paths or {path, caption, visible} entries.`);
        else {
          const paths = src.gallery.map(g => (typeof g === 'string' ? g : g && typeof g === 'object' ? g.path : undefined));
          for (const [i, g] of src.gallery.entries()) {
            const path = paths[i];
            if (typeof path !== 'string' || !loc.gallery.some(x => x.path === path) || paths.indexOf(path) !== i) errors.push(`${loc.id}: gallery[${i}] ${JSON.stringify(path ?? g)} is not a safe path (no markup, quotes or data:/javascript: schemes) or is a duplicate, or is past the ${LOCATION_GALLERY_MAX} image limit; Locations drops it.`);
            else if (!/\.(?:webp|png|jpe?g|avif|gif|svg)(?:\?[\w=&.%-]*)?$/i.test(path)) errors.push(`${loc.id}: gallery[${i}] ${JSON.stringify(path)} is not an image file (.webp, .png, .jpg, .avif, .gif or .svg).`);
            if (g && typeof g === 'object') {
              if (g.visible !== undefined && typeof g.visible !== 'boolean') errors.push(`${loc.id}: gallery[${i}].visible must be true or false.`);
              if (g.caption !== undefined && (typeof g.caption !== 'string' || g.caption.length > 200 || /[\r\n]/.test(g.caption))) errors.push(`${loc.id}: gallery[${i}].caption must be one line of text, up to 200 characters.`);
            }
          }
        }
      }
      if (src.show?.gallery !== undefined && typeof src.show.gallery !== 'boolean') errors.push(`${loc.id}: location.show.gallery must be true or false.`);
      for (const k of ['threat', 'state', 'parentLocationId', 'placeable', 'passConditions'])
        if (src[k] !== undefined && src[k] !== loc[k]) errors.push(`${loc.id}: location.${k} ${JSON.stringify(src[k])} was changed to ${JSON.stringify(loc[k])}.`);
      if (src.audience?.mode !== undefined && src.audience.mode !== loc.audience.mode) errors.push(`${loc.id}: audience.mode ${JSON.stringify(src.audience.mode)} is not everyone/selected.`);
    }
  }
  // Route records: retired in Locations 0.20.0, which skips each one (the rest of the file still imports).
  for (const r of pkg.records.filter(x => x.entity_type === 'Route')) errors.push(`${r.id}: Locations skips it: ${ROUTES_RETIRED}`);
  // Shop, Service and MerchantList records (Utilities 0.21.0+): Utilities' own import rules, in an empty world with
  // electrum off. Items named by item_id outside this file must already be in the world, so they are notes.
  const shopRecs = pkg.records.filter(r => SHOP_IMPORT_TYPES.includes(r.entity_type));
  if (shopRecs.length) {
    const items = new Map(importItemRefs(shopRecs).map(k => [k, {data: {name: k, type: 'loot', system: {quantity: 1, price: {value: 0, denomination: 'gp'}}}, contents: []}]));
    let n = 0;
    const r = planShopImport(shopRecs, {items, randomId: () => `v${++n}`});
    for (const row of r.results) {
      if (row.result === 'skipped') errors.push(`${row.id}: Utilities skips it: ${row.reason}`);
      for (const note of row.notes ?? []) notes.push(`${row.id}: ${note}`);
    }
    for (const rec of shopRecs.filter(x => x.entity_type === 'Shop')) {
      const lines = Array.isArray(rec.shop?.lines) ? rec.shop.lines : [];
      if (!lines.length) errors.push(`${rec.id}: shop.lines needs at least one line.`);
      // 0.48.0: a Shop's `related` ref names the NPC who runs it (Utilities keeps every one as merchantNpcIds and links the world Actors from them; a shop may have several).
      const related = (Array.isArray(rec.refs) ? rec.refs : []).filter(x => x?.relation === 'related');
      for (const x of related) if (typeof x.target_id !== 'string' || !/^NPC(-[A-Z0-9]+)+$/.test(x.target_id)) errors.push(`${rec.id}: a Shop's related ref must be an NPC-* id (got ${JSON.stringify(x.target_id)}).`);
      for (const [i, l] of lines.entries()) {
        if (typeof l?.item_id === 'string' && !ids.has(l.item_id)) notes.push(`${rec.id}: line ${i + 1} item ${l.item_id} is not in this file; it must already be in the world (imported earlier).`);
        if (typeof l?.item_uuid === 'string' && /^(Item|Actor)\./.test(l.item_uuid)) notes.push(`${rec.id}: line ${i + 1} item_uuid ${l.item_uuid} is a world UUID; it only works in the world it came from (use item_id).`);
      }
    }
  }
  return {errors, notes};
}

/** Record ids defined in a parsed import file ({records:[{id}]}). */
const recordIds = data => new Set((Array.isArray(data?.records) ? data.records : []).map(r => r?.id).filter(id => typeof id === 'string'));

/** Validates one parsed file. Returns {kind, errors, notes}. knownIds: ids defined elsewhere in the same folder bundle. */
export async function checkContent(data, filename = '', {knownIds = new Set()} = {}) {
  if (/\.scene-moods\.json$/i.test(filename)) {
    // Manager's own import preview, in a GM world with the shipped presets and core weather.
    const scenes = createSceneMoods({game: {user: {isGM: true}, settings: {get: () => []}}, getConfig: () => ({weatherEffects: CORE_WEATHER})});
    const preview = scenes.previewImport(data);
    if (!preview.ok) return {kind: 'scene-moods', errors: [preview.message], notes: []};
    const errors = [], notes = [], seen = new Set();
    for (const item of preview.items) {
      const label = `${item.kind} ${item.id || '?'}`;
      if (item.status === 'invalid') errors.push(`${label}: skipped on import: ${item.problems.join(' ')}`);
      if (seen.has(`${item.kind}:${item.id}`)) errors.push(`${label}: id is used twice in this file.`);
      seen.add(`${item.kind}:${item.id}`);
      if (item.unavailable) errors.push(`${label}: weather "${item.unavailable}" is not a core weather id (it imports but will not apply).`);
      if (item.status === 'conflict') notes.push(`${label}: same id as a shipped preset with different values (the GM chooses Keep mine / Replace mine / Keep both).`);
    }
    return {kind: 'scene-moods', errors, notes: [...notes, 'Imported in Manager > Scenes > Export & import (not through Manager Import).']};
  }
  if (/\.organize-rules\.json$/i.test(filename)) {
    const validate = await organizeValidator();
    if (!validate) return {kind: 'organize-rules', errors: [], notes: ['Not checked: Organize (Manager 0.25.0) is not in this checkout.']};
    return {kind: 'organize-rules', errors: validate(Array.isArray(data) ? data : data?.rules), notes: []};
  }
  if (/\.crosswalk\.json$/i.test(filename)) {
    const r = parseBaselineFile(data);
    const errors = [...r.errors,
      ...r.unknownProfessions.map(p => `"${p}" is not one of the Ledger's professions (ignored).`),
      ...r.unresolved.map(u => `${u.profession}: ${u.list} "${u.name}" matches no dnd5e ${u.list === 'qualifySkills' ? 'skill' : 'tool'} (ignored).`)];
    for (const [name, row] of Object.entries(data?.professions ?? {})) if (Array.isArray(row?.items))
      for (const v of row.items) if (typeof v === 'string' && (!v.trim() || v.trim().length > 200)) errors.push(`${name}: items entry ${JSON.stringify(v.slice(0, 40))} is empty or over 200 characters (dropped).`);
    return {kind: 'crosswalk', errors, notes: ['Imported in Profession Ledger > GM Setup > Tools and checks > Import baseline file (not through Manager Import).']};
  }
  if (/\.gathering-nodes\.json$/i.test(filename) || (data && typeof data === 'object' && !Array.isArray(data) && data.schema === NODE_SCHEMA)) {
    const r = parseNodeFile(data);
    const notes = [...r.warnings];
    const mats = [...new Set(r.nodes.flatMap(n => ['common', 'rare', 'exotic'].flatMap(t => n.materials[t].map(e => e.materialId))))];
    const missing = mats.filter(id => !knownIds.has(id));
    if (missing.length) notes.push(`Materials not defined in this folder (they must be imported with General Manager before they can be awarded): ${missing.join(', ')}.`);
    return {kind: 'gathering-nodes', errors: r.errors, notes: [...notes, 'Imported in Profession Ledger > Gathering Nodes > Import nodes (not through Manager Import).']};
  }
  if (/\.npc-codex\.json$/i.test(filename)) {
    const r = planRevealsImport(data, []);
    const errors = [...r.errors];
    for (const id of r.missing) if (!/^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/.test(id)) errors.push(`reveals: ${JSON.stringify(id)} is not a permanent NPC id.`);
    return {kind: 'npc-codex', errors, notes: ['GM file: restored in Manager > Library > NPC Codex > Restore reveals (only NPCs already in the world). Not an Import-tab file.']};
  }
  // ag-downtime-source/0.1: activity records for Ashen Gate | Downtime (its own import; not a Manager file).
  if (data && typeof data === 'object' && !Array.isArray(data) && typeof data.schema_version === 'string' && data.schema_version.startsWith('ag-downtime-source/')) {
    const r = validateDowntimeSource(data);
    return {kind: 'downtime', errors: r.errors, notes: ['Imported in Downtime > Activities > Import file… (not through Manager Import).']};
  }
  const specialist = detectSpecialistFile(data);
  if (specialist === 'quests') {
    // Item reward notes are dropped when the item is defined in this file or in the same folder bundle.
    const plan = planQuestImport(data), here = recordIds(data);
    const notes = (plan.notes ?? []).filter(n => { const id = n.match(/item reward ((?:ITEM|REC|MAT)-[A-Z0-9-]+)/)?.[1]; return !here.has(id) && !knownIds.has(id); });
    return {kind: 'quests', errors: plan.errors, notes};
  }
  if (specialist === 'skill-trees') { const v = validateTrees(data); return {kind: 'skill-trees', errors: v.errors, notes: v.warnings}; }
  if (specialist === 'strain') { const v = validateStrainConfig(data); return {kind: 'strain', errors: v.errors, notes: [...v.warnings, 'Imported through Manager Import (to Ashen Gate | Cinders) or Cinders > GM Setup > Strain. Never changes a character\'s Strain.']}; }
  if (specialist === 'factions') return {kind: 'factions', errors: planFactions(data).errors, notes: []};
  if (specialist === 'headquarters') return {kind: 'headquarters', errors: planFacilityImport(data).errors, notes: []};
  const delivery = data && typeof data === 'object' && !Array.isArray(data) ? classifyDelivery(data) : null;
  if (delivery) return {kind: delivery.kind, errors: [delivery.notice], notes: []};
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.records)) return {kind: null, errors: [describeUnrecognized(data)], notes: []};
  let pkg;
  try { pkg = compilePackage(data); } catch (e) { return {kind: 'manager', errors: [e.message], notes: []}; }
  const errors = validatePackage(pkg, new Map());
  if (errors.length) return {kind: 'manager', errors, notes: []};
  const extra = domainChecks(pkg, knownIds);
  return {kind: 'manager', errors: extra.errors, notes: extra.notes};
}

function jsonFiles(target) {
  const stat = fs.statSync(target);
  if (stat.isFile()) return target.endsWith('.json') ? [target] : [];
  return fs.readdirSync(target, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(e => jsonFiles(path.join(target, e.name)));
}
const expectsRejection = file => /\.invalid\.json$/i.test(file) || file.split(path.sep).includes('invalid');

/** Checks every file and each folder's ZIP bundle. Returns {ok, lines}. */
export async function validateTargets(targets) {
  const lines = [], byFolder = new Map(), files = targets.flatMap(t => jsonFiles(path.resolve(t)));
  let ok = true;
  // Ids each folder's bundle defines (rejection examples left out), so a quest's item reward note can see items beside it.
  const folderIds = new Map();
  for (const file of files) {
    if (expectsRejection(file)) continue;
    let ids;
    try { ids = recordIds(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { continue; }
    const dir = path.dirname(file);
    folderIds.set(dir, new Set([...(folderIds.get(dir) ?? []), ...ids]));
  }
  for (const file of files) {
    const rel = path.relative(process.cwd(), file);
    let data;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { ok = false; lines.push(`FAIL ${rel}: not valid JSON (${e.message})`); continue; }
    const reject = expectsRejection(file);
    const expected = reject && data && typeof data === 'object' && !Array.isArray(data) ? data._expect_error : undefined;
    if (expected !== undefined) delete data._expect_error;
    const {kind, errors, notes} = await checkContent(data, file, {knownIds: folderIds.get(path.dirname(file))});
    if (reject) {
      const matched = !expected || errors.some(e => e.includes(expected));
      if (errors.length && matched) lines.push(`ok   ${rel} rejected as expected: ${errors[0]}`);
      else { ok = false; lines.push(`FAIL ${rel}: expected rejection${expected ? ` with "${expected}"` : ''}; got ${errors.length ? errors.join(' | ') : 'accepted'}`); }
      continue;
    }
    if (errors.length) { ok = false; lines.push(`FAIL ${rel} (${kind ?? 'unrecognised'}):\n  - ${errors.join('\n  - ')}`); continue; }
    lines.push(`ok   ${rel} (${kind})${notes.length ? `\n  note: ${notes.join('\n  note: ')}` : ''}`);
    if (!['scene-moods', 'organize-rules', 'crosswalk', 'npc-codex', 'gathering-nodes', 'downtime'].includes(kind)) {
      const dir = path.dirname(file);
      if (!byFolder.has(dir)) byFolder.set(dir, []);
      byFolder.get(dir).push(file);
    }
  }
  for (const [dir, files] of byFolder) {
    if (files.length < 2) continue;
    const zip = new JSZip();
    for (const f of files) zip.file(path.basename(f), fs.readFileSync(f));
    const bundle = await readImportBundle(await zip.generateAsync({type: 'uint8array'}), JSZip);
    const bad = bundle.files.filter(f => f.status !== 'ok');
    const rel = path.relative(process.cwd(), dir) || '.';
    if (bad.length || bundle.skipped.length) {
      ok = false;
      lines.push(`FAIL ZIP of ${rel}: ${[...bad.map(f => `${f.filename}: ${f.notice}`), ...bundle.skipped.map(s => `${s.filename} skipped`)].join(' | ')}`);
    } else lines.push(`ok   ZIP of ${rel}: import order ${bundle.files.map(f => `${f.filename} (${f.label}, ${f.count})`).join(' -> ')}`);
  }
  return {ok, lines};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const targets = process.argv.slice(2);
  if (!targets.length) { console.error('Usage: node scripts/validate-content.mjs <file-or-folder> [...]'); process.exit(2); }
  const {ok, lines} = await validateTargets(targets);
  console.log(lines.join('\n'));
  console.log(ok ? '\nAll content files behaved as expected.' : '\nSome content files did not behave as expected.');
  process.exit(ok ? 0 : 1);
}
